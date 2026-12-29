import test from 'node:test'
import assert from 'node:assert/strict'
import { MappingStore, MAX_MAPPINGS } from '../src/mapping'
import { memoryStorage } from './helpers'

test('a mapping survives store round-trips', async () => {
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  assert.equal(await store.get('oc_a'), null)
  await store.set('oc_a', 'chat-1', 100)
  assert.deepEqual(await store.get('oc_a'), { orcaChatId: 'chat-1', updatedAt: 100 })

  const second = new MappingStore(storage)
  assert.deepEqual(await second.get('oc_a'), { orcaChatId: 'chat-1', updatedAt: 100 })
})

test('remove deletes only the named chat', async () => {
  const store = new MappingStore(memoryStorage())
  await store.set('oc_a', 'chat-1', 1)
  await store.set('oc_b', 'chat-2', 2)
  await store.remove('oc_a')
  assert.equal(await store.get('oc_a'), null)
  assert.deepEqual(await store.get('oc_b'), { orcaChatId: 'chat-2', updatedAt: 2 })
})

test('damaged stored values are ignored instead of crashing', async () => {
  const storage = memoryStorage({
    mappings: {
      good: { orcaChatId: 'chat-1', updatedAt: 5 },
      bad: { orcaChatId: 42 },
      alsoBad: 'nope'
    }
  })
  const store = new MappingStore(storage)
  assert.deepEqual(await store.get('good'), { orcaChatId: 'chat-1', updatedAt: 5 })
  assert.equal(await store.get('bad'), null)
  assert.equal(await store.get('alsoBad'), null)
})

test('the store stays bounded', async () => {
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  for (let index = 0; index <= MAX_MAPPINGS; index += 1) {
    await store.set(`oc_${index}`, `chat-${index}`, index)
  }
  const all = await store.load()
  assert.equal(Object.keys(all).length, MAX_MAPPINGS)
  assert.equal(await store.get('oc_0'), null)
  assert.ok(await store.get(`oc_${MAX_MAPPINGS}`))
})

const session = {
  appId: 'app', chatId: 'group', rootMessageId: 'root', threadId: 'thread',
  ownerId: 'owner', personal: false, status: 'active', botName: 'bot',
  replyAs: 'bot', orcaChatId: null, createdAt: 1, lastActiveAt: 1
} as const

test('预读一次后命中索引，快照不可反向修改；活跃刷新合并，绑定与暂停立刻落盘', async t => {
  const storage = memoryStorage()
  const gets = t.mock.method(storage, 'get')
  const sets = t.mock.method(storage, 'set')
  const store = new MappingStore(storage)
  await store.warm()
  await store.threads.save(session)
  await store.set('dm', 'chat')
  await store.messages.admit('id', 'key', 1, false)
  const before = sets.mock.callCount()
  for (let n = 2; n <= 11; n++) {
    const found = await store.threads.find('app', 'group', undefined, 'thread')
    assert.equal(found!.ownerId, 'owner')
    found!.ownerId = 'other'
    assert.equal(await store.threads.find('other', 'group', 'root'), undefined)
    const dm = await store.get('dm')
    assert.equal(dm!.orcaChatId, 'chat')
    dm!.orcaChatId = 'other'
    await store.threads.save(session, { lastActiveAt: n, threadId: 'thread' })
    assert.equal(await store.messages.admit('id', 'key', n, false), 'duplicate')
  }
  assert.equal(gets.mock.callCount(), 3)
  assert.equal(sets.mock.callCount(), before)
  assert.equal((await store.threads.find('app', 'group', 'root'))!.lastActiveAt, 11)
  await store.threads.flush()
  assert.equal(sets.mock.callCount(), before + 1)
  await store.threads.save(session, { lastActiveAt: 12 })
  await store.threads.save(session, { status: 'paused', orcaChatId: 'bound' })
  await store.threads.flush()
  assert.equal(sets.mock.callCount(), before + 2)
  assert.deepEqual(storage.data.get('threadSessions'), [{ ...session, status: 'paused', orcaChatId: 'bound', lastActiveAt: 12 }])
})

