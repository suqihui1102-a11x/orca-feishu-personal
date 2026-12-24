// In-message routing for one Feishu app with several local Orca bots.
//
// The primary `botName` is the default target. A request may instead start
// with `/<BotName>` (case-insensitive, exact on the whole first token), but
// only for a bot the owner ticked in the panel's routing allowlist. A name
// outside that list is never looked up or driven: an unrecognized `/token`
// is ordinary text for the primary bot, so slash commands aimed at the bot
// (`/help`, …) keep working.
//
// Built-ins take precedence over bot names:
//   /new                 forget the primary bot's mapping for this chat
//   /new <Bot>           forget that routable bot's mapping
//   /new /meet           forget the active meeting session for this chat
//   /new <text>          forget the primary mapping, then send <text>
//   /<Bot> /new          forget that routed bot's mapping
//   /status [Bot]        report the primary or routable bot and state
//   /chats [Bot]         list active and recent Orca sessions
//   /use [Bot] <N>       switch the DM mapping to session #N from /chats
//   /meet                list active Feishu meetings
//   /meet /new           reset the active meeting session
//   /meet [N] <text>     ask in the meeting-isolated session with live context
//   /meet [N] /<Bot> <text>  dispatch a one-shot `--chat new` task with meeting context
//
// Parsing is pure and never touches config or state.

export type RouteCommand =
  | { kind: 'new'; bot: string | null; text: string }
  | { kind: 'status'; bot: string | null }
  | { kind: 'chats'; bot: string | null }
  | { kind: 'use'; bot: string | null; index: number | null; raw: string }
  | {
      kind: 'meet'
      action: 'list' | 'ask' | 'dispatch' | 'reset' | 'invalid_index'
      bot: string | null
      index: number | null
      text: string
    }
  | { kind: 'route'; bot: string; text: string }
  | { kind: 'message'; text: string }

/** The first whitespace-delimited token, and the remainder with one space removed. */
function splitToken(content: string): { token: string; rest: string } {
  const trimmed = content.trimStart()
  const match = /^(\S+)(?:\s+([\s\S]*))?/.exec(trimmed)
  if (!match) return { token: '', rest: '' }
  return { token: match[1], rest: (match[2] ?? '').trim() }
}

function sameName(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase()
}

function parsePositiveIndex(token: string, max = 99): number | null {
  if (!/^[1-9]\d?$/.test(token)) return null
  const n = Number(token)
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null
}

/** Finds the configured name whose case-insensitive spelling matches `token`. */
function matchBot(token: string, names: readonly string[]): string | null {
  for (const name of names) {
    if (name.trim() && sameName(token, name.trim())) return name.trim()
  }
  return null
}

/**
 * The bot a token names: a routed bot first, then the primary. Only configured
 * names are ever returned, and the configured spelling is preserved.
 */
function knownBot(
  token: string,
  primary: string,
  routableBots: readonly string[]
): string | null {
  return matchBot(token, routableBots) ?? (primary && sameName(token, primary) ? primary : null)
}

function parseMeetReset(
  raw: string,
  fixedBot: string | null
): Extract<RouteCommand, { kind: 'meet' }> {
  const rawArg = raw.trim()
  const parsed = rawArg ? splitToken(rawArg) : { token: '', rest: '' }
  return {
    kind: 'meet',
    action: 'reset',
    bot: fixedBot,
    index: parsed.rest ? null : parsePositiveIndex(parsed.token, 9),
    text: rawArg
  }
}

