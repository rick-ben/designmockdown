import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { connect, type Socket } from 'node:net'
import { Room, parseClientMessage, encodeServerMessage, peerColor, PEER_COLORS, type ServerMessage } from '../src/collab/room.ts'
import { createCollab, roomNameFrom, COLLAB_PATH } from '../src/collab/index.ts'

// --- protocol -------------------------------------------------------------

test('a valid hello is parsed', () => {
  assert.deepEqual(parseClientMessage('{"t":"hello","name":"林韵"}'), { t: 'hello', name: '林韵' })
})

test('a long name is truncated', () => {
  const msg = parseClientMessage(`{"t":"hello","name":"${'x'.repeat(100)}"}`)
  assert.equal(msg?.t === 'hello' && msg.name.length, 40)
})

test('a valid edit is parsed', () => {
  assert.deepEqual(parseClientMessage('{"t":"edit","base":3,"text":"abc"}'), { t: 'edit', base: 3, text: 'abc' })
})

test('an edit with a non-numeric base is rejected', () => {
  assert.equal(parseClientMessage('{"t":"edit","base":"3","text":"abc"}'), null)
})

test('a valid presence is parsed', () => {
  assert.deepEqual(parseClientMessage('{"t":"presence","cursor":12,"selection":[1,5]}'), {
    t: 'presence',
    cursor: 12,
    selection: [1, 5],
  })
})

test('presence without a selection is accepted', () => {
  assert.deepEqual(parseClientMessage('{"t":"presence","cursor":0}'), { t: 'presence', cursor: 0, selection: null })
})

test('malformed JSON is rejected, not thrown', () => {
  assert.equal(parseClientMessage('not json'), null)
  assert.equal(parseClientMessage(''), null)
  assert.equal(parseClientMessage('[]'), null)
  assert.equal(parseClientMessage('null'), null)
})

test('an unknown message type is rejected', () => {
  assert.equal(parseClientMessage('{"t":"nope"}'), null)
})

test('server messages round-trip through JSON', () => {
  const msg: ServerMessage = { t: 'welcome', id: 'a', version: 1, text: 'x', peers: [] }
  assert.deepEqual(JSON.parse(encodeServerMessage(msg)), msg)
})

test('peer colours are stable and distinct for the first eight peers', () => {
  const seen = new Set<string>()
  for (let i = 0; i < PEER_COLORS.length; i++) {
    const c = peerColor(i)
    assert.ok(!seen.has(c), `colour ${c} repeats`)
    seen.add(c)
  }
})

test('peer colours wrap rather than run out', () => {
  assert.equal(peerColor(PEER_COLORS.length), peerColor(0))
})

// --- room -----------------------------------------------------------------

test('a room starts empty with version 0', () => {
  const r = new Room('login')
  assert.equal(r.text, '')
  assert.equal(r.version, 0)
  assert.equal(r.size, 0)
})

test('join registers a peer and assigns a colour', () => {
  const r = new Room('login')
  const a = r.join('a', '甲')
  const b = r.join('b', '乙')
  assert.equal(r.size, 2)
  assert.equal(a.name, '甲')
  assert.notEqual(a.color, b.color, 'two peers must not share a colour')
})

test('an empty name falls back to a placeholder', () => {
  const r = new Room('login')
  assert.equal(r.join('a', '').name, '匿名')
})

test('leave removes the peer', () => {
  const r = new Room('login')
  r.join('a', '甲')
  assert.equal(r.leave('a')?.name, '甲')
  assert.equal(r.size, 0)
  assert.equal(r.leave('missing'), undefined)
})

test('an edit with the current base version is applied and bumps the version', () => {
  const r = new Room('login', 'abc')
  assert.equal(r.edit(0, 'abcd'), 1)
  assert.equal(r.text, 'abcd')
  assert.equal(r.version, 1)
})

test('an edit with a stale base version is rejected', () => {
  const r = new Room('login', 'abc')
  r.edit(0, 'abcd')
  // base 0 is now stale; the second writer must be told, not silently merged
  assert.equal(r.edit(0, 'zzzz'), null)
  assert.equal(r.text, 'abcd', 'a rejected edit must not change the document')
})

test('presence is stored per peer', () => {
  const r = new Room('login')
  r.join('a', '甲')
  r.setPresence('a', { cursor: 42, selection: [1, 9] })
  assert.equal(r.get('a')?.cursor, 42)
  assert.deepEqual(r.get('a')?.selection, [1, 9])
})

test('canvas presence carries the page and element', () => {
  const r = new Room('login')
  r.join('a', '甲')
  r.setPresence('a', { page: '首页', node: 'card-2' })
  assert.equal(r.get('a')?.page, '首页')
  assert.equal(r.get('a')?.node, 'card-2')
  // Clearing the selection keeps the page: the peer is still looking somewhere
  r.setPresence('a', { page: '首页', node: null })
  assert.equal(r.get('a')?.node, null)
})

