// 按话题或聊天排队，同一 Bot 只串行创建与发现。
import { Delivery, DeliveryUnauthorizedError, neutralizeMentions, type DeliveryPorts } from './delivery'
import { OwnerConflictError, threadKey } from './thread-session'
import { validRoute, type IncomingMessage } from './incoming'
export type { IncomingMessage } from './incoming'
import { randomUUID } from 'node:crypto'
import { chunkText, stripAnsi, stripAnsiSequences, truncateUtf16 } from './chunk'
import { collapseInlineUnrenderable, sanitizeHandoffText } from './text'
import { Deduper } from './dedup'
import { discoverNewChat } from './discovery'
import { MappingStore } from './mapping'
import {
  evaluatePolicy,
  isAllowlistRefusal,
  type Decision,
  personalTrigger,
  sessionAuthorizationError
} from './policy'
import {
  appendHandoffRef,
  emptyTranscriptSnapshot,
  handoffEntryIndex,
  handoffReplyText,
  progressView,
  transcriptChanged,
  transcriptSnapshot,
  type BotChatView,
  type ProgressView,
  type TranscriptEntry,
  type TranscriptSnapshot
} from './replies'
import { normalizeReplyTimeoutMinutes, type BridgeConfig } from './config'
import type { LastRefused } from './protocol'
import { sanitizeCliText, type ReadReplyResult } from './cli'
import { mappingKey, resolveRoute, type RouteCommand } from './route'
import { READ_ONLY_SUMMARY_INSTRUCTION, type ReferenceContext, type ReferenceRequest } from './reference'
import {
  ProgressCard,
  ProgressCards,
  buildProgressCard,
  redactSecrets,
  type ProgressCardBinding
} from './progress'
import { JournalProgressReader, type JournalCursor, type JournalProgress } from './journal'
import {
  buildMeetingsCard,
  buildNoticeCard,
  buildResetCard,
  type CardMessage,
  type ChatListItemView,
  type MeetingCardRow
} from './cards'
import { acquireImmediateLock, withKeyedLock, withSortedKeyedLocks } from './bridge/locks'
import { handleChatsCommand, handleUseCommand } from './commands/chats'
import { handleStatusCommand } from './commands/status'
import type { CommandHost, PinnedUseCapture } from './commands/types'
import {
  formatMeetingContext,
  type ActiveMeeting,
  type MeetingPort
} from './meeting'

export interface BridgeGateway {
  listChats(bot: string): Promise<BotChatView[]>
  readReply(chatId: string): Promise<ReadReplyResult>
  sendHandoff(options: { bot: string; chat: string; subject: string; body: string }): Promise<void>
  /**
   * Maps a subject to the title the CLI will actually create. The Windows
   * `.cmd` path sanitizes it, so discovery must look for the same value;
   * gateways that never rewrite the subject can omit this.
   */
  chatSubject?(subject: string): string
}

export interface ChannelPort {
  send(
    chatId: string,
    input: { markdown: string } | { text: string } | { card: object },
    options?: { replyTo?: string }
  ): Promise<{ messageId?: string } | unknown>
  /** In-place card update; must exist before the bridge posts a progress card. */
  updateCard?(messageId: string, card: object): Promise<void>
  recallMessage?(messageId: string): Promise<void>
  /** Adds an emoji reaction; returns the reaction id the platform assigned. */
  addReaction?(messageId: string, emojiType: string): Promise<string>
  /** Removes exactly the bot reaction we added, by its reaction id. */
  removeReaction?(messageId: string, reactionId: string): Promise<void>
}

/** The reference expander seam; `ReferenceExpander` implements it. */
export interface ReferencePort {
  expand(request: ReferenceRequest): Promise<ReferenceContext>
}

/** A reaction fallback the tenant may accept; the first working one wins. */
export const REACTION_FALLBACKS = ['OnIt', 'EYES', 'THUMBSUP'] as const

/** The exact bot reaction added for one turn, so removal never needs a read. */
export interface ReactionHandle {
  emoji: string
  reactionId: string
}

/** Where a turn's replies, cards and notices go, and an optional AppLink back. */
export interface ReplyTarget {
  /** Empty when a private reply cannot be addressed (no `ou_` open_id). */
  chatId: string
  replyTo?: string
  /** Appended to text replies; one-click jump back to the original group. */
  appendLink: string
  /** The group-triggered turn answers only in the sender's DM. */
  privateMode: boolean
}

export interface BridgeOptions {
  pollIntervalMs?: number
  /** Test/development override for the wait; production uses the saved config. */
  replyTimeoutMs?: number
  newChatTimeoutMs?: number
  newChatPollMs?: number
  chunkLimit?: number
  staleMs?: number
  /** Pending messages one Feishu chat may hold; 0 disables the cap. */
  queueLimit?: number
  /** Minimum gap between two "queue full / too fast" notices in one chat. */
  queueNoticeIntervalMs?: number
  /** Burst size of the per-sender token bucket; 0 disables rate limiting. */
  senderRateLimit?: number
  /** Window over which the per-sender bucket refills. */
  senderRateWindowMs?: number
}

const DEFAULTS = {
  newChatTimeoutMs: 10_000,
  newChatPollMs: 400,
  chunkLimit: 4000,
  staleMs: 5 * 60 * 1000,
  queueLimit: 20,
  queueNoticeIntervalMs: 30_000,
  senderRateLimit: 10,
  senderRateWindowMs: 60_000
}

export const NOTIFY = {
  noBot: '尚未选择 Orca Bot。请在 Orca 的 Feishu 面板中选择一个 Bot。',
  createFailed: '未能在 Orca 中创建 Bot 会话。请检查所选 Bot 是否可用，然后重试。',
  chatListFailed: '暂时无法读取 Orca Bot 会话，请稍后重试。',
  timedOut: '⏱ 等待机器人回复超时。请稍后在 Orca 中查看结果。',
  forwardFailed: '机器人回复转发失败，请稍后在 Orca 中查看。',
  queueFull: '当前消息较多，请稍后再试。',
  senderRateLimited: '发送过于频繁，请稍后再试。',
  resetFailed: '重置会话映射失败，请稍后重试。',
  newChatStarted: '已重置当前会话映射。下一条消息会新建一个 Orca 聊天。',
  emptyRoutedRequest: '请在 /Bot 名称后写明需求，例如 /BotName 帮我总结这段内容。',
  privateUnavailable: '无法私聊原消息发送者（缺少 ou_ open_id），本次群聊触发不回复。',
  mergeForwardSummary: READ_ONLY_SUMMARY_INSTRUCTION
} as const

/** One-click jump back to the group a private reply came from. */
export function groupAppLink(chatId: string, domain: 'feishu' | 'lark'): string {
  const host = domain === 'lark' ? 'applink.larksuite.com' : 'applink.feishu.cn'
  return `https://${host}/client/chat/open?openChatId=${encodeURIComponent(chatId)}`
}

/**
 * A short, single-line title built only from names, never from message text.
 *
 * Orca writes a chat name by dropping lone surrogates and collapsing the
 * UNRENDERABLE_RUN classes (whitespace, Cc, Zl, Zp, non-joiner Cf) into one
 * space. Apply the same rules here before the budget cut, otherwise the
 * subject keeps a character (U+200B, U+0001, U+0085…) that the title replaces
 * with a space, and discovery's `includes(subject)` would never match.
 */
export function sanitizeLabel(
  raw: string | undefined | null,
  fallback: string,
  maxLength = 60
): string {
  const cleaned = collapseInlineUnrenderable(stripAnsiSequences(raw ?? '')).trim()
  return truncateUtf16(cleaned, maxLength).trimEnd() || fallback
}

// 80 - 31（插件地址）- 8（Feishu: ）- 11（空格和随机标记）。
export const SUBJECT_LABEL_MAX = 30

export function buildSubject(message: IncomingMessage): string {
  return `Feishu: ${sanitizeLabel(
    message.senderName || message.chatName,
    'message',
    SUBJECT_LABEL_MAX
  )}`
}

/**
 * A group message may only receive the private detail card when its sender's
 * `open_id` is in the DM allowlist. `senderId` falls back to `user_id` or
 * `union_id` when the event omits `open_id`; those cannot receive a bot DM we
 * can address, so the check fails closed. Group allowlists authorize the whole
 * chat, never an individual member.
 */
export function isTrustedDetailSender(message: IncomingMessage, config: BridgeConfig): boolean {
  const senderId = typeof message.senderId === 'string' ? message.senderId.trim() : ''
  if (!senderId.startsWith('ou_')) return false
  return config.dmAllowlist.includes(senderId)
}

export function buildBody(
  message: IncomingMessage,
  requestText: string | undefined = message.content,
  reference: ReferenceContext | null = null
): string {
  const sender = sanitizeLabel(message.senderName, '用户')
  // Keep Markdown structure (`\n`, `\t`) but drop C1/bidi/format controls and
  // NUL so an untrusted message cannot disguise the handoff body in Orca.
  const text = sanitizeHandoffText(requestText ?? '').trim()
  const headline =
    message.chatType === 'p2p'
      ? `[Feishu DM] ${sender}: ${text}`
      : `[Feishu group] ${sanitizeLabel(message.chatName, '群聊')} / ${sender}: ${text}`
  // A record-only turn must only be summarized, never executed. The marker is
  // part of the body so it is visible to the bot before the reference block.
  const readOnly =
    message.rawContentType === 'merge_forward' && text === '' ? `\n\n${NOTIFY.mergeForwardSummary}` : ''
  const references = reference && reference.text ? `\n\n${reference.text}` : ''
  return [headline + readOnly + references,
    '桥接提示：请在聊天中直接输出最终回复，不要调用 orca orchestration reply。'].join('\n\n')
}

/**
 * A per-message marker attached to the handoff body. The same Feishu text sent
 * twice yields the same body prefix; only this ref tells the two turns apart,
 * so a late reply (or a repeated-text handoff) cannot be attributed across
 * turns. The Feishu message id is unique; a nonce covers a missing one.
 */
export function handoffRefFor(message: IncomingMessage): string {
  const id =
    typeof message.messageId === 'string'
      ? message.messageId.replace(/[\r\n[\]]+/g, '').trim().slice(0, 120)
      : ''
  return id || randomUUID()
}

/** The DM detail card's header context: which group and message it belongs to. */
export function detailContext(message: IncomingMessage): string {
  const group = sanitizeLabel(message.chatName, '群聊')
  const summary = sanitizeLabel(message.content, '（无文本）')
  return `群：${group}\n原消息：${summary}`
}

interface PinnedMeetingCapture {
  meetingScope: string
  index: number
  meeting: ActiveMeeting | null
  missingSnapshot: boolean
}

interface QueueState {
  items: {
    item: IncomingMessage
    privateOnly: boolean
    pinnedMeeting?: PinnedMeetingCapture
    pinnedUse?: PinnedUseCapture
  }[]
  running: boolean
}

export interface BridgeDeps extends DeliveryPorts {
  userReferences?: ReferencePort
  /** 用户身份只读飞书会议能力，用于 /meet 命令；缺省时提示未启用。 */
  meetings?: MeetingPort
  gateway: BridgeGateway
  onRefused?: (refused: LastRefused) => void | Promise<void>
  dedup?: Deduper
  options?: BridgeOptions
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  /** Rich progress from the local Orca chat log; tests inject this. */
  journal?: JournalProgressReader
  /** Quoted/forwarded reference expansion; absent disables it. */
  references?: ReferencePort
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

const DM_REMIND_FIRST_TURN = 15
const DM_REMIND_STEP = 5
const MIN_REAL_EPOCH_MS = 1_000_000_000_000
const MAX_SNAPSHOT_CHATS = 200
const MAX_CHATS_DISPLAY = 10

function localDayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function summarizeRequestLabel(text: string): string {
  return sanitizeLabel(redactSecrets(text), '', 42)
}

function sanitizeMeetingTopic(topic: string | undefined | null): string {
  return sanitizeLabel(redactSecrets(topic ?? ''), '进行中的会议', 60)
}

function setBoundedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize = MAX_SNAPSHOT_CHATS): void {
  map.delete(key)
  if (map.size >= maxSize) {
    const oldest = map.keys().next().value
    if (oldest !== undefined) map.delete(oldest)
  }
  map.set(key, value)
}

export class Bridge {
  private readonly delivery: Delivery
  private readonly userReferences?: ReferencePort
  private readonly meetings?: MeetingPort
  private readonly creating = new Map<string, Promise<void>>()
  private readonly gateway: BridgeGateway
  private readonly channel: ChannelPort
  private readonly mappings: MappingStore
  private readonly getConfig: () => BridgeConfig
  private readonly log: (message: string) => void
  private readonly onRefused?: (refused: LastRefused) => void | Promise<void>
  private readonly dedup: Deduper
  private readonly pollIntervalMs?: number
  /** An explicit test/dev wait; when absent, the saved config decides. */
  private readonly replyTimeoutOverrideMs: number | undefined
  private readonly newChatTimeoutMs: number
  private readonly newChatPollMs: number
  private readonly chunkLimit: number
  private readonly staleMs: number
  private readonly queueLimit: number
  private readonly queueNoticeIntervalMs: number
  private readonly senderRateLimit: number
  private readonly senderRateWindowMs: number
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly references: ReferencePort | null
  private journal: JournalProgressReader | null
  private journalResolved: boolean

