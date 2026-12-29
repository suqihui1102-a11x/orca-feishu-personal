// The Feishu chat -> Orca Bot chat mapping survives worker restarts in storage.
import { MessageState } from './message-state'
import { ThreadSessions } from './thread-session'
import { STORAGE_KEYS } from './config'

export interface ChatMapping {
  orcaChatId: string
  updatedAt: number
  /** 会话真实业务活跃时间，与映射保留时间 updatedAt 分离，防止切回旧会话被 prune 淘汰。 */
  lastActivityAt?: number
  createdAt?: number
  turns?: number
  label?: string
  /** 记录该映射槽位归属的 Bot 名称，防止主 Bot 切换后旧会话被错记或误复用给新主 Bot。 */
  botName?: string
  /** 通过 Owner 私有命令（/use）导入的会话记录授权 Owner open_id，撤权后禁止普通消息继续复用。 */
  ownerBound?: string
}

export interface RecentSession {
  feishuChatId: string
  botName: string
  orcaChatId: string
  label: string
  turns: number
  updatedAt: number
  kind: 'dm' | 'meeting'
  meetingId?: string
  meetingTopic?: string
}

export interface MeetingSession {
  feishuChatId: string
  botName: string
  meetingId: string
  meetingNo?: string
  topic?: string
  orcaChatId: string
  pageToken?: string
  lastSyncAt: number
  updatedAt: number
  turns: number
}

export interface JsonStorage {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
}

export const MAX_MAPPINGS = 200
export const MAX_RECENT_SESSIONS = 60
export const MAX_MEETING_SESSIONS = 50

function finiteNum(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function cleanStr(value: unknown, maxLen = 120): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : ''
}

function normalizeMappings(raw: unknown): Record<string, ChatMapping> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, ChatMapping> = {}
  for (const [feishuChatId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!feishuChatId || !value || typeof value !== 'object' || Array.isArray(value)) continue
    const entry = value as Record<string, unknown>
    if (typeof entry.orcaChatId !== 'string' || !entry.orcaChatId) continue
    const updatedAt = finiteNum(entry.updatedAt, 0)
    const item: ChatMapping = { orcaChatId: entry.orcaChatId, updatedAt }
    if (typeof entry.lastActivityAt === 'number' && Number.isFinite(entry.lastActivityAt)) {
      item.lastActivityAt = entry.lastActivityAt
    }
    if (typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt)) {
      item.createdAt = entry.createdAt
    }
    if (typeof entry.turns === 'number' && Number.isFinite(entry.turns) && entry.turns >= 0) {
      item.turns = Math.trunc(entry.turns)
    }
    const label = cleanStr(entry.label, 80)
    if (label) item.label = label
    const botName = cleanStr(entry.botName, 80)
    if (botName) item.botName = botName
    const ownerBound = cleanStr(entry.ownerBound, 80)
    if (ownerBound) item.ownerBound = ownerBound
    out[feishuChatId] = item
  }
  return out
}

function normalizeRecent(raw: unknown): RecentSession[] {
  if (!Array.isArray(raw)) return []
  const out: RecentSession[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const row = item as Record<string, unknown>
    const feishuChatId = cleanStr(row.feishuChatId, 120)
    const botName = cleanStr(row.botName, 80)
    const orcaChatId = cleanStr(row.orcaChatId, 120)
    if (!feishuChatId || !botName || !orcaChatId) continue
    const entry: RecentSession = {
      feishuChatId,
      botName,
      orcaChatId,
      label: cleanStr(row.label, 80) || orcaChatId.slice(0, 12),
      turns: Math.max(0, Math.trunc(finiteNum(row.turns, 0))),
      updatedAt: finiteNum(row.updatedAt, 0),
      kind: row.kind === 'meeting' ? 'meeting' : 'dm'
    }
    const meetingId = cleanStr(row.meetingId, 80)
    const meetingTopic = cleanStr(row.meetingTopic, 80)
    if (meetingId) entry.meetingId = meetingId
    if (meetingTopic) entry.meetingTopic = meetingTopic
    out.push(entry)
  }
  return out
}

