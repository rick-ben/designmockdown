/**
 * Full-screen prototype player.
 *
 * This is the second half of "preview": the canvas prototype mode lets you walk the flow while the
 * design is visible around it, and the player hides all of that and shows one page at a time, exactly
 * as the reader of the prototype will see it. Nothing here talks to the server - the SVGs are already
 * interactive, so walking the prototype is pure client state.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PageView } from './api.ts'

export interface PlayerProps {
  pages: PageView[]
  /** Page key to start on (the frame whose play button was pressed) */
  startKey: string
  onClose: () => void
}

/** Room for the floating bar and the breathing space around the device */
const PAD_X = 96
const PAD_Y = 132

export function Player({ pages, startKey, onClose }: PlayerProps) {
  const byKey = useMemo(() => new Map(pages.map((p) => [p.key, p])), [pages])
  const [key, setKey] = useState(startKey)
  // A stack rather than a history of every page: the walker only needs "where did I come from"
  const [trail, setTrail] = useState<string[]>([])
  const [missing, setMissing] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  const stage = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  const page = byKey.get(key) ?? null

  // Fit the page into the window. The player is a viewer, never a zoom tool: one page, as large as
  // it can be while still leaving room for the floating bar.
  useEffect(() => {
    const el = stage.current
    if (!el || !page) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      const next = Math.min(1, (rect.width - PAD_X) / page.width, (rect.height - PAD_Y) / page.height)
      setScale(Number.isFinite(next) && next > 0 ? next : 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [page])

  const go = useCallback(
    (nextKey: string) => {
      const dest = byKey.get(nextKey)
      if (!dest) {
        setMissing(nextKey)
        return
      }
      setMissing(null)
      setTrail((prev) => [...prev, key])
      setKey(nextKey)
    },
    [byKey, key],
  )

  const back = useCallback(() => {
    setMissing(null)
    setTrail((prev) => {
      if (prev.length === 0) return prev
      setKey(prev[prev.length - 1])
      return prev.slice(0, -1)
    })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        back()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [back, onClose])

  useEffect(() => {
    closeButton.current?.focus()
  }, [])

  const onClick = useCallback(
    (e: React.MouseEvent) => {
      const action = (e.target as Element).closest('[data-mk-onclick]')?.getAttribute('data-mk-onclick') ?? ''
      if (action.startsWith('goto:')) go(action.slice(5))
    },
    [go],
  )

  if (!page) {
    return (
      <div className="player" role="dialog" aria-modal="true" aria-label="交互预览" onClick={onClose}>
        <div className="player-empty">找不到起始页面</div>
      </div>
    )
  }

  return (
    <div className="player" role="dialog" aria-modal="true" aria-label="交互预览">
      <div className="player-stage" ref={stage} onClick={onClick}>
        <div
          className="player-page"
          style={{ width: page.width, height: page.height, transform: `scale(${scale})` }}
        >
          {page.svg ? (
            <div className="player-svg" dangerouslySetInnerHTML={{ __html: page.svg }} />
          ) : (
            <div className="player-broken">这一页渲染失败，回到画布修一下（第 {page.line} 行）</div>
          )}
        </div>
      </div>

      <div className="player-bar">
        <button onClick={back} disabled={trail.length === 0} title="返回上一页 (←)">
          ←
        </button>
        <span className="player-name">{page.name}</span>
        <span className="player-dims">
          {page.width} × {page.height}
        </span>
        <span className="player-gap" />
        {missing && <span className="player-missing">找不到页面「{missing}」</span>}
        <button ref={closeButton} className="player-close" onClick={onClose} title="退出 (Esc)">
          退出
        </button>
      </div>
    </div>
  )
}