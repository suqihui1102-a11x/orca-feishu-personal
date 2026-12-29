import assert from 'node:assert/strict'
import test from 'node:test'
import { normalize, type RawMessageEvent } from '@larksuite/channel'
import { Bridge, type BridgeGateway, type IncomingMessage } from '../src/bridge'
import { normalizeConfig, type PersonalChatRule } from '../src/config'
import type { BotClient } from '../src/delivery'
import { fromChannel } from '../src/incoming'
import { JournalProgressReader } from '../src/journal'
import { LarkCli } from '../src/lark-cli'
import { MappingStore } from '../src/mapping'
import { threadKey } from '../src/thread-session'
import { UserPollSource } from '../src/user-poller'
import type { BotChatView } from '../src/replies'
import { memoryStorage } from './helpers'

const owner = 'ou_owner_example'
const group = 'oc_group_example'
const now = Date.now()
const self = { key: '@_user_1', openId: owner }
const message = (id: string, content: string, extra: Partial<IncomingMessage> = {}): IncomingMessage => ({
  chatType: 'group', chatId: group, messageId: id, senderId: owner, senderType: 'user',
  rawContentType: 'text', content, senderName: '示例'.repeat(50), mentionedBot: true, createTime: now, ...extra
})
const personal = (id: string, content: string, rootId?: string) => message(id, content, {
  mentionedBot: false, source: 'user', rootId, mentions: content.startsWith(self.key) ? [self] : []
})

type Request = Parameters<BotClient['im']['v1']['message']['reply']>[0]
function setup(replyAs: PersonalChatRule['replyAs'] = 'user', storage = memoryStorage(), journal?: JournalProgressReader) {
  const config = normalizeConfig({
    appId: 'cli_app_example', botName: 'Main', routableBots: ['Second'], ownerOpenId: owner,
    groupReplyMode: 'thread', groupsEnabled: true, groupAllowlist: [group], groupSenderAllowlist: [owner, 'ou_other_example'],
    personalSelfAtEnabled: true, personalChats: [{ chatId: group, chatType: 'group', replyAs }]
  })
  const mappings = new MappingStore(storage)
  const calls: Request[] = []
  const chats: BotChatView[] = []
  const sent: { chat: string; subject: string; body: string; bot: string; answer: string }[] = []
  const users: { root: string; uuid: string; text: string }[] = []
  const plain: { to: string; input: object }[] = []
  const log: string[] = []
  const errors: (string | null)[] = []
  const reactions: string[] = []
  const updates: string[] = []
  const options = { text: '收到', failAt: 0, userError: '', timeout: false, creating: 0, maxCreating: 0,
    receipt: undefined as { message_id: string; thread_id?: string } | undefined }
  let clock = now
  const gateway: BridgeGateway = {
    async listChats() { return [...chats] },
    async readReply(id) {
      return { state: options.timeout ? 'working' : 'done', limited: false, text: null,
        entries: sent.filter(s => s.chat === id).flatMap(s => [
          { kind: 'message', role: 'user', text: s.body },
          { kind: 'message', role: 'assistant', text: s.answer }
        ]) }
    },
    async sendHandoff(input) {
      let chat = input.chat
      if (chat === 'new') {
        options.maxCreating = Math.max(options.maxCreating, ++options.creating)
        await new Promise(resolve => setImmediate(resolve))
        chat = 'chat-' + chats.length
        chats.push({ id: chat, title: ('plugin:feishu-bridge-personal: ' + input.subject).slice(0, 80),
          lastActivityAt: now, lastSaid: null })
        options.creating--
      }
      sent.push({ ...input, chat, answer: options.text })
    }
  }
  const client: BotClient = { im: { v1: { message: {
    async reply(req) {
      calls.push(req)
      if (options.failAt === calls.length) return { code: 230011 }
      return { code: 0, data: options.receipt ?? { message_id: 'om_bot_' + calls.length, thread_id: 'omt_' + req.path.message_id } }
    }
  } } } }
  const bridge = new Bridge({
    mappings, gateway, journal, getConfig: () => config, log: line => log.push(line), botClient: () => client,
    channel: {
      async send(to, input) { plain.push({ to, input }); return { messageId: 'om_private' } },
      async addReaction(id) { reactions.push(id); return 'reaction' },
      async updateCard(id) { updates.push(id) }
    },
    userCli: { async reply(root, uuid, text) {
      users.push({ root, uuid, text })
      if (options.userError) throw new Error(options.userError)
      if (options.receipt) return new LarkCli(async () => options.receipt!).reply(root, uuid, text)
      return { messageId: 'om_user_' + users.length, threadId: 'omt_' + root }
    } },
    onUserError: e => errors.push(e), options: { chunkLimit: 50, replyTimeoutMs: 10, senderRateLimit: 0 },
    now: () => clock, sleep: async ms => { clock += ms }
  })
  const turn = async (item: IncomingMessage) => {
    assert.deepEqual(await bridge.handleMessage(item), { allowed: true })
    await bridge.whenIdle()
  }
  return { bridge, turn, config, client, calls, plain, chats, sent, users, mappings, options, log, errors, reactions, updates, gateway }
}

