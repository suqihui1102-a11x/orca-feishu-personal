// Runs the built worker entry (dist/main.mjs) against Orca's mock host, without
// Feishu: no credentials means it never opens a network connection. The Orca
// test loader only allows relative imports and "orca", so import the bundle:
// the sources import @larksuite/channel and cannot load there directly.
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { mockHost, mountWorker } from 'orca/testing'
import type { ActionResult, StatusView } from '../src/protocol'
import type { QrRegisterOptions, QrRegisterResult } from '../src/qr'

/** The QR flow's side effects, replaced so tests never open a browser or a connection. */
interface QrOverrides {
  register?: (options: QrRegisterOptions) => Promise<QrRegisterResult>
  renderQr?: (url: string) => Promise<string>
  connect?: () => Promise<ActionResult>
}

// A variable keeps TypeScript from statically resolving the untyped bundle.
const bundlePath = '../dist/main.mjs'
const main = (await import(bundlePath)) as unknown as Parameters<typeof mountWorker>[0] & {
  setQrRuntimeOverrides: (overrides: QrOverrides) => void
  resetQrRuntimeOverrides: () => void
}

function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = (): void => {
      if (predicate()) {
        resolve()
        return
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error('timed out waiting for a condition'))
        return
      }
      setTimeout(tick, 5)
    }
    tick()
  })
}

const EMPTY_CONFIG = {
  appId: '',
  domain: 'feishu' as const,
  botName: '',
  dmAllowlist: [],
  groupsEnabled: false,
  groupAllowlist: [],
  groupSenderAllowlist: [],
  groupReplyMode: 'in-place' as const,
  ownerOpenId: '',
  personalSelfAtEnabled: false,
  personalPollIntervalSec: 8,
  personalChats: [],
  routableBots: [],
  meetingExcludedBots: [],
  onItReaction: true,
  showProgress: false,
  replyTimeoutMinutes: 2,
  hasSecret: false
}

test('the worker starts disconnected and reads the default config', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    assert.deepEqual(await worker.request('config.get'), EMPTY_CONFIG)
    const status = (await worker.request('status.get')) as { state: string }
    assert.equal(status.state, 'disconnected')
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('config is saved to storage and the app secret never comes back', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const saved = (await worker.request('config.save', {
      appId: 'cli_example',
      botName: 'TestBot',
      dmAllowlist: ['ou_a'],
      groupsEnabled: true,
      groupAllowlist: ['oc_b'],
      groupSenderAllowlist: ['ou_b'],
      showProgress: false,
      replyTimeoutMinutes: 2
    })) as { ok: boolean }
    assert.equal(saved.ok, true)

    const afterConfig = (await worker.request('config.get')) as unknown as Record<string, unknown>
    assert.equal(afterConfig.appId, 'cli_example')
    assert.deepEqual(afterConfig.dmAllowlist, ['ou_a'])
    assert.deepEqual(afterConfig.groupSenderAllowlist, ['ou_b'])
    assert.equal(afterConfig.showProgress, false)
    assert.equal(afterConfig.hasSecret, false)
  } finally {
    await worker.deactivate()
  }
})

test('双面板并发增量勾选不同会议隔离 Bot 时合并保留，保留 # 开头 Bot 名且不回写旧白名单', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    await worker.request('config.save', {
      ...EMPTY_CONFIG,
      botName: 'MainBot',
      dmAllowlist: ['ou_keep', 'ou_revoked']
    })
    // 面板 A 移除 ou_revoked，面板 B 基于仅提交 delta 并发勾选隔离 Bot：绝不能恢复 ou_revoked。
    await Promise.all([
      worker.request('config.save', {
        ...EMPTY_CONFIG,
        botName: 'MainBot',
        dmAllowlist: ['ou_keep']
      }),
      worker.request('config.save', {
        meetingExcludedBotDelta: { bot: '#Private', excluded: true }
      }),
      worker.request('config.save', {
        meetingExcludedBotDelta: { bot: 'BotB', excluded: true }
      })
    ])
    const cfg = (await worker.request('config.get')) as {
      dmAllowlist: string[]
      meetingExcludedBots: string[]
    }
    assert.deepEqual(cfg.dmAllowlist, ['ou_keep'])
    assert.deepEqual(cfg.meetingExcludedBots, ['#Private', 'BotB'])
    await worker.request('config.save', {
      meetingExcludedBotDelta: { bot: '#Private', excluded: false }
    })
    const afterUncheck = (await worker.request('config.get')) as { meetingExcludedBots: string[] }
    assert.deepEqual(afterUncheck.meetingExcludedBots, ['BotB'])
  } finally {
    await worker.deactivate()
  }
})

