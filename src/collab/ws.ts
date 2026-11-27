/**
 * Minimal WebSocket server (RFC 6455 subset).
 *
 * The project rule is "no third-party runtime JS dependencies", and the only sanctioned exception is
 * bootstrap-icons (a pure asset, no code). Yjs would be a second exception, so this module
 * implements just enough of the protocol for the collaboration layer instead:
 *
 *   - the HTTP upgrade handshake (SHA-1 of the key plus the RFC GUID)
 *   - server -> client frames, unmasked
 *   - client -> server frames, masked, with the 7/16/64-bit length forms
 *
 * Text frames only. Binary frames, fragmentation, extensions and per-message deflate are all out of
 * scope: the collaboration protocol is small JSON messages, and a partial implementation that is
 * honest about its limits beats a dependency that drags in a build step.
 *
 * Deliberately NOT implemented: ping/pong keepalive, close frames with a reason code, and
 * fragmentation. A client that sends those gets its frame dropped rather than a crash.
 */

import { createHash } from 'node:crypto'
import type { Server } from 'node:http'

/** The fixed GUID from RFC 6455 section 1.3 */
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

export interface WsConnection {
  readonly id: string
  send(data: string): void
  close(): void
  onMessage(cb: (data: string) => void): void
  onClose(cb: () => void): void
}

type Handler = (conn: WsConnection, req: { url: string }) => void

/** Attach a WebSocket endpoint to an existing http server */
export function attachWebSocket(server: Server, path: string, onConnection: Handler): void {
  server.on('upgrade', (req, socket) => {
    const url = (req.url ?? '/').split('?')[0]
    if (url !== path) {
      socket.destroy()
      return
    }
    const key = req.headers['sec-websocket-key']
    if (typeof key !== 'string') {
      socket.destroy()
      return
    }
    const accept = createHash('sha1').update(key + WS_GUID).digest('base64')
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n'),
    )
    const conn = makeConnection(socket as unknown as import('node:stream').Duplex)
    onConnection(conn, { url: req.url ?? '/' })
  })
}

function makeConnection(socket: import('node:stream').Duplex): WsConnection {
  let id = Math.random().toString(36).slice(2, 10)
  let buffer: Buffer = Buffer.alloc(0)
  const messageCbs: ((data: string) => void)[] = []
  const closeCbs: (() => void)[] = []
  let closed = false

  socket.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk])
    // A frame may arrive split across TCP segments, so keep parsing until the buffer runs dry
    for (;;) {
      const frame = decodeFrame(buffer)
      if (!frame) break
      buffer = buffer.subarray(frame.consumed)
      if (frame.opcode === 0x8) {
        finish()
        return
      }
      if (frame.opcode === 0x1 && frame.payload.length > 0) {
        for (const cb of messageCbs) cb(frame.payload.toString('utf8'))
      }
    }
  })

  socket.on('error', finish)
  socket.on('close', finish)

  function finish(): void {
    if (closed) return
    closed = true
    for (const cb of closeCbs) cb()
    socket.destroy()
  }

  return {
    get id() {
      return id
    },
    set id(v: string) {
      id = v
    },
    send(data: string): void {
      if (closed) return
      try {
        socket.write(encodeFrame(data))
      } catch {
        finish()
      }
    },
    close(): void {
      if (closed) return
      try {
        socket.write(encodeCloseFrame())
      } catch {
        /* already gone */
      }
      finish()
    },
    onMessage(cb): void {
      messageCbs.push(cb)
    },
    onClose(cb): void {
      closeCbs.push(cb)
    },
  }
}

interface Frame {
  opcode: number
  payload: Buffer
  /** Bytes consumed from the buffer, so the caller can slice the remainder */
  consumed: number
}

/** Decode one frame, or return null when the buffer does not yet hold a whole one */
function decodeFrame(buf: Buffer): Frame | null {
  if (buf.length < 2) return null
  const first = buf[0]
  const second = buf[1]
  const opcode = first & 0x0f
  const masked = (second & 0x80) !== 0
  let len = second & 0x7f
  let offset = 2

  if (len === 126) {
    if (buf.length < offset + 2) return null
    len = buf.readUInt16BE(offset)
    offset += 2
  } else if (len === 127) {
    if (buf.length < offset + 8) return null
    // Read as BigInt then narrow: a 64-bit length beyond 2^53 is not a real message here
    const big = buf.readBigUInt64BE(offset)
    if (big > BigInt(Number.MAX_SAFE_INTEGER)) return null
    len = Number(big)
    offset += 8
  }

  let mask: Buffer | null = null
  if (masked) {
    if (buf.length < offset + 4) return null
    mask = buf.subarray(offset, offset + 4)
    offset += 4
  }

  if (buf.length < offset + len) return null
  let payload = buf.subarray(offset, offset + len)
  if (mask) {
    const unmasked = Buffer.allocUnsafe(len)
    for (let i = 0; i < len; i++) unmasked[i] = payload[i] ^ mask[i % 4]
    payload = unmasked
  }
  return { opcode, payload, consumed: offset + len }
}

/** Encode a server -> client text frame (never masked, per RFC 6455 section 5.1) */
function encodeFrame(data: string): Buffer {
  const payload = Buffer.from(data, 'utf8')
  const len = payload.length
  let header: Buffer
  if (len < 126) {
    header = Buffer.allocUnsafe(2)
    header[0] = 0x81
    header[1] = len
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4)
    header[0] = 0x81
    header[1] = 126
    header.writeUInt16BE(len, 2)
  } else {
    header = Buffer.allocUnsafe(10)
    header[0] = 0x81
    header[1] = 127
    header.writeBigUInt64BE(BigInt(len), 2)
  }
  return Buffer.concat([header, payload])
}

function encodeCloseFrame(): Buffer {
  const header = Buffer.allocUnsafe(2)
  header[0] = 0x88
  header[1] = 0
  return header
}
