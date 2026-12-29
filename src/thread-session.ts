import { STORAGE_KEYS, type PersonalChatRule } from './config'
import { validRouteId } from './incoming'
import type { JsonStorage } from './mapping'

export class RouteConflictError extends Error {}
export class OwnerConflictError extends Error {}

export interface ThreadSession {
  appId: string
  chatId: string
  rootMessageId: string
  threadId?: string
  botName: string
  orcaChatId: string | null
  replyAs: PersonalChatRule['replyAs']
  ownerId: string
  personal: boolean
  createdAt: number
  lastActiveAt: number
  status: 'active' | 'paused'
}

export function threadKey(s: Pick<ThreadSession, 'appId' | 'chatId' | 'rootMessageId'>): string {
  return JSON.stringify([s.appId, s.chatId, s.rootMessageId])
}

function threadIdKey(appId: string, chatId: string, threadId: string) {
  return JSON.stringify([appId, chatId, threadId])
}

export class ThreadSessions {
  private readonly roots = new Map<string, ThreadSession>()
  private readonly threads = new Map<string, ThreadSession>()
  private tail = Promise.resolve()
  private loaded = false
  private dirty = false
  private timer?: ReturnType<typeof setTimeout>

  constructor(private readonly storage: JsonStorage) {}

  private enqueue<T>(work: () => Promise<T>) {
    const run = this.tail.then(work)
    this.tail = run.then(() => {}, () => {})
    return run
  }

  private index(s: ThreadSession) {
    const key = threadKey(s)
    this.roots.delete(key)
    this.roots.set(key, s)
    if (s.threadId) this.threads.set(threadIdKey(s.appId, s.chatId, s.threadId), s)
  }

  private async load() {
    if (this.loaded) return
    const rows = await this.storage.get(STORAGE_KEYS.threadSessions)
    const valid: ThreadSession[] = !Array.isArray(rows) ? [] : rows.filter(s =>
      typeof s?.appId === 'string' && typeof s.botName === 'string' &&
      validRouteId(s.rootMessageId) && typeof s.chatId === 'string' && s.chatId &&
      typeof s.ownerId === 'string' && s.ownerId && typeof s.personal === 'boolean' &&
      (s.threadId === undefined || validRouteId(s.threadId)) &&
      (s.orcaChatId === null || typeof s.orcaChatId === 'string') &&
      Number.isFinite(s.createdAt) && Number.isFinite(s.lastActiveAt) &&
      ['user', 'bot', 'owner-dm'].includes(s.replyAs) && ['active', 'paused'].includes(s.status))
    // 旧快照按最近活跃时间倒序，重复键仍优先取第一条。
    for (const s of valid.reverse()) this.index({ ...s })
    this.loaded = true
  }

  private snapshot() {
    // 同一毫秒内有多个首绑时优先保留最后写入的会话。
    return [...this.roots.values()].reverse().sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  }

  warm() {
    return this.enqueue(() => this.load())
  }

  all() {
    return this.enqueue(async () => {
      await this.load()
      return this.snapshot().map(s => ({ ...s }))
    })
  }

  find(appId: string, chatId: string, root?: string, threadId?: string) {
    return this.enqueue(async () => {
      await this.load()
      const byThread = threadId && this.threads.get(threadIdKey(appId, chatId, threadId))
      const byRoot = root ? this.roots.get(threadKey({ appId, chatId, rootMessageId: root })) : undefined
      if ((byThread && root && byThread.rootMessageId !== root) ||
          (byRoot?.threadId && threadId && byRoot.threadId !== threadId)) {
        throw new RouteConflictError('查询时话题与根消息绑定冲突，已拒绝处理')
      }
      const row = byThread || byRoot
      return row && { ...row }
    })
  }

  private invalidate() {
    this.roots.clear()
    this.threads.clear()
    this.loaded = false
    this.dirty = false
  }

  private async persist(binding = false) {
    clearTimeout(this.timer)
    this.timer = undefined
    if (!this.dirty) return
    const rows = this.snapshot()
    try {
      await this.storage.set(STORAGE_KEYS.threadSessions, rows.slice(0, 500))
    } catch (error) {
      // 绑定落盘结果不确定时先失效；纯活跃度刷新失败留到下次 flush。
      if (binding) this.invalidate()
      throw error
    }
    for (const s of rows.slice(500)) {
      this.roots.delete(threadKey(s))
      if (s.threadId) this.threads.delete(threadIdKey(s.appId, s.chatId, s.threadId))
    }
    this.dirty = false
  }

  flush() {
    return this.enqueue(() => this.persist())
  }

  reset() {
    return this.enqueue(async () => {
      try {
        await this.persist()
      } finally {
        this.invalidate()
      }
    })
  }

  // 仅允许修改回执、活跃度和状态，绑定的根、发送者与回复身份不可通过 patch 改写。
  save(session: ThreadSession, patch: Partial<Pick<ThreadSession,
    'threadId' | 'orcaChatId' | 'lastActiveAt' | 'status'>> = {}): Promise<ThreadSession> {
    return this.enqueue(async () => {
      await this.load()
      const key = threadKey(session)
      const current = this.roots.get(key)
      if (current && current.ownerId !== session.ownerId) {
        throw new OwnerConflictError('话题已由其他发送者绑定')
      }
      const updated = { ...(current ?? session), ...patch }
      if (current?.threadId && updated.threadId !== current.threadId) {
        throw new RouteConflictError('保存时话题与根消息绑定冲突，已拒绝处理')
      }
      if (updated.threadId) {
        const bound = this.threads.get(threadIdKey(updated.appId, updated.chatId, updated.threadId))
        if (bound && threadKey(bound) !== key) throw new RouteConflictError('保存时话题已有其他绑定')
      }
      const touch = current && current.threadId === updated.threadId &&
        current.orcaChatId === updated.orcaChatId && current.status === updated.status
      if (touch && current.lastActiveAt === updated.lastActiveAt) return { ...current }
      this.index(updated)
      this.dirty = true
      if (touch) {
        // 首次变脏后一秒内合并，持续活跃也不会无限推迟刷盘。
        this.timer ??= setTimeout(() => void this.flush().catch(() => {}), 1000).unref()
      } else {
        await this.persist(true)
      }
      return { ...updated }
    })
  }
}
