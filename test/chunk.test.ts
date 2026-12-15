import test from 'node:test'
import assert from 'node:assert/strict'
import { chunkText, stripAnsi } from '../src/chunk'

function bodyOf(chunk: string): string {
  return chunk.replace(/^\(\d+\/\d+\) /, '')
}

test('ANSI escapes and control characters are removed', () => {
  assert.equal(stripAnsi('\u001b[31mred\u001b[0m and \u001b]0;title\u0007plain'), 'red and plain')
})

test('a short reply is one unprefixed chunk', () => {
  assert.deepEqual(chunkText('hello'), ['hello'])
})

test('empty text has no chunks', () => {
  assert.deepEqual(chunkText('   \n  '), [])
})

test('long text is split with (i/n) prefixes and no body over the limit', () => {
  const line = `${'x'.repeat(60)}\n`
  const text = line.repeat(100)
  const chunks = chunkText(text, 400)
  assert.ok(chunks.length > 1)
  for (const chunk of chunks) {
    assert.match(chunk, /^\(\d+\/\d+\) /)
    assert.ok(bodyOf(chunk).length <= 400, `chunk body ${bodyOf(chunk).length} > 400`)
  }
  assert.ok(chunks[0].startsWith(`(1/${chunks.length}) `))
})

test('a single huge line is hard-split', () => {
  const chunks = chunkText('a'.repeat(2500), 1000)
  assert.equal(chunks.length, 3)
  for (const chunk of chunks) assert.ok(bodyOf(chunk).length <= 1000)
  const joined = chunks.map((chunk) => bodyOf(chunk)).join('')
  assert.equal(joined, 'a'.repeat(2500))
})

test('an open code fence is closed and reopened at a boundary', () => {
  const code = Array.from({ length: 120 }, (_, index) => `const value${index} = ${index}\n`).join('')
  const text = `before\n\`\`\`ts\n${code}\`\`\`\nafter\n`
  const chunks = chunkText(text, 400)
  assert.ok(chunks.length > 1)
  for (const chunk of chunks) {
    const fences = (bodyOf(chunk).match(/```/g) ?? []).length
    assert.equal(fences % 2, 0, `unbalanced fence in chunk: ${JSON.stringify(chunk.slice(0, 40))}`)
  }
  assert.ok(chunks.every((chunk) => bodyOf(chunk).length <= 400))
})

test('重开代码围栏和闭合标记都计入 4000 字符正文预算', () => {
  const text = 'before\n```typescript\nfirst\n' + 'x'.repeat(3995) + '\n```\n'
  const bodies = chunkText(text).map(bodyOf)
  assert.ok(bodies.every(body => body.length <= 4000))
  assert.equal(bodies.join('').match(/x/g)?.length, 3995)
  assert.equal(bodies.join('').replaceAll('```\n```typescript\n', ''), text)
})

test('超长围栏信息和极小预算仍能推进并保留原文', () => {
  for (const limit of [1, 8, 32]) {
    const text = '```' + 'a'.repeat(100) + '\nvalue\n```'
    const bodies = chunkText(text, limit).map(bodyOf)
    assert.ok(bodies.every(body => body.length <= limit))
    assert.equal(bodies.join(''), text)
  }
})
