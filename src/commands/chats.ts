import { buildChatsCard, buildNoticeCard, buildUseCard, type ChatListItemView } from '../cards'
import type { BridgeConfig } from '../config'
import type { IncomingMessage } from '../incoming'
import type { ChatMapping } from '../mapping'
import { redactSecrets } from '../progress'
import type { BotChatView } from '../replies'
import { mappingKey, type RouteCommand } from '../route'
import type { CommandHost, PinnedUseCapture } from './types'

const MAX_CHATS_DISPLAY = 10
const LIST_CHATS_CONCURRENCY = 2
const AUTOMATED_CHAT_TITLE_RE = /(?:\brun\s+\d+$|^Tidy-up$|^Look around\b)/i

export interface ChatsCommandUtils {
  describeError: (error: unknown) => string
  sanitizeLabel: (raw: string | undefined | null, fallback: string, maxLength?: number) => string
  noBotText: string
  chatListFailedText: string
}

/** 共享受众归属快照读取：/chats 与 /use 均要求读取失败时 fail-closed，绝不暴露或切入其他受众会话。 */
async function loadAudienceMappings(
  host: CommandHost,
  chatId: string
): Promise<{ allMappings: Record<string, ChatMapping>; otherAudienceChats: Set<string> }> {
  const allMappings = await host.mappings.load()
  const otherAudienceChats = await host.collectOtherAudienceChats(chatId, allMappings)
  return { allMappings, otherAudienceChats }
}

/** 限并发查询多个 Bot 的活跃会话（最多 2 路并发），缩短 /chats 持锁等待且保持原始顺序与单点容错。 */
async function fetchLiveChatsBounded(
  host: CommandHost,
  bots: readonly string[]
): Promise<Map<string, Map<string, BotChatView>>> {
  const results: Array<Map<string, BotChatView> | null> = Array.from(
    { length: bots.length },
    () => null
  )
  let nextIdx = 0
  const worker = async (): Promise<void> => {
    while (nextIdx < bots.length) {
      const idx = nextIdx
      nextIdx += 1
      try {
        const list = await host.listChats(bots[idx])
        results[idx] = new Map(list.filter((c) => !c.closed && !c.home).map((c) => [c.id, c]))
      } catch {
        // 单个 Bot 查询失败不阻断列表展示。
      }
    }
  }
  const concurrency = Math.min(LIST_CHATS_CONCURRENCY, bots.length)
  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  const liveByBot = new Map<string, Map<string, BotChatView>>()
  for (let i = 0; i < bots.length; i += 1) {
    const map = results[i]
    if (map) liveByBot.set(bots[i].toLowerCase(), map)
  }
  return liveByBot
}