test('config is saved to storage and secret remains protected on second write', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    await worker.request('config.save', {
      appId: 'cli_example',
      botName: 'TestBot',
      dmAllowlist: ['ou_a'],
      groupsEnabled: true,
      groupAllowlist: ['oc_b'],
      groupSenderAllowlist: ['ou_b'],
      showProgress: false,
      replyTimeoutMinutes: 2
    })

    const savedSecret = (await worker.request('secret.set', { value: 'super-secret' })) as {
      ok: boolean
      hasSecret?: boolean
    }
    assert.equal(savedSecret.ok, true)
    assert.equal(savedSecret.hasSecret, true)

    const afterSecret = (await worker.request('config.get')) as unknown as Record<string, unknown>
    assert.equal(afterSecret.hasSecret, true)
    assert.equal(JSON.stringify(afterSecret).includes('super-secret'), false)
    assert.equal(host.data().secrets?.appSecret, 'super-secret')
    const events = (name: string) => worker.posts.filter(p => p.event === name)
      .map(p => (p.payload as { hasSecret: boolean }).hasSecret)
    assert.equal(events('config.changed').at(-1), true)
    const before = events('status.changed').length
    await worker.request('secret.clear')
    assert.equal(events('config.changed').at(-1), false)
    const cleared = events('status.changed').slice(before)
    assert.ok(cleared.length && cleared.every(value => value === false))
    assert.doesNotMatch(JSON.stringify(worker.posts), /super-secret/)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('两个面板并发保存个人字段时，修改间隔不恢复已关闭的轮询', async () => {
  const host = mockHost({ storage: { config: { personalSelfAtEnabled: true } } })
  const worker = await mountWorker(main, { host })
  try {
    const base = { appId: '', botName: 'Bot', groupsEnabled: false, dmAllowlist: [], groupAllowlist: [],
      groupSenderAllowlist: [], showProgress: false, replyTimeoutMinutes: 2 }
    await Promise.all([
      worker.request('config.save', { ...base, personalSelfAtEnabled: false }),
      worker.request('config.save', { ...base, personalPollIntervalSec: 30 })
    ])
    const saved = await worker.request('config.get') as unknown as Record<string, unknown>
    assert.equal(saved.personalSelfAtEnabled, false)
    assert.equal(saved.personalPollIntervalSec, 30)
  } finally {
    await worker.deactivate()
  }
})

test('skipReconnect is accepted on save but never reaches config or storage', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const saved = (await worker.request('config.save', {
      appId: 'cli_example',
      botName: 'TestBot',
      dmAllowlist: ['ou_a'],
      groupsEnabled: false,
      groupAllowlist: [],
      groupSenderAllowlist: [],
      showProgress: false,
      replyTimeoutMinutes: 2,
      skipReconnect: true
    })) as { ok: boolean }
    assert.equal(saved.ok, true)

    const view = (await worker.request('config.get')) as unknown as Record<string, unknown>
    assert.equal(view.appId, 'cli_example')
    assert.deepEqual(view.dmAllowlist, ['ou_a'])
    assert.equal(Object.hasOwn(view, 'skipReconnect'), false)

    const stored = host.data().storage.config as Record<string, unknown>
    assert.equal(stored.appId, 'cli_example')
    assert.equal(Object.hasOwn(stored, 'skipReconnect'), false)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('the reply timeout is saved and returned; the secret still never comes back', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const saved = (await worker.request('config.save', {
      appId: 'cli_example',
      botName: 'TestBot',
      dmAllowlist: [],
      groupsEnabled: false,
      groupAllowlist: [],
      groupSenderAllowlist: [],
      showProgress: false,
      replyTimeoutMinutes: 10
    })) as { ok: boolean }
    assert.equal(saved.ok, true)

    const view = (await worker.request('config.get')) as unknown as Record<string, unknown>
    assert.equal(view.replyTimeoutMinutes, 10)
    assert.equal(view.hasSecret, false)
    assert.equal(JSON.stringify(view).includes('secret'), false)
  } finally {
    await worker.deactivate()
  }
})