function parseMeet(
  rest: string,
  fixedBot: string | null,
  primary: string,
  routableBots: readonly string[]
): Extract<RouteCommand, { kind: 'meet' }> {
  if (!rest) {
    return { kind: 'meet', action: 'list', bot: fixedBot, index: null, text: '' }
  }

  let cursor = rest
  let index: number | null = null
  const first = splitToken(cursor)

  if (first.token.startsWith('/') && sameName(first.token.slice(1), 'new')) {
    return parseMeetReset(first.rest, fixedBot)
  }

  // 支持 `/meet 2 ...` 或 `/meet 2` 按编号选择多场并发会议之一；
  // 显式非法编号（带符号 +1/-1、0/01 前导零、10–99 越界序号、小数 1.5 单独或后跟 /，或任意纯数字单独/紧跟 /）一律拒绝，
  // 同时保留以四位年份或小数开头的正常自然语言提问（如 `/meet 2026 roadmap status?`）。
  const maybeIndex = parsePositiveIndex(first.token, 9)
  if (maybeIndex !== null) {
    index = maybeIndex
    cursor = first.rest
    if (!cursor) {
      return { kind: 'meet', action: 'list', bot: fixedBot, index, text: '' }
    }
  } else if (
    (/^[+-]?\d+$/.test(first.token) &&
      (!first.rest ||
        first.rest.startsWith('/') ||
        /^[+-]/.test(first.token) ||
        first.token.startsWith('0') ||
        /^[1-9]\d$/.test(first.token))) ||
    (/^[+-]?(?:\d+\.\d*|\.\d+)$/.test(first.token) && (!first.rest || first.rest.startsWith('/')))
  ) {
    return {
      kind: 'meet',
      action: 'invalid_index',
      bot: fixedBot,
      index: null,
      text: first.token
    }
  }

  const next = splitToken(cursor)
  if (next.token.startsWith('/') && sameName(next.token.slice(1), 'new')) {
    return {
      kind: 'meet',
      action: 'reset',
      bot: fixedBot,
      // 编号前置语法（如 `/meet 1 /new 2`）同样拒绝多余参数，避免静默误删绑定。
      index: next.rest ? null : index,
      text: next.rest ? `${index ?? ''} ${next.rest}`.trim() : index !== null ? String(index) : ''
    }
  }

  if (!fixedBot && next.token.startsWith('/') && next.token.length > 1) {
    const requestedBot = next.token.slice(1)
    const targetBot = knownBot(requestedBot, primary, routableBots)
    // 显式 `/meet /<Bot> ...` 语法保留目标名，若已移出白名单则由 Bridge 明确拒绝，绝不回落给主 Bot。
    return {
      kind: 'meet',
      action: 'dispatch',
      bot: targetBot ?? requestedBot,
      index,
      text: next.rest
    }
  }

  if (fixedBot) {
    return {
      kind: 'meet',
      action: 'dispatch',
      bot: fixedBot,
      index,
      text: cursor
    }
  }

  return {
    kind: 'meet',
    action: 'ask',
    bot: null,
    index,
    text: cursor
  }
}

function parseUse(
  rest: string,
  fixedBot: string | null,
  primary: string,
  routableBots: readonly string[]
): Extract<RouteCommand, { kind: 'use' }> {
  if (!rest) return { kind: 'use', bot: fixedBot, index: null, raw: '' }
  const first = splitToken(rest)
  const directIdx = parsePositiveIndex(first.token, 99)
  if (directIdx !== null && !first.rest) {
    return { kind: 'use', bot: fixedBot, index: directIdx, raw: rest }
  }
  if (!fixedBot && first.rest) {
    const candidateName = first.token.startsWith('/') ? first.token.slice(1) : first.token
    const matchedBot = knownBot(candidateName, primary, routableBots)
    if (matchedBot) {
      const second = splitToken(first.rest)
      const idx = parsePositiveIndex(second.token, 99)
      if (idx !== null && !second.rest) {
        return { kind: 'use', bot: matchedBot, index: idx, raw: rest }
      }
    }
  }
  return { kind: 'use', bot: fixedBot, index: null, raw: rest }
}

/**
 * Resolves one message's target. `primaryBot` may be empty (the bridge then
 * only answers built-ins and reports that no bot is configured).
 */