async function ws(id: string, ids: { message_id?: unknown; root_id?: unknown; thread_id?: unknown } = {}) {
  const botIdentity = { openId: 'ou_bot', name: 'Bot' }
  const raw: RawMessageEvent = {
    sender: { sender_id: { open_id: owner }, sender_type: 'user' },
    message: {
      message_id: id, chat_id: group, chat_type: 'group', message_type: 'text', create_time: String(now),
      content: JSON.stringify({ text: '@_user_1 ' + id }),
      mentions: [{ key: '@_user_1', id: { open_id: botIdentity.openId }, name: botIdentity.name }]
    }
  }
  Object.assign(raw.message, ids)
  return fromChannel(await normalize(raw, { botIdentity }))
}

// 两次真实查询均读完空快照后，再按入站次序放行。保存和回滚使用真实存储。
function synchronizeFirstFinds(store: MappingStore) {
  const find = store.threads.find.bind(store.threads)
  const reads: Array<ReturnType<typeof find>> = []
  let release!: () => void
  const ready = new Promise<void>(resolve => { release = resolve })
  store.threads.find = async (...args) => {
    const result = find(...args)
    reads.push(result)
    if (reads.length === 2) {
      store.threads.find = find
      release()
    }
    await ready
    assert.deepEqual(await Promise.all(reads), [undefined, undefined])
    return result
  }
}

test('同群 WS A→B→A 的 handoff、私卡日志、群卡和每段回复均按原话题隔离', async () => {
  const reads: string[] = []
  const journal = new JournalProgressReader()
  journal.read = id => { reads.push(id); return null }
  const storage = memoryStorage()
  const ctx = setup('bot', storage, journal)
  ctx.config.showProgress = true
  ctx.config.dmAllowlist = [owner]
  await ctx.turn(await ws('a1', { root_id: 'om_a', thread_id: 'omt_om_a' }))
  ctx.options.text = 'b'.repeat(125)
  await ctx.turn(await ws('b1', { root_id: 'om_b', thread_id: 'omt_om_b' }))
  ctx.options.text = 'again'
  await ctx.turn(await ws('a2', { thread_id: 'omt_om_a' }))
  const chats = ['chat-0', 'chat-1', 'chat-0']
  assert.deepEqual(ctx.sent.map(s => s.chat), chats)
  assert.deepEqual(reads, chats)
  assert.deepEqual(ctx.sent.map(s => s.body.match(/\[ref: (\w+)\]/)?.[1]), ['a1', 'b1', 'a2'])
  assert.deepEqual(ctx.calls.map(c => c.path.message_id),
    ['om_a', 'om_a', 'om_b', 'om_b', 'om_b', 'om_b', 'om_a', 'om_a'])
  assert.ok(ctx.calls.every(c => c.data.reply_in_thread))
  assert.deepEqual(ctx.calls.map(c => c.data.msg_type),
    ['interactive', 'post', 'interactive', 'post', 'post', 'post', 'interactive', 'post'])
  assert.match(ctx.calls[7].data.content, /again/)
  assert.equal(new Set(ctx.calls.map(c => c.data.uuid)).size, 8)
  assert.deepEqual(ctx.plain.map(p => p.to), [owner, owner, owner])
  const persisted = new MappingStore(storage)
  assert.deepEqual((await persisted.threads.all()).map(s => [s.rootMessageId, s.threadId, s.orcaChatId]).sort(),
    [['om_a', 'omt_om_a', 'chat-0'], ['om_b', 'omt_om_b', 'chat-1']])
  assert.deepEqual(await persisted.load(), {})
})

test('A 的 pending 只延后 A，B 正常投递，A 按原根重试一次并跨重启去重', async () => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  await ctx.turn(await ws('om_a'))
  const [a] = await ctx.mappings.threads.all()
  await ctx.mappings.messages.begin(threadKey(a), 'sending', now)
  const follow = await ws('a2', { thread_id: 'omt_om_a' })
  assert.deepEqual(await ctx.bridge.handleMessage(follow), { allowed: false, reason: 'pending' })
  assert.deepEqual(await ctx.bridge.handleMessage(follow), { allowed: false, reason: 'duplicate' })
  await ctx.turn(await ws('om_b'))
  assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a', 'om_b'])
  await ctx.mappings.messages.finish('sending', 'om_echo')
  await ctx.bridge.whenIdle()
  assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a', 'om_b', 'om_a'])
  assert.ok(ctx.calls.every(c => c.data.reply_in_thread && c.data.msg_type === 'post'))
  assert.deepEqual(ctx.sent.map(s => s.chat), ['chat-0', 'chat-1', 'chat-0'])
  const retry = setup('bot', storage)
  for (const item of [follow, await ws('om_bot_3'), await ws('om_echo')]) {
    assert.deepEqual(await retry.bridge.handleMessage(item), { allowed: false, reason: 'duplicate' })
  }
  assert.equal(retry.sent.length + retry.calls.length + retry.plain.length, 0)
})

test('旧事件缺 thread_id 时按 root_id 续聊，两者都缺时不借用最近话题', async () => {
  const ctx = setup()
  await ctx.turn(await ws('om_a'))
  await ctx.turn(await ws('om_b'))
  await ctx.turn(await ws('a2', { root_id: 'om_a' }))
  await ctx.turn(await ws('om_c'))
  assert.deepEqual(ctx.sent.map(s => s.chat), ['chat-0', 'chat-1', 'chat-0', 'chat-2'])
  assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a', 'om_b', 'om_a', 'om_c'])
  assert.ok(ctx.calls.every(c => c.data.reply_in_thread))
  assert.equal(ctx.plain.length, 0)
})

