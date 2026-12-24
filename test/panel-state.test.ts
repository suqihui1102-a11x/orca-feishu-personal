import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { ConfigView, QrUpdateEvent } from '../src/protocol'
import {
  appendAllowedId,
  appendRefusedToDraft,
  buildDiscreteSaveInput,
  buildRefusedSaveInput,
  buildTextSaveInput,
  countDirtyTextKeys,
  decideView,
  dirtyPersonalFields,
  dirtyTextKeys,
  draftFromConfig,
  draftToInput,
  idsToText,
  INITIAL_QR_STATE,
  isConfigDirty,
  mergeConfigIntoDraft,
  parseIdLines,
  qrReducer,
  revertTextDraft,
  rollbackDiscreteDraft,
  withTextDraft,
  type QrState
} from '../src/panel/state'

const CONFIG: ConfigView = {
  appId: 'cli_example',
  domain: 'feishu',
  botName: 'TestBot',
  dmAllowlist: ['ou_a', 'ou_b'],
  groupsEnabled: true,
  groupAllowlist: ['oc_a'],
  groupSenderAllowlist: ['ou_group'],
  groupReplyMode: 'in-place',
  ownerOpenId: '',
  personalSelfAtEnabled: false,
  personalPollIntervalSec: 8,
  personalChats: [],
  routableBots: [],
  meetingExcludedBots: [],
  onItReaction: true,
  showProgress: false,
  replyTimeoutMinutes: 2,
  hasSecret: true
}

test('初始加载失败可重试，显式保存被拒时保留草稿、页内错误和 danger toast', async t => {
  // 运行实际面板产物，只模拟 Preact 挂载和点击所需的 DOM 与宿主请求。
  class Element extends EventTarget {
    childNodes: Element[] = []
    parentNode?: Element
    style = {}
    onclick = null
    attributes = new Map<string, string>()
    constructor(readonly localName: string, public data = '') { super() }
    get nextSibling(): Element | undefined {
      const siblings = this.parentNode?.childNodes
      return siblings?.[siblings.indexOf(this) + 1]
    }
    get text(): string { return this.data || this.childNodes.map(c => c.text).join('') }
    all(): Element[] { return [this, ...this.childNodes.flatMap(c => c.all())] }
    setAttribute(key: string, value: string) { this.attributes.set(key, value) }
    removeAttribute(key: string) { this.attributes.delete(key) }
    replaceChildren() { this.childNodes = [] }
    removeChild(child: Element) {
      this.childNodes.splice(this.childNodes.indexOf(child), 1)
      child.parentNode = undefined
    }
    insertBefore(child: Element, before: Element | null) {
      child.parentNode?.removeChild(child)
      child.parentNode = this
      this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child)
      return child
    }
  }
  const root = new Element('div')
  const calls: string[] = []
  const refused = '请填写有效且不重复的 chat_id 和完整规则。'
  const plugin = {
    on() { return { dispose() {} } },
    async request(name: string) {
      calls.push(name)
      if (name === 'config.get' && calls.length === 1) throw new Error('读取配置失败')
      if (name === 'config.get') return CONFIG
      if (name === 'status.get') return { state: 'disconnected' }
      if (name === 'bots.list') return { bots: [] }
      if (name === 'config.save') return { ok: false, error: refused }
      throw new Error(name)
    }
  }
  runInNewContext(readFileSync(new URL('../dist/panel.js', import.meta.url), 'utf8'), {
    document: {
      getElementById: () => root,
      createElementNS: (_: string, name: string) => new Element(name),
      createTextNode: (text: string) => new Element('#text', text)
    },
    window: Object.assign(new EventTarget(), { orca: { plugin, on() {} } }),
    setTimeout(fn: () => void, delay: number) {
      const timer = setTimeout(fn, delay)
      t.after(() => clearTimeout(timer))
      return timer
    },
    clearTimeout
  })
  const click = async (text: string) => {
    const button = root.all().find(e => e.localName === 'button' && e.text === text)
    assert.ok(button, text)
    button.dispatchEvent(new Event('click'))
    await new Promise(resolve => setImmediate(resolve))
  }
  for (let i = 0; i < 100 && !calls.length; i++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.ok(root.text.includes('读取配置失败'))
  await click('重试')
  assert.deepEqual(calls, ['config.get', 'status.get', 'config.get', 'status.get', 'bots.list'])
  assert.ok(!root.text.includes('读取配置失败'))
  await click('个人自 @')
  await click('添加会话')
  await click('保存更改')
  assert.equal(calls.at(-1), 'config.save')
  assert.ok(root.text.includes('保存更改'))
  assert.equal(root.all().find(e => e.attributes.get('role') === 'alert')?.text, refused)
  const toast = root.all().find(e => e.attributes.get('class')?.includes('toast-danger'))
  assert.equal(toast?.text, refused)
  assert.match(toast!.attributes.get('class')!, /toast-lifted/)
})

