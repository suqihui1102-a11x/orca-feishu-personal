import { STORAGE_KEYS } from './config'
import type { JsonStorage } from './mapping'

interface History {
  inbox: string[]
  outbox: string[]
  pending: { uuid: string; key: string; at: number }[]
}

const PENDING_TTL = 60_000

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

export class MessageState {
  private tail = Promise.resolve()
  private readonly bursts = new Map<string, { id: string; at: number }[]>()
  private readonly retries = new Map<string, {
    items: Map<string, () => Promise<void>>
    timer: ReturnType<typeof setTimeout>
  }>()

  constructor(private readonly storage: JsonStorage) {}

  // 每次读取最近一次成功写入的快照。写入失败不能放行本次发送。
  private change<T>(mutate: (state: History) => T): Promise<T> {
    const run = this.tail.then(async () => {
      const raw = await this.storage.get(STORAGE_KEYS.messageState) as History | null
      const state: History = {
        inbox: Array.isArray(raw?.inbox) ? raw.inbox.filter(validId) : [],
        outbox: Array.isArray(raw?.outbox) ? raw.outbox.filter(validId) : [],
        pending: Array.isArray(raw?.pending) ? raw.pending.filter(p =>
          validId(p?.uuid) && validId(p.key) && Number.isFinite(p.at)) : []
      }
      const result = mutate(state)
      if (result === 'duplicate' || result === 'pending' || result === 'queue_full') return result
      state.inbox = state.inbox.slice(-3000)
      state.outbox = state.outbox.slice(-3000)
      state.pending = state.pending.slice(-500)
      await this.storage.set(STORAGE_KEYS.messageState, state)
      return result
    })
    this.tail = run.then(() => {}, () => {})
    return run
  }

  admit(id: string, key: string, now: number, automatic: boolean, retry?: () => Promise<void>) {
    return this.change(state => {
      if (state.inbox.includes(id) || state.outbox.includes(id)) return 'duplicate'
      const pending = state.pending.find(p => p.key === key && now - p.at < PENDING_TTL)
      if (pending) {
        // 与 pending 检查串行注册，避免回执先于重试入队。重启遗留的记录按原期限唤醒。
        if (retry) {
          let queue = this.retries.get(key)
          if (!queue) {
            if (this.retries.size >= 500) return 'queue_full'
            const timer = setTimeout(() => void this.replay(key), pending.at + PENDING_TTL - now)
            timer.unref()
            queue = { items: new Map(), timer }
            this.retries.set(key, queue)
          }
          if (queue.items.has(id)) return 'duplicate'
          if (queue.items.size >= 20) return 'queue_full'
          queue.items.set(id, retry)
        }
        return 'pending'
      }
      state.inbox.push(id)
      if (automatic) {
        const times = (this.bursts.get(key) ?? []).filter(t => now - t.at < 60_000)
        if (times.length >= 6) return 'paused'
        if (this.bursts.size >= 500) this.bursts.delete(this.bursts.keys().next().value!)
        this.bursts.set(key, [...times, { id, at: now }])
      }
      return 'accepted'
    })
  }

  rollback(id: string, key: string) {
    return this.change(state => {
      state.inbox = state.inbox.filter(value => value !== id)
      const burst = this.bursts.get(key)
      if (burst) this.bursts.set(key, burst.filter(entry => entry.id !== id))
    })
  }

  private async replay(key: string) {
    const queue = this.retries.get(key)
    if (!queue) return
    clearTimeout(queue.timer)
    this.retries.delete(key)
    for (const retry of queue.items.values()) await retry()
  }

  clearRetries() {
    for (const queue of this.retries.values()) clearTimeout(queue.timer)
    this.retries.clear()
  }

  begin(key: string, uuid: string, now: number) {
    return this.change(state => {
      state.pending = [...state.pending.filter(p => now - p.at < PENDING_TTL), { key, uuid, at: now }]
    })
  }

  resume(key: string) {
    this.bursts.delete(key)
  }

  seed(ids: string[]) {
    if (!ids.length) return Promise.resolve()
    return this.change(state => {
      const seen = new Set(state.inbox)
      const fresh = ids.filter(id => id && !seen.has(id))
      if (fresh.length) state.inbox = [...state.inbox, ...fresh]
    })
  }

  async finish(uuid: string, id?: string, chunks: string[] = []) {
    const finished = await this.change(state => {
      const pending = state.pending.find(p => p.uuid === uuid)
      state.pending = state.pending.filter(p => p.uuid !== uuid)
      if (id) state.outbox = [...state.outbox, ...new Set([id, ...chunks])]
      return pending
    })
    // 必须在写入 outbox 后、串行存储操作之外重试，否则会等待自身。
    if (finished) await this.replay(finished.key)
  }
}