test('显式根与已知 thread_id 冲突时拒绝，即使该根尚未绑定', async () => {
  const ctx = setup()
  await ctx.turn(await ws('om_a'))
  await ctx.turn(await ws('om_b'))
  for (const root_id of ['om_a', 'om_unknown']) {
    const item = await ws('conflict_' + root_id, { root_id, thread_id: 'omt_om_b' })
    await assert.rejects(ctx.bridge.handleMessage(item), /绑定冲突/)
  }
  assert.equal(ctx.sent.length, 2)
  assert.equal(ctx.calls.length, 2)
  assert.equal(ctx.plain.length, 0)
})

test('主列表首行冲突不阻塞同页或下页自 @，重叠轮询不重发，pending 和重复页均不改写游标', async () => {
  for (const pending of [false, true]) {
    const storage = memoryStorage()
    const ctx = setup('user', storage)
    await ctx.turn(await ws('om_a'))
    const [a] = await ctx.mappings.threads.all()
    let clock = now
    const drops: string[] = []
    const errors: (string | null)[] = []
    const row = (message_id: string) => ({
      message_id, msg_type: 'text', create_time: now + 1000, sender: { id: owner, sender_type: 'user' },
      content: '@_user_1 ' + message_id, mentions: [{ id: owner, key: self.key }]
    })
    const cli = new LarkCli(async args => {
      if (clock === now || args.includes('--thread')) return { messages: [] }
      if (args.includes('--page-token')) return { messages: [row('next')] }
      return { messages: [
        { ...row('bad'), root_id: 'om_unknown', thread_id: a.threadId },
        ...(pending ? [{ ...row('waiting'), root_id: 'om_a' }] : []), row('same')
      ], has_more: true, page_token: 'next' }
    })
    const poller = new UserPollSource({
      config: ctx.config, storage, cli, threads: ctx.mappings.threads, now: () => clock,
      botOpenId: () => undefined, status: error => errors.push(error), logDrop: reason => drops.push(reason),
      seed: ids => ctx.mappings.messages.seed(ids), accept: m => ctx.bridge.handleMessage(m)
    })
    await poller.poll()
    if (pending) await ctx.mappings.messages.begin(threadKey(a), 'sending', now)
    for (let i = 0; i < 2; i++) {
      clock += 8000
      await poller.poll()
      await ctx.bridge.whenIdle()
      assert.deepEqual(ctx.users.map(c => c.root).sort(), ['next', 'same'])
      assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a'])
      assert.equal(ctx.sent.length, 3)
      const cursors = await storage.get('personalCursors') as Record<string, unknown>
      assert.deepEqual(Object.values(cursors), [{ start: now, at: pending ? now : now + 8000 }])
    }
    assert.deepEqual(drops, ['route_conflict', 'route_conflict'])
    assert.deepEqual(errors, [null, null, null])
    if (pending) {
      await ctx.mappings.messages.finish('sending')
      await poller.poll()
      await ctx.bridge.whenIdle()
      assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a', 'om_a'])
      assert.equal(ctx.sent.length, 4)
    }
  }
})

test('结构异常的路由 ID 不进入会话、去重表或回复接口', async () => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  for (const field of ['message_id', 'root_id', 'thread_id']) {
    for (const value of [0, false, {}, 17, NaN, '', ' \t ']) {
      const item = await ws('bad', { [field]: value })
      assert.deepEqual(await ctx.bridge.handleMessage(item), { allowed: false, reason: 'invalid_route' })
    }
  }
  assert.equal(storage.data.size, 0)
  assert.equal(ctx.calls.length + ctx.sent.length + ctx.plain.length, 0)
  await ctx.turn(await ws('ok', { root_id: null, thread_id: null }))
  assert.deepEqual(await ctx.bridge.handleMessage(await ws('ok', { root_id: false })),
    { allowed: false, reason: 'invalid_route' })
})

test('并发入站不能用不同 thread_id 覆盖同一根的首个绑定', async () => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  synchronizeFirstFinds(ctx.mappings)
  const items = await Promise.all([
    ws('a1', { root_id: 'om_a', thread_id: 'omt_om_a' }),
    ws('conflict', { root_id: 'om_a', thread_id: 'omt_other' })
  ])
  const results = await Promise.allSettled(items.map(item => ctx.bridge.handleMessage(item)))
  await ctx.bridge.whenIdle()
  assert.deepEqual(results.map(r => r.status), ['fulfilled', 'rejected'])
  assert.ok(results[1].status === 'rejected' && /绑定冲突/.test(results[1].reason.message))
  assert.deepEqual((await storage.get('messageState') as { inbox: string[] }).inbox, ['a1'])
  assert.equal((await ctx.mappings.threads.all())[0].threadId, 'omt_om_a')
  assert.equal(ctx.sent.length, 1)
  assert.equal(ctx.calls.length, 1)
})

