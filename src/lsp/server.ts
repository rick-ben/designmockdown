/**
 * A language server for DesignMockdown, over stdio.
 *
 * Scope is deliberately narrow: diagnose the buffer as you type, and complete component and
 * attribute names. No rename, no symbols, no formatting - `designmockdown fmt` already owns formatting and
 * a server that reformats on every keystroke would fight the user.
 *
 * The document is kept client-side and pushed in full on every change. DesignMockdown files are small
 * (the largest example is ~650 lines) and the parser is a whole-file parser, so incremental sync
 * would buy nothing but a class of desync bugs.
 *
 * No dependency: JSON-RPC 2.0 over Content-Length framing is a few dozen lines, and the project's
 * rule is no third-party runtime JS.
 */

import { parseDocument } from '../core/parser.ts'
import { resolve } from '../core/resolver.ts'
import { DesignMockdownError } from '../core/errors.ts'
import { CODES, errorToDiagnostic, fromLegacyWarning } from '../core/diagnostics.ts'
import { componentNames, componentSummaries } from '../components/registry.ts'

/** LSP speaks 0-based lines and characters; the parser speaks 1-based */
interface LspPosition {
  line: number
  character: number
}

interface LspDiagnostic {
  range: { start: LspPosition; end: LspPosition }
  severity: 1 | 2 | 3
  code: string
  source: 'designmockdown'
  message: string
}

interface CompletionItem {
  label: string
  kind: number
  detail?: string
  documentation?: string
  textEdit: { range: { start: LspPosition; end: LspPosition }; newText: string }
}

const COMPONENT_KIND = 7
const FIELD_KIND = 5
const KEYWORD_KIND = 14

/** Directives that start a line. Listed rather than derived: the parser's own gate is about futures */
const DIRECTIVES = ['@page', '@section', '@theme', '@define', '@state', '@anim', '@if', '@for']

export interface RpcMessage {
  jsonrpc?: string
  id?: number | string | null
  method?: string
  params?: unknown
}

export interface RpcReply {
  /** `undefined` means "no response" (a notification); `null` is a valid JSON-RPC result */
  response?: object | null
  notifications: object[]
}

/** 1-based position -> 0-based LSP position, clamped so a bad column cannot break the client */
function toPosition(line: number, character: number): LspPosition {
  return { line: Math.max(0, line - 1), character: Math.max(0, character - 1) }
}

/** Parse source text into LSP diagnostics; a parse failure is one diagnostic at its position */
export function diagnose(source: string, name: string): LspDiagnostic[] {
  let doc: ReturnType<typeof parseDocument>
  try {
    doc = parseDocument(source, name)
  } catch (e) {
    if (!(e instanceof DesignMockdownError)) throw e
    return [toLsp(errorToDiagnostic(e))]
  }

  const found = []
  for (const page of doc.pages) {
    try {
      const result = resolve(page)
      found.push(...result.diagnostics)
      // Warnings usually say "line N: ..." in their text; fromLegacyWarning pulls the line out and a
      // warning without one stays at line 1 instead of being dropped
      for (const w of result.warnings) found.push(fromLegacyWarning(w, CODES.generic))
    } catch (e) {
      if (!(e instanceof DesignMockdownError)) throw e
      found.push(errorToDiagnostic(e, page.title))
    }
  }
  return found.map(toLsp)
}

function toLsp(d: ReturnType<typeof errorToDiagnostic>): LspDiagnostic {
  const start = toPosition(d.pos?.line ?? 1, d.pos?.col ?? 1)
  return {
    range: { start, end: { line: start.line, character: start.character + 1 } },
    severity: d.severity === 'error' ? 1 : d.severity === 'warning' ? 2 : 3,
    code: d.code,
    source: 'designmockdown',
    message: d.hint ? `${d.message} (${d.hint})` : d.message,
  }
}

/** All completion items valid at `at`, given the whole document `text` */
export function completions(text: string, at: LspPosition): CompletionItem[] {
  const lines = text.split(/\r?\n/)
  const line = lines[at.line] ?? ''
  const before = line.slice(0, at.character)

  // Inside an attribute block: offer the attributes the component on this line accepts
  const openBrace = before.lastIndexOf('{')
  if (openBrace >= 0 && before.lastIndexOf('}') < openBrace) {
    const component = /^\s*@([\w-]+)/.exec(line)?.[1]
    const attrs = componentSummaries().find((c) => c.name === component)?.attrs ?? []
    const word = /([\w-]*)$/.exec(before)?.[1] ?? ''
    return attrs.map((a) => ({
      label: a,
      kind: FIELD_KIND,
      detail: `@${component}`,
      textEdit: {
        range: { start: { line: at.line, character: at.character - word.length }, end: at },
        newText: `${a}=`,
      },
    }))
  }

  // A component or directive, with or without the leading @
  const word = /@?([\w-]*)$/.exec(before)?.[1] ?? ''
  const start = at.character - word.length - (before.endsWith(`@${word}`) ? 1 : 0)
  const range = { start: { line: at.line, character: Math.max(0, start) }, end: at }
  const items: CompletionItem[] = []
  for (const name of [...componentNames()].sort()) {
    items.push({
      label: `@${name}`,
      kind: COMPONENT_KIND,
      detail: 'DesignMockdown 组件',
      textEdit: { range, newText: `@${name}` },
    })
  }
  for (const d of DIRECTIVES) {
    items.push({ label: d, kind: KEYWORD_KIND, detail: '指令', textEdit: { range, newText: d } })
  }
  const lower = word.toLowerCase()
  return items.filter((i) => lower === '' || i.label.toLowerCase().startsWith(`@${lower}`))
}

