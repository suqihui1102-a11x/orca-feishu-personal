import { CHANNEL_SAFETY, fromChannel, validRoute } from './incoming'
import { LarkCli } from './lark-cli'
import { UserPollSource } from './user-poller'
import { RouteConflictError } from './thread-session'
// Orca plugin worker. One Feishu long connection per app, one bridge per worker.
// All Orca Bot work goes through the local `orca` CLI (src/cli.ts); see src/bridge.ts
// for the per-Feishu-chat loop.
import type { JsonValue, OrcaWorkerApi } from 'orca/worker'
import type { LarkChannel, NormalizedMessage } from '@larksuite/channel'
import {
  Bridge,
  describeError,
  type ChannelPort
} from './bridge'
import { createOrcaCli, sanitizeCliText, type BotInfo, type OrcaCli } from './cli'
import {
  DEFAULT_CONFIG,
  normalizeBotNameList,
  normalizeConfig,
  normalizeRefused,
  normalizeStringList,
  SECRET_KEY,
  shouldReconnectOnSave,
  STORAGE_KEYS,
  toggleBotName,
  type BridgeConfig
} from './config'
import { truncateUtf16 } from './chunk'
import { Deduper } from './dedup'
import { createRedactingLogger, scrubSecrets } from './logger'
import { MappingStore, type JsonStorage } from './mapping'
import {
  KEYRING_UNAVAILABLE, SECRET_SAVE_FAILED, QrAuthManager,
  type QrAuthResult, type RegisterAppFn, type RenderQrFn
} from './qr'
import { ReferenceExpander } from './reference'
import { RefusedRecorder } from './refused'
import { installSystemCaTrust } from './system-ca'
import type {
  ActionResult,
  BotView,
  ConfigSaveRequest,
  ConfigView,
  ConnectionState,
  LastRefused,
  QrDomain,
  QrStartResult,
  QrUpdateEvent,
  StatusView
} from './protocol'

const STATUS_BAR_ID = 'feishu-personal'
const STATUS_BAR_ICON = 'link' as const

const STATUS_BAR: Record<ConnectionState, { text: string; tone: 'neutral' | 'accent' | 'success' | 'danger' }> = {
  disconnected: { text: 'Feishu 未连接', tone: 'neutral' },
  connecting: { text: 'Feishu 连接中', tone: 'accent' },
  connected: { text: 'Feishu 已连接', tone: 'success' },
  error: { text: 'Feishu 连接错误', tone: 'danger' }
}

const CONNECTION_LABEL: Record<ConnectionState, string> = {
  disconnected: '未连接',
  connecting: '连接中',
  connected: '已连接',
  error: '连接错误'
}

/**
 * Test seam for the QR flow. The real `registerApp` opens a browser login and
 * the real `connect` opens a Feishu long connection, neither of which a unit
 * test may do. Production never sets these.
 */
export interface QrRuntimeOverrides {
  register?: RegisterAppFn
  renderQr?: RenderQrFn
  connect?: () => Promise<ActionResult>
}

let qrRuntimeOverrides: QrRuntimeOverrides = {}

/** Replaces the QR flow's side effects for tests. */
export function setQrRuntimeOverrides(overrides: QrRuntimeOverrides): void {
  qrRuntimeOverrides = { ...overrides }
}

/** Restores the production QR flow. */
export function resetQrRuntimeOverrides(): void {
  qrRuntimeOverrides = {}
}

class FeishuBridgeRuntime {
  private readonly orca: OrcaWorkerApi
  private cliInstance: OrcaCli | null = null
  private readonly mappings: MappingStore
  private readonly chatNames = new Map<string, string | undefined>()
  private readonly qrAuth: QrAuthManager
  /** Every secret seen this run, so the SDK logger redacts all of them. */
  private readonly redactedSecrets = new Set<string>()

  private config: BridgeConfig = { ...DEFAULT_CONFIG }
  private hasSecret = false
  private state: ConnectionState = 'disconnected'
  private lastError: string | null = null
  private lastRefused: LastRefused | null = null
  private refusedRecorder: RefusedRecorder | null = null