test('并发首绑不同根争用同一话题时只接受一条，另一条撤销占用', async () => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  synchronizeFirstFinds(ctx.mappings)
  const items = await Promise.all(['om_a', 'om_b'].map(root_id => ws(root_id, { root_id, thread_id: 'omt_om_a' })))
  const results = await Promise.allSettled(items.map(item => ctx.bridge.handleMessage(item)))
  await ctx.bridge.whenIdle()
  assert.equal(results[0].status, 'fulfilled')
  assert.ok(results[1].status === 'rejected' && /已有其他绑定/.test(results[1].reason.message))
  assert.deepEqual((await storage.get('messageState') as { inbox: string[] }).inbox, ['om_a'])
  assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a'])
})

test('两名白名单发送者并发首绑，被拒绝者不能写入话题或刷新活跃时间，后续仅带话题的消息独立建聊', async () => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  ctx.options.receipt = { message_id: 'om_bot_1' }
  synchronizeFirstFinds(ctx.mappings)
  const first = await ws('a1', { root_id: 'om_a' })
  const other = { ...await ws('other', { root_id: 'om_a', thread_id: 'omt_om_b' }), senderId: 'ou_other_example' }
  assert.deepEqual(await Promise.all([ctx.bridge.handleMessage(first), ctx.bridge.handleMessage(other)]),
    [{ allowed: true }, { allowed: false, reason: 'not_owner' }])
  await ctx.bridge.whenIdle()
  assert.deepEqual(await storage.get('messageState'), { inbox: ['a1'], pending: [], outbox: ['om_bot_1'] })
  const [a] = await ctx.mappings.threads.all()
  assert.equal(a.ownerId, owner)
  assert.equal(a.threadId, undefined)
  await assert.rejects(ctx.mappings.threads.save({ ...a, ownerId: other.senderId }, { lastActiveAt: now + 5000 }),
    /其他发送者/)
  assert.deepEqual(await ctx.mappings.threads.all(), [a])
  ctx.options.receipt = { message_id: 'om_bot_2', thread_id: 'omt_om_b' }
  await ctx.turn(await ws('b2', { thread_id: 'omt_om_b' }))
  assert.deepEqual(ctx.sent.map(s => s.chat), ['chat-0', 'chat-1'])
  assert.deepEqual(ctx.calls.map(c => c.path.message_id), ['om_a', 'b2'])
})

test('只有未知话题时锚定当前消息，/new 和重启后仍在写入前拒绝冲突', async t => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  ctx.options.receipt = { message_id: 'om_bot', thread_id: 'omt_first' }
  await ctx.turn(await ws('child', { thread_id: 'omt_first' }))
  await ctx.turn(message('reset', '/new', { threadId: 'omt_first' }))
  const restart = setup('bot', storage)
  const [bound] = await restart.mappings.threads.all()
  assert.equal(bound.rootMessageId, 'child')
  assert.equal(bound.orcaChatId, null)
  const writes = t.mock.method(storage, 'set')
  for (const ids of [{ root_id: 'om_true', thread_id: 'omt_first' }, { root_id: 'child', thread_id: 'omt_other' }]) {
    await assert.rejects(restart.bridge.handleMessage(await ws('wrong', ids)), /绑定冲突/)
  }
  assert.deepEqual(await restart.mappings.threads.all(), [bound])
  assert.equal(writes.mock.callCount(), 0)
  assert.equal(restart.sent.length + restart.calls.length + restart.plain.length, 0)
})

test('Bot 与本人回执异常时停止分段并释放 pending，只保留有效消息 ID，不补绑话题', async () => {
  for (const mode of ['bot', 'user'] as const) {
    for (const bad of [0, false, 87, {}, '  ', '']) {
      for (const field of ['message_id', 'thread_id']) {
        const storage = memoryStorage()
        const ctx = setup(mode, storage)
        ctx.options.text = 'x'.repeat(125)
        ctx.options.receipt = { message_id: 'om_sent', thread_id: 'omt_new', [field]: bad }
        await ctx.turn(mode === 'bot' ? await ws('a1') : personal('a1', '@_user_1 hello'))
        assert.equal(ctx.calls.length + ctx.users.length, 1)
        assert.equal(ctx.plain.length, 0)
        if (mode === 'user') assert.match(ctx.errors[0]!, /回执/)
        else assert.deepEqual(ctx.errors, [])
        assert.match(ctx.log.join(' '), /停止发送/)
        assert.deepEqual(await storage.get('messageState'), {
          inbox: ['a1'], pending: [], outbox: field === 'thread_id' ? ['om_sent'] : []
        })
        const [a] = await ctx.mappings.threads.all()
        assert.equal(a.rootMessageId, 'a1')
        assert.equal(a.threadId, undefined)
      }
    }
  }
})

test('回执话题与入站不符时停止后续分段，不覆盖绑定或补发群消息', async () => {
  const ctx = setup()
  ctx.options.text = 'x'.repeat(125)
  await ctx.turn(await ws('a1', { root_id: 'om_a', thread_id: 'omt_expected' }))
  assert.equal(ctx.calls.length, 1)
  assert.equal(ctx.calls[0].path.message_id, 'om_a')
  assert.equal(ctx.calls[0].data.reply_in_thread, true)
  assert.equal(ctx.plain.length, 0)
  assert.match(ctx.log.join(' '), /话题回执与绑定不一致/)
  assert.equal((await ctx.mappings.threads.all())[0].threadId, 'omt_expected')
})

