/**
 * The workbench client script, served as a single string.
 *
 * Plain JavaScript with no framework. It owns three things:
 *   - the infinite canvas (pan / zoom / frame placement)
 *   - selection (canvas click → property panel → source line)
 *   - the edit loop (panel or drag → POST /api/edit → new SVG)
 *
 * The server is the source of truth: this script never parses DesignMockdown and never keeps an AST. It
 * sends an edit, gets back a fresh SVG plus the target list, and redraws. That is why a bad edit
 * costs one round trip instead of a desynchronised canvas.
 *
 * The line-level source helpers at the bottom mirror src/workbench/source.ts. They exist so a panel
 * edit can be expressed as one line replacement in a single round trip; the server re-parses the
 * result and is the authority on what the line means.
 */

export function clientScript(): string {
  return String.raw`
(function () {
  'use strict'

  var state = {
    source: '',
    svg: '',
    targets: [],
    canvas: { width: 375, height: 812 },
    selected: null,
    // Canvas transform: screen = world * zoom + pan
    zoom: 1,
    panX: 40,
    panY: 40,
    editor: null,
    dirty: false,
  }

  var $ = function (id) { return document.getElementById(id) }
  var stage = $('stage')
  var world = $('world')
  var frame = $('frame')
  var selBox = $('sel')

  // ---------------------------------------------------------------- bootstrap

  fetch('/api/bootstrap')
    .then(function (r) { return r.json() })
    .then(function (b) {
      state.source = b.source
      state.canvas = b.canvas
      state.targets = b.targets
      $('fname').textContent = b.name
      $('frame-label').textContent = b.name + ' · ' + b.canvas.width + '×' + b.canvas.height
      buildComponentPanel(b.components)
      buildEditor()
      applyRender(b)
      fitToStage()
      if (b.errors.length) showErrors(b.errors)
    })

  function applyRender(b) {
    state.svg = b.svg
    state.targets = b.targets
    // Replace only the SVG inside the frame, so the frame's own label and box survive
    var old = frame.querySelector('svg')
    if (old) old.remove()
    if (b.svg) {
      var host = document.createElement('div')
      host.innerHTML = b.svg
      var svg = host.querySelector('svg')
      if (svg) {
        svg.removeAttribute('width')
        svg.removeAttribute('height')
        svg.style.display = 'block'
        frame.appendChild(svg)
      }
    }
    frame.style.width = state.canvas.width + 'px'
    frame.style.height = state.canvas.height + 'px'
    if (state.selected) {
      var still = state.targets.filter(function (t) { return t.nodeId === state.selected.nodeId })[0]
      state.selected = still || null
      if (!still) clearSelection()
    }
    drawSelection()
    if (b.errors && b.errors.length) showErrors(b.errors)
    else $('status').textContent = state.dirty ? '未保存' : ''
  }

  function showErrors(errs) {
    $('status').innerHTML = '<span style="color:#b91c1c">' +
      errs.map(function (e) { return '第 ' + e.line + ' 行：' + escapeHtml(e.message) }).join('<br>') + '</span>'
  }

  // ---------------------------------------------------------------- editor

  function buildEditor() {
    var ta = $('src')
    if (typeof CodeMirror === 'undefined') {
      // No editor package: fall back to the textarea, which still round-trips edits
      ta.value = state.source
      ta.style.cssText = 'flex:1;width:100%;border:0;padding:10px;font:12.5px/1.6 monospace;resize:none;outline:none'
      var t = null
      ta.addEventListener('input', function () {
        clearTimeout(t)
        t = setTimeout(function () { sendEdit({ source: ta.value }) }, 200)
      })
      return
    }
    state.editor = CodeMirror.fromTextArea(ta, {
      lineNumbers: true,
      mode: null,
      indentUnit: 2,
      tabSize: 2,
      indentWithTabs: false,
    })
    state.editor.setValue(state.source)
    var timer = null
    state.editor.on('change', function () {
      clearTimeout(timer)
      timer = setTimeout(function () { sendEdit({ source: state.editor.getValue() }) }, 200)
    })
  }

  /** Push the server's source back into the editor without retriggering the change handler */
  function syncEditor(text) {
    if (state.editor) {
      var cur = state.editor.getValue()
      if (cur !== text) state.editor.setValue(text)
    } else {
      var ta = $('src')
      if (ta.value !== text) ta.value = text
    }
  }

  // ---------------------------------------------------------------- components

  function buildComponentPanel(comps) {
    var host = $('comps')
    host.innerHTML = ''
    comps.forEach(function (c) {
      var b = document.createElement('button')
      b.className = 'comp'
      b.innerHTML = '<span class="n">@' + escapeHtml(c.name) + '</span>' +
        (c.attrs && c.attrs.length ? '<br><span class="a">' + escapeHtml(c.attrs.slice(0, 4).join(', ')) + '</span>' : '')
      b.title = '点击插入到光标所在行之后'
      b.addEventListener('click', function () { insertComponent(c.name) })
      host.appendChild(b)
    })
  }

  function insertComponent(name) {
    var line = state.editor ? state.editor.getCursor().line + 1 : countLines()
    var indent = state.editor ? indentOf(state.editor.getLine(state.editor.getCursor().line)) : 0
    sendEdit({ insert: { after: line, lines: ['@' + name], indent: indent } })
  }

  function countLines() { return state.source.split('\n').length }
  function indentOf(line) {
    var m = /^ */.exec(line || '')
    return m ? m[0].length : 0
  }

  // ---------------------------------------------------------------- canvas

  function applyTransform() {
    world.style.transform = 'translate(' + state.panX + 'px,' + state.panY + 'px) scale(' + state.zoom + ')'
    $('zoom-val').textContent = Math.round(state.zoom * 100) + '%'
    drawSelection()
  }

  function fitToStage() {
    var w = stage.clientWidth, h = stage.clientHeight
    var z = Math.min((w - 80) / state.canvas.width, (h - 80) / state.canvas.height)
    state.zoom = Math.max(0.05, Math.min(2, z))
    state.panX = (w - state.canvas.width * state.zoom) / 2
    state.panY = (h - state.canvas.height * state.zoom) / 2
    applyTransform()
  }

  $('zoom-in').addEventListener('click', function () { zoomBy(1.2) })
  $('zoom-out').addEventListener('click', function () { zoomBy(1 / 1.2) })
  $('zoom-fit').addEventListener('click', fitToStage)

  function zoomBy(f) {
    var cx = stage.clientWidth / 2, cy = stage.clientHeight / 2
    var nz = Math.max(0.05, Math.min(4, state.zoom * f))
    // Keep the point under the stage centre fixed while scaling
    state.panX = cx - (cx - state.panX) * (nz / state.zoom)
    state.panY = cy - (cy - state.panY) * (nz / state.zoom)
    state.zoom = nz
    applyTransform()
  }

  stage.addEventListener('wheel', function (e) {
    e.preventDefault()
    var r = stage.getBoundingClientRect()
    var mx = e.clientX - r.left, my = e.clientY - r.top
    if (e.ctrlKey || e.metaKey) {
      var f = e.deltaY < 0 ? 1.1 : 1 / 1.1
      var nz = Math.max(0.05, Math.min(4, state.zoom * f))
      state.panX = mx - (mx - state.panX) * (nz / state.zoom)
      state.panY = my - (my - state.panY) * (nz / state.zoom)
      state.zoom = nz
    } else {
      state.panX -= e.deltaX
      state.panY -= e.deltaY
    }
    applyTransform()
  }, { passive: false })

  // Pan by dragging empty space
  var panning = null
  stage.addEventListener('pointerdown', function (e) {
    if (e.target.closest('[data-mk-node]') || e.target.closest('.sel .h')) return
    panning = { x: e.clientX, y: e.clientY, px: state.panX, py: state.panY }
    stage.classList.add('panning')
    stage.setPointerCapture(e.pointerId)
  })
  stage.addEventListener('pointermove', function (e) {
    if (!panning) return
    state.panX = panning.px + (e.clientX - panning.x)
    state.panY = panning.py + (e.clientY - panning.y)
    applyTransform()
  })
  stage.addEventListener('pointerup', function () { panning = null; stage.classList.remove('panning') })

  // ---------------------------------------------------------------- dragging

  /**
   * Absolute position of a node's box inside the frame, read from the SVG group transforms.
   *
   * Every box is wrapped in <g transform="translate(x,y)"> and the coordinates are relative to the
   * parent, so the absolute position is the sum of the whole ancestor chain. getBBox gives the size
   * in the group's own coordinate system, which is what the layout engine produced.
   */
  function nodeRect(nodeId) {
    var g = frame.querySelector('[data-mk-node="' + cssEsc(nodeId) + '"]')
    if (!g) return null
    var x = 0, y = 0, p = g
    while (p && p !== frame) {
      var t = /translate\(([-\d.]+),([-\d.]+)\)/.exec(p.getAttribute('transform') || '')
      if (t) { x += parseFloat(t[1]); y += parseFloat(t[2]) }
      p = p.parentElement
    }
    var box = g.getBBox ? g.getBBox() : null
    return { x: x, y: y, w: box ? box.width : 0, h: box ? box.height : 0 }
  }

  /**
   * The siblings of the selected node as the drag logic wants them, plus the parent's content origin.
   *
   * The main axis is whichever one actually varies between siblings: a column parent stacks them
   * vertically, a row parent horizontally. Guessing from the dir attribute would be wrong for a
   * box that inherits its direction, so measure instead.
   */
  function dragContext(t) {
    var rects = t.siblingLines.map(function (line) {
      var sib = state.targets.filter(function (x) { return x.line === line })[0]
      // A sibling may have no box in the SVG - a @state holder, or a node the renderer skipped - and
      // a missing rect must not take the whole drag down with it
      return sib ? { line: line, rect: nodeRect(sib.nodeId), target: sib } : null
    }).filter(function (r) { return r && r.rect })
    // A lone child has nothing to reorder against, but Shift+drag still needs the parent origin to
    // place it absolutely, so a single rect is enough to carry on.
    if (rects.length < 1) return null

    var spreadY = Math.max.apply(null, rects.map(function (r) { return r.rect.y })) -
                  Math.min.apply(null, rects.map(function (r) { return r.rect.y }))
    var spreadX = Math.max.apply(null, rects.map(function (r) { return r.rect.x })) -
                  Math.min.apply(null, rects.map(function (r) { return r.rect.x }))
    var vertical = spreadY >= spreadX

    var siblings = rects.map(function (r) {
      return vertical
        ? { line: r.line, start: r.rect.y, end: r.rect.y + r.rect.h }
        : { line: r.line, start: r.rect.x, end: r.rect.x + r.rect.w }
    })
    var mine = rects.filter(function (r) { return r.line === t.line })[0]
    if (!mine) return null
    var parent = mine.target.parentId ? state.targets.filter(function (x) { return x.nodeId === mine.target.parentId })[0] : null
    var pr = parent ? nodeRect(parent.nodeId) : null
    return {
      siblings: siblings,
      vertical: vertical,
      originStart: vertical ? mine.rect.y : mine.rect.x,
      originCross: vertical ? mine.rect.x : mine.rect.y,
      // A parent with no box of its own (the page root) is the origin
      parentStart: vertical ? (pr ? pr.y : 0) : (pr ? pr.x : 0),
      parentCross: vertical ? (pr ? pr.x : 0) : (pr ? pr.y : 0),
      width: mine.rect.w,
      height: mine.rect.h,
    }
  }

  /** Which resize handle, if any, a point is on - mirrors hitHandle in src/workbench/drag.ts */
  function handleAt(px, py, rect, zone) {
    zone = zone || 6 / state.zoom
    if (px < rect.x || px > rect.x + rect.w || py < rect.y || py > rect.y + rect.h) return null
    var nearR = px >= rect.x + rect.w - zone
    var nearB = py >= rect.y + rect.h - zone
    if (nearR && nearB) return 'corner'
    if (nearR) return 'right'
    if (nearB) return 'bottom'
    return null
  }

  var drag = null
  stage.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return
    var handleEl = e.target.closest ? e.target.closest('.sel .h') : null
    var nodeEl = e.target.closest ? e.target.closest('[data-mk-node]') : null
    if (!handleEl && !nodeEl) return

    var t = state.selected
    if (!t) return
    var rect = nodeRect(t.nodeId)
    var ctx = dragContext(t)
    if (!rect || !ctx) return

    // Convert the pointer into frame coordinates so the deltas are in layout units, not screen pixels
    var fr = frame.getBoundingClientRect()
    var fx = (e.clientX - fr.left) / state.zoom
    var fy = (e.clientY - fr.top) / state.zoom

    var mode = 'move'
    if (handleEl) {
      mode = handleEl.classList.contains('r') ? 'width'
        : handleEl.classList.contains('b') ? 'height' : 'corner'
    } else {
      // The element's own edge works as a handle too, so resizing does not depend on hitting a 9px
      // square. The zone is in frame units, so it shrinks as you zoom out and stays grabbable.
      var edge = handleAt(fx, fy, rect)
      if (edge === 'right') mode = 'width'
      else if (edge === 'bottom') mode = 'height'
      else if (edge === 'corner') mode = 'corner'
    }
    drag = {
      mode: mode, target: t, rect: rect, ctx: ctx,
      fx: fx, fy: fy, shift: e.shiftKey, moved: false,
    }
    stage.setPointerCapture(e.pointerId)
    e.preventDefault()
  })

  stage.addEventListener('pointermove', function (e) {
    if (!drag) return
    var fr = frame.getBoundingClientRect()
    var fx = (e.clientX - fr.left) / state.zoom
    var fy = (e.clientY - fr.top) / state.zoom
    var dx = fx - drag.fx, dy = fy - drag.fy
    if (!drag.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return
    drag.moved = true

    if (drag.mode === 'width' || drag.mode === 'corner') {
      var w = Math.max(0, Math.round(drag.rect.w + dx))
      sendEdit({ lineEdits: [{ line: drag.target.line, text: setAttrOnLine(lineText(drag.target.line), 'w', w) }] })
      return
    }
    if (drag.mode === 'height' || drag.mode === 'corner') {
      var h = Math.max(0, Math.round(drag.rect.h + dy))
      sendEdit({ lineEdits: [{ line: drag.target.line, text: setAttrOnLine(lineText(drag.target.line), 'h', h) }] })
      return
    }

    // A move: the main axis is whichever one the parent stacks along
    var delta = drag.ctx.vertical ? dy : dx
    var cross = drag.ctx.vertical ? dx : dy
    var intent = interpretDrag({
      target: drag.target,
      delta: delta,
      crossDelta: cross,
      shift: drag.shift,
      parentStart: drag.ctx.parentStart,
      parentCross: drag.ctx.parentCross,
      originStart: drag.ctx.originStart,
      originCross: drag.ctx.originCross,
      siblings: drag.ctx.siblings,
      width: drag.ctx.width,
      height: drag.ctx.height,
    })
    if (!intent) return
    if (intent.kind === 'reorder') {
      sendEdit({ move: { from: intent.fromLine, to: intent.toLine } })
    } else if (intent.kind === 'absolute') {
      // Absolute positioning takes the element out of the flow, so say so rather than silently
      // changing the parent's height
      var line = lineText(intent.line)
      line = setAttrOnLine(line, 'position', 'abs')
      line = setAttrOnLine(line, 'x', intent.x)
      line = setAttrOnLine(line, 'y', intent.y)
      sendEdit({ lineEdits: [{ line: intent.line, text: line }] })
    }
  })

  stage.addEventListener('pointerup', function () {
    if (!drag) return
    // A drag that never passed the threshold is a click, and the click handler does the selecting
    drag = null
  })

  /** The drag decision, mirrored from src/workbench/drag.ts so a gesture is one round trip */
  function interpretDrag(input) {
    var delta = input.delta, crossDelta = input.crossDelta
    if (Math.abs(delta) < 4 && Math.abs(crossDelta) < 4) return null

    if (input.shift) {
      return {
        kind: 'absolute',
        line: input.target.line,
        x: Math.round(input.originCross + input.crossDelta - input.parentCross),
        y: Math.round(input.originStart + delta - input.parentStart),
      }
    }
    if (!input.target.reorderable || input.siblings.length < 2) return null

    var others = input.siblings.filter(function (s) { return s.line !== input.target.line })
    if (!others.length) return null
    var movingDown = delta > 0
    var ahead = others.filter(function (s) {
      return movingDown ? s.start >= input.originStart : s.end <= input.originStart
    })
    if (!ahead.length) return null
    var candidates = movingDown ? ahead.slice().reverse() : ahead
    var nowStart = input.originStart + delta
    var landing = null
    for (var i = 0; i < candidates.length; i++) {
      var mid = (candidates[i].start + candidates[i].end) / 2
      if (movingDown ? nowStart >= mid : nowStart <= mid) { landing = candidates[i]; break }
    }
    if (!landing || landing.line === input.target.line) return null
    return { kind: 'reorder', fromLine: input.target.line, toLine: landing.line }
  }

  // ---------------------------------------------------------------- selection

  stage.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-mk-node]') : null
    if (!el) { clearSelection(); return }
    var id = el.getAttribute('data-mk-node')
    var t = state.targets.filter(function (x) { return x.nodeId === id })[0]
    if (t) select(t)
  })

  function select(t) {
    state.selected = t
    buildInspector(t)
    if (state.editor) {
      state.editor.setCursor({ line: t.line - 1, ch: 0 })
      state.editor.focus()
    }
    drawSelection()
  }

  function clearSelection() {
    state.selected = null
    selBox.style.display = 'none'
    $('inspector').innerHTML = '<h3>属性</h3><p class="empty">在画布上点选一个元素</p>'
  }

  /** Screen rect of the selected node. nodeRect does the coordinate work; this only adds the pan. */
  function selectedRect() {
    if (!state.selected) return null
    return nodeRect(state.selected.nodeId)
  }

  function drawSelection() {
    var r = selectedRect()
    if (!r) { selBox.style.display = 'none'; return }
    var sx = state.panX + r.x * state.zoom
    var sy = state.panY + r.y * state.zoom
    selBox.style.display = 'block'
    selBox.style.left = sx + 'px'
    selBox.style.top = sy + 'px'
    selBox.style.width = r.w * state.zoom + 'px'
    selBox.style.height = r.h * state.zoom + 'px'
  }

  // ---------------------------------------------------------------- inspector

  function buildInspector(t) {
    var host = $('inspector')
    host.innerHTML = '<h3>属性</h3>'
    var head = document.createElement('div')
    head.className = 'field'
    head.innerHTML = '<label>组件</label><div><b>@' + escapeHtml(t.name || '?') + '</b>' +
      ' <span class="empty">第 ' + t.line + ' 行</span></div>'
    host.appendChild(head)

    // Content is editable for any component that carries inline text
    var cf = document.createElement('div')
    cf.className = 'field'
    cf.innerHTML = '<label>内容</label>'
    var ci = document.createElement('input')
    ci.type = 'text'
    ci.value = t.content || ''
    ci.addEventListener('change', function () {
      sendEdit({ lineEdits: [{ line: t.line, text: setContentOnLine(lineText(t.line), ci.value) }] })
    })
    cf.appendChild(ci)
    host.appendChild(cf)

    t.editableKeys.forEach(function (key) {
      var f = document.createElement('div')
      f.className = 'field'
      var lab = document.createElement('label')
      lab.textContent = key
      f.appendChild(lab)
      var inp = document.createElement('input')
      inp.type = 'text'
      inp.value = t.attrs[key] === undefined ? '' : String(t.attrs[key])
      inp.addEventListener('change', function () {
        var v = inp.value
        if (v === '') {
          sendEdit({ lineEdits: [{ line: t.line, text: removeAttrOnLine(lineText(t.line), key) }] })
        } else {
          sendEdit({ lineEdits: [{ line: t.line, text: setAttrOnLine(lineText(t.line), key, v) }] })
        }
      })
      f.appendChild(inp)
      host.appendChild(f)
    })

    if (t.reorderable) {
      var rf = document.createElement('div')
      rf.className = 'field'
      rf.innerHTML = '<label>顺序</label>'
      var up = document.createElement('button')
      up.textContent = '上移'
      up.style.marginRight = '6px'
      up.addEventListener('click', function () {
        var i = t.siblingLines.indexOf(t.line)
        if (i <= 0) return
        sendEdit({ move: { from: t.line, to: t.siblingLines[i - 1] } })
      })
      var dn = document.createElement('button')
      dn.textContent = '下移'
      dn.addEventListener('click', function () {
        var i = t.siblingLines.indexOf(t.line)
        if (i < 0 || i >= t.siblingLines.length - 1) return
        sendEdit({ move: { from: t.line, to: t.siblingLines[i + 1] } })
      })
      rf.appendChild(up)
      rf.appendChild(dn)
      host.appendChild(rf)
    }
  }

  /** The current text of a source line, read from the editor so unsaved typing is respected */
  function lineText(line) {
    if (state.editor) return state.editor.getLine(line - 1) || ''
    return (state.source.split('\n')[line - 1]) || ''
  }

  // ---------------------------------------------------------------- edit loop

  function sendEdit(edit) {
    fetch('/api/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(edit),
    })
      .then(function (r) { return r.json() })
      .then(function (b) {
        if (!b.ok && b.error) { $('status').innerHTML = '<span style="color:#b91c1c">' + escapeHtml(b.error) + '</span>'; return }
        state.source = b.source
        state.dirty = true
        syncEditor(b.source)
        applyRender(b)
      })
      .catch(function (e) { $('status').innerHTML = '<span style="color:#b91c1c">' + escapeHtml(String(e)) + '</span>' })
  }

  $('save').addEventListener('click', function () {
    fetch('/api/save', { method: 'POST' })
      .then(function (r) { return r.json() })
      .then(function (b) {
        if (b.ok) { state.dirty = false; $('status').textContent = '已保存' }
        else if (b.errors) showErrors(b.errors)
        else $('status').innerHTML = '<span style="color:#b91c1b">' + escapeHtml(b.error || '保存失败') + '</span>'
      })
  })

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); $('save').click() }
  })

  // ---------------------------------------------------------------- helpers

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  }
  function cssEsc(s) {
    return String(s).replace(/"/g, '\\"')
  }

  // The line-level source editor, mirrored from src/workbench/source.ts. The server is the authority
  // on what a line means; these helpers only build the replacement text so a single round trip can
  // carry the whole edit.
  function findAttrBlock(line) {
    var i = 0
    while (i < line.length) {
      var open = line.indexOf('{', i)
      if (open < 0) return null
      var close = matchingBrace(line, open)
      if (close < 0) return null
      if (parsesAsAttrs(line.slice(open + 1, close))) return { start: open, end: close + 1, inner: line.slice(open + 1, close) }
      i = open + 1
    }
    return null
  }
  function matchingBrace(s, start) {
    var depth = 0, quote = null
    for (var i = start; i < s.length; i++) {
      var c = s[i]
      if (quote) { if (c === quote) quote = null; continue }
      if (c === '"' || c === "'") { quote = c; continue }
      if (c === '{') depth++
      else if (c === '}') { depth--; if (depth === 0) return i }
    }
    return -1
  }
  function parsesAsAttrs(inner) {
    if (inner.trim() === '') return true
    return splitAttrs(inner).every(function (p) {
      p = p.trim()
      if (p === '') return true
      var eq = p.indexOf('=')
      if (eq < 0) return /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(p)
      return /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(p.slice(0, eq).trim()) && p.slice(eq + 1).trim() !== ''
    })
  }
  function splitAttrs(s) {
    var parts = [], cur = '', quote = null, depth = 0
    for (var i = 0; i < s.length; i++) {
      var c = s[i]
      if (quote) { cur += c; if (c === quote) quote = null; continue }
      if (c === '"' || c === "'") { quote = c; cur += c; continue }
      if (c === '{') depth++
      if (c === '}') depth--
      if (c === ',' && depth === 0) {
        var next = s.slice(i + 1).split(',')[0].trim()
        if (/^[a-zA-Z_][a-zA-Z0-9_-]*\s*=/.test(next) || /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(next)) {
          parts.push(cur); cur = ''; continue
        }
      }
      cur += c
    }
    parts.push(cur)
    return parts
  }
  function attrSpans(line) {
    var b = findAttrBlock(line)
    if (!b) return []
    var out = [], cursor = b.start + 1
    splitAttrs(b.inner).forEach(function (part) {
      var at = b.inner.indexOf(part, cursor - (b.start + 1))
      var off = at < 0 ? cursor : b.start + 1 + at
      var eq = part.indexOf('=')
      var key = (eq < 0 ? part : part.slice(0, eq)).trim()
      if (key !== '') out.push({ key: key, start: off, end: off + part.length })
      cursor = off + part.length
    })
    return out
  }
  function renderValue(v) {
    if (v === 'true') return ''
    if (/[\s,{}"'=]/.test(v)) return '"' + v.replace(/"/g, '\\"') + '"'
    return v
  }
  function setAttrOnLine(line, key, value) {
    var rep = key + '=' + renderValue(value)
    var spans = attrSpans(line).filter(function (s) { return s.key === key })
    if (spans.length) {
      var work = line
      if (spans.length > 1) {
        var dups = spans.slice(1).map(function (s) { return dropRange(line, s) })
        work = cutRanges(line, dups)
      }
      var t = attrSpans(work).filter(function (s) { return s.key === key })[0]
      return work.slice(0, t.start) + rep + work.slice(t.end)
    }
    var b = findAttrBlock(line)
    if (b) {
      var inner = b.inner.trim()
      return line.slice(0, b.start + 1) + inner + (inner === '' ? '' : ', ') + rep + line.slice(b.end - 1)
    }
    var at = line.indexOf('//')
    var body = at < 0 ? line : line.slice(0, at)
    var comment = at < 0 ? '' : line.slice(at)
    return body.replace(/\s+$/, '') + ' {' + rep + '}' + (comment === '' ? '' : ' ' + comment)
  }
  function removeAttrOnLine(line, key) {
    var spans = attrSpans(line).filter(function (s) { return s.key === key })
    if (!spans.length) return line
    var out = cutRanges(line, spans.map(function (s) { return dropRange(line, s) }))
    var b = findAttrBlock(out)
    if (b && b.inner.trim() === '') return out.slice(0, b.start).replace(/\s+$/, '') + out.slice(b.end)
    return out
  }
  function dropRange(line, span) {
    var start = span.start
    while (start > 0 && /[\s,]/.test(line[start - 1])) start--
    var end = span.end
    while (end < line.length && /[\s,]/.test(line[end])) end++
    return [start, end]
  }
  function cutRanges(line, ranges) {
    var sorted = ranges.slice().sort(function (a, b) { return a[0] - b[0] })
    var out = '', cursor = 0
    sorted.forEach(function (r) {
      if (r[0] < cursor) return
      out += line.slice(cursor, r[0])
      cursor = r[1]
    })
    return out + line.slice(cursor)
  }
  var ID_RE = /(?:^|\s)#([a-zA-Z_][a-zA-Z0-9_-]*)(?=\s|$|\{)/
  function setContentOnLine(line, content) {
    var m = /^(\s*)@([a-zA-Z][a-zA-Z0-9_-]*)(.*)$/s.exec(line)
    if (!m) return line
    var rest = m[3]
    var b = findAttrBlock(rest)
    var before = b ? rest.slice(0, b.start) : rest
    var after = b ? rest.slice(b.start) : ''
    var idm = ID_RE.exec(before)
    var id = idm ? '#' + idm[1] : ''
    var idFirst = idm ? before.slice(0, idm.index).trim() === '' : false
    var nc = content.trim() === '' ? '' : ' ' + content.trim()
    var ni = id === '' ? '' : ' ' + id
    var mid = idFirst ? ni + nc : nc + ni
    var gap = after === '' ? '' : ' '
    return m[1] + '@' + m[2] + mid + gap + after
  }
})()
`
}
