import test from 'node:test'
import assert from 'node:assert/strict'
import { isBuiltInCommand, mappingKey, resolveRoute } from '../src/route'

const ROUTABLE = ['Claude', 'codex-review', 'Bot B']

test('a plain message goes to the primary bot unchanged', () => {
  assert.deepEqual(resolveRoute('  hello  ', 'Primary', ROUTABLE), {
    kind: 'message',
    text: 'hello'
  })
})

test('/BotName routes only names in the configured allowlist', () => {
  assert.deepEqual(resolveRoute('/Claude review this', 'Primary', ROUTABLE), {
    kind: 'route',
    bot: 'Claude',
    text: 'review this'
  })
  // Case-insensitive exact match, but the configured spelling is kept.
  assert.deepEqual(resolveRoute('/codex-REVIEW check', 'Primary', ROUTABLE), {
    kind: 'route',
    bot: 'codex-review',
    text: 'check'
  })
  // A name containing a space cannot be expressed by the one-token prefix, so
  // it is never matched; the message stays ordinary text for the primary.
  assert.deepEqual(resolveRoute('/Bot B do it', 'Primary', ROUTABLE), {
    kind: 'message',
    text: '/Bot B do it'
  })
})

test('a name outside the allowlist is never routed; it stays ordinary text', () => {
  assert.deepEqual(resolveRoute('/NotWhitelisted hello', 'Primary', ROUTABLE), {
    kind: 'message',
    text: '/NotWhitelisted hello'
  })
  assert.deepEqual(resolveRoute('/help me', 'Primary', ROUTABLE), {
    kind: 'message',
    text: '/help me'
  })
})

test('the primary bot can also be prefixed explicitly', () => {
  assert.deepEqual(resolveRoute('/Primary task', 'Primary', []), {
    kind: 'route',
    bot: 'Primary',
    text: 'task'
  })
})

test('/new resets the primary mapping, optionally with a request that follows', () => {
  assert.deepEqual(resolveRoute('/NEW', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: null,
    text: ''
  })
  assert.deepEqual(resolveRoute('/new  start over', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: null,
    text: 'start over'
  })
})

test('/new <RoutableBot> resets that bot, with or without a new request', () => {
  assert.deepEqual(resolveRoute('/new Claude', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: 'Claude',
    text: ''
  })
  assert.deepEqual(resolveRoute('/NEW codex-review tidy up', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: 'codex-review',
    text: 'tidy up'
  })
  // A name outside the routing allowlist is not a bot target, so `/new` keeps
  // its primary meaning and the rest is an ordinary request.
  assert.deepEqual(resolveRoute('/new NotWhitelisted', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: null,
    text: 'NotWhitelisted'
  })
})

test('/<RoutableBot> /new resets that bot without reaching its turn', () => {
  assert.deepEqual(resolveRoute('/Claude /new', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: 'Claude',
    text: ''
  })
  assert.deepEqual(resolveRoute('/codex-REVIEW /NEW  fresh start', 'Primary', ROUTABLE), {
    kind: 'new',
    bot: 'codex-review',
    text: 'fresh start'
  })
  // An unknown bot's `/new` stays ordinary text and cannot reset anything.
  assert.deepEqual(resolveRoute('/Other /new', 'Primary', ROUTABLE), {
    kind: 'message',
    text: '/Other /new'
  })
  // A different slash command is still routed as normal text.
  assert.deepEqual(resolveRoute('/Claude /status', 'Primary', ROUTABLE), {
    kind: 'route',
    bot: 'Claude',
    text: '/status'
  })
})

test('/status reports the primary or an explicitly named routable bot', () => {
  assert.deepEqual(resolveRoute('/status', 'Primary', ROUTABLE), {
    kind: 'status',
    bot: null
  })
  assert.deepEqual(resolveRoute('/STATUS claude', 'Primary', ROUTABLE), {
    kind: 'status',
    bot: 'Claude'
  })
  // A name that is not routable falls back to the primary, never to that bot.
  assert.deepEqual(resolveRoute('/status NotWhitelisted', 'Primary', ROUTABLE), {
    kind: 'status',
    bot: null
  })
})

test('a bare slash or a slash inside text is not a command', () => {
  assert.deepEqual(resolveRoute('/', 'Primary', ROUTABLE), { kind: 'message', text: '/' })
  assert.deepEqual(resolveRoute('please /Claude do it', 'Primary', ROUTABLE), {
    kind: 'message',
    text: 'please /Claude do it'
  })
})

test('mappingKey keeps the primary chat id and namespaces other bots', () => {
  assert.equal(mappingKey('oc_1', 'Primary', 'Primary'), 'oc_1')
  assert.equal(mappingKey('oc_1', 'primary', 'Primary'), 'oc_1')
  assert.equal(mappingKey('oc_1', 'Other', 'Primary'), 'oc_1\u0000Other')
  assert.notEqual(mappingKey('oc_1', 'A', 'Primary'), mappingKey('oc_1', 'B', 'Primary'))
})

test('mappingKey namespaces every bot when no primary is configured', () => {
  // Without a primary there is no bot that may claim the bare chat id.
  assert.equal(mappingKey('oc_1', 'A', ''), 'oc_1\u0000A')
  assert.equal(mappingKey('oc_1', 'A', '   '), 'oc_1\u0000A')
  assert.equal(mappingKey('oc_1', ' B ', ''), 'oc_1\u0000B')
  // Two routed bots never share one mapping key for the same chat.
  assert.notEqual(mappingKey('oc_1', 'A', ''), mappingKey('oc_1', 'B', ''))
  assert.notEqual(mappingKey('oc_1', 'A', ''), 'oc_1')
})