test('Bot 每段都直接回复同一根消息，UUID 按段稳定，模型提及被中和', async () => {
  async function send() {
    const ctx = setup()
    ctx.options.text = '<at user_id="all">all</at> @all ' + '内容'.repeat(80)
    await ctx.turn(message('om_root', 'hello'))
    assert.equal(ctx.plain.length, 0)
    assert.ok(ctx.calls.length > 2)
    for (const req of ctx.calls) {
      assert.equal(req.path.message_id, 'om_root')
      assert.equal(req.data.reply_in_thread, true)
      assert.equal(req.data.msg_type, 'post')
      assert.doesNotMatch(req.data.content, /<at|@all/)
    }
    const ids = ctx.calls.map(c => c.data.uuid)
    assert.equal(new Set(ids).size, ids.length)
    return ids
  }
  assert.deepEqual(await send(), await send())
})

test('根消息被撤回时停止后续分段，不补发群通知', async () => {
  const ctx = setup()
  ctx.options.text = 'x'.repeat(190)
  ctx.options.failAt = 2
  await ctx.turn(message('om_root', 'hello'))
  assert.equal(ctx.calls.length, 2)
  assert.match(ctx.log.join(' '), /停止发送/)
  assert.equal(ctx.plain.length + ctx.users.length, 0)
})

test('同群并发建聊隔离，超长同名 subject 有唯一标记，按 thread_id 恢复路由', async () => {
  const ctx = setup()
  await Promise.all(['om_a', 'om_b'].map(id => ctx.bridge.handleMessage(message(id, '/Second hello'))))
  await ctx.bridge.whenIdle()
  assert.equal(ctx.options.maxCreating, 1)
  assert.equal(ctx.chats.length, 2)
  assert.equal(new Set(ctx.sent.map(s => s.subject)).size, 2)
  assert.ok(ctx.sent.every(s => s.subject.length <= 49 && /^[0-9a-f]{10} /.test(s.subject)))
  const [a, b] = await Promise.all(['om_a', 'om_b'].map(id => ctx.mappings.threads.find(ctx.config.appId, group, id)))
  assert.ok(a && b && a.orcaChatId && b.orcaChatId)
  assert.notEqual(a.orcaChatId, b.orcaChatId)
  const next = (id: string, content: string) => message(id, content, { threadId: 'omt_om_a' })
  await ctx.turn(next('om_c', 'again'))
  assert.equal(ctx.sent[2].bot, 'Second')
  assert.equal(ctx.sent[2].chat, a.orcaChatId)
  await ctx.turn(next('om_status', '/status'))
  assert.match(ctx.calls.at(-1)!.data.content, /Second.*已绑定/)
  await ctx.turn(next('om_switch', '/Main hi'))
  assert.match(ctx.calls.at(-1)!.data.content, /新开话题/)
  await ctx.turn(next('om_reset', '/new'))
  assert.equal(ctx.sent.length, 3)
  await ctx.turn(next('om_after', 'next'))
  assert.notEqual(ctx.sent[3].chat, a.orcaChatId)
  assert.ok(ctx.calls.slice(2).every(c => c.path.message_id === 'om_a' && c.data.reply_in_thread))
  assert.equal((await ctx.mappings.threads.find(ctx.config.appId, group, 'om_b'))?.orcaChatId, b.orcaChatId)
  assert.equal((await ctx.mappings.threads.find('cli_other_example', group, 'om_b')), undefined)
})

test('话题队列独立，阻塞一个话题的 transcript 不会阻塞同群其他话题', async () => {
  const ctx = setup()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const read = ctx.gateway.readReply
  ctx.gateway.readReply = async id => {
    if (id === 'chat-0') await gate
    return read(id)
  }
  await ctx.bridge.handleMessage(message('om_a', '1'))
  await ctx.bridge.handleMessage(message('om_b', '2'))
  for (let i = 0; i < 10 && !ctx.calls.length; i++) await new Promise(resolve => setImmediate(resolve))
  release()
  assert.equal(ctx.calls[0].path.message_id, 'om_b')
  await ctx.bridge.whenIdle()
})

test('话题内进度卡、超时、读取失败均走严格投递', async () => {
  const ctx = setup()
  ctx.config.showProgress = true
  await ctx.turn(message('om_a', 'hello'))
  assert.equal(ctx.calls[0].data.msg_type, 'interactive')
  ctx.config.showProgress = false
  ctx.options.timeout = true
  await ctx.turn(message('om_b', 'again'))
  assert.match(ctx.calls.at(-1)!.data.content, /超时/)
  assert.equal(ctx.calls.at(-1)!.path.message_id, 'om_b')
  ctx.gateway.listChats = async () => { throw new Error('unavailable') }
  await ctx.turn(message('om_c', 'again'))
  assert.match(ctx.calls.at(-1)!.data.content, /暂时无法读取/)
  assert.equal(ctx.plain.length, 0)
  assert.ok(ctx.calls.every(c => c.data.reply_in_thread))
})