  private channel: LarkChannel | null = null
  private bridge: Bridge | null = null
  private readonly storage: JsonStorage
  private readonly userCli = new LarkCli()
  private outbound?: LarkChannel
  private poller?: UserPollSource
  private pollError: string | null = null
  private userReplyError: string | null = null
  private pollerConfig = ''
  private lastPollerSig = ''
  private identityVersion = 0
  private connectChain: Promise<ActionResult> = Promise.resolve({ ok: true })
  private configSaveChain: Promise<unknown> = Promise.resolve()
  private disposed = false
  private loggedDrop = 0
  private readonly routeDrops = new Deduper(60_000)

  constructor(orca: OrcaWorkerApi) {
    this.orca = orca
    const storage: JsonStorage = {
      get: (key) => orca.storage.get(key),
      set: (key, value) => orca.storage.set(key, value as JsonValue)
    }
    this.storage = storage
    this.mappings = new MappingStore(storage)
    this.qrAuth = new QrAuthManager({
      register: qrRuntimeOverrides.register,
      renderQr: qrRuntimeOverrides.renderQr,
      onUpdate: (event) => this.postQrUpdate(event),
      onStatusChange: ({ sessionId }) =>
        this.postQrUpdate({ sessionId, status: 'polling' }),
      onSuccess: (result) => this.completeQrAuth(result),
      log: (message) => this.log(message)
    })

    orca.panels.handle('config.get', async () => this.configView())
    // 各面板只提交修改过的个人字段，串行合并到上一次成功保存的配置。
    let saves: Promise<ActionResult> = Promise.resolve({ ok: true })
    orca.panels.handle('config.save', (input) => {
      const run = () => this.saveConfig(input)
      saves = saves.then(run, run)
      return saves
    })
    orca.panels.handle('secret.set', async ({ value }) => this.saveSecret(value))
    orca.panels.handle('secret.clear', async () => this.clearSecret())
    orca.panels.handle('bots.list', async () => this.listBots())
    orca.panels.handle('status.get', async () => this.statusView())
    orca.panels.handle('bridge.connect', async () => this.connect())
    orca.panels.handle('bridge.disconnect', async () => this.disconnect())
    orca.panels.handle('qr.start', async (input) => this.startQr(input?.domain))
    orca.panels.handle('qr.cancel', async ({ sessionId }) => {
      this.qrAuth.cancel(sessionId)
      return { ok: true }
    })

    // The two palette commands behind `contributes.commands`. The status bar
    // item runs `feishu-personal.reconnect`, so clicking it acts immediately. Orca
    // discards a command's return string in that path; the visible feedback is
    // the status-bar text and tooltip, which `setState` refreshes.
    orca.commands.register('feishu-personal.reconnect', async () => {
      const result = await this.connect()
      await this.applyStatusBar()
      return result.ok ? 'Feishu：已发起重新连接。' : `Feishu：${result.error ?? '连接失败。'}`
    })
    orca.commands.register('feishu-personal.status', async () => {
      // Refresh the visible tooltip as well as returning text for the command
      // palette / CLI. The log line carries no secret.
      await this.applyStatusBar()
      this.log(`已刷新状态栏：${CONNECTION_LABEL[this.state]}`)
      return this.commandStatus()
    })
  }

  /** Resolved lazily: a missing CLI should not stop the worker or the panel from opening. */
  private get cli(): OrcaCli {
    if (!this.cliInstance) this.cliInstance = createOrcaCli()
    return this.cliInstance
  }