test('presence for an unknown peer is ignored', () => {
  const r = new Room('login')
  r.setPresence('ghost', { cursor: 1 })
  assert.equal(r.size, 0)
})

// --- room naming ----------------------------------------------------------

test('a room name comes from the query string', () => {
  assert.equal(roomNameFrom('/__designmockdown/collab?room=login'), 'login')
})

test('a missing room falls back to default', () => {
  assert.equal(roomNameFrom('/__designmockdown/collab'), 'default')
  assert.equal(roomNameFrom('/__designmockdown/collab?other=1'), 'default')
})

test('a room name is sanitised so it cannot escape into a path', () => {
  assert.equal(roomNameFrom('/__designmockdown/collab?room=../../etc/passwd'), 'etcpasswd')
  assert.equal(roomNameFrom('/__designmockdown/collab?room='), 'default')
})

// --- registry -------------------------------------------------------------

test('rooms are created on demand and listed', () => {
  const server = createServer()
  const collab = createCollab(server)
  collab.room('login', '@page Login')
  collab.room('dashboard')
  assert.deepEqual(collab.rooms().sort(), ['dashboard', 'login'])
  server.close()
})

test('the same room name returns the same room', () => {
  const server = createServer()
  const collab = createCollab(server)
  assert.equal(collab.room('login'), collab.room('login'))
  server.close()
})

test('reset drops every room', () => {
  const server = createServer()
  const collab = createCollab(server)
  collab.room('a')
  collab.room('b')
  collab.reset()
  assert.deepEqual(collab.rooms(), [])
  server.close()
})

// --- wire protocol --------------------------------------------------------

/** Perform the RFC 6455 handshake and return the accepted key */
function handshakeKey(): string {
  return createHash('sha1')
    .update('dGhlIHNhbXBsZSBub25jZQ==' + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64')
}

/** Encode a masked client -> server text frame */
function clientFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8')
  const mask = Buffer.from([0x11, 0x22, 0x33, 0x44])
  const masked = Buffer.allocUnsafe(payload.length)
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4]
  const header = Buffer.allocUnsafe(6)
  header[0] = 0x81
  header[1] = 0x80 | payload.length
  mask.copy(header, 2)
  return Buffer.concat([header, masked])
}

/** Decode one server -> client text frame */
function decodeServerFrame(buf: Buffer): { payload: string; consumed: number } | null {
  if (buf.length < 2) return null
  const len = buf[1] & 0x7f
  let offset = 2
  let realLen = len
  if (len === 126) {
    if (buf.length < 4) return null
    realLen = buf.readUInt16BE(2)
    offset = 4
  } else if (len === 127) {
    if (buf.length < 10) return null
    realLen = Number(buf.readBigUInt64BE(2))
    offset = 10
  }
  if (buf.length < offset + realLen) return null
  return { payload: buf.subarray(offset, offset + realLen).toString('utf8'), consumed: offset + realLen }
}

/**
 * Connect, handshake, and collect every server frame until `done` resolves.
 *
 * The socket is destroyed on both paths so a failing test cannot leave a handle that keeps the
 * process alive.
 */
async function withPeer(
  server: Server,
  url: string,
  onFrames: (frames: Record<string, unknown>[], socket: Socket) => Promise<void> | void,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = connect((server.address() as { port: number }).port, '127.0.0.1', () => {
      socket.write(
        [
          `GET ${url} HTTP/1.1`,
          'Host: 127.0.0.1',
          'Upgrade: websocket',
          'Connection: Upgrade',
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
          'Sec-WebSocket-Version: 13',
          '\r\n',
        ].join('\r\n'),
      )
    })

    let handshaken = false
    let buffer: Buffer = Buffer.alloc(0)
    const frames: Record<string, unknown>[] = []

    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk])
      if (!handshaken) {
        const end = buffer.indexOf('\r\n\r\n')
        if (end === -1) return
        const head = buffer.subarray(0, end).toString('utf8')
        assert.match(head, /101 Switching Protocols/)
        assert.ok(head.includes(`Sec-WebSocket-Accept: ${handshakeKey()}`), 'the accept key must match RFC 6455')
        buffer = buffer.subarray(end + 4)
        handshaken = true
        // Fall through: the server may have already sent frames in the same TCP segment as the
        // handshake response, and returning here would leave them unparsed
      }
      for (;;) {
        const f = decodeServerFrame(buffer)
        if (!f) break
        buffer = buffer.subarray(f.consumed)
        frames.push(JSON.parse(f.payload))
      }
    })

    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error('timed out waiting for frames'))
    }, 5000)

    void Promise.resolve(onFrames(frames, socket)).then(
      () => {
        clearTimeout(timer)
        socket.destroy()
        resolve()
      },
      (e) => {
        clearTimeout(timer)
        socket.destroy()
        reject(e)
      },
    )
  })
}