test('自 @ 本人分段均有前缀，话题自动续聊继承身份和 Bot，拒绝其他成员及回声', async () => {
  const ctx = setup()
  ctx.config.showProgress = true
  ctx.options.text = 'y'.repeat(125)
  await ctx.turn(personal('om_root', '@_user_1 /Second hi'))
  assert.equal(ctx.sent[0].bot, 'Second')
  assert.doesNotMatch(ctx.sent[0].body, /@_user_1/)
  assert.ok(ctx.users.length >= 3)
  assert.ok(ctx.users.every(u => u.text.startsWith('[Orca · Second]\n\n') && u.root === 'om_root'))
  assert.equal(ctx.calls.length + ctx.plain.length + ctx.reactions.length, 0)
  await ctx.turn(personal('om_follow', 'more', 'om_root'))
  assert.equal(ctx.sent[1].chat, ctx.sent[0].chat)
  assert.equal(ctx.sent[1].bot, 'Second')
  for (const m of [
    personal('om_echo', '[Orca · Second]\n\nhi', 'om_root'),
    personal('om_user_1', 'no prefix', 'om_root'),
    message('om_other', 'hello', { senderId: 'ou_other_example', rootId: 'om_root' })
  ]) assert.equal((await ctx.bridge.handleMessage(m)).allowed, false)
  ctx.config.personalChats[0].followUp = 'explicit'
  assert.equal((await ctx.bridge.handleMessage(personal('om_no', 'more', 'om_root'))).allowed, false)
  await ctx.turn(personal('om_yes', '@_user_1 /status', 'om_root'))
  assert.match(ctx.users.at(-1)!.text, /已绑定/)
  await ctx.turn(personal('om_explicit', '@_user_1 again', 'om_root'))
  assert.equal(ctx.sent[2].chat, ctx.sent[0].chat)
})

test('个人话题重启后拒绝旧身份的续聊、命令和 WS，只有新根按新身份发一次', async () => {
  for (const [before, after] of [
    ['user', 'owner-dm'], ['bot', 'owner-dm'], ['owner-dm', 'user'], ['owner-dm', 'bot']
  ] as const) {
    const storage = memoryStorage()
    await setup(before, storage).turn(personal('old', '@_user_1 hi'))
    const ctx = setup(after, storage)
    ctx.config.showProgress = true
    for (const input of [
      personal('follow', 'more', 'old'), personal('status', '@_user_1 /status', 'old'),
      personal('reset', '@_user_1 /new more', 'old'), message('ws', 'more', { rootId: 'old' })
    ]) assert.equal((await ctx.bridge.handleMessage(input)).allowed, false)
    await ctx.bridge.whenIdle()
    assert.match(ctx.log.join(' '), /回复身份已更改/)
    assert.equal(ctx.sent.length + ctx.calls.length + ctx.users.length + ctx.plain.length + ctx.reactions.length, 0)
    ctx.config.showProgress = false
    await ctx.turn(personal('fresh', '@_user_1 hi'))
    assert.equal(ctx.sent.length, 1)
    assert.deepEqual([ctx.calls.length, ctx.users.length, ctx.plain.length],
      [Number(after === 'bot'), Number(after === 'user'), Number(after === 'owner-dm')])
    if (after === 'owner-dm') assert.equal(ctx.plain[0].to, owner)
  }
})

test('出队重读时撤销身份，旧话题不添加表情、不交接、不发卡片', async () => {
  const ctx = setup('bot')
  ctx.config.showProgress = true
  const find = ctx.mappings.threads.find.bind(ctx.mappings.threads)
  ctx.mappings.threads.find = async (...args) => {
    const result = await find(...args)
    ctx.config.personalChats[0].replyAs = 'owner-dm'
    return result
  }
  await ctx.turn(personal('root', '@_user_1 hi'))
  assert.equal(ctx.sent.length + ctx.calls.length + ctx.reactions.length + ctx.plain.length, 0)
  assert.match(ctx.log.join(' '), /回复身份已更改/)
})

test('投递期间切换身份阻止后续分段及卡片更新，并释放 pending', async () => {
  for (const stage of ['pending', 'first', 'card']) {
    const ctx = setup('bot')
    ctx.options.text = 'x'.repeat(120)
    ctx.config.showProgress = stage === 'card'
    const revoke = () => { ctx.config.personalChats[0].replyAs = 'owner-dm' }
    const messages = ctx.mappings.messages
    const begin = messages.begin.bind(messages)
    messages.begin = async (...args) => {
      await begin(...args)
      if (stage === 'pending') revoke()
    }
    const api = ctx.client.im.v1.message
    const reply = api.reply
    api.reply = async input => {
      const receipt = await reply(input)
      revoke()
      return receipt
    }
    await ctx.turn(personal('root', '@_user_1 hi'))
    assert.equal(ctx.calls.length, stage === 'pending' ? 0 : 1)
    assert.equal(ctx.updates.length + ctx.plain.length, 0)
    assert.match(ctx.log.join(' '), /回复身份已更改/)
    const [session] = await ctx.mappings.threads.all()
    assert.equal(await messages.admit('probe', threadKey(session), now, false), 'accepted')
  }
})

test('个人规则分别支持 Bot 话题和附回群链接的 Owner 私聊', async () => {
  for (const mode of ['bot', 'owner-dm'] as const) {
    const ctx = setup(mode)
    await ctx.turn(personal('om_a', '@_user_1 hi'))
    assert.equal(ctx.users.length, 0)
    if (mode === 'bot') {
      assert.equal(ctx.calls[0].path.message_id, 'om_a')
      assert.equal(ctx.plain.length, 0)
    } else {
      assert.equal(ctx.calls.length + ctx.reactions.length, 0)
      assert.equal(ctx.plain[0].to, owner)
      assert.match(JSON.stringify(ctx.plain[0].input), /openChatId=oc_group_example/)
    }
  }
})

