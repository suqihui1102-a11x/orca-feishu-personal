import type { JsonStorage } from './mapping'

interface History {
  inbox: string[]
  outbox: string[]
  pending: { uuid: string; key: string; at: number }[]
}

export class MessageState {
  private tail = Promise.resolve()
  private readonly bursts = new Map<string, number[]>()

  constructor(private readonly storage: JsonStorage) {}

  // 每次读取最近一次成功写入的快照。写入失败不能放行本次发送。
  private change<T>(mutate: (state: History) => T): Promise<T> {
    const run = this.tail.then(async () => {
      const raw = await this.storage.get('messageState') as History | null
      const state: History = {
        inbox: raw?.inbox ?? [], outbox: raw?.outbox ?? [], pending: raw?.pending ?? []
      }
      const result = mutate(state)
      if (result === 'duplicate' || result === 'pending') return result
      state.inbox = state.inbox.slice(-3000)
      state.outbox = state.outbox.slice(-3000)
      state.pending = state.pending.slice(-500)
      await this.storage.set('messageState', state)
      return result
    })
    this.tail = run.then(() => {}, () => {})
    return run
  }

  admit(id: string, key: string, now: number, automatic: boolean) {
    return this.change(state => {
      if (state.inbox.includes(id) || state.outbox.includes(id)) return 'duplicate'
      if (state.pending.some(p => p.key === key && now - p.at < 60_000)) return 'pending'
      state.inbox = [...state.inbox, id]
      if (automatic) {
        const times = (this.bursts.get(key) ?? []).filter(t => now - t < 60_000)
        if (times.length >= 6) return 'paused'
        if (this.bursts.size >= 500) this.bursts.delete(this.bursts.keys().next().value!)
        this.bursts.set(key, [...times, now])
      }
      return 'accepted'
    })
  }

  begin(key: string, uuid: string, now: number) {
    return this.change(state => {
      state.pending = [...state.pending.filter(p => now - p.at < 60_000), { key, uuid, at: now }]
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

  finish(uuid: string, id?: string, chunks: string[] = []) {
    return this.change(state => {
      state.pending = state.pending.filter(p => p.uuid !== uuid)
      if (id) state.outbox = [...state.outbox, ...new Set([id, ...chunks])]
    })
  }
}