/**
 * Resolve as soon as `frames` contains a message satisfying `pred`.
 *
 * A short poll interval rather than an event subscription: the frame array is shared and the
 * predicate is cheap, and a 2ms poll keeps the suite fast without a second notification channel.
 */
function waitFor(frames: Record<string, unknown>[], pred: (m: Record<string, unknown>) => boolean): Promise<void> {
  if (frames.some(pred)) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const timer = setInterval(() => {
      if (frames.some(pred)) {
        clearInterval(timer)
        resolve()
      }
    }, 2)
    setTimeout(() => {
      clearInterval(timer)
      reject(new Error('expected frame never arrived'))
    }, 4000)
  })
}

test('the handshake completes and the peer is welcomed', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      const welcome = frames.find((m) => m.t === 'welcome')!
      assert.equal(welcome.version, 0)
      assert.equal(welcome.text, '')
      assert.ok(Array.isArray(welcome.peers))
    })
  } finally {
    server.close()
  }
})

test('a hello sets the peer name and broadcasts the peer list', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      socket.write(clientFrame(JSON.stringify({ t: 'hello', name: '林韵' })))
      await waitFor(frames, (m) => m.t === 'peers')
      const peers = (frames.find((m) => m.t === 'peers')!.peers as { name: string }[])
      assert.ok(peers.some((p) => p.name === '林韵'))
    })
  } finally {
    server.close()
  }
})

test('an edit is applied and broadcast with the new version', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      socket.write(clientFrame(JSON.stringify({ t: 'edit', base: 0, text: '@page Login' })))
      await waitFor(frames, (m) => m.t === 'edit')
      const edit = frames.find((m) => m.t === 'edit')!
      assert.equal(edit.version, 1)
      assert.equal(edit.text, '@page Login')
    })
  } finally {
    server.close()
  }
})

test('a stale edit is rejected with the current version', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      socket.write(clientFrame(JSON.stringify({ t: 'edit', base: 0, text: 'a' })))
      await waitFor(frames, (m) => m.t === 'edit')
      // base 0 is now stale
      socket.write(clientFrame(JSON.stringify({ t: 'edit', base: 0, text: 'b' })))
      await waitFor(frames, (m) => m.t === 'reject')
      const reject = frames.find((m) => m.t === 'reject')!
      assert.equal(reject.base, 0)
      assert.equal(reject.version, 1)
    })
  } finally {
    server.close()
  }
})

test('presence is broadcast to the sender too, so the UI can echo it', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      socket.write(clientFrame(JSON.stringify({ t: 'presence', cursor: 7, selection: null })))
      await waitFor(frames, (m) => m.t === 'presence')
      const p = frames.find((m) => m.t === 'presence')!
      assert.equal(p.cursor, 7)
    })
  } finally {
    server.close()
  }
})

test('a ping is answered with a pong', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      socket.write(clientFrame(JSON.stringify({ t: 'ping' })))
      await waitFor(frames, (m) => m.t === 'pong')
    })
  } finally {
    server.close()
  }
})

test('a malformed frame does not kill the connection', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  try {
    await withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
      await waitFor(frames, (m) => m.t === 'welcome')
      socket.write(clientFrame('this is not json'))
      socket.write(clientFrame(JSON.stringify({ t: 'ping' })))
      // The connection must still answer the valid frame that follows the bad one
      await waitFor(frames, (m) => m.t === 'pong')
    })
  } finally {
    server.close()
  }
})

test('two peers in one room see each other', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as { port: number }).port
  try {
    const seen: Record<string, unknown>[][] = [[], []]
    await Promise.all(
      [0, 1].map((i) =>
        withPeer(server, `${COLLAB_PATH}?room=login`, async (frames, socket) => {
          seen[i] = frames
          await waitFor(frames, (m) => m.t === 'welcome')
          socket.write(clientFrame(JSON.stringify({ t: 'hello', name: `peer${i}` })))
          // Each peer must eventually learn about the other
          await waitFor(frames, (m) => m.t === 'peers' && (m.peers as { name: string }[]).some((p) => p.name !== `peer${i}`))
        }),
      ),
    )
    assert.ok(port > 0)
  } finally {
    server.close()
  }
})

test('a non-collab path is refused', async () => {
  const server = createServer()
  createCollab(server)
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as { port: number }).port
  // The server destroys the socket without an HTTP response, so the client sees either a close or
  // an error. Either way it must not hang.
  await new Promise<void>((resolve) => {
    let settled = false
    const done = (): void => {
      if (settled) return
      settled = true
      resolve()
    }
    const socket = connect(port, '127.0.0.1', () => {
      socket.write('GET /nope HTTP/1.1\r\nUpgrade: websocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n')
    })
    socket.on('close', done)
    socket.on('error', done)
    socket.on('data', (chunk: Buffer) => {
      // A refusal must not complete the handshake
      assert.ok(!chunk.toString('utf8').includes('101 Switching Protocols'))
      done()
    })
    setTimeout(done, 3000)
  })
  server.close()
})