test('decideView needs both an app id and a stored secret', () => {
  assert.equal(decideView({ appId: '', hasSecret: false }), 'setup')
  assert.equal(decideView({ appId: 'cli_1', hasSecret: false }), 'setup')
  assert.equal(decideView({ appId: '', hasSecret: true }), 'setup')
  assert.equal(decideView({ appId: '   ', hasSecret: true }), 'setup')
  assert.equal(decideView({ appId: 'cli_1', hasSecret: true }), 'settings')
})

test('parseIdLines trims, drops blanks and comments, and dedupes', () => {
  assert.deepEqual(parseIdLines('  ou_a  \r\n\n# comment\nou_b\nou_a\n'), ['ou_a', 'ou_b'])
  assert.deepEqual(parseIdLines(''), [])
  assert.deepEqual(parseIdLines('   \n\t\n'), [])
  assert.equal(idsToText(['ou_a', 'ou_b']), 'ou_a\nou_b')
})

test('appendAllowedId adds a new id once and leaves existing text alone', () => {
  assert.equal(appendAllowedId('', 'ou_new'), 'ou_new')
  assert.equal(appendAllowedId('ou_a', 'ou_new'), 'ou_a\nou_new')
  assert.equal(appendAllowedId('ou_a\nou_new', 'ou_new'), 'ou_a\nou_new')
  assert.equal(appendAllowedId('ou_a', '   '), 'ou_a')
  // A comment survives when nothing needs to be appended.
  assert.equal(appendAllowedId('# keep\nou_a', 'ou_a'), '# keep\nou_a')
})

test('draftFromConfig and draftToInput round-trip normalized values', () => {
  const draft = draftFromConfig(CONFIG)
  assert.deepEqual(parseIdLines(draft.dmAllowlist), ['ou_a', 'ou_b'])
  assert.deepEqual(draftToInput(draft), {
    appId: 'cli_example',
    domain: 'feishu',
    botName: 'TestBot',
    dmAllowlist: ['ou_a', 'ou_b'],
    groupsEnabled: true,
    groupAllowlist: ['oc_a'],
    groupSenderAllowlist: ['ou_group'],
    groupReplyMode: 'in-place',
    ownerOpenId: '',
    personalSelfAtEnabled: false,
    personalPollIntervalSec: 8,
    personalChats: [],
    routableBots: [],
    meetingExcludedBots: [],
    onItReaction: true,
    showProgress: false,
    replyTimeoutMinutes: 2
  })
})

test('isConfigDirty compares trimmed ids and normalizes list text', () => {
  const draft = draftFromConfig(CONFIG)
  assert.equal(isConfigDirty(draft, CONFIG), false)

  // Whitespace, blank lines and comments in the textarea are not edits.
  assert.equal(
    isConfigDirty({ ...draft, dmAllowlist: '  ou_a\r\n\n# note\nou_b  ' }, CONFIG),
    false
  )

  assert.equal(isConfigDirty({ ...draft, appId: ' cli_other ' }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, botName: 'Other' }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, domain: 'lark' }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, groupsEnabled: false }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, groupReplyMode: 'owner-dm' }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, routableBots: ['Other'] }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, meetingExcludedBots: ['Isolated'] }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, onItReaction: false }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, showProgress: true }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, replyTimeoutMinutes: 5 }, CONFIG), true)
  assert.equal(isConfigDirty({ ...draft, dmAllowlist: 'ou_a' }, CONFIG), true)
})

