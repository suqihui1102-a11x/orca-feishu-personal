import { createHash } from 'node:crypto'
import type { ChannelPort, ReplyTarget } from './bridge'
import type { BridgeConfig } from './config'
import type { MappingStore } from './mapping'
import { validRouteId, type IncomingMessage } from './incoming'
import type { LarkCli } from './lark-cli'
import { threadKey } from './thread-session'

export interface BotClient {
  im: { v1: { message: { reply(input: {
    path: { message_id: string }
    data: { msg_type: string; content: string; reply_in_thread: true; uuid: string }
  }): Promise<{ code?: number; data?: { message_id?: string; thread_id?: string } }> } } }
}

export interface DeliveryPorts {
  log: (message: string) => void
  channel: ChannelPort
  mappings: MappingStore
  getConfig: () => BridgeConfig
  botClient?: () => BotClient | undefined
  userCli?: Pick<LarkCli, 'reply'>
  onUserError?: (error: string) => void
}

export function neutralizeMentions(text: string): string {
  return text.replace(/<\/?at\b/gi, tag => '＜' + tag.slice(1)).replace(/@all\b/gi, '＠all')
}

export class Delivery {
  constructor(private readonly ports: DeliveryPorts, private readonly now: () => number) {}

  async send(item: IncomingMessage, target: ReplyTarget, input: Parameters<ChannelPort['send']>[1],
    part: string): Promise<{ messageId?: string; threadId?: string }> {
    const { mappings, channel } = this.ports
    const session = item.session
    const config = this.ports.getConfig()
    if (session && (session.appId !== config.appId || (session.personal &&
        (!config.personalSelfAtEnabled || config.ownerOpenId !== session.ownerId ||
         !config.personalChats.some(rule => rule.chatId === session.chatId && rule.chatType === item.chatType))))) {
      throw new Error('会话授权已变更，已停止投递')
    }
    const key = session ? threadKey(session) : item.chatId
    const uuid = createHash('sha256').update(JSON.stringify([key, item.messageId, part])).digest('hex').slice(0, 32)
    const text = neutralizeMentions('text' in input ? input.text : 'markdown' in input ? input.markdown : '')
    await mappings.messages.begin(key, uuid, this.now())
    let chunks: string[] = []
    let receipt: { messageId?: string; threadId?: string } = {}
    try {
      if (session && !target.privateMode) {
        const root = session.rootMessageId
        if (!root) throw new Error('缺少话题根消息')
        if (session.replyAs === 'user') {
          if (!this.ports.userCli || 'card' in input) throw new Error('本人话题发送不可用')
          try {
            receipt = await this.ports.userCli.reply(root, uuid,
              '[Orca · ' + neutralizeMentions(session.botName) + ']\n\n' + text)
          } catch (error) {
            const reason = error instanceof Error ? error.message : '本人话题回复失败'
            this.ports.onUserError?.(/^missing_scope\s*$/.test(reason)
              ? 'missing_scope im:message.send_as_user' : reason)
            throw error
          }
        } else {
          const client = this.ports.botClient?.()
          if (!client) throw new Error('Bot 客户端未配置')
          const msg_type = 'card' in input ? 'interactive' : 'markdown' in input ? 'post' : 'text'
          const content = JSON.stringify('card' in input ? input.card : 'markdown' in input
            ? { zh_cn: { title: '', content: [[{ tag: 'md', text }]] } } : { text })
          const result = await client.im.v1.message.reply({
            path: { message_id: root }, data: { msg_type, content, reply_in_thread: true, uuid }
          })
          if (result.code || !result.data?.message_id) {
            throw new Error('Bot 话题回复失败，已停止发送 (' + (result.code ?? '无回执') + ')')
          }
          receipt = { messageId: result.data.message_id, threadId: result.data.thread_id }
        }
        if (!validRouteId(receipt.messageId) ||
            (receipt.threadId !== undefined && !validRouteId(receipt.threadId))) {
          throw new Error('话题回执 ID 无效，已停止发送')
        }
        if (receipt.threadId && receipt.threadId !== session.threadId) {
          if (session.threadId) throw new Error('话题回执与绑定不一致，已停止发送')
          await mappings.threads.save(session, { threadId: receipt.threadId })
          session.threadId = receipt.threadId
        }
      } else {
        const payload = 'card' in input ? input : 'markdown' in input ? { markdown: text } : { text }
        const result = await channel.send(target.chatId, payload,
          target.replyTo ? { replyTo: target.replyTo } : undefined)
        if (result && typeof result === 'object' && 'messageId' in result &&
            validRouteId(result.messageId)) receipt.messageId = result.messageId
        if (result && typeof result === 'object' && 'chunkIds' in result && Array.isArray(result.chunkIds)) {
          chunks = result.chunkIds.filter(validRouteId)
        }
      }
      return receipt
    } finally {
      try {
        // 话题 ID 异常时请求也可能已成功，保留有效的消息 ID 防止回声。
        await mappings.messages.finish(uuid, validRouteId(receipt.messageId) ? receipt.messageId : undefined, chunks)
      } catch (error) {
        // 本地写入失败不能触发二次发送，也不能覆盖飞书返回的错误。
        this.ports.log('保存投递回执失败：' + (error instanceof Error ? error.message : '存储异常'))
      }
    }
  }
}
