/* draft/js/core.js: shared helpers every part uses. Owned by the main chat; parts read it, never edit it.
   window.D = {
     S, W                 site data (site.js) and draft labels (words.js)
     esc(s)               HTML-escape
     md(s)                escape, then **x** → <b>x</b>
     mount(id)            the element with that id (the part renders into it)
     label(title, id)     the shared section label: <div class="label"><h2 id>title</h2><span class="hair"></span></div>
     fine, reduced        media queries: fine pointer with hover; prefers-reduced-motion
     world(go)            link into the 3D world, optionally ?go=<room id>
     copy(text)           clipboard, then D.toast(W.toast.copied)
     toast(msg)           set by js/toast.js; a no-op until then
   } */
(function () {
  const S = window.FLIGHT_SITE || {}, W = window.DRAFT_WORDS || {};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = window.D = {
    S, W, esc,
    md: s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'),
    mount: id => document.getElementById(id),
    label: (title, id) => `<div class="label"><h2${id ? ` id="${esc(id)}"` : ''}>${esc(title)}</h2><span class="hair" aria-hidden="true"></span></div>`,
    fine: matchMedia('(hover: hover) and (pointer: fine)'),
    reduced: matchMedia('(prefers-reduced-motion: reduce)'),
    world: go => 'world/index.html' + (go ? '?go=' + encodeURIComponent(go) : ''),
    toast: () => {},
    copy: async text => {
      try { await navigator.clipboard.writeText(text) }
      catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove() }
      D.toast((W.toast || {}).copied || '')
    },
  };
})();