test('写失败后回读实际落盘结果，失败的 inbox、绑定和映射不污染索引', async () => {
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  const set = storage.set
  storage.set = async () => { throw new Error('not written') }
  await assert.rejects(store.messages.admit('m', 'k', 1, true), /not written/)
  await assert.rejects(store.threads.save(session), /not written/)
  await assert.rejects(store.set('dm', 'stale'), /not written/)
  storage.set = set
  assert.equal(await store.messages.admit('m', 'k', 1, true), 'accepted')
  assert.equal(await store.threads.find('app', 'group', 'root'), undefined)
  assert.equal(await store.get('dm'), null)
  storage.set = async (key, data) => { await set(key, data); throw new Error('unknown') }
  await assert.rejects(store.messages.begin('k', 'uuid', 1), /unknown/)
  assert.equal(await store.messages.admit('next', 'k', 2, false), 'pending')
  await assert.rejects(store.messages.finish('uuid', 'echo'), /unknown/)
  assert.equal(await store.messages.admit('echo', 'k', 3, false), 'duplicate')
})

test('并发双卡反序回执时，两份 outbox 都落盘才重放 WS 入站', async () => {
  const storage = memoryStorage()
  const { messages } = new MappingStore(storage)
  await Promise.all([messages.begin('key', 'a', 1), messages.begin('key', 'b', 2)])
  const seen: unknown[] = []
  assert.equal(await messages.admit('next', 'key', 3, false, async () => {
    seen.push(storage.data.get('messageState'))
  }), 'pending')
  await messages.finish('b', 'private')
  assert.deepEqual(seen, [])
  assert.equal(await messages.admit('echo', 'key', 4, false), 'pending')
  await messages.finish('a', 'group', ['part'])
  assert.deepEqual(seen, [{ inbox: [], pending: [], outbox: ['private', 'group', 'part'] }])
})

test('身份切换在串行队列里先刷脏数据再重载，旧身份的内存状态不复用', async () => {
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  await store.threads.save(session)
  await store.threads.save(session, { lastActiveAt: 4 })
  await store.set('dm', 'old')
  for (let i = 0; i < 6; i++) await store.messages.admit(String(i), 'key', 1, true)
  await store.reset()
  assert.deepEqual(storage.data.get('threadSessions'), [{ ...session, lastActiveAt: 4 }])
  storage.data.clear()
  await store.warm()
  assert.equal(await store.get('dm'), null)
  assert.equal(await store.threads.find('app', 'group', 'root'), undefined)
  assert.equal(await store.messages.admit('1', 'key', 2, true), 'accepted')
})

test('强写阻塞时不放行 admit、begin 或 finish，失败的定时刷新可在关闭时重试', async () => {
  const storage = memoryStorage()
  const store = new MappingStore(storage)
  const set = storage.set
  for (const action of [
    () => store.messages.admit('id', 'key', 1, false),
    () => store.messages.begin('key', 'uuid', 2),
    () => store.messages.finish('uuid', 'echo')
  ]) {
    let release!: () => void
    const blocked = new Promise<void>(resolve => { release = resolve })
    storage.set = async (key, value) => { await blocked; await set(key, value) }
    let settled = false
    const change = action().then(() => { settled = true })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(settled, false)
    release()
    await change
  }
  assert.deepEqual(storage.data.get('messageState'), { inbox: ['id'], pending: [], outbox: ['echo'] })
  await store.threads.save(session)
  await store.threads.save(session, { lastActiveAt: 8 })
  storage.set = async () => { throw new Error('transient') }
  await assert.rejects(store.threads.flush(), /transient/)
  storage.set = set
  await store.threads.flush()
  assert.deepEqual(storage.data.get('threadSessions'), [{ ...session, lastActiveAt: 8 }])
})
