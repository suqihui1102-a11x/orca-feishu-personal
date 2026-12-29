import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeConfig, type PersonalChatRule } from '../src/config'
import type { IncomingMessage } from '../src/incoming'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeCli, LarkCli, resolveLarkCli } from '../src/lark-cli'
import { MappingStore } from '../src/mapping'
import { personalTrigger } from '../src/policy'
import { UserPollSource } from '../src/user-poller'
import { memoryStorage } from './helpers'

const owner = 'ou_owner_example'
const rule: PersonalChatRule = {
  chatId: 'oc_group_example', chatType: 'group', replyAs: 'user', followUp: 'owner'
}
const config = normalizeConfig({ ownerOpenId: owner, personalSelfAtEnabled: true, personalChats: [rule] })
const row: IncomingMessage = {
  messageId: 'om_root', senderId: owner, senderType: 'user', source: 'user', chatId: rule.chatId,
  chatType: 'group', content: '@_user_1 /Bot hello @_user_2', mentionedBot: false, rawContentType: 'text',
  mentions: [{ key: '@_user_1', openId: owner }, { key: '@_user_2', openId: 'ou_other_example' }]
}

test('个人规则默认关闭、轮询间隔限制、过滤无效规则、保留前缀边界', () => {
  assert.equal(normalizeConfig({ personalSelfAtEnabled: 'true' }).personalSelfAtEnabled, false)
  for (const [value, expected] of [[0, 5], [121, 120], [8.9, 8], [NaN, 8]]) {
    assert.equal(normalizeConfig({ personalPollIntervalSec: value }).personalPollIntervalSec, expected)
  }
  const saved = normalizeConfig({ groupReplyMode: 'thread', personalChats: [
    null, { ...rule, chatId: 'invalid' }, { ...rule, followUp: 'bad' }, { ...rule, replyAs: 'other' },
    { ...rule, followUp: undefined }, rule, { ...rule, chatId: 'oc_dm_example', chatType: 'p2p', p2pPrefix: '/orca ' }
  ] })
  assert.equal(saved.groupReplyMode, 'thread')
  assert.deepEqual(saved.personalChats[0], rule)
  assert.equal(saved.personalChats.length, 2)
  assert.equal(saved.personalChats[1].p2pPrefix, '/orca ')
})

test('只认本人结构化提及，只去掉自己的 token，拒绝伪造名字、其他人和机器人', () => {
  assert.deepEqual(personalTrigger(row, config, rule, false), { content: '/Bot hello @_user_2', automatic: false })
  for (const patch of [
    { senderType: 'bot' }, { senderType: undefined }, { senderId: 'ou_other_example' },
    { chatId: 'oc_other_example' }, { mentions: [] }, { mentions: [{ key: '@_user_1', openId: 'ou_other_example' }] }
  ]) assert.equal(personalTrigger({ ...row, ...patch }, config, rule, false), null)
  assert.equal(personalTrigger({ ...row, content: '<at id="ou_owner_example">Owner</at> /status' },
    config, rule, false)?.content, '/status')
  const dm = { ...rule, p2pPrefix: '/orca ', chatType: 'p2p' as const }
  const m = { ...row, mentions: [], content: '/orca /new' }
  assert.equal(personalTrigger(m, config, { ...rule, p2pPrefix: '/orca ' }, false), null)
  assert.equal(personalTrigger({ ...m, chatType: 'p2p' }, config, dm, false)?.content, '/new')
  assert.equal(personalTrigger({ ...m, chatType: 'p2p', content: '/orca2' }, config, dm, false), null)
})

test('CLI 只解析用户成功信封，错误不透出原始正文或凭据', () => {
  assert.deepEqual(decodeCli('{"ok":true,"identity":"user","data":{"messages":[]}}', false), { messages: [] })
  assert.throws(() => decodeCli('{"ok":true,"identity":"bot","data":{}}', false))
  for (const [error, reason] of [
    [{ subtype: 'missing_scope', missing_scopes: ['im:message.send_as_user'] }, 'missing_scope im:message.send_as_user'],
    [{ code: 429 }, 'rate_limit'], [{ subtype: 'invalid_markdown' }, 'invalid_markdown']
  ] as const) {
    assert.throws(() => decodeCli(JSON.stringify({ ok: false, error: { ...error, message: 'private' } }), true),
      { message: reason })
  }
})