  private readonly queues = new Map<string, QueueState>()
  /** Per-sender token buckets; keyed by sender id. */
  private readonly senderBuckets = new Map<string, { tokens: number; updatedAt: number }>()
  /** Last drop notice per Feishu chat, so a flood cannot also flood notices. */
  private readonly lastDropNoticeAt = new Map<string, number>()
  /** 最近一次 /chats 输出的编号快照，供 /use <序号> 精确切换。 */
  private readonly chatSnapshots = new Map<string, ChatListItemView[]>()
  /** 最近一次 /meet 列出的活跃会议顺序缓存，供 /meet <序号> 对齐。 */
  private readonly meetingSnapshots = new Map<string, ActiveMeeting[]>()
  /** 按会议作用域+Bot+meetingId 串行化会议游标读取、派单与保存，防并发覆盖。 */
  private readonly meetingLocks = new Map<string, Promise<void>>()
  /** 按实际 Orca 会话 ID 串行化复用回合，防止 /use 切入会议会话后与 /meet 并发导致回答错配。 */
  private readonly chatTurnLocks = new Map<string, Promise<void>>()
  /** 已确认结束的会议（scope + meetingId），防止并发问询在结束清理后复活旧绑定。 */
  private readonly endedMeetings = new Map<string, number>()
  private readonly idleWaiters: Array<() => void> = []
  private stopped = false

  constructor(deps: BridgeDeps) {
    this.gateway = deps.gateway
    this.channel = deps.channel
    this.mappings = deps.mappings
    this.getConfig = deps.getConfig
    this.log = deps.log
    this.onRefused = deps.onRefused
    this.dedup = deps.dedup ?? new Deduper()
    this.pollIntervalMs = deps.options?.pollIntervalMs
    this.replyTimeoutOverrideMs = deps.options?.replyTimeoutMs
    this.newChatTimeoutMs = deps.options?.newChatTimeoutMs ?? DEFAULTS.newChatTimeoutMs
    this.newChatPollMs = deps.options?.newChatPollMs ?? DEFAULTS.newChatPollMs
    this.chunkLimit = deps.options?.chunkLimit ?? DEFAULTS.chunkLimit
    this.staleMs = deps.options?.staleMs ?? DEFAULTS.staleMs
    this.queueLimit = deps.options?.queueLimit ?? DEFAULTS.queueLimit
    this.queueNoticeIntervalMs =
      deps.options?.queueNoticeIntervalMs ?? DEFAULTS.queueNoticeIntervalMs
    this.senderRateLimit = deps.options?.senderRateLimit ?? DEFAULTS.senderRateLimit
    this.senderRateWindowMs =
      deps.options?.senderRateWindowMs ?? DEFAULTS.senderRateWindowMs
    this.now = deps.now ?? Date.now
    this.delivery = new Delivery(deps, this.now)
    this.userReferences = deps.userReferences
    this.meetings = deps.meetings
    this.sleep = deps.sleep ?? defaultSleep
    this.references = deps.references ?? null
    this.journal = deps.journal ?? null
    this.journalResolved = deps.journal !== undefined
  }

  /**
   * Applies policy and dedup, then admits the message to its Feishu chat's
   * queue. Returns the decision so callers and tests can see why a message was
   * dropped, including when the queue is full or the sender is over its rate.
   */
  async handleMessage(message: IncomingMessage): Promise<Decision> {
    if (this.stopped) return { allowed: false, reason: 'stale' }
    const config = this.getConfig()
    const privateOnly = message.chatType === 'group' && config.groupReplyMode === 'owner-dm'
    const now = this.now()
    if (!validRoute(message.messageId, message.rootId, message.threadId)) {
      return { allowed: false, reason: 'invalid_route' }
    }
    if (message.content?.trimStart().startsWith('[Orca · ') ||
        this.dedup.has(message.messageId, now)) return { allowed: false, reason: 'duplicate' }
    const original = message
    const fromPoller = message.source === 'user'
    const rule = config.personalChats.find(r => r.chatId === message.chatId && r.chatType === message.chatType)
    const bound = message.rootId || message.threadId
      ? await this.mappings.threads.find(config.appId, message.chatId, message.rootId, message.threadId)
      : undefined
    if (this.stopped) return { allowed: false, reason: 'stale' }
    if (bound && (bound.ownerId !== message.senderId || !this.authorized(message, bound))) {
      return { allowed: false, reason: 'not_owner' }
    }
    const trigger = rule && personalTrigger(message, config, rule, !!bound && fromPoller)
    const personal = !!trigger
    if (!trigger && (fromPoller || (bound?.personal && !message.mentionedBot))) return { allowed: false, reason: 'no_mention' }
    if (trigger) message = { ...message, content: trigger.content }
    const decision = evaluatePolicy(message, config, { now, staleMs: this.staleMs }, !!trigger)
    if (!decision.allowed) {
      if (isAllowlistRefusal(decision.reason)) {
        // A sender blocked by the strict group sender list is the one worth
        // adding there; a blocked group names its chat id instead.
        const groupSenderRefused = decision.reason === 'group_sender_not_allowed'
        const refused: LastRefused = {
          kind:
            message.chatType === 'p2p'
              ? 'dm'
              : groupSenderRefused
                ? 'group-sender'
                : 'group',
          id:
            message.chatType === 'p2p' || groupSenderRefused
              ? message.senderId
              : message.chatId,
          at: this.now()
        }
        try {
          await this.onRefused?.(refused)
        } catch {
          // Recording the helper must never block message handling.
        }
      }
      return decision
    }
    let paused = false
    const threaded = bound || personal || (message.chatType === 'group' && config.groupReplyMode === 'thread')
    if (threaded) {
      const route = resolveRoute(message.content ?? '', config.botName, config.routableBots)
      const botName = (route.kind !== 'message' && route.bot) || config.botName
      message = { ...message, session: bound ?? {
        appId: config.appId, chatId: message.chatId, rootMessageId: message.rootId || message.messageId,
        ...(message.threadId ? { threadId: message.threadId } : {}),
        botName, orcaChatId: null, replyAs: personal && rule ? rule.replyAs : 'bot',
        personal, ownerId: message.senderId, createdAt: message.createTime || now,
        lastActiveAt: now, status: 'active'
      } }
      paused = bound?.status === 'paused' && (!!trigger && trigger.automatic ||
        (route.kind !== 'new' && route.kind !== 'status'))
    }
    const session = message.session
    // 暂停期间收到的普通消息直接记入 inbox，不能等发送结束再按已解锁的状态重试。
    const key = session && !paused ? threadKey(session) : ''
    const state = await this.mappings.messages.admit(message.messageId, key, now,
      !paused && !!trigger && trigger.automatic, fromPoller || !key ? undefined : async () => {
        try {
          await this.handleMessage(original)
        } catch (error) {
          this.log('重试话题消息失败：' + describeError(error))
        }
      })
    if (state === 'queue_full') this.log('话题待重试消息已达上限。')
    if (state === 'duplicate' || state === 'pending' || state === 'queue_full') {
      return { allowed: false, reason: state }
    }
    if (paused) return { allowed: false, reason: 'paused' }
    let reserved = true
    try {
      if (this.stopped) return { allowed: false, reason: 'stale' }
      if (session) {
        if (state === 'paused') {
          await this.mappings.threads.save(session, { status: 'paused' })
          reserved = false
          this.log('自动续聊触发过快，已暂停该话题，请显式发送 /new 重置。')
          return { allowed: false, reason: 'paused' }
        }
        message.session = await this.mappings.threads.save(session, {
          lastActiveAt: now, ...(message.threadId ? { threadId: message.threadId } : {})
        })
        if (message.session.ownerId !== message.senderId) return { allowed: false, reason: 'not_owner' }
      }
      if (this.stopped) return { allowed: false, reason: 'stale' }
      reserved = false
    } catch (error) {
      if (error instanceof OwnerConflictError) return { allowed: false, reason: 'not_owner' }
      throw error
    } finally {
      if (reserved) {
        try {
          await this.mappings.messages.rollback([{ id: message.messageId, key }])
        } catch (error) {
          this.log('撤销消息占用失败：' + describeError(error))
        }
      }
    }
    this.dedup.add(message.messageId, now)
    // 若入队消息带会议编号或 /use 会话编号，在入队瞬间固定快照目标，避免排队期间并发刷新改变编号含义。
    let pinnedMeeting: PinnedMeetingCapture | undefined
    let pinnedUse: PinnedUseCapture | undefined
    const preRoute = resolveRoute(message.content ?? '', config.botName.trim(), config.routableBots)
    if (preRoute.kind === 'meet' && preRoute.index !== null) {
      const scope = config.ownerOpenId.trim()
      const snap = scope ? this.meetingSnapshots.get(scope) : undefined
      pinnedMeeting = {
        meetingScope: scope,
        index: preRoute.index,
        meeting: snap && snap.length > 0 ? (snap[preRoute.index - 1] ?? null) : null,
        missingSnapshot: !snap || snap.length === 0
      }
    } else if (preRoute.kind === 'use' && preRoute.index !== null) {
      const snap = this.chatSnapshots.get(message.chatId)
      pinnedUse = {
        chatId: message.chatId,
        index: preRoute.index,
        chosen: snap && snap.length > 0 ? (snap.find((entry) => entry.index === preRoute.index) ?? null) : null,
        missingSnapshot: !snap || snap.length === 0
      }
    }
    const admission = this.enqueue(message, !session && privateOnly, pinnedMeeting, pinnedUse)
    if (admission === 'queued') return decision
    if (admission === 'queue_full') {
      await this.noticeDrop(message, config, NOTIFY.queueFull)
      return { allowed: false, reason: 'queue_full' }
    }
    await this.noticeDrop(message, config, NOTIFY.senderRateLimited)
    return { allowed: false, reason: 'rate_limited' }
  }

  async stop(): Promise<void> {
    this.stopped = true
    this.mappings.messages.clearRetries()
    // drain 已取出的项可能已交接，只释放仍在队列中的占用，且必须先于新桥的准入入列。
    const discarded: { id: string; key: string }[] = []
    for (const [key, queue] of this.queues) {
      for (const { item } of queue.items) discarded.push({ id: item.messageId, key: item.session ? key : '' })
      queue.items.length = 0
      if (!queue.running) this.queues.delete(key)
    }
    this.senderBuckets.clear()
    this.lastDropNoticeAt.clear()
    this.chatSnapshots.clear()
    this.meetingSnapshots.clear()
    this.meetingLocks.clear()
    this.chatTurnLocks.clear()
    this.endedMeetings.clear()
    if (this.journalResolved && this.journal) {
      try {
        this.journal.close()
      } catch {
        // Closing the read-only journal is best-effort.
      }
    }
    this.settleIdle()
    await Promise.all([
      this.mappings.messages.rollback(discarded).catch(error => this.log('撤销队列占用失败：' + describeError(error))),
      this.mappings.threads.flush().catch(error => this.log('保存话题活跃时间失败：' + describeError(error)))
    ])
  }

  /** Resolves when every queue has drained. */
  whenIdle(): Promise<void> {
    if ([...this.queues.values()].every((queue) => !queue.running && queue.items.length === 0)) {
      return Promise.resolve()
    }
    return new Promise((resolve) => this.idleWaiters.push(resolve))
  }

  /**
   * Bounds a chat's backlog and each sender's burst rate before queueing:
   * the cap protects memory and agent spend, the bucket stops one member from
   * filling the queue instantly. A rejected message never reaches the queue.
   */
  private enqueue(
    message: IncomingMessage,
    privateOnly: boolean,
    pinnedMeeting?: PinnedMeetingCapture,
    pinnedUse?: PinnedUseCapture
  ): 'queued' | 'queue_full' | 'rate_limited' {
    const key = message.session ? threadKey(message.session) : message.chatId
    const queue = this.queues.get(key)
    if (queue && this.queueLimit > 0 && queue.items.length >= this.queueLimit) {
      return 'queue_full'
    }
    // Check the bucket last so a full queue does not also spend a token.
    if (!this.takeSenderToken(message.senderId || message.chatId, this.now())) {
      return 'rate_limited'
    }
    let target = queue
    if (!target) {
      target = { items: [], running: false }
      this.queues.set(key, target)
    }
    target.items.push({ item: message, privateOnly, pinnedMeeting, pinnedUse })
    if (!target.running) void this.drain(key)
    return 'queued'
  }

