// 命令回复的结构化飞书交互卡片（v1 Schema）与纯文本降级构建器。
// 所有动态字段先经脱敏与 lark_md 转义，防止不可信标题注入链接或破坏排版。
import { sanitizeCliText } from './cli'
import { redactSecrets } from './progress'

export interface CardMessage {
  card: object
  fallbackText: string
}

const COMMAND_CHEATSHEET = '快捷命令：/new · /meet · /chats · /use <序号> · /status'

/** 转义 Feishu lark_md 控制字符，确保动态标题/ID 永远按纯文本渲染。 */
export function escapeLarkMd(value: string): string {
  return value.replace(/([\\*_~`[\]()<>#])/g, '\\$1')
}

function safePlain(value: string | undefined | null, maxLen = 120): string {
  if (!value) return ''
  return sanitizeCliText(redactSecrets(value), maxLen)
}

function safeMd(value: string | undefined | null, maxLen = 120): string {
  return escapeLarkMd(safePlain(value, maxLen))
}

function formatTime(ts: number | null | undefined, now: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '未知'
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  const d = new Date(ts)
  const n = new Date(now)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  if (d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()) {
    return `今天 ${hh}:${mm}`
  }
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hh}:${mm}`
}

function makeCard(
  title: string,
  template: 'blue' | 'wathet' | 'turquoise' | 'green' | 'indigo' | 'orange' | 'red' | 'grey',
  elements: object[],
  footer?: string
): object {
  const body = [...elements]
  if (footer) {
    body.push({ tag: 'hr' })
    body.push({
      tag: 'note',
      elements: [{ tag: 'plain_text', content: footer }]
    })
  }
  return {
    config: { wide_screen_mode: true },
    header: { template, title: { tag: 'plain_text', content: title } },
    elements: body
  }
}

function field(label: string, value: string, isShort = true): object {
  return {
    is_short: isShort,
    text: { tag: 'lark_md', content: `**${label}**\n${value}` }
  }
}

export interface StatusCardInput {
  botName: string
  connectionLabel: string
  mapped: boolean
  orcaChatId?: string | null
  turns?: number
  updatedAt?: number
  replyModeLabel: string
  routableBots: readonly string[]
  activeMeetingsCount?: number | null
  appendLink?: string
  now: number
}

export function buildStatusCard(input: StatusCardInput): CardMessage {
  const bot = safePlain(input.botName, 60) || '未配置'
  const shortId = input.orcaChatId ? safePlain(input.orcaChatId.slice(0, 12), 20) : ''
  const sessionText = input.mapped
    ? `已绑定${shortId ? `（${shortId}）` : ''}${input.turns && input.turns > 0 ? ` · ${input.turns} 轮` : ''}`
    : '未绑定（下一条消息将新建聊天）'
  const routableText =
    input.routableBots.length > 0
      ? input.routableBots.map((name) => `/${safePlain(name, 40)}`).join(' · ')
      : '未启用'
  const meetingText =
    typeof input.activeMeetingsCount === 'number'
      ? input.activeMeetingsCount > 0
        ? `进行中 ${input.activeMeetingsCount} 场（发 /meet 查看）`
        : '当前无进行中会议'
      : '未检测'
  const updatedText = input.mapped && input.updatedAt ? formatTime(input.updatedAt, input.now) : '—'

  const fields = [
    field('当前 Bot', safeMd(bot, 60)),
    field('连接状态', safeMd(input.connectionLabel, 60)),
    field('会话状态', safeMd(sessionText, 80)),
    field('最近活跃', safeMd(updatedText, 40)),
    field('群聊/回复模式', safeMd(input.replyModeLabel, 60)),
    field('飞书会议', safeMd(meetingText, 60))
  ]

  const elements: object[] = [
    { tag: 'div', fields },
    {
      tag: 'div',
      text: { tag: 'lark_md', content: `**可路由 Bot**\n${safeMd(routableText, 240)}` }
    }
  ]

  if (input.appendLink) {
    elements.push({
      tag: 'div',
      text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` }
    })
  }

  const fallbackLines = [
    'Feishu Bridge 状态 · Personal',
    `Bot：${bot}`,
    `连接：${safePlain(input.connectionLabel, 60)}`,
    `会话：${sessionText}`,
    ...(shortId ? [`Orca 会话：${shortId}`] : []),
    `群聊回复：${safePlain(input.replyModeLabel, 60)}`,
    `飞书会议：${meetingText}`,
    `可路由 Bot：${routableText}`,
    COMMAND_CHEATSHEET,
    ...(input.appendLink ? [`回到原群：${input.appendLink}`] : [])
  ]

  return {
    card: makeCard('Feishu Bridge 状态 · Personal', 'wathet', elements, COMMAND_CHEATSHEET),
    fallbackText: fallbackLines.join('\n')
  }
}

export function buildResetCard(input: {
  botName: string
  previousChatId?: string | null
  previousLabel?: string | null
  isMeeting?: boolean
  isPrivate?: boolean
  meetingTopic?: string | null
  appendLink?: string
}): CardMessage {
  const bot = safePlain(input.botName, 60)
  const title = input.isMeeting ? '已重置会议会话' : '已重置当前会话映射'
  const desc = input.isMeeting
    ? `已清空「${safeMd(input.meetingTopic || '当前会议', 60)}」的会议会话绑定，下一次发送 /meet 将开启全新上下文。`
    : `已重置 **${safeMd(bot, 60)}** 的当前会话映射，下一条消息将新建一个干净的 Orca 聊天。`
  const prevInfo =
    !input.isMeeting && input.isPrivate !== false && input.previousChatId
      ? `上一条会话（${safePlain(input.previousLabel || input.previousChatId.slice(0, 12), 48)}）已记入近期历史，可在 /chats 中查看（近期前 10 条支持用 /use 切回）。`
      : ''

  const elements: object[] = [
    { tag: 'div', text: { tag: 'lark_md', content: desc } },
    ...(prevInfo ? [{ tag: 'div', text: { tag: 'plain_text', content: prevInfo } }] : []),
    ...(input.appendLink
      ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
      : [])
  ]

  const fallbackLines = [
    title,
    input.isMeeting
      ? `已清空「${safePlain(input.meetingTopic || '当前会议', 60)}」的会议会话，下一次 /meet 将重新开始。`
      : `Bot：${bot} · 下一条消息会新建一个 Orca 聊天。`,
    ...(prevInfo ? [prevInfo] : []),
    ...(input.appendLink ? [`回到原群：${input.appendLink}`] : [])
  ]
  const footer =
    input.isPrivate === false && !input.isMeeting ? '快捷命令：/new · /status' : COMMAND_CHEATSHEET

  return {
    card: makeCard(title, 'green', elements, footer),
    fallbackText: fallbackLines.join('\n')
  }
}

export interface ChatListItemView {
  index: number
  botName: string
  orcaChatId: string
  title: string
  source: 'current' | 'meeting' | 'history' | 'desktop'
  turns?: number
  updatedAt?: number | null
}

function sourceBadge(source: ChatListItemView['source']): string {
  switch (source) {
    case 'current':
      return '● 当前绑定'
    case 'meeting':
      return '🎙 会议专属'
    case 'desktop':
      return '🖥 桌面会话'
    default:
      return '💬 历史会话'
  }
}

export function buildChatsCard(input: {
  scopeBot?: string | null
  items: readonly ChatListItemView[]
  now: number
  appendLink?: string
}): CardMessage {
  const scope = input.scopeBot ? ` · ${safePlain(input.scopeBot, 40)}` : ''
  const title = `活跃与近期会话${scope}`

  if (input.items.length === 0) {
    const emptyText = '暂无可切换的活跃或近期会话，直接发消息即可新建对话。'
    const elements: object[] = [
      { tag: 'div', text: { tag: 'plain_text', content: emptyText } },
      ...(input.appendLink
        ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
        : [])
    ]
    return {
      card: makeCard(title, 'grey', elements, COMMAND_CHEATSHEET),
      fallbackText: `${title}\n${emptyText}${input.appendLink ? `\n回到原群：${input.appendLink}` : ''}`
    }
  }

  const mdLines: string[] = []
  const plainLines: string[] = [title]
  for (const item of input.items) {
    const badge = sourceBadge(item.source)
    const label = safePlain(item.title, 44) || item.orcaChatId.slice(0, 12)
    const metaParts = [
      safePlain(item.botName, 30),
      item.turns && item.turns > 0 ? `${item.turns} 轮` : '',
      formatTime(item.updatedAt, input.now),
      item.orcaChatId.slice(0, 8)
    ].filter(Boolean)
    mdLines.push(
      `**${item.index}.** [${badge}] **${safeMd(label, 44)}**\n    ${safeMd(metaParts.join(' · '), 100)}`
    )
    plainLines.push(`${item.index}. [${badge}] ${label} (${metaParts.join(' · ')})`)
  }

  const elements: object[] = [
    { tag: 'div', text: { tag: 'lark_md', content: mdLines.join('\n') } },
    ...(input.appendLink
      ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
      : [])
  ]

  const footer = '发送 /use <序号> 切回对应会话 · /new 开新对话 · /chats <Bot> 按 Bot 筛选'
  plainLines.push(footer)
  if (input.appendLink) plainLines.push(`回到原群：${input.appendLink}`)

  return {
    card: makeCard(title, 'turquoise', elements, footer),
    fallbackText: plainLines.join('\n')
  }
}

export function buildUseCard(input: {
  botName: string
  primaryBot?: string
  isPrimary?: boolean
  orcaChatId: string
  title: string
  turns?: number
  appendLink?: string
}): CardMessage {
  const bot = safePlain(input.botName, 60)
  const primary = safePlain(input.primaryBot, 60)
  const isPrimary = input.isPrimary !== false
  const label = safePlain(input.title, 60) || input.orcaChatId.slice(0, 12)
  const shortId = safePlain(input.orcaChatId.slice(0, 12), 20)
  const turnsNote = input.turns && input.turns > 0 ? `（当前已累计 ${input.turns} 轮）` : ''
  const nextStep = isPrimary
    ? `后续直接发送消息即续聊该会话${turnsNote}。`
    : `后续请发送 /${bot} <消息> 续聊该会话${turnsNote}（未加前缀的普通消息仍发往默认主 Bot${primary ? ` ${primary}` : ''}）。`
  const elements: object[] = [
    {
      tag: 'div',
      fields: [
        field('目标 Bot', safeMd(bot, 60)),
        field('会话 ID', safeMd(shortId, 20)),
        field('会话主题', safeMd(label, 60), false)
      ]
    },
    {
      tag: 'div',
      text: { tag: 'plain_text', content: nextStep }
    },
    ...(input.appendLink
      ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
      : [])
  ]
  const fallbackLines = [
    `已切换会话 → ${bot}`,
    `会话：${label} (${shortId})`,
    nextStep,
    ...(input.appendLink ? [`回到原群：${input.appendLink}`] : [])
  ]
  return {
    card: makeCard('已切换活跃会话', 'green', elements, COMMAND_CHEATSHEET),
    fallbackText: fallbackLines.join('\n')
  }
}

export interface MeetingCardRow {
  index: number
  meetingId: string
  meetingNo: string
  topic: string
  startTime?: string
  boundChatId?: string | null
  lastSyncAt?: number | null
  turns?: number
}

export function buildMeetingsCard(input: {
  meetings: readonly MeetingCardRow[]
  promptSelect?: boolean
  now: number
  appendLink?: string
}): CardMessage {
  if (input.meetings.length === 0) {
    const emptyText = '当前未检测到你正在参加的飞书视频会议。加入会议后再发 /meet 即可实时查证或派活。'
    const elements: object[] = [
      { tag: 'div', text: { tag: 'plain_text', content: emptyText } },
      ...(input.appendLink
        ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
        : [])
    ]
    return {
      card: makeCard('当前无进行中的飞书会议', 'orange', elements, '用法：/meet <问题> · /meet /<Bot> <需求> · /meet /new'),
      fallbackText: `当前无进行中的飞书会议\n${emptyText}${input.appendLink ? `\n回到原群：${input.appendLink}` : ''}`
    }
  }

  const title = input.promptSelect
    ? `检测到 ${input.meetings.length} 场进行中会议，请指定序号`
    : `进行中的飞书会议（${input.meetings.length} 场）`

  const mdLines: string[] = []
  const plainLines: string[] = [title]
  for (const m of input.meetings) {
    const topic = safePlain(m.topic, 56) || '未命名会议'
    const no = safePlain(m.meetingNo, 20)
    const bound = m.boundChatId
      ? `已绑定会话（${m.boundChatId.slice(0, 8)} · ${m.turns ?? 1} 轮 · 上次同步 ${formatTime(m.lastSyncAt, input.now)}）`
      : '未建立会议会话（首次 /meet 将自动独立建聊）'
    mdLines.push(
      `**${m.index}. ${safeMd(topic, 56)}**${no ? `（会议号：${safeMd(no, 20)}）` : ''}\n    ${safeMd(bound, 100)}`
    )
    plainLines.push(`${m.index}. ${topic}${no ? ` (会议号:${no})` : ''} — ${bound}`)
  }

  const elements: object[] = [
    { tag: 'div', text: { tag: 'lark_md', content: mdLines.join('\n') } },
    ...(input.appendLink
      ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
      : [])
  ]

  const footer =
    input.meetings.length > 1
      ? '用法：/meet 1 <问题> 指定会议 · /meet 1 /<Bot> <需求> 派活 · /meet /new <序号> 重置'
      : '用法：/meet <问题> 秒查 · /meet /<Bot> <需求> 独立派活 · /meet /new 重置'
  plainLines.push(footer)
  if (input.appendLink) plainLines.push(`回到原群：${input.appendLink}`)

  return {
    card: makeCard(title, 'indigo', elements, footer),
    fallbackText: plainLines.join('\n')
  }
}

export function buildNoticeCard(input: {
  title: string
  body: string
  tone?: 'blue' | 'orange' | 'red' | 'green'
  footer?: string
  appendLink?: string
}): CardMessage {
  const title = safePlain(input.title, 60) || '提示'
  const body = safePlain(input.body, 500)
  const elements: object[] = [
    { tag: 'div', text: { tag: 'plain_text', content: body } },
    ...(input.appendLink
      ? [{ tag: 'div', text: { tag: 'plain_text', content: `回到原群：${input.appendLink}` } }]
      : [])
  ]
  const fallback = `${title}\n${body}${input.appendLink ? `\n回到原群：${input.appendLink}` : ''}`
  return {
    card: makeCard(title, input.tone ?? 'orange', elements, input.footer ?? COMMAND_CHEATSHEET),
    fallbackText: fallback
  }
}