test('CLI 用户回复正文走 stdin，只有明确的 Markdown 拒绝能重试纯文本', async () => {
  for (const error of ['invalid_markdown', 'missing_scope', 'deleted root', 'timeout']) {
    const calls: string[][] = []
    const cli = new LarkCli(async (args, text) => {
      calls.push(args)
      assert.equal(text, 'private payload')
      if (calls.length === 1) throw new Error(error)
      return { message_id: 'om_reply', thread_id: 'omt_thread' }
    })
    if (error === 'invalid_markdown') {
      assert.deepEqual(await cli.reply('om_root', 'uuid', 'private payload'),
        { messageId: 'om_reply', threadId: 'omt_thread' })
      assert.equal(calls.length, 2)
    } else {
      await assert.rejects(cli.reply('om_root', 'uuid', 'private payload'), { message: error })
      assert.equal(calls.length, 1)
    }
    calls.forEach((args, i) => assert.deepEqual(args, ['im', '+messages-reply', '--as', 'user',
      '--message-id', 'om_root', '--reply-in-thread', '--idempotency-key', 'uuid',
      i ? '--text' : '--markdown', '-', '--format', 'json']))
  }
})

test('CLI 列表按页拉取，拒绝撤回和错误会话，话题倒序转正序，引用按 ID 获取', async () => {
  const calls: string[][] = []
  const now = Date.now()
  const item = { message_id: 'om_root', sender: { id: owner, sender_type: 'user' }, msg_type: 'text',
    create_time: new Date(now).toISOString(), content: '@_user_1 help', mentions: [{ id: owner, key: '@_user_1' }] }
  const cli = new LarkCli(async args => {
    calls.push(args)
    if (args.includes('--page-token')) return { messages: [{ ...item, message_id: 'om_next' }] }
    return { messages: [item, { ...item, deleted: true }, { ...item, chat_id: 'oc_other_example' }],
      page_token: 'cursor', has_more: true }
  })
  const list = await cli.list(rule, now)
  assert.deepEqual(list.map(i => i.messageId), ['om_root', 'om_next'])
  assert.equal(personalTrigger(list[0], config, rule, false)?.content, 'help')
  assert.deepEqual(calls[0], ['im', '+chat-messages-list', '--as', 'user', '--chat-id', rule.chatId,
    '--start', new Date(now).toISOString(), '--order', 'asc', '--page-size', '50', '--no-reactions', '--format', 'json'])
  assert.deepEqual((await cli.list(rule, now, 'omt_example')).map(m => m.messageId), ['om_next', 'om_root'])
  assert.deepEqual(calls[2], ['im', '+threads-messages-list', '--as', 'user', '--thread', 'omt_example',
    '--order', 'desc', '--page-size', '30', '--no-reactions', '--format', 'json'])
  assert.equal((await cli.fetchRawMessage('om_root'))[0].message_id, 'om_root')
  assert.ok(calls[4].includes('+messages-mget'))
})

test('轮询首次无历史、重叠 90 秒、重启最多回补 5 分钟，空闲与限流退避', async () => {
  const storage = memoryStorage()
  const start = Date.now()
  let now = start
  const starts: number[] = []
  const accepted: string[] = []
  const errors: (string | null)[] = []
  let throttled = false
  const create = () => new UserPollSource({
    config, storage, now: () => now, threads: new MappingStore(storage).threads, botOpenId: () => undefined,
    status: error => errors.push(error),
    accept: async m => { accepted.push(m.messageId); return { allowed: false, reason: 'no_mention' } },
    cli: { async list(_, since) {
      starts.push(since)
      if (throttled) throw new Error('rate_limit')
      return [{ ...row, createTime: start - 1 }]
    } }
  })
  const poller = create()
  assert.equal(await poller.poll(), 8000)
  now += 120_000
  await poller.poll()
  now += 8000
  assert.equal(await poller.poll(), 25_000)
  assert.deepEqual(starts, [start, start, start + 30_000])
  assert.deepEqual(accepted, [])
  now += 900_000
  const restarted = create()
  await restarted.poll()
  assert.equal(starts.at(-1), now - 300_000)
  throttled = true
  assert.equal(await restarted.poll(), 30_000)
  assert.equal(await restarted.poll(), 60_000)
  assert.equal(errors.at(-1), 'rate_limit')
  throttled = false
  assert.equal(await restarted.poll(), 25_000)
  assert.equal(errors.at(-1), null)
})