test('a secret is refused when no OS keyring is available', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'unavailable' } } })
  const worker = await mountWorker(main, { host })
  try {
    const result = (await worker.request('secret.set', { value: 'x' })) as {
      ok: boolean
      error?: string
    }
    assert.equal(result.ok, false)
    assert.match(result.error ?? '', /密钥库/)
    assert.equal(host.data().secrets?.appSecret, undefined)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('connect without credentials reports an error and opens no connection', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const result = (await worker.request('bridge.connect')) as { ok: boolean; error?: string }
    assert.equal(result.ok, false)
    assert.match(result.error ?? '', /App ID/)
    const status = (await worker.request('status.get')) as { state: string; error: string | null }
    assert.equal(status.state, 'error')
    assert.ok(status.error)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('disconnect is safe when nothing is connected', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    assert.deepEqual(await worker.request('bridge.disconnect'), { ok: true })
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('qr.start saves the secret, config and DM allowlist, then connects', async () => {
  let connects = 0
  main.setQrRuntimeOverrides({
    renderQr: async () => 'data:image/png;base64,ZmFrZS1xcg==',
    register: async (options) => {
      options.onQRCodeReady({ url: 'https://accounts.feishu.cn/qr/1', expireIn: 300 })
      return {
        client_id: 'cli_qr',
        client_secret: 'credential-under-test',
        user_info: { open_id: 'ou_scan', tenant_brand: 'feishu' }
      }
    },
    connect: async () => {
      connects += 1
      return { ok: true }
    }
  })
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const start = (await worker.request('qr.start', { domain: 'feishu' })) as {
      ok: boolean
      sessionId?: string
      authUrl?: string
      qrDataUri?: string
    }
    assert.equal(start.ok, true)
    assert.ok(start.sessionId)
    assert.ok(start.authUrl)
    assert.equal(start.qrDataUri, 'data:image/png;base64,ZmFrZS1xcg==')

    await waitFor(() => host.data().secrets?.appSecret === 'credential-under-test')
    await waitFor(() => connects === 1)

    const view = (await worker.request('config.get')) as unknown as Record<string, unknown>
    assert.equal(view.appId, 'cli_qr')
    assert.equal(view.domain, 'feishu')
    assert.deepEqual(view.dmAllowlist, ['ou_scan'])
    // Group senders are strict: the scanning owner is also added there so a
    // freshly created app works for them in an allowlisted group.
    assert.deepEqual(view.groupSenderAllowlist, ['ou_scan'])
    assert.equal(view.hasSecret, true)

    const updates = worker.posts.filter((post) => post.event === 'qr.update')
    assert.ok(updates.some((post) => (post.payload as { status?: string }).status === 'success'))
    // The secret travels only to secrets.set, never to a panel event.
    assert.equal(JSON.stringify(worker.posts).includes('credential-under-test'), false)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
    main.resetQrRuntimeOverrides()
  }
})

test('a failed qr.start writes no secret and leaves the config unchanged', async () => {
  main.setQrRuntimeOverrides({
    renderQr: async () => 'QR',
    register: async () => {
      throw { code: 'access_denied', description: 'user denied' }
    }
  })
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const start = (await worker.request('qr.start', { domain: 'feishu' })) as {
      ok: boolean
      error?: string
    }
    assert.equal(start.ok, false)
    assert.match(start.error ?? '', /取消授权/)
    assert.equal(host.data().secrets?.appSecret, undefined)
    const view = (await worker.request('config.get')) as unknown as Record<string, unknown>
    assert.equal(view.appId, '')
    assert.equal(view.hasSecret, false)
    assert.deepEqual(view.dmAllowlist, [])
  } finally {
    await worker.deactivate()
    main.resetQrRuntimeOverrides()
  }
})

test('the status bar tooltip follows the live summary and feishu-personal.status refreshes it', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    await worker.request('config.save', {
      appId: '',
      botName: 'TestBot',
      dmAllowlist: [],
      groupsEnabled: false,
      groupAllowlist: [],
      groupSenderAllowlist: [],
      showProgress: false,
      replyTimeoutMinutes: 2
    })
    const answer = await worker.command('feishu-personal.status')
    assert.match(String(answer), /Bot：TestBot/)
    const updates = host.callsOf('statusBar.update') as Array<{ tooltip?: string }>
    const tooltip = updates.at(-1)?.tooltip ?? ''
    assert.match(tooltip, /Feishu Bridge/)
    assert.match(tooltip, /Bot：TestBot/)
    assert.match(tooltip, /未连接/)
    // The tooltip never carries the App Secret.
    assert.equal(JSON.stringify(updates).includes('super-secret'), false)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('saving config refreshes the status bar tooltip immediately', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const saved = (await worker.request('config.save', {
      appId: '',
      botName: 'StatusBot',
      dmAllowlist: [],
      groupsEnabled: false,
      groupAllowlist: [],
      groupSenderAllowlist: [],
      showProgress: false,
      replyTimeoutMinutes: 2
    })) as { ok: boolean }
    assert.equal(saved.ok, true)

    // No explicit feishu-personal.status command: the save itself refreshes the bar.
    await waitFor(() => {
      const updates = host.callsOf('statusBar.update') as Array<{ tooltip?: string }>
      return (updates.at(-1)?.tooltip ?? '').includes('Bot：StatusBot')
    })
    const updates = host.callsOf('statusBar.update') as Array<{ tooltip?: string }>
    assert.match(updates.at(-1)?.tooltip ?? '', /Bot：StatusBot/)
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('worker logs redact secrets before sanitizing', async () => {
  // Overrides are captured when the worker activates, so install them first.
  main.setQrRuntimeOverrides({
    register: async () => {
      throw { code: 'server_error', description: 'upstream echoed log-secret-value' }
    }
  })
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    const saved = (await worker.request('secret.set', { value: 'log-secret-value' })) as {
      ok: boolean
    }
    assert.equal(saved.ok, true)

    // The QR failure log line carries the SDK's description, which echoes the
    // secret that was just stored.
    const started = (await worker.request('qr.start', { domain: 'feishu' })) as {
      ok: boolean
    }
    assert.equal(started.ok, false)

    assert.match(JSON.stringify(started), /upstream echoed \[已隐藏\]/)
    assert.match(JSON.stringify(worker.posts), /upstream echoed \[已隐藏\]/)
    assert.doesNotMatch(JSON.stringify([started, worker.posts, worker.logs, host.callsOf('statusBar.update')]),
      /log-secret-value/)
    const line = worker.logs.find((entry) => entry.includes('二维码授权失败'))
    assert.ok(line, 'expected a QR failure log line')
    assert.equal(line.includes('log-secret-value'), false)
    assert.match(line, /\[已隐藏\]/)
  } finally {
    await worker.deactivate()
    main.resetQrRuntimeOverrides()
  }
})

test('只有密钥没有 App ID 时，扫码异常在截断前脱敏并保留网络诊断', async () => {
  const secret = 'synthetic-marker-credential'
  main.setQrRuntimeOverrides({
    register: async () => {
      throw new Error('network ' + 'x'.repeat(278) + secret + ' '.repeat(2) + 'y'.repeat(300))
    }
  })
  const host = mockHost({ secrets: { appSecret: secret } })
  const worker = await mountWorker(main, { host })
  try {
    const result = await worker.request('qr.start', { domain: 'feishu' }) as ActionResult
    assert.equal(result.ok, false)
    assert.match(result.error!, /^network x+\[已隐藏\] y+…$/)
    assert.equal(result.error!.length, 301)
    const update = worker.posts.find(p => p.event === 'qr.update')?.payload as { error: string }
    assert.equal(update.error, result.error)
    assert.doesNotMatch(JSON.stringify([result, worker.posts, worker.logs, host.callsOf('statusBar.update'),
      await worker.request('status.get')]), /synthetic/)
  } finally {
    await worker.deactivate()
    main.resetQrRuntimeOverrides()
  }
})

test('手动与扫码写入失败不透出异常或新密钥，密钥库不可用有明确说明', async () => {
  for (const status of ['os-keyring', 'unavailable']) {
    const secret = 'synthetic-unpersisted-value'
    main.setQrRuntimeOverrides({
      register: async () => ({ client_id: 'cli_example', client_secret: secret })
    })
    const host = mockHost({ results: {
      'secrets.protection': { status },
      'secrets.set': () => { throw new Error('unsafe detail ' + secret) }
    } })
    const worker = await mountWorker(main, { host })
    try {
      const manual = await worker.request('secret.set', { value: secret }) as ActionResult
      const start = await worker.request('qr.start', { domain: 'feishu' })
      await waitFor(() => worker.posts.some(p => p.event === 'qr.update' &&
        (p.payload as { status: string }).status === 'error'))
      const expected = status === 'unavailable' ? /系统密钥库不可用/ : /请检查系统密钥库/
      assert.equal(manual.ok, false)
      assert.match(manual.error!, expected)
      assert.match(JSON.stringify(worker.posts), expected)
      assert.equal(host.callsOf('secrets.set').length, status === 'unavailable' ? 0 : 2)
      assert.doesNotMatch(JSON.stringify([manual, start, worker.posts, worker.logs,
        host.callsOf('statusBar.update'), await worker.request('status.get')]), /unsafe detail|synthetic/)
      assert.equal(host.data().secrets.appSecret, undefined)
    } finally {
      await worker.deactivate()
      main.resetQrRuntimeOverrides()
    }
  }
})

test('qr.cancel is safe for a session that is not open', async () => {
  const host = mockHost({ results: { 'secrets.protection': { status: 'os-keyring' } } })
  const worker = await mountWorker(main, { host })
  try {
    assert.deepEqual(await worker.request('qr.cancel', { sessionId: 'missing' }), { ok: true })
    assert.deepEqual(worker.refusals, [])
  } finally {
    await worker.deactivate()
  }
})

test('限流恢复即清除，成功读取不会清掉发送权限错误，直到本人发送成功',
  { skip: process.platform === 'win32' }, async t => {
    const dir = mkdtempSync(join(tmpdir(), 'poll-status-'))
    const path = process.env.PATH
    const startedAt = Date.now() - 10_000
    const key = JSON.stringify(['', 'ou_owner_example', 'oc_group_example', 'group'])
    const host = mockHost({ storage: { personalCursors: { [key]: { start: startedAt, at: startedAt } } } })
    const worker = await mountWorker(main, { host })
    try {
      const timers = t.mock.method(globalThis, 'setTimeout')
      const schedule = () => timers.mock.calls.filter(c => c.arguments[1] === 8000 || c.arguments[1] === 30_000).at(-1)
      // 直接执行已调度的下一轮，保留真实的子进程和回执处理。
      const advance = async () => {
        const next = schedule()!
        clearTimeout(next.result)
        await (next.arguments[0] as () => Promise<void>)()
      }
      const status = async (error: string | null) => {
        const view = await worker.request('status.get') as StatusView
        assert.equal(view.pollerState, error ? 'error' : 'running')
        assert.equal(view.pollerError, error)
        const tooltip = (host.callsOf('statusBar.update') as { tooltip: string }[]).at(-1)!.tooltip
        assert.ok(tooltip.includes(error ? 'User Poller error · ' + error : 'User Poller running · Bot'))
      }
      const cli = join(dir, 'lark-cli')
      const respond = (id = '') => {
        const messages = id ? [{ message_id: id, create_time: Date.now(), msg_type: 'text',
          sender: { id: 'ou_owner_example', sender_type: 'user' }, content: '@_user_1 /status',
          mentions: [{ key: '@_user_1', id: 'ou_owner_example' }] }] : []
        const reply = id === 'om_blocked' ? { ok: false, error: { type: 'missing_scope' } }
          : { ok: true, identity: 'user', data: { message_id: 'om_sent' } }
        writeFileSync(cli, `#!/bin/sh
case "$2" in
  +chat-messages-list) echo '${JSON.stringify({ ok: true, identity: 'user', data: { messages } })}' ;;
  +messages-reply) echo '${JSON.stringify(reply)}' ;;
  *) exit 1 ;;
esac
`)
      }
      writeFileSync(cli, `#!/bin/sh
echo '{"ok":false,"error":{"type":"rate_limit"}}'
`, { mode: 0o700 })
      process.env.PATH = dir
      await worker.request('config.save', {
        ...EMPTY_CONFIG, botName: 'TestBot', personalSelfAtEnabled: true, ownerOpenId: 'ou_owner_example',
        personalChats: [{ chatId: 'oc_group_example', chatType: 'group', replyAs: 'user', followUp: 'owner' }]
      })
      await waitFor(() => schedule()?.arguments[1] === 30_000)
      await status('rate_limit')
      respond()
      await advance()
      await status(null)
      respond('om_blocked')
      await advance()
      await waitFor(() => worker.logs.some(line => line.includes('missing_scope')))
      await status('missing_scope im:message.send_as_user')
      respond()
      await advance()
      await status('missing_scope im:message.send_as_user')
      respond('om_allowed')
      await advance()
      await waitFor(() => JSON.stringify(host.data().storage.messageState).includes('om_sent'))
      await status(null)
    } finally {
      await worker.deactivate()
      if (path === undefined) delete process.env.PATH
      else process.env.PATH = path
      rmSync(dir, { recursive: true, force: true })
    }
  })

test('Bot WS 未连接时用户轮询仍能处理 /status，子进程只使用临时目录里的假 CLI',
  { skip: process.platform === 'win32' }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'personal-worker-'))
    const path = process.env.PATH
    const command = process.env.ORCA_CLI_COMMAND
    const startedAt = Date.now() - 10_000
    const cursorKey = JSON.stringify(['', 'ou_owner_example', 'oc_group_example', 'group'])
    const host = mockHost({ storage: { personalCursors: { [cursorKey]: { start: startedAt, at: startedAt } } } })
    const worker = await mountWorker(main, { host })
    try {
      writeFileSync(join(dir, 'lark-cli'), `#!/bin/sh
case "$2" in
  +chat-messages-list)
    echo '{"ok":true,"identity":"user","data":{"messages":[{"message_id":"om_example","create_time":"'"$8"'","msg_type":"text","sender":{"id":"ou_owner_example","sender_type":"user"},"content":"@_user_1 /status","mentions":[{"key":"@_user_1","id":"ou_owner_example"}]}]}}' ;;
  +messages-reply)
    read -r line
    [ "$line" = '[Orca · TestBot]' ] || exit 1
    echo '{"ok":true,"identity":"user","data":{"message_id":"om_sent","thread_id":"omt_example"}}' ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 })
      process.env.PATH = dir
      process.env.ORCA_CLI_COMMAND = join(dir, 'unused-orca')
      const saved = await worker.request('config.save', {
        ...EMPTY_CONFIG, botName: 'TestBot', personalSelfAtEnabled: true, ownerOpenId: 'ou_owner_example',
        personalChats: [{ chatId: 'oc_group_example', chatType: 'group', replyAs: 'user', followUp: 'owner' }]
      })
      assert.equal((saved as ActionResult).ok, true)
      await waitFor(() => JSON.stringify(host.data().storage.messageState ?? {}).includes('om_sent'))
      await worker.request('bridge.disconnect')
      const status = await worker.request('status.get') as { state: string; pollerState: string }
      assert.equal(status.state, 'disconnected')
      assert.equal(status.pollerState, 'running')
      const tooltip = (host.callsOf('statusBar.update') as Array<{ tooltip: string }>).at(-1)!.tooltip
      assert.match(tooltip, /Bot WS 未连接.*User Poller running/)
    } finally {
      await worker.deactivate()
      if (path === undefined) delete process.env.PATH
      else process.env.PATH = path
      if (command === undefined) delete process.env.ORCA_CLI_COMMAND
      else process.env.ORCA_CLI_COMMAND = command
      rmSync(dir, { recursive: true, force: true })
    }
  })
