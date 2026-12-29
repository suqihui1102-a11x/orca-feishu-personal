import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { JournalProgressReader, firstLine, summarizeInput } from '../src/journal'

let DatabaseSync: any = null
try {
  DatabaseSync = createRequire(import.meta.url)('node:sqlite').DatabaseSync
} catch {
  DatabaseSync = null
}

const skipSqlite = DatabaseSync ? false : 'node:sqlite is unavailable'

interface JournalRow {
  sessionId?: string
  ordinal: number
  body: Record<string, unknown>
  raw?: string
}

function createDb(
  rows: JournalRow[],
  options: { table?: boolean; subagentColumn?: boolean } = {}
): {
  dir: string
  dbPath: string
  cleanup: () => void
} {
  const dir = mkdtempSync(join(tmpdir(), 'orca-journal-test-'))
  const dbPath = join(dir, 'agent-session-domain.db')
  const db = new DatabaseSync(dbPath)
  if (options.table !== false) {
    const withSubagent = options.subagentColumn !== false
    db.exec(`CREATE TABLE journal_items (
      session_id TEXT,
      item_id TEXT,
      ordinal INTEGER,
      kind TEXT,
      message_role TEXT,
      root INTEGER,
      hidden INTEGER,
      ${withSubagent ? 'subagent_row INTEGER,' : ''}
      payload_json TEXT
    )`)
    const insert = db.prepare(
      withSubagent
        ? `INSERT INTO journal_items
           (session_id, item_id, ordinal, kind, message_role, root, hidden, subagent_row, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        : `INSERT INTO journal_items
           (session_id, item_id, ordinal, kind, message_role, root, hidden, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const row of rows) {
      const values = [
        row.sessionId ?? 's1',
        `item-${row.ordinal}`,
        row.ordinal,
        String(row.body.kind ?? ''),
        String(row.body.role ?? ''),
        1,
        0,
        row.raw ?? JSON.stringify({ itemId: `item-${row.ordinal}`, body: row.body })
      ]
      if (withSubagent) values.splice(7, 0, 0)
      insert.run(...values)
    }
  }
  db.close()
  return {
    dir,
    dbPath,
    cleanup: () => rmSync(dir, { recursive: true, force: true })
  }
}

const user = (text: string): Record<string, unknown> => ({
  kind: 'message',
  role: 'user',
  blocks: [{ type: 'text', text }]
})
const reasoning = (text: string): Record<string, unknown> => ({
  kind: 'message',
  role: 'reasoning',
  blocks: [{ type: 'text', text }]
})
const tool = (input: unknown, output?: string): Record<string, unknown> => ({
  kind: 'tool-call',
  name: 'Bash',
  state: 'completed',
  input,
  output: output ? { head: output } : undefined
})

test('summarizeInput prefers common tool keys and stays one line', () => {
  assert.equal(summarizeInput({ command: 'npm test\n--watch' }), 'npm test')
  assert.equal(summarizeInput({ file_path: 'src/a.ts' }), 'src/a.ts')
  assert.equal(summarizeInput({ pattern: '**/*.ts', glob: 'x' }), '**/*.ts')
  assert.equal(summarizeInput('plain string'), 'plain string')
  assert.match(summarizeInput({ something: 'odd' }) ?? '', /something/)
  assert.equal(summarizeInput(null), undefined)
})

test('firstLine strips ANSI and picks the first non-empty line', () => {
  assert.equal(firstLine('\u001b[31mfirst\u001b[0m\nsecond'), 'first')
  assert.equal(firstLine('\n\n   spaced   out  \nnext'), 'spaced out')
  assert.equal(firstLine('x'.repeat(300)).length, 121)
})

test('the reader keeps only the current turn with thinking, detail and one output', { skip: skipSqlite }, () => {
  const db = createDb([
    { ordinal: 1, body: user('earlier question') },
    { ordinal: 2, body: reasoning('old thinking') },
    { ordinal: 3, body: tool({ command: 'old command' }, 'old output') },
    { ordinal: 4, body: user('hi') },
    { ordinal: 5, body: reasoning('thinking now') },
    { ordinal: 6, body: { kind: 'tool-call', name: 'Read', state: 'completed', input: { file_path: 'src/a.ts' } } },
    { ordinal: 7, body: tool({ command: 'npm test\n--watch' }, 'PASS 12\nmore lines') }
  ])
  try {
    const reader = new JournalProgressReader({ dbPath: db.dbPath, maxSteps: 8 })
    const progress = reader.read('s1')
    reader.close()
    assert.deepEqual(progress, {
      thinking: 'thinking now',
      steps: [
        { name: 'Read', state: 'completed', detail: 'src/a.ts' },
        { name: 'Bash', state: 'completed', detail: 'npm test', output: 'PASS 12' }
      ]
    })
  } finally {
    db.cleanup()
  }
})

test('the newest step keeps its output, older steps drop it', { skip: skipSqlite }, () => {
  const db = createDb([
    { ordinal: 1, body: user('go') },
    { ordinal: 2, body: tool({ command: 'one' }, 'first output') },
    { ordinal: 3, body: tool({ command: 'two' }, 'second output') }
  ])
  try {
    const reader = new JournalProgressReader({ dbPath: db.dbPath })
    const progress = reader.read('s1')
    reader.close()
    assert.equal(progress?.steps.length, 2)
    assert.equal(progress?.steps[0].output, undefined)
    assert.equal(progress?.steps[1].output, 'second output')
  } finally {
    db.cleanup()
  }
})

test('maxSteps keeps only the newest steps', { skip: skipSqlite }, () => {
  const db = createDb([
    { ordinal: 1, body: user('go') },
    { ordinal: 2, body: tool({ command: 'one' }, 'first') },
    { ordinal: 3, body: tool({ command: 'two' }, 'second') },
    { ordinal: 4, body: tool({ command: 'three' }, 'third') }
  ])
  try {
    const reader = new JournalProgressReader({ dbPath: db.dbPath, maxSteps: 2 })
    const progress = reader.read('s1')
    reader.close()
    assert.equal(progress?.steps.length, 2)
    assert.deepEqual(
      progress?.steps.map((step) => step.detail),
      ['two', 'three']
    )
    assert.equal(progress?.steps[0].output, undefined)
    assert.equal(progress?.steps[1].output, 'third')
  } finally {
    db.cleanup()
  }
})

test('a journal without a subagent_row column still works', { skip: skipSqlite }, () => {
  const db = createDb(
    [
      { ordinal: 1, body: user('go') },
      { ordinal: 2, body: tool({ command: 'ls' }) }
    ],
    { subagentColumn: false }
  )
  try {
    const reader = new JournalProgressReader({ dbPath: db.dbPath })
    const progress = reader.read('s1')
    reader.close()
    assert.equal(progress?.steps.length, 1)
    assert.equal(progress?.steps[0].detail, 'ls')
  } finally {
    db.cleanup()
  }
})

test('a missing database, missing table and bad JSON degrade to null', { skip: skipSqlite }, () => {
  const empty = createDb([], { table: false })
  try {
    const missing = new JournalProgressReader({ dbPath: join(empty.dir, 'nope.db') })
    assert.equal(missing.read('s1'), null)

    const noTable = new JournalProgressReader({ dbPath: empty.dbPath })
    assert.equal(noTable.read('s1'), null)
    noTable.close()
  } finally {
    empty.cleanup()
  }

  const bad = createDb([
    { ordinal: 1, body: user('go') },
    { ordinal: 2, body: {}, raw: '{not json' },
    { ordinal: 3, body: tool({ command: 'ok' }) }
  ])
  try {
    const reader = new JournalProgressReader({ dbPath: bad.dbPath })
    const progress = reader.read('s1')
    reader.close()
    assert.equal(progress?.steps.length, 1)
    assert.equal(progress?.steps[0].detail, 'ok')
  } finally {
    bad.cleanup()
  }
})

test('reading opens the journal read-only and does not modify it', { skip: skipSqlite }, () => {
  const db = createDb([
    { ordinal: 1, body: user('go') },
    { ordinal: 2, body: tool({ command: 'ls' }) }
  ])
  try {
    const reader = new JournalProgressReader({ dbPath: db.dbPath })
    reader.read('s1')
    reader.close()

    const verify = new DatabaseSync(db.dbPath)
    const row = verify.prepare('SELECT COUNT(*) AS n FROM journal_items').get() as { n: number }
    verify.close()
    assert.equal(row.n, 2)
  } finally {
    db.cleanup()
  }
})

test('回合水位仅读增量与可变尾行，原位更新、跨 user、切会话和截断均不带入上轮详情',
  { skip: skipSqlite }, () => {
    const db = createDb([
      { ordinal: 1, body: user('go') },
      { ordinal: 2, body: reasoning('first') },
      { ordinal: 3, body: tool({ command: 'build' }) },
      { ordinal: 4, body: tool({ command: 'test' }) },
      { ordinal: 1, sessionId: 's2', body: user('other') }
    ])
    const reader = new JournalProgressReader({ dbPath: db.dbPath })
    const writer = new DatabaseSync(db.dbPath)
    const cursor = {}
    try {
      const first = reader.read('s1', cursor)!
      assert.equal(first.steps.length, 2)
      const stmt = reader['queryStmt']!
      const read = stmt.all.bind(stmt)
      const counts: number[] = []
      stmt.all = (...args) => {
        const rows = read(...args)
        counts.push(rows.length)
        return rows
      }
      writer.prepare('UPDATE journal_items SET payload_json=? WHERE ordinal=4')
        .run(JSON.stringify({ itemId: 'item-4', body: tool({ command: 'test' }, 'passed') }))
      const next = reader.read('s1', cursor)!
      assert.equal(next.steps[1].output, 'passed')
      assert.equal(first.steps[1].output, undefined)
      assert.equal(next.thinking, 'first')
      const add = writer.prepare("INSERT INTO journal_items VALUES ('s1', 'item', ?, 'message', ?, 1, 0, 0, ?)")
      add.run(5, 'user', JSON.stringify(user('new')))
      add.run(6, 'reasoning', JSON.stringify(reasoning('next')))
      assert.deepEqual(reader.read('s1', cursor), { thinking: 'next', steps: [] })
      assert.deepEqual(counts, [1, 3])
      writer.exec('DELETE FROM journal_items WHERE ordinal > 3')
      assert.deepEqual(reader.read('s1', cursor), reader.read('s1'))
      assert.equal(reader.read('s2', cursor), null)
    } finally {
      writer.close()
      reader.close()
      db.cleanup()
    }
  })

test('日志截断后复用同一 ordinal，水位行换 ID 或缩短时不拼接旧思考', { skip: skipSqlite }, () => {
  for (const replaceId of [true, false]) {
    const db = createDb([
      { ordinal: 1, body: user('first') },
      { ordinal: 2, body: reasoning('old thinking') },
      { ordinal: 3, body: tool({ command: 'old command' }) }
    ])
    const reader = new JournalProgressReader({ dbPath: db.dbPath })
    const writer = new DatabaseSync(db.dbPath)
    const cursor = {}
    try {
      assert.equal(reader.read('s1', cursor)?.thinking, 'old thinking')
      writer.exec('DELETE FROM journal_items')
      writer.prepare("INSERT INTO journal_items VALUES ('s1', ?, 3, 'tool-call', '', 1, 0, 0, ?)")
        .run(replaceId ? 'new-item' : 'item-3', JSON.stringify(tool({ command: replaceId ? 'x'.repeat(100) : 'ls' })))
      assert.deepEqual(reader.read('s1', cursor), reader.read('s1'))
    } finally {
      writer.close()
      reader.close()
      db.cleanup()
    }
  }
})
