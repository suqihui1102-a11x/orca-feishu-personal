// Feishu rejects very long messages and bot transcripts carry terminal colour
// codes. Strip the codes and split long replies at line and code-fence
// boundaries, prefixing `(1/2)` when there is more than one part.

const ANSI_CSI = /\u001B\[[0-?]*[ -/]*[@-~]/g
const ANSI_OSC = /\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/g
const C0_CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

/** Removes ANSI OSC/CSI escape sequences, leaving other control characters. */
export function stripAnsiSequences(text: string): string {
  return text.replace(ANSI_OSC, '').replace(ANSI_CSI, '')
}

/** Removes ANSI escape sequences and control characters, keeping newlines and tabs. */
export function stripAnsi(text: string): string {
  return stripAnsiSequences(text).replace(C0_CONTROLS, '')
}

/**
 * Cuts `text` to at most `maxLength` UTF-16 units. A cut that would split a
 * surrogate pair backs off one unit, so the result never ends in a lone
 * surrogate (Orca counts chat titles in UTF-16 units).
 */
export function truncateUtf16(text: string, maxLength: number): string {
  if (maxLength <= 0) return ''
  if (text.length <= maxLength) return text
  let end = maxLength
  const code = text.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) end -= 1
  return text.slice(0, end)
}

interface Fence {
  marker: '`' | '~'
  info: string
}

function fenceAt(line: string): { marker: '`' | '~'; info: string; rest: string } | null {
  const trimmed = line.trimStart()
  const match = /^(`{3,}|~{3,})\s*([^\s`]*)\s*(.*)$/.exec(trimmed)
  if (!match) return null
  return { marker: match[1][0] as '`' | '~', info: match[2] ?? '', rest: match[3] ?? '' }
}

function openFence(fence: Fence): string {
  return '```' + fence.info + '\n'
}

function closeFence(): string {
  return '```\n'
}

/** Cuts `text` at or before `room`, avoiding a split surrogate pair when possible. */
function safeCut(text: string, room: number): number {
  if (room <= 1) return 1
  let cut = Math.min(room, text.length)
  if (cut < text.length && cut > 0) {
    const code = text.charCodeAt(cut - 1)
    if (code >= 0xd800 && code <= 0xdbff) cut -= 1
  }
  const slice = text.slice(0, cut)
  const space = slice.lastIndexOf(' ')
  if (space > cut * 0.6) cut = space + 1
  return Math.max(1, cut)
}

/**
 * Splits a reply into parts of at most `limit` characters (prefix excluded).
 * Line endings are normalised to `\n`; an open code fence is closed at the end of
 * one part and reopened in the next. A single part is returned unprefixed.
 */
export function chunkText(input: string, limit = 4000): string[] {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('分段长度必须为正整数')
  const text = input.replace(/\r\n?/g, '\n')
  if (!text.trim()) return []
  if (text.length <= limit) return [text]

  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [text]
  const parts: string[] = []
  let current = ''
  let fence: Fence | null = null

  const flush = (withClose: boolean): void => {
    if (!current) return
    let part = current
    if (withClose && fence) part += closeFence()
    parts.push(part)
    current = ''
  }

  for (const line of lines) {
    const fenceMatch = fenceAt(line)
    const closing = fence !== null && fenceMatch !== null && fenceMatch.marker === fence.marker
    // 开头和结尾都要放得下，并至少为一个完整字符留出空间。超长标记按普通文本切分。
    const opening = !fence && fenceMatch && line.length + closeFence().length + 2 <= limit
    const reserve = opening || (fence && !closing) ? closeFence().length : 0
    if (current && current.length + line.length + reserve > limit) {
      flush(true)
      if (fence && closing && openFence(fence).length + line.length > limit) fence = null
      if (fence) current = openFence(fence)
    }

    // 重开的围栏占用本段预算，即使原始行本身没有超长也可能需要硬切。
    let rest = line
    while (current.length + rest.length + reserve > limit) {
      const cut = safeCut(rest, limit - current.length - reserve)
      current += rest.slice(0, cut)
      flush(true)
      rest = rest.slice(cut)
      if (fence) current = openFence(fence)
    }
    current += rest

    if (opening) {
      fence = { marker: fenceMatch.marker, info: fenceMatch.info }
    } else if (closing) {
      fence = null
    }
  }

  flush(false)

  const nonEmpty = parts.filter((part) => part.length > 0)
  if (nonEmpty.length <= 1) return nonEmpty.length ? nonEmpty : [text]
  return nonEmpty.map((part, index) => `(${index + 1}/${nonEmpty.length}) ${part}`)
}
