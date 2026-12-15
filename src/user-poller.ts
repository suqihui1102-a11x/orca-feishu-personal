import type { BridgeConfig, PersonalChatRule } from './config'
import type { IncomingMessage } from './incoming'
import type { LarkCli } from './lark-cli'
import type { JsonStorage } from './mapping'
import type { Decision } from './policy'
import type { ThreadSession, ThreadSessions } from './thread-session'

interface PollOptions {
  config: BridgeConfig
  storage: JsonStorage
  threads: ThreadSessions
  cli: Pick<LarkCli, 'list'>
  accept: (message: IncomingMessage) => Promise<Decision>
  seed?: (ids: string[]) => Promise<void>
  status: (error: string | null) => void
  botOpenId: () => string | undefined
  now?: () => number
}

interface Cursor { start: number; at: number }

export class UserPollSource {
  private stopped = false
  private timer?: ReturnType<typeof setTimeout>
  private idle = 0
  private backoff = 0
  private readonly now: () => number

  constructor(private readonly options: PollOptions) {
    this.now = options.now ?? Date.now
  }

  start() {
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
    let active = false
    let error: string | null = null
    const fail = (err: unknown) => {
      if (error !== 'rate_limit') error = err instanceof Error ? err.message : '轮询失败'
    }
    try {
      const now = this.now()
      const raw = await storage.get('personalCursors') as Record<string, Cursor> | null
      const cursors: Record<string, Cursor> = {}
      const jobs: Array<() => Promise<void>> = []
      const recent = (await threads.all()).filter(s => s.appId === config.appId &&
        s.ownerId === config.ownerOpenId &&
        s.lastActiveAt >= now - 86_400_000 && config.personalChats.some(r => r.chatId === s.chatId))
        .sort((a, b) => b.lastActiveAt - a.lastActiveAt).slice(0, 20)
      for (const rule of config.personalChats) {
        const key = JSON.stringify([config.appId, config.ownerOpenId, rule.chatId, rule.chatType])
        const saved = raw?.[key]
        const isFirst = !(saved && Number.isFinite(saved.at) && Number.isFinite(saved.start))
        // 首次启动的下界单独保存，并先将当前分钟内既有消息 seed 进已见集合，既不回放历史也不漏同分钟新消息。
        const cursor = cursors[key] = isFirst ? { start: now, at: now } : { ...saved }
        const floor = Math.max(cursor.start, now - 300_000)
        const since = Math.max(floor, cursor.at - 90_000)
        jobs.push(async () => {
          if (isFirst && this.options.seed) {
            const initial = await this.options.cli.list(rule, now - 120_000)
            await this.options.seed(initial.map(m => m.messageId))
            return
          }
          const result = await this.read(rule, since)
          if (!result.pending) cursor.at = now
          active ||= result.active
        })
        for (const session of recent.filter(s => s.chatId === rule.chatId && s.replyAs !== 'owner-dm' && !!s.threadId)) {
          jobs.push(async () => {
            const result = await this.read(rule, Math.max(floor, session.createdAt), session)
            active ||= result.active
          })
        }
      }
      const worker = async () => {
        while (!this.stopped && error !== 'rate_limit') {
          const job = jobs.shift()
          if (!job) return
          try { await job() } catch (err) { fail(err) }
        }
      }
      await Promise.all([worker(), worker()])
      if (!this.stopped) await storage.set('personalCursors', cursors)
    } catch (err) {
      fail(err)
    }
    if (!this.stopped) status(error)
    this.idle = active ? 0 : this.idle + 1
    this.backoff = error === 'rate_limit' ? Math.min(300_000, Math.max(30_000, this.backoff * 2)) : 0
    return Math.max(interval, this.backoff, this.idle >= 3 ? 25_000 : 0)
  }

  private async read(rule: PersonalChatRule, since: number, session?: ThreadSession) {
    const { cli, accept, botOpenId, config } = this.options
    const messages = await cli.list(rule, since, session?.threadId || session?.rootMessageId)
    let pending = false
    let active = false
    for (const message of messages) {
      if (this.stopped) break
      if (message.senderId !== config.ownerOpenId || message.senderType !== 'user' ||
          !message.createTime || message.createTime < since) continue
      if (session) {
        if (message.messageId === session.rootMessageId ||
            (message.threadId && session.threadId && message.threadId !== session.threadId)) continue
        message.rootId = session.rootMessageId
        message.threadId ||= session.threadId
      }
      const bot = botOpenId()
      const mention = bot && message.mentions?.find(m => m.openId === bot)
      if (mention) mention.isBot = true
      message.mentionedBot = !!mention
      const decision = await accept(message)
      if (decision.allowed) active = true
      else if (decision.reason === 'pending') pending = true
    }
    return { active, pending }
  }
}