test('dirty text keys split allowlist edits from discrete controls', () => {
  const base = draftFromConfig(CONFIG)

  // A comment is formatting, not a new id.
  const commented = {
    ...base,
    dmAllowlist: 'ou_a\nou_b\n# keep this note',
    groupAllowlist: 'oc_a'
  }
  assert.deepEqual(dirtyTextKeys(commented, CONFIG), [])

  const twoDirty = {
    ...base,
    dmAllowlist: 'ou_a\nou_new',
    groupAllowlist: 'oc_a\n# keep this note',
    groupSenderAllowlist: 'ou_group\nou_extra'
  }
  assert.deepEqual(dirtyTextKeys(twoDirty, CONFIG), ['dmAllowlist', 'groupSenderAllowlist'])
  assert.equal(countDirtyTextKeys(twoDirty, CONFIG), 2)

  const allDirty = {
    ...twoDirty,
    groupAllowlist: 'oc_a\noc_new',
    groupsEnabled: false,
    showProgress: true
  }
  assert.equal(countDirtyTextKeys(allDirty, CONFIG), 3)

  // Discrete edits alone never count as unsaved text.
  const discreteOnly = { ...base, botName: 'Other', showProgress: true }
  assert.equal(countDirtyTextKeys(discreteOnly, CONFIG), 0)
})

test('an auto-save request applies only its own patch onto the saved config', () => {
  const input = buildDiscreteSaveInput(CONFIG, {
    botName: 'Other Bot',
    routableBots: ['Other Bot'],
    meetingExcludedBots: ['Isolated Bot'],
    replyTimeoutMinutes: 7,
    // A stray text field in a patch must never reach the wire.
    dmAllowlist: 'ou_half'
  })
  assert.deepEqual(input.dmAllowlist, ['ou_a', 'ou_b'])
  assert.deepEqual(input.groupAllowlist, ['oc_a'])
  assert.deepEqual(input.groupSenderAllowlist, ['ou_group'])
  assert.equal(input.botName, 'Other Bot')
  assert.deepEqual(input.routableBots, ['Other Bot'])
  assert.deepEqual(input.meetingExcludedBots, ['Isolated Bot'])
  assert.equal(input.replyTimeoutMinutes, 7)
  // 未修改 meetingExcludedBots 的自动保存、白名单保存与允许被拒 ID 均省略该字段，避免并发面板覆盖隔离名单。
  assert.equal('meetingExcludedBots' in buildDiscreteSaveInput(CONFIG, { showProgress: true }), false)
  assert.equal('meetingExcludedBots' in buildTextSaveInput(CONFIG, draftFromConfig(CONFIG)), false)
  assert.equal('meetingExcludedBots' in buildRefusedSaveInput(CONFIG, 'dm', 'ou_x'), false)
  // Everything outside the patch comes from the saved config, never from a
  // stale optimistic draft captured by an earlier click.
  assert.equal(input.appId, CONFIG.appId)
  assert.equal(input.domain, CONFIG.domain)
  assert.equal(input.groupsEnabled, CONFIG.groupsEnabled)
  assert.equal(input.groupReplyMode, CONFIG.groupReplyMode)
  assert.equal(input.onItReaction, CONFIG.onItReaction)
  assert.equal(input.showProgress, CONFIG.showProgress)
  // The explicit text save is the only path that carries the text.
  assert.deepEqual(
    buildTextSaveInput(CONFIG, { ...draftFromConfig(CONFIG), dmAllowlist: 'ou_a\nou_half' })
      .dmAllowlist,
    ['ou_a', 'ou_half']
  )
})