test('CLI 解码和首次 seed 拒绝非法路由 ID，缺少可选字段的行仍可入库', async () => {
  const now = Date.now()
  const good = { message_id: 'ok', create_time: now, msg_type: 'text' }
  const invalid = ['message_id', 'root_id', 'thread_id'].flatMap(field =>
    [0, false, {}, 17, '', ' \t '].map(value => ({ ...good, [field]: value })))
  const cli = new LarkCli(async () => decodeCli(JSON.stringify({
    ok: true, identity: 'user', data: { messages: [...invalid, good] }
  }), false))
  assert.deepEqual((await cli.list(rule, now)).map(m => m.messageId), ['ok'])
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  const drops: string[] = []
  const poller = new UserPollSource({
    config, storage, threads: store.threads, cli, now: () => now, botOpenId: () => undefined,
    status: error => assert.equal(error, null), accept: async () => assert.fail(),
    logDrop: reason => drops.push(reason), seed: ids => store.messages.seed(ids)
  })
  await poller.poll()
  assert.deepEqual(await storage.get('messageState'), { inbox: ['ok'], outbox: [], pending: [] })
  assert.deepEqual(drops, invalid.map(() => 'invalid_route'))
})

test('轮询在 seed 和话题补全前校验 ID，拒绝日志只有分类，保留合法缺字段消息', async () => {
  const now = Date.now()
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  await store.threads.save({
    appId: config.appId, chatId: rule.chatId, createdAt: now, lastActiveAt: now,
    ownerId: owner, personal: true, status: 'active', rootMessageId: 'om_a',
    threadId: 'omt_a', orcaChatId: 'chat-a', botName: 'Bot', replyAs: 'user'
  })
  const accepted: string[] = []
  const drops: string[] = []
  const poller = new UserPollSource({
    config, storage, threads: store.threads, now: () => now, botOpenId: () => undefined,
    status: error => assert.equal(error, null), logDrop: reason => drops.push(reason),
    seed: ids => store.messages.seed(ids),
    cli: { async list(_, __, thread) {
      const good = { ...row, createTime: now }
      if (!thread) return [{ ...good, messageId: 17 as unknown as string }, good]
      return [{ ...good, rootId: 0 as unknown as string }, { ...good, threadId: false as unknown as string },
        { ...good, threadId: 'omt_other' }, { ...good, messageId: 'rejected' }, good]
    } },
    accept: async m => {
      if (m.messageId === 'rejected') return { allowed: false, reason: 'invalid_route' }
      accepted.push(m.rootId + '/' + m.threadId)
      return { allowed: true }
    }
  })
  await poller.poll()
  assert.deepEqual(await storage.get('messageState'), { inbox: [row.messageId], outbox: [], pending: [] })
  assert.deepEqual(accepted, ['om_a/omt_a'])
  assert.deepEqual(drops, ['invalid_route', 'invalid_route', 'invalid_route', 'route_conflict', 'invalid_route'])
})

test('轮询不吞掉 accept 的存储错误或限流，即使错误文本与绑定冲突相同', async () => {
  for (const reason of ['查询时话题与根消息绑定冲突，已拒绝处理', 'rate_limit']) {
    const storage = memoryStorage()
    const start = Date.now()
    let now = start
    const errors: (string | null)[] = []
    const poller = new UserPollSource({
      config, storage, threads: new MappingStore(storage).threads, now: () => now, botOpenId: () => undefined,
      status: error => errors.push(error), seed: async () => {},
      cli: { async list() { return [{ ...row, createTime: now }] } },
      accept: async () => { throw new Error(reason) }
    })
    await poller.poll()
    now += 8000
    assert.equal(await poller.poll(), reason === 'rate_limit' ? 30_000 : 8000)
    assert.deepEqual(errors, [null, reason])
    assert.deepEqual(Object.values(await storage.get('personalCursors') as Record<string, unknown>),
      [{ start, at: start }])
  }
})

