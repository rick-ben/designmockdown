/**
 * Playground: a single page that turns text into a design, no install step.
 *
 * Deliberately not the workbench: the workbench edits a file on disk and knows about selection,
 * operations and the canvas. The playground is the "60 seconds from zero" surface - type, see,
 * download. It holds no file handle, so nothing here can damage a project.
 *
 * No build step, no framework: one HTML string, one textarea, one fetch.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { parseDocument } from '../core/parser.ts'
import { resolve } from '../core/resolver.ts'
import { renderSvg } from '../render/svg.ts'
import { renderDocumentHtml } from '../render/document-html.ts'
import { DesignMockdownError } from '../core/errors.ts'
import { errorToDiagnostic, type Diagnostic } from '../core/diagnostics.ts'
import { PRESET_THEMES } from '../core/tokens.ts'
import { PLAYGROUND_EXAMPLES } from './examples.ts'

export interface PlaygroundPage {
  key: string
  title: string
  width: number
  height: number
  svg: string
}

export interface PlaygroundRender {
  ok: boolean
  pages: PlaygroundPage[]
  diagnostics: Diagnostic[]
}

export interface PlaygroundOptions {
  source: string
  port: number
  theme?: string
}

// The gallery lives in its own module: it is content, not server logic, and it is large
export { PLAYGROUND_EXAMPLES }

/**
 * Share links carry the whole document, deflated and base64url encoded.
 *
 * Doing it here rather than in the browser keeps one implementation: the same function is tested and
 * used, instead of a JS copy that silently drifts from the TypeScript one. Deflating Chinese source
 * and base64url-encoding it lands at 0.23-0.40x of what percent-encoding would cost - the difference
 * between a pasteable link and one every chat client wraps four times.
 */
export function encodeShare(source: string): string {
  return deflateRawSync(Buffer.from(source, 'utf8')).toString('base64url')
}

/** Returns null rather than throwing: a truncated link is a user error, not a crash */
export function decodeShare(payload: string): string | null {
  try {
    const text = inflateRawSync(Buffer.from(payload, 'base64url')).toString('utf8')
    return text.length > 0 ? text : null
  } catch {
    return null
  }
}

/** Render every page, collecting diagnostics instead of throwing. Never writes anything. */
export function renderPlayground(source: string, themeName?: string): PlaygroundRender {
  try {
    const doc = parseDocument(source, 'playground.dm')
    const pages: PlaygroundPage[] = []
    const diagnostics: Diagnostic[] = []
    for (const page of doc.pages) {
      // key is a parser fact; resolve rewrites the tree, so read it first
      const key = page.key ?? page.title
      const result = resolve(page)
      diagnostics.push(...result.diagnostics)
      const theme =
        themeName && PRESET_THEMES[themeName]
          ? { ...result.theme, name: themeName, tokens: { ...PRESET_THEMES[themeName] } }
          : result.theme
      const svg = renderSvg(result.page, theme, result.canvas, { withTitle: true })
      pages.push({ key, title: page.title, width: result.canvas.width, height: result.canvas.height, svg })
    }
    return { ok: true, pages, diagnostics }
  } catch (e) {
    if (e instanceof DesignMockdownError) return { ok: false, pages: [], diagnostics: [errorToDiagnostic(e)] }
    throw e
  }
}

function readBody(req: IncomingMessage, limit = 2 * 1024 * 1024): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function json(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) })
  res.end(body)
}

/** Export a whole document as HTML (every page side by side), for the download button */
export function playgroundHtml(source: string, themeName?: string): string {
  const rendered = renderPlayground(source, themeName)
  const doc = parseDocument(source, 'playground.dm')
  return renderDocumentHtml(
    rendered.pages.map((p) => ({ key: p.key, title: p.title, width: p.width, height: p.height, svg: p.svg })),
    {
      title: doc.pages[0]?.meta.title?.trim() || 'DesignMockdown playground',
      dark: themeName === 'dark',
      interactive: true,
    },
  )
}