test('a server update keeps dirty text drafts and only in-flight discrete edits', () => {
  const dirtyDraft = {
    ...draftFromConfig(CONFIG),
    dmAllowlist: 'ou_a\nou_draft',
    groupAllowlist: 'oc_a\noc_draft',
    // This control's save is still queued; this one's is not.
    showProgress: true,
    botName: 'LocalOnly'
  }
  const next: ConfigView = {
    ...CONFIG,
    botName: 'ServerBot',
    dmAllowlist: ['ou_a', 'ou_b', 'ou_server'],
    groupAllowlist: ['oc_a', 'oc_server'],
    groupSenderAllowlist: ['ou_group', 'ou_server'],
    showProgress: false
  }

  const merged = mergeConfigIntoDraft(next, dirtyDraft, CONFIG, new Set(['showProgress']))
  // Dirty textareas stay exactly as the user typed them.
  assert.equal(merged.dmAllowlist, 'ou_a\nou_draft')
  assert.equal(merged.groupAllowlist, 'oc_a\noc_draft')
  // A clean textarea follows the server.
  assert.equal(merged.groupSenderAllowlist, idsToText(next.groupSenderAllowlist))
  // The in-flight optimistic value survives until its own save lands.
  assert.equal(merged.showProgress, true)
  // A differing discrete value with no save in flight follows the server.
  assert.equal(merged.botName, 'ServerBot')
})

test('server normalization wins over a stale draft when nothing is in flight', () => {
  const capped = Array.from({ length: 20 }, (_, index) => `bot_${index}`)
  const previous: ConfigView = { ...CONFIG, routableBots: capped }
  const draft = { ...draftFromConfig(previous), routableBots: [...capped, 'bot_extra'] }
  // The server clipped the list back to exactly what `previous` already had.
  const next: ConfigView = { ...previous, routableBots: [...capped] }

  const merged = mergeConfigIntoDraft(next, draft, previous, new Set())
  assert.deepEqual(merged.routableBots, capped)
})

test('an in-flight discrete key keeps its optimistic value over the server', () => {
  const capped = Array.from({ length: 20 }, (_, index) => `bot_${index}`)
  const previous: ConfigView = { ...CONFIG, routableBots: capped }
  const draft = { ...draftFromConfig(previous), routableBots: [...capped, 'bot_extra'] }
  const next: ConfigView = { ...previous, routableBots: [...capped] }

  const merged = mergeConfigIntoDraft(next, draft, previous, new Set(['routableBots']))
  assert.deepEqual(merged.routableBots, [...capped, 'bot_extra'])
})

test('allowRefused saves only the id and keeps unsaved textarea text', () => {
  const draft = {
    ...draftFromConfig(CONFIG),
    dmAllowlist: '# keep\nou_a\nou_b\nou_pending',
    groupAllowlist: 'oc_unsaved',
    botName: 'Other'
  }

  const nextDraft = appendRefusedToDraft(draft, 'dm', 'ou_new')
  assert.equal(nextDraft.dmAllowlist, '# keep\nou_a\nou_b\nou_pending\nou_new')
  // Other allowlists keep their unsaved text untouched.
  assert.equal(nextDraft.groupAllowlist, 'oc_unsaved')
  assert.equal(nextDraft.botName, 'Other')

  const input = buildRefusedSaveInput(CONFIG, 'dm', 'ou_new')
  // Persisted: the last saved lists plus the new id; never the half-typed text.
  assert.deepEqual(input.dmAllowlist, ['ou_a', 'ou_b', 'ou_new'])
  assert.deepEqual(input.groupAllowlist, ['oc_a'])
  assert.deepEqual(input.groupSenderAllowlist, ['ou_group'])

  const senderInput = buildRefusedSaveInput(CONFIG, 'group-sender', 'ou_extra')
  assert.deepEqual(senderInput.groupSenderAllowlist, ['ou_group', 'ou_extra'])
  const groupInput = buildRefusedSaveInput(CONFIG, 'group', 'oc_extra')
  assert.deepEqual(groupInput.groupAllowlist, ['oc_a', 'oc_extra'])
})

