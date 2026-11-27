/**
 * Collaboration protocol and room state.
 *
 * A room holds one document (the `.dm` source) plus the set of connected peers. The document is
 * plain text, so sync is a version-guarded full-document push rather than a CRDT: the server keeps
 * the authoritative text and a monotonically increasing version, and a client edit is rejected if
 * its base version is stale. That is last-write-wins, which is the honest trade-off for a design
 * review tool - two people typing in the same paragraph will clobber each other, and pretending
 * otherwise with a hand-rolled CRDT would be worse than admitting it.
 *
 * Presence (cursor, selection, colour) is broadcast separately and never persisted.
 */

/** Messages a client may send */
export type ClientMessage =
  | { t: 'hello'; name: string }
  | { t: 'edit'; base: number; text: string }
  | {
      t: 'presence'
      /** Source-editor caret, for the legacy shell */
      cursor?: number
      selection?: number[] | null
      /** Canvas presence: which page, which element. The design-review view of "where you are" */
      page?: string
      node?: string | null
    }
  | { t: 'ping' }

/** Messages the server sends */
export type ServerMessage =
  | { t: 'welcome'; id: string; version: number; text: string; peers: PeerInfo[] }
  | { t: 'peers'; peers: PeerInfo[] }
  | { t: 'edit'; version: number; text: string; by: string }
  | { t: 'reject'; base: number; version: number }
  | {
      t: 'presence'
      id: string
      cursor: number | null
      selection: number[] | null
      page?: string
      node?: string | null
    }
  | { t: 'left'; id: string }
  | { t: 'pong' }

export interface PeerInfo {
  id: string
  name: string
  /** Cursor offset into the document, or null when the peer is idle */
  cursor: number | null
  selection: number[] | null
  /** Canvas presence: the page the peer is looking at, and the element they have selected */
  page?: string
  node?: string | null
  /** Stable colour index, assigned on join so two peers never share a hue */
  color: number
}

/** The palette peers draw from. Indexed, so a peer's colour survives a reconnect. */
export const PEER_COLORS = ['#4F6EF7', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16']

export function peerColor(index: number): string {
  return PEER_COLORS[index % PEER_COLORS.length]
}

/** One collaboration room */
export class Room {
  readonly name: string
  text: string
  version = 0
  private peers = new Map<string, PeerInfo>()
  private nextColor = 0

  constructor(name: string, text = '') {
    this.name = name
    this.text = text
  }

  /** Register a peer. Returns the info the peer is identified by. */
  join(id: string, name: string): PeerInfo {
    const info: PeerInfo = { id, name: name || '匿名', cursor: null, selection: null, color: this.nextColor++ }
    this.peers.set(id, info)
    return info
  }

  leave(id: string): PeerInfo | undefined {
    const info = this.peers.get(id)
    this.peers.delete(id)
    return info
  }

  get(id: string): PeerInfo | undefined {
    return this.peers.get(id)
  }

  list(): PeerInfo[] {
    return [...this.peers.values()]
  }

  get size(): number {
    return this.peers.size
  }

  /**
   * Apply an edit. Returns the new version, or null when the base version is stale.
   *
   * A stale edit is rejected rather than merged: the client is expected to reload the document and
   * re-apply, which keeps the server authoritative and the protocol trivially correct.
   */
  edit(base: number, text: string): number | null {
    if (base !== this.version) return null
    this.text = text
    this.version++
    return this.version
  }

  setPresence(
    id: string,
    presence: { cursor?: number | null; selection?: number[] | null; page?: string; node?: string | null },
  ): void {
    const p = this.peers.get(id)
    if (!p) return
    p.cursor = presence.cursor ?? null
    p.selection = presence.selection ?? null
    p.page = presence.page
    p.node = presence.node ?? null
  }
}

/** Parse a client message. Returns null for anything malformed, so a bad frame cannot crash a room. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let msg: unknown
  try {
    msg = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof msg !== 'object' || msg === null) return null
  const m = msg as Record<string, unknown>
  switch (m.t) {
    case 'hello':
      return { t: 'hello', name: typeof m.name === 'string' ? m.name.slice(0, 40) : '' }
    case 'edit':
      if (typeof m.base !== 'number' || typeof m.text !== 'string') return null
      return { t: 'edit', base: m.base, text: m.text }
    case 'presence': {
      const cursor = typeof m.cursor === 'number' ? m.cursor : undefined
      const page = typeof m.page === 'string' ? m.page.slice(0, 64) : undefined
      // An explicit null clears the field; a missing key leaves it alone
      const node = typeof m.node === 'string' ? m.node.slice(0, 64) : m.node === null ? null : undefined
      // A presence frame with nothing in it is not worth relaying, and must not overwrite a peer's
      // last known position with nulls
      if (cursor === undefined && page === undefined && node === undefined) return null
      // Absent fields stay absent: the legacy shell sends only cursor/selection, and a
      // `page: undefined` key would make two otherwise identical messages compare unequal
      return {
        t: 'presence',
        selection: Array.isArray(m.selection) ? (m.selection as number[]) : null,
        ...(cursor === undefined ? {} : { cursor }),
        ...(page === undefined ? {} : { page }),
        ...(node === undefined ? {} : { node }),
      }
    }
    case 'ping':
      return { t: 'ping' }
    default:
      return null
  }
}

/** Serialize a server message */
export function encodeServerMessage(msg: ServerMessage): string {
  return JSON.stringify(msg)
}
