import { execFile } from 'node:child_process'
import { accessSync, constants, realpathSync, statSync } from 'node:fs'
import { delimiter, dirname, join, sep } from 'node:path'
import type { PersonalChatRule } from './config'
import { validRoute, type IncomingMessage } from './incoming'
import type { ActiveMeeting, MeetingEvent, MeetingEventsResult, MeetingPort } from './meeting'
import type { RawReferenceItem } from './reference'

interface CliMessage {
  message_id: string
  upper_message_id?: string
  chat_id?: string
  msg_type: string
  sender?: { id?: string; sender_type?: string; type?: string; name?: string }
  create_time: string | number
  deleted?: boolean
  content?: string
  root_id?: string
  parent_id?: string
  reply_to?: string
  thread_id?: string
  mentions?: { key: string; id: string | { open_id?: string }; name?: string }[]
}

interface Data {
  messages?: CliMessage[]
  meetings?: Record<string, unknown>[]
  meeting?: Record<string, unknown>
  events?: Record<string, unknown>[]
  message_id?: string
  thread_id?: string
  has_more?: boolean
  page_token?: string
}

export type RunCli = (args: string[], stdin?: string) => Promise<Data>

export function decodeCli(output: string, failed: boolean): Data {
  let result
  try {
    result = JSON.parse(output)
  } catch {
    throw new Error('lark-cli 未返回有效 JSON，请检查安装与登录状态')
  }
  if (!failed && result?.ok === true && result.data && result.identity === 'user') return result.data
  // stderr 可能包含正文、凭据或授权链接，只暴露固定的分类和错误码。
  const e = result?.error
  if (e?.type === 'missing_scope' || e?.subtype === 'missing_scope' || e?.missing_scopes?.length || e?.code === 99991679) {
    const scopes = Array.isArray(e?.missing_scopes)
      ? e.missing_scopes.filter((s: unknown) => typeof s === 'string' && /^(?:im|vc):[a-z_.:]+$/.test(s)) : []
    throw new Error('missing_scope ' + scopes.join(', '))
  }
  if (e?.code === 20001 || /meeting_status_MEETING_END/i.test(String(e?.message ?? ''))) {
    throw new Error('meeting_ended')
  }
  if (e?.code === 20002 || /meeting not exist/i.test(String(e?.message ?? ''))) {
    throw new Error('meeting_not_found')
  }
  if (e?.type === 'rate_limit' || e?.subtype === 'rate_limit' || e?.code === 429 || e?.code === 99991400) throw new Error('rate_limit')
  if (e?.subtype === 'not_found') throw new Error('not_found')
  if (e?.subtype === 'invalid_markdown' || (e?.type === 'validation' &&
      /(?:invalid|unsupported|parse|invalid format).*markdown|markdown.*(?:invalid|unsupported|parse)/i.test(e.message))) {
    throw new Error('invalid_markdown')
  }
  throw new Error('lark-cli 调用失败' + (Number.isInteger(e?.code) ? ' (' + e.code + ')' : ''))
}

// 只识别 PATH 首个可执行文件指向的官方 npm 入口，不跳过自定义包装或 Windows 启动器。
export function resolveLarkCli(path: string): string {
  if (!path || process.platform === 'win32') return 'lark-cli'
  for (const dir of path.split(delimiter)) {
    const entry = join(dir, 'lark-cli')
    let shim: string
    try {
      accessSync(entry, constants.X_OK)
      if (!statSync(entry).isFile()) continue
      shim = realpathSync(entry)
    } catch {
      continue
    }
    if (!shim.endsWith(sep + join('@larksuite', 'cli', 'scripts', 'run.js'))) break
    const native = join(dirname(dirname(shim)), 'bin', 'lark-cli')
    try {
      accessSync(native, constants.X_OK)
      if (statSync(native).isFile()) return native
    } catch {
      // 未安装原生二进制时仍让官方入口处理。
    }
    break
  }
  return 'lark-cli'
}

let cached: { path: string; command: string } | undefined

