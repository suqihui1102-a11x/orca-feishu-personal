// Contract with @larksuite/channel: the bridge relies on a plain @all setting
// `mentionAll` without `mentionedBot`, and on a direct @bot setting both. If a
// future SDK changes that, policy would silently stop refusing @all-only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CHANNEL_SAFETY, fromChannel } from '../src/incoming'
import * as sdk from '@larksuite/channel'
import type { RawMessageEvent } from '@larksuite/channel'

const BOT_OPEN_ID = 'ou_bot'

function rawEvent(mentions: RawMessageEvent['message']['mentions']): RawMessageEvent {
  return {
    sender: { sender_id: { open_id: 'ou_user' }, sender_type: 'user' },
    message: {
      message_id: 'om_1',
      chat_id: 'oc_1',
      chat_type: 'group',
      message_type: 'text',
      content: JSON.stringify({ text: '@_all hello' }),
      mentions
    }
  }
}

async function normalizeEvent(mentions: RawMessageEvent['message']['mentions']) {
  return sdk.normalize(rawEvent(mentions), {
    botIdentity: { openId: BOT_OPEN_ID, name: 'Bot' }
  })
}

test('SDK: @larksuiteoapi/node-sdk exports registerApp for the QR flow', async () => {
  // The QR module calls the SDK's top-level `registerApp`; a future major that
  // moves it would break one-click authorization with no other signal.
  const nodeSdk = await import('@larksuiteoapi/node-sdk')
  assert.equal(typeof nodeSdk.registerApp, 'function')
})

test('package.json pins @larksuiteoapi/node-sdk to the lockfile version 1.77.0', () => {
  // `registerApp` is only in the dependency tree because @larksuite/channel
  // pulls it in; pin it exactly so a compatible-range bump cannot change the
  // bundled flow silently (the CI bundle diff would then hide the change).
  const pkg = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  ) as { dependencies?: Record<string, string> }
  assert.equal(pkg.dependencies?.['@larksuiteoapi/node-sdk'], '1.77.0')
})

test('SDK: a normal text user message fills senderType and rawContentType', async () => {
  // policy fails closed on a missing sender_type/message_type; the SDK must
  // keep populating both for an ordinary user text event.
  const message = await normalizeEvent([])
  assert.equal(message.senderType, 'user')
  assert.equal(message.senderIsBot, false)
  assert.equal(message.rawContentType, 'text')
})

test('SDK: an @all-only event sets mentionAll but not mentionedBot', async () => {
  const message = await normalizeEvent([{ key: '@_all', id: {}, name: '所有人' }])
  assert.equal(message.mentionAll, true)
  assert.equal(message.mentionedBot, false)
})

test('SDK: @all plus a direct @bot sets both flags', async () => {
  const message = await normalizeEvent([
    { key: '@_all', id: {}, name: '所有人' },
    { key: '@_user_1', id: { open_id: BOT_OPEN_ID }, name: 'Bot' }
  ])
  assert.equal(message.mentionAll, true)
  assert.equal(message.mentionedBot, true)
})

test('SDK 标准化后保留根消息、话题和结构化提及', async () => {
  const raw = rawEvent([{ key: '@_user_1', id: { open_id: BOT_OPEN_ID }, name: 'Bot' }])
  raw.message.root_id = 'om_root'
  raw.message.thread_id = 'omt_example'
  const item = fromChannel(await sdk.normalize(raw, { botIdentity: { openId: BOT_OPEN_ID, name: 'Bot' } }))
  assert.equal(item.rootId, 'om_root')
  assert.equal(item.threadId, 'omt_example')
  assert.equal(item.mentions?.[0].openId, BOT_OPEN_ID)
})

test('SDK 实际消息管线分别回调同群连续到达的两个话题', async () => {
  const channel = sdk.createLarkChannel({
    appId: 'cli_example', appSecret: 'example', safety: CHANNEL_SAFETY,
    policy: { requireMention: true }, logger: { info() {}, debug() {}, warn() {}, error() {}, trace() {} }
  })
  // 只绕开网络连接，使用 SDK 的事件标准化、策略、去重和聊天队列。
  const pipeline = channel as unknown as {
    registerDispatcherHandlers(): void
    dispatchToHandlers(type: string, raw: RawMessageEvent): Promise<void>
    safety: { dispose(): Promise<void> }
  }
  channel.botIdentity = { openId: BOT_OPEN_ID, name: 'Bot' }
  pipeline.registerDispatcherHandlers()
  const received: unknown[] = []
  channel.on('message', ({ rootId, messageId }) => { received.push([rootId, messageId]) })
  try {
    await Promise.all(['a', 'b'].map(id => {
      const raw = rawEvent([{ key: '@_user_1', id: { open_id: BOT_OPEN_ID }, name: 'Bot' }])
      Object.assign(raw.message, { root_id: 'root_' + id, thread_id: 'omt_' + id,
        message_id: 'om_' + id, create_time: String(Date.now()), content: JSON.stringify({ text: '@_user_1 hello' }) })
      return pipeline.dispatchToHandlers('im.message.receive_v1', raw)
    }))
  } finally {
    await pipeline.safety.dispose()
  }
  assert.deepEqual(received, [['root_a', 'om_a'], ['root_b', 'om_b']])
})
