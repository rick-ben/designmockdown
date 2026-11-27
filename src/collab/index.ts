/**
 * Room registry and connection wiring.
 *
 * Keeps one Room per document path so two files being reviewed at the same time do not share a
 * document. Rooms are created on demand and dropped when the last peer leaves, so a long-running
 * server does not accumulate empty rooms.
 */

import type { Server } from 'node:http'
import { attachWebSocket, type WsConnection } from './ws.ts'
import {
  encodeServerMessage,
  parseClientMessage,
  Room,
  type ServerMessage,
} from './room.ts'

/** The WebSocket path the preview shell connects to */
export const COLLAB_PATH = '/__designmockdown/collab'

/** Drop a connection that has been silent for this long; the browser pings every 25 s */
const IDLE_TIMEOUT_MS = 60_000
const SWEEP_INTERVAL_MS = 20_000

export interface CollabOptions {
  /** Seed text for a room that does not exist yet (a file's current source) */
  initialText?: (room: string) => string
  /** Idle timeout override, for tests that cannot wait a minute */
  idleTimeoutMs?: number
}

export interface CollabServer {
  /** The room for a document, created on first use */
  room(name: string, initialText?: string): Room
  /** The version the authoritative document is at; clients base their pushes on it */
  version(name: string): number
  /**
   * Publish a document the server itself just produced (an /api/op edit, or a save).
   *
   * The server is authoritative, so this always wins: it bumps the room version and tells every
   * peer. A client's in-flight push based on the old version is then rejected, which is exactly the
   * behaviour we want - the client reloads instead of overwriting the newer text.
   */
  apply(name: string, text: string): number
  rooms(): string[]
  /** Drop every room; used by tests and by a clean shutdown */
  reset(): void
  /** Stop the heartbeat timer (tests, and a server that is shutting down) */
  close(): void
}

export function createCollab(server: Server, opts: CollabOptions = {}): CollabServer {
  const rooms = new Map<string, Room>()
  /** Live connections by peer id, so an edit can reach every peer in a room */
  const connections = new Map<string, WsConnection>()
  /** Last message time per peer, for the idle sweep */
  const lastSeen = new Map<string, number>()

  function createRoom(name: string): Room {
    const room = new Room(name, opts.initialText?.(name) ?? '')
    rooms.set(name, room)
    return room
  }

  function broadcast(room: Room, msg: ServerMessage, except?: string): void {
    const raw = encodeServerMessage(msg)
    for (const peer of room.list()) {
      if (peer.id === except) continue
      connections.get(peer.id)?.send(raw)
    }
  }

  attachWebSocket(server, COLLAB_PATH, (conn, req) => {
    const name = roomNameFrom(req.url)
    const room = rooms.get(name) ?? createRoom(name)

    const send = (msg: ServerMessage): void => conn.send(encodeServerMessage(msg))

    connections.set(conn.id, conn)
    lastSeen.set(conn.id, Date.now())
    // The peer must join before the welcome is built, or the client is told the room is empty and
    // never learns its own id is in it
    room.join(conn.id, '')
    send({ t: 'welcome', id: conn.id, version: room.version, text: room.text, peers: room.list() })
    broadcast(room, { t: 'peers', peers: room.list() }, conn.id)

    conn.onMessage((raw) => {
      lastSeen.set(conn.id, Date.now())
      const msg = parseClientMessage(raw)
      if (!msg) return
      switch (msg.t) {
        case 'hello': {
          const peer = room.get(conn.id)
          if (peer) peer.name = msg.name || '匿名'
          // Echo back to the sender too: without this the client has no confirmation its name was
          // accepted, and a single-peer room would never see a peer list at all
          send({ t: 'peers', peers: room.list() })
          broadcast(room, { t: 'peers', peers: room.list() }, conn.id)
          break
        }
        case 'edit': {
          const version = room.edit(msg.base, msg.text)
          if (version === null) {
            // Tell the client its base is stale so it can reload and re-apply
            send({ t: 'reject', base: msg.base, version: room.version })
            break
          }
          // Echo to the sender as well: it needs the new version to base its next edit on
          send({ t: 'edit', version, text: room.text, by: conn.id })
          broadcast(room, { t: 'edit', version, text: room.text, by: conn.id }, conn.id)
          break
        }
        case 'presence': {
          const presence = {
            t: 'presence' as const,
            id: conn.id,
            cursor: msg.cursor ?? null,
            selection: msg.selection ?? null,
            ...(msg.page === undefined ? {} : { page: msg.page }),
            ...(msg.node === undefined ? {} : { node: msg.node }),
          }
          room.setPresence(conn.id, msg)
          // Echo to the sender too: it needs its own id to distinguish "me" from the other tabs
          send(presence)
          broadcast(room, presence, conn.id)
          break
        }
        case 'ping':
          send({ t: 'pong' })
          break
      }
    })

    conn.onClose(() => {
      connections.delete(conn.id)
      lastSeen.delete(conn.id)
      const gone = room.leave(conn.id)
      if (gone) broadcast(room, { t: 'left', id: conn.id })
      // An empty room holds no state worth keeping, and keeping it would leak the document text
      if (room.size === 0) rooms.delete(name)
    })
  })

  // A browser tab killed without a close frame leaves a ghost peer forever, so connections that go
  // quiet are dropped. The app pings every 25 s; 60 s of silence means the tab is gone.
  const timeout = opts.idleTimeoutMs ?? IDLE_TIMEOUT_MS
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [id, seen] of lastSeen) {
      if (now - seen <= timeout) continue
      const conn = connections.get(id)
      conn?.close()
    }
  }, Math.min(SWEEP_INTERVAL_MS, timeout))
  sweep.unref()

  return {
    room(name, initialText) {
      const existing = rooms.get(name)
      if (existing) return existing
      const room = new Room(name, initialText ?? opts.initialText?.(name) ?? '')
      rooms.set(name, room)
      return room
    },
    version: (name) => rooms.get(name)?.version ?? 0,
    apply(name, text) {
      const room = rooms.get(name) ?? createRoom(name)
      room.text = text
      room.version++
      broadcast(room, { t: 'edit', version: room.version, text, by: 'server' })
      return room.version
    },
    rooms: () => [...rooms.keys()],
    reset: () => rooms.clear(),
    close: () => clearInterval(sweep),
  }
}

/** `/__designmockdown/collab?room=login` -> `login`; a missing or malformed room falls back to `default` */
export function roomNameFrom(url: string): string {
  const q = url.split('?')[1]
  if (!q) return 'default'
  for (const part of q.split('&')) {
    const [k, v] = part.split('=')
    if (k === 'room' && v) {
      // Same whitelist as goto: a room name must not be able to escape into a path
      const clean = decodeURIComponent(v).replace(/[^A-Za-z0-9_-]/g, '')
      return clean || 'default'
    }
  }
  return 'default'
}
