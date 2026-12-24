// Bridge 命令处理器共享宿主契约：仅暴露命令所需的最小能力边界，保持并发锁与实时鉴权由 Bridge 统一兜底。
import type { CardMessage, ChatListItemView } from '../cards'
import type { BridgeConfig } from '../config'
import type { IncomingMessage } from '../incoming'
import type { ChatMapping, MappingStore } from '../mapping'
import type { MeetingPort } from '../meeting'
import type { BotChatView } from '../replies'

export interface PinnedUseCapture {
  chatId: string
  index: number
  missingSnapshot: boolean
  chosen: ChatListItemView | null
}

export interface ReplyTargetView {
  chatId: string
  replyTo?: string
  appendLink: string
  privateMode: boolean
}

export interface CommandHost {
  readonly mappings: MappingStore
  readonly meetings?: MeetingPort
  readonly chatSnapshots: Map<string, ChatListItemView[]>
  now(): number
  getConfig(): BridgeConfig
  log(message: string): void
  replyTarget(item: IncomingMessage, config: BridgeConfig): ReplyTargetView
  allowedBotSet(primaryBot: string, config: BridgeConfig): Set<string>
  canUsePrivateCommand(item: IncomingMessage, config: BridgeConfig, target: ReplyTargetView): boolean
  checkLivePrivateAccess(item: IncomingMessage): { ok: true; config: BridgeConfig } | { ok: false }
  collectOtherAudienceChats(
    currentChatId: string,
    allMappings: Record<string, ChatMapping>
  ): Promise<Set<string>>
  withBotLocks<T>(bots: readonly string[], task: () => Promise<T>): Promise<T>
  withCreatingLock<T>(botKey: string, task: () => Promise<T>): Promise<T>
  listChats(bot: string): Promise<BotChatView[]>
  notify(item: IncomingMessage, config: BridgeConfig, text: string, replyTo: boolean): Promise<void>
  notifyCard(
    item: IncomingMessage,
    config: BridgeConfig,
    cardMsg: CardMessage,
    replyTo: boolean,
    authorize?: () => boolean
  ): Promise<boolean>
  setBoundedSnapshot<K, V>(map: Map<K, V>, key: K, value: V): void
}
