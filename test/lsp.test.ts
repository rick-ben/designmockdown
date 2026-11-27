import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { FrameReader, LspSession, completions, diagnose, frame } from '../src/lsp/server.ts'

const URI = 'file:///w/login.dm'

function sessionWith(text: string): LspSession {
  const session = new LspSession()
  session.handle({
    jsonrpc: '2.0',
    method: 'textDocument/didOpen',
    params: { textDocument: { uri: URI, languageId: 'designmockdown', version: 1, text } },
  })
  return session
}

test('initialize advertises full sync and completion', () => {
  const reply = new LspSession().handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
  const capabilities = (reply.response as { capabilities: Record<string, unknown> }).capabilities
  assert.equal(capabilities.textDocumentSync, 1)
  assert.deepEqual(capabilities.completionProvider, { triggerCharacters: ['@', '{'] })
})

test('a parse error becomes a diagnostic at its own line', () => {
  // An unclosed attribute block on line 2: the parser knows exactly where it is
  const diagnostics = diagnose('@page 首页\n@col {\n', 'x.dm')
  assert.equal(diagnostics.length, 1)
  const first = diagnostics[0]
  assert.equal(first.severity, 1)
  assert.equal(first.source, 'designmockdown')
  // 0-based for the client: the second line of the source is line 1
  assert.equal(first.range.start.line, 1)
  assert.match(first.message, /unclosed/)
})

test('@nope is reported with a hint, and the position points at line 2', () => {
  const diagnostics = diagnose('@page 首页\n@nope 不存在\n', 'x.dm')
  const unknown = diagnostics.find((d) => d.code === 'DM1002')
  assert.ok(unknown, 'the unknown component must be diagnosed')
  assert.equal(unknown.range.start.line, 1)
  assert.match(unknown.message, /@nope/)
  assert.match(unknown.message, /did you mean|@code|@text/, 'the hint should suggest a real component')
})

test('a valid document produces no error diagnostics', () => {
  const diagnostics = diagnose('@page 首页\n@text 你好\n@button 提交\n', 'x.dm')
  assert.equal(diagnostics.filter((d) => d.severity === 1).length, 0)
})

test('didChange replaces the buffer and republishes diagnostics', () => {
  const session = sessionWith('@page 首页\n@text 你好\n')
  const reply = session.handle({
    jsonrpc: '2.0',
    method: 'textDocument/didChange',
    params: { textDocument: { uri: URI, version: 2 }, contentChanges: [{ text: '@page 首页\n@nope 坏\n' }] },
  })
  const note = reply.notifications[0] as { method: string; params: { diagnostics: { code: string }[] } }
  assert.equal(note.method, 'textDocument/publishDiagnostics')
  assert.ok(note.params.diagnostics.some((d) => d.code === 'DM1002'))
})

test('didClose clears the diagnostics', () => {
  const session = sessionWith('@page 首页\n@nope 坏\n')
  const reply = session.handle({
    jsonrpc: '2.0',
    method: 'textDocument/didClose',
    params: { textDocument: { uri: URI } },
  })
  const note = reply.notifications[0] as { params: { diagnostics: unknown[] } }
  assert.deepEqual(note.params.diagnostics, [])
})

test('completion offers components and directives, replacing the typed word', () => {
  const items = completions('@page 首页\n@but', { line: 1, character: 4 })
  const labels = items.map((i) => i.label)
  assert.ok(labels.includes('@button'), '@but should suggest @button')
  // A typed prefix filters the list, so a directive that does not match is not offered
  assert.equal(labels.includes('@page'), false)
  const button = items.find((i) => i.label === '@button')!
  assert.deepEqual(button.textEdit.range, {
    start: { line: 1, character: 0 },
    end: { line: 1, character: 4 },
  })
  assert.equal(button.textEdit.newText, '@button')
})

test('completion after a bare @ lists every component and directive', () => {
  const items = completions('@page 首页\n@', { line: 1, character: 1 })
  const labels = items.map((i) => i.label)
  assert.ok(labels.includes('@button'))
  assert.ok(labels.includes('@page'), 'directives are offered too')
  // The typed @ is part of the replaced range, so the client never ends up with @@button
  const button = items.find((i) => i.label === '@button')!
  assert.deepEqual(button.textEdit.range, { start: { line: 1, character: 0 }, end: { line: 1, character: 1 } })
  assert.equal(button.textEdit.newText, '@button')
})

test('completion inside an attribute block offers that component attributes', () => {
  const line = '@button 提交 {'
  const items = completions(`@page 首页\n${line}`, { line: 1, character: line.length })
  const labels = items.map((i) => i.label)
  assert.ok(labels.length > 0, 'the button should have attributes to offer')
  assert.ok(labels.includes('p'), `expected padding among ${labels.join(', ')}`)
  assert.equal(items[0].textEdit.newText.endsWith('='), true)
})

test('an unknown method is answered with a JSON-RPC error instead of hanging', () => {
  const reply = new LspSession().handle({ jsonrpc: '2.0', id: 7, method: 'textDocument/rename' })
  const response = reply.response as { error?: { code: number } }
  assert.equal(response.error?.code, -32601)
})

test('frames round-trip through the reader, including a split header', () => {
  const reader = new FrameReader()
  const raw = Buffer.from(frame({ jsonrpc: '2.0', method: 'initialize' }), 'utf8')
  // Feed it in two pieces to prove the reader holds partial frames
  assert.deepEqual(reader.push(raw.subarray(0, 7)), [])
  const bodies = reader.push(raw.subarray(7))
  assert.equal(bodies.length, 1)
  assert.equal(JSON.parse(bodies[0]).method, 'initialize')
})

test('the CLI exposes `designmockdown lsp` and speaks JSON-RPC on stdio', () => {
  const input =
    frame({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) +
    frame({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: { textDocument: { uri: URI, languageId: 'designmockdown', version: 1, text: '@page 首页\n@nope 坏\n' } },
    }) +
    frame({ jsonrpc: '2.0', id: 2, method: 'shutdown' }) +
    frame({ jsonrpc: '2.0', method: 'exit' })

  const run = spawnSync('node', ['src/cli.ts', 'lsp'], {
    cwd: process.cwd(),
    input,
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert.equal(run.status, 0, run.stderr)
  const bodies: string[] = []
  const reader = new FrameReader()
  bodies.push(...reader.push(Buffer.from(run.stdout, 'utf8')))
  const messages = bodies.map((b) => JSON.parse(b) as { id?: number; result?: unknown; method?: string })

  const init = messages.find((m) => m.id === 1)!
  assert.ok(init.result, 'initialize must answer with a result')
  const diag = messages.find((m) => m.method === 'textDocument/publishDiagnostics') as
    | { params: { diagnostics: { code: string }[] } }
    | undefined
  assert.ok(diag, 'didOpen must publish diagnostics')
  assert.ok(diag.params.diagnostics.some((d) => d.code === 'DM1002'))
  const shutdown = messages.find((m) => m.id === 2)!
  assert.equal(shutdown.result, null)
})
