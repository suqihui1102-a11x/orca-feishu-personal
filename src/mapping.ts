// The Feishu chat -> Orca Bot chat mapping survives worker restarts in storage.
import { MessageState } from './message-state'
import { ThreadSessions } from './thread-session'
import { STORAGE_KEYS } from './config'

export interface ChatMapping {
  orcaChatId: string
  updatedAt: number
}

export interface JsonStorage {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
}

export const MAX_MAPPINGS = 200

function normalizeMappings(raw: unknown): Record<string, ChatMapping> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, ChatMapping> = {}
  for (const [feishuChatId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!feishuChatId || !value || typeof value !== 'object' || Array.isArray(value)) continue
    const entry = value as Record<string, unknown>
    if (typeof entry.orcaChatId !== 'string' || !entry.orcaChatId) continue
    const updatedAt =
      typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0
    out[feishuChatId] = { orcaChatId: entry.orcaChatId, updatedAt }
  }
  return out
}

export class MappingStore {
  readonly threads: ThreadSessions
  readonly messages: MessageState
  private tail = Promise.resolve()

  constructor(
    private readonly storage: JsonStorage,
    private readonly key = STORAGE_KEYS.mappings
  ) {
    this.threads = new ThreadSessions(storage)
    this.messages = new MessageState(storage)
  }

  async load(): Promise<Record<string, ChatMapping>> {
    return normalizeMappings(await this.storage.get(this.key))
  }

  async get(feishuChatId: string): Promise<ChatMapping | null> {
    const all = await this.load()
    return all[feishuChatId] ?? null
  }

  set(feishuChatId: string, orcaChatId: string, now = Date.now()): Promise<void> {
    return this.write(feishuChatId, { orcaChatId, updatedAt: now })
  }

  remove(feishuChatId: string): Promise<void> {
    return this.write(feishuChatId, null)
  }

  private write(key: string, value: ChatMapping | null) {
    const run = this.tail.then(async () => {
      const all = await this.load()
      if (value) all[key] = value
      else delete all[key]
      await this.storage.set(this.key, prune(all))
    })
    this.tail = run.catch(() => {})
    return run
  }
}

/** Keeps the store bounded; the least recently updated mappings go first. */
function prune(all: Record<string, ChatMapping>): Record<string, ChatMapping> {
  const entries = Object.entries(all)
  if (entries.length <= MAX_MAPPINGS) return all
  entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt)
  return Object.fromEntries(entries.slice(0, MAX_MAPPINGS))
}