test('revertTextDraft restores only the allowlist textareas', () => {
  const draft = {
    ...draftFromConfig(CONFIG),
    dmAllowlist: 'changed',
    groupAllowlist: 'changed',
    groupSenderAllowlist: 'changed',
    botName: 'Keep Me',
    showProgress: true
  }
  const reverted = revertTextDraft(draft, CONFIG)
  assert.equal(reverted.dmAllowlist, idsToText(CONFIG.dmAllowlist))
  assert.equal(reverted.groupAllowlist, idsToText(CONFIG.groupAllowlist))
  assert.equal(reverted.groupSenderAllowlist, idsToText(CONFIG.groupSenderAllowlist))
  assert.equal(reverted.botName, 'Keep Me')
  assert.equal(reverted.showProgress, true)
  assert.equal(countDirtyTextKeys(reverted, CONFIG), 0)
})

test('rollback restores failed fields but never a newer edit', () => {
  const attempted = { botName: 'Other', showProgress: true }
  const failed = {
    ...draftFromConfig(CONFIG),
    botName: 'Other',
    showProgress: true,
    onItReaction: false
  }
  const rolledBack = rollbackDiscreteDraft(
    failed,
    attempted,
    CONFIG,
    ['botName', 'showProgress']
  )
  assert.equal(rolledBack.botName, CONFIG.botName)
  assert.equal(rolledBack.showProgress, CONFIG.showProgress)
  // A key outside the failed request is untouched.
  assert.equal(rolledBack.onItReaction, false)

  // The user changed botName again before the failure arrived: keep it.
  const newer = { ...failed, botName: 'Newer' }
  assert.equal(
    rollbackDiscreteDraft(newer, attempted, CONFIG, ['botName']).botName,
    'Newer'
  )
})

test('withTextDraft replaces exactly one allowlist field', () => {
  const draft = draftFromConfig(CONFIG)
  const next = withTextDraft(draft, 'groupAllowlist', 'oc_x')
  assert.equal(next.groupAllowlist, 'oc_x')
  assert.equal(next.dmAllowlist, draft.dmAllowlist)
  assert.equal(next.groupSenderAllowlist, draft.groupSenderAllowlist)
})

function update(status: QrUpdateEvent['status'], error?: string): QrUpdateEvent {
  return { sessionId: 'session-1', status, ...(error ? { error } : {}) }
}

test('the QR reducer tracks start, polling, success, error and cancel', () => {
  const starting = qrReducer(INITIAL_QR_STATE, { type: 'start' })
  assert.deepEqual(starting, { status: 'idle', session: null, error: null, busy: true })

  const ready = qrReducer(starting, {
    type: 'ready',
    session: {
      sessionId: 'session-1',
      authUrl: 'https://example.test/qr',
      qrDataUri: 'data:image/png;base64,AAAA',
      expireIn: 300
    }
  })
  assert.equal(ready.status, 'polling')
  assert.equal(ready.busy, false)
  assert.equal(ready.session?.authUrl, 'https://example.test/qr')

  const polling = qrReducer(ready, { type: 'update', event: update('polling') })
  assert.equal(polling.status, 'polling')

  const success = qrReducer(polling, { type: 'update', event: update('success') })
  assert.deepEqual(success, { status: 'success', session: null, error: null, busy: false })

  const failed = qrReducer(
    ready,
    { type: 'update', event: update('error', '扫码被拒绝') }
  )
  assert.deepEqual(failed, { status: 'error', session: null, error: '扫码被拒绝', busy: false })

  const cancelled = qrReducer(ready, { type: 'update', event: update('cancelled') })
  assert.deepEqual(cancelled, {
    status: 'cancelled',
    session: null,
    error: '授权已取消。',
    busy: false
  })
})

test('the QR reducer reports start and cancel failures and defaults error text', () => {
  const failedStart = qrReducer(INITIAL_QR_STATE, { type: 'failed', error: '生成失败' })
  assert.deepEqual(failedStart, {
    status: 'error',
    session: null,
    error: '生成失败',
    busy: false
  })

  const ready: QrState = {
    status: 'polling',
    session: { sessionId: 'session-1', authUrl: 'https://example.test/qr' },
    error: null,
    busy: false
  }
  assert.deepEqual(qrReducer(ready, { type: 'cancel-requested' }).busy, true)

  const missingText = qrReducer(ready, { type: 'update', event: update('error') })
  assert.equal(missingText.error, '授权失败，请重试。')
})

