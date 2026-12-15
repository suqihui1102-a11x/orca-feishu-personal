import type { NormalizedMessage } from '@larksuite/channel'
import type { PolicyMessage } from './policy'
import type { ThreadSession } from './thread-session'

export interface IncomingMessage extends PolicyMessage {
  messageId: string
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
