/**
 * Client-side collaboration runtime.
 *
 * Injected into the preview shell when `--collab` is on. It connects to the room, shows who else is
 * present, and keeps the document in sync.
 *
 * The document sync is deliberately coarse: the client sends the whole `.dm` text on every edit
 * and the server rejects a stale base. That is last-write-wins, which is the honest trade-off for a
 * design review tool - two people typing in the same paragraph will clobber each other, and a
 * hand-rolled CRDT would be more code and more risk than the feature is worth.
 *
 * Presence is the part that actually earns its keep in a review: you can see the other person's
 * cursor and what they have selected, which is most of what "looking at the same screen together"
 * means.
 */

/** The browser-side script. Plain ES5-ish JS so it runs in any webview without a build step. */
export function collabScript(room: string): string {
  return `
(function () {
  var WS = window.WebSocket || window.MozWebSocket;
  if (!WS) return;
  var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  var sock = new WS(proto + '//' + location.host + '/__designmockdown/collab?room=' + encodeURIComponent(${JSON.stringify(room)}));
  var me = { id: null, name: '', color: 0 };
  var peers = [];
  var version = 0;
  var connected = false;

  // A stable per-tab name, so a reload does not look like a new person
  var stored = null;
  try { stored = sessionStorage.getItem('mk-name'); } catch (e) {}
  me.name = stored || ('访客' + Math.floor(Math.random() * 900 + 100));

  var layer = document.createElement('div');
  layer.id = 'mk-collab';
  document.addEventListener('DOMContentLoaded', function () { document.body.appendChild(layer); });

  function render() {
    if (!connected) { layer.innerHTML = '<span class="mk-c-dot off"></span>离线'; return; }
    var html = '<span class="mk-c-dot"></span>';
    for (var i = 0; i < peers.length; i++) {
      var p = peers[i];
      var mine = p.id === me.id;
      html += '<span class="mk-c-peer' + (mine ? ' me' : '') + '" title="' + esc(p.name) + '">' +
        '<i style="background:' + color(p.color) + '"></i>' + esc(p.name) + (mine ? ' (你)' : '') + '</span>';
    }
    layer.innerHTML = html;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var COLORS = ['#4F6EF7', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16'];
  function color(i) { return COLORS[i % COLORS.length]; }

  sock.onopen = function () {
    connected = true;
    sock.send(JSON.stringify({ t: 'hello', name: me.name }));
    try { sessionStorage.setItem('mk-name', me.name); } catch (e) {}
    render();
  };

  sock.onclose = function () { connected = false; peers = []; render(); };

  sock.onmessage = function (ev) {
    var msg;
    try { msg = JSON.parse(ev.data); } catch (e) { return; }
    if (msg.t === 'welcome') {
      me.id = msg.id; version = msg.version; peers = msg.peers || [];
      render();
    } else if (msg.t === 'peers') {
      peers = msg.peers || [];
      render();
    } else if (msg.t === 'left') {
      peers = peers.filter(function (p) { return p.id !== msg.id; });
      render();
    } else if (msg.t === 'edit') {
      version = msg.version;
      // A remote edit replaces the document. The editor is the source of truth on the server, so
      // the client just adopts the new text rather than trying to merge.
      if (window.__mkOnRemoteEdit) window.__mkOnRemoteEdit(msg.text, msg.by !== me.id);
    } else if (msg.t === 'reject') {
      // Our base was stale: adopt the server's version and let the caller re-apply
      version = msg.version;
      if (window.__mkOnReject) window.__mkOnReject(msg.version);
    } else if (msg.t === 'presence') {
      for (var i = 0; i < peers.length; i++) {
        if (peers[i].id === msg.id) { peers[i].cursor = msg.cursor; peers[i].selection = msg.selection; }
      }
      render();
    }
  };

  // Exposed so the editor can push an edit and learn the resulting version
  window.__mkCollab = {
    id: function () { return me.id; },
    version: function () { return version; },
    name: function () { return me.name; },
    setName: function (n) { me.name = n; sock.send(JSON.stringify({ t: 'hello', name: n })); },
    peers: function () { return peers; },
    edit: function (text) { sock.send(JSON.stringify({ t: 'edit', base: version, text: text })); },
    presence: function (cursor, selection) {
      sock.send(JSON.stringify({ t: 'presence', cursor: cursor, selection: selection || null }));
    },
    ping: function () { sock.send(JSON.stringify({ t: 'ping' })); }
  };
})();
`
}

/** The CSS for the presence strip. Colours come from the peer palette, not the theme. */
export const COLLAB_CSS = `
#mk-collab{position:fixed;left:12px;bottom:12px;z-index:60;display:flex;align-items:center;gap:8px;
  padding:6px 10px;border-radius:999px;background:rgba(15,23,42,.82);color:#fff;font-size:12px;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC',sans-serif;
  box-shadow:0 4px 14px rgba(15,23,42,.22);backdrop-filter:blur(6px);pointer-events:none}
#mk-collab .mk-c-dot{width:7px;height:7px;border-radius:50%;background:#10B981;flex:none}
#mk-collab .mk-c-dot.off{background:#EF4444}
#mk-collab .mk-c-peer{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;
  background:rgba(255,255,255,.12)}
#mk-collab .mk-c-peer.me{background:rgba(255,255,255,.22)}
#mk-collab .mk-c-peer i{width:7px;height:7px;border-radius:50%;flex:none;display:block}
`
