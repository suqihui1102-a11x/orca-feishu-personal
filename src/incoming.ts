import type { NormalizedMessage } from '@larksuite/channel'
import type { PolicyMessage } from './policy'
import type { ThreadSession } from './thread-session'

// SDK 按 chatId 聚合文本，会把同群不同话题的消息合并。
export const CHANNEL_SAFETY = { batch: { text: { maxMessages: 1 } } }

export function validRouteId(id: unknown): id is string {
  return typeof id === 'string' && id.trim().length > 0
}

export function validRoute(messageId: unknown, rootId?: unknown, threadId?: unknown): boolean {
  return validRouteId(messageId) && (rootId == null || validRouteId(rootId)) &&
    (threadId == null || validRouteId(threadId))
}

export interface IncomingMessage extends PolicyMessage {
  messageId: string
  minuteStart?: number
  senderName?: string
  chatName?: string
  rootId?: string
  threadId?: string
  mentions?: NormalizedMessage['mentions']
  source?: 'user' | 'ws'
  session?: ThreadSession
}

export function fromChannel(message: NormalizedMessage, chatName?: string): IncomingMessage {
  const { messageId, chatId, chatType, senderId, senderName, senderType, rawContentType,
    mentionedBot, mentionAll, senderIsBot, rootId, threadId, mentions, createTime } = message
  return {
    messageId, chatId, chatType, senderId, senderName, senderType, rawContentType,
    mentionedBot, mentionAll, senderIsBot, rootId, threadId, mentions, createTime, chatName,
    parentId: message.replyToMessageId, source: 'ws',
    // 合并转发仅走匿名化的引用展开。
    content: rawContentType === 'merge_forward' ? '' : message.content
  }
}