function normalizeMeetings(raw: unknown): MeetingSession[] {
  if (!Array.isArray(raw)) return []
  const out: MeetingSession[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const row = item as Record<string, unknown>
    const feishuChatId = cleanStr(row.feishuChatId, 120)
    const botName = cleanStr(row.botName, 80)
    const meetingId = cleanStr(row.meetingId, 80)
    const orcaChatId = cleanStr(row.orcaChatId, 120)
    if (!feishuChatId || !botName || !meetingId || !orcaChatId) continue
    const entry: MeetingSession = {
      feishuChatId,
      botName,
      meetingId,
      orcaChatId,
      lastSyncAt: finiteNum(row.lastSyncAt, 0),
      updatedAt: finiteNum(row.updatedAt, 0),
      turns: Math.max(1, Math.trunc(finiteNum(row.turns, 1)))
    }
    const meetingNo = cleanStr(row.meetingNo, 32)
    const topic = cleanStr(row.topic, 80)
    const pageToken = cleanStr(row.pageToken, 512)
    if (meetingNo) entry.meetingNo = meetingNo
    if (topic) entry.topic = topic
    if (pageToken) entry.pageToken = pageToken
    out.push(entry)
  }
  return out
}

export class MappingStore {
  readonly threads: ThreadSessions
  readonly messages: MessageState
  private tail = Promise.resolve()
  private mappings?: Map<string, ChatMapping>
  private recent?: RecentSession[]

  constructor(
    private readonly storage: JsonStorage,
    private readonly key = STORAGE_KEYS.mappings
  ) {
    this.threads = new ThreadSessions(storage)
    this.messages = new MessageState(storage)
  }

  private async index() {
    return this.mappings ??= new Map(Object.entries(normalizeMappings(await this.storage.get(this.key))))
  }

  // 同一持久化键只有一个写队列。切换身份时在队列内清空缓存，避免旧写操作覆盖新快照。
  async reset() {
    await Promise.all([
      this.messages.reset(), this.threads.reset(),
      this.enqueue(async () => {
        this.mappings = undefined
        this.recent = undefined
      })
    ])
  }

  async warm() {
    await Promise.all([this.messages.warm(), this.threads.warm(), this.enqueue(() => this.index())])
  }

  load(): Promise<Record<string, ChatMapping>> {
    return this.enqueue(async () => Object.fromEntries(
      [...await this.index()].map(([key, value]) => [key, { ...value }])
    ))
  }

  get(feishuChatId: string): Promise<ChatMapping | null> {
    return this.enqueue(async () => {
      const row = (await this.index()).get(feishuChatId)
      return row ? { ...row } : null
    })
  }

  set(
    feishuChatId: string,
    orcaChatId: string,
    now = Date.now(),
    meta?: {
      lastActivityAt?: number
      createdAt?: number
      turns?: number
      label?: string
      botName?: string
      ownerBound?: string
    },
    guard?: () => boolean
  ): Promise<boolean> {
    const entry: ChatMapping = {
      orcaChatId,
      updatedAt: now,
      ...(meta?.lastActivityAt !== undefined ? { lastActivityAt: meta.lastActivityAt } : {}),
      ...(meta?.createdAt !== undefined ? { createdAt: meta.createdAt } : {}),
      ...(meta?.turns !== undefined ? { turns: Math.max(0, Math.trunc(meta.turns)) } : {}),
      ...(meta?.label ? { label: cleanStr(meta.label, 80) } : {}),
      ...(meta?.botName ? { botName: cleanStr(meta.botName, 80) } : {}),
      ...(meta?.ownerBound ? { ownerBound: cleanStr(meta.ownerBound, 80) } : {})
    }
    return this.write(feishuChatId, entry, guard)
  }

  remove(feishuChatId: string): Promise<void> {
    return this.write(feishuChatId, null).then(() => undefined)
  }

  private async recentRows() {
    return this.recent ??= normalizeRecent(await this.storage.get(STORAGE_KEYS.recentSessions))
  }

