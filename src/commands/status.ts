import { buildStatusCard } from '../cards'
import type { BridgeConfig } from '../config'
import type { IncomingMessage } from '../incoming'
import { mappingKey } from '../route'
import type { CommandHost } from './types'

/**
 * `/status`：展示当前绑定 Bot、连接状态、映射会话与活跃会议数（不泄露密钥或白名单）。
 */
export async function handleStatusCommand(
  host: CommandHost,
  item: IncomingMessage,
  bot: string,
  config: BridgeConfig,
  noBotText: string,
  privateUnavailableText: string
): Promise<void> {
  if (!bot) {
    await host.notify(item, config, noBotText, false)
    return
  }
  const target = host.replyTarget(item, config)
  if (!target.chatId) {
    host.log(privateUnavailableText)
    return
  }
  let mapped = false
  let orcaChatId: string | null = null
  let turns: number | undefined
  let updatedAt: number | undefined
  let privateBoundOwner = ''
  try {
    if (item.session) {
      mapped = !!item.session.orcaChatId
      orcaChatId = item.session.orcaChatId
      updatedAt = item.session.lastActiveAt
    } else {
      const m = await host.mappings.get(mappingKey(item.chatId, bot, config.botName))
      if (m && (!m.botName || m.botName.toLowerCase() === bot.toLowerCase())) {
        const boundOwner = m.ownerBound?.trim() || ''
        const boundAllowed =
          !boundOwner ||
          (host.checkLivePrivateAccess(item).ok &&
            host.getConfig().ownerOpenId.trim() === boundOwner)
        if (boundAllowed) {
          mapped = true
          orcaChatId = m.orcaChatId
          turns = m.turns
          updatedAt = m.lastActivityAt ?? m.updatedAt
          if (boundOwner) privateBoundOwner = boundOwner
        }
      }
    }
  } catch {
    mapped = false
  }

  let activeMeetingsCount: number | null = null
  if (host.meetings && host.canUsePrivateCommand(item, config, target)) {
    try {
      const active = await host.meetings.listActiveMeetings()
      if (host.checkLivePrivateAccess(item).ok) {
        activeMeetingsCount = active.length
      }
    } catch {
      activeMeetingsCount = null
    }
  }

  const cardMsg = buildStatusCard({
    botName: bot,
    connectionLabel: item.session
      ? `话题身份 ${item.session.replyAs} · ${item.session.status}`
      : '已连接',
    mapped,
    orcaChatId,
    turns,
    updatedAt,
    replyModeLabel: target.privateMode
      ? '私聊发送者'
      : item.session
        ? '话题回复'
        : '群内回复',
    routableBots: config.routableBots,
    activeMeetingsCount,
    appendLink: target.appendLink,
    now: host.now()
  })
  // 卡片包含活跃会议数或 /use 私有绑定元数据时，在 Delivery.send 实际发卡前再次复核实时授权。
  const statusAuthorize =
    activeMeetingsCount !== null || privateBoundOwner
      ? () => {
          const acc = host.checkLivePrivateAccess(item)
          if (!acc.ok) return false
          if (privateBoundOwner && acc.config.ownerOpenId.trim() !== privateBoundOwner) return false
          return true
        }
      : undefined
  await host.notifyCard(item, config, cardMsg, true, statusAuthorize)
}
