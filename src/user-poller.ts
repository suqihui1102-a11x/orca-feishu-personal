import { STORAGE_KEYS, type BridgeConfig, type PersonalChatRule } from './config'
import { validRoute, type IncomingMessage } from './incoming'
import type { LarkCli } from './lark-cli'
import type { JsonStorage } from './mapping'
import type { Decision } from './policy'
import { RouteConflictError, type ThreadSession, type ThreadSessions } from './thread-session'

interface PollOptions {
  config: BridgeConfig
  storage: JsonStorage
  threads: ThreadSessions
  cli: Pick<LarkCli, 'list'>
  accept: (message: IncomingMessage) => Promise<Decision>
  seed?: (ids: string[]) => Promise<void>
  logDrop?: (reason: 'invalid_route' | 'route_conflict') => void
  status: (error: string | null) => void
  botOpenId: () => string | undefined
  now?: () => number
}

interface Cursor { start: number; at: number }

export class UserPollSource {
  private started = false
  private stopped = false
  private timer?: ReturnType<typeof setTimeout>
  private idle = 0
  private backoff = 0
  private readonly now: () => number

  constructor(private readonly options: PollOptions) {
    this.now = options.now ?? Date.now
  }

  start() {
    if (this.started || this.stopped) return
    this.started = true
    const tick = async () => {
      const delay = await this.poll()
      if (!this.stopped) this.timer = setTimeout(tick, delay)
    }
    void tick()
  }

  stop() {
    this.stopped = true
    clearTimeout(this.timer)
  }

  async poll(): Promise<number> {
    const { config, status, storage, threads } = this.options
    const interval = config.personalPollIntervalSec * 1000
    if (this.stopped) return interval
    let active = false
    let error: string | null = null
    const fail = (err: unknown) => {
      if (error !== 'rate_limit') error = err instanceof Error ? err.message : '轮询失败'
    }
    try {
      const now = this.now()
      const raw = await storage.get(STORAGE_KEYS.personalCursors) as Record<string, Cursor> | null
      if (this.stopped) return interval
      const cursors: Record<string, Cursor> = {}
      const jobs: Array<() => Promise<void>> = []
      const recent = (await threads.all()).filter(s => s.appId === config.appId &&
        s.ownerId === config.ownerOpenId && s.replyAs !== 'owner-dm' && !!s.threadId &&
        s.lastActiveAt >= now - 86_400_000 && config.personalChats.some(r =>
          r.chatId === s.chatId && (!s.personal || r.replyAs === s.replyAs)))
        .sort((a, b) => b.lastActiveAt - a.lastActiveAt).slice(0, 20)
      if (this.stopped) return interval
      for (const rule of config.personalChats) {
        const key = JSON.stringify([config.appId, config.ownerOpenId, rule.chatId, rule.chatType])
        const saved = raw?.[key]
        const isFirst = !(saved && Number.isFinite(saved.at) && Number.isFinite(saved.start))
        const cursor = isFirst ? { start: now, at: now } : { ...saved }
        if (!isFirst) cursors[key] = cursor
        const floor = Math.max(cursor.start, now - 300_000)
        const since = Math.max(floor, cursor.at - 90_000)
        const threadJobs = recent.filter(s => s.chatId === rule.chatId).map(session => async () => {
          const result = await this.read(rule, Math.max(floor, session.createdAt), session)
          active ||= result.active
        })
        if (isFirst && this.options.seed) {
          const seed = this.options.seed
          jobs.push(async () => {
            const initial = await this.options.cli.list(rule, now - 120_000, undefined, this.options.logDrop)
            if (this.stopped) return
            // 分钟级记录以首次列表中的同分钟 ID 去重，精确时间不能越过启动边界。
            await seed(initial.filter(m => this.validRow(m) && (m.minuteStart ?? m.createTime ?? Infinity) <= now)
              .map(m => m.messageId))
            if (this.stopped) return
            cursors[key] = cursor
            jobs.push(...threadJobs)
          })
          continue
        }
        jobs.push(async () => {
          const result = await this.read(rule, since)
          if (this.stopped) return
          if (!result.pending) cursor.at = now
          cursors[key] = cursor
          active ||= result.active
        }, ...threadJobs)
      }
      const worker = async () => {
        while (!this.stopped && error !== 'rate_limit') {
          const job = jobs.shift()
          if (!job) return
          try { await job() } catch (err) { fail(err) }
        }
      }
      await Promise.all([worker(), worker()])
      if (!this.stopped && (raw || Object.keys(cursors).length)) {
        await storage.set(STORAGE_KEYS.personalCursors, cursors)
      }
    } catch (err) {
      fail(err)
    }
    if (!this.stopped) status(error)
    this.idle = active ? 0 : this.idle + 1
    this.backoff = error === 'rate_limit' ? Math.min(300_000, Math.max(30_000, this.backoff * 2)) : 0
    return Math.max(interval, this.backoff, this.idle >= 3 ? 25_000 : 0)
  }

  private validRow(message: IncomingMessage) {
    if (validRoute(message.messageId, message.rootId, message.threadId)) return true
    this.options.logDrop?.('invalid_route')
    return false
  }

  private async read(rule: PersonalChatRule, since: number, session?: ThreadSession) {
    const { cli, accept, botOpenId, config, logDrop } = this.options
    const messages = await cli.list(rule, since, session?.threadId || session?.rootMessageId, logDrop)
    let pending = false
    let active = false
    for (const message of messages) {
      if (this.stopped) break
      if (!this.validRow(message) || message.senderId !== config.ownerOpenId || message.senderType !== 'user' ||
          !message.createTime || message.createTime < since) continue
      if (session) {
        if (message.messageId === session.rootMessageId) continue
        if ((message.rootId && message.rootId !== session.rootMessageId) ||
            (message.threadId && session.threadId && message.threadId !== session.threadId)) {
          logDrop?.('route_conflict')
          continue
        }
        message.rootId = session.rootMessageId
        message.threadId ||= session.threadId
      }
      const bot = botOpenId()
      const mention = bot && message.mentions?.find(m => m.openId === bot)
      if (mention) mention.isBot = true
      message.mentionedBot = !!mention
      let decision: Decision
      try {
        decision = await accept(message)
      } catch (error) {
        // 只跳过确定的绑定冲突。存储或限流异常仍由整批任务处理。
        if (!(error instanceof RouteConflictError)) throw error
        logDrop?.('route_conflict')
        continue
      }
      if (this.stopped) break
      if (decision.allowed) active = true
      else if (decision.reason === 'pending') pending = true
      else if (decision.reason === 'invalid_route') logDrop?.(decision.reason)
    }
    return { active, pending }
  }
}
