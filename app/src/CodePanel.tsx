/**
 * Source drawer.
 *
 * CodeMirror 5 is loaded from `/vendor` rather than bundled: it is the same UMD file the server
 * already serves for the old shell, so the browser and the editor cannot end up on different
 * versions. Edits are debounced - a parse and full re-render per keystroke is wasted work.
 */

import { useEffect, useRef, useState } from 'react'

interface CmEditor {
  getValue(): string
  setValue(value: string): void
  on(event: 'change', handler: () => void): void
  setCursor(pos: { line: number; ch: number }): void
  getCursor(): { line: number; ch: number }
  scrollIntoView(pos: { line: number; ch: number }, margin?: number): void
  focus(): void
  refresh(): void
  lineCount(): number
}

interface CmOptions {
  value: string
  mode: null
  lineNumbers: boolean
  lineWrapping: boolean
  indentUnit: number
  viewportMargin: number
  tabSize: number
}

declare global {
  interface Window {
    CodeMirror?: (host: HTMLElement, options: CmOptions) => CmEditor
  }
}

let loading: Promise<void> | null = null

/** Load the CodeMirror UMD bundle once per page */
function loadEditor(): Promise<void> {
  if (window.CodeMirror) return Promise.resolve()
  if (loading) return loading
  loading = new Promise<void>((resolve, reject) => {
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = '/vendor/codemirror.css'
    document.head.appendChild(css)
    const script = document.createElement('script')
    script.src = '/vendor/codemirror.js'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('无法加载源码编辑器（/vendor/codemirror.js）'))
    document.head.appendChild(script)
  })
  return loading
}

export interface CodePanelProps {
  source: string
  /** 1-based line to reveal, re-applied whenever the number changes */
  jumpLine: number | null
  onChange: (next: string) => void
  onClose: () => void
}

export function CodePanel({ source, jumpLine, onChange, onClose }: CodePanelProps) {
  const host = useRef<HTMLDivElement>(null)
  // The panel is anchored to the bottom edge, so its height is what the drag handle changes.
  // 0 means "the default share of the window", which is also what a resize keeps in bounds.
  const [height, setHeight] = useState(() => Math.round(window.innerHeight * 0.42))
  const drag = useRef<{ y: number; h: number } | null>(null)

  const onHeadDown = (e: React.PointerEvent) => {
    // Buttons in the header keep working: only a drag that starts on the bar itself resizes
    if ((e.target as HTMLElement).closest('button')) return
    drag.current = { y: e.clientY, h: height }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onHeadMove = (e: React.PointerEvent) => {
    if (!drag.current) return
    const next = drag.current.h + (drag.current.y - e.clientY)
    const max = Math.round(window.innerHeight - 160)
    setHeight(Math.min(max, Math.max(140, next)))
  }
  const onHeadUp = (e: React.PointerEvent) => {
    if (!drag.current) return
    drag.current = null
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
  }
  const editor = useRef<CmEditor | null>(null)
  const change = useRef(onChange)
  const remote = useRef(source)
  const applying = useRef(false)
  const timer = useRef<number | null>(null)

  change.current = onChange
  remote.current = source

  useEffect(() => {
    let alive = true
    loadEditor()
      .then(() => {
        if (!alive || !host.current || editor.current || !window.CodeMirror) return
        const cm = window.CodeMirror(host.current, {
          value: remote.current,
          mode: null,
          lineNumbers: true,
          lineWrapping: false,
          indentUnit: 2,
          tabSize: 2,
          viewportMargin: 20,
        })
        cm.on('change', () => {
          if (applying.current) return
          if (timer.current !== null) window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => {
            timer.current = null
            const value = cm.getValue()
            if (value !== remote.current) change.current(value)
          }, 350)
        })
        editor.current = cm
        cm.refresh()
      })
      .catch(() => {
        /* the panel stays empty; the rest of the canvas still works */
      })
    return () => {
      alive = false
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [])

  // Server responses (an edit elsewhere) may rewrite the source: mirror it without losing the caret
  useEffect(() => {
    const cm = editor.current
    if (!cm || cm.getValue() === source) return
    const caret = cm.getCursor()
    applying.current = true
    cm.setValue(source)
    applying.current = false
    cm.setCursor(caret)
  }, [source])

  useEffect(() => {
    const cm = editor.current
    if (!cm || jumpLine === null) return
    const pos = { line: Math.max(0, jumpLine - 1), ch: 0 }
    cm.setCursor(pos)
    cm.scrollIntoView(pos, 80)
    cm.focus()
  }, [jumpLine])

  return (
    <section className="code-panel" style={{ height }}>
      <div
        className="code-head"
        onPointerDown={onHeadDown}
        onPointerMove={onHeadMove}
        onPointerUp={onHeadUp}
        onPointerCancel={onHeadUp}
        title="拖动调整高度"
      >
        <span className="grip" aria-hidden="true" />
        <span className="title">源码</span>
        <span className="hint">Ctrl+S 保存 · 修改会自动同步到画布</span>
        <span className="spacer" />
        <button onClick={onClose} title="关闭 (E)">
          ×
        </button>
      </div>
      <div className="code-body" ref={host} />
    </section>
  )
}