// 按话题或聊天排队，同一 Bot 只串行创建与发现。
import { Delivery, neutralizeMentions, type DeliveryPorts } from './delivery'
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
import { mappingKey, resolveRoute } from './route'
import { READ_ONLY_SUMMARY_INSTRUCTION, type ReferenceContext, type ReferenceRequest } from './reference'
import {
  ProgressCard,
  ProgressCards,
  buildProgressCard,
  type ProgressCardBinding
} from './progress'
import { JournalProgressReader, type JournalProgress } from './journal'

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
  pollIntervalMs: 2000,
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

interface QueueState {
  items: { item: IncomingMessage; privateOnly: boolean }[]
  running: boolean
}

export interface BridgeDeps extends DeliveryPorts {
  userReferences?: ReferencePort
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

export class Bridge {
  private readonly delivery: Delivery
  private readonly userReferences?: ReferencePort
  private readonly creating = new Map<string, Promise<void>>()
  private readonly gateway: BridgeGateway
  private readonly channel: ChannelPort
  private readonly mappings: MappingStore
  private readonly getConfig: () => BridgeConfig
  private readonly log: (message: string) => void
  private readonly onRefused?: (refused: LastRefused) => void | Promise<void>
  private readonly dedup: Deduper
  private readonly pollIntervalMs: number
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
    this.pollIntervalMs = deps.options?.pollIntervalMs ?? DEFAULTS.pollIntervalMs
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
          await this.mappings.messages.rollback(message.messageId, key)
        } catch (error) {
          this.log('撤销消息占用失败：' + describeError(error))
        }
      }
    }
    this.dedup.add(message.messageId, now)
    const admission = this.enqueue(message, !session && privateOnly)
    if (admission === 'queued') return decision
    if (admission === 'queue_full') {
      await this.noticeDrop(message, config, NOTIFY.queueFull)
      return { allowed: false, reason: 'queue_full' }
    }
    await this.noticeDrop(message, config, NOTIFY.senderRateLimited)
    return { allowed: false, reason: 'rate_limited' }
  }

  stop(): void {
    this.stopped = true
    this.mappings.messages.clearRetries()
    for (const [key, queue] of this.queues) {
      queue.items.length = 0
      if (!queue.running) this.queues.delete(key)
    }
    this.senderBuckets.clear()
    this.lastDropNoticeAt.clear()
    if (this.journalResolved && this.journal) {
      try {
        this.journal.close()
      } catch {
        // Closing the read-only journal is best-effort.
      }
    }
    this.settleIdle()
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
  private enqueue(message: IncomingMessage, privateOnly: boolean): 'queued' | 'queue_full' | 'rate_limited' {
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
    target.items.push({ item: message, privateOnly })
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
        const { item, privateOnly } = queue.items.shift()!
        const config = { ...this.getConfig() }
        // 准入和出队任一时刻要求私聊，都不能向群发送。
        if (privateOnly) config.groupReplyMode = 'owner-dm'
        try {
          await this.process(item, config)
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

  private async process(item: IncomingMessage, config: BridgeConfig): Promise<void> {
    if (item.session) {
      const s = item.session
      item.session = await this.mappings.threads.find(s.appId, s.chatId, s.rootMessageId) ?? s
      if (!this.authorized(item)) return
    }
    const primaryBot = config.botName.trim()
    const route = resolveRoute(item.content ?? '', primaryBot, config.routableBots)

    const session = item.session
    const defaultBot = session?.botName || primaryBot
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
      if (session) {
        item.session = await this.mappings.threads.save(session, { orcaChatId: null, status: 'active' })
        this.mappings.messages.resume(threadKey(session))
      } else if (!await this.resetMapping(item.chatId, bot, primaryBot)) {
        await this.notify(item, config, NOTIFY.resetFailed, false)
        return
      }
      if (!route.text) {
        await this.notify(item, config, NOTIFY.newChatStarted, false)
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
    const reaction = await this.beginReaction(item, config)
    try {
      await this.runTurn(item, bot, primaryBot, requestText, config)
    } finally {
      await this.endReaction(item, reaction)
    }
  }

  /** One handoff turn: mapping, reference expansion, handoff, wait, forward. */
  private async runTurn(
    item: IncomingMessage,
    bot: string,
    primaryBot: string,
    requestText: string,
    config: BridgeConfig
  ): Promise<void> {
    const key = mappingKey(item.chatId, bot, primaryBot)
    const mapping = item.session ?? await this.mappings.get(key)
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
      return
    }

    let orcaChatId = mapping?.orcaChatId ?? null
    if (orcaChatId && !chats.some((chat) => chat.id === orcaChatId && !chat.closed)) {
      // Only a successful list that omits the mapped chat confirms it is gone
      // or closed; read that as a dead end and start over.
      try {
        if (item.session) await this.mappings.threads.save(item.session, { orcaChatId: null })
        else await this.mappings.remove(key)
      } catch (error) {
        this.log(`删除失效会话映射失败：${describeError(error)}`)
      }
      orcaChatId = null
    }

    // The `.cmd` path sanitizes the subject before it becomes the chat title.
    // sendHandoff sanitizes it again, which is safe because sanitizeCmdSubject
    // is idempotent; discovery must search for this same value.
    const rawSubject = randomUUID().replaceAll('-', '').slice(0, 10) + ' ' + buildSubject(item)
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
    // Anchor replies to this exact message: a repeated Feishu text produces the
    // same body, and only the ref distinguishes this turn from an earlier one.
    const body = appendHandoffRef(buildBody(item, requestText, reference), handoffRefFor(item))
    // Snapshot the transcript before sending: a reply is only forwarded when
    // the transcript changes after this point, so an older reply still in the
    // window can never be mistaken for the current turn's answer.
    let baseline: TranscriptSnapshot = emptyTranscriptSnapshot()
    let sentAt: number

    if (!orcaChatId) {
      // The successful read above is the pre-send baseline; never guess one.
      const beforeIds = new Set(chats.map((chat) => chat.id))
      const name = bot.toLowerCase()
      const previous = this.creating.get(name)
      let release!: () => void
      const lock = new Promise<void>(resolve => { release = resolve })
      this.creating.set(name, lock)
      let discovered: BotChatView | null
      try {
        await previous
        if (this.stopped || !this.authorized(item)) return
        sentAt = this.now()
        await this.gateway.sendHandoff({ bot, chat: 'new', subject, body })
        discovered = await discoverNewChat({
          listChats: () => this.listChats(bot), beforeIds, subject,
          timeoutMs: this.newChatTimeoutMs, intervalMs: this.newChatPollMs,
          now: this.now, sleep: this.sleep
        })
      } finally {
        release()
        if (this.creating.get(name) === lock) this.creating.delete(name)
      }
      if (!discovered) {
        this.log('新建 Bot 会话后没有找到新的会话 id')
        await this.notify(item, config, NOTIFY.createFailed, false)
        return
      }
      orcaChatId = discovered.id
      if (item.session) {
        item.session = await this.mappings.threads.save(item.session, { orcaChatId, lastActiveAt: this.now() })
      } else await this.mappings.set(key, orcaChatId, this.now())
    } else {
      baseline = await this.readSnapshot(orcaChatId)
      if (this.stopped || !this.authorized(item)) return
      sentAt = this.now()
      await this.gateway.sendHandoff({ bot, chat: orcaChatId, subject, body })
    }

    if (this.stopped) return
    const progress = await this.startProgressCard(item, bot, sentAt, config)
    if (item.session?.replyAs === 'bot' && config.showProgress && this.channel.updateCard && !progress) {
      // 严格话题首条投递失败，根消息可能已失效，禁止再尝试其他消息。
      return
    }
    let lastBasic: ProgressView = { steps: [] }
    let lastDetail: ProgressView | null = null
    const reply = await this.waitForReply(
      bot,
      orcaChatId,
      baseline,
      sentAt,
      body,
      this.resolveReplyTimeoutMs(config),
      progress
        ? (basic, detail) => {
            lastBasic = basic
            lastDetail = detail
            void progress.update(basic, detail, 'working')
          }
        : undefined,
      progress ? progress.needsDetail : false
    )

    if (this.stopped) return
    if (reply) {
      const forwarded = await this.forward(item, reply.text, config)
      if (progress) {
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
      return
    }

    if (progress) {
      const finished = await progress.finish('timeout', lastBasic, lastDetail)
      if (!finished) await this.notify(item, config, NOTIFY.timedOut, true)
    } else {
      await this.notify(item, config, NOTIFY.timedOut, true)
    }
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
   * `/status`: the bound bot, the connection and the mapping state. Never
   * includes the App Secret or an allowlist id.
   */
  private async reportStatus(
    item: IncomingMessage,
    bot: string,
    config: BridgeConfig
  ): Promise<void> {
    if (!bot) {
      await this.notify(item, config, NOTIFY.noBot, false)
      return
    }
    let mapped = false
    try {
      mapped = item.session ? !!item.session.orcaChatId : (await this.mappings.get(mappingKey(item.chatId, bot, config.botName))) !== null
    } catch {
      mapped = false
    }
    const target = this.replyTarget(item, config)
    if (!target.chatId) {
      this.log(NOTIFY.privateUnavailable)
      return
    }
    const routable = config.routableBots.length
      ? config.routableBots.map((name) => `/${name}`).join('、')
      : '未启用'
    const text = [
      'Feishu Bridge 状态 · Personal',
      `Bot：${bot}`,
      item.session ? '话题身份：' + item.session.replyAs + ' · ' + item.session.status : '连接：已连接',
      `会话：${mapped ? '已绑定，继续现有 Orca 聊天' : '未绑定，下一条消息会新建聊天'}`,
      ...(item.session?.orcaChatId ? ['Orca 会话：' + item.session.orcaChatId.slice(0, 12)] : []),
      `群聊回复：${target.privateMode ? '私聊发送者' : item.session ? '话题回复' : '群内回复'}`,
      `可路由 Bot：${routable}`
    ].join('\n')
    await this.notify(item, config, text, true)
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
    config: BridgeConfig
  ): Promise<ReactionHandle | null> {
    if (!config.onItReaction || item.session?.replyAs === 'user') return null
    // `owner-dm` promises the group sees no reaction; respect it.
    if (this.replyTarget(item, config).privateMode) return null
    const add = this.channel.addReaction
    if (typeof add !== 'function') return null
    for (const emoji of REACTION_FALLBACKS) {
      if (!this.authorized(item)) return null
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
    config: BridgeConfig
  ): Promise<ProgressCards | null> {
    if (!config.showProgress || item.session?.replyAs === 'user') return null
    // Without updateCard the card could never leave "processing"; don't post it.
    if (typeof this.channel.updateCard !== 'function') return null

    const bindings: ProgressCardBinding[] = []
    const target = this.replyTarget(item, config)
    if (target.privateMode) {
      // 私聊投递不代表有权查看工具参数和审批详情。
      if (!target.chatId) {
        this.log(NOTIFY.privateUnavailable)
        return null
      }
      const detail = isTrustedDetailSender(item, config)
      const card = await this.sendProgressCard(item, target.chatId, bot, startedAt, {
        detail,
        context: detail ? detailContext(item) : undefined,
        label: detail ? '私聊细节卡' : '私聊基础卡'
      })
      if (card) bindings.push({ card, level: detail ? 'detail' : 'basic', primary: true })
      return bindings.length > 0 ? new ProgressCards(bindings) : null
    }

    if (item.chatType === 'p2p' && !item.session) {
      const card = await this.sendProgressCard(item, item.chatId, bot, startedAt, {
        detail: true,
        replyTo: item.messageId
      })
      if (card) bindings.push({ card, level: 'detail', primary: true })
      return bindings.length > 0 ? new ProgressCards(bindings) : null
    }

    // Group chat: the whole chat sees this card, so it is basic only.
    const base = await this.sendProgressCard(item, item.chatId, bot, startedAt, {
      detail: false,
      replyTo: item.messageId
    })
    if (!base && item.session) return null
    if (base) bindings.push({ card: base, level: 'basic', primary: true })

    if (isTrustedDetailSender(item, config)) {
      // Private detail card addressed by open_id; `channel.send` maps `ou_…` to
      // Feishu's open_id receive type with the existing send scope.
      const detail = await this.sendProgressCard(item, item.senderId, bot, startedAt, {
        detail: true,
        context: detailContext(item),
        label: '私聊细节卡'
      })
      if (detail) bindings.push({ card: detail, level: 'detail' })
    }

    return bindings.length > 0 ? new ProgressCards(bindings) : null
  }

  /** Posts one card and returns its updater; logs and returns null on failure. */
  private async sendProgressCard(
    item: IncomingMessage,
    chatId: string,
    bot: string,
    startedAt: number,
    options: { detail: boolean; context?: string; replyTo?: string; label?: string }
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
        options.replyTo ? 'progress' : 'detail'
      )
      const { messageId } = result
      if (typeof messageId !== 'string' || !messageId) {
        this.log('进度卡片已发送但没有返回 messageId，跳过进度同步。')
        return null
      }
      return new ProgressCard(this.channel, messageId, (message) => this.log(message), {
        authorized: () => this.authorized(item),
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
    sentAt: number,
    body: string,
    timeoutMs: number,
    onProgress?: (
      basic: ProgressView,
      detail: ProgressView | null,
      state: string | null
    ) => void,
    wantDetail = false
  ): Promise<{ text: string; basic: ProgressView; detail: ProgressView | null } | null> {
    const deadline = this.now() + timeoutMs
    let warned = false
    while (!this.stopped && this.now() < deadline) {
      // `listChats` only confirms the chat is still open; a failure here must
      // not stop us from reading the transcript.
      let chatClosed = false
      try {
        const chats = await this.gateway.listChats(bot)
        chatClosed = !chats.some((candidate) => candidate.id === orcaChatId && !candidate.closed)
      } catch {
        // Unknown is not closed: the agent transcript is the stronger signal.
      }

      let reply: ReadReplyResult | null = null
      try {
        // Read every poll so the card tracks tools as they run.
        reply = await this.gateway.readReply(orcaChatId)
      } catch (error) {
        if (!warned) {
          this.log(`轮询 Bot 回复失败：${describeError(error)}`)
          warned = true
        }
      }

      if (reply) {
        // The basic view never reads the journal: it is safe for a group card.
        // Only a detail card pays for `journal.read()`.
        let basic: ProgressView = { steps: [] }
        let detail: ProgressView | null = null
        if (onProgress && handoffEntryIndex(reply.entries, body) >= 0) {
          basic = progressView(reply.entries, 8, false)
          if (wantDetail) detail = this.progressFor(orcaChatId, reply.entries)
          onProgress(basic, detail, reply.state)
        }
        // A transcript that changed after the send, in a settled state, with a
        // new assistant text after our own handoff entry (prefix + ref). The
        // same text twice in a row still counts because the entry count/signature
        // moved. When the matched handoff has no assistant text after it we keep
        // waiting and eventually time out: forwarding the newest assistant text
        // instead could hand back the previous turn's answer.
        if (
          !chatClosed &&
          reply.state !== 'working' &&
          transcriptChanged(baseline, reply.entries)
        ) {
          const text = handoffReplyText(reply.entries, body)
          if (typeof text === 'string' && text.trim()) return { text, basic, detail }
        }
      }
      await this.sleep(this.pollIntervalMs)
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
  private progressFor(orcaChatId: string, entries: readonly TranscriptEntry[]): ProgressView {
    const base = progressView(entries, 8, true)
    const journal = this.getJournal()
    if (!journal) return base
    let rich: JournalProgress | null = null
    try {
      rich = journal.read(orcaChatId)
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
    config: BridgeConfig
  ): Promise<boolean> {
    const target = this.replyTarget(item, config)
    if (!target.chatId) {
      this.log(NOTIFY.privateUnavailable)
      return false
    }
    const chunks = chunkText(neutralizeMentions(stripAnsi(reply)), this.chunkLimit)
    if (chunks.length === 0) return false
    for (let index = 0; index < chunks.length; index += 1) {
      const suffix =
        target.appendLink && index === chunks.length - 1
          ? `\n\n回到原群：${target.appendLink}`
          : ''
      const text = chunks[index] + suffix
      try {
        await this.delivery.send(item, target, { markdown: text }, 'reply-' + index)
      } catch (error) {
        if (item.session) {
          this.log('话题投递失败，已停止发送：' + describeError(error))
          return false
        }
        this.log('markdown 发送失败，改用纯文本：' + describeError(error))
        try {
          await this.delivery.send(item, target, { text }, 'plain-' + index)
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
