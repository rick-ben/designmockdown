/**
 * DesignMockdown for VS Code: diagnostics and completion from `designmockdown lsp`.
 *
 * Deliberately dependency-free. `vscode-languageclient` would do this in a few lines, but it is a
 * bundled npm dependency, and the project rule is no third-party runtime JS beyond the two sanctioned
 * exceptions (bootstrap-icons, CodeMirror 5 UMD). All we need is a JSON-RPC pipe and two mappings.
 *
 * The server is a child process speaking Content-Length framed JSON on stdio. If the binary is not
 * on PATH the extension stays silent rather than showing an error on every keystroke: highlighting
 * and snippets still work without it.
 */

const cp = require('node:child_process')
const vscode = require('vscode')

let child = null
let nextId = 1
const pending = new Map()
const diagnostics = vscode.languages.createDiagnosticCollection('designmockdown')
const SEVERITY = [vscode.DiagnosticSeverity.Error, vscode.DiagnosticSeverity.Warning, vscode.DiagnosticSeverity.Information]

function frame(message) {
  const body = JSON.stringify(message)
  return `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`
}

function send(message) {
  if (!child || !child.stdin.writable) return
  child.stdin.write(frame(message))
}

function request(method, params) {
  const id = nextId++
  return new Promise((resolve) => {
    pending.set(id, resolve)
    send({ jsonrpc: '2.0', id, method, params })
  })
}

function start(uri) {
  const configured = vscode.workspace.getConfiguration('designmockdown').get('lspCommand', 'designmockdown lsp')
  const [command, ...args] = configured.split(/\s+/)
  try {
    child = cp.spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], shell: process.platform === 'win32' })
  } catch {
    return
  }
  child.on('error', () => {
    child = null
  })
  child.on('exit', () => {
    child = null
    diagnostics.clear()
  })

  let buffer = Buffer.alloc(0)
  child.stdout.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    for (;;) {
      const headerEnd = buffer.indexOf('\r\n\r\n')
      if (headerEnd < 0) return
      const header = buffer.subarray(0, headerEnd).toString('ascii')
      const match = /content-length:\s*(\d+)/i.exec(header)
      if (!match) {
        buffer = buffer.subarray(headerEnd + 4)
        continue
      }
      const length = Number(match[1])
      const start = headerEnd + 4
      if (buffer.length < start + length) return
      const body = buffer.subarray(start, start + length).toString('utf8')
      buffer = buffer.subarray(start + length)
      let message
      try {
        message = JSON.parse(body)
      } catch {
        continue
      }
      handle(message, uri)
    }
  })

  send({
    jsonrpc: '2.0',
    id: nextId++,
    method: 'initialize',
    params: { processId: process.pid, rootUri: null, capabilities: {} },
  })
  send({ jsonrpc: '2.0', method: 'initialized', params: {} })

  // Whatever is already open gets pushed once, so the first file is diagnosed without a keystroke
  for (const doc of vscode.workspace.textDocuments) {
    if (doc.languageId === 'designmockdown') send({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument: { uri: doc.uri.toString(), languageId: 'designmockdown', version: doc.version, text: doc.getText() } } })
  }
}

function handle(message, uri) {
  if (message.id !== undefined && pending.has(message.id)) {
    const resolve = pending.get(message.id)
    pending.delete(message.id)
    resolve(message.result)
    return
  }
  if (message.method === 'textDocument/publishDiagnostics') {
    const params = message.params
    const list = (params.diagnostics || []).map((d) => {
      const range = new vscode.Range(d.range.start.line, d.range.start.character, d.range.end.line, d.range.end.character)
      const item = new vscode.Diagnostic(range, d.message, SEVERITY[(d.severity || 1) - 1] || vscode.DiagnosticSeverity.Error)
      item.code = d.code
      item.source = 'designmockdown'
      return item
    })
    diagnostics.set(vscode.Uri.parse(params.uri || (uri && uri.toString()) || ''), list)
  }
}

function activate(context) {
  start()

  const push = (doc) =>
    send({
      jsonrpc: '2.0',
      method: 'textDocument/didChange',
      params: { textDocument: { uri: doc.uri.toString(), version: doc.version }, contentChanges: [{ text: doc.getText() }] },
    })

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (doc.languageId !== 'designmockdown') return
      send({ jsonrpc: '2.0', method: 'textDocument/didOpen', params: { textDocument: { uri: doc.uri.toString(), languageId: 'designmockdown', version: doc.version, text: doc.getText() } } })
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.languageId === 'designmockdown') push(e.document)
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.languageId === 'designmockdown') send({ jsonrpc: '2.0', method: 'textDocument/didSave', params: { textDocument: { uri: doc.uri.toString() }, text: doc.getText() } })
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (doc.languageId !== 'designmockdown') return
      send({ jsonrpc: '2.0', method: 'textDocument/didClose', params: { textDocument: { uri: doc.uri.toString() } } })
      diagnostics.delete(doc.uri)
    }),
    // Completion is asked of the server rather than kept as a second list here: two lists drift
    vscode.languages.registerCompletionItemProvider(
      { language: 'designmockdown' },
      {
        async provideCompletionItems(document, position) {
          const result = await request('textDocument/completion', {
            textDocument: { uri: document.uri.toString() },
            position: { line: position.line, character: position.character },
          })
          if (!result || !result.items) return []
          return result.items.map((item) => {
            const completion = new vscode.CompletionItem(item.label, item.kind === 14 ? vscode.CompletionItemKind.Keyword : vscode.CompletionItemKind.Class)
            completion.detail = item.detail
            completion.insertText = item.textEdit.newText
            completion.range = new vscode.Range(
              item.textEdit.range.start.line,
              item.textEdit.range.start.character,
              item.textEdit.range.end.line,
              item.textEdit.range.end.character,
            )
            return completion
          })
        },
      },
      '@',
      '{',
    ),
    diagnostics,
    { dispose: () => child && child.kill() },
  )
}

function deactivate() {
  if (child) child.kill()
  child = null
}

module.exports = { activate, deactivate }