  /**
   * A token bucket per sender: `senderRateLimit` messages may burst, then the
   * bucket refills evenly over `senderRateWindowMs`. A non-positive limit
   * disables the check.
   */
  private takeSenderToken(senderId: string, now: number): boolean {
    const capacity = this.senderRateLimit
    if (capacity <= 0) return true
    const windowMs = this.senderRateWindowMs > 0 ? this.senderRateWindowMs : 1
    let bucket = this.senderBuckets.get(senderId)
    if (!bucket) {
      bucket = { tokens: capacity, updatedAt: now }
      if (this.senderBuckets.size >= 1000) this.evictSenderBuckets(capacity)
      this.senderBuckets.set(senderId, bucket)
    } else {
      const elapsed = Math.max(0, now - bucket.updatedAt)
      bucket.tokens = Math.min(capacity, bucket.tokens + (elapsed * capacity) / windowMs)
      bucket.updatedAt = now
    }
    if (bucket.tokens < 1) return false
    bucket.tokens -= 1
    return true
  }

  /** Keeps the bucket map bounded without resetting recently active senders. */
  private evictSenderBuckets(capacity: number): void {
    for (const [key, bucket] of this.senderBuckets) {
      if (bucket.tokens >= capacity) this.senderBuckets.delete(key)
    }
    if (this.senderBuckets.size < 1000) return
    let oldestKey: string | null = null
    let oldestAt = Number.POSITIVE_INFINITY
    for (const [key, bucket] of this.senderBuckets) {
      if (bucket.updatedAt < oldestAt) {
        oldestAt = bucket.updatedAt
        oldestKey = key
      }
    }
    if (oldestKey) this.senderBuckets.delete(oldestKey)
  }

  /** At most one drop notice per chat every `queueNoticeIntervalMs`. */
  private async noticeDrop(message: IncomingMessage, config: BridgeConfig, text: string): Promise<void> {
    const now = this.now()
    const key = message.session ? threadKey(message.session) : message.chatId
    const last = this.lastDropNoticeAt.get(key)
    if (
      this.queueNoticeIntervalMs > 0 &&
      last !== undefined &&
      now - last < this.queueNoticeIntervalMs
    ) {
      return
    }
    this.lastDropNoticeAt.delete(key)
    if (this.lastDropNoticeAt.size >= 1000) {
      this.lastDropNoticeAt.delete(this.lastDropNoticeAt.keys().next().value!)
    }
    this.lastDropNoticeAt.set(key, now)
    await this.notify(message, config, text, true)
  }

  private async drain(chatId: string): Promise<void> {
    const queue = this.queues.get(chatId)
    if (!queue || queue.running) return
    queue.running = true
    try {
      while (!this.stopped && queue.items.length > 0) {
        const { item, privateOnly, pinnedMeeting, pinnedUse } = queue.items.shift()!
        const config = { ...this.getConfig() }
        // 准入和出队任一时刻要求私聊，都不能向群发送。
        if (privateOnly) config.groupReplyMode = 'owner-dm'
        try {
          await this.process(item, config, pinnedMeeting, pinnedUse)
        } catch (error) {
          this.log('处理消息失败：' + describeError(error))
          if (item.session && !this.stopped) await this.notify(item, config, NOTIFY.createFailed, true)
        }
      }
    } finally {
      queue.running = false
      if (queue.items.length === 0) this.queues.delete(chatId)
      this.settleIdle()
    }
  }

  private authorized(item: IncomingMessage, session = item.session): boolean {
    const error = session && sessionAuthorizationError(session, item.chatType, this.getConfig())
    if (error) this.log(error)
    return !error
  }

  private async process(
    item: IncomingMessage,
    config: BridgeConfig,
    pinnedMeeting?: PinnedMeetingCapture,
    pinnedUse?: PinnedUseCapture
  ): Promise<void> {
    if (item.session) {
      const s = item.session
      item.session = await this.mappings.threads.find(s.appId, s.chatId, s.rootMessageId) ?? s
      if (this.stopped || !this.authorized(item)) return
    }
    const primaryBot = config.botName.trim()
    const route = resolveRoute(item.content ?? '', primaryBot, config.routableBots)

    const session = item.session
    const defaultBot = session?.botName || primaryBot
    // 隐私敏感命令（/meet、/chats、/use）仅限已配置的 Owner 本人在隐私通道使用，
    // 绝不向多人可见群聊或非 Owner 白名单成员泄露个人会议与会话列表。
    if (route.kind === 'chats' || route.kind === 'use' || route.kind === 'meet') {
      const target = this.replyTarget(item, config)
      const ownerAccess = this.checkPrivateCommandAccess(item, config, target)
      if (!ownerAccess.ok) {
        await this.notifyCard(
          item,
          config,
          buildNoticeCard({
            title: ownerAccess.title,
            body: ownerAccess.body,
            tone: 'orange',
            appendLink: target.appendLink
          }),
          true
        )
        return
      }
      if (route.kind === 'chats') {
        await this.handleChatsCommand(item, route.bot, primaryBot, config)
        return
      }
      if (route.kind === 'use') {
        await this.handleUseCommand(item, route, primaryBot, config, pinnedUse)
        return
      }
      await this.handleMeetCommand(item, route, defaultBot, primaryBot, config, pinnedMeeting)
      return
    }

    if (session && route.kind !== 'message' && route.bot && route.bot !== defaultBot) {
      await this.notify(item, config, '这个话题已绑定 ' + defaultBot + '，请新开话题使用其他 Bot。', true)
      return
    }
    if (session && defaultBot !== primaryBot && !config.routableBots.includes(defaultBot)) {
      await this.notify(item, config, '此话题的 Bot 已不在允许列表中，请新开话题。', true)
      return
    }
    // Commands are answered directly and never reach a bot turn.
    if (route.kind === 'status') {
      await this.reportStatus(item, route.bot ?? defaultBot, config)
      return
    }

    let bot = defaultBot
    let requestText = route.kind === 'message' ? route.text : ''
    if (route.kind === 'new') {
      // `/new` targets the primary by default, or the routable bot it names.
      // The reset is scoped to that bot's own mapping key.
      bot = route.bot ?? defaultBot
      if (!bot) {
        await this.notify(item, config, NOTIFY.noBot, false)
        return
      }
      let previous: { orcaChatId: string; label?: string } | null = null
      let recordedRecent = false
      const target = this.replyTarget(item, config)
      const isPrivateDm = item.chatType === 'p2p' && !session && item.source !== 'user'
      const canUseHistory = isPrivateDm && this.canUsePrivateCommand(item, config, target)
      if (session) {
        item.session = await this.mappings.threads.save(session, { orcaChatId: null, status: 'active' })
        this.mappings.messages.resume(threadKey(session))
      } else {
        const key = mappingKey(item.chatId, bot, primaryBot)
        if (canUseHistory) {
          let existing = null
          try {
            existing = await this.mappings.get(key)
          } catch (error) {
            this.log(`读取待重置会话映射失败：${describeError(error)}`)
            await this.notify(item, config, NOTIFY.resetFailed, false)
            return
          }
          if (existing) {
            const belongsToTargetBot =
              !existing.botName || existing.botName.toLowerCase() === bot.toLowerCase()
            if (belongsToTargetBot) {
              previous = { orcaChatId: existing.orcaChatId, label: existing.label }
              try {
                const retained = await this.mappings.recordRecent({
                  feishuChatId: item.chatId,
                  botName: existing.botName || bot,
                  orcaChatId: existing.orcaChatId,
                  label: existing.label || existing.orcaChatId.slice(0, 12),
                  turns: existing.turns ?? 1,
                  updatedAt: existing.lastActivityAt ?? existing.updatedAt ?? this.now(),
                  kind: 'dm'
                })
                if (retained) {
                  // 只有确认会出现在 /chats 的前 MAX_CHATS_DISPLAY 条可见列表中，才承诺可用 /use 切回。
                  const visible = (await this.mappings.listRecent(item.chatId).catch(() => [])).slice(
                    0,
                    MAX_CHATS_DISPLAY
                  )
                  recordedRecent = visible.some(
                    (r) =>
                      r.orcaChatId === existing.orcaChatId &&
                      r.botName.toLowerCase() === bot.toLowerCase()
                  )
                }
              } catch (error) {
                this.log(`保存历史会话记录失败：${describeError(error)}`)
              }
            }
          }
        }
        if (!(await this.resetMapping(item.chatId, bot, primaryBot))) {
          await this.notify(item, config, NOTIFY.resetFailed, false)
          return
        }
      }
      if (!route.text) {
        const hasPrivateHistory = Boolean(canUseHistory && recordedRecent && previous?.orcaChatId)
        const resetAuthorize = hasPrivateHistory
          ? () => this.checkLivePrivateAccess(item).ok
          : undefined
        await this.notifyCard(
          item,
          config,
          buildResetCard({
            botName: bot,
            isPrivate: canUseHistory,
            // 仅当发送者具备 /use 权限且历史成功进入前 10 可见近期记录时，才附带历史提示并做投递前复核。
            previousChatId: hasPrivateHistory ? previous?.orcaChatId : undefined,
            previousLabel: hasPrivateHistory ? previous?.label : undefined,
            appendLink: target.appendLink
          }),
          false,
          resetAuthorize
        )
        return
      }
      requestText = route.text
    } else if (route.kind === 'route') {
      bot = route.bot
      requestText = route.text
    }

    if (!bot) {
      await this.notify(item, config, NOTIFY.noBot, false)
      return
    }

    // A forwarded chat record has no text of its own by design; it becomes a
    // read-only summary request. Any other empty request is refused plainly.
    const mergeForward = item.rawContentType === 'merge_forward'
    if (!requestText.trim() && !mergeForward) {
      await this.notify(
        item, config,
        route.kind === 'route' ? NOTIFY.emptyRoutedRequest : NOTIFY.noBot,
        false
      )
      return
    }

    // The reaction marks only a real turn, not commands or refusals. It is
    // best-effort: a tenant that rejects the emoji never blocks the turn.
    const finishReaction = this.startReaction(item, config)
    try {
      await this.runTurn(item, bot, primaryBot, requestText, config, finishReaction)
    } finally {
      await finishReaction()
    }
  }

