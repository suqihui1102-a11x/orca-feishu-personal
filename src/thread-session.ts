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

export class ThreadSessions {
  constructor(private readonly storage: JsonStorage) {}

  async all(): Promise<ThreadSession[]> {
    const rows = await this.storage.get(STORAGE_KEYS.threadSessions)
    if (!Array.isArray(rows)) return []
    return rows.filter(s => typeof s?.appId === 'string' && typeof s.botName === 'string' &&
      validRouteId(s.rootMessageId) && typeof s.chatId === 'string' && s.chatId &&
      typeof s.ownerId === 'string' && s.ownerId && typeof s.personal === 'boolean' &&
      (s.threadId === undefined || validRouteId(s.threadId)) &&
      (s.orcaChatId === null || typeof s.orcaChatId === 'string') &&
      Number.isFinite(s.createdAt) && Number.isFinite(s.lastActiveAt) &&
      ['user', 'bot', 'owner-dm'].includes(s.replyAs) && ['active', 'paused'].includes(s.status))
  }

  async find(appId: string, chatId: string, root?: string, threadId?: string) {
    const rows = (await this.all()).filter(s => s.appId === appId && s.chatId === chatId)
    const byThread = threadId && rows.find(s => s.threadId === threadId)
    const byRoot = rows.find(s => s.rootMessageId === root)
    if ((byThread && root && byThread.rootMessageId !== root) ||
        (byRoot?.threadId && threadId && byRoot.threadId !== threadId)) {
      throw new RouteConflictError('查询时话题与根消息绑定冲突，已拒绝处理')
    }
    return byThread || byRoot
  }

  private tail = Promise.resolve()
  // 仅合并本次变动的字段，避免并行回执覆盖 /new 或熔断状态。
  save(session: ThreadSession, patch: Partial<ThreadSession> = {}): Promise<ThreadSession> {
    const run = this.tail.then(async () => {
      const rows = await this.all()
      const key = threadKey(session)
      const current = rows.find(row => threadKey(row) === key)
      // 并发入站可能在首次绑定落盘前都完成了查询。
      if (current && current.ownerId !== session.ownerId) {
        throw new OwnerConflictError('话题已由其他发送者绑定')
      }
      if (current?.threadId && patch.threadId && current.threadId !== patch.threadId) {
        throw new RouteConflictError('保存时话题与根消息绑定冲突，已拒绝处理')
      }
      const updated = { ...(current ?? session), ...patch }
      const rest = rows.filter(row => threadKey(row) !== key)
      if (updated.threadId && rest.some(row => row.appId === updated.appId &&
          row.chatId === updated.chatId && row.threadId === updated.threadId)) {
        throw new RouteConflictError('保存时话题已有其他绑定')
      }
      await this.storage.set(STORAGE_KEYS.threadSessions, [updated, ...rest]
        .sort((a, b) => b.lastActiveAt - a.lastActiveAt).slice(0, 500))
      return updated
    })
    this.tail = run.then(() => {}, () => {})
    return run
  }
}