  async init(): Promise<void> {
    await this.loadState()
    await this.mappings.warm().catch(error => this.log('预读会话状态失败：' + describeError(error)))
    if (this.config.appId && this.hasSecret) {
      void this.connect().catch(() => {})
    } else {
      this.syncPoller()
      this.setState('disconnected')
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.poller?.stop()
    this.qrAuth.cancelAll()
    const flushed = this.bridge?.stop() ?? this.mappings.threads.flush()
    this.bridge = null
    await Promise.all([flushed, this.closeChannel()])
    this.state = 'disconnected'
  }

  private async loadState(): Promise<void> {
    try {
      this.config = normalizeConfig(await this.orca.storage.get(STORAGE_KEYS.config))
    } catch (error) {
      this.config = { ...DEFAULT_CONFIG }
      this.log(`读取配置失败：${describeError(error)}`)
    }
    try {
      const secret = await this.orca.secrets.get(SECRET_KEY)
      this.hasSecret = typeof secret === 'string' && secret.length > 0
      if (secret) this.redactedSecrets.add(secret)
    } catch (error) {
      this.hasSecret = false
      this.log(`读取密钥状态失败：${describeError(error)}`)
    }
    try {
      this.lastRefused = normalizeRefused(await this.orca.storage.get(STORAGE_KEYS.lastRefused))
    } catch {
      this.lastRefused = null
    }
  }

  private configView(): ConfigView {
    return { ...this.config, hasSecret: this.hasSecret }
  }

  private statusView(): StatusView {
    return {
      state: this.state,
      pollerState: this.pollerState,
      pollerError: this.pollerError,
      error: this.lastError,
      lastRefused: this.lastRefused,
      appId: this.config.appId,
      hasSecret: this.hasSecret,
      botName: this.config.botName
    }
  }

  /** The status-bar command's answer: state and configuration, never a secret. */
  private commandStatus(): string {
    const bot = this.config.botName.trim() || '未选择'
    const appId = this.config.appId.trim() || '未配置'
    const error = this.lastError ? `；最近错误：${this.lastError}` : ''
    return `Feishu Bridge Personal：Bot WS ${CONNECTION_LABEL[this.state]}；${this.pollSummary()}；Bot：${bot}；App ID：${appId}；密钥：${
      this.hasSecret ? '已保存' : '未保存'
    }${error}`
  }

  /** 串行化所有配置落盘写入（config.save 与扫码授权 completeQrAuth 共用），防并发互相回写旧快照。 */
  private enqueueConfigWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.configSaveChain.then(task, task)
    this.configSaveChain = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  private saveConfig(input: ConfigSaveRequest): Promise<ActionResult> {
    return this.enqueueConfigWrite(() => this.saveConfigSerialized(input))
  }

  private async saveConfigSerialized(input: ConfigSaveRequest): Promise<ActionResult> {
    // 单个会议隔离项增量切换仅修改 Worker 最新配置中的 meetingExcludedBots，
    // 绝不读取调用方可能过期的白名单或路由字段，避免并发面板互相回写旧配置。
    if (input && 'meetingExcludedBotDelta' in input && input.meetingExcludedBotDelta) {
      const targetName =
        typeof input.meetingExcludedBotDelta.bot === 'string'
          ? input.meetingExcludedBotDelta.bot.trim()
          : ''
      const nextExcluded = targetName
        ? toggleBotName(
            this.config.meetingExcludedBots,
            targetName,
            input.meetingExcludedBotDelta.excluded === true
          )
        : this.config.meetingExcludedBots
      const next = normalizeConfig({ ...this.config, meetingExcludedBots: nextExcluded })
      try {
        await this.orca.storage.set(STORAGE_KEYS.config, next as unknown as JsonValue)
        this.config = next
      } catch (error) {
        this.log(`保存配置失败：${describeError(error)}`)
        return { ok: false, error: '保存配置失败，请查看插件日志。' }
      }
      this.postConfig()
      this.postStatus()
      void this.applyStatusBar()
      return { ok: true }
    }

    const fullInput = input as Exclude<ConfigSaveRequest, { meetingExcludedBotDelta: unknown }>
    const previousAppId = this.config.appId
    const previousOwner = this.config.ownerOpenId
    const previousDomain = this.config.domain
    const hasChannel = this.channel !== null || this.state === 'connecting'
    const nextMeetingExcluded =
      fullInput?.meetingExcludedBots !== undefined
        ? normalizeBotNameList(fullInput.meetingExcludedBots)
        : this.config.meetingExcludedBots

    const next = normalizeConfig({
      personalChats: fullInput?.personalChats ?? this.config.personalChats,
      ownerOpenId: fullInput?.ownerOpenId ?? this.config.ownerOpenId,
      personalSelfAtEnabled: fullInput?.personalSelfAtEnabled ?? this.config.personalSelfAtEnabled,
      personalPollIntervalSec: fullInput?.personalPollIntervalSec ?? this.config.personalPollIntervalSec,
      appId: fullInput?.appId,
      // 未提交平台时沿用上次保存的值。
      domain: fullInput?.domain ?? this.config.domain,
      botName: fullInput?.botName,
      dmAllowlist: normalizeStringList(fullInput?.dmAllowlist),
      groupsEnabled: fullInput?.groupsEnabled === true,
      groupAllowlist: normalizeStringList(fullInput?.groupAllowlist),
      groupSenderAllowlist: normalizeStringList(fullInput?.groupSenderAllowlist),
      groupReplyMode: fullInput?.groupReplyMode ?? this.config.groupReplyMode,
      routableBots: normalizeStringList(fullInput?.routableBots),
      meetingExcludedBots: nextMeetingExcluded,
      onItReaction: fullInput?.onItReaction ?? this.config.onItReaction,
      showProgress: fullInput?.showProgress,
      replyTimeoutMinutes: fullInput?.replyTimeoutMinutes
    })
    try {
      if (fullInput?.personalChats && next.personalChats.length !== fullInput.personalChats.length) {
        return { ok: false, error: '请填写有效且不重复的 chat_id 和完整规则。' }
      }
      await this.orca.storage.set(STORAGE_KEYS.config, next as unknown as JsonValue)
      this.config = next
      if (previousAppId !== next.appId || previousDomain !== next.domain) {
        this.resetIdentity()
        this.setState('disconnected')
        await this.closeChannel()
      } else if (previousOwner !== next.ownerOpenId) {
        const hadBridge = !!this.bridge
        this.resetBridge()
        if (hadBridge) this.ensureBridge()
      }
      this.syncPoller()
    } catch (error) {
      this.log(`保存配置失败：${describeError(error)}`)
      return { ok: false, error: '保存配置失败，请查看插件日志。' }
    }
    this.postConfig()
    this.postStatus()
    // A save changes the bot name and other tooltip fields; refresh the bar now
    // instead of waiting for the next connection-state transition.
    void this.applyStatusBar()
    if (
      (previousDomain !== next.domain && hasChannel && !fullInput?.skipReconnect) ||
      shouldReconnectOnSave({
        hasChannel,
        previousAppId,
        nextAppId: this.config.appId,
        skipReconnect: fullInput?.skipReconnect
      })
    ) {
      // A Feishu app has one connection; replacing the appId means reconnecting.
      // The panel's Connect button saves with skipReconnect and connects itself,
      // so this path only runs for a plain "save" with a new App ID.
      void this.connect().catch(() => {})
    }
    return { ok: true }
  }

  private async saveSecret(value: string): Promise<ActionResult> {
    const secret = typeof value === 'string' ? value.trim() : ''
    if (!secret) return { ok: false, error: 'App Secret 不能为空。' }
    try {
      const protection = await this.orca.host.call('secrets.protection')
      if (protection.status !== 'os-keyring') {
        return {
          ok: false,
          error: KEYRING_UNAVAILABLE.message
        }
      }
      await this.orca.secrets.set(SECRET_KEY, secret)
      this.redactedSecrets.add(secret)
      this.hasSecret = true
      this.postConfig()
      this.postStatus()
      return { ok: true, hasSecret: true }
    } catch {
      this.log('保存密钥失败')
      return { ok: false, error: SECRET_SAVE_FAILED }
    }
  }

  private async clearSecret(): Promise<ActionResult> {
    try {
      await this.orca.secrets.delete(SECRET_KEY)
      this.hasSecret = false
      this.postConfig()
      this.resetIdentity()
      await this.disconnect()
      this.syncPoller()
      this.postStatus()
      return { ok: true, hasSecret: false }
    } catch (error) {
      this.log(`清除密钥失败：${describeError(error)}`)
      return { ok: false, error: '清除密钥失败。' }
    }
  }

  private async startQr(domain: QrDomain | undefined): Promise<QrStartResult> {
    const result = await this.qrAuth.start({ domain: domain === 'lark' ? 'lark' : 'feishu' })
    return this.sanitizeQrError(result)
  }

  private sanitizeQrError<T extends QrStartResult | QrUpdateEvent>(value: T): T {
    return value.error ? { ...value, error: sanitizeCliText(this.redactSecrets(value.error)) } : value
  }

  /**
   * Persists the scanned app's credentials and reconnects. The secret goes
   * straight into the OS keychain; no panel-visible value carries it.
   */
  private async completeQrAuth(result: QrAuthResult): Promise<void> {
    // Same pre-check as the manual path: never fall back to plaintext.
    const protection = await this.orca.host.call('secrets.protection')
    if (protection.status !== 'os-keyring') {
      throw KEYRING_UNAVAILABLE
    }
    await this.orca.secrets.set(SECRET_KEY, result.appSecret)
    this.redactedSecrets.add(result.appSecret)
    this.hasSecret = true

    await this.enqueueConfigWrite(async () => {
      // The person who scanned is the owner: allow them in DM and in groups
      // without unblocking anyone else. The group sender list is strict, so
      // without this a freshly authorized app could not be used in any group.
      // normalizeStringList dedupes.
      const dmAllowlist = result.userOpenId
        ? normalizeStringList([...this.config.dmAllowlist, result.userOpenId])
        : this.config.dmAllowlist
      const groupSenderAllowlist = result.userOpenId
        ? normalizeStringList([...this.config.groupSenderAllowlist, result.userOpenId])
        : this.config.groupSenderAllowlist
      this.resetIdentity()
      this.config = normalizeConfig({
        ...this.config,
        appId: result.appId,
        domain: result.domain,
        dmAllowlist,
        groupSenderAllowlist
      })
      await this.orca.storage.set(STORAGE_KEYS.config, this.config as unknown as JsonValue)
      this.postConfig()
      this.postStatus()
    })
    await (qrRuntimeOverrides.connect ?? (() => this.connect()))()
  }

  private postQrUpdate(event: QrUpdateEvent): void {
    try {
      this.orca.panels.post('qr.update', this.sanitizeQrError(event))
    } catch {
      // No open panel.
    }
  }

  private async listBots(): Promise<{ bots: BotView[]; error?: string }> {
    try {
      const bots: BotInfo[] = await this.cli.listBots()
      return {
        bots: bots.map((bot) => ({
          id: bot.id,
          name: bot.name,
          agent: bot.agent,
          paused: bot.paused
        }))
      }
    } catch (error) {
      return { bots: [], error: sanitizeCliText(describeError(error)) }
    }
  }

  private resetIdentity() {
    this.identityVersion++
    this.outbound = undefined
    this.resetBridge()
  }

  private resetBridge() {
    this.chatNames.clear()
    void this.bridge?.stop()
    this.bridge = null
    void this.mappings.reset().catch(error => this.log('重置会话索引失败：' + describeError(error)))
    this.poller?.stop()
    this.poller = undefined
    this.pollerConfig = ''
    this.pollError = null
    this.userReplyError = null
  }

  private ensureBridge(): Bridge {
    if (this.bridge) return this.bridge
    const outbound = () => {
      if (!this.outbound || this.bridge !== bridge) throw new Error('Bot 客户端未配置')
      return this.outbound
    }
    const port: ChannelPort = {
      send: (chatId, input, options) => outbound().send(chatId, input, options),
      updateCard: (messageId, card) => outbound().updateCard(messageId, card),
      recallMessage: (messageId) => outbound().recallMessage(messageId),
      addReaction: (messageId, emoji) => outbound().addReaction(messageId, emoji),
      // Remove by the exact reaction id returned from addReaction. The
      // `removeReactionByEmoji` helper lists reactions first, which needs a
      // read scope the QR flow deliberately does not request.
      removeReaction: async (messageId, reactionId) => {
        await outbound().removeReaction(messageId, reactionId)
      }
    }
    const bridge: Bridge = new Bridge({
      gateway: this.cli,
      botClient: () => outbound().rawClient,
      userCli: this.userCli,
      meetings: this.userCli,
      userReferences: new ReferenceExpander(this.userCli),
      onUserError: error => {
        if (this.poller && this.bridge === bridge && (error || this.userReplyError)) {
          this.setPollStatus(error, 'reply')
        }
      },
      channel: port,
      mappings: this.mappings,
      getConfig: () => this.config,
      log: (message) => this.log(message),
      onRefused: (refused) => this.recordRefused(refused),
      references: new ReferenceExpander({
        fetchRawMessage: (messageId) => outbound().fetchRawMessage(messageId)
      })
    })
    this.bridge = bridge
    return bridge
  }

  private get pollerError() {
    return this.pollError ?? this.userReplyError
  }

  private get pollerState(): StatusView['pollerState'] {
    return this.pollerError ? 'error' : this.poller ? 'running' : 'off'
  }

  private pollSummary() {
    return 'User Poller ' + this.pollerState + (this.pollerError ? ' · ' + this.pollerError : '')
  }

  private setPollStatus(error: string | null, source: 'poll' | 'reply' = 'poll') {
    // 只读轮询成功不能证明本人发送权限已恢复。
    const reason = error ? sanitizeCliText(this.redactSecrets(error), 120) : null
    if (source === 'reply') this.userReplyError = reason
    else this.pollError = reason
    if (reason) this.log(this.pollSummary())
    // 空闲周期状态未变化时跳过重复的面板广播与状态栏 IPC
    const sig = `${this.pollerState}|${this.pollerError ?? ''}`
    if (sig === this.lastPollerSig && !reason) return
    this.lastPollerSig = sig
    this.postStatus()
    void this.applyStatusBar()
  }

  private syncPoller() {
    const config = this.config
    const key = JSON.stringify([config.appId, config.ownerOpenId, config.personalChats,
      config.personalPollIntervalSec, config.personalSelfAtEnabled])
    if (key === this.pollerConfig && (this.poller || !config.personalSelfAtEnabled)) return
    this.pollerConfig = key
    this.poller?.stop()
    this.poller = undefined
    this.userReplyError = null
    if (!config.personalSelfAtEnabled) return this.setPollStatus(null)
    if (!/^ou_[a-zA-Z0-9_-]+$/.test(config.ownerOpenId) || !config.personalChats.length) {
      return this.setPollStatus('请配置 Owner open_id 和会话白名单')
    }
    try {
      const bridge = this.ensureBridge()
      this.poller = new UserPollSource({
        config, storage: this.storage, threads: this.mappings.threads, cli: this.userCli,
        botOpenId: () => {
          // WS 尚未完成身份解析时 SDK 会抛错，不能阻塞本人轮询。
          try { return this.outbound?.getBotIdentity().openId } catch { return undefined }
        },
        accept: message => bridge.handleMessage(message),
        logDrop: reason => this.logDrop(reason),
        seed: ids => this.mappings.messages.seed(ids),
        status: error => this.setPollStatus(error)
      })
      this.setPollStatus(null)
      this.poller.start()
    } catch (error) {
      this.setPollStatus(describeError(error))
    }
  }

  private connect(): Promise<ActionResult> {
    const version = this.identityVersion
    const obsolete = () => this.disposed || version !== this.identityVersion
    const cancelled = { ok: false, error: '连接已取消。' }
    const run = async (): Promise<ActionResult> => {
      if (obsolete()) return cancelled
      this.setState('connecting')
      this.chatNames.clear()
      await this.closeChannel()

      const appId = this.config.appId.trim()
      let secret = ''
      try {
        secret = (await this.orca.secrets.get(SECRET_KEY)) ?? ''
        if (secret) this.redactedSecrets.add(secret)
      } catch (error) {
        if (obsolete()) return cancelled
        this.log(`读取密钥失败：${describeError(error)}`)
        return this.connectFailed('无法读取已保存的 App Secret。')
      }
      if (obsolete()) return cancelled
      if (!appId) return this.connectFailed('请填写 App ID。')
      if (!secret) return this.connectFailed('请先保存 App Secret。')

      try {
        this.ensureBridge()
      } catch (error) {
        return this.connectFailed(describeError(error))
      }

      let channel: LarkChannel | null = null
      try {
        // 延迟初始化重型飞书 SDK，未配置应用或仅走个人自 @ 时省去启动加载耗时与堆占用。
        const [{ createLarkChannel }, { Domain }] = await Promise.all([
          import('@larksuite/channel'),
          import('@larksuiteoapi/node-sdk')
        ])
        if (obsolete()) return cancelled
        const domain = this.config.domain === 'lark' ? Domain.Lark : Domain.Feishu
        const logger = createRedactingLogger({ secrets: [secret, ...this.redactedSecrets] })
        channel = createLarkChannel({
          appId,
          appSecret: secret,
          // `createLarkChannel` takes the Domain enum; `registerApp` takes a
          // host string. Do not mix the two shapes up.
          domain,
          transport: 'websocket',
          source: 'orca-feishu-bridge-personal',
          resolveSenderNames: true,
          // The bridge applies its own allowlists. requireMention drops group
          // messages without a direct @bot before they reach us, including
          // @all-only ones. respondToMentionAll must stay true: turning it off
          // would also drop @all + @bot, so that combination reaches policy,
          // which refuses @all-only explicitly and allows a direct @bot.
          policy: { dmMode: 'open', requireMention: true, respondToMentionAll: true },
          safety: CHANNEL_SAFETY,
          outbound: { textChunkLimit: 5000 },
          // The SDK logs the raw AxiosError on a failed tenant_access_token
          // request, including the request body with app_secret. Redact it
          // structurally, and ask for LoggerLevel.fatal (0) as well; the SDK's
          // inner Client falls back to info for 0, so the logger still matters.
          logger,
          loggerLevel: 0 as never
        })
        this.outbound = channel
        this.syncPoller()
        this.attachChannelHandlers(channel)
        await channel.connect()
        if (this.disposed || channel !== this.outbound) {
          // 连接期间插件停止或应用身份已变更。
          await channel.disconnect().catch(() => {})
          return cancelled
        }
      } catch (error) {
        try {
          await channel?.disconnect()
        } catch {
          // Ignore cleanup failure.
        }
        if (obsolete()) return cancelled
        return this.connectFailed(describeError(error))
      }

      this.channel = channel
      this.setState('connected')
      return { ok: true }
    }

    const next = this.connectChain.then(run, run)
    this.connectChain = next.catch(() => ({ ok: false, error: '连接失败。' }))
    return next
  }

  private disconnect(): Promise<ActionResult> {
    const run = async (): Promise<ActionResult> => {
      await this.closeChannel()
      await this.mappings.threads.flush().catch(error => this.log('保存话题活跃时间失败：' + describeError(error)))
      this.setState('disconnected')
      return { ok: true }
    }
    const next = this.connectChain.then(run, run)
    this.connectChain = next.catch(() => ({ ok: false, error: '断开失败。' }))
    return next
  }

  private async closeChannel(): Promise<void> {
    const channel = this.channel
    this.channel = null
    if (!channel) return
    try {
      await channel.disconnect()
    } catch (error) {
      this.log(`断开连接失败：${describeError(error)}`)
    }
  }

  private connectFailed(error: string): ActionResult {
    this.syncPoller()
    const message = sanitizeCliText(this.redactSecrets(error)) || '连接失败。'
    this.setState('error', message)
    return { ok: false, error: message }
  }

  private attachChannelHandlers(channel: LarkChannel): void {
    channel.on('message', (message) => this.onMessage(channel, message))
    channel.on('error', (error) => {
      if (this.disposed || channel !== this.outbound) return
      this.setState('error', sanitizeCliText(error.message) || 'Feishu 连接错误。')
    })
    channel.on('reconnecting', () => {
      if (this.disposed || channel !== this.outbound) return
      // The SDK owns reconnection; never open a second channel here.
      this.setState('connecting')
    })
    channel.on('reconnected', () => {
      if (this.disposed || channel !== this.outbound) return
      this.setState('connected')
    })
  }

  private onMessage(channel: LarkChannel, message: NormalizedMessage): void {
    if (this.disposed || !this.bridge || this.outbound !== channel) return
    const bridge = this.bridge
    if (!message?.chatId) return
    if (!validRoute(message.messageId, message.rootId, message.threadId)) return this.logDrop('invalid_route')

    try {
      const identity = channel.getBotIdentity()
      if (identity?.openId && message.senderId === identity.openId) return
    } catch {
      // Identity is unavailable before connect; ignore.
    }

    void (async () => {
      let chatName: string | undefined
      if (
        message.chatType === 'group' &&
        this.config.groupsEnabled &&
        this.config.groupAllowlist.includes(message.chatId)
      ) {
        chatName = await this.resolveChatName(channel, message.chatId)
      }
      if (this.outbound !== channel || this.bridge !== bridge) return
      const item = fromChannel(message, chatName)
      const decision = await bridge.handleMessage(item)
      if (decision && !decision.allowed && decision.reason !== 'duplicate' && decision.reason !== 'pending') {
        this.logDrop(decision.reason)
      }
    })().catch((error) => {
      if (error instanceof RouteConflictError) this.logDrop('route_conflict')
      else this.log(`消息处理异常：${describeError(error)}`)
    })
  }

  private async resolveChatName(
    channel: LarkChannel,
    chatId: string
  ): Promise<string | undefined> {
    if (this.chatNames.has(chatId)) return this.chatNames.get(chatId)
    const bridge = this.bridge
    let name: string | undefined
    try {
      const info = await channel.getChatInfo(chatId)
      name = typeof info?.name === 'string' ? info.name : undefined
    } catch {
      name = undefined
    }
    if (this.bridge !== bridge || this.outbound !== channel) return undefined
    if (this.chatNames.size >= 200) this.chatNames.clear()
    this.chatNames.set(chatId, name)
    return name
  }

  /**
   * The panel helper is best-effort and unauthenticated: any Feishu user can
   * trigger a refusal. `RefusedRecorder` bounds storage writes and status
   * pushes to once per conversation per window.
   */
  private getRefusedRecorder(): RefusedRecorder {
    if (!this.refusedRecorder) {
      this.refusedRecorder = new RefusedRecorder({
        initial: this.lastRefused,
        write: async (value) => {
          await this.orca.storage.set(STORAGE_KEYS.lastRefused, value as unknown as JsonValue)
        },
        notify: (value) => {
          this.lastRefused = value
          this.postStatus()
        }
      })
    }
    return this.refusedRecorder
  }

  private async recordRefused(refused: LastRefused): Promise<void> {
    await this.getRefusedRecorder().record(refused)
  }

  private logDrop(reason: string): void {
    // 路由异常按原因每分钟记录一次，不消耗普通策略拒绝的配额。
    if (reason === 'invalid_route' || reason === 'route_conflict') {
      if (!this.routeDrops.first(reason)) return
    } else {
      if (this.loggedDrop >= 50) return
      this.loggedDrop += 1
    }
    this.log(`丢弃消息：${reason}`)
  }

  /** Removes every secret seen this run from text shown in UI/log surfaces. */
  private redactSecrets(text: string): string {
    // 新旧密钥有公共前缀时优先替换完整长值。
    return scrubSecrets(text, [...this.redactedSecrets].sort((a, b) => b.length - a.length), '[已隐藏]')
  }

  private setState(state: ConnectionState, error: string | null = null): void {
    this.state = state
    this.lastError = error === null ? null : this.redactSecrets(error)
    this.postStatus()
    void this.applyStatusBar()
  }

  private postConfig(): void {
    try {
      this.orca.panels.post('config.changed', this.configView())
    } catch {
      // 当前没有打开的面板。
    }
  }

  private postStatus(): void {
    try {
      this.orca.panels.post('status.changed', this.statusView())
    } catch {
      // No open panel.
    }
  }

  /**
   * A live, single-line summary for the status-bar tooltip. It names the
   * connection state, the selected bot and the last sanitized error, and never
   * includes the App Secret or a raw allowlist id.
   */
  private statusBarTooltip(): string {
    const bot = sanitizeCliText(this.config.botName).trim() || '未选择 Bot'
    const error = this.lastError
      ? ` · 错误：${truncateUtf16(sanitizeCliText(this.lastError), 100)}`
      : ''
    return truncateUtf16(
      `Feishu Bridge Personal · Bot WS ${CONNECTION_LABEL[this.state]} · ${this.pollSummary()} · Bot：${bot}${error}`,
      180
    )
  }

  private async applyStatusBar(): Promise<void> {
    const entry = STATUS_BAR[this.state]
    try {
      await this.orca.host.call('statusBar.update', {
        id: STATUS_BAR_ID,
        text: this.pollerState === 'off' ? entry.text
          : 'Bot ' + CONNECTION_LABEL[this.state] + ' · 本人' + (this.pollerState === 'error' ? '异常' : '轮询中'),
        icon: STATUS_BAR_ICON,
        tone: this.pollerState === 'error' ? 'danger' : entry.tone,
        tooltip: this.statusBarTooltip()
      })
    } catch {
      // The desktop app may not be presenting a status bar yet; not fatal.
    }
  }

  private log(message: string): void {
    try {
      this.orca.log(sanitizeCliText(this.redactSecrets(message), 500))
    } catch {
      // Logging must never break the bridge.
    }
  }
}

let runtime: FeishuBridgeRuntime | null = null

export default async function activate(orca: OrcaWorkerApi): Promise<void> {
  // Corporate TLS interception: trust the same roots the OS/browser trusts
  // before any SDK request runs. Counts only; certificate data never reaches
  // the log.
  const ca = installSystemCaTrust()
  try {
    orca.log(
      ca.installed
        ? `已合并系统根证书（system ${ca.system} 个，共 ${ca.total} 个）`
        : '未能合并系统根证书，TLS 校验仍使用 Node 默认根证书。'
    )
  } catch {
    // Logging must not block activation.
  }
  runtime = new FeishuBridgeRuntime(orca)
  await runtime.init()
}

export async function deactivate(): Promise<void> {
  const current = runtime
  runtime = null
  await current?.dispose()
}