test('轮询并发最多两路，只取白名单内最近 24 小时的 20 个活跃话题，跳过根冲突消息', async () => {
  const storage = memoryStorage()
  const { threads } = new MappingStore(storage)
  const now = Date.now()
  for (let i = 0; i < 23; i++) await threads.save({
    appId: config.appId, chatId: i === 0 ? 'oc_other_example' : rule.chatId,
    createdAt: now - 1000, lastActiveAt: i === 1 ? now - 90_000_000 : now - i,
    ownerId: owner, personal: true, status: 'active', rootMessageId: 'om_' + i,
    threadId: 'omt_' + i, orcaChatId: 'chat-' + i, botName: 'Bot', replyAs: 'user'
  })
  const [latest] = await threads.all()
  for (let i = 0; i < 20; i++) await threads.save({
    ...latest, rootMessageId: 'private_' + i, threadId: 'private_thread_' + i, replyAs: 'owner-dm', lastActiveAt: now
  })
  // 最近的旧 Bot 身份不能占用当前本人身份的 20 个名额。
  for (let i = 0; i < 20; i++) await threads.save({
    ...latest, chatId: rule.chatId, rootMessageId: 'old_' + i, threadId: 'old_thread_' + i,
    replyAs: 'bot', lastActiveAt: now
  })
  let current = 0
  let max = 0
  const accepted: string[] = []
  const drops: string[] = []
  const poller = new UserPollSource({
    config, storage, threads, now: () => now, botOpenId: () => undefined, status: () => {},
    logDrop: reason => drops.push(reason),
    accept: async m => { accepted.push(m.rootId!); return { allowed: true } },
    cli: { async list(_, __, thread) {
      max = Math.max(max, ++current)
      await new Promise(resolve => setImmediate(resolve))
      current--
      return thread ? [
        { ...row, createTime: now, rootId: 'om_conflict', messageId: 'om_wrong_root' },
        { ...row, createTime: now, threadId: thread }
      ] : []
    } }
  })
  await poller.poll()
  assert.equal(max, 2)
  assert.deepEqual(drops, Array(20).fill('route_conflict'))
  assert.deepEqual(accepted, Array.from({ length: 20 }, (_, i) => 'om_' + (i + 2)))
})

test('CLI 分钟级时间不漏同分钟消息、支持 reply_to、话题 not_found 静默返回空列表，且支持换行 @名称 剥离', async () => {
  const minute = new Date(2026, 11, 15, 14, 42, 0, 0)
  const since = minute.getTime() + 30_000
  const cli = new LarkCli(async args => {
    if (args.includes('+threads-messages-list')) throw new Error('not_found')
    return {
      messages: [
        { message_id: 'om_prev', sender: { id: owner, sender_type: 'user' }, msg_type: 'text',
          create_time: '2026-12-15 14:41', content: '@Owner old', mentions: [{ id: owner, key: '@_user_1', name: 'Owner' }] },
        { message_id: 'om_same', sender: { id: owner, sender_type: 'user' }, msg_type: 'text',
          create_time: '2026-12-15 14:42', reply_to: 'om_quoted', content: '@Owner\n/Bot check',
          mentions: [{ id: owner, key: '@_user_1', name: 'Owner' }] }
      ]
    }
  })
  const list = await cli.list(rule, since)
  assert.deepEqual(list.map(m => m.messageId), ['om_same'])
  assert.equal(list[0].parentId, 'om_quoted')
  assert.ok((list[0].createTime ?? 0) >= since)
  assert.deepEqual(personalTrigger(list[0], config, rule, false), { content: '/Bot check', automatic: false })
  assert.deepEqual(await cli.list(rule, since, 'omt_missing'), [])
  assert.throws(() => decodeCli(JSON.stringify({ ok: false, error: { subtype: 'not_found' } }), true),
    { message: 'not_found' })
})

test('轮询首次 seed 压制同分钟历史消息，并跳过 owner-dm 及无 threadId 的会话话题轮询', async () => {
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  const now = Date.now()
  await store.threads.save({
    appId: config.appId, chatId: rule.chatId, createdAt: now - 1000, lastActiveAt: now - 1000,
    ownerId: owner, personal: true, status: 'active', rootMessageId: 'om_dm_only',
    orcaChatId: 'chat-dm', botName: 'Bot', replyAs: 'owner-dm'
  })
  await store.threads.save({
    appId: config.appId, chatId: rule.chatId, createdAt: now - 1000, lastActiveAt: now - 1000,
    ownerId: owner, personal: true, status: 'active', rootMessageId: 'om_no_thread',
    orcaChatId: 'chat-nt', botName: 'Bot', replyAs: 'bot'
  })
  const polledThreads: Array<string | undefined> = []
  const accepted: string[] = []
  let pollCount = 0
  const poller = new UserPollSource({
    config, storage, threads: store.threads, now: () => now, botOpenId: () => undefined, status: () => {},
    seed: ids => store.messages.seed(ids),
    accept: async m => {
      const state = await store.messages.admit(m.messageId, rule.chatId, now, false)
      if (state !== 'accepted') return { allowed: false, reason: 'duplicate' }
      accepted.push(m.messageId)
      return { allowed: true }
    },
    cli: { async list(_, __, thread) {
      polledThreads.push(thread)
      if (thread) return []
      pollCount++
      return pollCount === 1
        ? [{ ...row, messageId: 'om_hist', createTime: now }]
        : [{ ...row, messageId: 'om_hist', createTime: now }, { ...row, messageId: 'om_fresh', createTime: now }]
    } }
  })
  await poller.poll()
  await poller.poll()
  assert.deepEqual(polledThreads, [undefined, undefined])
  assert.deepEqual(accepted, ['om_fresh'])
})

