/**
 * The application shell.
 *
 * Figma's model, not a page previewer's: one infinite canvas holding every page as a frame, panels
 * floating over it, and no full-width header. The document is the canvas; the panels are tools.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, LABEL_H } from './Canvas.tsx'
import { Inspector } from './Inspector.tsx'
import { CodePanel } from './CodePanel.tsx'
import { Player } from './Player.tsx'
import { Palette, paletteThumb, type PaletteItem } from './Palette.tsx'
import { api, type Bootstrap, type CanvasOp, type EditResponse, type PageView } from './api.ts'
import type { EditableTarget } from './api.ts'
import { dropSpot, type DropSpot } from './edit.ts'
import { useCollab } from './collab.ts'
import { peerColor } from '../../src/collab/room.ts'

type ErrorItem = EditResponse['errors'][number]

export interface Selection {
  pageKey: string
  /** The primary selection: handles, spacing and the property panel describe this one */
  nodeId: string | null
  /** The rest of a multi-selection (Shift+click, rubber band), primary excluded */
  extra?: string[]
}

/**
 * What a presence chip says on hover.
 *
 * The wire carries a node id (`card-3`), which means nothing to a reviewer. Resolving it against the
 * page targets turns it into the component name the source actually shows, and when the id is gone
 * (the other tab is mid-edit) the tooltip falls back to just the page instead of printing an id.
 */
function peerTitle(peer: { name: string; page?: string; node?: string | null }, pages: PageView[]): string {
  if (!peer.page) return peer.name
  const target = pages.find((p) => p.key === peer.page)?.targets.find((t) => t.nodeId === peer.node)
  const block = target?.define ?? target?.name
  return block ? `${peer.name} · 在「${peer.page}」的 ${block}` : `${peer.name} · 在「${peer.page}」`
}

const MAX_HISTORY = 120

/** The source line a palette row stands for: the keyword plus its sample content */
function componentLine(item: PaletteItem): string {
  return `@${item.name}${item.sample ? ` ${item.sample}` : ''}`
}