export function createPlayground(opts: PlaygroundOptions): { server: Server } {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    void (async () => {
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const html = playgroundDocument(opts.source, opts.theme)
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(html)
        return
      }

      if (req.method === 'GET' && url.pathname === '/api/examples') {
        json(res, 200, { examples: PLAYGROUND_EXAMPLES })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/share') {
        let body: { source?: string }
        try {
          body = JSON.parse(await readBody(req)) as { source?: string }
        } catch {
          json(res, 400, { error: 'body must be JSON' })
          return
        }
        if (typeof body.source !== 'string') {
          json(res, 400, { error: 'source is required' })
          return
        }
        json(res, 200, { hash: encodeShare(body.source) })
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/unshare') {
        let body: { hash?: string }
        try {
          body = JSON.parse(await readBody(req)) as { hash?: string }
        } catch {
          json(res, 400, { error: 'body must be JSON' })
          return
        }
        const source = typeof body.hash === 'string' ? decodeShare(body.hash.replace(/^#?s=/, '')) : null
        if (source === null) {
          json(res, 400, { error: '分享链接已损坏或不完整' })
          return
        }
        json(res, 200, { source })
        return
      }

      if (req.method === 'POST' && (url.pathname === '/api/render' || url.pathname === '/api/export')) {
        let body: { source?: string; format?: string }
        try {
          body = JSON.parse(await readBody(req)) as { source?: string; format?: string }
        } catch {
          json(res, 400, { error: 'body must be JSON' })
          return
        }
        if (typeof body.source !== 'string') {
          json(res, 400, { error: 'source is required' })
          return
        }

        if (url.pathname === '/api/render') {
          json(res, 200, renderPlayground(body.source, opts.theme))
          return
        }

        const format = body.format === 'html' ? 'html' : 'svg'
        if (format === 'html') {
          const html = playgroundHtml(body.source, opts.theme)
          res.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'content-disposition': 'attachment; filename="designmockdown.html"',
          })
          res.end(html)
          return
        }

        const rendered = renderPlayground(body.source, opts.theme)
        if (!rendered.ok) {
          json(res, 422, rendered)
          return
        }
        res.writeHead(200, {
          'content-type': 'image/svg+xml; charset=utf-8',
          'content-disposition': 'attachment; filename="designmockdown.svg"',
        })
        res.end(rendered.pages[0]?.svg ?? '')
        return
      }

      json(res, 404, { error: 'not found' })
    })().catch((e: unknown) => {
      json(res, 500, { error: e instanceof Error ? e.message : String(e) })
    })
  })

  return { server }
}