test('首次列表或 seed 失败不会推进游标，重试仍从首次列表开始', async () => {
  for (const failAt of ['list', 'seed']) {
    const storage = memoryStorage()
    const starts: number[] = []
    const now = Date.now()
    const poller = new UserPollSource({
      config, storage, now: () => now, threads: new MappingStore(storage).threads,
      botOpenId: () => undefined, status() {}, accept: async () => assert.fail(),
      cli: { async list(_, since) {
        starts.push(since)
        if (failAt === 'list' && starts.length === 1) throw new Error('list')
        return []
      } },
      async seed() { if (failAt === 'seed' && starts.length === 1) throw new Error('seed') }
    })
    await poller.poll()
    assert.equal(await storage.get('personalCursors'), null)
    await poller.poll()
    assert.deepEqual(starts, [now - 120_000, now - 120_000])
    assert.ok(await storage.get('personalCursors'))
  }
})

test('重复 start 只启动一次，列表和 seed 期间 stop 均不写游标', async () => {
  for (const stage of ['list', 'seed']) {
    const storage = memoryStorage()
    let lists = 0
    let seeds = 0
    const poller = new UserPollSource({
      config, storage, threads: new MappingStore(storage).threads, botOpenId: () => undefined,
      status: () => assert.fail(), accept: async () => assert.fail(),
      cli: { async list() { lists++; if (stage === 'list') poller.stop(); return [] } },
      async seed() { seeds++; poller.stop() }
    })
    poller.start()
    poller.start()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(lists, 1)
    assert.equal(seeds, stage === 'list' ? 0 : 1)
    assert.equal(await storage.get('personalCursors'), null)
  }
})

test('首次只 seed 边界之前和同分钟已有 ID，保留精确时间晚于启动的消息', async () => {
  const storage = memoryStorage()
  const now = new Date(2026, 11, 15, 14, 42, 30).getTime()
  const cli = new LarkCli(async () => ({
    messages: [now - 1, now, now + 1, '2026-12-15 14:42', '2026-12-15 14:43', '', '   ']
      .map((create_time, index) => ({ message_id: String(index), msg_type: 'text', create_time }))
  }))
  const ids: string[] = []
  const poller = new UserPollSource({
    config, storage, now: () => now, threads: new MappingStore(storage).threads, cli,
    botOpenId: () => undefined, status() {}, accept: async () => assert.fail(),
    async seed(values) { ids.push(...values) }
  })
  await poller.poll()
  assert.deepEqual(ids, ['0', '1', '3'])
  assert.equal((await cli.list(rule, 0)).length, 5)
})

test('mget 保留合并转发的子项和时间，普通单条引用排除无关行', async () => {
  const parent = { message_id: 'root', msg_type: 'merge_forward', create_time: 123 }
  const child = { message_id: 'child', msg_type: 'text', upper_message_id: 'root', create_time: 124, content: 'hello' }
  const cli = new LarkCli(async () => ({ messages: [parent, child] }))
  const items = await cli.fetchRawMessage('root')
  assert.deepEqual(items.map(m => [m.message_id, m.upper_message_id, m.create_time]),
    [['root', undefined, 123], ['child', 'root', 124]])
  assert.deepEqual((await cli.fetchRawMessage('child')).map(m => m.message_id), ['child'])
})