export function App() {
  const [boot, setBoot] = useState<Bootstrap | null>(null)
  const [pages, setPages] = useState<PageView[]>([])
  const [source, setSource] = useState('')
  const [errors, setErrors] = useState<ErrorItem[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [selected, setSelected] = useState<Selection | null>(null)
  const [codeOpen, setCodeOpen] = useState(false)
  const [jumpLine, setJumpLine] = useState<number | null>(null)
  const [toast, setToast] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null)
  const [fitSignal, setFitSignal] = useState(1)
  const [focus, setFocus] = useState<{ id: string; token: number } | null>(null)
  const [savedSource, setSavedSource] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [fatal, setFatal] = useState<string | null>(null)
  /** Editing or walking the prototype. Preview is a mode of the same canvas, not a separate page. */
  const [mode, setMode] = useState<'design' | 'preview'>('design')
  /** Page key the full-screen player starts from; null means the player is closed */
  const [player, setPlayer] = useState<string | null>(null)
  /** Which half of the left panel shows: the component palette or the page list */
  const [leftTab, setLeftTab] = useState<'components' | 'pages'>('components')
  /** Component being dragged out of the palette; the ghost's position is written to the DOM directly */
  const [pick, setPick] = useState<{ item: PaletteItem; x: number; y: number } | null>(null)
  /** Where that component would land if it were let go now */
  const [drop, setDrop] = useState<{ pageKey: string; spot: DropSpot } | null>(null)
  /** Bumped on every document change: forces user-defined palette previews to re-render */
  const [docVersion, setDocVersion] = useState(0)

  const sourceRef = useRef('')
  const pickRef = useRef<{ item: PaletteItem; x0: number; y0: number; moved: boolean } | null>(null)
  const dropRef = useRef<{ pageKey: string; spot: DropSpot } | null>(null)
  /** The ghost element, moved by hand: a state update per pointermove re-rendered the whole canvas */
  const ghostRef = useRef<HTMLDivElement>(null)
  /** Signature of the current drop target, so a move inside one gap does not touch React at all */
  const dropSigRef = useRef('')
  const history = useRef<string[]>([])
  const future = useRef<string[]>([])
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const focusToken = useRef(0)

  const notify = useCallback((kind: 'ok' | 'err' | 'info', text: string) => {
    setToast({ kind, text })
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.kind === 'err' ? 5200 : 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const apply = useCallback((res: EditResponse, record = true) => {
    if (record && res.source !== sourceRef.current) {
      history.current.push(sourceRef.current)
      if (history.current.length > MAX_HISTORY) history.current.shift()
      future.current = []
    }
    sourceRef.current = res.source
    setSource(res.source)
    setPages(res.pages)
    setErrors(res.errors)
    setWarnings(res.warnings)
    setDocVersion((v) => v + 1)
    setSelected((prev) => {
      // An op can hand back where its result landed. Naming a table changes that table's node id,
      // so without this the selection would vanish the instant the user clicked a button.
      if (res.selectNodeId) {
        const host = res.pages.find((p) => p.targets.some((t) => t.nodeId === res.selectNodeId))
        if (host) return { pageKey: host.key, nodeId: res.selectNodeId }
      }
      if (!prev) return null
      const page = res.pages.find((p) => p.key === prev.pageKey)
      if (!page) return null
      if (prev.nodeId === null) return prev
      // An edit can delete or re-create nodes, so every id in the selection has to be checked:
      // a stale id would keep handles floating over a box that no longer exists
      const alive = (id: string) => page.targets.some((t) => t.nodeId === id)
      const ids = [prev.nodeId, ...(prev.extra ?? [])].filter((id) => alive(id))
      if (ids.length === 0) return { pageKey: prev.pageKey, nodeId: null }
      // The primary must stay the primary: re-deriving it from the list order would hand it to
      // whichever element was selected first, so the panel would silently swap the one it edits
      const primary = prev.nodeId && ids.includes(prev.nodeId) ? prev.nodeId : ids[ids.length - 1]
      return { pageKey: prev.pageKey, nodeId: primary, extra: ids.filter((id) => id !== primary) }
    })
  }, [])

  const enqueue = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(fn, fn)
    chain.current = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }, [])

  const perform = useCallback(
    async (fn: () => Promise<EditResponse>, after?: (res: EditResponse) => void, record = true) => {
      setBusy(true)
      try {
        const res = await enqueue(fn)
        apply(res, record)
        after?.(res)
        if (!res.ok) notify('err', res.errors[0]?.message ?? '这次修改没有生效')
      } catch (e) {
        notify('err', String(e))
      } finally {
        setBusy(false)
      }
    },
    [apply, enqueue, notify],
  )

  useEffect(() => {
    let alive = true
    api
      .bootstrap()
      .then((data) => {
        if (!alive) return
        setBoot(data)
        sourceRef.current = data.source
        setSource(data.source)
        setPages(data.pages)
        setErrors(data.errors)
        setWarnings(data.warnings)
        setSavedSource(data.source)
        // The tab is the cheapest place to show the document's own name: front-matter `title:`
        // wins, and the file name is only the fallback the server already resolved.
        if (data.title) document.title = data.title
      })
      .catch((e) => alive && setFatal(String(e)))
    return () => {
      alive = false
    }
  }, [])

  const runOp = useCallback(
    (op: CanvasOp) => {
      void perform(() => api.op(op))
    },
    [perform],
  )

  const save = useCallback(async () => {
    try {
      const res = await api.save()
      if (res.ok) {
        setSavedSource(sourceRef.current)
        notify('ok', '已写入文件')
      } else {
        notify('err', res.error ?? '保存失败')
      }
    } catch (e) {
      notify('err', String(e))
    }
  }, [notify])

  const undo = useCallback(async () => {
    const prev = history.current.pop()
    if (prev === undefined) return
    future.current.push(sourceRef.current)
    // The undo itself must not enter the history: it would push the state we just left back on top,
    // and the next Ctrl+Z would toggle between two versions instead of walking backwards.
    await perform(() => api.edit({ source: prev }), () => notify('info', '已撤销'), false)
  }, [perform, notify])

  const redo = useCallback(async () => {
    const next = future.current.pop()
    if (next === undefined) return
    history.current.push(sourceRef.current)
    await perform(() => api.edit({ source: next }), () => notify('info', '已重做'), false)
  }, [perform, notify])

  const selectedPage = useMemo(() => pages.find((p) => p.key === selected?.pageKey) ?? null, [pages, selected])
  /** Palette previews follow the page being looked at, not the file default */
  const pageTheme = selectedPage?.theme ?? pages[0]?.theme ?? 'light'
  /** Primary first-free: every selected id, in the order the user built it up */
  const selectionIds = useMemo(
    () => (selected ? [selected.nodeId, ...(selected.extra ?? [])].filter((id): id is string => !!id) : []),
    [selected],
  )
  const selectionTargets = useMemo<EditableTarget[]>(() => {
    if (!selectedPage) return []
    return selectionIds
      .map((id) => selectedPage.targets.find((t) => t.nodeId === id))
      .filter((t): t is EditableTarget => !!t)
  }, [selectedPage, selectionIds])
  /**
   * The panel and the handles describe one element: the primary, which is the last one picked.
   * `selectionIds` puts it first (see the memo above), so this is index 0, not the tail.
   */
  const target: EditableTarget | null = selectionTargets[0] ?? null
  /** Source range the selection covers, used to lift it into a component */
  const selectionRange = useMemo(() => {
    if (selectionTargets.length === 0) return null
    return {
      from: Math.min(...selectionTargets.map((t) => t.line)),
      to: Math.max(...selectionTargets.map((t) => t.endLine)),
    }
  }, [selectionTargets])

  /**
   * A lone instance of a user-defined component is already a component, so "转为组件" is noise.
   * A multi-selection keeps it: wrapping an instance together with its neighbours is a real lift.
   */
  const isDefinedInstance = useMemo(() => {
    if (selectionTargets.length !== 1) return false
    return !!target?.define
  }, [selectionTargets, target])

  const readonly = boot?.readonly === true
  const allowSave = boot?.allowSave === true
  const dirty = savedSource !== null && source !== savedSource

  // `mode` is the user's choice; these two are what it implies. A read-only document has no
  // design mode at all, so the segmented control is disabled there.
  const editing = !readonly && mode === 'design'
  const navigating = !editing

  // The first render picks the mode from the endpoint: the workbench opens for editing, `preview`
  // opens as a prototype. Flipping the switch afterwards is the user's call.
  useEffect(() => {
    if (!boot) return
    setMode(boot.readonly || !boot.allowSave ? 'preview' : 'design')
  }, [boot])

  const enterMode = useCallback((next: 'design' | 'preview') => {
    setMode(next)
    // A leftover selection would keep the property panel open over a prototype walk
    if (next === 'preview') setSelected(null)
  }, [])

  const selectIds = useCallback((pageKey: string, ids: string[]) => {
    if (!pageKey || ids.length === 0) {
      setSelected(null)
      return
    }
    setSelected({ pageKey, nodeId: ids[ids.length - 1], extra: ids.slice(0, -1) })
  }, [])

  // Presence: the page and element this tab is looking at. Off unless the server was started with
  // --collab - a silent socket in every session would be dishonest about the room being live.
  const presencePage = selected?.pageKey ?? pages[0]?.key ?? null
  const collab = useCollab(boot?.collab, { page: presencePage, node: selected?.nodeId ?? null })
  const others = collab.peers.filter((p) => p.id !== collab.me)

  const toggleId = useCallback((pageKey: string, id: string) => {
    setSelected((prev) => {
      if (!prev || prev.pageKey !== pageKey) return { pageKey, nodeId: id }
      const ids = [prev.nodeId, ...(prev.extra ?? [])].filter((x): x is string => !!x)
      const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
      if (next.length === 0) return { pageKey, nodeId: null }
      return { pageKey, nodeId: next[next.length - 1], extra: next.slice(0, -1) }
    })
  }, [])

  /** Components that take children, so a drop on an empty one goes inside instead of beside */
  const containers = useMemo(
    () => new Set((boot?.components ?? []).filter((c) => c.container).map((c) => c.name)),
    [boot],
  )

  /**
   * Which page and container a palette drop at this screen point would land in.
   *
   * The frame element is the reference for the conversion: the palette drag only knows client
   * coordinates, and the page's own pixels are what the layout tree speaks in.
   */
  const dropAt = useCallback(
    (clientX: number, clientY: number): { pageKey: string; spot: DropSpot } | null => {
      const el = document.elementFromPoint(clientX, clientY)
      const frame = el?.closest('.page-frame') as HTMLElement | null
      const key = frame?.dataset.pageKey
      if (!frame || !key) return null
      const page = pages.find((p) => p.key === key)
      if (!page) return null
      const r = frame.getBoundingClientRect()
      if (!r.width) return null
      const zoom = r.width / page.width
      // The node box starts with the header strip; the page body begins below it
      const top = r.top + LABEL_H * zoom
      const spot = dropSpot(
        page.targets,
        page,
        { x: (clientX - r.left) / zoom, y: (clientY - top) / zoom },
        containers,
      )
      return spot ? { pageKey: key, spot } : null
    },
    [pages, containers],
  )

  /**
   * A click instead of a drag: put the component next to whatever is selected, or at the end of the
   * page when nothing is. A click carries no position, so it takes the predictable spot.
   */
  const insertAtSelection = useCallback(
    (item: PaletteItem) => {
      const page = selectedPage ?? pages[0]
      if (!page) {
        notify('err', '还没有页面，先新建一个')
        return
      }
      const line = componentLine(item)
      if (target) {
        runOp({ type: 'insert', after: target.endLine, lines: [line], indent: target.indent ?? 2 })
        return
      }
      const last = page.targets.reduce<EditableTarget | null>(
        (acc, t) => (!acc || t.endLine > acc.endLine ? t : acc),
        null,
      )
      runOp({ type: 'insert', after: last?.endLine ?? page.line, lines: [line], indent: 2 })
    },
    [notify, pages, runOp, selectedPage, target],
  )

  const onPick = useCallback((item: PaletteItem, e: React.PointerEvent) => {
    pickRef.current = { item, x0: e.clientX, y0: e.clientY, moved: false }
    setPick({ item, x: e.clientX, y: e.clientY })
  }, [])

  // The palette drag lives on the window: the pointer leaves the panel immediately, and a drag over
  // the canvas has to keep updating the drop spot until it is released
  const picking = pick !== null
  useEffect(() => {
    if (!picking) return
    const move = (e: PointerEvent) => {
      const p = pickRef.current
      if (!p) return
      if (!p.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 4) return
      p.moved = true
      // The ghost follows the pointer without a re-render. Doing it through state meant one React
      // pass per pointermove, and that pass pushed new node data into React Flow - which repainted
      // every page frame, so the whole canvas flickered while a component was being carried.
      const ghost = ghostRef.current
      if (ghost) {
        ghost.style.left = `${e.clientX}px`
        ghost.style.top = `${e.clientY}px`
      }
      const at = dropAt(e.clientX, e.clientY)
      dropRef.current = at
      // Only a real change of target is worth a render: moving inside the same gap changes nothing
      const sig = at ? `${at.pageKey}|${at.spot.after}|${at.spot.indent}` : ''
      if (sig !== dropSigRef.current) {
        dropSigRef.current = sig
        setDrop(at)
      }
    }
    const up = () => {
      const p = pickRef.current
      const at = dropRef.current
      pickRef.current = null
      dropRef.current = null
      dropSigRef.current = ''
      setPick(null)
      setDrop(null)
      if (!p) return
      if (!p.moved) {
        insertAtSelection(p.item)
        return
      }
      if (at) {
        runOp({ type: 'insert', after: at.spot.after, lines: [componentLine(p.item)], indent: at.spot.indent })
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [picking, dropAt, insertAtSelection, runOp])

  /**
   * Lift the selection into a reusable component.
   *
   * The name is not free-form: the lexer only accepts lowercase letters, digits and hyphens, and
   * saying so up front beats a server-side error after the fact.
   */
  const defineSelection = useCallback(
    (name: string) => {
      if (!selectionRange) return
      if (!/^[a-z][a-z0-9-]*$/.test(name)) {
        notify('err', '组件名只能用小写字母、数字和连字符，例如 feature-card')
        return
      }
      runOp({ type: 'define', from: selectionRange.from, to: selectionRange.to, name })
      notify('ok', `已创建组件 @${name}`)
    },
    [notify, runOp, selectionRange],
  )

  /**
   * Draw the selected table as a chart. One op, because the chart has to cite the table's id and
   * naming the table is part of the same intent - two ops would leave a named table with no chart
   * if the second one failed.
   */
  const chartSelection = useCallback(
    (kind: 'line' | 'bar' | 'pie') => {
      const t = selectionTargets[0]
      if (!t || t.name !== 'table') return
      runOp({ type: 'chart', line: t.line, endLine: t.endLine, indent: t.indent ?? 2, kind })
    },
    [runOp, selectionTargets],
  )

  const onGoto = useCallback(
    (key: string) => {
      const page = pages.find((p) => p.key === key)
      if (!page) {
        notify('err', `找不到页面「${key}」`)
        return
      }
      // Selecting inside a prototype walk would light up the inspector; preview only re-centers
      if (editing) setSelected({ pageKey: page.key, nodeId: null })
      focusToken.current += 1
      setFocus({ id: page.id, token: focusToken.current })
    },
    [pages, notify, editing],
  )

  const onMove = useCallback(
    (page: PageView, x: number, y: number) => {
      if (page.x === x && page.y === y) return
      runOp({ type: 'page-move', line: page.line, x, y })
    },
    [runOp],
  )

  const addPage = useCallback(() => {
    const x = pages.reduce((max, p) => Math.max(max, (p.x ?? 0) + p.width), 0) + 80
    const title = `页面 ${pages.length + 1}`
    void perform(
      () => api.op({ type: 'page-add', title, x, y: 0 }),
      (res) => {
        const created = res.pages.find((p) => p.name === title)
        if (created) setSelected({ pageKey: created.key, nodeId: null })
        setFitSignal((n) => n + 1)
      },
    )
  }, [perform, pages])

  const deletePage = useCallback(() => {
    if (!selectedPage) return
    // Confirmation lives in the inspector: window.confirm is blocked in embedded webviews and
    // stops the canvas for a native dialog, which is exactly the feel this editor avoids.
    runOp({ type: 'page-delete', from: selectedPage.line, to: selectedPage.endLine })
    setSelected(null)
  }, [runOp, selectedPage])

  const jumpToSource = useCallback((line: number) => {
    setCodeOpen(true)
    setJumpLine(line)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A key event can be dispatched on `window` (scripts, synthetic events): guard the tag checks
      // instead of assuming an element, otherwise `.closest` throws and the shortcut dies silently.
      const el = e.target instanceof HTMLElement ? e.target : null
      const typing =
        !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.closest('.CodeMirror') !== null)
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (allowSave && editing) void save()
        return
      }
      if (typing) return
      // Editing shortcuts belong to design mode only: a reviewer pressing Ctrl+Z must not rewrite
      // the document they are walking through.
      if (editing && mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) void redo()
        else void undo()
        return
      }
      if (editing && mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        void redo()
        return
      }
      if (e.key === 'Escape') {
        // Esc steps back out of the prototype before it clears the selection
        if (mode === 'preview' && !readonly) enterMode('design')
        else setSelected(null)
        return
      }
      if (e.key.toLowerCase() === 'f') setFitSignal((n) => n + 1)
      if (e.key.toLowerCase() === 'e' && editing) setCodeOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [allowSave, editing, enterMode, mode, readonly, redo, save, undo])

  const setSourceFromEditor = useCallback(
    (next: string) => {
      setSource(next)
      sourceRef.current = next
      void enqueue(() => api.edit({ source: next }))
        .then((res) => {
          setPages(res.pages)
          setErrors(res.errors)
          setWarnings(res.warnings)
        })
        .catch((e) => notify('err', String(e)))
    },
    [enqueue, notify],
  )

  if (fatal) {
    return (
      <div className="fatal">
        <h1>无法打开文档</h1>
        <p>{fatal}</p>
      </div>
    )
  }

  return (
    <div className="app">
      <Canvas
        pages={pages}
        selected={selected}
        readonly={navigating}
        navigate={navigating}
        fitSignal={fitSignal}
        focus={focus}
        onSelect={selectIds}
        onToggle={toggleId}
        onMove={onMove}
        onOp={runOp}
        drop={drop}
        onGoto={onGoto}
        onPlay={setPlayer}
      />

      {/* The drag preview: a copy of the palette row under the pointer, so the gesture reads as
          "carrying" the component rather than as a click that did nothing. Position comes from the
          ref, so following the pointer costs no render. */}
      {pick && (
        <div ref={ghostRef} className="pal-drag" style={{ left: pick.x, top: pick.y }} aria-hidden="true">
          <img src={paletteThumb(pick.item, pageTheme, docVersion)} alt="" />
        </div>
      )}

      {/* Both head bars share their width with the panel underneath: the columns line up */}
      <div className="panel-head head-left">
        <span className="logo">M</span>
        <span className="fname" title={boot?.name ?? ''}>
          {boot?.name ?? '…'}
        </span>
        {dirty && <span className="dot-dirty" title="有未保存的修改" />}
        <span className="spacer" />
        {errors.length > 0 && (
          <span className="badge err" title={`${errors.length} 个错误`}>
            {errors.length}
          </span>
        )}
        {warnings.length > 0 && (
          <span className="badge warn" title={`${warnings.length} 条提示`}>
            {warnings.length}
          </span>
        )}
        <span className="count">{pages.length} 页</span>
        {/* Reviewers in this room. A dot is enough to show a presence; the page name rides on the
            tooltip and a click follows them there, which is what a design review actually needs. */}
        {others.length > 0 && (
          <span className="peers" aria-label="协同者">
            {others.map((p) => (
              <button
                key={p.id}
                className="peer"
                style={{ background: peerColor(p.color) }}
                title={peerTitle(p, pages)}
                onClick={() => {
                  if (!p.page) return
                  onGoto(p.page)
                  // Following a reviewer lands on the block they are looking at, not just the page
                  if (editing && p.node) setSelected({ pageKey: p.page, nodeId: p.node })
                }}
              >
                {p.name.slice(0, 1)}
              </button>
            ))}
          </span>
        )}
      </div>

      {editing && (
        <div className="toolbar actions">
          <button onClick={undo} title="撤销 (Ctrl+Z)">
            ↶
          </button>
          <button onClick={redo} title="重做 (Ctrl+Shift+Z)">
            ↷
          </button>
          <span className="divider" />
          <button onClick={addPage} title="新建页面">
            ＋
          </button>
          <button onClick={() => setFitSignal((n) => n + 1)} title="适应画布 (F)">
            ⤢
          </button>
          <button onClick={() => setCodeOpen((v) => !v)} className={codeOpen ? 'on' : ''} title="源码 (E)">
            {'{}'}
          </button>
          {allowSave && (
            <>
              <span className="divider" />
              <button className="primary" onClick={() => void save()} title="保存 (Ctrl+S)">
                保存
              </button>
            </>
          )}
        </div>
      )}

      <div className="panel-head head-right">
        <div className="seg" role="tablist" aria-label="视图模式">
          <button
            role="tab"
            aria-selected={editing}
            className={editing ? 'on' : ''}
            disabled={readonly}
            onClick={() => enterMode('design')}
            title="设计（可编辑）"
          >
            设计
          </button>
          <button
            role="tab"
            aria-selected={navigating}
            className={navigating ? 'on' : ''}
            onClick={() => enterMode('preview')}
            title="预览（走原型）"
          >
            预览
          </button>
        </div>
        <span className={`pulse${busy ? ' busy' : ''}`} title={busy ? '处理中' : '就绪'} />
      </div>

      <aside className="panel pages-panel">
        {/* Components and pages are two different jobs on one column. Stacking both left neither
            enough height, so they get tabs and each takes the whole panel. */}
        {editing && boot && (
          <div className="seg left-tabs" role="tablist" aria-label="左侧面板">
            <button
              role="tab"
              aria-selected={leftTab === 'components'}
              className={leftTab === 'components' ? 'on' : ''}
              onClick={() => setLeftTab('components')}
            >
              组件
            </button>
            <button
              role="tab"
              aria-selected={leftTab === 'pages'}
              className={leftTab === 'pages' ? 'on' : ''}
              onClick={() => setLeftTab('pages')}
            >
              页面
              <span className="tab-count">{pages.length}</span>
            </button>
          </div>
        )}

        {editing && boot && leftTab === 'components' && (
          <Palette
            components={boot.components}
            groups={boot.componentGroups}
            defines={boot.defines}
            theme={pageTheme}
            version={docVersion}
            onPick={onPick}
          />
        )}

        {/* Without tabs (preview) the page list keeps its own heading */}
        {(!editing || leftTab === 'pages') && (
          <>
            {!editing && <h3>页面</h3>}
            <div className="page-list">
              {pages.map((page) => (
                <button
                  key={page.id}
                  className={`page-item${selected?.pageKey === page.key ? ' on' : ''}`}
                  onClick={() => {
                    // In preview the list is a jump menu: centering helps, selecting does not
                    if (editing) setSelected({ pageKey: page.key, nodeId: null })
                    focusToken.current += 1
                    setFocus({ id: page.id, token: focusToken.current })
                  }}
                >
                  <span className="pi-name">{page.name}</span>
                  <span className="pi-meta">
                    {page.width}×{page.height}
                  </span>
                  {page.svg === null && <span className="pi-bad">!</span>}
                </button>
              ))}
              {pages.length === 0 && <p className="empty">还没有页面。点 ＋ 新建一个。</p>}
            </div>
          </>
        )}
        {(errors.length > 0 || warnings.length > 0) && (
          <div className="issues">
            {errors.slice(0, 4).map((err, i) =>
              readonly ? (
                // No editor in preview: the message stays readable, but there is nowhere to jump.
                <div key={i} className="issue err">
                  <b>第 {err.line} 行</b> {err.message}
                  {err.hint && <em>{err.hint}</em>}
                </div>
              ) : (
                <button key={i} className="issue err" onClick={() => jumpToSource(err.line)}>
                  <b>第 {err.line} 行</b> {err.message}
                  {err.hint && <em>{err.hint}</em>}
                </button>
              ),
            )}
            {warnings.slice(0, 3).map((w, i) => (
              <div key={i} className="issue warn">
                {w}
              </div>
            ))}
          </div>
        )}
      </aside>

      {editing && (
        <Inspector
          page={selectedPage}
          target={target}
          readonly={readonly}
          canSave={allowSave}
          onAttr={(key, value) => target && runOp({ type: 'attr', line: target.line, key, value })}
          onContent={(content) => target && runOp({ type: 'content', line: target.line, content })}
          onRename={(name) => selectedPage && runOp({ type: 'page-rename', line: selectedPage.line, name })}
          onDeletePage={deletePage}
          onJumpLine={jumpToSource}
          onSelectPage={(key) => {
            const page = pages.find((p) => p.key === key)
            if (page) setSelected({ pageKey: page.key, nodeId: null })
          }}
          pages={pages}
          selectionCount={selectionTargets.length}
          defineRange={isDefinedInstance ? null : selectionRange}
          onDefine={defineSelection}
          onChart={chartSelection}
          onUnhide={(line) => runOp({ type: 'attr', line, key: 'hidden', value: null })}
        />
      )}

      {codeOpen && editing && (
        <CodePanel
          source={source}
          jumpLine={jumpLine}
          onChange={setSourceFromEditor}
          onClose={() => setCodeOpen(false)}
        />
      )}

      {player && <Player pages={pages} startKey={player} onClose={() => setPlayer(null)} />}

      {toast && <div className={`toast ${toast.kind}`}>{toast.text}</div>}
    </div>
  )
}