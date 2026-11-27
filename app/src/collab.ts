/**
 * Presence for the design canvas.
 *
 * The room's document sync is the server's job (the client never holds the AST); this hook only
 * answers the question a reviewer actually asks - "which page is the other person on, and what are
 * they looking at". So the payload is `{ page, node }`, not a text cursor.
 *
 * Last-write-wins by design: two tabs looking at different pages both win, and a burst of selection
 * changes is throttled to one frame per 120 ms rather than one per click.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

export interface Peer {
  id: string
  name: string
  color: number
  page?: string
  node?: string | null
}

export interface CollabState {
  status: 'off' | 'connecting' | 'open' | 'lost'
  /** This tab's peer id, so its own echo can be told apart from the others */
  me: string | null
  peers: Peer[]
}

const PING_MS = 25_000
const RECONNECT_MS = 3_000
const PRESENCE_THROTTLE_MS = 120

const NAMES = ['云杉', '海盐', '青柠', '赤陶', '琥珀', '紫苏']

/** A stable name for this tab: a reviewer needs "amber arrow", not "peer 3" */
function tabName(): string {
  const key = 'designmockdown.peer'
  const saved = window.sessionStorage.getItem(key)
  if (saved) return saved
  const name = NAMES[Math.floor(Math.random() * NAMES.length)]
  window.sessionStorage.setItem(key, name)
  return name
}

interface Incoming {
  t: string
  id?: string
  peers?: Peer[]
  page?: string
  node?: string | null
}

/**
 * Merge a peer list from the server into what we already know.
 *
 * `peers` arrives on join and on every hello, while `presence` travels on its own path - so a late
 * peer list may be older than a position we already applied. Keeping the local page when the
 * incoming one is absent stops a `peers` refresh from blanking a position that just arrived.
 */
function mergePeers(prev: Peer[], incoming: Peer[]): Peer[] {
  return incoming.map((p) => {
    const known = prev.find((q) => q.id === p.id)
    if (!known) return p
    return { ...p, page: p.page ?? known.page, node: p.node ?? known.node }
  })
}

export function useCollab(
  target: { path: string; room: string } | undefined,
  presence: { page: string | null; node: string | null },
): CollabState {
  const [state, setState] = useState<CollabState>({ status: target ? 'connecting' : 'off', me: null, peers: [] })
  const socket = useRef<WebSocket | null>(null)
  const alive = useRef(true)
  const retry = useRef<number | null>(null)
  const lastSent = useRef(0)
  const presenceRef = useRef(presence)
  presenceRef.current = presence

  const send = useCallback((msg: unknown) => {
    const ws = socket.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg))
  }, [])

  useEffect(() => {
    if (!target) {
      setState({ status: 'off', me: null, peers: [] })
      return
    }
    alive.current = true

    const connect = (): void => {
      if (!alive.current) return
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = new WebSocket(`${proto}://${location.host}${target.path}?room=${encodeURIComponent(target.room)}`)
      socket.current = ws
      setState((prev) => ({ ...prev, status: 'connecting' }))

      ws.onopen = () => {
        setState((prev) => ({ ...prev, status: 'open' }))
        send({ t: 'hello', name: tabName() })
        // Announce where we already are: joining should not look like an empty room to others
        const now = presenceRef.current
        if (now.page) send({ t: 'presence', page: now.page, node: now.node })
      }

      ws.onmessage = (event) => {
        let msg: Incoming
        try {
          msg = JSON.parse(String(event.data)) as Incoming
        } catch {
          return
        }
        if (msg.t === 'welcome') {
          setState((prev) => ({ ...prev, me: msg.id ?? null, peers: mergePeers(prev.peers, msg.peers ?? []) }))
        } else if (msg.t === 'peers') {
          setState((prev) => ({ ...prev, peers: mergePeers(prev.peers, msg.peers ?? []) }))
        } else if (msg.t === 'presence' && msg.id) {
          // The server echoes our own presence back; keep it, but the UI filters by id
          setState((prev) => {
            const peers = prev.peers.map((p) =>
              p.id === msg.id ? { ...p, page: msg.page, node: msg.node ?? null } : p,
            )
            return { ...prev, peers }
          })
        } else if (msg.t === 'left' && msg.id) {
          setState((prev) => ({ ...prev, peers: prev.peers.filter((p) => p.id !== msg.id) }))
        }
      }

      ws.onclose = () => {
        if (!alive.current) return
        setState((prev) => ({ ...prev, status: 'lost' }))
        // A closed tab is normal; a dropped connection is not. Retry quietly - presence is not worth
        // a dialog, and the document itself is safe on the server.
        retry.current = window.setTimeout(connect, RECONNECT_MS)
      }
      ws.onerror = () => ws.close()
    }

    connect()
    const ping = window.setInterval(() => send({ t: 'ping' }), PING_MS)
    return () => {
      alive.current = false
      window.clearInterval(ping)
      if (retry.current !== null) window.clearTimeout(retry.current)
      socket.current?.close()
      socket.current = null
    }
  }, [target?.path, target?.room, send])

  // Publish this tab's position, throttled: dragging a selection across the canvas fires a lot
  useEffect(() => {
    if (!target || !presence.page) return
    const now = Date.now()
    const wait = Math.max(0, PRESENCE_THROTTLE_MS - (now - lastSent.current))
    const timer = window.setTimeout(() => {
      lastSent.current = Date.now()
      send({ t: 'presence', page: presence.page, node: presence.node })
    }, wait)
    return () => window.clearTimeout(timer)
  }, [target, presence.page, presence.node, send])

  return state
}