/** The page itself. Plain string, no bundler: the playground must run where nothing is built. */
export function playgroundDocument(initialSource: string, themeName?: string): string {
  const initial = JSON.stringify(initialSource)
  const examples = JSON.stringify(PLAYGROUND_EXAMPLES)
  const theme = JSON.stringify(themeName ?? '')
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DesignMockdown playground</title>
<style>
  :root { --bg:#0f1115; --panel:#171a21; --panel-2:#1e222b; --line:#262b36; --text:#e6e9ef; --muted:#9aa4b2; --brand:#4f6ef7; --warn:#f0b429; --err:#f2545b; --ok:#22c55e; }
  * { box-sizing:border-box; }
  html,body { height:100%; }
  body { margin:0; display:flex; flex-direction:column; background:var(--bg); color:var(--text); font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif; }
  header { display:flex; align-items:center; gap:10px; padding:9px 14px; border-bottom:1px solid var(--line); background:var(--panel); }
  header h1 { font-size:13px; margin:0 6px 0 0; font-weight:600; letter-spacing:.02em; white-space:nowrap; }
  header .spacer { flex:1; }
  select,button { font:inherit; color:var(--text); background:var(--panel-2); border:1px solid var(--line); border-radius:7px; padding:6px 10px; cursor:pointer; transition:background .12s,border-color .12s; }
  select:hover,button:hover { background:#262b36; }
  button.primary { background:var(--brand); border-color:var(--brand); color:#fff; }
  button.primary:hover { background:#5c7bff; }
  button.ghost { background:transparent; }
  main { flex:1; display:grid; grid-template-columns:minmax(320px,42%) 1fr; min-height:0; }
  .pane { min-height:0; display:flex; flex-direction:column; }
  .pane + .pane { border-left:1px solid var(--line); }
  .pane-head { display:flex; align-items:center; gap:8px; padding:6px 12px; font-size:11.5px; color:var(--muted); border-bottom:1px solid var(--line); }
  .pane-head .dot { width:6px; height:6px; border-radius:99px; background:var(--ok); }
  textarea { flex:1; width:100%; resize:none; border:0; outline:0; padding:14px 16px; background:var(--panel); color:var(--text); font:13px/1.7 ui-monospace,SFMono-Regular,Consolas,monospace; tab-size:2; }
  .stage { flex:1; overflow:auto; display:flex; align-items:flex-start; gap:24px; padding:24px; background:#0b0d11; }
  .page { background:#fff; border-radius:10px; box-shadow:0 10px 30px rgba(0,0,0,.4); overflow:hidden; flex:0 0 auto; }
  .tabs { display:flex; gap:6px; padding:8px 12px; border-bottom:1px solid var(--line); background:var(--panel); }
  .tabs button { padding:4px 10px; font-size:12px; }
  .tabs button[aria-pressed="true"] { background:var(--brand); border-color:var(--brand); color:#fff; }
  .diag { padding:8px 12px; border-top:1px solid var(--line); background:var(--panel); font-size:12px; max-height:120px; overflow:auto; }
  .diag .err { color:var(--err); }
  .diag .warn { color:var(--warn); }
  .empty { color:var(--muted); padding:24px; }
  .toast { position:fixed; left:16px; bottom:16px; display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:9px; background:var(--panel-2); border:1px solid var(--line); box-shadow:0 8px 24px rgba(0,0,0,.35); font-size:12.5px; }
  .toast[hidden] { display:none; }
  .toast button { padding:3px 8px; font-size:12px; }
  /* Anchored under the control that asked the question; JS sets left/top so it never lands far away */
  .ask { position:fixed; left:12px; top:60px; display:flex; align-items:center; gap:10px; padding:10px 12px; border-radius:10px; background:var(--panel-2); border:1px solid var(--line); box-shadow:0 10px 30px rgba(0,0,0,.45); font-size:12.5px; max-width:calc(100vw - 24px); }
  .ask[hidden] { display:none; }
  @media (max-width:900px) { main { grid-template-columns:1fr; grid-template-rows:minmax(200px,40%) 1fr; } .pane + .pane { border-left:0; border-top:1px solid var(--line); } }
</style>
</head>
<body>
<header>
  <h1>DesignMockdown</h1>
  <select id="examples" aria-label="示例"><option value="">示例…</option></select>
  <button id="reset" class="ghost" title="恢复到启动时的内容">重置</button>
  <span class="spacer"></span>
  <button id="share" title="把当前内容编码进链接">分享链接</button>
  <button id="download-svg" class="ghost">下载 SVG</button>
  <button id="download-html" class="primary">下载 HTML</button>
</header>
<main>
  <div class="pane">
    <div class="pane-head"><span class="dot"></span><span id="status">草稿保存在本机</span></div>
    <textarea id="source" spellcheck="false" aria-label="DesignMockdown 源码"></textarea>
  </div>
  <div class="pane">
    <div class="tabs" id="tabs" hidden></div>
    <div class="stage" id="stage"><div class="empty">在左侧输入，右侧实时出图</div></div>
    <div class="diag" id="diag" hidden></div>
  </div>
</main>
<div class="toast" id="toast" hidden><span id="toast-text"></span><button id="toast-action" hidden></button></div>
<div class="ask" id="ask" hidden><span id="ask-text"></span><button id="ask-yes" class="primary">覆盖</button><button id="ask-no">取消</button></div>
<script>
(function () {
  var EXAMPLES = ${examples};
  var INITIAL = ${initial};
  var THEME = ${theme};
  var DRAFT_KEY = 'designmockdown.playground.draft.v1';
  var source = document.getElementById('source');
  var stage = document.getElementById('stage');
  var tabs = document.getElementById('tabs');
  var diag = document.getElementById('diag');
  var picker = document.getElementById('examples');
  var askAnchor = null;
  var status = document.getElementById('status');
  var toast = document.getElementById('toast');
  var toastText = document.getElementById('toast-text');
  var toastAction = document.getElementById('toast-action');
  var ask = document.getElementById('ask');
  var askText = document.getElementById('ask-text');
  var pages = [];
  var active = 0;
  var timer = null;
  var askYes = null;
  var toastTimer = null;

  EXAMPLES.forEach(function (ex, i) {
    var opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = ex.name;
    picker.appendChild(opt);
  });

  function tell(text, actionLabel, action) {
    toastText.textContent = text;
    toast.hidden = false;
    if (actionLabel && action) {
      toastAction.hidden = false;
      toastAction.textContent = actionLabel;
      toastAction.onclick = function () { hideToast(); action(); };
    } else {
      toastAction.hidden = true;
      toastAction.onclick = null;
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 6000);
  }

  function hideToast() {
    toast.hidden = true;
  }

  /** A calm inline confirm: native dialogs are noisy and some webviews swallow them entirely */
  function confirmWith(text, onYes, anchor) {
    askText.textContent = text;
    ask.hidden = false;
    askYes = onYes;
    askAnchor = anchor || picker;
    placeAsk();
  }

  /**
   * Put the ask bar right under the control that opened it. A confirm pinned to the window bottom
   * sat a screen away from the example picker in the top-left, which is exactly the trip the
   * control was meant to save.
   */
  function placeAsk() {
    var el = askAnchor || picker;
    var a = el.getBoundingClientRect();
    var box = ask.getBoundingClientRect();
    var left = Math.max(12, Math.min(a.left, window.innerWidth - box.width - 12));
    var top = a.bottom + 8;
    if (top + box.height > window.innerHeight - 12) top = Math.max(12, a.top - box.height - 8);
    ask.style.left = left + 'px';
    ask.style.top = top + 'px';
  }

  function closeAsk() {
    ask.hidden = true;
    askYes = null;
  }

  window.addEventListener('resize', function () { if (!ask.hidden) placeAsk(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !ask.hidden) closeAsk(); });

  document.getElementById('ask-yes').addEventListener('click', function () {
    var run = askYes;
    closeAsk();
    if (run) run();
  });
  document.getElementById('ask-no').addEventListener('click', closeAsk);


  function show() {
    stage.innerHTML = '';
    if (!pages.length) {
      stage.innerHTML = '<div class="empty">这一页还什么都没有</div>';
      return;
    }
    pages.forEach(function (p, i) {
      if (i !== active) return;
      var box = document.createElement('div');
      box.className = 'page';
      box.style.width = p.width + 'px';
      box.innerHTML = p.svg;
      stage.appendChild(box);
    });
  }

  function paintTabs() {
    tabs.innerHTML = '';
    tabs.hidden = pages.length < 2;
    pages.forEach(function (p, i) {
      var b = document.createElement('button');
      b.textContent = p.title || p.key || ('页 ' + (i + 1));
      b.setAttribute('aria-pressed', String(i === active));
      b.addEventListener('click', function () { active = i; paintTabs(); show(); });
      tabs.appendChild(b);
    });
  }

  function paintDiag(list) {
    diag.innerHTML = '';
    diag.hidden = !list.length;
    list.forEach(function (d) {
      var row = document.createElement('div');
      row.className = d.severity === 'error' ? 'err' : 'warn';
      var where = d.pos ? 'line ' + d.pos.line + ': ' : '';
      row.textContent = where + d.message + (d.hint ? '  → ' + d.hint : '');
      diag.appendChild(row);
    });
  }

  function apply(data) {
    pages = data.pages || [];
    if (active >= pages.length) active = 0;
    paintTabs();
    show();
    paintDiag(data.diagnostics || []);
    if (!data.ok && !pages.length) {
      stage.innerHTML = '<div class="empty">先修好上面的错误</div>';
    }
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ source: source.value, at: Date.now() }));
      status.textContent = '草稿已保存 · 仅本机';
    } catch (e) {
      status.textContent = '草稿无法保存（浏览器禁用了本地存储）';
    }
  }

  function render() {
    fetch('/api/render', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: source.value })
    })
      .then(function (r) { return r.json(); })
      .then(apply)
      .catch(function (e) { paintDiag([{ severity: 'error', message: String(e) }]); });
  }

  function debounced() {
    clearTimeout(timer);
    timer = setTimeout(function () { saveDraft(); render(); }, 250);
  }

  /** Switch the buffer, keeping one step of history so a mis-click is undoable */
  function replaceSource(text, why) {
    var previous = source.value;
    source.value = text;
    saveDraft();
    render();
    if (previous && previous !== text) {
      tell(why, '撤销', function () {
        source.value = previous;
        saveDraft();
        render();
      });
    }
  }

  function switchExample(index) {
    var ex = EXAMPLES[index];
    if (!ex) return;
    var go = function () {
      replaceSource(ex.source, '已载入示例：' + ex.name);
      picker.value = String(index);
    };
    if (source.value.trim() && source.value !== ex.source) {
      confirmWith('切换示例会覆盖当前内容（可撤销）', go, picker);
    } else {
      go();
    }
  }

  picker.addEventListener('change', function () {
    if (picker.value === '') return;
    switchExample(Number(picker.value));
  });

  function download(format) {
    fetch('/api/export', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: source.value, format: format })
    })
      .then(function (r) { return r.ok ? r.blob() : r.json().then(function (d) { throw new Error(d.error || '导出失败'); }); })
      .then(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'designmockdown.' + format;
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      })
      .catch(function (e) { paintDiag([{ severity: 'error', message: String(e.message || e) }]); });
  }

  function copy(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
    function fallback() {
      var box = document.createElement('textarea');
      box.value = text;
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.appendChild(box);
      box.select();
      // execCommand returns false instead of throwing when the browser blocks it, so trust the
      // return value - claiming "copied" while the clipboard is empty is the worst outcome here
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(box);
      if (ok) done();
      else tell('复制失败，链接已在地址栏');
    }
  }

  /**
   * The whole document rides in the hash, so a link survives copy/paste and even a reload without
   * the server knowing anything about who is looking at it.
   */
  function share() {
    fetch('/api/share', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source: source.value })
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var url = location.origin + location.pathname + '#s=' + data.hash;
        // Write the hash first: if the clipboard is blocked (embedding webviews often deny it) the
        // address bar still holds a working link, which is what the failure message promises
        history.replaceState(null, '', '#s=' + data.hash);
        copy(url, function () {
          tell('链接已复制（' + Math.round(url.length / 1024) + ' KB）');
        });
      })
      .catch(function () { tell('生成分享链接失败'); });
  }

  /** Restore from a share link, else from the local draft, else the source we were started with */
  function boot() {
    var match = /[#&]s=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (match) {
      fetch('/api/unshare', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ hash: match[1] })
      })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('bad link')); })
        .then(function (data) {
          source.value = data.source;
          saveDraft();
          render();
          tell('已从分享链接载入');
        })
        .catch(function () {
          tell('分享链接已损坏，已载入本地内容');
          fromDraft();
        });
      return;
    }
    fromDraft();

    function fromDraft() {
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { saved = null; }
      if (saved && typeof saved.source === 'string' && saved.source && saved.source !== INITIAL) {
        source.value = saved.source;
        render();
        tell('已恢复上次编辑', '用示例覆盖', function () {
          replaceSource(INITIAL, '已恢复启动内容');
        });
        return;
      }
      source.value = INITIAL;
      render();
    }
  }

  source.addEventListener('input', function () {
    picker.value = '';
    // The hash described the buffer at share time; once it is edited it would restore something
    // the user no longer has, so drop it and let the draft win on the next reload
    if (location.hash) history.replaceState(null, '', location.pathname);
    debounced();
  });
  source.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    var s = source.selectionStart;
    var t = source.value;
    source.value = t.slice(0, s) + '  ' + t.slice(source.selectionEnd);
    source.selectionStart = source.selectionEnd = s + 2;
    debounced();
  });
  document.getElementById('download-svg').addEventListener('click', function () { download('svg'); });
  document.getElementById('download-html').addEventListener('click', function () { download('html'); });
  document.getElementById('share').addEventListener('click', share);
  document.getElementById('reset').addEventListener('click', function () {
    confirmWith('恢复到启动时的内容？', function () { replaceSource(INITIAL, '已重置'); }, document.getElementById('reset'));
  });

  if (THEME) { document.title = 'DesignMockdown playground - ' + THEME; }
  boot();
})();
</script>
</body>
</html>`
}