test('isBuiltInCommand only accepts the bare built-ins', () => {
  assert.equal(isBuiltInCommand('/new'), true)
  assert.equal(isBuiltInCommand('/STATUS'), true)
  assert.equal(isBuiltInCommand('/chats'), true)
  assert.equal(isBuiltInCommand('/MEET'), true)
  assert.equal(isBuiltInCommand('/new task'), false)
  assert.equal(isBuiltInCommand('/status Claude'), false)
  assert.equal(isBuiltInCommand('/chats Claude'), false)
  assert.equal(isBuiltInCommand('/meet summarize'), false)
  assert.equal(isBuiltInCommand('/Claude hi'), false)
  assert.equal(isBuiltInCommand('hello'), false)
})

test('/chats and /use parse optional bot scope and positive index', () => {
  assert.deepEqual(resolveRoute('/chats', 'Primary', ROUTABLE), {
    kind: 'chats',
    bot: null
  })
  assert.deepEqual(resolveRoute('/CHATS claude', 'Primary', ROUTABLE), {
    kind: 'chats',
    bot: 'Claude'
  })
  assert.deepEqual(resolveRoute('/Claude /chats', 'Primary', ROUTABLE), {
    kind: 'chats',
    bot: 'Claude'
  })
  assert.deepEqual(resolveRoute('/use 2', 'Primary', ROUTABLE), {
    kind: 'use',
    bot: null,
    index: 2,
    raw: '2'
  })
  assert.deepEqual(resolveRoute('/use Claude 3', 'Primary', ROUTABLE), {
    kind: 'use',
    bot: 'Claude',
    index: 3,
    raw: 'Claude 3'
  })
  assert.deepEqual(resolveRoute('/Claude /use 4', 'Primary', ROUTABLE), {
    kind: 'use',
    bot: 'Claude',
    index: 4,
    raw: '4'
  })
  assert.deepEqual(resolveRoute('/use nope', 'Primary', ROUTABLE), {
    kind: 'use',
    bot: null,
    index: null,
    raw: 'nope'
  })
})

test('/meet parses list, ask, indexed selection, one-shot bot dispatch, and reset', () => {
  assert.deepEqual(resolveRoute('/meet', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'list',
    bot: null,
    index: null,
    text: ''
  })
  assert.deepEqual(resolveRoute('/meet 2', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'list',
    bot: null,
    index: 2,
    text: ''
  })
  assert.deepEqual(resolveRoute('/meet what is the bottleneck?', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'ask',
    bot: null,
    index: null,
    text: 'what is the bottleneck?'
  })
  assert.deepEqual(resolveRoute('/meet 2 check step 3', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'ask',
    bot: null,
    index: 2,
    text: 'check step 3'
  })
  assert.deepEqual(resolveRoute('/meet /Claude investigate latency', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'dispatch',
    bot: 'Claude',
    index: null,
    text: 'investigate latency'
  })
  assert.deepEqual(resolveRoute('/meet 2 /codex-review check diff', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'dispatch',
    bot: 'codex-review',
    index: 2,
    text: 'check diff'
  })
  assert.deepEqual(resolveRoute('/Claude /meet fix this', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'dispatch',
    bot: 'Claude',
    index: null,
    text: 'fix this'
  })
  assert.deepEqual(resolveRoute('/meet /new', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'reset',
    bot: null,
    index: null,
    text: ''
  })
  assert.deepEqual(resolveRoute('/new /meet 2', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'reset',
    bot: null,
    index: 2,
    text: '2'
  })
  assert.deepEqual(resolveRoute('/meet /new 0', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'reset',
    bot: null,
    index: null,
    text: '0'
  })
  assert.deepEqual(resolveRoute('/meet 1 /new 2', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'reset',
    bot: null,
    index: null,
    text: '1 2'
  })
  assert.deepEqual(resolveRoute('/meet 0 /Claude reset', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '0'
  })
  assert.deepEqual(resolveRoute('/meet 10 /Claude check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '10'
  })
  assert.deepEqual(resolveRoute('/meet 10 check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '10'
  })
  assert.deepEqual(resolveRoute('/meet +1 /Claude check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '+1'
  })
  assert.deepEqual(resolveRoute('/meet 1.5 /Claude check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '1.5'
  })
  assert.deepEqual(resolveRoute('/meet .5 /Claude check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '.5'
  })
  assert.deepEqual(resolveRoute('/meet 1. /Claude check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '1.'
  })
  assert.deepEqual(resolveRoute('/RemovedBot /use 1', 'Primary', ROUTABLE), {
    kind: 'use',
    bot: 'RemovedBot',
    index: 1,
    raw: '1'
  })
  assert.deepEqual(resolveRoute('/RemovedBot /chats', 'Primary', ROUTABLE), {
    kind: 'chats',
    bot: 'RemovedBot'
  })
  assert.deepEqual(resolveRoute('/meet 01 check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'invalid_index',
    bot: null,
    index: null,
    text: '01'
  })
  // 正反向显式会议派单在 Bot 不在白名单时均保留目标名交由 Bridge 拒绝，不回落给主 Bot。
  assert.deepEqual(resolveRoute('/meet /RemovedBot check', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'dispatch',
    bot: 'RemovedBot',
    index: null,
    text: 'check'
  })
  assert.deepEqual(resolveRoute('/RemovedBot /meet confidential question', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'dispatch',
    bot: 'RemovedBot',
    index: null,
    text: 'confidential question'
  })
  // 以年份开头的正常提问不被误判为会议编号。
  assert.deepEqual(resolveRoute('/meet 2026 roadmap status?', 'Primary', ROUTABLE), {
    kind: 'meet',
    action: 'ask',
    bot: null,
    index: null,
    text: '2026 roadmap status?'
  })
})