const execute: RunCli = (args, stdin) => new Promise((resolve, reject) => {
  const path = process.env.PATH ?? ''
  if (cached?.path !== path) cached = { path, command: resolveLarkCli(path) }
  const command = cached.command
  const child = execFile(command, args, { timeout: 20_000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, LARKSUITE_CLI_NO_UPDATE_NOTIFIER: '1', LARKSUITE_CLI_NO_SKILLS_NOTIFIER: '1' },
    windowsHide: true }, (error, stdout, stderr) => {
    // 只有确定 spawn 未成功时才退回入口。进程已启动后的失败绝不能重放写请求。
    if (command !== 'lark-cli' && (error?.code === 'ENOENT' || error?.code === 'EACCES' ||
        error?.code === 'ENOEXEC')) {
      cached = { path, command: 'lark-cli' }
      resolve(execute(args, stdin))
      return
    }
    try {
      if (error?.code === 'ENOENT') throw new Error('未找到 lark-cli，请检查 PATH')
      resolve(decodeCli(error ? (stderr.trim() || stdout) : stdout, !!error))
    } catch (err) {
      reject(err)
    }
  })
  child.stdin?.on('error', () => {})
  child.stdin?.end(stdin)
})

function timestamp(value: number | string): { ms: number; minuteOnly: boolean } {
  const text = String(value).trim()
  if (!text) return { ms: NaN, minuteOnly: false }
  const n = Number(text)
  if (Number.isFinite(n)) return { ms: n < 1e12 ? n * 1000 : n, minuteOnly: false }
  const minuteOnly = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(text)
  return { ms: Date.parse(minuteOnly ? text.replace(' ', 'T') : text), minuteOnly }
}

export class LarkCli implements MeetingPort {
  constructor(private readonly run: RunCli = execute) {}

  async list(rule: PersonalChatRule, since: number, thread?: string,
    logDrop?: (reason: 'invalid_route') => void): Promise<IncomingMessage[]> {
    const args = thread
      ? ['+threads-messages-list', '--as', 'user', '--thread', thread, '--order', 'desc', '--page-size', '30']
      : ['+chat-messages-list', '--as', 'user', '--chat-id', rule.chatId, '--start',
          new Date(since).toISOString(), '--order', 'asc', '--page-size', '50']
    const messages: IncomingMessage[] = []
    let token: string | undefined
    const seen = new Set<string>()
    do {
      let data: Data
      try {
        data = await this.run(['im', ...args, '--no-reactions', '--format', 'json',
          ...(token ? ['--page-token', token] : [])])
      } catch (err) {
        if (thread && err instanceof Error && err.message === 'not_found') return []
        throw err
      }
      if (!Array.isArray(data.messages)) throw new Error('lark-cli 缺少 messages')
      let reachedStart = false
      const upperCap = Math.max(Date.now(), since)
      for (const row of data.messages) {
        if (!validRoute(row?.message_id, row?.root_id, row?.thread_id)) {
          logDrop?.('invalid_route')
          continue
        }
        const parsed = timestamp(row.create_time)
        if (!Number.isFinite(parsed.ms) || row.deleted ||
            (row.chat_id && row.chat_id !== rule.chatId)) continue
        const upper = parsed.minuteOnly ? parsed.ms + 59_999 : parsed.ms
        if (upper < since) {
          reachedStart = true
          continue
        }
        const createTime = parsed.minuteOnly ? Math.min(upperCap, upper) : parsed.ms
        messages.push({
          messageId: row.message_id, source: 'user', chatId: rule.chatId, chatType: rule.chatType,
          senderId: row.sender?.id ?? '', senderName: row.sender?.name,
          senderType: row.sender?.sender_type ?? row.sender?.type, mentionedBot: false,
          rootId: row.root_id, threadId: row.thread_id, parentId: row.parent_id || row.reply_to, createTime,
          ...(parsed.minuteOnly ? { minuteStart: parsed.ms } : {}),
          rawContentType: row.msg_type, content: typeof row.content === 'string' ? row.content : '',
          mentions: row.mentions?.map(m => ({
            key: m.key, name: m.name, openId: typeof m.id === 'string' ? m.id : m.id?.open_id
          }))
        })
      }
      if (!data.has_more || (thread && reachedStart)) break
      token = data.page_token
      if (!token || seen.has(token)) throw new Error('lark-cli 分页游标异常')
      seen.add(token)
    } while (token)
    return thread ? messages.reverse() : messages
  }

