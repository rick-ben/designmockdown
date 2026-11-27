/**
 * Static multi-page HTML viewer.
 *
 * This is the export/preview shell for a document with more than one page. It is deliberately
 * headerless: the old wrapper put a sticky toolbar above the canvas, which framed the design as a
 * document rather than as a canvas. Everything here floats over the canvas and can be ignored.
 *
 * No dependencies: pan/zoom is a single transform on the world element, so the SVG stays crisp and
 * the exported file works from the filesystem.
 */

export interface DocumentPage {
  key: string
  title: string
  /** Canvas position from `@page {x=.., y=..}`; absent pages are laid out left to right */
  x?: number
  y?: number
  width: number
  height: number
  svg: string
}

export interface DocumentHtmlOptions {
  title: string
  dark?: boolean
  /** Prototype navigation: `onclick=goto:<page key>` flies the canvas to that page */
  interactive?: boolean
}

/** Both a stable key and a readable label for the frame */
function frameLabel(page: DocumentPage): string {
  return `${page.title} · ${page.width}×${page.height}`
}

export function renderDocumentHtml(pages: DocumentPage[], opts: DocumentHtmlOptions): string {
  const gap = 80
  let cursor = 0
  const placed = pages.map((p, i) => {
    // An explicit position wins; otherwise lay the page out after the previous one. Mixed layouts
    // are allowed: a page with x/y can sit anywhere while the rest continue the row.
    const x = p.x ?? cursor
    const y = p.y ?? 0
    cursor = Math.max(cursor, x + p.width + gap)
    return { ...p, x, y, index: i }
  })

  const dark = opts.dark === true
  const c = dark
    ? { page: '#0B0D12', text: '#E7E9EE', text2: '#9AA1AF', surface: '#171A22', border: '#2A2F3A', brand: '#6E8BFF' }
    : { page: '#E9ECF2', text: '#1A1D24', text2: '#6B7280', surface: '#FFFFFF', border: '#DDE1EA', brand: '#4F6EF7' }

  const frames = placed
    .map(
      (p) => `<div class="frame" data-key="${escapeAttr(p.key)}" data-x="${p.x}" data-y="${p.y}" data-w="${p.width}" data-h="${p.height}" style="left:${p.x}px;top:${p.y}px;width:${p.width}px;height:${p.height}px">
  <span class="label">${escapeText(frameLabel(p))}</span>
  ${p.svg}
</div>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN"${dark ? ' class="dark"' : ''}>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeText(opts.title)} · DesignMockdown</title>
<style>
  :root { color-scheme: ${dark ? 'dark' : 'light'}; }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { font: 13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
         background: ${c.page}; color: ${c.text}; overflow: hidden; }
  #stage { position: fixed; inset: 0; cursor: grab; overflow: hidden;
           background-image: radial-gradient(${dark ? 'rgba(255,255,255,.06)' : 'rgba(15,23,42,.08)'} 1px, transparent 1px);
           background-size: 24px 24px; }
  #stage.panning { cursor: grabbing; }
  #world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  .frame { position: absolute; background: #FFF; border-radius: 2px;
           box-shadow: 0 1px 3px rgba(15,23,42,.10), 0 12px 32px rgba(15,23,42,.12); }
  .frame .label { position: absolute; left: 0; top: -24px; font-size: 12px; color: ${c.text2};
                  white-space: nowrap; user-select: none; }
  .frame svg { display: block; border-radius: 2px; }
  .bar { position: fixed; right: 18px; bottom: 18px; display: flex; align-items: center; gap: 4px;
         background: ${c.surface}; border: 1px solid ${c.border}; border-radius: 10px; padding: 4px;
         box-shadow: 0 6px 24px rgba(15,23,42,.14); user-select: none; }
  .bar button { font: inherit; font-size: 12px; min-width: 28px; height: 28px; padding: 0 8px; border: 0;
                border-radius: 6px; background: transparent; color: ${c.text}; cursor: pointer; }
  .bar button:hover { background: ${dark ? '#232833' : '#F1F3F8'}; }
  .bar .val { min-width: 46px; text-align: center; color: ${c.text2}; font-variant-numeric: tabular-nums; }
  .pages { position: fixed; left: 18px; top: 18px; display: flex; gap: 6px; flex-wrap: wrap; max-width: 60vw; }
  .pages button { font: inherit; font-size: 12px; padding: 6px 10px; border-radius: 8px;
                  border: 1px solid ${c.border}; background: ${c.surface}; color: ${c.text}; cursor: pointer;
                  box-shadow: 0 2px 10px rgba(15,23,42,.08); }
  .pages button:hover { border-color: ${c.brand}; color: ${c.brand}; }
</style>
</head>
<body>
<div id="stage"><div id="world">${frames}</div></div>
<div class="pages" id="pages">${placed
    .map((p) => `<button data-goto="${escapeAttr(p.key)}">${escapeText(p.title)}</button>`)
    .join('')}</div>
<div class="bar">
  <button id="zoom-out" title="缩小">−</button>
  <span class="val" id="zoom-val">100%</span>
  <button id="zoom-in" title="放大">+</button>
  <button id="fit" title="适应全部">适应</button>
</div>
<script>
(function () {
  'use strict';
  var stage = document.getElementById('stage');
  var world = document.getElementById('world');
  var frames = Array.prototype.slice.call(world.querySelectorAll('.frame'));
  var zoom = 1, panX = 0, panY = 0;

  function apply() {
    world.style.transform = 'translate(' + panX + 'px,' + panY + 'px) scale(' + zoom + ')';
    document.getElementById('zoom-val').textContent = Math.round(zoom * 100) + '%';
  }
  function bounds() {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    frames.forEach(function (f) {
      var x = parseFloat(f.dataset.x), y = parseFloat(f.dataset.y);
      var w = parseFloat(f.dataset.w), h = parseFloat(f.dataset.h);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
    });
    if (!frames.length) return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }
  function fit() {
    var b = bounds();
    var w = b.maxX - b.minX, h = b.maxY - b.minY;
    var pad = 96;
    zoom = Math.min(2, Math.max(0.05, Math.min((stage.clientWidth - pad) / w, (stage.clientHeight - pad) / h)));
    panX = (stage.clientWidth - w * zoom) / 2 - b.minX * zoom;
    panY = (stage.clientHeight - h * zoom) / 2 - b.minY * zoom;
    apply();
  }
  function centre(key) {
    var f = frames.filter(function (n) { return n.dataset.key === key; })[0];
    if (!f) return false;
    var w = parseFloat(f.dataset.w), h = parseFloat(f.dataset.h);
    var x = parseFloat(f.dataset.x), y = parseFloat(f.dataset.y);
    zoom = Math.min(1, Math.min((stage.clientWidth - 96) / w, (stage.clientHeight - 96) / h));
    panX = stage.clientWidth / 2 - (x + w / 2) * zoom;
    panY = stage.clientHeight / 2 - (y + h / 2) * zoom;
    apply();
    return true;
  }
  function zoomAt(factor, cx, cy) {
    var nz = Math.min(4, Math.max(0.05, zoom * factor));
    panX = cx - (cx - panX) * (nz / zoom);
    panY = cy - (cy - panY) * (nz / zoom);
    zoom = nz;
    apply();
  }

  document.getElementById('zoom-in').onclick = function () { zoomAt(1.2, stage.clientWidth / 2, stage.clientHeight / 2); };
  document.getElementById('zoom-out').onclick = function () { zoomAt(1 / 1.2, stage.clientWidth / 2, stage.clientHeight / 2); };
  document.getElementById('fit').onclick = fit;

  stage.addEventListener('wheel', function (e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX, e.clientY);
    } else {
      panX -= e.deltaX; panY -= e.deltaY; apply();
    }
  }, { passive: false });

  var panning = null;
  stage.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || e.target.closest('.bar, .pages')) return;
    panning = { x: e.clientX, y: e.clientY, px: panX, py: panY };
    stage.classList.add('panning');
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', function (e) {
    if (!panning) return;
    panX = panning.px + (e.clientX - panning.x);
    panY = panning.py + (e.clientY - panning.y);
    apply();
  });
  stage.addEventListener('pointerup', function () { panning = null; stage.classList.remove('panning'); });

  document.getElementById('pages').addEventListener('click', function (e) {
    var b = e.target.closest('[data-goto]');
    if (b) centre(b.getAttribute('data-goto'));
  });

${opts.interactive ? `
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-mk-onclick]') : null;
    if (!el) return;
    var action = el.getAttribute('data-mk-onclick') || '';
    e.preventDefault();
    if (action.indexOf('goto:') === 0) {
      var key = action.slice(5);
      if (!centre(key) && typeof window.DM_GOTO_FALLBACK === 'function') window.DM_GOTO_FALLBACK(key);
      return;
    }
    if (action === 'back') { if (window.history.length > 1) window.history.back(); return; }
    if (action.indexOf('toggle:') === 0) {
      var sel = action.slice(7);
      var targets = document.querySelectorAll('[data-mk-id="' + sel + '"]');
      for (var i = 0; i < targets.length; i++) {
        var t = targets[i];
        var hidden = t.getAttribute('data-mk-hidden') === 'true';
        t.setAttribute('data-mk-hidden', hidden ? 'false' : 'true');
        t.style.display = hidden ? '' : 'none';
      }
      return;
    }
    if (action.indexOf('link:') === 0) window.open(action.slice(5), '_blank', 'noopener');
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = document.activeElement;
    if (!el || !el.getAttribute || !el.getAttribute('data-mk-onclick')) return;
    e.preventDefault();
    el.click();
  });
` : ''}
  fit();
  window.addEventListener('resize', fit);
})();
</script>
</body>
</html>`
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;')
}