/** `/chats [Bot]`：列出本私聊下的当前绑定、会议会话、近期历史与未归属其他受众的桌面会话。 */
export async function handleChatsCommand(
  host: CommandHost,
  item: IncomingMessage,
  scopedBot: string | null,
  primaryBot: string,
  config: BridgeConfig,
  utils: ChatsCommandUtils
): Promise<void> {
  const target = host.replyTarget(item, config)
  if (item.chatType !== 'p2p' || item.session || item.source === 'user') {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '请在个人私聊中使用 /chats',
        body: '为防将私人桌面会话绑定到群聊共享映射，/chats 与 /use 仅限在个人私聊（DM）中使用。',
        tone: 'orange',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }

  const allowedBots = host.allowedBotSet(primaryBot, config)
  if (scopedBot && !allowedBots.has(scopedBot.toLowerCase())) {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: 'Bot 不在允许列表中',
        body: `Bot「${scopedBot}」当前未在可路由名单中，无法查看其会话。`,
        tone: 'orange',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }

  const botsToQuery = scopedBot
    ? [scopedBot]
    : [...new Set([primaryBot, ...config.routableBots].map((b) => b.trim()).filter(Boolean))]
  if (botsToQuery.length === 0) {
    await host.notify(item, config, utils.noBotText, false)
    return
  }

  const ownerAuthorize = () => host.checkLivePrivateAccess(item).ok

  // 与相关 Bot 的建聊/归属登记持同一互斥锁（按字典序加锁防死锁），任意时序下都绝不暴露未登记群聊会话。
  const sorted = await host.withBotLocks(botsToQuery, async (): Promise<ChatListItemView[] | null> => {
    let allMappings: Record<string, ChatMapping>
    let otherAudienceChats: Set<string>
    try {
      const loaded = await loadAudienceMappings(host, item.chatId)
      allMappings = loaded.allMappings
      otherAudienceChats = loaded.otherAudienceChats
    } catch (error) {
      host.log(`读取会话归属映射失败：${utils.describeError(error)}`)
      await host.notifyCard(
        item,
        config,
        buildNoticeCard({
          title: '无法读取会话归属映射',
          body: '读取本地会话归属记录失败，为防跨受众串台已暂停列出可切换会话，请稍后重试。',
          tone: 'red',
          appendLink: target.appendLink
        }),
        true,
        ownerAuthorize
      )
      return null
    }
    const ownerScope = config.ownerOpenId.trim()
    const [rawRecent, rawMeetings] = await Promise.all([
      host.mappings.listRecent(item.chatId, scopedBot ?? undefined).catch(() => []),
      host.mappings.listMeetings(ownerScope, scopedBot ?? undefined).catch(() => [])
    ])
    const recent = rawRecent.filter(
      (r) => allowedBots.has(r.botName.toLowerCase()) && !otherAudienceChats.has(r.orcaChatId)
    )
    const meetings = rawMeetings.filter(
      (m) => allowedBots.has(m.botName.toLowerCase()) && !otherAudienceChats.has(m.orcaChatId)
    )

    const botsForLive = scopedBot
      ? [scopedBot]
      : [
          ...new Set(
            [
              primaryBot,
              ...recent.map((r) => r.botName),
              ...meetings.map((m) => m.botName),
              ...botsToQuery.filter((b) => !!allMappings[mappingKey(item.chatId, b, primaryBot)])
            ].filter((b) => b && allowedBots.has(b.toLowerCase()))
          )
        ].slice(0, 5)

    const liveByBot = await fetchLiveChatsBounded(host, botsForLive)

    const dedup = new Map<string, Omit<ChatListItemView, 'index'>>()
    const put = (entry: Omit<ChatListItemView, 'index'>) => {
      if (!allowedBots.has(entry.botName.toLowerCase())) return
      if (otherAudienceChats.has(entry.orcaChatId)) return
      const k = `${entry.botName.toLowerCase()}\u0000${entry.orcaChatId}`
      const prev = dedup.get(k)
      if (!prev) {
        dedup.set(k, entry)
        return
      }
      const rank = { current: 4, meeting: 3, history: 2, desktop: 1 } as const
      const winner = rank[entry.source] > rank[prev.source] ? entry : prev
      dedup.set(k, {
        ...winner,
        title: winner.title || prev.title || entry.title,
        turns: Math.max(prev.turns ?? 0, entry.turns ?? 0) || undefined,
        updatedAt: Math.max(prev.updatedAt ?? 0, entry.updatedAt ?? 0) || undefined
      })
    }

    // 1) 当前绑定 DM 映射（切换主 Bot 后跳过仍属于旧主 Bot 的无后缀遗留映射）
    for (const botName of botsToQuery) {
      const m = allMappings[mappingKey(item.chatId, botName, primaryBot)]
      if (!m || (m.botName && m.botName.toLowerCase() !== botName.toLowerCase())) continue
      const liveMap = liveByBot.get(botName.toLowerCase())
      if (liveMap && !liveMap.has(m.orcaChatId)) continue
      const live = liveMap?.get(m.orcaChatId)
      put({
        botName,
        orcaChatId: m.orcaChatId,
        title: m.label || live?.title || m.orcaChatId.slice(0, 12),
        source: 'current',
        turns: m.turns,
        updatedAt: Math.max(m.lastActivityAt ?? m.updatedAt ?? 0, live?.lastActivityAt || 0) || undefined
      })
    }

    // 2) 近期会议专属会话
    for (const ms of meetings) {
      const liveMap = liveByBot.get(ms.botName.toLowerCase())
      if (liveMap && !liveMap.has(ms.orcaChatId)) continue
      put({
        botName: ms.botName,
        orcaChatId: ms.orcaChatId,
        title: ms.topic || `会议 ${ms.meetingNo || ms.meetingId}`,
        source: 'meeting',
        turns: ms.turns,
        updatedAt: ms.updatedAt
      })
    }

    // 3) 历史 /new 轮转或派单留档会话
    for (const r of recent) {
      const liveMap = liveByBot.get(r.botName.toLowerCase())
      if (liveMap && !liveMap.has(r.orcaChatId)) continue
      const live = liveMap?.get(r.orcaChatId)
      put({
        botName: r.botName,
        orcaChatId: r.orcaChatId,
        title: r.label || live?.title || r.orcaChatId.slice(0, 12),
        source: r.kind === 'meeting' ? 'meeting' : 'history',
        turns: r.turns,
        updatedAt: Math.max(r.updatedAt || 0, live?.lastActivityAt || 0) || undefined
      })
    }

    // 4) 桌面近期非定时活跃会话（严格排除已绑定其他飞书受众的会话、未归属插件会话与定时巡检噪音）
    for (const botName of botsForLive) {
      const liveMap = liveByBot.get(botName.toLowerCase())
      if (!liveMap) continue
      const desktopRows = [...liveMap.values()]
        .filter(
          (c) =>
            !otherAudienceChats.has(c.id) &&
            !AUTOMATED_CHAT_TITLE_RE.test((c.title ?? '').trim()) &&
            !/^plugin:feishu-bridge-personal:/i.test((c.title ?? '').trim())
        )
        .sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0))
        .slice(0, 5)
      for (const c of desktopRows) {
        put({
          botName,
          orcaChatId: c.id,
          title: c.title || c.id.slice(0, 12),
          source: 'desktop',
          updatedAt: c.lastActivityAt ?? undefined
        })
      }
    }

    return [...dedup.values()]
      .sort((a, b) => {
        if (a.source === 'current' && b.source !== 'current') return -1
        if (b.source === 'current' && a.source !== 'current') return 1
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      })
      .slice(0, MAX_CHATS_DISPLAY)
      .map((entry, idx) => ({ ...entry, index: idx + 1 }))
  })
  if (!sorted) return

  // 投递卡片前（含 Delivery.send 登记 pending 后）统一复核 Owner、入口权限及列表涉及的全部 Bot 白名单。
  const listedBots = [...new Set(sorted.map((entry) => entry.botName.toLowerCase()))]
  const chatsAuthorize = (): boolean => {
    const acc = host.checkLivePrivateAccess(item)
    if (!acc.ok) return false
    const liveAllowed = host.allowedBotSet(acc.config.botName.trim(), acc.config)
    return listedBots.every((b) => liveAllowed.has(b))
  }
  const delivered = await host.notifyCard(
    item,
    config,
    buildChatsCard({
      scopeBot: scopedBot,
      items: sorted,
      now: host.now(),
      appendLink: target.appendLink
    }),
    true,
    chatsAuthorize
  )
  if (delivered) host.setBoundedSnapshot(host.chatSnapshots, item.chatId, sorted)
}