  /** One handoff turn: mapping, reference expansion, handoff, wait, forward. */
  private async runTurn(
    item: IncomingMessage,
    bot: string,
    primaryBot: string,
    requestText: string,
    config: BridgeConfig,
    finishReaction: () => Promise<void>,
    override?: {
      mode: 'meeting-ask' | 'meeting-dispatch'
      existingChatId?: string | null
      requireExistingChat?: boolean
      subjectLabel?: string
      extraContext?: string
      onBoundChat?: (orcaChatId: string, sentAt: number) => Promise<void>
    }
  ): Promise<'done' | 'existing_chat_gone'> {
    const key = mappingKey(item.chatId, bot, primaryBot)
    const dmMapping = !override && !item.session ? await this.mappings.get(key) : null
    if (this.stopped) return 'done'
    const boundOwner = !override && !item.session ? dmMapping?.ownerBound?.trim() || '' : ''
    const requiresLiveOwner = Boolean(override) || Boolean(boundOwner)
    const liveOwnerGuard = (): boolean => {
      if (!requiresLiveOwner) return true
      const access = this.checkLivePrivateAccess(item)
      if (!access.ok) return false
      if (boundOwner && access.config.ownerOpenId.trim() !== boundOwner) return false
      return true
    }

    // 若该 DM 映射是通过 Owner 私有命令 /use 导入的会话，而 Owner 已被更换或撤权，立即解绑并拒绝复用。
    if (boundOwner && !liveOwnerGuard()) {
      this.log('私聊当前绑定的 /use 导入会话所属 Owner 已变更，已自动解除绑定并停止投递。')
      await this.mappings.remove(key).catch(() => {})
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '原绑定私有会话已解除',
          body: '当前私聊此前切入的私有会话归属 Owner 已变更，已自动解除绑定以防越权访问。请重新发送消息以开启新的普通对话。',
          tone: 'orange',
          footer: '快捷命令：/new · /status',
          appendLink: this.replyTarget(item, config).appendLink
        }),
        false
      )
      return 'done'
    }

    const mapping = override
      ? override.existingChatId
        ? { orcaChatId: override.existingChatId, updatedAt: 0 }
        : null
      : (item.session ?? dmMapping)
    // A handoff may only proceed after a successful read of the pre-send chat
    // list. Without it there is no trustworthy `beforeIds` baseline, so a
    // later title match could bind an older same-title chat. A read failure
    // also proves nothing about the mapped chat: do not delete its mapping.
    let chats: BotChatView[]
    try {
      chats = await this.listChats(bot)
    } catch (error) {
      this.log(`读取 Bot 会话失败：${describeError(error)}`)
      // A burst of queued messages all fail here; one notice per chat/window is
      // enough. The next message still retries the read.
      await this.noticeDrop(item, config, NOTIFY.chatListFailed)
      return 'done'
    }

    if (this.stopped) return 'done'
    let orcaChatId = mapping?.orcaChatId ?? null
    if (orcaChatId && !chats.some((chat) => chat.id === orcaChatId && !chat.closed && !chat.home)) {
      // 仅当存活且非 Home 会话时才允许复用；增量会议上下文绝不能落进新建会话。
      if (override?.requireExistingChat) {
        return 'existing_chat_gone'
      }
      if (!override) {
        try {
          if (item.session) await this.mappings.threads.save(item.session, { orcaChatId: null })
          else await this.mappings.remove(key)
        } catch (error) {
          this.log(`删除失效会话映射失败：${describeError(error)}`)
        }
      }
      orcaChatId = null
    }
    const wasReused = orcaChatId !== null

    // The `.cmd` path sanitizes the subject before it becomes the chat title.
    // sendHandoff sanitizes it again, which is safe because sanitizeCmdSubject
    // is idempotent; discovery must search for this same value.
    const subjectBase = override?.subjectLabel
      ? `Meet: ${sanitizeLabel(redactSecrets(override.subjectLabel), 'meeting', SUBJECT_LABEL_MAX)}`
      : buildSubject(item)
    const rawSubject = randomUUID().replaceAll('-', '').slice(0, 10) + ' ' + subjectBase
    const subject = this.gateway.chatSubject ? this.gateway.chatSubject(rawSubject) : rawSubject

    // Quoted replies and forwarded records are expanded only as untrusted
    // reference data, with anonymized senders and hard budgets.
    let reference: ReferenceContext | null = null
    const references = item.source === 'user' ? this.userReferences : this.references
    if (references) {
      try {
        reference = await references.expand({
          messageId: item.messageId,
          parentId: item.parentId,
          mergeForward: item.rawContentType === 'merge_forward',
          senderId: item.senderId
        })
      } catch (error) {
        this.log(`引用内容展开失败，已降级：${describeError(error)}`)
      }
      if (reference?.timedOut) this.log('引用内容展开超时，已降级。')
      if (reference?.failed) this.log('引用内容读取失败，已降级。')
    }
    const baseBody = buildBody(item, requestText, reference)
    const enrichedBody = override?.extraContext
      ? `${override.extraContext}\n\n${baseBody}`
      : baseBody
    // Anchor replies to this exact message: a repeated Feishu text produces the
    // same body, and only the ref distinguishes this turn from an earlier one.
    const body = appendHandoffRef(enrichedBody, handoffRefFor(item))
    // Snapshot the transcript before sending: a reply is only forwarded when
    // the transcript changes after this point, so an older reply still in the
    // window can never be mistaken for the current turn's answer.
    let baseline: TranscriptSnapshot = emptyTranscriptSnapshot()
    let sentAt = 0
    let dmReminderFooter = ''

    const turnAuthorize = requiresLiveOwner ? liveOwnerGuard : undefined

    const finishAndForward = async (activeChatId: string): Promise<'done'> => {
      if (this.stopped) return 'done'
      if (turnAuthorize && !turnAuthorize()) {
        this.log('敏感回合推进前 Owner 授权已撤销，已停止进度与回复投递。')
        return 'done'
      }
      const progress = await this.startProgressCard(item, bot, sentAt, config, turnAuthorize)
      if (item.session?.replyAs === 'bot' && config.showProgress && this.channel.updateCard && !progress) {
        // 严格话题首条投递失败，根消息可能已失效，禁止再尝试其他消息。
        return 'done'
      }
      let lastBasic: ProgressView = { steps: [] }
      let lastDetail: ProgressView | null = null
      const reply = await this.waitForReply(
        bot,
        activeChatId,
        baseline,
        body,
        this.resolveReplyTimeoutMs(config),
        progress
          ? (basic, detail) => {
              if (turnAuthorize && !turnAuthorize()) return
              lastBasic = basic
              lastDetail = detail
              void progress.update(basic, detail, 'working')
            }
          : undefined,
        progress ? progress.needsDetail : false
      )

      if (this.stopped) return 'done'
      if (turnAuthorize && !turnAuthorize()) {
        this.log('回复就绪时 Owner 授权已撤销，已停止转发。')
        return 'done'
      }
      if (reply) {
        const forwarded = await this.forward(item, reply.text + dmReminderFooter, config, turnAuthorize)
        if (turnAuthorize && !turnAuthorize()) return 'done'
        if (progress) {
          void finishReaction()
          const finished = await progress.finish(
            forwarded ? 'done' : 'failed',
            reply.basic,
            reply.detail
          )
          // The card already says it failed; a second Feishu message would be noise.
          if (!forwarded && !finished && !item.session) await this.notify(item, config, NOTIFY.forwardFailed, false)
        } else if (!forwarded && !item.session) {
          await this.notify(item, config, NOTIFY.forwardFailed, false)
        }
        return 'done'
      }

      if (progress) {
        void finishReaction()
        const finished = await progress.finish('timeout', lastBasic, lastDetail)
        if (!finished && (!turnAuthorize || turnAuthorize())) await this.notify(item, config, NOTIFY.timedOut, true)
      } else if (!turnAuthorize || turnAuthorize()) {
        await this.notify(item, config, NOTIFY.timedOut, true)
      }
      return 'done'
    }

    if (!orcaChatId) {
      // The successful read above is the pre-send baseline; never guess one.
      const beforeIds = new Set(chats.map((chat) => chat.id))
      const name = bot.toLowerCase()
      const created = await this.withKeyedLock<{
        chatId: string
        releaseTurnLock: () => void
      } | null>(this.creating, name, async () => {
        if (this.stopped || !this.authorized(item)) return null
        if (boundOwner && !liveOwnerGuard()) {
          this.log('私有绑定失效转新建会话前 Owner 或入口授权已撤销，已取消发送。')
          return null
        }
        if (override || boundOwner) {
          const liveAuth = this.checkLiveBotAuth(item, bot, Boolean(override))
          if (!liveAuth.ok) {
            if (!liveAuth.ownerRevoked) {
              await this.notifyCard(
                item,
                config,
                buildNoticeCard({
                  title: liveAuth.title,
                  body: liveAuth.body,
                  tone: 'orange',
                  appendLink: this.replyTarget(item, config).appendLink
                }),
                true
              )
            } else {
              this.log(`敏感新建会话前 Owner 授权已撤销：${liveAuth.title}`)
            }
            return null
          }
        }
        sentAt = this.now()
        try {
          await this.gateway.sendHandoff({ bot, chat: 'new', subject, body })
        } catch (error) {
          if (override) {
            this.log(`会议新会话投递失败：${describeError(error)}`)
            await this.notifyCard(
              item,
              config,
              buildNoticeCard({
                title: '会议请求发送失败',
                body: `未能向 ${bot} 发起本次会议任务（游标未推进，可直接重试）：${describeError(error)}`,
                tone: 'red',
                appendLink: this.replyTarget(item, config).appendLink
              }),
              true
            )
            return null
          }
          throw error
        }
        if (this.stopped) return null
        const discovered = await discoverNewChat({
          listChats: () => this.listChats(bot), beforeIds, subject,
          timeoutMs: this.newChatTimeoutMs, intervalMs: this.newChatPollMs,
          now: this.now, sleep: this.sleep
        })
        // 切换身份后新桥可能已绑定同一映射，旧交接的迟到结果不能写回。
        if (this.stopped) return null
        if (!discovered) {
          this.log('新建 Bot 会话后没有找到新的会话 id')
          await this.notify(item, config, NOTIFY.createFailed, false)
          return null
        }
        const createdChatId = discovered.id
        // 在释放创建锁前同步占位该新会话的回合锁并完成归属落盘，防止 /chats 或 /use 看到未登记的群聊会话。
        const releaseTurnLock = this.acquireImmediateTurnLock(createdChatId)
        try {
          const nowTs = this.now()
          const label =
            (item.chatType === 'p2p' ? summarizeRequestLabel(requestText) : '') ||
            sanitizeLabel(redactSecrets(discovered.title ?? ''), '', 48) ||
            createdChatId.slice(0, 12)
          if (override) {
            try {
              await override.onBoundChat?.(createdChatId, sentAt)
            } catch (error) {
              this.log(`保存会议会话元数据失败（不阻断回复）：${describeError(error)}`)
            }
          } else if (item.session) {
            item.session = await this.mappings.threads.save(item.session, { orcaChatId: createdChatId, lastActiveAt: nowTs })
          } else {
            try {
              await this.mappings.set(key, createdChatId, nowTs, {
                lastActivityAt: nowTs,
                createdAt: nowTs,
                turns: 1,
                botName: bot,
                ...(item.chatType === 'p2p' ? { label } : {})
              }, () => !this.stopped)
            } catch (error) {
              this.log(`保存新会话映射失败（不阻断回复）：${describeError(error)}`)
            }
            if (!this.stopped && item.chatType === 'p2p' && item.source !== 'user') {
              await this.mappings
                .recordRecent({
                  feishuChatId: item.chatId,
                  botName: bot,
                  orcaChatId: createdChatId,
                  label,
                  turns: 1,
                  updatedAt: nowTs,
                  kind: 'dm'
                })
                .catch(() => {})
            }
          }
          return { chatId: createdChatId, releaseTurnLock }
        } catch (error) {
          releaseTurnLock()
          throw error
        }
      })
      if (!created) return 'done'
      try {
        return await finishAndForward(created.chatId)
      } finally {
        created.releaseTurnLock()
      }
    }

    // 复用既有 Orca 会话时按 orcaChatId 串行化整个回合（快照→投递→等回复），防止跨入口并发回答错配。
    const reusedChatId = orcaChatId
    return await this.withKeyedLock(this.chatTurnLocks, reusedChatId, async () => {
      baseline = await this.readSnapshot(reusedChatId)
      if (this.stopped || !this.authorized(item)) return 'done'
      if (boundOwner) {
        if (!liveOwnerGuard()) {
          this.log('等待会话回合锁期间 Owner 授权已变更，已自动解除 /use 私有绑定并取消发送。')
          await this.mappings.remove(key).catch(() => {})
          return 'done'
        }
        const liveBotAuth = this.checkLiveBotAuth(item, bot, false)
        if (!liveBotAuth.ok) {
          this.log(`复用到 /use 私有会话前目标 Bot 授权已撤销：${liveBotAuth.title}`)
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: liveBotAuth.title,
              body: liveBotAuth.body,
              tone: 'orange',
              appendLink: this.replyTarget(item, config).appendLink
            }),
            true
          )
          return 'done'
        }
      }
      if (override) {
        const liveAuth = this.checkLiveBotAuth(item, bot, true)
        if (!liveAuth.ok) {
          if (!liveAuth.ownerRevoked) {
            await this.notifyCard(
              item,
              config,
              buildNoticeCard({
                title: liveAuth.title,
                body: liveAuth.body,
                tone: 'orange',
                appendLink: this.replyTarget(item, config).appendLink
              }),
              true
            )
          } else {
            this.log(`会议复用会话前 Owner 授权已撤销：${liveAuth.title}`)
          }
          return 'done'
        }
      }
      sentAt = this.now()
      try {
        await this.gateway.sendHandoff({ bot, chat: reusedChatId, subject, body })
      } catch (error) {
        if (override) {
          this.log(`会议请求投递失败：${describeError(error)}`)
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '会议请求发送失败',
              body: `未能向 ${bot} 投递本次会议问题（游标未推进，可直接重试）：${describeError(error)}`,
              tone: 'red',
              appendLink: this.replyTarget(item, config).appendLink
            }),
            true
          )
          return 'done'
        }
        throw error
      }
      if (this.stopped) return 'done'
      if (override) {
        try {
          await override.onBoundChat?.(reusedChatId, sentAt)
        } catch (error) {
          this.log(`更新会议游标失败（不阻断回复）：${describeError(error)}`)
        }
      } else if (!item.session && dmMapping) {
        const prevActivityAt = dmMapping.lastActivityAt ?? dmMapping.updatedAt
        const prevTurns = dmMapping.turns ?? 1
        const nextTurns = prevTurns + 1
        const nowTs = sentAt
        const label =
          dmMapping.label ||
          (item.chatType === 'p2p' ? summarizeRequestLabel(requestText) : '') ||
          reusedChatId.slice(0, 12)
        try {
          await this.mappings.set(
            key,
            reusedChatId,
            nowTs,
            {
              lastActivityAt: nowTs,
              createdAt: dmMapping.createdAt ?? (prevActivityAt > 0 ? prevActivityAt : nowTs),
              turns: nextTurns,
              botName: bot,
              ...(item.chatType === 'p2p' ? { label } : {}),
              ...(boundOwner ? { ownerBound: boundOwner } : {})
            },
            () => !this.stopped && liveOwnerGuard()
          )
        } catch (error) {
          this.log(`更新会话轮次失败（不阻断回复）：${describeError(error)}`)
        }
        if (!this.stopped && item.chatType === 'p2p' && item.source !== 'user') {
          await this.mappings
            .recordRecent({
              feishuChatId: item.chatId,
              botName: bot,
              orcaChatId: reusedChatId,
              label,
              turns: nextTurns,
              updatedAt: nowTs,
              kind: 'dm'
            })
            .catch(() => {})
          // 仅在真实毫秒时间戳跨日或达到轮次里程碑时附带一行轻提醒，避免打扰。
          const crossedDay =
            wasReused &&
            prevActivityAt >= MIN_REAL_EPOCH_MS &&
            nowTs >= MIN_REAL_EPOCH_MS &&
            localDayKey(prevActivityAt) !== localDayKey(nowTs)
          const hitTurnMilestone =
            wasReused &&
            nextTurns >= DM_REMIND_FIRST_TURN &&
            (nextTurns - DM_REMIND_FIRST_TURN) % DM_REMIND_STEP === 0
          if (crossedDay || hitTurnMilestone) {
            dmReminderFooter = `\n\n---\n💡 当前私聊会话已续用 ${nextTurns} 轮${crossedDay ? '（已跨日）' : ''}；切换新事可发 /new <新问题>，查切历史会话发 /chats`
          }
        }
      }
      return await finishAndForward(reusedChatId)
    })
  }

  /** Forgets one (Feishu chat, bot) session mapping. */
  private async resetMapping(chatId: string, bot: string, primaryBot: string): Promise<boolean> {
    try {
      await this.mappings.remove(mappingKey(chatId, bot, primaryBot))
      return true
    } catch (error) {
      this.log(`重置会话映射失败：${describeError(error)}`)
      return false
    }
  }

  /**
   * 校验敏感隐私命令权限（fail-closed）：
   * 必须显式配置合法的 Owner open_id，且发送者严格匹配 Owner，且投递目标为已核验的隐私通道。
   * 个人轮询源（source=user）的 chatType 来自本地规则而非飞书 API，只有显式 owner-dm 私聊投递才放行。
   */
  private checkPrivateCommandAccess(
    item: IncomingMessage,
    config: BridgeConfig,
    target: ReplyTarget
  ): { ok: true } | { ok: false; title: string; body: string } {
    const isPrivateDest =
      (item.chatType === 'p2p' && !item.session && item.source !== 'user') ||
      (target.privateMode && !!target.chatId)
    if (!isPrivateDest) {
      return {
        ok: false,
        title: '仅限个人隐私场景使用',
        body: '该命令会读取你的个人飞书会议或 Orca 会话列表，仅限 Owner 在私聊或 owner-dm 隐私模式下使用。'
      }
    }
    const owner = config.ownerOpenId.trim()
    if (!/^ou_[a-zA-Z0-9_-]+$/.test(owner)) {
      return {
        ok: false,
        title: '请先配置 Owner open_id',
        body: '为防止其他白名单成员读取本机用户的飞书会议与私有会话，请先在插件设置中填写你的 Owner open_id。'
      }
    }
    if (item.senderId !== owner) {
      return {
        ok: false,
        title: '仅限 Owner 本人使用',
        body: '该命令仅允许配置的 Owner 本人执行。'
      }
    }
    return { ok: true }
  }

  private canUsePrivateCommand(
    item: IncomingMessage,
    config: BridgeConfig,
    target: ReplyTarget
  ): boolean {
    return this.checkPrivateCommandAccess(item, config, target).ok
  }

  private allowedBotSet(primaryBot: string, config: BridgeConfig): Set<string> {
    return new Set(
      [primaryBot, ...config.routableBots].map((b) => b.trim().toLowerCase()).filter(Boolean)
    )
  }

  private isMeetingExcludedBot(bot: string, config: BridgeConfig): boolean {
    const low = bot.trim().toLowerCase()
    if (!low) return false
    return config.meetingExcludedBots.some((name) => name.trim().toLowerCase() === low)
  }

  private checkLivePrivateAccess(
    item: IncomingMessage
  ): { ok: true; config: BridgeConfig } | { ok: false; title: string; body: string } {
    if (this.stopped) {
      return {
        ok: false,
        title: '桥接已停止',
        body: '当前桥接实例已停止，已取消执行敏感操作。'
      }
    }
    const live = this.getConfig()
    const target = this.replyTarget(item, live)
    const access = this.checkPrivateCommandAccess(item, live, target)
    if (!access.ok) return access
    // 同时复核该入站通道本身的实时准入白名单，避免仅保留 ownerOpenId 而撤销 DM/群白名单时继续放行。
    if (item.session?.personal || item.source === 'user') {
      if (item.session) {
        if (sessionAuthorizationError(item.session, item.chatType, live)) {
          return {
            ok: false,
            title: '会话授权已变更',
            body: '当前个人会话规则已停用或变更，已停止执行敏感操作。'
          }
        }
      } else if (
        !live.personalSelfAtEnabled ||
        !live.personalChats.some((r) => r.chatId === item.chatId && r.chatType === item.chatType)
      ) {
        return {
          ok: false,
          title: '会话授权已变更',
          body: '当前个人会话规则已停用或变更，已停止执行敏感操作。'
        }
      }
    } else if (item.chatType === 'p2p') {
      if (!live.dmAllowlist.includes(item.senderId)) {
        return {
          ok: false,
          title: '发送者已不在私聊白名单中',
          body: '当前账号已从 DM 白名单移除，已停止执行敏感操作。'
        }
      }
    } else {
      if (
        !live.groupsEnabled ||
        !live.groupAllowlist.includes(item.chatId) ||
        !live.groupSenderAllowlist.includes(item.senderId)
      ) {
        return {
          ok: false,
          title: '群聊入口授权已撤销',
          body: '当前群聊或发送者已不在允许白名单中，已停止执行敏感操作。'
        }
      }
    }
    return { ok: true, config: live }
  }

  private checkLiveBotAuth(
    item: IncomingMessage,
    bot: string,
    isMeeting: boolean
  ): { ok: true } | { ok: false; ownerRevoked: boolean; title: string; body: string } {
    if (isMeeting) {
      const ownerAccess = this.checkLivePrivateAccess(item)
      if (!ownerAccess.ok) {
        return { ok: false, ownerRevoked: true, title: ownerAccess.title, body: ownerAccess.body }
      }
    }
    const live = this.getConfig()
    const allowed = this.allowedBotSet(live.botName.trim(), live)
    if (!allowed.has(bot.trim().toLowerCase())) {
      return {
        ok: false,
        ownerRevoked: false,
        title: '目标 Bot 已不在允许列表中',
        body: `Bot「${bot}」当前未在主 Bot 或可路由名单中，已取消本次发送。`
      }
    }
    if (isMeeting && this.isMeetingExcludedBot(bot, live)) {
      return {
        ok: false,
        ownerRevoked: false,
        title: `已拦截向 ${bot} 注入会议上下文`,
        body: `${bot} 处于会议隔离名单（meetingExcludedBots）中，禁止接收飞书会议转写与共享文档；普通消息仍可使用 /${bot}。`
      }
    }
    return { ok: true }
  }

  /** 收集已绑定到其他飞书受众（非本私聊目标 key 或任意群话题）的 Orca 会话 ID，读取失败直接向上抛错。 */
  private async collectOtherAudienceChats(
    selfFeishuChatId: string,
    allMappings: Record<string, { orcaChatId: string }>
  ): Promise<Set<string>> {
    const busy = new Set<string>()
    for (const [mKey, val] of Object.entries(allMappings)) {
      const chatPart = mKey.includes('\u0000') ? mKey.slice(0, mKey.indexOf('\u0000')) : mKey
      if (chatPart !== selfFeishuChatId && val.orcaChatId) {
        busy.add(val.orcaChatId)
      }
    }
    const threads = await this.mappings.threads.all()
    for (const t of threads) {
      if (t.orcaChatId) busy.add(t.orcaChatId)
    }
    return busy
  }

  /** 按锁表和锁键串行执行异步任务，防止并发写游标、建聊登记竞态与同会话并发回合错配。 */
  private withKeyedLock<T>(
    locks: Map<string, Promise<void>>,
    lockKey: string,
    task: () => Promise<T>
  ): Promise<T> {
    return withKeyedLock(locks, lockKey, task)
  }

  /** 为刚创建完成的新会话同步占位回合锁，避免释放创建锁后至等待回复期间被其他入口插入回合。 */
  private acquireImmediateTurnLock(chatId: string): () => void {
    return acquireImmediateLock(this.chatTurnLocks, chatId)
  }

  private withMeetingLock<T>(lockKey: string, task: () => Promise<T>): Promise<T> {
    return withKeyedLock(this.meetingLocks, lockKey, task)
  }

  /** 按字典序获取一组 Bot 的创建互斥锁，防止 /chats 读取与并发群聊建聊任意顺序交叉竞态且杜绝死锁。 */
  private withBotLocks<T>(bots: readonly string[], task: () => Promise<T>): Promise<T> {
    return withSortedKeyedLocks(this.creating, bots, task)
  }

  private commandHost(): CommandHost {
    return {
      mappings: this.mappings,
      meetings: this.meetings,
      chatSnapshots: this.chatSnapshots,
      now: () => this.now(),
      getConfig: () => this.getConfig(),
      log: (message) => this.log(message),
      replyTarget: (item, config) => this.replyTarget(item, config),
      allowedBotSet: (primaryBot, config) => this.allowedBotSet(primaryBot, config),
      canUsePrivateCommand: (item, config, target) => this.canUsePrivateCommand(item, config, target),
      checkLivePrivateAccess: (item) => this.checkLivePrivateAccess(item),
      collectOtherAudienceChats: (currentChatId, allMappings) =>
        this.collectOtherAudienceChats(currentChatId, allMappings),
      withBotLocks: (bots, task) => this.withBotLocks(bots, task),
      withCreatingLock: (botKey, task) => this.withKeyedLock(this.creating, botKey, task),
      listChats: (bot) => this.listChats(bot),
      notify: (item, config, text, replyTo) => this.notify(item, config, text, replyTo),
      notifyCard: (item, config, cardMsg, replyTo, authorize) =>
        this.notifyCard(item, config, cardMsg, replyTo, authorize),
      setBoundedSnapshot: (map, key, value) => setBoundedMap(map, key, value)
    }
  }

  private handleChatsCommand(
    item: IncomingMessage,
    scopedBot: string | null,
    primaryBot: string,
    config: BridgeConfig
  ): Promise<void> {
    return handleChatsCommand(this.commandHost(), item, scopedBot, primaryBot, config, {
      describeError,
      sanitizeLabel,
      noBotText: NOTIFY.noBot,
      chatListFailedText: NOTIFY.chatListFailed
    })
  }

  private handleUseCommand(
    item: IncomingMessage,
    route: Extract<RouteCommand, { kind: 'use' }>,
    primaryBot: string,
    config: BridgeConfig,
    pinnedUse?: PinnedUseCapture
  ): Promise<void> {
    return handleUseCommand(
      this.commandHost(),
      item,
      route,
      primaryBot,
      config,
      {
        describeError,
        sanitizeLabel,
        noBotText: NOTIFY.noBot,
        chatListFailedText: NOTIFY.chatListFailed
      },
      pinnedUse
    )
  }

  /** `/meet`：零 Token 查活跃会议、按会议串行锁增量注入实时上下文问答或一键 `--chat new` 派活。 */
  private async handleMeetCommand(
    item: IncomingMessage,
    route: Extract<RouteCommand, { kind: 'meet' }>,
    defaultBot: string,
    primaryBot: string,
    config: BridgeConfig,
    pinnedCapture?: PinnedMeetingCapture
  ): Promise<void> {
    const target = this.replyTarget(item, config)
    const ownerAuthorize = () => this.checkLivePrivateAccess(item).ok
    if (!this.meetings) {
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '未启用飞书会议查询',
          body: '当前运行环境未配置 lark-cli 用户身份会议查询通道。',
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    if (route.action === 'invalid_index') {
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '无效的会议编号',
          body: `会议编号「${route.text}」无效（仅支持 1–9 正整数）。请先发 /meet 查看最新活跃会议编号。`,
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    // 统一按 Owner open_id 作为私有会议作用域，使群 owner-dm 列出的会议快照在私聊回复时保持同一编号空间。
    const meetingScope = config.ownerOpenId.trim()
    const allowedBots = this.allowedBotSet(primaryBot, config)
    const safeDefaultBot = allowedBots.has(defaultBot.toLowerCase()) ? defaultBot : ''
    const askBot = primaryBot || safeDefaultBot
    const targetBot = route.bot ?? askBot

    if (route.bot && !allowedBots.has(route.bot.toLowerCase())) {
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '目标 Bot 已不在允许列表中',
          body: `Bot「${route.bot}」当前未在主 Bot 或可路由名单中，无法执行会议命令。`,
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    if (route.bot && route.action !== 'reset' && this.isMeetingExcludedBot(route.bot, config)) {
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: `已拦截向 ${route.bot} 注入会议上下文`,
          body: `${route.bot} 处于会议隔离名单（meetingExcludedBots）中，禁止接收飞书会议转写与共享文档；普通消息仍可使用 /${route.bot}。`,
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    // 校验问答/派活目标 Bot 是否在当前实时允许名单中且未被会议隔离。
    if (route.action === 'ask' || route.action === 'dispatch') {
      if (!targetBot) {
        if (defaultBot && !safeDefaultBot) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '目标 Bot 已不在允许列表中',
              body: `当前话题绑定的 Bot「${defaultBot}」已不在允许名单中，无法继续派发会议任务。`,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true
          )
        } else {
          await this.notify(item, config, NOTIFY.noBot, false)
        }
        return
      }
      const upfrontAuth = this.checkLiveBotAuth(item, targetBot, true)
      if (!upfrontAuth.ok) {
        if (!upfrontAuth.ownerRevoked) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: upfrontAuth.title,
              body: upfrontAuth.body,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true
          )
        }
        return
      }
    }

    // 优先使用入队瞬间固定的快照会议；否则在异步拉取活跃会议之前同步固定，防止排队或并发刷会造成漂移。
    const useCapture =
      route.index !== null &&
      pinnedCapture &&
      pinnedCapture.meetingScope === meetingScope &&
      pinnedCapture.index === route.index
    const pinnedSnapshot =
      route.index !== null && !useCapture ? this.meetingSnapshots.get(meetingScope)?.slice() : undefined
    const missingPinnedSnapshot =
      route.index !== null
        ? useCapture
          ? pinnedCapture.missingSnapshot
          : !pinnedSnapshot || pinnedSnapshot.length === 0
        : false
    const pinnedMeeting: ActiveMeeting | undefined =
      route.index !== null
        ? useCapture
          ? (pinnedCapture.meeting ?? undefined)
          : pinnedSnapshot && pinnedSnapshot.length > 0
            ? pinnedSnapshot[route.index - 1]
            : undefined
        : undefined

    let activeMeetings: ActiveMeeting[]
    try {
      activeMeetings = await this.meetings.listActiveMeetings()
    } catch (error) {
      const reason = describeError(error)
      this.log(`查询活跃会议失败：${reason}`)
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '查询当前会议失败',
          body: reason.includes('missing_scope')
            ? '缺少飞书会议读取权限（vc:meeting.meetingevent:read），请按 lark-cli 提示授权后重试。'
            : `未能读取当前进行中的飞书会议：${reason}`,
          tone: 'red',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    // 异步查询活跃会议返回后再次核验实时 Owner 身份，授权已撤销时立即停止。
    if (!this.checkLivePrivateAccess(item).ok) {
      this.log('/meet 查询活跃会议后 Owner 授权已撤销，已停止继续处理。')
      return
    }

    // 单次批量读取当前 Owner + 目标 Bot 的全部会议绑定，消除每场会议逐条读存储的 N+1 开销。
    const rowBindingBot = route.bot?.trim() || askBot
    const buildRows = async (
      list: ReadonlyArray<{ meeting: ActiveMeeting; displayIndex: number }>
    ): Promise<MeetingCardRow[]> => {
      const byMeetingId = new Map<string, { orcaChatId: string; lastSyncAt: number; turns: number }>()
      if (rowBindingBot && list.length > 0) {
        const bindings = await this.mappings.listMeetings(meetingScope, rowBindingBot)
        for (const row of bindings) {
          if (!byMeetingId.has(row.meetingId)) byMeetingId.set(row.meetingId, row)
        }
      }
      return list.map(({ meeting: m, displayIndex }) => {
        const bound = byMeetingId.get(m.meetingId)
        return {
          index: displayIndex,
          meetingId: m.meetingId,
          meetingNo: m.meetingNo,
          topic: sanitizeMeetingTopic(m.topic),
          startTime: m.startTime,
          boundChatId: bound?.orcaChatId ?? null,
          lastSyncAt: bound?.lastSyncAt ?? null,
          turns: bound?.turns
        }
      })
    }

    // 仅基于请求开始时固定的 pinnedMeeting 校验存活，绝不读取异步期间被并发改写的新快照。
    const resolveIndexedMeeting = (): {
      meeting?: ActiveMeeting
      staleTopic?: string
      missingSnapshot?: boolean
    } => {
      if (missingPinnedSnapshot) return { missingSnapshot: true }
      if (!pinnedMeeting) return {}
      const liveMatch = activeMeetings.find((m) => m.meetingId === pinnedMeeting.meetingId)
      if (!liveMatch) return { staleTopic: sanitizeMeetingTopic(pinnedMeeting.topic) }
      return { meeting: liveMatch }
    }

    if (route.action === 'list') {
      if (route.index !== null) {
        const resolved = resolveIndexedMeeting()
        if (resolved.missingSnapshot) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '请先查看会议列表',
              body: '当前还没有已展示的会议编号列表，请先发送 /meet 查看最新编号后再按序号查询。',
              tone: 'blue',
              appendLink: target.appendLink
            }),
            true
          )
          return
        }
        if (resolved.staleTopic) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '所选会议已结束',
              body: `编号 ${route.index} 对应的会议「${resolved.staleTopic}」已结束，请发 /meet 查看最新活跃会议列表。`,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true,
            ownerAuthorize
          )
          return
        }
        if (!resolved.meeting) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '会议编号无效',
              body: `未找到编号 ${route.index}，请发 /meet 查看当前活跃会议列表。`,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true
          )
          return
        }
        // 保留原始编号展示，不覆盖原多会快照；投递前统一复核实时 Owner 授权。
        await this.notifyCard(
          item,
          config,
          buildMeetingsCard({
            meetings: await buildRows([{ meeting: resolved.meeting, displayIndex: route.index }]),
            now: this.now(),
            appendLink: target.appendLink
          }),
          true,
          ownerAuthorize
        )
        return
      }

      const delivered = await this.notifyCard(
        item,
        config,
        buildMeetingsCard({
          meetings: await buildRows(
            activeMeetings.map((meeting, idx) => ({ meeting, displayIndex: idx + 1 }))
          ),
          now: this.now(),
          appendLink: target.appendLink
        }),
        true,
        ownerAuthorize
      )
      if (delivered) setBoundedMap(this.meetingSnapshots, meetingScope, activeMeetings)
      return
    }

    if (route.action === 'reset') {
      if (!targetBot) {
        if (defaultBot && !safeDefaultBot) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '目标 Bot 已不在允许列表中',
              body: `当前话题绑定的 Bot「${defaultBot}」已不在允许名单中，无法重置其会议会话。`,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true
          )
        } else {
          await this.notify(item, config, NOTIFY.noBot, false)
        }
        return
      }
      // 严禁将无效参数（如 /meet /new 0、/meet 1 /new 2 或 /meet /new abc）退化为误删绑定。
      if (route.text && route.index === null) {
        await this.notifyCard(
          item,
          config,
          buildNoticeCard({
            title: '无效的会议重置参数',
            body: '请发送 /meet 查看会议编号，再使用 /meet /new <序号> 重置指定会议。',
            tone: 'orange',
            appendLink: target.appendLink
          }),
          true
        )
        return
      }

      let targetMeeting: ActiveMeeting | undefined
      if (route.index !== null) {
        if (missingPinnedSnapshot) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '请先查看会议列表',
              body: '当前还没有已展示的会议编号列表，未执行重置。请先发送 /meet 查看编号后再重试。',
              tone: 'blue',
              appendLink: target.appendLink
            }),
            true
          )
          return
        }
        if (!pinnedMeeting) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '会议编号超出范围',
              body: `未找到编号 ${route.index} 对应的会议，未执行重置。请发 /meet 确认编号。`,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true
          )
          return
        }
        targetMeeting = activeMeetings.find((m) => m.meetingId === pinnedMeeting.meetingId) ?? pinnedMeeting
      } else if (activeMeetings.length === 1) {
        targetMeeting = activeMeetings[0]
      } else if (activeMeetings.length > 1) {
        const delivered = await this.notifyCard(
          item,
          config,
          buildMeetingsCard({
            meetings: await buildRows(
              activeMeetings.map((meeting, idx) => ({ meeting, displayIndex: idx + 1 }))
            ),
            promptSelect: true,
            now: this.now(),
            appendLink: target.appendLink
          }),
          true,
          ownerAuthorize
        )
        if (delivered) setBoundedMap(this.meetingSnapshots, meetingScope, activeMeetings)
        return
      } else {
        const stored = await this.mappings.listMeetings(meetingScope, targetBot)
        if (stored.length === 1) {
          targetMeeting = {
            meetingId: stored[0].meetingId,
            meetingNo: stored[0].meetingNo ?? '',
            topic: stored[0].topic ?? '已缓存会议'
          }
        } else {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: stored.length === 0 ? '暂无已绑定的会议会话' : '存在多条历史会议记录',
              body:
                stored.length === 0
                  ? '当前没有进行中的会议，也没有已保存的会议会话需要重置。'
                  : '当前无活跃会议但存在多条历史会议绑定；请先发 /meet 或等待下次入会时指定会议重置。',
              tone: 'blue',
              appendLink: target.appendLink
            }),
            true,
            ownerAuthorize
          )
          return
        }
      }

      const askLockKey = `ask:${meetingScope}\u0000${targetBot.toLowerCase()}\u0000${targetMeeting.meetingId}`
      const stateLockKey = `state:${meetingScope}\u0000${targetMeeting.meetingId}`
      let resetAuthorized = true
      await this.withMeetingLock(askLockKey, async () => {
        if (!ownerAuthorize()) {
          resetAuthorized = false
          return
        }
        await this.withMeetingLock(stateLockKey, async () => {
          await this.mappings.removeMeeting(meetingScope, targetBot, targetMeeting!.meetingId, () => {
            if (!ownerAuthorize()) {
              resetAuthorized = false
              return false
            }
            return true
          })
        })
      })
      if (!resetAuthorized) {
        this.log('/meet /new 落盘前 Owner 授权已撤销，已取消重置。')
        return
      }
      await this.notifyCard(
        item,
        config,
        buildResetCard({
          botName: targetBot,
          isMeeting: true,
          meetingTopic: sanitizeMeetingTopic(targetMeeting.topic),
          appendLink: target.appendLink
        }),
        true,
        ownerAuthorize
      )
      return
    }

    if (activeMeetings.length === 0) {
      await this.notifyCard(
        item,
        config,
        buildMeetingsCard({
          meetings: [],
          now: this.now(),
          appendLink: target.appendLink
        }),
        true,
        ownerAuthorize
      )
      return
    }

    // 多场会议时绝不盲选第一场，且按编号访问时必须命中请求开始时固定的快照。
    let chosenMeeting: ActiveMeeting | undefined
    if (route.index !== null) {
      const resolved = resolveIndexedMeeting()
      if (resolved.missingSnapshot) {
        await this.notifyCard(
          item,
          config,
          buildNoticeCard({
            title: '请先查看会议列表',
            body: '当前还没有已展示的会议编号列表，请先发送 /meet 查看最新编号后再按序号提问或派活。',
            tone: 'blue',
            appendLink: target.appendLink
          }),
          true
        )
        return
      }
      if (resolved.staleTopic) {
        await this.notifyCard(
          item,
          config,
          buildNoticeCard({
            title: '所选会议已结束',
            body: `编号 ${route.index} 对应的会议「${resolved.staleTopic}」已结束，请发 /meet 刷新活跃会议列表后再试。`,
            tone: 'orange',
            appendLink: target.appendLink
          }),
          true,
          ownerAuthorize
        )
        return
      }
      chosenMeeting = resolved.meeting
      if (!chosenMeeting) {
        await this.notifyCard(
          item,
          config,
          buildNoticeCard({
            title: '会议编号无效',
            body: `当前共检测到 ${activeMeetings.length} 场进行中会议，请发 /meet 查看编号后重试。`,
            tone: 'orange',
            appendLink: target.appendLink
          }),
          true,
          ownerAuthorize
        )
        return
      }
    } else if (activeMeetings.length === 1) {
      chosenMeeting = activeMeetings[0]
    } else {
      const delivered = await this.notifyCard(
        item,
        config,
        buildMeetingsCard({
          meetings: await buildRows(
            activeMeetings.map((meeting, idx) => ({ meeting, displayIndex: idx + 1 }))
          ),
          promptSelect: true,
          now: this.now(),
          appendLink: target.appendLink
        }),
        true,
        ownerAuthorize
      )
      if (delivered) setBoundedMap(this.meetingSnapshots, meetingScope, activeMeetings)
      return
    }

    const requestText = route.text.trim()
    if (!requestText) {
      await this.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '请补充问题或派活内容',
          body:
            route.action === 'dispatch' && route.bot
              ? `请在 /meet /${route.bot} 后写明需要派发的具体任务。`
              : '请在 /meet 后写明问题，例如：/meet 刚才讨论的方案卡点是什么？',
          tone: 'blue',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    const isDispatch = route.action === 'dispatch'
    const safeTopic = sanitizeMeetingTopic(chosenMeeting.topic)
    const meetingEndKey = `${meetingScope}\u0000${chosenMeeting.meetingId}`
    const askLockKey = `ask:${meetingScope}\u0000${targetBot.toLowerCase()}\u0000${chosenMeeting.meetingId}`
    const stateLockKey = `state:${meetingScope}\u0000${chosenMeeting.meetingId}`

    const markMeetingEnded = async (): Promise<void> => {
      setBoundedMap(this.endedMeetings, meetingEndKey, this.now())
      await this.withMeetingLock(stateLockKey, async () => {
        await this.mappings
          .removeMeetingById(meetingScope, chosenMeeting!.meetingId)
          .catch(() => {})
      })
    }

    const fetchFormattedEvents = async (pageToken?: string) => {
      try {
        const eventsResult = await this.meetings!.fetchMeetingEvents(
          chosenMeeting!.meetingId,
          pageToken
        )
        return formatMeetingContext(
          { ...chosenMeeting!, topic: safeTopic },
          eventsResult,
          { incremental: !!pageToken }
        )
      } catch (error) {
        const reason = describeError(error)
        this.log(`拉取会中事件失败：${reason}`)
        if (reason === 'meeting_ended' || reason === 'meeting_not_found') {
          // 无论问答还是派活命中会议结束，均标记并按同会议作用域加锁清理全部绑定。
          await markMeetingEnded()
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '该会议已结束',
              body: `会议「${safeTopic}」已结束，请直接查询会后妙记或智能纪要。`,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true,
            ownerAuthorize
          )
          return null
        }
        await this.notifyCard(
          item,
          config,
          buildNoticeCard({
            title: '拉取会议实时内容失败',
            body: `无法读取会议「${safeTopic}」的事件流：${reason}`,
            tone: 'red',
            appendLink: target.appendLink
          }),
          true,
          ownerAuthorize
        )
        return null
      }
    }

    const executeMeet = async () => {
      let existingMeetingSession = !isDispatch
        ? await this.mappings.getMeeting(meetingScope, targetBot, chosenMeeting!.meetingId)
        : null

      // 先校验已有会议会话是否仍存活且非 Home；读取失败时 fail-closed，绝不带着旧游标建新会话。
      if (existingMeetingSession) {
        try {
          const liveList = await this.listChats(targetBot)
          const alive = liveList.some(
            (c) => c.id === existingMeetingSession!.orcaChatId && !c.closed && !c.home
          )
          if (!alive) {
            await this.withMeetingLock(stateLockKey, async () => {
              await this.mappings
                .removeMeeting(meetingScope, targetBot, chosenMeeting!.meetingId)
                .catch(() => {})
            })
            existingMeetingSession = null
          }
        } catch (error) {
          this.log(`校验已有会议会话失败：${describeError(error)}`)
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: '暂时无法核验会议会话',
              body: NOTIFY.chatListFailed,
              tone: 'red',
              appendLink: target.appendLink
            }),
            true
          )
          return
        }
      }

      const formatted = await fetchFormattedEvents(existingMeetingSession?.pageToken)
      if (!formatted) return

      const liveAuth = this.checkLiveBotAuth(item, targetBot, true)
      if (!liveAuth.ok) {
        if (!liveAuth.ownerRevoked) {
          await this.notifyCard(
            item,
            config,
            buildNoticeCard({
              title: liveAuth.title,
              body: liveAuth.body,
              tone: 'orange',
              appendLink: target.appendLink
            }),
            true
          )
        } else {
          this.log(`会议事件拉取后 Owner 授权已撤销：${liveAuth.title}`)
        }
        return
      }

      const bindAfterSend = async (
        orcaChatId: string,
        sentAt: number,
        usedFormatted: typeof formatted,
        reusedSession: typeof existingMeetingSession
      ): Promise<void> => {
        if (!isDispatch) {
          let saved = false
          const turns =
            reusedSession && reusedSession.orcaChatId === orcaChatId
              ? reusedSession.turns + 1
              : 1
          await this.withMeetingLock(stateLockKey, async () => {
            // 若并发派单已确认会议结束并完成清理，绝不再将失效绑定写回存储。
            if (this.stopped || this.endedMeetings.has(meetingEndKey)) return
            await this.mappings.saveMeeting({
              feishuChatId: meetingScope,
              botName: targetBot,
              meetingId: chosenMeeting!.meetingId,
              meetingNo: chosenMeeting!.meetingNo,
              topic: safeTopic,
              orcaChatId,
              pageToken: usedFormatted.pageToken ?? reusedSession?.pageToken,
              lastSyncAt: sentAt,
              updatedAt: sentAt,
              turns
            })
            saved = true
          })
          if (!this.stopped && saved && item.chatType === 'p2p' && item.source !== 'user') {
            await this.mappings
              .recordRecent({
                feishuChatId: item.chatId,
                botName: targetBot,
                orcaChatId,
                label: `会议：${safeTopic}`,
                turns,
                updatedAt: sentAt,
                kind: 'meeting',
                meetingId: chosenMeeting!.meetingId,
                meetingTopic: safeTopic
              })
              .catch(() => {})
          }
        } else if (!this.stopped && item.chatType === 'p2p' && item.source !== 'user') {
          await this.mappings
            .recordRecent({
              feishuChatId: item.chatId,
              botName: targetBot,
              orcaChatId,
              label: `会中派单：${summarizeRequestLabel(requestText) || safeTopic}`,
              turns: 1,
              updatedAt: sentAt,
              kind: 'dm'
            })
            .catch(() => {})
        }
      }

      const finishReaction = this.startReaction(item, config)
      try {
        const turnResult = await this.runTurn(item, targetBot, primaryBot, requestText, config, finishReaction, {
          mode: isDispatch ? 'meeting-dispatch' : 'meeting-ask',
          existingChatId: isDispatch ? null : existingMeetingSession?.orcaChatId ?? null,
          requireExistingChat: !isDispatch && !!existingMeetingSession?.pageToken,
          subjectLabel: safeTopic,
          extraContext: formatted.block,
          onBoundChat: (orcaChatId, sentAt) =>
            bindAfterSend(orcaChatId, sentAt, formatted, existingMeetingSession)
        })
        if (turnResult === 'existing_chat_gone') {
          // 既有会话在两次读取间隙被关闭或删除：清旧游标并重新拉取完整会议快照重建会话。
          await this.withMeetingLock(stateLockKey, async () => {
            await this.mappings
              .removeMeeting(meetingScope, targetBot, chosenMeeting!.meetingId)
              .catch(() => {})
          })
          const fullFormatted = await fetchFormattedEvents(undefined)
          if (!fullFormatted) return
          const retryAuth = this.checkLiveBotAuth(item, targetBot, true)
          if (!retryAuth.ok) {
            if (!retryAuth.ownerRevoked) {
              await this.notifyCard(
                item,
                config,
                buildNoticeCard({
                  title: retryAuth.title,
                  body: retryAuth.body,
                  tone: 'orange',
                  appendLink: target.appendLink
                }),
                true
              )
            } else {
              this.log(`会议重建会话前 Owner 授权已撤销：${retryAuth.title}`)
            }
            return
          }
          await this.runTurn(item, targetBot, primaryBot, requestText, config, finishReaction, {
            mode: 'meeting-ask',
            existingChatId: null,
            requireExistingChat: false,
            subjectLabel: safeTopic,
            extraContext: fullFormatted.block,
            onBoundChat: (orcaChatId, sentAt) => bindAfterSend(orcaChatId, sentAt, fullFormatted, null)
          })
        }
      } finally {
        await finishReaction()
      }
    }

    if (isDispatch) {
      await executeMeet()
    } else {
      await this.withMeetingLock(askLockKey, executeMeet)
    }
  }

  private reportStatus(
    item: IncomingMessage,
    bot: string,
    config: BridgeConfig
  ): Promise<void> {
    return handleStatusCommand(
      this.commandHost(),
      item,
      bot,
      config,
      NOTIFY.noBot,
      NOTIFY.privateUnavailable
    )
  }

  // 表情与交接并行。正常完成时与终态卡并行清理，提前返回时由 finally 兜底。
  private startReaction(item: IncomingMessage, config: BridgeConfig) {
    let ending: Promise<void> | undefined
    const reaction = this.beginReaction(item, config, () => !!ending)
    return () => ending ??= reaction.then(handle => this.endReaction(item, handle))
  }

  /**
   * Adds the "processing" reaction. The tenant may not accept OnIt, so the
   * documented fallbacks are tried in order; each failure is silent and the
   * turn continues either way.
   *
   * The SDK returns the reaction id. Keeping it lets `endReaction` call the
   * delete API directly, which is covered by `im:message.reactions:write_only`
   * and cannot remove a same-emoji reaction added by another app.
   */
  private async beginReaction(
    item: IncomingMessage,
    config: BridgeConfig,
    ending: () => boolean
  ): Promise<ReactionHandle | null> {
    if (!config.onItReaction || item.session?.replyAs === 'user') return null
    // `owner-dm` promises the group sees no reaction; respect it.
    if (this.replyTarget(item, config).privateMode) return null
    const add = this.channel.addReaction
    if (typeof add !== 'function') return null
    for (const emoji of REACTION_FALLBACKS) {
      if (this.stopped || ending() || !this.authorized(item) ||
          this.replyTarget(item, this.getConfig()).privateMode) return null
      try {
        const added = await add.call(this.channel, item.messageId, emoji)
        const reactionId = typeof added === 'string' ? added.trim() : ''
        if (reactionId) return { emoji, reactionId }
        this.log('添加处理中表情未返回 reaction id，跳过移除。')
        return null
      } catch {
        // Try the next fallback; the message is still processed.
      }
    }
    this.log('添加处理中表情失败，继续处理消息。')
    return null
  }

  /** Best-effort removal after the turn, whether it succeeded or timed out. */
  private async endReaction(
    item: IncomingMessage,
    reaction: ReactionHandle | null
  ): Promise<void> {
    if (!reaction) return
    const remove = this.channel.removeReaction
    if (typeof remove !== 'function') return
    try {
      await remove.call(this.channel, item.messageId, reaction.reactionId)
    } catch {
      this.log('移除处理中表情失败，忽略。')
    }
  }

  /**
   * Posts the "processing" card(s) once. Returns null when progress is disabled,
   * the channel cannot update cards, or every send failed — callers then fall
   * back to the existing text notices.
   *
   * A DM gets a single detail card in the already-private chat. A group always
   * gets the basic card; a trusted sender (`open_id` in the DM allowlist) also
   * gets a detail card by DM. The two cards update, finish and recall
   * independently, and a failed DM send silently degrades to the basic card.
   */
  private async startProgressCard(
    item: IncomingMessage,
    bot: string,
    startedAt: number,
    config: BridgeConfig,
    authorize?: () => boolean
  ): Promise<ProgressCards | null> {
    if (!config.showProgress || item.session?.replyAs === 'user') return null
    if (authorize && !authorize()) return null
    // Without updateCard the card could never leave "processing"; don't post it.
    if (typeof this.channel.updateCard !== 'function') return null

    const bindings: ProgressCardBinding[] = []
    const target = this.replyTarget(item, config)
    if (target.privateMode) {
      // 私聊投递不代表有权查看工具参数和审批详情，需按实时配置复核 DM 白名单信任权限。
      if (!target.chatId) {
        this.log(NOTIFY.privateUnavailable)
        return null
      }
      const liveCfg = this.getConfig()
      const detail = isTrustedDetailSender(item, liveCfg)
      const detailAuthorize = detail
        ? () => (!authorize || authorize()) && isTrustedDetailSender(item, this.getConfig())
        : authorize
      const card = await this.sendProgressCard(item, target.chatId, bot, startedAt, {
        detail,
        context: detail ? detailContext(item) : undefined,
        label: detail ? '私聊细节卡' : '私聊基础卡',
        authorize: detailAuthorize
      })
      if (card) bindings.push({ card, level: detail ? 'detail' : 'basic', primary: true })
      return bindings.length > 0 ? new ProgressCards(bindings) : null
    }

    if (item.chatType === 'p2p' && !item.session) {
      const p2pDetailAuthorize = () =>
        (!authorize || authorize()) && isTrustedDetailSender(item, this.getConfig())
      const card = await this.sendProgressCard(item, item.chatId, bot, startedAt, {
        detail: true,
        replyTo: item.messageId,
        authorize: p2pDetailAuthorize
      })
      if (card) bindings.push({ card, level: 'detail', primary: true })
      return bindings.length > 0 ? new ProgressCards(bindings) : null
    }

    const baseTask = this.sendProgressCard(item, item.chatId, bot, startedAt, {
      detail: false,
      replyTo: item.messageId,
      authorize
    })
    // 严格话题必须先确认根消息可回复；普通群的两张卡可独立投递。
    if (item.session && !(await baseTask)) return null
    const detailTask = isTrustedDetailSender(item, this.getConfig())
      ? this.sendProgressCard(item, item.senderId, bot, startedAt, {
          detail: true,
          context: detailContext(item),
          label: '私聊细节卡',
          authorize: () => (!authorize || authorize()) && isTrustedDetailSender(item, this.getConfig())
        })
      : null
    const [base, detail] = await Promise.all([baseTask, detailTask])
    if (base) bindings.push({ card: base, level: 'basic', primary: true })
    if (detail) bindings.push({ card: detail, level: 'detail' })

    return bindings.length > 0 ? new ProgressCards(bindings) : null
  }

  /** Posts one card and returns its updater; logs and returns null on failure. */
  private async sendProgressCard(
    item: IncomingMessage,
    chatId: string,
    bot: string,
    startedAt: number,
    options: { detail: boolean; context?: string; replyTo?: string; label?: string; authorize?: () => boolean }
  ): Promise<ProgressCard | null> {
    try {
      const result = await this.delivery.send(item,
        { chatId, replyTo: options.replyTo, privateMode: !options.replyTo, appendLink: '' },
        {
          card: buildProgressCard({
            status: 'working',
            botName: bot,
            startedAt,
            now: this.now(),
            view: { steps: [] },
            detail: options.detail,
            context: options.context
          })
        },
        options.replyTo ? 'progress' : 'detail',
        options.authorize
      )
      const { messageId } = result
      if (typeof messageId !== 'string' || !messageId) {
        this.log('进度卡片已发送但没有返回 messageId，跳过进度同步。')
        return null
      }
      return new ProgressCard(this.channel, messageId, (message) => this.log(message), {
        authorized: () => this.authorized(item) && (!options.authorize || options.authorize()),
        botName: bot,
        startedAt,
        now: this.now,
        detail: options.detail,
        context: options.context
      })
    } catch (error) {
      const label = options.label ?? '进度卡片'
      this.log(`${label}发送失败：${describeError(error)}`)
      if (label === '私聊细节卡') {
        // The sender may never have opened a DM with the bot, or the app's DM
        // range excludes them. Keep the group card and the reply path working.
        this.log('私聊细节卡不可用，仅保留群基础卡。')
      }
      return null
    }
  }

  /**
   * The wait for one turn. An explicit option wins (tests, development);
   * otherwise the saved config decides. It is snapshotted once per turn, so a
   * config change while waiting affects the next message, not this one.
   */
  private resolveReplyTimeoutMs(config: BridgeConfig): number {
    if (this.replyTimeoutOverrideMs !== undefined) return this.replyTimeoutOverrideMs
    return normalizeReplyTimeoutMinutes(config.replyTimeoutMinutes) * 60_000
  }

  private async waitForReply(
    bot: string,
    orcaChatId: string,
    baseline: TranscriptSnapshot,
    body: string,
    timeoutMs: number,
    onProgress?: (
      basic: ProgressView,
      detail: ProgressView | null,
      state: string | null
    ) => void,
    wantDetail = false
  ): Promise<{ text: string; basic: ProgressView; detail: ProgressView | null } | null> {
    const started = this.now()
    const deadline = started + timeoutMs
    const cursor: JournalCursor = {}
    let warned = false
    let failures = 0
    while (!this.stopped && this.now() < deadline) {
      let reply: ReadReplyResult | null = null
      try {
        reply = await this.gateway.readReply(orcaChatId)
        failures = 0
      } catch (error) {
        reply = null
        if (++failures >= 2 && !this.stopped) {
          failures = 0
          try {
            const chats = await this.listChats(bot)
            if (!chats.some(chat => chat.id === orcaChatId && !chat.closed)) return null
          } catch {
            // 列表读取失败不能证明会话已关闭。
          }
        }
        if (!warned) {
          this.log(`轮询 Bot 回复失败：${describeError(error)}`)
          warned = true
        }
      }

      if (this.stopped) return null
      if (reply) {
        // The basic view never reads the journal: it is safe for a group card.
        // Only a detail card pays for `journal.read()`.
        let basic: ProgressView = { steps: [] }
        let detail: ProgressView | null = null
        if (onProgress && handoffEntryIndex(reply.entries, body) >= 0) {
          basic = progressView(reply.entries, 8, false)
          if (wantDetail) detail = this.progressFor(orcaChatId, reply.entries, cursor)
          onProgress(basic, detail, reply.state)
        }
        // A transcript that changed after the send, in a settled state, with a
        // new assistant text after our own handoff entry (prefix + ref). The
        // same text twice in a row still counts because the entry count/signature
        // moved. When the matched handoff has no assistant text after it we keep
        // waiting and eventually time out: forwarding the newest assistant text
        // instead could hand back the previous turn's answer.
        if (
          reply.state !== 'working' &&
          transcriptChanged(baseline, reply.entries)
        ) {
          const text = handoffReplyText(reply.entries, body)
          if (typeof text === 'string' && text.trim()) return { text, basic, detail }
        }
      }
      const now = this.now()
      const elapsed = now - started
      const interval = this.pollIntervalMs ?? (elapsed < 10_000 ? 1000 : elapsed < 60_000 ? 1500 : 2000)
      if (now < deadline) await this.sleep(Math.min(interval, deadline - now))
    }
    return null
  }

  /**
   * Reads the chat list and treats a malformed response as a failed read, so a
   * gateway bug can never produce an empty or partial discovery baseline.
   */
  private async listChats(bot: string): Promise<BotChatView[]> {
    const chats = await this.gateway.listChats(bot)
    if (!Array.isArray(chats)) throw new Error('Bot 会话列表格式异常')
    return chats
  }

  /** The transcript fingerprint to diff against; empty when it cannot be read. */
  private async readSnapshot(orcaChatId: string): Promise<TranscriptSnapshot> {
    try {
      const reply = await this.gateway.readReply(orcaChatId)
      return transcriptSnapshot(reply.entries)
    } catch (error) {
      this.log(`发送前读取聊天记录失败，使用空基线：${describeError(error)}`)
      return emptyTranscriptSnapshot()
    }
  }

  /**
   * The full detail view: the transcript's current turn, pending/error text and
   * the local journal's thinking/tool arguments merged in. Only called when a
   * detail card exists, so a group's basic card never reads the journal.
   */
  private progressFor(orcaChatId: string, entries: readonly TranscriptEntry[], cursor: JournalCursor): ProgressView {
    const base = progressView(entries, 8, true)
    const journal = this.getJournal()
    if (!journal) return base
    let rich: JournalProgress | null = null
    try {
      rich = journal.read(orcaChatId, cursor)
    } catch {
      rich = null
    }
    if (!rich || (rich.steps.length === 0 && !rich.thinking)) return base
    const view: ProgressView = { steps: rich.steps }
    if (base.pending) view.pending = base.pending
    if (base.error) view.error = base.error
    if (rich.thinking) view.thinking = rich.thinking
    return view
  }

  /** Lazily creates the journal reader so plugins without a log incur nothing. */
  private getJournal(): JournalProgressReader | null {
    if (!this.journalResolved) {
      this.journalResolved = true
      try {
        this.journal = new JournalProgressReader({
          log: (message) => this.log(message),
          userDataPath: process.env.ORCA_USER_DATA_PATH
        })
      } catch {
        this.journal = null
      }
    }
    return this.journal
  }

  /** Forwards the reply in chunks to the turn's reply target. */
  private async forward(
    item: IncomingMessage,
    reply: string,
    config: BridgeConfig,
    authorize?: () => boolean
  ): Promise<boolean> {
    const target = this.replyTarget(item, config)
    if (!target.chatId) {
      this.log(NOTIFY.privateUnavailable)
      return false
    }
    const chunks = chunkText(neutralizeMentions(stripAnsi(reply)), this.chunkLimit)
    if (chunks.length === 0) return false
    for (let index = 0; index < chunks.length; index += 1) {
      if (authorize && !authorize()) {
        this.log('分片回复投递前授权已撤销，已停止后续分片。')
        return false
      }
      const suffix =
        target.appendLink && index === chunks.length - 1
          ? `\n\n回到原群：${target.appendLink}`
          : ''
      const text = chunks[index] + suffix
      try {
        await this.delivery.send(item, target, { markdown: text }, 'reply-' + index, authorize)
      } catch (error) {
        if (error instanceof DeliveryUnauthorizedError) {
          this.log('分片回复投递时授权已撤销，已停止发送。')
          return false
        }
        if (item.session) {
          this.log('话题投递失败，已停止发送：' + describeError(error))
          return false
        }
        if (authorize && !authorize()) {
          this.log('纯文本降级前授权已撤销，已停止发送。')
          return false
        }
        this.log('markdown 发送失败，改用纯文本：' + describeError(error))
        try {
          await this.delivery.send(item, target, { text }, 'plain-' + index, authorize)
        } catch (err) {
          this.log('纯文本发送失败：' + describeError(err))
          return false
        }
      }
    }
    return true
  }

  private async notify(item: IncomingMessage, config: BridgeConfig, text: string, replyTo: boolean): Promise<void> {
    if (this.stopped) return
    const target = this.replyTarget(item, config)
    if (!target.chatId) {
      this.log(NOTIFY.privateUnavailable)
      return
    }
    if (target.appendLink) text += '\n\n回到原群：' + target.appendLink
    if (!replyTo) delete target.replyTo
    try {
      await this.delivery.send(item, target, { text }, 'notice')
    } catch (error) {
      this.log('提示发送失败：' + describeError(error))
    }
  }

  /**
   * 优先以飞书交互卡片回复命令结果，返回是否送达成功。
   * 严格话题模式下（item.session && !privateMode）失败即停止，严禁二次补发不同 UUID 的消息；
   * 仅在本人话题（replyAs=user）直接走纯文本，以及非话题 DM/owner-dm 卡片发送拒绝时降级纯文本。
   */
  private async notifyCard(
    item: IncomingMessage,
    config: BridgeConfig,
    message: CardMessage,
    replyTo: boolean,
    authorize?: () => boolean
  ): Promise<boolean> {
    if (this.stopped) return false
    if (authorize && !authorize()) return false
    const target = this.replyTarget(item, config)
    if (!target.chatId) {
      this.log(NOTIFY.privateUnavailable)
      return false
    }
    if (!replyTo) delete target.replyTo
    if (item.session?.replyAs === 'user') {
      try {
        await this.delivery.send(item, target, { text: message.fallbackText }, 'notice-plain', authorize)
        return true
      } catch (error) {
        this.log('命令纯文本回复失败：' + describeError(error))
        return false
      }
    }
    try {
      await this.delivery.send(item, target, { card: message.card }, 'notice-card', authorize)
      return true
    } catch (error) {
      if (error instanceof DeliveryUnauthorizedError) {
        this.log('敏感命令卡片投递时授权已撤销，已取消发送。')
        return false
      }
      if (item.session && !target.privateMode) {
        // 严格话题回执冲突或已发送后异常绝不补发第二条文本。
        this.log('话题命令卡片投递失败，已停止发送：' + describeError(error))
        return false
      }
      if (authorize && !authorize()) {
        this.log('敏感命令降级纯文本前授权已撤销，已取消发送。')
        return false
      }
      this.log('命令卡片发送失败，降级为纯文本：' + describeError(error))
      try {
        await this.delivery.send(item, target, { text: message.fallbackText }, 'notice-plain', authorize)
        return true
      } catch (err) {
        this.log('命令降级纯文本发送失败：' + describeError(err))
        return false
      }
    }
  }

  /**
   * `owner-dm` group mode sends every part of the turn privately to the
   * triggering sender, with an AppLink back to the group. The private chat is
   * addressed by the sender's `ou_` open_id; when the event did not include
   * one, nothing is sent to the group (fail closed for privacy).
   */
  private replyTarget(item: IncomingMessage, config: BridgeConfig): ReplyTarget {
    if (item.session ? item.session.replyAs === 'owner-dm'
      : item.chatType === 'group' && config.groupReplyMode === 'owner-dm') {
      const sender = typeof item.senderId === 'string' ? item.senderId.trim() : ''
      if (!sender.startsWith('ou_')) {
        return { chatId: '', appendLink: '', privateMode: true }
      }
      return {
        chatId: sender,
        appendLink: groupAppLink(item.chatId, config.domain),
        privateMode: true
      }
    }
    return {
      chatId: item.chatId,
      replyTo: item.messageId,
      appendLink: '',
      privateMode: false
    }
  }

  private settleIdle(): void {
    if (![...this.queues.values()].every((queue) => !queue.running && queue.items.length === 0)) {
      return
    }
    const waiters = this.idleWaiters.splice(0)
    for (const resolve of waiters) resolve()
  }
}

export function describeError(error: unknown): string {
  if (error instanceof Error) return sanitizeCliText(error.message)
  return sanitizeCliText(String(error))
}
