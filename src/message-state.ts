import { STORAGE_KEYS } from './config'
import type { JsonStorage } from './mapping'

interface Pending { uuid: string; key: string; at: number }

const PENDING_TTL = 60_000

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function history(ids: unknown) {
  return new Set<string>(Array.isArray(ids) ? ids.filter(validId).slice(-3000) : [])
}

export class MessageState {
  private tail = Promise.resolve()
  private state?: {
    inbox: Set<string>
    outbox: Set<string>
    pending: Map<string, Pending>
    byKey: Map<string, Pending>
  }
  private readonly bursts = new Map<string, { id: string; at: number }[]>()
  private readonly retries = new Map<string, {
    items: Map<string, () => Promise<void>>
    timer: ReturnType<typeof setTimeout>
  }>()

  constructor(private readonly storage: JsonStorage) {}

  private async load() {
    if (!this.state) {
      const raw = await this.storage.get(STORAGE_KEYS.messageState) as {
        inbox?: unknown; outbox?: unknown; pending?: Pending[]
      } | null
      const rows = Array.isArray(raw?.pending) ? raw.pending.filter(p =>
        validId(p?.uuid) && validId(p.key) && Number.isFinite(p.at)).slice(-500) : []
      this.state = {
        inbox: history(raw?.inbox), outbox: history(raw?.outbox),
        pending: new Map(rows.map(p => [p.uuid, p])),
        byKey: new Map(rows.map(p => [p.key, p]))
      }
    }
    return this.state
  }

  private enqueue<T>(work: () => Promise<T>) {
    const run = this.tail.then(work)
    this.tail = run.then(() => {}, () => {})
    return run
  }

  // 串行区内才可读写索引。写失败时结果可能未知，下次操作先回读持久化快照。
  private async persist() {
    const { inbox, outbox, pending } = this.state!
    while (inbox.size > 3000) inbox.delete(inbox.values().next().value!)
    while (outbox.size > 3000) outbox.delete(outbox.values().next().value!)
    try {
      await this.storage.set(STORAGE_KEYS.messageState, {
        inbox: [...inbox], outbox: [...outbox], pending: [...pending.values()]
      })
    } catch (error) {
      this.state = undefined
      throw error
    }
  }

  warm() {
    return this.enqueue(async () => { await this.load() })
  }

  reset() {
    return this.enqueue(async () => {
      this.state = undefined
      this.bursts.clear()
      this.clearRetries()
    })
  }

  admit(id: string, key: string, now: number, automatic: boolean, retry?: () => Promise<void>) {
    return this.enqueue(async () => {
      const state = await this.load()
      if (state.inbox.has(id) || state.outbox.has(id)) return 'duplicate'
      const pending = state.byKey.get(key)
      if (pending && now - pending.at < PENDING_TTL) {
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
      state.inbox.add(id)
      await this.persist()
      if (automatic) {
        const times = (this.bursts.get(key) ?? []).filter(t => now - t.at < 60_000)
        if (times.length >= 6) return 'paused'
        if (this.bursts.size >= 500) this.bursts.delete(this.bursts.keys().next().value!)
        this.bursts.set(key, [...times, { id, at: now }])
      }
      return 'accepted'
    })
  }

  rollback(items: { id: string; key: string }[]) {
    if (!items.length) return Promise.resolve()
    return this.enqueue(async () => {
      const state = await this.load()
      for (const { id } of items) state.inbox.delete(id)
      await this.persist()
      for (const { id, key } of items) {
        const burst = this.bursts.get(key)
        if (burst) this.bursts.set(key, burst.filter(entry => entry.id !== id))
      }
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
    return this.enqueue(async () => {
      const state = await this.load()
      for (const [id, row] of state.pending) {
        if (now - row.at >= PENDING_TTL) state.pending.delete(id)
      }
      // 不驱逐有效投递锁，容量耗尽时拒绝本次外发。
      if (state.pending.size >= 500 || state.pending.has(uuid)) throw new Error('投递仍在进行或已达上限')
      state.pending.set(uuid, { key, uuid, at: now })
      state.byKey = new Map([...state.pending.values()].map(p => [p.key, p]))
      await this.persist()
    })
  }

  resume(key: string) {
    this.bursts.delete(key)
  }

  seed(ids: string[]) {
    if (!ids.length) return Promise.resolve()
    return this.enqueue(async () => {
      const state = await this.load()
      const size = state.inbox.size
      for (const id of ids) if (id) state.inbox.add(id)
      if (size !== state.inbox.size) await this.persist()
    })
  }

  async finish(uuid: string, id?: string, chunks: string[] = []) {
    const finished = await this.enqueue(async () => {
      const state = await this.load()
      const pending = state.pending.get(uuid)
      state.pending.delete(uuid)
      state.byKey = new Map([...state.pending.values()].map(p => [p.key, p]))
      if (id) {
        for (const value of [id, ...chunks]) {
          state.outbox.delete(value)
          state.outbox.add(value)
        }
      }
      await this.persist()
      return pending && !state.byKey.has(pending.key) ? pending : undefined
    })
    // 必须在最后一份回执落盘后、串行存储操作之外重试，否则会等待自身。
    if (finished) await this.replay(finished.key)
  }
}