  async listRecent(feishuChatId: string, botName?: string): Promise<RecentSession[]> {
    const all = await this.enqueue(() => this.recentRows())
    const targetBot = botName?.trim().toLowerCase()
    return all
      .filter(
        (row) =>
          row.feishuChatId === feishuChatId &&
          (!targetBot || row.botName.toLowerCase() === targetBot)
      )
      .map(row => ({ ...row }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  recordRecent(entry: RecentSession): Promise<boolean> {
    let retained = false
    return this.enqueue(async () => {
      const all = await this.recentRows()
      const rest = all.filter(
        (row) =>
          !(
            row.feishuChatId === entry.feishuChatId &&
            row.botName.toLowerCase() === entry.botName.toLowerCase() &&
            row.orcaChatId === entry.orcaChatId
          )
      )
      rest.push({
        ...entry,
        label: cleanStr(entry.label, 80) || entry.orcaChatId.slice(0, 12),
        turns: Math.max(0, Math.trunc(entry.turns))
      })
      rest.sort((a, b) => b.updatedAt - a.updatedAt)
      const kept = rest.slice(0, MAX_RECENT_SESSIONS)
      retained = kept.some(
        (row) =>
          row.feishuChatId === entry.feishuChatId &&
          row.botName.toLowerCase() === entry.botName.toLowerCase() &&
          row.orcaChatId === entry.orcaChatId
      )
      this.recent = undefined
      await this.storage.set(STORAGE_KEYS.recentSessions, kept)
      this.recent = kept
    }).then(() => retained)
  }

  async listMeetings(feishuChatId: string, botName?: string): Promise<MeetingSession[]> {
    const all = normalizeMeetings(await this.storage.get(STORAGE_KEYS.meetingSessions))
    const targetBot = botName?.trim().toLowerCase()
    return all
      .filter(
        (row) =>
          row.feishuChatId === feishuChatId &&
          (!targetBot || row.botName.toLowerCase() === targetBot)
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async getMeeting(
    feishuChatId: string,
    botName: string,
    meetingId: string
  ): Promise<MeetingSession | null> {
    const all = normalizeMeetings(await this.storage.get(STORAGE_KEYS.meetingSessions))
    return (
      all.find(
        (row) =>
          row.feishuChatId === feishuChatId &&
          row.botName.toLowerCase() === botName.toLowerCase() &&
          row.meetingId === meetingId
      ) ?? null
    )
  }

  saveMeeting(session: MeetingSession): Promise<void> {
    return this.enqueue(async () => {
      const all = normalizeMeetings(await this.storage.get(STORAGE_KEYS.meetingSessions))
      const rest = all.filter(
        (row) =>
          !(
            row.feishuChatId === session.feishuChatId &&
            row.botName.toLowerCase() === session.botName.toLowerCase() &&
            row.meetingId === session.meetingId
          )
      )
      rest.push(session)
      rest.sort((a, b) => b.updatedAt - a.updatedAt)
      await this.storage.set(STORAGE_KEYS.meetingSessions, rest.slice(0, MAX_MEETING_SESSIONS))
    })
  }

  removeMeeting(
    feishuChatId: string,
    botName: string,
    meetingId: string,
    guard?: () => boolean
  ): Promise<boolean> {
    let removed = false
    return this.enqueue(async () => {
      if (guard && !guard()) return
      const all = normalizeMeetings(await this.storage.get(STORAGE_KEYS.meetingSessions))
      if (guard && !guard()) return
      const next = all.filter((row) => {
        const match =
          row.feishuChatId === feishuChatId &&
          row.botName.toLowerCase() === botName.toLowerCase() &&
          row.meetingId === meetingId
        if (match) removed = true
        return !match
      })
      if (removed) await this.storage.set(STORAGE_KEYS.meetingSessions, next)
    }).then(() => removed)
  }

  /** 按已确认结束的 meetingId 清理该作用域下所有 Bot 的陈旧会议问答绑定。 */
  removeMeetingById(feishuChatId: string, meetingId: string): Promise<boolean> {
    let removed = false
    return this.enqueue(async () => {
      const all = normalizeMeetings(await this.storage.get(STORAGE_KEYS.meetingSessions))
      const next = all.filter((row) => {
        const match = row.feishuChatId === feishuChatId && row.meetingId === meetingId
        if (match) removed = true
        return !match
      })
      if (removed) await this.storage.set(STORAGE_KEYS.meetingSessions, next)
    }).then(() => removed)
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(fn)
    this.tail = run.then(() => {}, () => {})
    return run
  }

  private write(key: string, value: ChatMapping | null, guard?: () => boolean): Promise<boolean> {
    let written = false
    return this.enqueue(async () => {
      if (guard && !guard()) return
      const all = Object.fromEntries(await this.index())
      if (guard && !guard()) return
      if (value) all[key] = value
      else delete all[key]
      const kept = prune(all)
      this.mappings = undefined
      await this.storage.set(this.key, kept)
      this.mappings = new Map(Object.entries(kept))
      written = true
    }).then(() => written)
  }
}

/** Keeps the store bounded; the least recently updated mappings go first. */
function prune(all: Record<string, ChatMapping>): Record<string, ChatMapping> {
  const entries = Object.entries(all)
  if (entries.length <= MAX_MAPPINGS) return all
  entries.sort((a, b) => b[1].updatedAt - a[1].updatedAt)
  return Object.fromEntries(entries.slice(0, MAX_MAPPINGS))
}