test('个人规则随显式保存提交，其他控件自动保存时不带入半成品', () => {
  const draft = draftFromConfig(CONFIG)
  draft.personalSelfAtEnabled = true
  draft.ownerOpenId = 'ou_owner_example'
  draft.personalPollIntervalSec = 14
  draft.personalChats = [{ chatId: 'oc_group_example', chatType: 'group', replyAs: 'user', followUp: 'owner' }]
  assert.equal(countDirtyTextKeys(draft, CONFIG), 1)
  assert.deepEqual(buildDiscreteSaveInput(CONFIG, { groupReplyMode: 'thread' }).personalChats, [])
  assert.deepEqual(mergeConfigIntoDraft(CONFIG, draft, CONFIG), draft)
  assert.deepEqual(buildTextSaveInput(CONFIG, draft).personalChats, draft.personalChats)
  assert.deepEqual(revertTextDraft(draft, CONFIG), draftFromConfig(CONFIG))
})

test('个人字段独立合并，排队保存不重新启用另一面板刚关闭的轮询', () => {
  const previous = { ...CONFIG, personalSelfAtEnabled: true, ownerOpenId: 'ou_before' }
  const draft = { ...draftFromConfig(previous), personalPollIntervalSec: 30 }
  const patch = dirtyPersonalFields(draft, previous)
  assert.deepEqual(patch, { personalPollIntervalSec: 30 })
  const next: ConfigView = { ...CONFIG, ownerOpenId: 'ou_after',
    personalChats: [{ chatId: 'oc_new', chatType: 'group', replyAs: 'bot', followUp: 'explicit' }] }
  const merged = mergeConfigIntoDraft(next, draft, previous)
  assert.deepEqual(merged, { ...draftFromConfig(next), personalPollIntervalSec: 30 })
  const input = buildTextSaveInput(next, { ...draftFromConfig(next), ...patch })
  assert.equal(input.personalPollIntervalSec, 30)
  assert.ok(!('personalSelfAtEnabled' in input))
  assert.ok(!('ownerOpenId' in input))
  assert.ok(!('personalChats' in input))
  const edited = { ...merged, ownerOpenId: 'ou_local', personalChats: [] }
  const changed = { ...next, personalPollIntervalSec: 30 }
  assert.deepEqual(dirtyPersonalFields(edited, changed), { ownerOpenId: 'ou_local', personalChats: [] })
})

test('临时清空和越界的轮询间隔不能写入配置', () => {
  for (const seconds of [NaN, 4, 5.5, 121]) {
    const draft = { ...draftFromConfig(CONFIG), personalPollIntervalSec: seconds }
    assert.throws(() => buildTextSaveInput(CONFIG, draft), /5–120/)
  }
  for (const seconds of [5, 120]) {
    const draft = { ...draftFromConfig(CONFIG), personalPollIntervalSec: seconds }
    assert.equal(buildTextSaveInput(CONFIG, draft).personalPollIntervalSec, seconds)
  }
})

test('密钥广播保留手动填写的应用信息，过期二维码事件不改变当前会话', () => {
  const draft = { ...draftFromConfig(CONFIG), appId: 'cli_new', domain: 'lark' as const }
  assert.deepEqual(mergeConfigIntoDraft({ ...CONFIG, hasSecret: false }, draft, CONFIG), draft)
  const ready = qrReducer(INITIAL_QR_STATE, {
    type: 'ready', session: { sessionId: 'session-2', authUrl: 'https://example.test/qr' }
  })
  for (const state of [INITIAL_QR_STATE, ready]) {
    for (const status of ['success', 'error', 'cancelled', 'polling'] as const) {
      assert.equal(qrReducer(state, { type: 'update', event: update(status) }), state)
    }
  }
})
