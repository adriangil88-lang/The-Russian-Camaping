/* Mejoras de interfaz: iconos propios, aviso descartable, etiquetas con pulsación larga y háptica */
(function () {
  'use strict';
  var P = {
    map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
    menu: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    target: 'M12 5a7 7 0 100 14 7 7 0 000-14zM12 11a1 1 0 100 2 1 1 0 000-2zM12 2v3M12 19v3M2 12h3M19 12h3',
    help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 015 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01',
    info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5h.01',
    swords: 'M5 19l9-9M14 10l5-5V3h-2l-5 5M19 19l-9-9M10 10L5 5V3h2l5 5M4 16l4 4M20 16l-4 4',
    link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
    brain: 'M9 4a3 3 0 00-3 3 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V4a3 3 0 00-3 0M15 4a3 3 0 013 3 3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 0',
    cap: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5',
    book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7',
    chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
    gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
    clip: 'M9 4h6v3H9zM7 5H5v16h14V5h-2M8 12h8M8 16h8',
    check: 'M5 12.5l4.5 4.5L19 7',
    compass: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.5 8.5l-2 5-5 2 2-5z',
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
    save: 'M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7',
    phone: 'M8 2h8a1 1 0 011 1v18a1 1 0 01-1 1H8a1 1 0 01-1-1V3a1 1 0 011-1zM11 19h2',
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', skip: 'M5 5l9 7-9 7zM17 5v14'
  };
  var MAP = { '🗺': 'map', '👁': 'eye', '☰': 'menu', '＋': 'plus', '－': 'minus', '⤢': 'fit', '⌖': 'target', '❓': 'help', 'ℹ': 'info', '⚔': 'swords', '🔗': 'link', '🧠': 'brain', '🎓': 'cap', '📖': 'book', '📊': 'chart', '🎯': 'target', '⚙': 'gear', '📋': 'clip', '✔': 'check', '🧭': 'compass', '🏠': 'home', '💾': 'save', '📱': 'phone', '⛶': 'fit', '↩': 'undo', '⏭': 'skip' };
  var RE = /(🗺|👁|☰|＋|－|⤢|⌖|❓|ℹ|⚔|🔗|🧠|🎓|📖|📊|🎯|⚙|📋|✔|🧭|🏠|💾|📱|⛶|↩|⏭)️?/;
  var NS = 'http://www.w3.org/2000/svg';
  function icon(n) { var s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); var p = document.createElementNS(NS, 'path'); p.setAttribute('d', P[n]); s.appendChild(p); return s; }
  function conv(root) {
    if (!root || root.nodeType !== 1 && root.nodeType !== 3) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (t) { var p = t.parentNode && t.parentNode.nodeName; return /^(SCRIPT|STYLE|TEXTAREA|CANVAS|OPTION)$/.test(p) || !RE.test(t.nodeValue) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    var list = []; while (w.nextNode()) list.push(w.currentNode);
    list.forEach(function (t) {
      var parts = t.nodeValue.split(new RegExp(RE.source, 'g')), frag = document.createDocumentFragment();
      for (var i = 0; i < parts.length; i++) { if (i % 2 === 1) { var k = MAP[parts[i]]; if (k) frag.appendChild(icon(k)); } else if (parts[i]) frag.appendChild(document.createTextNode(parts[i])); }
      t.parentNode.replaceChild(frag, t);
    });
  }
  var busy = false;
  function run(n) { if (busy) return; busy = true; try { conv(n || document.body); } finally { busy = false; } }
  new MutationObserver(function (ms) { if (busy) return; busy = true; try { ms.forEach(function (m) { if (m.type === 'characterData') conv(m.target.parentNode); else m.addedNodes.forEach(function (n) { conv(n); }); }); } finally { busy = false; } }).observe(document.body, { childList: true, subtree: true, characterData: true });
  run();
  // aviso: tocar para ampliar o cerrar
  document.addEventListener('click', function (e) {
    var h = e.target.closest && e.target.closest('#hint'); if (h) {
      if (e.target.closest('.hx')) { if (window.TRCAPP && window.TRCAPP.A) window.TRCAPP.A.hintHide = window.TRCAPP.A.hintLast; h.style.display = 'none'; } else h.classList.toggle('xp'); return;
    }
    var b = e.target.closest && e.target.closest('.btn.pri,#bar .btn,.ibtn'); if (b) { try { var l = document.getElementById('hapt'); if (navigator.vibrate) { if (window.TRCAPP && window.TRCAPP.ST && window.TRCAPP.ST.vib) navigator.vibrate(8); } else if (l && window.TRCAPP && window.TRCAPP.ST && window.TRCAPP.ST.vib) l.click(); } catch (x) { } }
  }, true);
  // pulsación larga en un icono: muestra su nombre
  var tm = null;
  document.addEventListener('pointerdown', function (e) { var b = e.target.closest && e.target.closest('.ibtn'); if (!b) return; clearTimeout(tm); tm = setTimeout(function () { var t = b.getAttribute('aria-label') || b.getAttribute('title'); if (t) { if (window.TRCAPP && window.TRCAPP.toast) window.TRCAPP.toast(t, 1500); } }, 450); }, true);
  ['pointerup', 'pointercancel', 'pointermove'].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(tm); }, true); });
})();