export function resolveRoute(
  content: string,
  primaryBot: string,
  routableBots: readonly string[]
): RouteCommand {
  const primary = primaryBot.trim()
  const text = content.trim()
  if (!text.startsWith('/')) return { kind: 'message', text }

  const { token, rest } = splitToken(text)
  if (!token.startsWith('/') || token.length < 2) return { kind: 'message', text }

  const name = token.slice(1)
  if (sameName(name, 'new')) {
    const nested = rest ? splitToken(rest) : { token: '', rest: '' }
    if (nested.token.startsWith('/') && sameName(nested.token.slice(1), 'meet')) {
      return parseMeetReset(nested.rest, null)
    }
    // `/new <RoutableBot> [text]` resets that bot; anything else is the
    // primary's mapping plus an optional request that follows the reset.
    const routed = nested.token ? knownBot(nested.token, primary, routableBots) : null
    if (routed) return { kind: 'new', bot: routed, text: nested.rest }
    return { kind: 'new', bot: null, text: rest }
  }
  if (sameName(name, 'status')) {
    const requested = rest ? matchBot(rest.split(/\s+/)[0] ?? '', routableBots) : null
    return { kind: 'status', bot: requested }
  }
  if (sameName(name, 'chats')) {
    const firstTok = rest ? splitToken(rest).token : ''
    const cleanTok = firstTok.startsWith('/') ? firstTok.slice(1) : firstTok
    const requested = cleanTok ? (knownBot(cleanTok, primary, routableBots) ?? cleanTok) : null
    return { kind: 'chats', bot: requested }
  }
  if (sameName(name, 'use')) {
    return parseUse(rest, null, primary, routableBots)
  }
  if (sameName(name, 'meet')) {
    return parseMeet(rest, null, primary, routableBots)
  }

  // A routable bot wins over the primary so an owner can also prefix the
  // primary explicitly; only configured names are ever matched.
  const bot = knownBot(name, primary, routableBots)
  if (!bot) {
    // 反向显式命令（/<RemovedBot> /meet、/use、/chats）保留目标名交由 Bridge 拒绝，
    // 避免目标 Bot 移除后将机密命令静默退化给主 Bot 的普通会话。
    if (rest.startsWith('/')) {
      const nested = splitToken(rest)
      const nestedName = nested.token.slice(1)
      if (nested.token.startsWith('/') && sameName(nestedName, 'meet')) {
        return parseMeet(nested.rest, name, primary, routableBots)
      }
      if (nested.token.startsWith('/') && sameName(nestedName, 'use')) {
        return parseUse(nested.rest, name, primary, routableBots)
      }
      if (nested.token.startsWith('/') && sameName(nestedName, 'chats') && !nested.rest) {
        return { kind: 'chats', bot: name }
      }
    }
    return { kind: 'message', text }
  }
  // `/<Bot> /new [text]` resets that bot instead of sending the literal
  // command to it; `/<Bot> /chats`, `/<Bot> /use <N>`, `/<Bot> /meet ...`
  // target that bot explicitly. Other slash commands stay routed as normal text.
  if (rest.startsWith('/')) {
    const nested = splitToken(rest)
    const nestedName = nested.token.slice(1)
    if (nested.token.startsWith('/') && sameName(nestedName, 'new')) {
      return { kind: 'new', bot, text: nested.rest }
    }
    if (nested.token.startsWith('/') && sameName(nestedName, 'chats') && !nested.rest) {
      return { kind: 'chats', bot }
    }
    if (nested.token.startsWith('/') && sameName(nestedName, 'use')) {
      return parseUse(nested.rest, bot, primary, routableBots)
    }
    if (nested.token.startsWith('/') && sameName(nestedName, 'meet')) {
      return parseMeet(nested.rest, bot, primary, routableBots)
    }
  }
  return { kind: 'route', bot, text: rest }
}

/**
 * The per-(Feishu chat, bot) mapping key. The primary bot keeps the plain
 * chat id so existing installations keep their mapped Orca chats; every other
 * bot gets its own namespace. With no primary configured, the bot is always
 * part of the key so two routed bots never share one chat id.
 */
export function mappingKey(chatId: string, bot: string, primaryBot: string): string {
  const primary = primaryBot.trim()
  if (primary && bot.trim().toLowerCase() === primary.toLowerCase()) return chatId
  return `${chatId}\u0000${bot.trim()}`
}

/** `true` when the text is exactly one of the standalone built-ins (no args). */
export function isBuiltInCommand(content: string): boolean {
  const { token, rest } = splitToken(content)
  const name = token.startsWith('/') ? token.slice(1) : ''
  if (rest) return false
  return sameName(name, 'new') || sameName(name, 'status') || sameName(name, 'chats') || sameName(name, 'meet')
}