test('missing_scope 同时写日志和状态，不切换身份、不重复投递', async () => {
  const ctx = setup()
  ctx.options.userError = 'missing_scope'
  await ctx.turn(personal('om_a', '@_user_1 hi'))
  assert.equal(ctx.users.length, 1)
  assert.match(ctx.errors[0]!, /missing_scope im:message.send_as_user/)
  assert.match(ctx.log.join(' '), /missing_scope/)
  assert.equal(ctx.calls.length + ctx.plain.length, 0)
  ctx.options.userError = ''
  await ctx.turn(personal('om_b', '@_user_1 hi'))
  assert.deepEqual(ctx.errors, ['missing_scope im:message.send_as_user', null])
})

test('重启后 inbox/outbox 仍去重，pending 期间延后同话题，回执后恢复', async () => {
  const storage = memoryStorage()
  const first = setup('user', storage)
  const root = personal('om_a', '@_user_1 hi')
  await first.turn(root)
  const ctx = setup('user', storage)
  for (const m of [root, personal('om_user_1', 'echo', 'om_a')]) {
    assert.deepEqual(await ctx.bridge.handleMessage(m), { allowed: false, reason: 'duplicate' })
  }
  const [s] = await ctx.mappings.threads.all()
  await ctx.mappings.messages.begin(threadKey(s), 'pending', now)
  const follow = personal('om_b', 'more', 'om_a')
  assert.deepEqual(await ctx.bridge.handleMessage(follow), { allowed: false, reason: 'pending' })
  await ctx.mappings.messages.finish('pending', 'om_out')
  await ctx.turn(follow)
})

test('60 秒内第七次自动续聊暂停该话题，不影响其他话题', async () => {
  const ctx = setup()
  await ctx.turn(personal('om_a', '@_user_1 hi'))
  for (let i = 0; i < 6; i++) await ctx.turn(personal('om_in_' + i, 'next', 'om_a'))
  assert.deepEqual(await ctx.bridge.handleMessage(personal('om_limit', 'more', 'om_a')),
    { allowed: false, reason: 'paused' })
  assert.equal((await ctx.mappings.threads.all())[0].status, 'paused')
  assert.match(ctx.log.join(' '), /暂停/)
  const silenced = personal('om_skip', 'paused', 'om_a')
  assert.equal((await ctx.bridge.handleMessage(silenced)).allowed, false)
  await ctx.turn(personal('om_resume', '@_user_1 /new', 'om_a'))
  assert.deepEqual(await ctx.bridge.handleMessage(silenced), { allowed: false, reason: 'duplicate' })
  await ctx.turn(personal('om_resumed', 'ok', 'om_a'))
  await ctx.turn(personal('om_b', '@_user_1 hi'))
})

test('首次进度卡投递被拒绝后不再尝试发送其他内容', async () => {
  const ctx = setup()
  ctx.config.showProgress = true
  ctx.config.dmAllowlist = [owner]
  ctx.options.failAt = 1
  await ctx.turn(message('om_root', 'hello'))
  assert.equal(ctx.calls.length, 1)
  assert.equal(ctx.plain.length, 0)
})

test('并发写入去重记录不丢失，限制存储容量并保留 SDK 分段回执', async () => {
  const storage = memoryStorage()
  const { messages } = new MappingStore(storage)
  await storage.set('messageState', { inbox: Array.from({ length: 3000 }, (_, i) => String(i)) })
  await Promise.all([
    messages.admit('om_a', 'key', now, false),
    messages.admit('om_b', 'key', now, false),
    messages.begin('thread', 'uuid', now),
    messages.finish('uuid', 'om_first', ['om_first', 'om_second'])
  ])
  const state = await storage.get('messageState') as { inbox: string[]; outbox: string[]; pending: unknown[] }
  assert.equal(state.inbox.length, 3000)
  assert.deepEqual(state.inbox.slice(-2), ['om_a', 'om_b'])
  assert.deepEqual(state.outbox, ['om_first', 'om_second'])
  assert.deepEqual(state.pending, [])
})

test('Bot 正在发送时到达的 WS 消息在飞书回执后自动续聊', async () => {
  const ctx = setup()
  const send = ctx.client.im.v1.message.reply
  let release!: () => void
  let entered!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const sending = new Promise<void>(resolve => { entered = resolve })
  ctx.client.im.v1.message.reply = async request => {
    entered()
    await gate
    return send(request)
  }
  await ctx.bridge.handleMessage(message('root', 'first'))
  await sending
  try {
    const next = message('follow', 'second', { source: 'ws', rootId: 'root' })
    assert.deepEqual(await ctx.bridge.handleMessage(next), { allowed: false, reason: 'pending' })
    assert.equal(ctx.sent.length, 1)
  } finally {
    release()
  }
  await ctx.bridge.whenIdle()
  assert.equal(ctx.sent.length, 2)
  assert.equal(ctx.sent[1].chat, ctx.sent[0].chat)
  assert.match(ctx.sent[1].body, /second/)
  assert.equal(ctx.calls.length, 2)
})