test('只绕过官方 shim，缓存命中后原生程序消失可回退，已执行失败绝不重放', {
  skip: process.platform === 'win32'
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lark-fake-'))
  const path = process.env.PATH
  try {
    process.env.PATH = dir
    const pkg = join(dir, '@larksuite', 'cli')
    mkdirSync(join(pkg, 'scripts'), { recursive: true })
    mkdirSync(join(pkg, 'bin'))
    const entry = join(dir, 'lark-cli')
    const shim = join(pkg, 'scripts', 'run.js')
    const native = join(pkg, 'bin', 'lark-cli')
    const stub = (name: string) => `#!/bin/sh\necho '{"ok":true,"identity":"user","data":{"messages":[{"message_id":"${name}","create_time":123,"msg_type":"text"}]}}'\n`
    writeFileSync(shim, stub('shim'), { mode: 0o700 })
    symlinkSync(shim, entry)
    assert.equal(resolveLarkCli(dir), 'lark-cli')
    writeFileSync(native, stub('native'), { mode: 0o700 })
    const cli = new LarkCli()
    assert.equal((await cli.list(rule, 0))[0].messageId, 'native')
    writeFileSync(native, '#!/bin/sh\nexit 1\n')
    await assert.rejects(cli.list(rule, 0), /有效 JSON/)
    rmSync(native)
    assert.equal((await cli.list(rule, 0))[0].messageId, 'shim')
  } finally {
    if (path === undefined) delete process.env.PATH
    else process.env.PATH = path
    rmSync(dir, { recursive: true, force: true })
  }
})

test('话题按活跃时间分级，冷话题独立回补且 pending 下一轮重试，空页不重复写游标', async t => {
  const start = Date.now()
  let now = start
  const storage = memoryStorage()
  const { threads } = new MappingStore(storage)
  for (const [id, age] of [['hot', 1], ['warm', 350_000], ['cold', 4_000_000]] as const) {
    await threads.save({
      appId: config.appId, chatId: rule.chatId, ownerId: owner, personal: true, status: 'active',
      rootMessageId: 'om_' + id, threadId: id, orcaChatId: 'chat-' + id, botName: 'Bot',
      replyAs: 'user', createdAt: start - 5_000_000, lastActiveAt: start - age
    })
  }
  const writes = t.mock.method(storage, 'set')
  const reads = t.mock.method(storage, 'get')
  const calls: string[] = []
  const accepted: string[] = []
  const poller = new UserPollSource({
    config, storage, threads, now: () => now, botOpenId: () => undefined,
    status: e => assert.equal(e, null),
    async accept(message) {
      accepted.push(message.messageId)
      return accepted.length === 1 ? { allowed: false, reason: 'pending' } : { allowed: true }
    },
    cli: { async list(_, since, thread) {
      calls.push(thread ?? 'main')
      if (thread === 'cold' && now >= start + 120_000) {
        assert.equal(since, start)
        return [{ ...row, createTime: start + 2000 }]
      }
      return []
    } }
  })
  for (const offset of [0, 8000, 32_000, 120_000, 128_000]) {
    now = start + offset
    await poller.poll()
  }
  assert.deepEqual(calls, ['main', 'hot', 'warm', 'cold', 'main', 'hot', 'main', 'hot', 'warm',
    'main', 'hot', 'warm', 'cold', 'main', 'hot', 'cold'])
  assert.deepEqual(accepted, [row.messageId, row.messageId])
  assert.equal(writes.mock.callCount(), 1)
  assert.equal(reads.mock.callCount(), 1)
})

test('主列表与话题列表延迟 25–50 秒才可见时均能回补，重叠页不重复处理', async () => {
  const start = Date.now()
  let now = start
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  await store.threads.save({
    appId: config.appId, chatId: rule.chatId, ownerId: owner, personal: true, status: 'active',
    rootMessageId: 'root', threadId: 'thread', orcaChatId: 'chat', botName: 'Bot',
    replyAs: 'user', createdAt: start, lastActiveAt: start
  })
  const received: string[] = []
  const poller = new UserPollSource({
    config, storage, threads: store.threads, now: () => now, botOpenId: () => undefined,
    status: error => assert.equal(error, null),
    async accept(message) {
      const result = await store.messages.admit(message.messageId, 'key', now, false)
      if (result !== 'accepted') return { allowed: false, reason: 'duplicate' }
      received.push(message.messageId)
      return { allowed: true }
    },
    cli: { async list(_, since, thread) {
      const created = start + 1000
      if (now - created < (thread ? 50_000 : 25_000) || created < since) return []
      return [{ ...row, messageId: thread ? 'delayed-thread' : 'delayed-chat', createTime: created }]
    } }
  })
  for (const offset of [0, 20_000, 26_000, 45_000, 51_000, 70_000]) {
    now = start + offset
    await poller.poll()
  }
  assert.deepEqual(received, ['delayed-chat', 'delayed-thread'])
})
