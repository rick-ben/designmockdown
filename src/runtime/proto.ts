/**
 * Prototype interaction runtime.
 *
 * M2 turns a static design draft into a clickable prototype. The scope is deliberately narrow:
 * navigation (`onclick=goto:page`) and simple show/hide toggles. Anything that needs real state
 * (`@state`, form values, conditional re-render) is M4 and is NOT handled here.
 *
 * The runtime is a plain script string with no dependencies, injected into the preview shell.
 * It talks to the preview server over two endpoints:
 *   GET /?page=<name>   render another .dm in the same directory
 *   GET /pages.json     the list of reachable page names
 */

/** The client-side script, injected once per preview page */
export function runtimeScript(): string {
  return `(function () {
  'use strict';

  // Elements opt in via data-mk-onclick, emitted by the SVG renderer in interactive mode.
  // Delegation on document means boxes added later (or re-rendered) need no re-wiring.
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-mk-onclick]') : null;
    if (!el) return;
    var action = el.getAttribute('data-mk-onclick') || '';
    e.preventDefault();

    if (action.indexOf('goto:') === 0) {
      var page = action.slice(5);
      if (page) window.location.search = '?page=' + encodeURIComponent(page);
      return;
    }
    if (action === 'back') {
      if (window.history.length > 1) window.history.back();
      return;
    }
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
    if (action.indexOf('link:') === 0) {
      window.open(action.slice(5), '_blank', 'noopener');
    }
  });

  // Keyboard reachability: a prototype is reviewed by people, not only by mouse.
  // Without this, every interactive box is invisible to Tab and to screen readers.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var el = document.activeElement;
    if (!el || !el.getAttribute || !el.getAttribute('data-mk-onclick')) return;
    e.preventDefault();
    el.click();
  });
})();`
}

/** Mark interactive boxes so the runtime can find them and keyboard users can reach them */
export function interactionAttrs(onclick: unknown): string {
  if (onclick === undefined || onclick === null || onclick === '') return ''
  const action = String(onclick)
  // role/tabindex make the box focusable; without them Enter/Space never reach it
  return ` data-mk-onclick="${escapeAttr(action)}" role="button" tabindex="0"`
}

function escapeAttr(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/** Resolve a `goto:` target to a .dm file in the same directory */
export function resolvePageTarget(target: string, dir: string): string | null {
  // Only a bare page name is allowed: a path with separators would let a draft reach outside its
  // own directory, which turns the preview server into a file reader
  if (!/^[A-Za-z0-9_-]+$/.test(target)) return null
  return `${dir}/${target}.dm`
}