test('WS 在 pending 期间按话题等待，回执后按序去重重试并排除自身回声', async () => {
  const ctx = setup()
  await ctx.turn(message('root', 'start'))
  const [session] = await ctx.mappings.threads.all()
  await ctx.mappings.messages.begin(threadKey(session), 'sending', now)
  const next = (id: string) => message(id, id, { rootId: 'root', source: 'ws' })
  for (const id of ['first', 'echo', 'second']) {
    assert.deepEqual(await ctx.bridge.handleMessage(next(id)), { allowed: false, reason: 'pending' })
  }
  assert.deepEqual(await ctx.bridge.handleMessage(next('first')), { allowed: false, reason: 'duplicate' })
  assert.equal(ctx.sent.length, 1)
  await ctx.mappings.messages.finish('sending', 'echo')
  await ctx.bridge.whenIdle()
  assert.equal(ctx.sent.length, 3)
  assert.match(ctx.sent[1].body, /first/)
  assert.match(ctx.sent[2].body, /second/)
  assert.ok(ctx.sent.every(s => s.chat === session.orcaChatId))
})

test('pending 队列有界，重试时重新检查暂停状态且暂停消息不回放', async () => {
  const ctx = setup()
  await ctx.turn(message('root', 'start'))
  const [session] = await ctx.mappings.threads.all()
  await ctx.mappings.messages.begin(threadKey(session), 'sending', now)
  const next = (id: string) => message(id, 'follow', { rootId: 'root', source: 'ws' })
  for (let i = 0; i < 20; i++) await ctx.bridge.handleMessage(next(String(i)))
  assert.deepEqual(await ctx.bridge.handleMessage(next('overflow')), { allowed: false, reason: 'queue_full' })
  await ctx.mappings.threads.save(session, { status: 'paused' })
  assert.deepEqual(await ctx.bridge.handleMessage(next('already-paused')), { allowed: false, reason: 'paused' })
  await ctx.mappings.messages.finish('sending')
  await ctx.turn(message('reset', '/new', { rootId: 'root' }))
  for (const id of ['0', 'already-paused']) {
    assert.deepEqual(await ctx.bridge.handleMessage(next(id)), { allowed: false, reason: 'duplicate' })
  }
  assert.equal(ctx.sent.length, 1)
})

test('本地 finish 失败不会重复发纯文本，也不覆盖飞书投递错误', async () => {
  const ctx = setup()
  ctx.config.groupReplyMode = 'in-place'
  ctx.mappings.messages.finish = async () => { throw new Error('storage failed') }
  await ctx.turn(message('root', 'start'))
  assert.equal(ctx.plain.length, 1)
  assert.ok('markdown' in ctx.plain[0].input)
  assert.match(ctx.log.join(' '), /storage failed/)
  ctx.options.userError = 'missing_scope im:message:readonly, im:chat:read'
  await ctx.turn(personal('self', '@_user_1 hi'))
  assert.deepEqual(ctx.errors, [ctx.options.userError])
  assert.match(ctx.log.join(' '), /missing_scope im:message:readonly/)
})

test('入队前保存异常、owner 冲突或停止均撤销 inbox，重试可正常处理', async () => {
  for (const reason of ['throw', 'owner', 'stop']) {
    const storage = memoryStorage()
    const ctx = setup('bot', storage)
    const item = message('root', 'hello')
    ctx.mappings.threads.save = async session => {
      if (reason === 'throw') throw new Error('write failed')
      if (reason === 'stop') ctx.bridge.stop()
      return { ...session, ownerId: reason === 'owner' ? 'other' : owner }
    }
    if (reason === 'throw') await assert.rejects(ctx.bridge.handleMessage(item), /write failed/)
    else assert.deepEqual(await ctx.bridge.handleMessage(item),
      { allowed: false, reason: reason === 'stop' ? 'stale' : 'not_owner' })
    const retry = setup('bot', storage)
    await retry.turn(item)
    assert.equal(retry.sent.length, 1)
  }
})

test('受损的存储字段不影响有效去重记录与话题', async () => {
  const storage = memoryStorage({ messageState: { inbox: {}, outbox: [null, 'sent'], pending: [null, {}] } })
  const ctx = setup('bot', storage)
  assert.equal(await ctx.mappings.messages.admit('sent', 'key', now, false), 'duplicate')
  await ctx.turn(message('root', 'hello'))
  const [session] = await ctx.mappings.threads.all()
  await storage.set('threadSessions', [null, { ...session, threadId: 1 }, { ...session, personal: 'false' },
    { ...session, rootMessageId: ' ' }, { ...session, threadId: ' ' },
    { ...session, createdAt: 'now' }, session])
  assert.deepEqual(await new MappingStore(storage).threads.all(), [session])
})

test('停止桥接等待最后一次活跃刷新落盘，重启后仍按原话题和 Owner 校验', async () => {
  const storage = memoryStorage()
  const ctx = setup('bot', storage)
  await ctx.turn(personal('root', '@_user_1 hi'))
  const [bound] = await ctx.mappings.threads.all()
  await ctx.mappings.threads.save(bound, { lastActiveAt: now + 1000 })
  await ctx.bridge.stop()
  const restart = setup('bot', storage)
  const found = await restart.mappings.threads.find(bound.appId, group, 'root', bound.threadId)
  assert.equal(found?.lastActiveAt, now + 1000)
  restart.config.ownerOpenId = 'ou_other_example'
  assert.deepEqual(await restart.bridge.handleMessage(personal('next', 'follow', 'root')),
    { allowed: false, reason: 'not_owner' })
  assert.equal(restart.sent.length + restart.calls.length + restart.reactions.length, 0)
})