  async fetchRawMessage(id: string): Promise<RawReferenceItem[]> {
    const data = await this.run(['im', '+messages-mget', '--as', 'user', '--message-ids', id,
      '--no-reactions', '--format', 'json'])
    const rows = data.messages ?? []
    const parent = rows.find(m => m.message_id === id)
    const merged = parent ? parent.msg_type === 'merge_forward' : rows.some(m => m.upper_message_id === id)
    return rows.filter(m => merged || m.message_id === id).map(m => ({
      message_id: m.message_id, upper_message_id: m.upper_message_id, create_time: m.create_time,
      msg_type: m.msg_type, sender: m.sender, deleted: m.deleted,
      body: { content: JSON.stringify({ text: m.content }) }
    }))
  }

  async reply(root: string, uuid: string, text: string, plainOnly = false) {
    const send = (format: string) => this.run(['im', '+messages-reply', '--as', 'user',
      '--message-id', root, '--reply-in-thread', '--idempotency-key', uuid,
      format, '-', '--format', 'json'], text)
    let data: Data
    if (plainOnly) {
      data = await send('--text')
    } else {
      try {
        data = await send('--markdown')
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'invalid_markdown') throw error
        data = await send('--text')
      }
    }
    if (!data.message_id) throw new Error('lark-cli 缺少发送回执')
    return { messageId: data.message_id, threadId: data.thread_id }
  }

  async listActiveMeetings(): Promise<ActiveMeeting[]> {
    const data = await this.run(['vc', '+meeting-list-active', '--as', 'user', '--format', 'json'])
    const rows = Array.isArray(data.meetings) ? data.meetings : []
    const out: ActiveMeeting[] = []
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') continue
      const m = raw as Record<string, unknown>
      const meetingId = String(m.meeting_id ?? m.id ?? '').trim()
      if (!meetingId) continue
      out.push({
        meetingId,
        meetingNo: String(m.meeting_no ?? m.meeting_number ?? '').trim(),
        topic: String(m.topic ?? m.meeting_title ?? m.title ?? '').trim() || '进行中的会议',
        ...(m.start_time ? { startTime: String(m.start_time) } : {}),
        ...(m.status ? { status: String(m.status) } : {})
      })
    }
    return out
  }

  async fetchMeetingEvents(meetingId: string, pageToken?: string): Promise<MeetingEventsResult> {
    if (!/^\d{6,30}$/.test(meetingId)) throw new Error('无效的 meeting_id')
    const args = [
      'vc',
      '+meeting-events',
      '--as',
      'user',
      '--meeting-id',
      meetingId,
      '--page-all',
      '--format',
      'json',
      ...(pageToken ? ['--page-token', pageToken] : [])
    ]
    const data = await this.run(args)
    const rawEvents = Array.isArray(data.events) ? data.events : []
    const events: MeetingEvent[] = []
    for (const raw of rawEvents) {
      if (!raw || typeof raw !== 'object') continue
      const row = raw as Record<string, unknown>
      const eventType = typeof row.event_type === 'string' ? row.event_type : ''
      if (!eventType) continue
      const actors = Array.isArray(row.actors)
        ? row.actors
            .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
            .map((a) => ({
              participantType: typeof a.participant_type === 'string' ? a.participant_type : undefined,
              role: typeof a.role === 'string' ? a.role : undefined,
              label: typeof a.label === 'string' ? a.label : undefined,
              name: typeof a.name === 'string' ? a.name : undefined,
              id: typeof a.id === 'string' ? a.id : undefined
            }))
        : undefined
      events.push({
        eventId: typeof row.event_id === 'string' ? row.event_id : undefined,
        eventType,
        eventTime: row.event_time != null ? String(row.event_time) : undefined,
        actors,
        payload:
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? (row.payload as Record<string, unknown>)
            : undefined
      })
    }
    const m = data.meeting
    const meeting: Partial<ActiveMeeting> | undefined =
      m && typeof m === 'object'
        ? {
            meetingId: String(m.id ?? m.meeting_id ?? meetingId),
            meetingNo: String(m.meeting_no ?? ''),
            topic: String(m.topic ?? m.meeting_title ?? '')
          }
        : undefined
    return {
      meeting,
      events,
      hasMore: data.has_more === true,
      pageToken: typeof data.page_token === 'string' && data.page_token ? data.page_token : undefined
    }
  }
}