/** The per-document state a session holds */
export class LspSession {
  private documents = new Map<string, string>()

  /** Handle one message; returns the response and any notifications to send back */
  handle(msg: RpcMessage): RpcReply {
    const params = (msg.params ?? {}) as Record<string, unknown>
    switch (msg.method) {
      case 'initialize':
        return {
          notifications: [],
          response: {
            capabilities: {
              textDocumentSync: 1,
              completionProvider: { triggerCharacters: ['@', '{'] },
              hoverProvider: false,
            },
            serverInfo: { name: 'designmockdown', version: '0.2.0' },
          },
        }
      case 'initialized':
      case '$/cancelRequest':
        return { notifications: [] }

      case 'textDocument/didOpen': {
        const td = params.textDocument as { uri: string; text: string }
        this.documents.set(td.uri, td.text)
        return { notifications: [this.publish(td.uri)] }
      }

      case 'textDocument/didChange': {
        const td = params.textDocument as { uri: string }
        const changes = (params.contentChanges ?? []) as { text: string }[]
        // Full sync: the last change is the whole buffer
        this.documents.set(td.uri, changes[changes.length - 1]?.text ?? '')
        return { notifications: [this.publish(td.uri)] }
      }

      case 'textDocument/didSave': {
        const td = params.textDocument as { uri: string }
        const text = (params.text as string | undefined) ?? this.documents.get(td.uri)
        if (text !== undefined) this.documents.set(td.uri, text)
        return { notifications: [this.publish(td.uri)] }
      }

      case 'textDocument/didClose': {
        const td = params.textDocument as { uri: string }
        this.documents.delete(td.uri)
        return {
          notifications: [
            {
              jsonrpc: '2.0',
              method: 'textDocument/publishDiagnostics',
              params: { uri: td.uri, diagnostics: [] },
            },
          ],
        }
      }

      case 'textDocument/completion': {
        const td = params.textDocument as { uri: string }
        const position = params.position as LspPosition
        const text = this.documents.get(td.uri) ?? ''
        return { notifications: [], response: { isIncomplete: false, items: completions(text, position) } }
      }

      case 'shutdown':
        return { notifications: [], response: null }

      default:
        // An unanswered request hangs the client, so an unknown method gets an explicit error
        if (msg.id !== undefined) {
          return {
            notifications: [],
            response: { error: { code: -32601, message: `unsupported method ${msg.method ?? ''}` } },
          }
        }
        return { notifications: [] }
    }
  }

  private publish(uri: string): object {
    const text = this.documents.get(uri) ?? ''
    let diagnostics: LspDiagnostic[]
    try {
      diagnostics = diagnose(text, uri.split('/').pop() ?? 'untitled.dm')
    } catch (e) {
      // A server that throws on one buffer stops diagnosing everything after it, so report and go on
      diagnostics = [
        {
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
          severity: 1,
          code: 'DM9000',
          source: 'designmockdown',
          message: `internal error: ${String(e)}`,
        },
      ]
    }
    return { jsonrpc: '2.0', method: 'textDocument/publishDiagnostics', params: { uri, diagnostics } }
  }
}

/** Read Content-Length framed JSON messages out of a byte stream */
export class FrameReader {
  private buffer = Buffer.alloc(0)

  /** Feed bytes in; returns every complete message body that became available */
  push(chunk: Buffer): string[] {
    this.buffer = Buffer.concat([this.buffer, chunk])
    const bodies: string[] = []
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n')
      if (headerEnd < 0) return bodies
      const header = this.buffer.subarray(0, headerEnd).toString('ascii')
      const match = /content-length:\s*(\d+)/i.exec(header)
      if (!match) {
        // Without a length the frame cannot be delimited; drop the header and keep going
        this.buffer = this.buffer.subarray(headerEnd + 4)
        continue
      }
      const length = Number(match[1])
      const start = headerEnd + 4
      if (this.buffer.length < start + length) return bodies
      bodies.push(this.buffer.subarray(start, start + length).toString('utf8'))
      this.buffer = this.buffer.subarray(start + length)
    }
  }
}

/** Serialize one message with its Content-Length header */
export function frame(message: object): string {
  const body = JSON.stringify(message)
  return `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`
}

/** Run the server on stdio until the client says exit */
export function serveStdio(): void {
  const session = new LspSession()
  const reader = new FrameReader()

  const send = (message: object): void => {
    process.stdout.write(frame(message))
  }

  process.stdin.on('data', (chunk: Buffer) => {
    for (const body of reader.push(chunk)) {
      let msg: RpcMessage
      try {
        msg = JSON.parse(body) as RpcMessage
      } catch {
        continue
      }
      if (msg.method === 'exit') process.exit(0)
      const reply = session.handle(msg)
      for (const note of reply.notifications) send(note)
      if (msg.id !== undefined && reply.response !== undefined) {
        // `null` is a legitimate result (shutdown), so only `undefined` means "send nothing"
        const isError = reply.response !== null && 'error' in reply.response
        send({ jsonrpc: '2.0', id: msg.id, ...(isError ? reply.response : { result: reply.response }) })
      }
    }
  })

  process.stdin.on('end', () => process.exit(0))
}