/** `/use [Bot] <N>`：把当前私聊里对应 Bot 的活动映射切换到 /chats 展示的原始编号 N。 */
export async function handleUseCommand(
  host: CommandHost,
  item: IncomingMessage,
  route: Extract<RouteCommand, { kind: 'use' }>,
  primaryBot: string,
  config: BridgeConfig,
  utils: ChatsCommandUtils,
  pinnedUse?: PinnedUseCapture
): Promise<void> {
  const target = host.replyTarget(item, config)
  if (item.chatType !== 'p2p' || item.session || item.source === 'user') {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '仅限个人私聊切换会话',
        body: '为防改写群聊共享会话映射，/use 仅限在个人私聊（DM）中使用。',
        tone: 'orange',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }
  if (route.index === null) {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '用法：/use <序号>',
        body: '请先发 /chats 查看会话编号，再发送例如 /use 2 切回对应会话。',
        tone: 'blue',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }

  // 优先使用入队瞬间固定的会话快照项，防止 /chats 并发刷新改变排队中 /use <N> 的指向。
  const useCapture =
    pinnedUse && pinnedUse.chatId === item.chatId && pinnedUse.index === route.index
  const liveSnap = useCapture ? undefined : host.chatSnapshots.get(item.chatId)
  const missingSnapshot = useCapture
    ? pinnedUse.missingSnapshot
    : !liveSnap || liveSnap.length === 0
  if (missingSnapshot) {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '请先查看会话列表',
        body: '当前还没有缓存的会话编号列表，请先发送 /chats 查看后再用 /use <序号> 切换。',
        tone: 'blue',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }

  // 严格按卡片展示给用户的原始 index 查找，绝不按 Bot 重新编号。
  const chosen = useCapture
    ? pinnedUse.chosen
    : liveSnap?.find((entry) => entry.index === route.index) ?? null
  if (!chosen) {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '会话编号超出范围',
        body: `未找到编号 ${route.index}，请重新发送 /chats 查看最新编号。`,
        tone: 'orange',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }
  if (route.bot && chosen.botName.toLowerCase() !== route.bot.toLowerCase()) {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '编号与目标 Bot 不匹配',
        body: `编号 ${route.index} 属于 ${chosen.botName}，而非 ${route.bot}。请发 /chats ${route.bot} 查看对应编号。`,
        tone: 'orange',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }

  const allowedBots = host.allowedBotSet(primaryBot, config)
  if (!allowedBots.has(chosen.botName.toLowerCase())) {
    await host.notifyCard(
      item,
      config,
      buildNoticeCard({
        title: '目标 Bot 已不在允许列表中',
        body: `Bot「${chosen.botName}」已从可路由名单移除，请重新发送 /chats 刷新列表。`,
        tone: 'orange',
        appendLink: target.appendLink
      }),
      true
    )
    return
  }

  // 与目标 Bot 的建聊及归属登记共用同一互斥锁，阻止绑定尚未登记完的群聊会话。
  await host.withCreatingLock(chosen.botName.toLowerCase(), async () => {
    const liveAccess = host.checkLivePrivateAccess(item)
    if (!liveAccess.ok) {
      host.log('/use 切换前 Owner 授权已撤销，已取消写入。')
      return
    }
    const liveConfig = liveAccess.config
    const livePrimaryBot = liveConfig.botName.trim()
    const liveAllowedBots = host.allowedBotSet(livePrimaryBot, liveConfig)
    if (!liveAllowedBots.has(chosen.botName.toLowerCase())) {
      await host.notifyCard(
        item,
        liveConfig,
        buildNoticeCard({
          title: '目标 Bot 已不在允许列表中',
          body: `Bot「${chosen.botName}」已从可路由名单移除，请重新发送 /chats 刷新列表。`,
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    let otherAudienceChats: Set<string>
    try {
      const loaded = await loadAudienceMappings(host, item.chatId)
      otherAudienceChats = loaded.otherAudienceChats
    } catch (error) {
      host.log(`核验会话归属映射失败：${utils.describeError(error)}`)
      await host.notifyCard(
        item,
        liveConfig,
        buildNoticeCard({
          title: '无法核验会话归属',
          body: '读取本地会话归属记录失败，为防跨受众串台已拒绝本次切换，请稍后重试。',
          tone: 'red',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }
    if (otherAudienceChats.has(chosen.orcaChatId)) {
      await host.notifyCard(
        item,
        liveConfig,
        buildNoticeCard({
          title: '目标会话已归属其他飞书对话',
          body: '该 Orca 会话已被其他飞书群聊或话题占用，禁止在私聊中跨受众复用。',
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    let liveChats: BotChatView[]
    try {
      liveChats = await host.listChats(chosen.botName)
    } catch (error) {
      host.log(`切换会话前校验失败：${utils.describeError(error)}`)
      await host.notifyCard(
        item,
        liveConfig,
        buildNoticeCard({
          title: '无法核验目标会话',
          body: utils.chatListFailedText,
          tone: 'red',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    const live = liveChats.find((c) => c.id === chosen.orcaChatId && !c.closed)
    if (!live || live.home) {
      await host.notifyCard(
        item,
        liveConfig,
        buildNoticeCard({
          title: '目标会话不可切换',
          body: live?.home
            ? '为防污染总控台，不支持将私聊直接绑定到 Bot 的 Home 会话。'
            : '该会话已关闭或不存在，请重新发送 /chats 刷新列表。',
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    // listChats 异步返回后再次核验实时 Owner 权限与白名单，并按实时配置解析规范 Bot 名称，避免大小写变更写错槽位。
    const resolveLiveBot = (
      cfg: BridgeConfig,
      rawBot: string
    ): { canonical: string; isPrimary: boolean; primary: string } | null => {
      const primary = cfg.botName.trim()
      const low = rawBot.trim().toLowerCase()
      if (!low) return null
      if (primary && primary.toLowerCase() === low) {
        return { canonical: primary, isPrimary: true, primary }
      }
      const match = cfg.routableBots.find((b) => b.trim().toLowerCase() === low)?.trim()
      return match ? { canonical: match, isPrimary: false, primary } : null
    }

    const afterListAccess = host.checkLivePrivateAccess(item)
    if (!afterListAccess.ok) {
      host.log('/use 写入前 Owner 授权已撤销，已取消切换。')
      return
    }
    const afterConfig = afterListAccess.config
    const resolvedAfter = resolveLiveBot(afterConfig, chosen.botName)
    if (!resolvedAfter) {
      await host.notifyCard(
        item,
        afterConfig,
        buildNoticeCard({
          title: '目标 Bot 已不在允许列表中',
          body: `Bot「${chosen.botName}」已从可路由名单移除，已取消本次切换。`,
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }
    if (!resolvedAfter.isPrimary && /\s/.test(resolvedAfter.canonical)) {
      await host.notifyCard(
        item,
        afterConfig,
        buildNoticeCard({
          title: '该 Bot 暂不支持 /use 切换',
          body: `非主 Bot「${resolvedAfter.canonical}」名称包含空格，无法通过 /BotName 前缀寻址。请将其设为默认主 Bot，或使用不含空格的 Bot 名称。`,
          tone: 'orange',
          appendLink: target.appendLink
        }),
        true
      )
      return
    }

    const canonicalBot = resolvedAfter.canonical
    const afterPrimary = resolvedAfter.primary
    const key = mappingKey(item.chatId, canonicalBot, afterPrimary)
    const useAuthorized = (): boolean => {
      const access = host.checkLivePrivateAccess(item)
      if (!access.ok) return false
      const liveResolved = resolveLiveBot(access.config, chosen.botName)
      if (!liveResolved || liveResolved.canonical !== canonicalBot) return false
      if (!liveResolved.isPrimary && /\s/.test(liveResolved.canonical)) return false
      // 若期间主 Bot 或规范 Bot 名称发生变化导致映射键改变，取消本次切换以免写错映射槽。
      return mappingKey(item.chatId, liveResolved.canonical, liveResolved.primary) === key
    }
    const [prev, recentForBot] = await Promise.all([
      host.mappings.get(key),
      host.mappings.listRecent(item.chatId, canonicalBot).catch(() => [])
    ])
    const nowTs = host.now()
    const isSameChat = prev?.orcaChatId === chosen.orcaChatId
    const latestRecent = recentForBot.find((r) => r.orcaChatId === chosen.orcaChatId)
    const preservedTurns = isSameChat
      ? (prev?.turns ?? latestRecent?.turns ?? chosen.turns ?? 1)
      : (latestRecent?.turns ?? chosen.turns ?? 1)
    const preservedActivityAt = isSameChat
      ? (prev?.lastActivityAt ?? prev?.updatedAt ?? nowTs)
      : (latestRecent?.updatedAt || live.lastActivityAt || nowTs)

    // 读完历史记录后、实际落盘前再次实时核验 Owner 与 Bot 白名单；同时把守卫传入 MappingStore.set
    // 覆盖存储排队期间的授权变化，防止已撤权账号写入或复用私人桌面/会议会话。
    const beforeWriteAccess = host.checkLivePrivateAccess(item)
    if (!beforeWriteAccess.ok || !useAuthorized()) {
      host.log('/use 实际写入前 Owner 或 Bot 授权已撤销，已取消切换。')
      return
    }
    const boundOwner = beforeWriteAccess.config.ownerOpenId.trim()

    if (prev && !isSameChat && (!prev.botName || prev.botName.toLowerCase() === canonicalBot.toLowerCase())) {
      await host.mappings
        .recordRecent({
          feishuChatId: item.chatId,
          botName: prev.botName || canonicalBot,
          orcaChatId: prev.orcaChatId,
          label: prev.label || prev.orcaChatId.slice(0, 12),
          turns: prev.turns ?? 1,
          updatedAt: prev.lastActivityAt ?? prev.updatedAt ?? nowTs,
          kind: 'dm'
        })
        .catch(() => {})
    }
    const label = utils.sanitizeLabel(
      redactSecrets(chosen.title || live.title || ''),
      chosen.orcaChatId.slice(0, 12),
      60
    )
    if (!isSameChat) {
      // 映射保留时间 updatedAt 使用本次切换时间 nowTs，避免切回较早桌面会话时被 prune 立即淘汰；
      // 会话历史活跃时间另存为 lastActivityAt，同时写入规范 botName 与 ownerBound 绑定归属。
      const written = await host.mappings.set(
        key,
        chosen.orcaChatId,
        nowTs,
        {
          lastActivityAt: preservedActivityAt,
          createdAt: prev?.createdAt ?? preservedActivityAt,
          turns: preservedTurns,
          label,
          botName: canonicalBot,
          ownerBound: boundOwner
        },
        useAuthorized
      )
      if (!written) {
        host.log('/use 写入映射排队期间授权已撤销，已中止切换。')
        return
      }
      await host.mappings
        .recordRecent({
          feishuChatId: item.chatId,
          botName: canonicalBot,
          orcaChatId: chosen.orcaChatId,
          label,
          turns: preservedTurns,
          updatedAt: preservedActivityAt,
          kind: chosen.source === 'meeting' ? 'meeting' : 'dm'
        })
        .catch(() => {})
    }

    const isPrimary = resolvedAfter.isPrimary
    await host.notifyCard(
      item,
      afterConfig,
      buildUseCard({
        botName: canonicalBot,
        primaryBot: afterPrimary,
        isPrimary,
        orcaChatId: chosen.orcaChatId,
        title: label,
        turns: preservedTurns,
        appendLink: target.appendLink
      }),
      true,
      useAuthorized
    )
  })
}
