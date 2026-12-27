/* La Campaña de Rusia — interfaz */
(function () {
  'use strict';
  const T = window.TRC, AI = window.TRCAI;
  const $ = s => document.querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  const SIDE = { A: 'Eje', S: 'Soviéticos' };
  const TERN = ['Terreno despejado', 'Bosque', 'Montaña', 'Pantano', 'Mar / lago'];
  const A = { mode: { type: 'ai', human: 'A', level: 'medium' }, sel: [], hex: -1, tab: 'hex', plan: null, reach: null, view: { x: 0, y: 0, z: 0.3 }, showLast: true, undo: [], busy: false, anim: null, sound: LS.get('trc.sound', true), W: LS.get('trc.w', null), placing: null, lastVer: -1, pend: null, weights0: null, aiMs: 0, mySide: 'A' };
  let D, S, mapImg, ctImg, cv, ctx, W = 0, H = 0, DPR = 1, worker = null, wreq = 0, wcb = {}, needDraw = true;
  let shade = null, front = null, hexPoly = null, frontVer = -1;

  const ST = Object.assign({ vol: 0.8, vib: true, anim: (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 0 : 1, csize: 1, big: false, hc: false, confirm: false, guide: 'x1' }, LS.get('trc.set', {}));
  const saveST = () => LS.set('trc.set', ST);
  function applyST() { document.body.style.fontSize = ST.big ? '16.5px' : ''; document.body.classList.toggle('hc', !!ST.hc); needDraw = true; }
  // ---------------------------------------------------------------- audio / háptica
  let AC = null;
  function audio() { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { } return AC; }
  function tone(f, d, type, v, when) { if (!A.sound || ST.vol <= 0) return; v = (v || .08) * ST.vol * 1.25; const a = audio(); if (!a) return; try { const o = a.createOscillator(), g = a.createGain(); o.type = type || 'sine'; o.frequency.value = f; g.gain.value = 0; const t = a.currentTime + (when || 0); g.gain.linearRampToValueAtTime(v || .08, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + .02); } catch (e) { } }
  function noise(d, v, when) { if (!A.sound || ST.vol <= 0) return; v = (v || .15) * ST.vol * 1.25; const a = audio(); if (!a) return; try { const n = a.sampleRate * d, b = a.createBuffer(1, n, a.sampleRate), x = b.getChannelData(0); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = a.createBufferSource(); s.buffer = b; const g = a.createGain(); g.gain.value = v || .15; s.connect(g); g.connect(a.destination); s.start(a.currentTime + (when || 0)); } catch (e) { } }
  const sfx = { click() { tone(520, .05, 'triangle', .05) }, move() { tone(220, .09, 'square', .035); }, dice() { for (let i = 0; i < 7; i++) noise(.05, .12, i * .075); }, hit() { noise(.25, .25); tone(90, .3, 'sawtooth', .1); }, good() { tone(520, .12, 'triangle', .08); tone(780, .2, 'triangle', .08, .1); }, bad() { tone(200, .25, 'sawtooth', .07); tone(140, .3, 'sawtooth', .07, .12); }, turn() { tone(392, .15, 'sine', .08); tone(523, .25, 'sine', .08, .14); } };
  function vib(p) { try { if (!ST.vib) return; if (navigator.vibrate) { navigator.vibrate(p); return; } const l = document.getElementById('hapt'); if (l) l.click(); } catch (e) { } } // iOS 17.4+: un interruptor nativo da un toque háptico
  function toast(m, ms) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', ms || 2600); }

  // ---------------------------------------------------------------- carga
  async function boot() {
    const ld = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
    try {
      const [d, m, c, w] = await Promise.all([fetch('data.json').then(r => r.json()), ld('map.jpg'), ld('counters.png'), fetch('weights.json').then(r => r.json()).catch(() => null)]);
      D = d; mapImg = m; ctImg = c; T.init(d); A.weights0 = w || AI.defaultW;
    } catch (e) { document.body.innerHTML = '<p style="padding:30px;color:#fff">No se pudieron cargar los datos del juego (' + e + ')</p>'; return; }
    cv = $('#cv'); ctx = cv.getContext('2d');
    buildGeo(); bindUI(); A.land = landMQ.matches; document.body.classList.toggle('land', A.land); if (landMQ.addEventListener) landMQ.addEventListener('change', applyLand); else landMQ.addListener(applyLand);
    $('#actBtn').onclick = e => { e.stopPropagation(); $('#actmenu').classList.toggle('on'); }; $('#pnlBtn').onclick = () => setDrawer(!$('#panel').classList.contains('open')); document.addEventListener('pointerdown', e => { const m = $('#actmenu'); if (m && m.classList.contains('on') && !e.target.closest('#actwrap')) m.classList.remove('on'); });
    applyST(); try { if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { }); (function chk(n) { offStatus().then(st => { if (st.ok) { if (!LS.get('trc.offtoast', 0)) { LS.set('trc.offtoast', 1); toast('✓ Todo descargado: ya puedes jugar sin conexión'); } } else if (!st.na && n < 60) setTimeout(() => chk(n + 1), 5000); }); })(0); } catch (e) { }
    resize(); window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => setTimeout(resize, 200)); try { new ResizeObserver(() => resize()).observe($('#stage')); } catch (e) { } if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
    try { worker = new Worker('worker.js'); worker.onmessage = onWorker; worker.postMessage({ cmd: 'init' }); worker.onerror = () => { worker = null; }; } catch (e) { worker = null; }
    const sv = LS.get('trc.save', null);
    if (sv && sv.state) { try { S = T.load(sv.state); A.mode = sv.mode; A.mySide = sv.mode.human || 'A'; fitFront(); A.gameId = sv.gid || null; A.nseq = (S && S.nseq) || 0; afterState(true); showHome(); } catch (e) { S = null; showHome(); } } else showHome();
    requestAnimationFrame(loop);
  }
  function buildGeo() {
    const R = D.hw / Math.sqrt(3); A.R = R; hexPoly = D.hexes.map(h => { const p = []; for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k - 30); p.push([h.x + R * Math.cos(a), h.y + R * Math.sin(a)]); } return p; });
  }
  const baseW = (sd, level) => (level === 'hard' && A.weights0 && A.weights0[sd]) ? A.weights0[sd] : AI.defaultW[sd];
  function weightsFor(sd, level) {
    const key = sd + level, st = A.W && A.W[key];
    const w = level !== 'easy' && st && st.cand ? st.cand : baseW(sd, level);
    return Object.assign({}, AI.defaultW, { [sd]: w });
  }
  function ensureCand(sd, level) { // propone una variante (1+1)-ES para esta partida
    if (level === 'easy') return;
    A.W = A.W || {}; const key = sd + level; let st = A.W[key];
    if (!st) st = A.W[key] = { best: baseW(sd, level), bs: null, games: 0, wins: 0 };
    st.cand = st.games ? AI.mutate(st.best, 0.18, Math.random) : st.best; LS.set('trc.w', A.W);
  }
  function profFor() { if (A.mode.type !== 'ai') return null; if (!A._profAll) A._profAll = LS.get('trc.prof2', {}); const hs = A.mode.human; return A._profAll[hs] || (A._profAll[hs] = AI.profNew(hs)); }
  function profSave() { if (A._profAll) LS.set('trc.prof2', A._profAll); }
  function learn(final) {
    if (A.mode.type !== 'ai' || !S) return; const sd = T.other(A.mode.human), lv = A.mode.level; if (lv === 'easy') return;
    if (S.turn < 5 && !S.over) return; const key = sd + lv, st = A.W && A.W[key]; if (!st || !st.cand || A.learned === S) return; A.learned = S;
    let sc = AI.evalPosition(S, sd); if (S.over) sc += S.over.w === sd ? 40 : -40;
    st.games++; if (S.over && S.over.w === sd) st.wins++;
    if (st.bs === null || sc > st.bs) { st.best = st.cand; st.bs = sc; }
    st.cand = null; LS.set('trc.w', A.W); if (final) toast('La IA ha aprendido de esta partida (' + st.games + ' partidas)');
  }

  // ---------------------------------------------------------------- vista
  function resize() {
    const st = $('#stage'); const r = st.getBoundingClientRect(); DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    const nW = Math.max(50, r.width), nH = Math.max(50, r.height); if (nW === W && nH === H && cv.width === Math.round(W * DPR) && cv.height === Math.round(H * DPR)) return; W = nW; H = nH; cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); needDraw = true;
    if (!A.viewInit) { fitFront(); A.viewInit = true; } else clampView();
  }
  function clampView() { const v = A.view, mw = D.mapw * v.z, mh = D.maph * v.z; v.x = mw < W ? (W - mw) / 2 : Math.min(40, Math.max(W - mw - 40, v.x)); v.y = mh < H ? (H - mh) / 2 : Math.min(40, Math.max(H - mh - 40, v.y)); needDraw = true; }
  function setView(z, cx, cy) { const mn = Math.max(0.12, Math.min(W / D.mapw, H / D.maph) * 0.95); z = Math.max(mn, Math.min(2.4, z)); A.view.z = z; A.view.x = W / 2 - cx * z; A.view.y = H / 2 - cy * z; clampView(); }
  function fitAll() { const z = Math.min(W / D.mapw, H / D.maph); setView(z, D.mapw / 2, D.maph / 2); }
  function fitFront() {
    if (!S) { setView(.4, D.mapw / 2, D.maph / 2); return; }
    let sx = 0, sy = 0, n = 0; for (const id in S.u) { const q = S.u[id], u = T.U(id); if (q.st === 'map' && u.side === 'S' && u.kind !== 'worker') { const h = D.hexes[q.h]; sx += h.x; sy += h.y; n++; } }
    const z = Math.max(0.28, Math.min(W / 1500, 0.7)); setView(z, n ? sx / n : D.mapw / 2, n ? sy / n : D.maph / 2);
  }
  function centerOn(h, z) { const p = D.hexes[h]; setView(z || A.view.z, p.x, p.y); }
  const toWorld = (sx, sy) => [(sx - A.view.x) / A.view.z, (sy - A.view.y) / A.view.z];
  function hexAt(sx, sy) {
    const [wx, wy] = toWorld(sx, sy); let best = -1, bd = (A.R * 1.02) ** 2;
    for (let i = 0; i < D.hexes.length; i++) { const h = D.hexes[i]; const dx = h.x - wx, dy = h.y - wy; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  }

  // ---------------------------------------------------------------- dibujo
  const ZC = { walk: 'rgba(88,194,125,.38)', rail: 'rgba(74,163,255,.38)', att: 'rgba(255,107,94,.28)' };
  function hexPath(i) { const p = hexPoly[i]; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let k = 1; k < 6; k++) ctx.lineTo(p[k][0], p[k][1]); ctx.closePath(); }
  let lineSegs = null, lineKey = undefined;
  function calcLine() {
    const k = (S.opts && S.opts.scen) || 'full', sc = T.SC[k] || {}, lk = sc.line || (D.scen && D.scen[k] ? k : null);
    if (lk === lineKey) return; lineKey = lk; lineSegs = null; if (!lk || !D.scen[lk]) return;
    const W = new Set(D.scen[lk].west.map(l => T.LAB[l]).filter(x => x !== undefined)), hx = D.hexes, R = A.R, segs = [];
    for (let i = 0; i < hx.length; i++) { if (hx[i].t === 4) continue; for (const n of T.NB[i]) { if (n < i || hx[n].t === 4) continue; if (W.has(i) !== W.has(n)) { const a = hx[i], b = hx[n]; const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; let dx = b.x - a.x, dy = b.y - a.y; const l = Math.hypot(dx, dy); const px = -dy / l * R / 2, py = dx / l * R / 2; segs.push([mx - px, my - py, mx + px, my + py]); } } }
    lineSegs = { s: segs, c: { fb: '#2f7fff', zit: '#222', bag: '#e2352b' }[lk] || '#2f7fff' };
  }
  function computeFront() {
    calcLine();
    if (!S || frontVer === S._v) return; frontVer = S._v; const segs = []; const hx = D.hexes, R = A.R;
    for (let i = 0; i < hx.length; i++) { if (hx[i].t === 4) continue; for (const n of T.NB[i]) { if (n < i || hx[n].t === 4) continue; if (S.ctrl[i] !== S.ctrl[n]) { const a = hx[i], b = hx[n]; const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; let dx = b.x - a.x, dy = b.y - a.y; const l = Math.hypot(dx, dy); const px = -dy / l * R / 2, py = dx / l * R / 2; segs.push([mx - px, my - py, mx + px, my + py]); } } }
    front = segs;
    // sombreado de acciones del rival
    shade = { hex: new Map(), arrows: [], kills: [], atts: [], arr: [] };
    const sh = (h, k) => { const o = shade.hex.get(h) || {}; o[k] = 1; shade.hex.set(h, o); };
    (S.last || []).forEach(e => {
      if (e.t === 'mv') { e.path.forEach(p => sh(p, 'path')); sh(e.b, 'end'); shade.arrows.push(e); }
      else if (e.t === 'rail' || e.t === 'sea') { sh(e.b, 'end'); shade.arrows.push({ a: e.a, b: e.b, path: [e.a, e.b], rail: 1 }); }
      else if (e.t === 'att') { e.to.forEach(h => sh(h, 'def')); e.from.forEach(h => sh(h, 'from')); shade.atts.push(e); }
      else if (e.t === 'ret') { sh(e.b, 'ret'); shade.arrows.push({ a: e.a, b: e.b, path: [e.a, e.b], ret: 1 }); }
      else if (e.t === 'kill') { if (e.h >= 0) { sh(e.h, 'kill'); shade.kills.push(e); } }
      else if (e.t === 'arr') { sh(e.h, 'arr'); shade.arr.push(e); }
    });
  }
  const SPR = id => (S && S.opts && S.opts.o && S.opts.o.lead && D.optspr && D.optspr[id] !== undefined) ? D.optspr[id] : T.U(id).spr;
  function drawCounter(x, y, size, id, extra) {
    const u = T.U(id), sp = SPR(id), sx = (sp % 20) * 90, sy = Math.floor(sp / 20) * 90;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 4 * A.view.z > 3 ? 4 : 2; ctx.shadowOffsetY = 1.5;
    ctx.drawImage(ctImg, sx, sy, 90, 90, x - size / 2, y - size / 2, size, size); ctx.restore();
    if (extra && extra.dim) { ctx.fillStyle = 'rgba(8,12,16,.42)'; ctx.fillRect(x - size / 2, y - size / 2, size, size); }
    if (extra && extra.sel) { ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 4; ctx.strokeRect(x - size / 2 - 2, y - size / 2 - 2, size + 4, size + 4); }
    if (extra && extra.unsup) { ctx.fillStyle = '#ff3b2f'; ctx.beginPath(); ctx.arc(x + size / 2 - 6, y - size / 2 + 6, 6, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', x + size / 2 - 6, y - size / 2 + 9); }
  }
  function draw() {
    needDraw = false; if (!S) { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = '#0c1013'; ctx.fillRect(0, 0, W, H); ctx.save(); ctx.translate(A.view.x, A.view.y); ctx.scale(A.view.z, A.view.z); ctx.drawImage(mapImg, 0, 0); ctx.restore(); return; }
    computeFront();
    const v = A.view; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = '#0c1013'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(v.x, v.y); ctx.scale(v.z, v.z);
    ctx.drawImage(mapImg, 0, 0);
    // viewport en mundo
    const x0 = -v.x / v.z - 80, y0 = -v.y / v.z - 80, x1 = x0 + W / v.z + 160, y1 = y0 + H / v.z + 160;
    const vis = i => { const h = D.hexes[i]; return h.x > x0 && h.x < x1 && h.y > y0 && h.y < y1; };
    // control de ciudades / petróleo
    ctx.lineWidth = 3;
    D.hexes.forEach((h, i) => { if ((h.city || T.OIL[i]) && vis(i)) { const c = S.ctrl[i]; ctx.beginPath(); ctx.arc(h.x, h.y, A.R * (h.city === 2 ? .78 : .55), 0, 7); ctx.strokeStyle = c === 1 ? '#9fc6ab' : c === 0 ? '#d9d9d9' : '#ff7a62'; ctx.lineWidth = 3.5; if (c === 0) ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]); } });
    // sombreado acciones rival
    const showShade = A.showLast && shade && (S.last && S.last.length) && S.lastSide && !(A.mode.type === 'ai' && false);
    const oppCol = S.lastSide === 'A' ? '134,168,147' : '224,101,75';
    if (showShade) {
      const prog = A.anim ? Math.min(1, (performance.now() - A.anim.t0) / A.anim.dur) : 1; if (A.anim && prog >= 1) A.anim = null;
      shade.hex.forEach((o, i) => { if (!vis(i)) return; hexPath(i); ctx.fillStyle = o.def ? 'rgba(255,90,70,.30)' : o.end ? `rgba(${oppCol},.40)` : o.arr ? 'rgba(242,193,78,.35)' : o.ret ? 'rgba(200,200,200,.22)' : o.from ? `rgba(${oppCol},.22)` : `rgba(${oppCol},.16)`; ctx.fill(); if (o.def) { ctx.strokeStyle = '#ff6b5e'; ctx.lineWidth = 3; ctx.stroke(); } });
      // flechas
      const n = shade.arrows.length;
      shade.arrows.forEach((e, k) => {
        if (A.anim && k / Math.max(1, n) > prog) return; const path = e.path; if (!path || path.length < 1) return;
        ctx.save(); ctx.strokeStyle = e.ret ? 'rgba(220,220,220,.85)' : e.rail ? 'rgba(74,163,255,.95)' : `rgba(${oppCol},1)`; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash(e.ret ? [4, 10] : e.rail ? [14, 9] : []);
        ctx.beginPath(); const pts = (e.rail ? [e.a, e.b] : path).map(h => D.hexes[h]); ctx.moveTo(pts[0].x, pts[0].y); for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke(); ctx.setLineDash([]);
        const q = pts[pts.length - 1], p = pts[Math.max(0, pts.length - 2)]; if (q !== p) { const a = Math.atan2(q.y - p.y, q.x - p.x); ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(q.x + Math.cos(a) * 12, q.y + Math.sin(a) * 12); ctx.lineTo(q.x + Math.cos(a + 2.5) * 14, q.y + Math.sin(a + 2.5) * 14); ctx.lineTo(q.x + Math.cos(a - 2.5) * 14, q.y + Math.sin(a - 2.5) * 14); ctx.fill(); }
        ctx.restore();
      });
      shade.hex.forEach((o, i) => { if (!o.from || o.end || !vis(i) || (S._occ[i] && S._occ[i].length && false)) return; const hh = D.hexes[i]; ctx.save(); ctx.setLineDash([5, 5]); ctx.lineWidth = 3; ctx.strokeStyle = `rgba(${oppCol},.85)`; ctx.beginPath(); ctx.arc(hh.x, hh.y, A.R * .6, 0, 7); ctx.stroke(); ctx.restore(); });
      shade.atts.forEach((e, k) => { e.from.forEach(f => e.to.forEach(t => { const a = D.hexes[f], b = D.hexes[t]; ctx.save(); ctx.strokeStyle = '#ff5a46'; ctx.lineWidth = 5; ctx.setLineDash([10, 6]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore(); })); });
      shade.kills.forEach(e => { const h = D.hexes[e.h]; ctx.save(); ctx.strokeStyle = '#ff3b2f'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(h.x - 16, h.y - 16); ctx.lineTo(h.x + 16, h.y + 16); ctx.moveTo(h.x + 16, h.y - 16); ctx.lineTo(h.x - 16, h.y + 16); ctx.stroke(); ctx.restore(); });
      shade.arr.forEach(e => { const h = D.hexes[e.h]; ctx.fillStyle = '#f2c14e'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('★', h.x + 22, h.y - 20); });
      if (A.anim) needDraw = true;
    }
    if (A.focusEv) { const fe = A.focusEv, hs = fe.t === 'att' ? fe.to.concat(fe.from) : [fe.a, fe.b, fe.h].filter(x => x !== undefined && x >= 0); ctx.save(); ctx.lineWidth = 7; ctx.strokeStyle = '#ffe14a'; hs.forEach(hh => { const p = D.hexes[hh]; ctx.beginPath(); ctx.arc(p.x, p.y, 34 + 4 * Math.sin(performance.now() / 180), 0, 7); ctx.stroke(); }); ctx.restore(); needDraw = true; }
    // frente
    if (front) { ctx.save(); ctx.strokeStyle = 'rgba(255,230,140,.9)'; ctx.lineWidth = 3.5; ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3; ctx.beginPath(); for (const s of front) { ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); } ctx.stroke(); ctx.restore(); }
    if (S.fort) { ctx.save(); ctx.lineWidth = 5; for (const h in S.fort) { const x = D.hexes[h].x, y = D.hexes[h].y; ctx.strokeStyle = S.fort[h] === 'A' ? '#86a893' : '#e0654b'; ctx.beginPath(); ctx.arc(x, y, A.R * 0.62, 0, 7); ctx.stroke(); ctx.setLineDash([6, 5]); ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, A.R * 0.62, 0, 7); ctx.stroke(); ctx.setLineDash([]); } ctx.restore(); }
    if (lineSegs) { ctx.save(); ctx.strokeStyle = lineSegs.c; ctx.globalAlpha = .85; ctx.lineWidth = 5; ctx.setLineDash([14, 8]); ctx.beginPath(); for (const q of lineSegs.s) { ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); } ctx.stroke(); ctx.restore(); }
    // alcances
    if (S.setup) { T.setupCover(S, T.setupSide(S)).forEach(h => { if (!vis(h)) return; hexPath(h); ctx.fillStyle = 'rgba(255,107,94,.28)'; ctx.fill(); ctx.strokeStyle = '#ff6b5e'; ctx.lineWidth = 3; ctx.stroke(); }); if (A.sel.length) T.setupHexes(S, A.sel[0]).forEach(h => { if (!vis(h)) return; hexPath(h); ctx.fillStyle = ZC.walk; ctx.fill(); ctx.strokeStyle = '#58c27d'; ctx.lineWidth = 2; ctx.stroke(); }); }
    if (A.reach) { A.reach.hexes.forEach((k, h) => { if (!vis(h)) return; hexPath(h); ctx.fillStyle = k === 'walk' ? ZC.walk : k === 'sea' ? 'rgba(170,110,255,.38)' : ZC.rail; ctx.fill(); ctx.strokeStyle = k === 'walk' ? '#58c27d' : k === 'sea' ? '#aa6eff' : '#4aa3ff'; ctx.lineWidth = 2; ctx.stroke(); }); }
    if (A.gbs) T.gbSwapHexes(S, A.gbs).forEach(h => { hexPath(h); ctx.fillStyle = ZC.walk; ctx.fill(); ctx.strokeStyle = '#58c27d'; ctx.lineWidth = 3; ctx.stroke(); });
    if (A.placing) { (A.pmode ? pmHexes() : A.chute ? T.paraHexes(S, A.placing) : A.rin === 2 ? [...T.rufmSea(S, A.placing).keys()] : A.rin ? T.rufmHexes(S, A.placing) : T.replacementHexes(S, A.placing)).forEach(h => { hexPath(h); ctx.fillStyle = ZC.walk; ctx.fill(); ctx.strokeStyle = '#58c27d'; ctx.lineWidth = 3; ctx.stroke(); }); }
    if (S.pend) { S.pend.opts.forEach(h => { hexPath(h); ctx.fillStyle = 'rgba(255,150,40,.42)'; ctx.fill(); ctx.strokeStyle = '#ff9628'; ctx.lineWidth = 4; ctx.stroke(); }); hexPath(S.pend.from); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); }
    if (A.targets) { A.targets.forEach(h => { hexPath(h); ctx.fillStyle = ZC.att; ctx.fill(); ctx.strokeStyle = '#ff6b5e'; ctx.lineWidth = 3; ctx.stroke(); }); }
    if (A.plan) { (A.plan.defs || [A.plan.def]).forEach(dh => { hexPath(dh); ctx.strokeStyle = "#ff3b2f"; ctx.lineWidth = 5; ctx.stroke(); }); A.plan.atk.forEach(id => { if (A.plan.off && A.plan.off[id]) return; hexPath(S.u[id].h); ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 4; ctx.stroke(); }); }
    if (A.hex >= 0) { hexPath(A.hex); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); }
    // unidades
    const size = D.hw * 0.8 * ST.csize;
    const t = performance.now();
    // deslizamiento animado de fichas
    A.slides = A.slides || {};
    if (!A.pos) { A.pos = {}; for (const id in S.u) if (S.u[id].st === 'map') A.pos[id] = S.u[id].h; }
    else { let k = 0; for (const id in S.u) { const q = S.u[id]; if (q.st === 'map') { const p0 = A.pos[id]; if (p0 !== undefined && p0 !== q.h && !A.hideUnits && ST.anim > 0 && D.hexes[p0] && vis(p0) | vis(q.h)) { let path = [p0, q.h]; if (shade) for (const e of shade.arrows) if (e.path && e.path.length > 1 && e.path[0] === p0 && e.path[e.path.length - 1] === q.h && !e.rail) { path = e.path; break; } A.slides[id] = { path, t0: t + Math.min(450, k++ * 9), dur: (520 + Math.min(500, path.length * 90)) * ST.anim * (A.filmMul || 1) }; } A.pos[id] = q.h; } else delete A.pos[id]; } }
    const sliding = id => A.slides[id] && A.slides[id].t0 + A.slides[id].dur > t;
    for (let i = 0; i < D.hexes.length && !A.hideUnits; i++) {
      const o = S._occ[i]; if (!o.length || !vis(i) || A.fan === i) continue; const h = D.hexes[i];
      const ids = o.filter(id => !sliding(id)).sort((a, b) => { const ea = T.U(a).kind === 'hq' || T.U(a).kind === 'leader' || T.U(a).kind === 'worker' ? 1 : 0, eb = T.U(b).kind === 'hq' || T.U(b).kind === 'leader' || T.U(b).kind === 'worker' ? 1 : 0; return eb - ea; });
      if (!ids.length) continue;
      const cnt = ids.length, off = cnt > 1 ? Math.min(11, 24 / cnt) : 0;
      if (showShade && !A.hideUnits) { const so = shade.hex.get ? shade.hex.get(i) : shade.hex[i]; if (so && (so.end || so.def || so.arr)) { const pl = 0.5 + 0.5 * Math.sin(performance.now() / 260); ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = so.def ? `rgba(255,90,70,${.55 + .4 * pl})` : so.arr ? `rgba(242,193,78,${.55 + .4 * pl})` : `rgba(${oppCol},${.6 + .4 * pl})`; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 14 + 10 * pl; ctx.beginPath(); ctx.arc(h.x, h.y, size * .78 + 3 * pl, 0, 7); ctx.stroke(); ctx.restore(); needDraw = true; } }
      ids.forEach((id, k) => { const q = S.u[id]; const own = T.U(id).side === S.side; const x = h.x - (cnt - 1 - k) * off * 0.0 + (k - (cnt - 1) / 2) * off, y = h.y + (k - (cnt - 1) / 2) * off * .8 - 2; drawCounter(x, y, size * (cnt > 1 ? .92 : 1), id, { dim: own && (q.mv || q.rail) && S.phase === 'move' && false || (own && q.att), sel: A.sel.includes(id), unsup: A.showSup && !T.supplied(S, id) }); });
      if (cnt > 1) { ctx.fillStyle = '#0e1418'; ctx.beginPath(); ctx.arc(h.x + size / 2 - 2, h.y + size / 2 - 4, 10, 0, 7); ctx.fill(); ctx.fillStyle = '#f2c14e'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(cnt, h.x + size / 2 - 2, h.y + size / 2); }
    }
    if (!A.hideUnits) {
      let any = false;
      for (const id in A.slides) { const sl = A.slides[id]; const q = S.u[id]; if (!q || q.st !== 'map' || sl.t0 + sl.dur <= t) { delete A.slides[id]; continue; } any = true; const u0 = Math.max(0, Math.min(1, (t - sl.t0) / sl.dur)), e = u0 * u0 * (3 - 2 * u0); const pts = sl.path.map(hh => D.hexes[hh]); let tot = 0; const sg = []; for (let j = 1; j < pts.length; j++) { const d = Math.hypot(pts[j].x - pts[j - 1].x, pts[j].y - pts[j - 1].y); sg.push(d); tot += d; } let dd = e * tot, x = pts[0].x, y = pts[0].y; for (let j = 1; j < pts.length; j++) { if (dd <= sg[j - 1] || j === pts.length - 1) { const f = sg[j - 1] ? Math.min(1, dd / sg[j - 1]) : 1; x = pts[j - 1].x + (pts[j].x - pts[j - 1].x) * f; y = pts[j - 1].y + (pts[j].y - pts[j - 1].y) * f; break; } dd -= sg[j - 1]; } const lift = Math.sin(u0 * Math.PI); drawCounter(x, y - 3 * lift, size * (1 + .12 * lift), id, { sel: A.sel.includes(id) }); }
      if (any) needDraw = true;
      if (A.fan != null) {
        const fo = S._occ[A.fan]; if (!fo || !fo.length) A.fan = null; else {
          const n = fo.length, cols = Math.min(n, n > 6 ? 4 : n > 3 ? 3 : n), rows = Math.ceil(n / cols), fs = size * 1.55, gx = fs + 14, gy = fs + 34, hc = D.hexes[A.fan];
          const bw = cols * gx + 10, bh = rows * gy + 10; let bx = hc.x - bw / 2, by = hc.y - bh / 2; ctx.save(); ctx.fillStyle = 'rgba(8,12,16,.82)'; ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, bw, bh, 14) : ctx.rect(bx, by, bw, bh); ctx.fill(); ctx.stroke(); ctx.restore();
          A.fanRects = []; fo.slice().sort((a, b) => T.U(a).cf - T.U(b).cf).forEach((id, k) => { const c = k % cols, r = Math.floor(k / cols), rowN = Math.min(cols, n - r * cols), x0 = bx + bw / 2 - rowN * gx / 2, cx = x0 + c * gx + gx / 2, cy = by + 5 + r * gy + fs / 2 + 4, u = T.U(id), q = S.u[id]; drawCounter(cx, cy, fs, id, { sel: A.sel.includes(id), unsup: A.showSup && !T.supplied(S, id), dim: T.U(id).side === S.side && q.att }); ctx.save(); ctx.fillStyle = '#f4ecd4'; ctx.font = '600 13px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'center'; const nm = u.name.length > 14 ? u.name.slice(0, 13) + '…' : u.name; ctx.fillText(nm, cx, cy + fs / 2 + 13); ctx.fillStyle = '#f2c14e'; ctx.fillText('FC ' + u.cf + ' · FM ' + u.mf, cx, cy + fs / 2 + 27); ctx.restore(); A.fanRects.push({ id, x: cx - gx / 2, y: cy - fs / 2 - 4, w: gx, h: gy }); });
        }
      }
    }
    if (A.filming && A.filming.focus) { const pl = 0.5 + 0.5 * Math.sin(performance.now() / 200); ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = A.filming.fk === 'att' || A.filming.fk === 'kill' ? '#ff5a46' : '#f2c14e'; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 14; A.filming.focus.forEach(h => { const p = D.hexes[h]; if (!p) return; ctx.beginPath(); ctx.arc(p.x, p.y, A.R * (0.9 + 0.12 * pl), 0, 7); ctx.stroke(); }); ctx.restore(); needDraw = true; }
    // etiquetas de ciudades
    if (v.z > 0.33) { ctx.font = '600 22px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 5; D.hexes.forEach((h, i) => { if (h.name && h.city && vis(i)) { ctx.strokeStyle = 'rgba(10,14,17,.85)'; ctx.fillStyle = '#f4ecd4'; ctx.strokeText(h.name, h.x, h.y + A.R + 18); ctx.fillText(h.name, h.x, h.y + A.R + 18); } }); }
    ctx.restore();
  }
  function loop() { if (A.camAnim) { const c = A.camAnim, u = Math.min(1, (performance.now() - c.t0) / c.dur), e = u * u * (3 - 2 * u); A.view.z = c.z0 + (c.z1 - c.z0) * e; A.view.x = c.x0 + (c.x1 - c.x0) * e; A.view.y = c.y0 + (c.y1 - c.y0) * e; clampView(); needDraw = true; if (u >= 1) A.camAnim = null; } if (needDraw || A.anim) { try { draw(); } catch (e) { console.error(e); } } requestAnimationFrame(loop); }

  // ---------------------------------------------------------------- entrada
  const ptr = new Map(); let gest = null;
  function bindUI() {
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY, t: Date.now() }); gest = { moved: 0 }; if (ptr.size === 2) { const [a, b] = [...ptr.values()]; gest.d0 = Math.hypot(a.x - b.x, a.y - b.y); gest.z0 = A.view.z; gest.pinch = 1; } });
    cv.addEventListener('pointermove', e => {
      const p = ptr.get(e.pointerId); if (!p) return; const dx = e.offsetX - p.x, dy = e.offsetY - p.y; p.x = e.offsetX; p.y = e.offsetY;
      if (ptr.size === 1) { gest.moved += Math.abs(dx) + Math.abs(dy); if (gest.moved > 8) { cv.classList.add('drag'); A.view.x += dx; A.view.y += dy; clampView(); } }
      else if (ptr.size === 2 && gest.pinch) { const [a, b] = [...ptr.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2; const [wx, wy] = toWorld(cx, cy); const mn = Math.min(W / D.mapw, H / D.maph) * .95; const z = Math.max(mn, Math.min(2.4, gest.z0 * d / gest.d0)); A.view.z = z; A.view.x = cx - wx * z; A.view.y = cy - wy * z; gest.moved = 99; clampView(); }
    });
    const up = e => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); cv.classList.remove('drag'); if (p && gest && gest.moved <= 8 && ptr.size === 0 && !gest.pinch) { const now = Date.now(), lt = A.lastTap; if (lt && now - lt.t < 360 && Math.hypot(lt.x - e.offsetX, lt.y - e.offsetY) < 28) { A.lastTap = null; onDouble(e.offsetX, e.offsetY); } else { A.lastTap = { t: now, x: e.offsetX, y: e.offsetY }; onTap(e.offsetX, e.offsetY); } } if (ptr.size === 0) gest = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptr.delete(e.pointerId); gest = null; });
    cv.addEventListener('wheel', e => { e.preventDefault(); const [wx, wy] = toWorld(e.offsetX, e.offsetY); const mn = Math.min(W / D.mapw, H / D.maph) * .95; const z = Math.max(mn, Math.min(2.4, A.view.z * Math.exp(-e.deltaY * .0015))); A.view.z = z; A.view.x = e.offsetX - wx * z; A.view.y = e.offsetY - wy * z; clampView(); }, { passive: false });
    $('#zIn').onclick = () => setView(A.view.z * 1.35, ...toWorld(W / 2, H / 2)); $('#zOut').onclick = () => setView(A.view.z / 1.35, ...toWorld(W / 2, H / 2));
    $('#zFilm').onclick = filmAsk; $('#zFit').onclick = fitAll; $('#zFront').onclick = fitFront;
    $('#bMenu').onclick = () => openMenu(); $('#bUnits').onclick = () => { A.hideUnits = !A.hideUnits; $('#bUnits').setAttribute('aria-pressed', A.hideUnits ? 'true' : 'false'); needDraw = true; }; $('#bLast').onclick = () => { A.showLast = !A.showLast; render(); };
    window.addEventListener('keydown', e => { if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const kp = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]; if (kp && !$('#modal').classList.contains('on')) { A.view.x += kp[0]; A.view.y += kp[1]; clampView(); e.preventDefault(); } if ((e.key === '+' || e.key === '=') && S) setView(A.view.z * 1.2, ...toWorld(W / 2, H / 2)); if (e.key === '-' && S) setView(A.view.z / 1.2, ...toWorld(W / 2, H / 2)); if (e.key === 'Escape' && $('#rules') && $('#rules').classList.contains('on')) { closeRules(); return; } if (e.key === 'Escape' && $('#modal').classList.contains('on') && A.modalClosable) { closeModal(); return; } if (e.key === 'Escape') { if (A.filming) { filmEnd(); return; } if (A.stk) { stkClose(); return; } A.fan = null; clearSel(); render(); } });
    $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && A.modalClosable) closeModal(); });
  }
  function pmHexes() { if (!A.placing) return []; return A.pmode === 'arr' ? T.arrHexes(S, A.placing) : A.pmode === 'sibret' ? T.sibRetHexes(S, A.placing) : A.pmode === 'part' ? T.partHexes(S, A.placing) : []; }
  function pmAct(h) { return A.pmode === 'arr' ? T.arrPlace(S, A.placing, h) : A.pmode === 'sibret' ? T.sibReturn(S, A.placing, h) : A.pmode === 'part' ? T.partPlace(S, A.placing, h) : false; }
  function clearSel() { A.pmode = null; A.focusEv = null; A.sel = []; A.reach = null; A.plan = null; A.targets = null; A.placing = null; A.chute = 0; A.rin = 0; needDraw = true; }
  function mine(id) { return S.u[id].st === 'map' && T.U(id).side === S.side; }
  function humanTurn() { if (!S || S.over) return false; if (A.busy || S.setup) return false; if (A.mode.type === 'rtc') return S.side === A.mode.human; if (A.mode.type === 'ai') return S.side === A.mode.human; if (A.mode.type === 'code') return S.side === A.mode.human; return true; }
  function fanHit(sx, sy) { if (A.fan == null || !A.fanRects) return null; const [wx, wy] = toWorld(sx, sy); return A.fanRects.find(r => wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) || null; }
  function onDouble(sx, sy) {
    if (!S || A.filming) return; const fh = fanHit(sx, sy); if (fh) { showCard(fh.id); return; }
    const h = hexAt(sx, sy); if (h >= 0 && S._occ[h].length) { A.hex = h; stkOpen(h); render(); return; }
    A.fan = null; const [wx, wy] = toWorld(sx, sy); setView(Math.min(2.4, A.view.z * 1.6), wx, wy);
  }
  function showCard(id) {
    if (A.practice) A._card = true;
    const u = T.U(id), q = S.u[id], sp = SPR(id), col = sp % 20, row = Math.floor(sp / 20), hx = q.st === 'map' ? D.hexes[q.h] : null;
    const rows = [['Bando', SIDE[u.side]], ['Tipo', u.kind + (u.gd ? ' · guardia' : '') + (u.arty ? ' · artillería' : '') + (u.gb ? ' · grupo de batalla' : '')], ['Factor de combate', u.cf], ['Factor de movimiento', u.mf], ['Estado', { map: 'En el mapa', arr: 'Refuerzo', oob: 'Fuera de juego', pool: 'Reserva de reemplazos', surr: 'Rendida', gone: 'Eliminada', away: 'Ausente', rufm: 'RUFM', pend: 'Pendiente', evac: 'Evacuada', ural: 'Urales', part: 'Partisano' }[q.st] || q.st]];
    if (hx) rows.push(['Ubicación', (hx.name || '') + ' ' + (hx.l || '')], ['Suministro', T.supplied(S, id) ? 'Suministrada' : 'Sin suministro']);
    openModal(`<div style="text-align:center"><div style="width:180px;height:180px;margin:0 auto 10px;border-radius:12px;box-shadow:0 8px 24px #000a;background:url(counters.png) -${col * 180}px -${row * 180}px/3600px ${ctImg.height * 2}px"></div><h2 style="margin:6px 0">${u.name}</h2></div><table style="width:100%;font-size:14px;border-collapse:collapse">${rows.map(r => `<tr><td class="sub" style="padding:4px 0">${r[0]}</td><td style="text-align:right;padding:4px 0"><b>${r[1]}</b></td></tr>`).join('')}</table><div class="row" style="margin-top:12px">${hx ? '<button class="btn" id="cdGo">Ir a la ficha</button>' : ''}<button class="btn pri" id="cdOk">Cerrar</button></div>`, true);
    $('#cdOk').onclick = closeModal; if ($('#cdGo')) $('#cdGo').onclick = () => { closeModal(); centerOn(q.h, Math.max(A.view.z, 0.9)); };
  }
  function fanPick(id) {
    A.hex = S.u[id].h; if (S.setup) { if (T.U(id).side === T.setupSide(S)) A.sel = [id]; needDraw = true; render(); return; }
    if (!humanTurn() || !mine(id)) { A.tab = 'hex'; render(); return; }
    if (A.sel.includes(id)) A.sel = A.sel.filter(x => x !== id); else if (canAct(id)) A.sel.push(id); else toast('Esa unidad no puede moverse ahora'); calcReach(); render();
  }

  // ===== Popup de apilamiento: fichas reales del módulo, una por casilla del popup =====
  function stkInfo(h) {
    const occ = S._occ[h] || []; let elig = [], multi = false;
    if (S.setup) { const sd = T.setupSide(S); if (!(A.mode.type === 'rtc' && sd !== A.mode.human)) elig = occ.filter(id => T.U(id).side === sd && S.u[id].arrT !== S.turn && T.U(id).kind !== 'partisan'); }
    else if (humanTurn() && S.phase === 'move' && !S.pend && !A.gbs && !A.placing && !A.plan) { elig = occ.filter(id => mine(id) && canAct(id)); multi = true; }
    return { occ, elig, multi };
  }
  function stkClose() { A.stk = null; const n = $('#stk'); if (n) { n.hidden = true; n.innerHTML = ''; } }
  function stkOpen(h) { A.stk = { h, key: S.turn + '|' + S.side + '|' + S.phase + '|' + (S.setup ? 1 : 0) }; stkRender(); }
  function stkRender() {
    const n = $('#stk'); if (!n) return; if (!A.stk || !S) { stkClose(); return; }
    const h = A.stk.h, key = S.turn + '|' + S.side + '|' + S.phase + '|' + (S.setup ? 1 : 0); const inf = stkInfo(h);
    if (key !== A.stk.key || !inf.occ.length) { stkClose(); return; }
    const sz = 84, k = sz / 90, bgw = Math.round(1800 * k), bgh = Math.round(ctImg.height * k), hx = D.hexes[h];
    const tiles = inf.occ.map(id => {
      const sp = SPR(id), col = sp % 20, row = Math.floor(sp / 20), el = inf.elig.includes(id), on = A.sel.includes(id), u = T.U(id);
      const lbl = el ? (inf.multi ? (on ? 'Quitar' : 'Añadir') : 'Elegir') : '';
      return `<div class="stkt${on ? ' on' : ''}${el ? '' : ' no'}"><div class="stkc" role="img" aria-label="${u.name}" style="width:${sz}px;height:${sz}px;background:url(counters.png) -${col * sz}px -${row * sz}px/${bgw}px ${bgh}px"></div>${el ? `<button class="btn sm stkb${on ? ' on' : ''}" data-id="${id}">${lbl}</button>` : ''}</div>`;
    }).join('');
    n.hidden = false; n.innerHTML = `<div class="stkh"><b>${(hx && (hx.name || hx.l)) || 'Casilla'}</b><span class="sub">${inf.occ.length} ${inf.occ.length === 1 ? "ficha" : "fichas"}</span><button class="stkx" aria-label="Cerrar">✕</button></div><div class="stkg">${tiles}</div>`;
    if (!n._g) { n._g = 1; ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'touchstart', 'touchend', 'wheel', 'contextmenu'].forEach(t => n.addEventListener(t, e => e.stopPropagation(), { passive: true })); }
    n.querySelector('.stkx').onclick = () => { sfx.click(); stkClose(); };
    n.querySelectorAll('.stkb').forEach(b => b.onclick = () => stkPick(b.dataset.id, h, inf.multi));
  }
  function stkPick(id, h, multi) {
    sfx.click(); A.hex = h; A.tab = 'hex';
    if (multi) { if (A.sel.includes(id)) A.sel = A.sel.filter(x => x !== id); else A.sel.push(id); calcReach(); render(); return; }
    A.sel = [id]; stkClose(); needDraw = true; render();
  }
  function onTap(sx, sy) {
    if (!S || A.filming) return; if (!A._ok) { A._tx = sx; A._ty = sy; }
    if (A.fan != null) { const fh = fanHit(sx, sy); if (fh) { sfx.click(); fanPick(fh.id); return; } A.fan = null; needDraw = true; } const h = hexAt(sx, sy); sfx.click(); if (h < 0) { clearSel(); render(); return; }
    if (S.setup) { // despliegue libre (27.1.1)
      A.hex = h; const sd = T.setupSide(S); if (A.mode.type === 'rtc' && sd !== A.mode.human) { toast('Despliega tu rival'); return; }
      if (A.sel.length && T.setupHexes(S, A.sel[0]).includes(h)) { const id = A.sel[0]; T.setupMove(S, id, h); sfx.move(); A.sel = [id]; save(); needDraw = true; render(); return; }
      const mu = S._occ[h].filter(id => T.U(id).side === sd && T.setupHexes(S, id).length + (T.U(id).kind === 'worker' ? 0 : 0) >= 0 && S.u[id].arrT !== S.turn && T.U(id).kind !== 'partisan');
      if (mu.length > 1) { stkOpen(h); needDraw = true; return; } if (mu.length === 1) A.sel = [mu[0]]; else A.sel = [];
      needDraw = true; render(); return;
    }
    A.hex = h; const own = S._occ[h].filter(id => T.U(id).side === S.side), foe = S._occ[h].filter(id => T.U(id).side !== S.side);
    if (!humanTurn()) { A.tab = 'hex'; render(); return; }
    if (S.pend) { if (askTap('Confirmar retirada', 'Retirar a <b>' + hn(h) + '</b>')) return; if (T.resolveRet(S, h)) { sfx.move(); afterAction(); } else toast('Elige una de las casillas naranjas'); return; }
    if (A.gbs) { if (T.gbSwapHexes(S, A.gbs).includes(h)) { if (askTap('Intercambiar grupo de batalla', 'Intercambiar el grupo de batalla con la unidad de <b>' + hn(h) + '</b>')) return; snap(); if (T.gbSwap(S, A.gbs, h)) { sfx.move(); A.gbs = null; clearSel(); afterAction(); return; } } A.gbs = null; render(); return; }
    if (A.placing && A.pmode) { if (pmHexes().includes(h)) { if (askTap('Colocar unidad', '<b>' + nmU(A.placing) + '</b> se coloca en <b>' + hn(h) + '</b>')) return; snap(); if (pmAct(h)) { sfx.move(); A.placing = null; A.pmode = null; afterAction(); return; } } A.placing = null; A.pmode = null; render(); return; }
    if (A.placing && A.chute) { if (T.paraHexes(S, A.placing).includes(h)) { if (askTap('Lanzar paracaidistas', '<b>' + nmU(A.placing) + '</b> salta sobre <b>' + hn(h) + '</b>')) return; snap(); if (T.para(S, A.placing, h)) { sfx.move(); A.placing = null; A.chute = 0; afterAction(); return; } } A.placing = null; A.chute = 0; render(); return; }
    if (A.placing && A.rin === 2) { if (T.rufmSea(S, A.placing).has(h)) { if (askTap('Transporte por mar', '<b>' + nmU(A.placing) + '</b> se transporta por mar a <b>' + hn(h) + '</b>. Puede hundirse.')) return; snap(); const r = T.sea(S, A.placing, h); if (r) { toast((r.ok ? '⚓ Transporte logrado' : '💥 Transporte hundido') + ' (dado ' + r.die + ', hacía falta ≤ ' + r.lim + ')', 4000); A.placing = null; A.rin = 0; afterAction(); return; } } A.placing = null; A.rin = 0; render(); return; }
    if (A.placing && A.rin) { if (T.rufmHexes(S, A.placing).includes(h)) { if (askTap('Sacar del RUFM', '<b>' + nmU(A.placing) + '</b> entra en <b>' + hn(h) + '</b>')) return; snap(); if (T.fromRufm(S, A.placing, h)) { sfx.move(); A.placing = null; A.rin = 0; afterAction(); return; } } A.placing = null; A.rin = 0; render(); return; }
    if (A.placing) { if (T.replacementHexes(S, A.placing).includes(h)) { if (askTap('Colocar unidad', '<b>' + nmU(A.placing) + '</b> se coloca en <b>' + hn(h) + '</b>')) return; snap(); if (T.buy(S, A.placing, h)) { sfx.move(); A.placing = null; afterAction(); return; } } A.placing = null; render(); return; }
    if (A.plan && foe.length && h !== A.plan.def) { addDef(h); return; }
    if (S.phase === 'move') {
      if (A.reach && A.reach.hexes.has(h) && A.sel.length) { doMove(h); return; }
      if (foe.length && A.sel.length === 0) { /* info */ A.tab = 'hex'; if (T.preview(S, own.filter(id => T.canAttackUnit(S, id)), [h], 0).auto) { } render(); return; }
      if (foe.length) { // ataque automático posible
        const adj = Object.keys(S.u).filter(id => mine(id) && T.canAttackUnit(S, id) && T.NB[S.u[id].h].includes(h)); if (adj.length) { openPlan(h); return; }
      }
      if (own.length) { const el = own.filter(id => canAct(id)); if (el.length > 1) { A.tab = 'hex'; stkOpen(h); render(); return; } A.sel = el; A.tab = 'hex'; calcReach(); render(); return; }
      clearSel(); A.tab = 'hex'; render(); return;
    }
    if (S.phase === 'combat') {
      if (foe.length) { openPlan(h); return; }
      clearSel(); A.tab = 'hex'; render(); return;
    }
  }
  function canAct(id) { if (S.setup) return S.u[id].st === 'map' && T.U(id).side === T.setupSide(S) && (A.mode.type !== 'rtc' || T.setupSide(S) === A.mode.human); if (!mine(id)) return false; const q = S.u[id]; if ((q.mv && !T.moveCont(S, id)) || q.rail || q.va) return false; if (q.mv) return T.reach(S, id).size > 1; return T.reach(S, id).size > 1 || T.railReach(S, id).size > 1 || T.seaReach(S, id).size > 0; }
  function calcReach() {
    if (!A.sel.length || S.setup) { A.reach = null; needDraw = true; return; }
    const hexes = new Map(), per = {}; for (const id of A.sel) { const w = T.reach(S, id), r = T.railReach(S, id), sx = T.seaReach(S, id); per[id] = { w, r, s: sx }; sx.forEach((e, h) => { if (!hexes.has(h)) hexes.set(h, 'sea'); }); w.forEach((e, h) => { if (h !== S.u[id].h && !e.noEnd) hexes.set(h, 'walk'); }); r.forEach((e, h) => { if (h !== S.u[id].h && !e.noEnd && !hexes.has(h)) hexes.set(h, 'rail'); }); }
    A.reach = { hexes, per }; needDraw = true;
  }
  // ---------------------------------------------------------------- partida en directo (WebRTC, sin servidor de partida)
  const RTC = { pc: null, dc: null, open: false, role: null, rx: {}, mid: 0 };
  const rtcSupported = () => !!(window.RTCPeerConnection);
  const myMove = () => !!S && (S.setup ? T.setupSide(S) === A.mode.human : S.side === A.mode.human);
  async function gzB64(str) { try { if (window.CompressionStream) { const cs = new CompressionStream('gzip'), w = cs.writable.getWriter(); w.write(new TextEncoder().encode(str)); w.close(); const u = new Uint8Array(await new Response(cs.readable).arrayBuffer()); let b = ''; for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return 'z' + btoa(b); } } catch (e) { } return 'p' + btoa(unescape(encodeURIComponent(str))); }
  async function unB64(txt) { if (txt[0] === 'z') { const b = atob(txt.slice(1)), u8 = Uint8Array.from(b, c => c.charCodeAt(0)), ds = new DecompressionStream('gzip'), w = ds.writable.getWriter(); w.write(u8); w.close(); return await new Response(ds.readable).text(); } return decodeURIComponent(escape(atob(txt.slice(1)))); }
  function rtcNew() {
    rtcClose(); const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }); RTC.pc = pc;
    pc.onconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) rtcLost(); }; return pc;
  }
  function rtcWait(pc) { return new Promise(res => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 5000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); }); }
  async function rtcPack(tag) { const d = RTC.pc.localDescription; return tag + ':' + await gzB64(JSON.stringify({ type: d.type, sdp: d.sdp })); }
  async function rtcUnpack(txt, tag) { txt = txt.trim(); if (!txt.startsWith(tag + ':')) throw new Error('code'); return JSON.parse(await unB64(txt.slice(tag.length + 1))); }
  function rtcWire(dc) {
    RTC.dc = dc; dc.onopen = () => { RTC.open = true; rtcSend('hi', String(A.nseq || 0)); render(); toast('Conectado con tu rival'); };
    dc.onclose = rtcLost; dc.onmessage = e => { try { rtcRecv(JSON.parse(e.data)); } catch (err) { } };
  }
  function rtcLost() { if (!RTC.open && !RTC.pc) return; if (RTC.open) { RTC.open = false; toast('Se perdió la conexión con tu rival'); if (S) render(); } }
  function rtcClose() { try { if (RTC.dc) { RTC.dc.onclose = null; RTC.dc.close(); } if (RTC.pc) { RTC.pc.onconnectionstatechange = null; RTC.pc.close(); } } catch (e) { } RTC.pc = RTC.dc = null; RTC.open = false; RTC.rx = {}; }
  function rtcSend(k, payload) {
    if (!RTC.open || !RTC.dc || RTC.dc.readyState !== 'open') return false; const id = ++RTC.mid, N = 12000, n = Math.max(1, Math.ceil(payload.length / N));
    for (let i = 0; i < n; i++) RTC.dc.send(JSON.stringify({ k, id, i, n, d: payload.slice(i * N, (i + 1) * N) })); return true;
  }
  async function rtcRecv(m) {
    const r = RTC.rx[m.id] = RTC.rx[m.id] || { p: [], c: 0 }; r.p[m.i] = m.d; if (++r.c < m.n) return; delete RTC.rx[m.id]; const data = r.p.join('');
    if (m.k === 'hi') { const n = +data; if ((A.nseq || 0) > n) rtcShare(); return; }
    if (m.k === 'st') { const o = JSON.parse(await unB64(data)); rtcApply(o); }
  }
  async function rtcShare() { if (!S || !RTC.open) return; const copy = JSON.parse(T.save(S)); copy.log = (copy.log || []).slice(-60); const me = A.mode.human; const o = { s: JSON.stringify(copy), m: Object.assign({}, A.mode, { human: T.other(me) }), n: A.nseq || 0, cfg: A.cfg }; rtcSend('st', await gzB64(JSON.stringify(o))); }
  function rtcApply(o) {
    if (S && (o.n || 0) <= (A.nseq || 0) && A.mode.type === 'rtc') return; A.nseq = o.n || 0; A.wasMine = false; const first = !S || A.mode.type !== 'rtc'; A._applying = true;
    try { S = T.load(o.s); A.mode = o.m; A.mySide = o.m.human; A.undo = []; clearSel(); A.plan = null; A.placing = null; frontVer = -1; save();
      if (first) { A.film = null; A.sideStart = null; A.pos = null; A.fan = null; A.slides = {}; lastSideSeen = S.side; lastTurnSeen = S.turn; closeModal(); fitFront(); A.tab = 'hex'; render(); driver(); }
      else if (S.over) { render(); onOver(); } else { needDraw = true; checkTurnChange(); render(); if (S.side === A.mode.human) driver(); }
    } finally { A._applying = false; }
  }
  function rtcPush() { if (A.mode && A.mode.type === 'rtc' && S && !A._applying && myMove()) { A.nseq = (A.nseq || 0) + 1; rtcShare(); } }
  function rtcStatusHtml() { return RTC.open ? '<span style="color:var(--ok)">● Conectado</span>' : '<span style="color:var(--bad)">○ Sin conexión</span>'; }
  async function showRtcHost() {
    A.hostRole = true;
    if (!rtcSupported()) { openModal('<h2>Partida en directo</h2><p>Este navegador o entorno no permite la conexión directa (WebRTC). Usa el modo «2 jugadores por código».</p><div class="row"><button class="btn pri" id="rOk">Cerrar</button></div>', true); $('#rOk').onclick = closeModal; return; }
    openModal('<h2>Partida en directo</h2><p class="sub">Generando tu código de invitación…</p>', false);
    try {
      const pc = rtcNew(); rtcWire(pc.createDataChannel('trc')); await pc.setLocalDescription(await pc.createOffer()); await rtcWait(pc); const code = await rtcPack('RTC1');
      openModal(`<h2>Partida en directo · tu rival se conecta</h2><div class="lab">1. Envía este código a tu rival</div><textarea class="code" id="rc1" readonly style="height:70px">${code}</textarea><div class="row" style="margin:6px 0"><button class="btn sm pri" id="rcCopy">📋 Copiar</button></div><div class="lab">2. Pega aquí el código de respuesta que te devuelva</div><textarea class="code" id="rc2" placeholder="RTC2:…" style="height:70px"></textarea><div class="row" style="margin-top:8px"><button class="btn pri" id="rcGo">Conectar</button><button class="btn" id="rcLater">Más tarde</button></div><p class="sub" id="rcSt">Solo hace falta intercambiar estos dos códigos una vez. Después, todo es en tiempo real y ambos debéis tener la app abierta.</p>`, true);
      $('#rcCopy').onclick = async () => { try { await navigator.clipboard.writeText(code); toast('Código copiado'); } catch (e) { $('#rc1').select(); document.execCommand('copy'); toast('Código copiado'); } };
      $('#rcLater').onclick = () => { closeModal(); driver(); };
      $('#rcGo').onclick = async () => { try { await RTC.pc.setRemoteDescription(await rtcUnpack($('#rc2').value, 'RTC2')); $('#rcSt').textContent = 'Conectando…'; const t0 = Date.now(); const w = setInterval(() => { if (RTC.open) { clearInterval(w); closeModal(); rtcShare(); driver(); } else if (Date.now() - t0 > 20000) { clearInterval(w); const e = $('#rcSt'); if (e) e.textContent = 'No se ha podido conectar. Comprueba que ambos tenéis conexión a internet o estáis en la misma red, y vuelve a intentarlo.'; } }, 400); } catch (e) { toast('El código de respuesta no es válido'); } };
    } catch (e) { openModal('<h2>Partida en directo</h2><p>No se pudo preparar la conexión directa en este entorno.</p><div class="row"><button class="btn pri" id="rOk">Cerrar</button></div>', true); $('#rOk').onclick = closeModal; }
  }
  function showRtcJoin() {
    A.hostRole = false;
    if (!rtcSupported()) { openModal('<h2>Unirme a una partida en directo</h2><p>Este navegador o entorno no permite la conexión directa (WebRTC). Usa el modo «2 jugadores por código».</p><div class="row"><button class="btn pri" id="rOk">Cerrar</button></div>', true); $('#rOk').onclick = closeModal; return; }
    openModal(`<h2>Unirme a una partida en directo</h2><div class="lab">1. Pega el código que te ha enviado tu rival</div><textarea class="code" id="rj1" placeholder="RTC1:…" style="height:70px"></textarea><div class="row" style="margin:6px 0"><button class="btn pri" id="rjGo">Generar mi respuesta</button><button class="btn" id="rjBack">Volver</button></div><div id="rjOut"></div>`, true);
    $('#rjBack').onclick = () => { rtcClose(); closeModal(); if (!S) showHome(); };
    $('#rjGo').onclick = async () => {
      try { const off = await rtcUnpack($('#rj1').value, 'RTC1'); const pc = rtcNew(); pc.ondatachannel = e => rtcWire(e.channel); await pc.setRemoteDescription(off); await pc.setLocalDescription(await pc.createAnswer()); await rtcWait(pc); const code = await rtcPack('RTC2');
        $('#rjOut').innerHTML = `<div class="lab">2. Envía este código de respuesta a tu rival</div><textarea class="code" id="rj2" readonly style="height:70px">${code}</textarea><div class="row" style="margin:6px 0"><button class="btn sm pri" id="rjCopy">📋 Copiar</button></div><p class="sub">Cuando tu rival lo pegue y pulse «Conectar», la partida empezará sola aquí.</p>`;
        $('#rjCopy').onclick = async () => { try { await navigator.clipboard.writeText(code); toast('Código copiado'); } catch (e) { $('#rj2').select(); document.execCommand('copy'); toast('Código copiado'); } };
      } catch (e) { toast('El código no es válido'); }
    };
  }
  // ---------------------------------------------------------------- confirmación de acciones (opcional)
  const hn = i => T.hexName(i), nmU = id => T.U(id).name;
  function confirmOn() { return !!(ST.confirm && S && !S.over && humanTurn() && !A._ok); }
  function askFn(t, html, fn, fkey) {
    if (!confirmOn()) { fn(); return; }
    openModal(`<h2>${t}</h2><div class="cfsum" style="margin:8px 0;line-height:1.5">${html}</div><div class="row" style="margin-top:12px"><button class="btn pri" id="cfOk">Confirmar</button><button class="btn" id="cfNo">Cancelar</button><button class="btn" id="cfFaq">❓ Reglas</button></div>`, true);
    $('#cfFaq').onclick = () => showFaq(fkey, () => askFn(t, html, fn, fkey)); $('#cfNo').onclick = closeModal; $('#cfOk').onclick = () => { closeModal(); A._ok = true; try { fn(); } finally { A._ok = false; } };
  }
  function askTap(t, html) { if (!confirmOn()) return false; const sx = A._tx, sy = A._ty; askFn(t, html, () => onTap(sx, sy)); return true; }
  function moveSummary(h) {
    const L = []; let w = 0, r = 0, m = 0;
    for (const id of A.sel) { const pr = A.reach && A.reach.per[id]; if (!pr) continue; let how = null; if (pr.w.has(h) && !pr.w.get(h).noEnd && S.u[id].h !== h) { how = 'a pie'; w++; } else if (pr.s && pr.s.has(h) && !pr.r.has(h)) { how = 'por mar'; m++; } else if (pr.r.has(h) && !pr.r.get(h).noEnd) { how = 'por ferrocarril'; r++; } if (how) L.push(`• ${nmU(id)} <span class="sub">(${hn(S.u[id].h)}) · ${how}</span>`); }
    return `Mover ${L.length} unidad(es) a <b>${hn(h)}</b>:<br>${L.slice(0, 10).join('<br>')}${L.length > 10 ? '<br>… y ' + (L.length - 10) + ' más' : ''}`;
  }
  function metr() { const l = (S.stats && S.stats[S.side] && S.stats[S.side].lost) || 0; let v = 0; try { const p = T.vp(S); v = p ? p.net : 0; } catch (e) { } return { l, v: S.side === 'A' ? v : -v, r: S.rng }; }
  function snap() { A.undo.push({ s: T.save(S), pre: metr(), ll: S.log.length }); if (A.undo.length > 40) A.undo.shift(); }
  // Punto de deshacer con "golpe de suerte" del rival: una acción con tirada cuyo resultado favoreció al rival (bajas propias o PV perdidos)
  function tagUndo() { const e = A.undo[A.undo.length - 1]; if (!e || e.post !== undefined || !S) return; const m = metr(); e.post = m; e.rolled = m.r !== e.pre.r; e.bad = e.rolled && (m.l > e.pre.l || m.v < e.pre.v); const nl = S.log.slice(e.ll).filter(x => x.t === 'cb'); e.lab = ((nl[0] || S.log[S.log.length - 1] || {}).m || 'Acción').replace(/<[^>]+>/g, ''); }
  function luckIdx() { for (let i = A.undo.length - 1; i >= 0; i--) if (A.undo[i].bad) return i; return -1; }
  function luckUndo() {
    const i = luckIdx(); if (i < 0) { toast('No hay ninguna acción de este turno cuyo resultado favoreciera al rival por azar'); return; } const e = A.undo[i], n = A.undo.length - i;
    confirmBox('Deshacer hasta el golpe de suerte', `Se deshacen <b>${n}</b> acción(es) de este turno, hasta justo antes de:<br><i>${e.lab.slice(0, 160)}</i><br><br>Ese resultado favoreció al rival por una tirada de dado. Si repites la acción, <b>el resultado puede ser distinto</b>.`, 'Deshacer', () => { A.undo.length = i; S = T.load(e.s); S.rng = (Math.random() * 4294967296) | 0; clearSel(); A.plan = null; A.placing = null; afterAction(); toast('Deshecho hasta antes del azar: el dado se tirará de nuevo'); });
  }
  function doMove(h) {
    if (confirmOn() && askTap('Confirmar movimiento', moveSummary(h))) return;
    snap(); let n = 0, rail = 0;
    for (const id of A.sel.slice()) { const p = A.reach.per[id]; if (!p) continue; let ok = false; if (p.w.has(h) && !p.w.get(h).noEnd && S.u[id].h !== h) ok = T.move(S, id, h, 'walk'); else if (p.s && p.s.has(h) && !p.r.has(h)) { const o = T.seaOdds(S, id), r = T.sea(S, id, h); ok = !!r; if (r) toast((r.ok ? '⚓ ' + ({ inv: 'Invasión lograda', evac: 'Evacuación lograda', xfer: 'Transferencia lograda' }[r.kind] || 'Transporte logrado') : '💥 Transporte hundido') + ' (dado ' + r.die + ', hacía falta ≤ ' + r.lim + ')', 4000); } else if (p.r.has(h) && !p.r.get(h).noEnd) { ok = T.move(S, id, h, 'rail'); if (ok) rail++; } if (ok) n++; }
    if (!n) { A.undo.pop(); toast('No caben (límite de apilamiento) o movimiento no válido'); return; }
    sfx.move(); vib(10); A.sel = []; A.reach = null; afterAction();
  }
  function undo() { if (!A.undo.length) return; const e = A.undo.pop(); S = T.load(e.s); clearSel(); afterAction(true); toast('Acción deshecha'); }

  // ---------------------------------------------------------------- combate UI
  function openPlan(h) {
    const atk = Object.keys(S.u).filter(id => mine(id) && T.canAttackUnit(S, id) && T.NB[S.u[id].h].includes(h));
    A.sel = []; A.reach = null;
    if (!atk.length) { A.tab = 'hex'; toast('Ninguna unidad tuya puede atacar esa casilla'); render(); return; }
    A.plan = { def: h, defs: [h], atk, off: {}, air: false }; A.tab = 'cb'; A.hex = h; render(); expandPanel();
  }
  function planAdj() { const P = A.plan; return Object.keys(S.u).filter(id => mine(id) && T.canAttackUnit(S, id) && P.defs.some(d => T.NB[S.u[id].h].includes(d))); }
  function addDef(h) { // añadir/quitar un segundo hexágono defensor al ataque
    const P = A.plan; if (P.defs.includes(h)) { if (P.defs.length > 1) { P.defs = P.defs.filter(x => x !== h); P.def = P.defs[0]; } }
    else if (P.defs.length >= 2) { toast('Máximo dos hexágonos defensores'); return; }
    else if (T.dist(h, P.def) > 2) { toast('Ese hexágono está demasiado lejos'); return; }
    else if (!Object.keys(S.u).some(id => mine(id) && T.canAttackUnit(S, id) && T.NB[S.u[id].h].includes(h))) { toast('Ninguna unidad tuya puede atacar esa casilla'); return; }
    else P.defs.push(h);
    P.atk = planAdj(); P.off = {}; A.hex = h; render();
  }
  function planAtk() { return A.plan.atk.filter(id => !A.plan.off[id]); }
  function renderPlan(body) {
    const P = A.plan, h = P.def; const defs = [].concat(...P.defs.map(x => S._occ[x]));
    if (!defs.length || !P.atk.length) { A.plan = null; return false; }
    const atk = planAtk(); const pv = T.preview(S, atk, P.defs, P.air ? 1 : 0, P.cap, P.bomb ? true : undefined);
    if (P.cap !== undefined && pv.nat !== undefined && P.cap >= pv.nat) P.cap = undefined;
    const airAv = T.airAvail(S) > 0 && S.imp === 1;
    const forcedSet = new Set(T.pendingForced(S));
    let html = `<h3>Ataque a ${P.defs.map(x => T.hexName(x)).join(' + ')}</h3><div class="sub">${TERN[D.hexes[h].t]}${D.hexes[h].city === 2 ? ' · ciudad principal (defensa ×2)' : ''}${D.hexes[h].t === 2 ? ' (defensa ×2)' : ''}</div>`;
    html += P.defs.length < 2 ? '<div class="sub">Toca otro hexágono enemigo cercano para atacar a los dos a la vez.</div>' : '<div class="sub">Ataque combinado: toca un hexágono para quitarlo.</div>'; html += '<div class="lab">Defensores</div>'; defs.forEach(id => { html += unitChip(id, { noSel: 1, cfx: pv.dbl && pv.dbl.includes(id) ? '×2' : '' }); });
    html += '<div class="lab">Atacantes (toca para incluir/excluir)</div>';
    P.atk.forEach(id => { const off = P.off[id]; html += unitChip(id, { noSel: 1, sel: !off, dim: off, data: 'atk', extra: forcedSet.has(id) ? '<span class="tag gold">obligada</span>' : '' }); });
    if (S.imp === 1 && ((S.side === 'A' && S.air.A > 0) || (S.side === 'S' && S.air.S > 0))) html += `<label class="chk"><input type="checkbox" id="airchk" ${P.air ? 'checked' : ''} ${airAv ? '' : 'disabled'}> ${S.side === 'A' ? 'Apoyo aéreo Stuka (+3 niveles)' : 'Apoyo aéreo Sturmovik (+1 nivel)'} <span class="sub">(quedan ${S.air[S.side] - S.airUsed})</span></label>`;
    if (S.side === 'S' && S.imp === 1 && T.opt(S, 'bomb')) { const y = T.turnYear(S.turn), lim = y === 1943 ? 1 : y >= 1944 ? 2 : 0, left = lim - ((S.bombUsed && S.bombUsed[y]) || 0); html += `<label class="chk"><input type="checkbox" id="bombchk" ${P.bomb ? 'checked' : ''} ${left > 0 && S.wx === 'C' && !P.air ? '' : 'disabled'}> Bombardeo de artillería (+3 niveles, 26.13) <span class="sub">(quedan ${Math.max(0, left)} este año)</span></label>`; }
    // ratio
    if (pv.lvl >= 0) {
      html += `<div class="odds"><div class="big">${T.lvlName(pv.lvl)}${pv.auto ? ' VA' : ''}</div><div><div class="sub">Atacante <b style="color:var(--fg)">${fmt(pv.A)}</b> vs Defensor <b style="color:var(--fg)">${fmt(pv.D)}</b></div><div class="sub">${pv.airN ? 'Con apoyo aéreo' : 'Sin apoyo aéreo'}${pv.base !== undefined && pv.base !== pv.lvl ? ' (base ' + T.lvlName(pv.base) + ')' : ''}</div></div></div>`;
      html += probBar(pv);
    }
    if (pv.ok && pv.nat > 0 && !(S.phase === 'move')) { let opts = '<option value="">Ratio real (' + T.lvlName(pv.nat) + ')</option>'; for (let l = pv.nat - 1; l >= 0; l--) opts += `<option value="${l}" ${P.cap === l ? 'selected' : ''}>Atacar con ratio inferior: ${T.lvlName(l)}</option>`; html += `<label class="chk">Ratio (regla 13.1) <select id="capsel">${opts}</select></label>`; }
    if (!pv.ok) html += `<p class="tag bad" style="display:block;padding:6px 8px;white-space:normal">⚠ ${pv.why}</p>`;
    if (S.phase === 'move' && pv.ok && !pv.auto) html += `<p class="tag gold" style="display:block;padding:6px 8px;white-space:normal">En la fase de movimiento solo se permiten ataques con victoria automática (10:1). Pasa a la fase de combate para el resto.</p>`;
    html += `<div class="row" style="margin-top:10px"><button class="btn pri grow" id="goAtk" ${pv.ok && (S.phase === 'combat' || pv.auto) ? '' : 'disabled'}>🎲 ${pv.auto ? 'Victoria automática' : 'Lanzar dado'}</button><button class="btn" id="canAtk">Cancelar</button></div>`;
    body.innerHTML = html;
    body.querySelectorAll('[data-atk]').forEach(n => n.onclick = () => { const id = n.dataset.atk; P.off[id] = !P.off[id]; render(); });
    const cs = body.querySelector('#capsel'); if (cs) cs.onchange = () => { P.cap = cs.value === '' ? undefined : +cs.value; render(); };
    const ac = body.querySelector('#airchk'); if (ac) ac.onchange = () => { P.air = ac.checked; if (P.air) P.bomb = false; render(); };
    const bc = body.querySelector('#bombchk'); if (bc) bc.onchange = () => { P.bomb = bc.checked; if (P.bomb) P.air = false; render(); };
    body.querySelector('#canAtk').onclick = () => { A.plan = null; render(); };
    body.querySelector('#goAtk').onclick = () => execAttack();
    return true;
  }
  const fmt = n => Number.isInteger(n) ? n : n.toFixed(1);
  const RCOL = { DE: '#3fbf72', DS: '#3fbf72', D1: '#7ed69b', DR: '#b6e3c3', C: '#c9c3a8', EX: '#f2c14e', AR: '#f0a094', A1: '#ee7a6b', AE: '#e5483a', VA: '#3fbf72' };
  function probBar(pv) {
    const cnt = {}; for (let d = 1; d <= 6; d++) { const r = T.crtRes(pv.lvl, d); cnt[r] = (cnt[r] || 0) + 1; }
    const order = ['VA', 'DS', 'DE', 'D1', 'DR', 'EX', 'C', 'AR', 'A1', 'AE']; let h = '<div class="pbar">';
    order.forEach(r => { if (cnt[r]) h += `<div style="flex:${cnt[r]};background:${RCOL[r]}" title="${T.RESN[r] || r}">${r} ${Math.round(cnt[r] / 6 * 100)}%</div>`; }); h += '</div>';
    const pa = ['AE', 'A1', 'AR'].reduce((s, r) => s + (cnt[r] || 0), 0) / 6, pd = ['DE', 'DS', 'D1', 'DR', 'VA'].reduce((s, r) => s + (cnt[r] || 0), 0) / 6;
    return h + `<div class="sub">Probabilidad: ventaja atacante ${Math.round(pd * 100)}% · revés ${Math.round(pa * 100)}% · intercambio/contacto ${Math.round((1 - pa - pd) * 100)}%</div>`;
  }
  function execAttack() {
    if (confirmOn()) { const P = A.plan, atk = planAtk(); let pv = null; try { pv = T.preview(S, atk, P.defs, P.air ? 1 : 0, P.cap, P.bomb ? true : undefined); } catch (e) { }
      const html = `Atacar a <b>${P.defs.map(hn).join(' + ')}</b> con ${atk.length} unidad(es):<br>${atk.slice(0, 8).map(id => '• ' + nmU(id)).join('<br>')}${atk.length > 8 ? '<br>… y ' + (atk.length - 8) + ' más' : ''}${pv ? `<br>Proporción: <b>${T.lvlName(pv.lvl)}</b> (${fmt(pv.A)} contra ${fmt(pv.D)})` : ''}${P.air ? '<br>Con apoyo aéreo' : ''}${P.bomb ? '<br>Con bombardeo' : ''}<br><span class="sub">Después se tira el dado.</span>`;
      askFn('Confirmar ataque', html, execAttack); return; }
    const P = A.plan, atk = planAtk(); snap(); const def = P.def;
    const res = T.attack(S, atk, P.defs, P.air ? 1 : 0, true, P.cap, P.bomb ? true : undefined);
    if (!res.ok) { A.undo.pop(); toast(res.why); return; }
    try { if (A.mode.type === 'ai' && S.side === A.mode.human) { const pf = profFor(); if (pf) AI.observeAttack(pf, S, atk, P.defs); } } catch (e) { }
    A.plan = null; A.last = res; showResult(res, S.side); afterAction(false, true);
  }
  function showResult(res, side) {
    const good = side === 'A' ? ['DE', 'DS', 'D1', 'DR', 'VA'] : ['DE', 'DS', 'D1', 'DR', 'VA']; const goodForActive = good.includes(res.r), bad = ['AE', 'A1', 'AR'].includes(res.r);
    openModal(`<h2>Combate</h2><div class="sub">${T.lvlName(res.pv.lvl)} · ${fmt(res.pv.A)} contra ${fmt(res.pv.D)}${res.pv.airN ? ' · con apoyo aéreo' : ''}</div>
      <div class="row" style="justify-content:center;margin:16px 0"><div class="die roll" id="dieEl">?</div></div>
      <div id="resBox" style="text-align:center;min-height:90px"></div><div class="row" style="justify-content:center"><button class="btn pri" id="mOk">Continuar</button></div>`, true);
    sfx.dice(); vib([20, 40, 20]); const d = $('#dieEl');
    const tm = setInterval(() => { d.textContent = 1 + Math.floor(Math.random() * 6); }, 70);
    setTimeout(() => { clearInterval(tm); d.classList.remove('roll'); d.textContent = res.r === 'VA' ? '✓' : res.die; const rb = $('#resBox'); if (!rb) return; rb.innerHTML = `<div class="res ${goodForActive ? 'good' : bad ? 'badc' : ''}">${res.r} — ${T.RESN[res.r] || 'Victoria automática'}</div>` + res.lines.map(l => `<div class="sub" style="font-size:13px">${l}</div>`).join(''); (goodForActive ? sfx.good : bad ? sfx.bad : sfx.hit)(); }, res.r === 'VA' ? 200 : 750);
    $('#mOk').onclick = closeModal;
  }

  // ---------------------------------------------------------------- flujo
  function afterAction(skipSave, keepTab) {
    needDraw = true; frontVer = -1; tagUndo();
    if (A.sel.length) { A.sel = A.sel.filter(id => S.u[id] && canAct(id)); calcReach(); }
    if (!skipSave) save();
    if (S.over) { onOver(); return; }
    checkTurnChange(); render();
  }
  function save() { if (A.practice || A.filming) return; const rtc = A.mode && A.mode.type === 'rtc' && S, mine = rtc && !A._applying && (myMove() || A.wasMine); if (mine) { A.nseq = (A.nseq || 0) + 1; S.nseq = A.nseq; } LS.set('trc.save', { mode: A.mode, state: T.save(trimLog(S)), t: Date.now(), gid: A.gameId || null }); if (rtc) A.wasMine = myMove(); if (mine) rtcShare(); }
  function trimLog(s) { return s; }
  let lastSideSeen = null, lastTurnSeen = -1;
  function afterState() { lastSideSeen = S.side; lastTurnSeen = S.turn; frontVer = -1; render(); if (!S.over) setTimeout(driver, 50); }
  function checkTurnChange() {
    if (S.side !== lastSideSeen || S.turn !== lastTurnSeen) { const prev = lastSideSeen; lastSideSeen = S.side; lastTurnSeen = S.turn; A.undo = []; clearSel(); onSideChange(prev); }
  }
  function onSideChange(prev) {
    if (A.sideStart && S.last && S.last.length) A.film = { pre: A.sideStart, ev: S.last, sd: S.lastSide }; A.sideStart = T.save(S);
    sfx.turn(); if (!A.showLast && S.last && S.last.length) A.showLast = true;
    driver();
  }
  function driver() {
    if (!S || S.over || A.filming) return;
    if (S.setup) { render(); return; }
    if (A.mode.type === 'ai' && S.side !== A.mode.human) { runAI(); return; }
    if (A.mode.type === 'local' && A.curtainFor !== S.side + S.turn + S.imp && A.needCurtain) { showCurtain(); return; }
    if (A.mode.type === 'code' && S.side !== A.mode.human) { showCodeOut(); return; }
    if (A.mode.type === 'rtc' && S.side !== A.mode.human) { render(); return; }
    // inicio turno humano: resumen del rival
    if (S.last && S.last.length && A.sumFor !== S.turn + S.side) { A.sumFor = S.turn + S.side; summarize(); }
    render();
  }
  function summarize() {
    const ev = S.last || []; if (!ev.length) return; const sd = S.lastSide; const mv = ev.filter(e => e.t === 'mv' || e.t === 'rail').length, at = ev.filter(e => e.t === 'att').length, kills = ev.filter(e => e.t === 'kill'); const own = kills.filter(e => e.s === S.side).length, foe = kills.length - own, arr = ev.filter(e => e.t === 'arr').length;
    toast(`${SIDE[sd]}: ${mv} movimientos, ${at} ataques${arr ? ', ' + arr + ' llegadas' : ''} · bajas tuyas ${own}, del rival ${foe}`, 5200);
    A.anim = { t0: performance.now(), dur: 3200 }; needDraw = true;
  }

  // ===== Repetición del turno del rival y cámara guía (x1 / x½) =====
  const FILMSPD = { x1: 1, x05: 0.5 };
  function filmSteps(evs) {
    const steps = []; let g = null; const mvt = e => e.t === 'mv' || e.t === 'rail' || e.t === 'sea';
    const hx = e => e.t === 'att' ? e.to.concat(e.from) : e.t === 'kill' ? [e.h] : e.t === 'arr' ? [e.h] : [e.a, e.b];
    for (const e of evs) {
      if (e.t === 'phase' || !['mv', 'rail', 'sea', 'ret', 'att', 'kill', 'arr'].includes(e.t)) continue; if (e.t === 'kill' && !(e.h >= 0)) { if (S.u[e.id]) steps.push({ kind: 'kill', evs: [e], hexes: [] }); continue; }
      if (mvt(e)) { if (g && g.kind === 'mv' && g.evs.length < 8 && T.dist(g.evs[0].b, e.b) <= 4) { g.evs.push(e); g.hexes.push(e.a, e.b); } else { g = { kind: 'mv', evs: [e], hexes: [e.a, e.b] }; steps.push(g); } }
      else { g = null; steps.push({ kind: e.t, evs: [e], hexes: hx(e).filter(h => h >= 0) }); }
    }
    return steps;
  }
  function filmCaption(st) {
    const e = st.evs[0], nm = id => (T.U(id) ? T.U(id).name : id);
    if (st.kind === 'mv') return st.evs.length > 1 ? st.evs.length + ' unidades avanzan' : nm(e.id) + ' se mueve';
    if (st.kind === 'att') return '⚔ Ataque contra ' + e.to.map(h => T.hexName(h)).join(' + ');
    if (st.kind === 'kill') return 'Baja: ' + nm(e.id); if (st.kind === 'ret') return nm(e.id) + ' se retira'; if (st.kind === 'arr') return 'Llega ' + nm(e.id) + (e.h >= 0 ? ' a ' + T.hexName(e.h) : '');
    return '';
  }
  function filmCam(f, st, dur) {
    if (!st.hexes.length) return; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; st.hexes.forEach(h => { const p = D.hexes[h]; if (!p) return; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    if (x0 > x1) return; const mn = Math.max(0.12, Math.min(W / D.mapw, H / D.maph) * 0.95), z = Math.max(0.5, Math.min(1.1, Math.min(W / (x1 - x0 + 420), H / (y1 - y0 + 420)))), zz = Math.max(mn, z), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    A.camAnim = { t0: performance.now(), dur: Math.max(200, dur), z0: A.view.z, x0: A.view.x, y0: A.view.y, z1: zz, x1: W / 2 - cx * zz, y1: H / 2 - cy * zz }; needDraw = true;
  }
  function filmApply(X, st) {
    for (const e of st.evs) { const q = X.u[e.id]; if (!q) continue; if (e.t === 'mv' || e.t === 'rail' || e.t === 'sea' || e.t === 'ret') { q.h = e.b; q.st = 'map'; } else if (e.t === 'arr') { q.h = e.h; q.st = 'map'; } else if (e.t === 'kill') { q.st = 'pool'; q.h = -1; } }
    T.rebuild(X);
  }
  function filmUI() {
    const f = A.filming, n = $('#film'); if (!f || !n) { if (n) n.hidden = true; return; } n.hidden = false;
    n.innerHTML = `<div class="fh"><b>🎬 ${SIDE[f.sd] || 'Rival'}${f.live ? ' · juega' : ' · repetición'}</b><span class="sub">${Math.min(f.i + 1, f.steps.length)}/${f.steps.length}</span></div><div class="fc" id="fcap">${f.cap || ''}</div><div class="fb"><button class="btn sm" id="fPause" aria-label="Pausa">${f.paused ? '▶' : '⏸'}</button><button class="btn sm" id="fSpd" aria-label="Velocidad">${f.spd === 0.5 ? 'x½' : 'x1'}</button><button class="btn sm" id="fSkip">${f.live ? 'Saltar ⏭' : '✕ Cerrar'}</button></div>`;
    $('#fPause').onclick = () => { f.paused = !f.paused; if (!f.paused) filmNext(); filmUI(); };
    $('#fSpd').onclick = () => { f.spd = f.spd === 1 ? 0.5 : 1; A.filmMul = 1 / f.spd; if (f.live) { ST.guide = f.spd === 0.5 ? 'x05' : 'x1'; saveST(); } filmUI(); };
    $('#fSkip').onclick = () => filmEnd();
  }
  function filmNext() {
    const f = A.filming; if (!f || f.paused) return; clearTimeout(f.tm);
    if (f.i >= f.steps.length) { f.tm = setTimeout(filmEnd, 500 * A.filmMul); return; }
    const st = f.steps[f.i], mul = A.filmMul; f.cap = filmCaption(st); f.focus = st.kind === 'att' ? st.evs[0].to : st.kind === 'kill' ? st.hexes : st.hexes.slice(-1); f.fk = st.kind;
    const base = { mv: 1250, att: 1500, kill: 750, arr: 800, ret: 900 }[st.kind] || 800, dur = base * mul * (ST.anim > 0 ? 1 : 0.5);
    filmCam(f, st, Math.min(650 * mul, dur * 0.6)); filmApply(f.X, st); frontVer = -1; needDraw = true;
    const cp = $('#fcap'); if (cp) cp.textContent = f.cap; const sp = $('#film .sub'); if (sp) sp.textContent = (f.i + 1) + '/' + f.steps.length; if (st.kind === 'att') sfx.click();
    f.i++; f.tm = setTimeout(filmNext, dur);
  }
  function playFilm(film, o, onEnd) {
    if (!film || !film.pre || !film.ev || !film.ev.length) { if (onEnd) onEnd(); return; }
    const real = o.real || S, X = T.load(film.pre); X.last = []; const steps = filmSteps(film.ev); if (!steps.length) { if (onEnd) onEnd(); return; }
    stkClose(); clearSel(); A.fan = null; A.plan = null; A.placing = null; const spd = o.spd || 1;
    A.filming = { X, real, steps, i: 0, spd, paused: false, live: !!o.live, sd: film.sd, onEnd, view0: Object.assign({}, A.view), cap: '', focus: null, tm: null }; A.filmMul = 1 / spd;
    S = X; A.pos = null; A.slides = {}; A.hideUnits = false; frontVer = -1; render(); filmUI(); needDraw = true; A.filming.tm = setTimeout(filmNext, 350);
  }
  function filmEnd() {
    const f = A.filming; if (!f) return; clearTimeout(f.tm); A.filming = null; A.camAnim = null; A.filmMul = 1; S = f.real; A.pos = null; A.slides = {}; frontVer = -1;
    const n = $('#film'); if (n) n.hidden = true; if (!f.live) { A.view = f.view0; clampView(); } needDraw = true; render(); if (f.onEnd) f.onEnd();
  }
  function filmAsk() {
    if (A.filming || A.busy) return; if (!A.film || !A.film.ev || !A.film.ev.length) { toast('Todavía no hay un turno del rival que repetir'); return; }
    openModal(`<h2>🎬 Repetir el turno del rival</h2><div class="sub" style="margin-bottom:10px">${SIDE[A.film.sd] || 'Rival'} · ${A.film.ev.length} acciones. La cámara sigue cada acción.</div><div class="row" style="flex-direction:column;gap:8px;align-items:stretch"><button class="btn pri" id="fvN">▶ Velocidad normal</button><button class="btn" id="fvH">▶ A mitad de velocidad (x½)</button></div><div class="row" style="margin-top:10px"><button class="btn" id="fvX">Cancelar</button></div>`, true);
    $('#fvN').onclick = () => { closeModal(); playFilm(A.film, { spd: 1 }); }; $('#fvH').onclick = () => { closeModal(); playFilm(A.film, { spd: 0.5 }); }; $('#fvX').onclick = closeModal;
  }
  function runAI() {
    A.busy = true; $('#busy').style.display = 'flex'; $('#busytxt').textContent = 'El ' + (S.side === 'A' ? 'Eje' : 'Ejército Rojo') + ' está jugando…'; render();
    const preAI = T.save(S); const sd = S.side, lv = A.mode.level; ensureCand(sd, lv); const Wt = weightsFor(sd, lv);
    const pf = lv === 'easy' ? null : profFor(); if (pf) { try { AI.observeTurn(pf, S); profSave(); } catch (e) { } }
    const done = (st, ms) => { A.busy = false; $('#busy').style.display = 'none'; const real = T.load(st); const film = { pre: preAI, ev: real.last || [], sd }; A.film = film; if (ST.guide !== 'off' && !document.hidden && !S.over && (real.last || []).length) { playFilm(film, { spd: FILMSPD[ST.guide] || 1, live: true, real }, () => done2(st, ms)); return; } done2(st, ms); };
    const done2 = (st, ms) => { const lastSideBefore = S.side; S = T.load(st); A.aiMs = ms; A.undo = []; clearSel(); frontVer = -1; save(); if (S.over) { onOver(); return; } lastSideSeen = S.side; lastTurnSeen = S.turn; A.sumFor = null; sfx.turn(); try { if (document.hidden) { document.title = '● Tu turno — La Campaña de Rusia'; if (window.Notification && Notification.permission === 'granted') new Notification('La Campaña de Rusia', { body: 'El rival ha movido. ¡Es tu turno!' }); vib([100, 60, 100]); } } catch (e) { } driver(); render(); };
    if (worker && worker.ready) { const id = ++wreq; wcb[id] = r => done(r.state, r.ms); worker.postMessage({ cmd: 'ai', id, state: T.save(S), level: lv, W: Wt, prof: pf }); }
    else setTimeout(() => { const t0 = Date.now(); const c = T.clone(S); AI.playTurn(c, { level: lv, W: Wt, prof: pf }); done(T.save(c), Date.now() - t0); }, 60);
  }
  function onWorker(e) { const m = e.data; if (m.ready) { worker.ready = true; return; } if (m.error) { console.error(m.error); toast('Error de la IA, reintentando en el hilo principal'); worker = null; if (A.busy) { A.busy = false; runAI(); } return; } if (m.id && wcb[m.id]) { const f = wcb[m.id]; delete wcb[m.id]; f(m); } if (m.prog !== undefined) { const b = $('#trainbar'); if (b) b.style.width = Math.round(m.prog * 100) + '%'; } if (m.done) { A.W = A.W || {}; A.weights0 = A.weights0 || {}; A.weights0[m.side] = m.best; LS.set('trc.w0', A.weights0); toast('Entrenamiento terminado (' + m.side + '): puntuación ' + m.bf.toFixed(1)); const b = $('#trainbar'); if (b) b.style.width = '100%'; } }
  function recordStats() {
    if (!S || !S.over || S._rec) return; S._rec = 1; const o = S.over, m = A.mode; const st = LS.get('trc.stats', { games: 0, wins: { A: 0, S: 0 }, ai: {}, as: { A: { p: 0, w: 0 }, S: { p: 0, w: 0 } }, streak: 0, best: 0, ach: {} });
    st.games++; st.wins[o.w] = (st.wins[o.w] || 0) + 1;
    if (m.type === 'ai') { const k = m.level, h = m.human; st.ai[k] = st.ai[k] || { p: 0, w: 0 }; st.ai[k].p++; st.as[h].p++; if (o.w === h) { st.ai[k].w++; st.as[h].w++; st.streak++; st.best = Math.max(st.best, st.streak); } else st.streak = 0; }
    const ach = st.ach, got = []; const give = (id, cond) => { if (cond && !ach[id]) { ach[id] = Date.now(); got.push(id); } };
    const won = m.type === 'ai' && o.w === m.human;
    give('first', won); give('hard', won && m.level === 'hard'); give('both', st.as.A.w > 0 && st.as.S.w > 0); give('ten', st.games >= 10); give('streak3', st.best >= 3); give('both_hard', ach.hard && won && m.level === 'hard' && st.as.A.w > 0 && st.as.S.w > 0 && (o.w === 'A' ? st.as.S.w > 0 : st.as.A.w > 0));
    LS.set('trc.stats', st); A.newAch = got;
  }
  const ACH = { first: ['🎖', 'Primera victoria', 'Gana una partida contra la IA'], hard: ['🏆', 'Mariscal', 'Gana contra la IA difícil'], both: ['⚖', 'Ambos frentes', 'Gana con el Eje y con los soviéticos'], ten: ['📜', 'Veterano', 'Juega 10 partidas completas'], streak3: ['🔥', 'Racha de tres', 'Gana tres partidas seguidas contra la IA'], both_hard: ['🎯', 'Estratega total', 'Gana a la IA difícil con los dos bandos'] };
  function seriesChart() {
    const sr = (S.series || []); if (sr.length < 2) return ''; const W = 320, H = 110, pad = 22, n = sr.length, mx = Math.max(10, ...sr.map(x => Math.max(x.la, x.ls))); const X = i => pad + (W - pad - 6) * i / (n - 1), Y = v => H - 16 - (H - 28) * v / mx;
    const line = (key, col) => `<polyline fill="none" stroke="${col}" stroke-width="2.4" stroke-linejoin="round" points="${sr.map((x, i) => X(i).toFixed(1) + ',' + Y(x[key]).toFixed(1)).join(' ')}"/>`;
    const ticks = sr.map((x, i) => x.sd === 'S' && (x.k % 4 === 1 || x.k === sr[n - 1].k) ? `<text x="${X(i).toFixed(1)}" y="${H - 3}" font-size="9" text-anchor="middle" fill="#9aa7ae">${x.k}</text>` : '').join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Evolución de las bajas por turno"><line x1="${pad}" y1="${H - 16}" x2="${W - 4}" y2="${H - 16}" stroke="#33414c"/><text x="2" y="12" font-size="9" fill="#9aa7ae">${mx}</text>${line('la', '#86a893')}${line('ls', '#e0654b')}${ticks}</svg><div class="sub" style="display:flex;gap:14px;justify-content:center;margin-top:2px"><span><b style="color:#86a893">▬</b> Bajas del Eje</span><span><b style="color:#e0654b">▬</b> Bajas soviéticas</span><span>turno →</span></div>`;
  }
  function onOver() {
    learn(true); recordStats(); render(); const o = S.over, win = A.mode.type === 'ai' ? o.w === A.mode.human : null;
    const h = S.hist || [], cnt = (sd, t) => h.filter(e => e.sd === sd && e.t === t).length, v = T.vp(S), last = (S.series || [])[(S.series || []).length - 1] || {};
    const cell = (a, b, c) => `<div class="stc"><div class="sub">${a}</div><div><b style="color:var(--ax)">${b}</b> <span class="sub">·</span> <b style="color:var(--su)">${c}</b></div></div>`;
    const ach = (A.newAch || []).map(id => `<div class="gcard cur"><span style="font-size:22px">${ACH[id][0]}</span><div class="grow"><b>Logro: ${ACH[id][1]}</b><div class="sub">${ACH[id][2]}</div></div></div>`).join('');
    openModal(`<div class="home"><div class="hk">${T.turnName(S.turn)} · turno ${S.turn}</div><h1 style="color:${win === null ? 'var(--paper)' : win ? 'var(--ok)' : 'var(--bad)'}">${win === null ? 'Fin de la partida' : win ? '¡Victoria!' : 'Derrota'}</h1><p style="font-size:16px;margin:2px 0">Ganan los <b>${SIDE[o.w]}</b>.</p><p class="sub">${o.why}</p>${ach}
    <div class="stg">${cell('Bajas (factores)', fmt(S.stats.A.lost), fmt(S.stats.S.lost))}${cell('Ataques', cnt('A', 'att'), cnt('S', 'att'))}${cell('Movimientos', cnt('A', 'mv') + cnt('A', 'rail') + cnt('A', 'sea'), cnt('S', 'mv') + cnt('S', 'rail') + cnt('S', 'sea'))}${v ? `<div class="stc"><div class="sub">Puntos de victoria</div><b>${v.net > 0 ? '+' : ''}${v.net}</b></div>` : `<div class="stc"><div class="sub">Ciudades del Eje</div><b>${last.ci !== undefined ? last.ci : '–'}</b></div>`}</div>
    ${seriesChart()}<div class="row" style="margin-top:12px;flex-wrap:wrap">${A.cfg ? '<button class="btn pri" id="oRe">↻ Revancha</button>' : ''}<button class="btn" id="mNew">Nueva partida</button><button class="btn" id="oHist">Ver historial</button><button class="btn" id="mView">Ver el mapa</button></div></div>`, true);
    $('#mNew').onclick = () => { closeModal(); showSetup(); }; $('#mView').onclick = closeModal; $('#oHist').onclick = () => { closeModal(); A.tab = 'log'; A.logView = 'hist'; A.histTurn = 0; A.histSide = 'all'; render(); expandPanel(); };
    if ($('#oRe')) $('#oRe').onclick = () => { closeModal(); startGame(A.cfg); };
    LS.set('trc.save', null);
  }
  function showStats() {
    const st = LS.get('trc.stats', null); const pc = x => x && x.p ? Math.round(100 * x.w / x.p) + '% (' + x.w + '/' + x.p + ')' : '—';
    let h = '<div class="home"><h1 style="font-size:22px">📊 Estadísticas</h1>';
    if (!st) h += '<p class="sub">Aún no has terminado ninguna partida. Tus resultados y logros aparecerán aquí.</p>'; else {
      h += `<div class="stg"><div class="stc"><div class="sub">Partidas</div><b>${st.games}</b></div><div class="stc"><div class="sub">Victorias Eje · Sov.</div><b>${st.wins.A || 0} · ${st.wins.S || 0}</b></div><div class="stc"><div class="sub">Como Eje</div><b>${pc(st.as.A)}</b></div><div class="stc"><div class="sub">Como soviético</div><b>${pc(st.as.S)}</b></div><div class="stc"><div class="sub">IA fácil</div><b>${pc(st.ai.easy)}</b></div><div class="stc"><div class="sub">IA media</div><b>${pc(st.ai.medium)}</b></div><div class="stc"><div class="sub">IA difícil</div><b>${pc(st.ai.hard)}</b></div><div class="stc"><div class="sub">Racha / mejor</div><b>${st.streak} / ${st.best}</b></div></div>`;
    }
    h += '<h3>Logros</h3>'; for (const id in ACH) { const got = st && st.ach && st.ach[id]; h += `<div class="gcard" style="opacity:${got ? 1 : .45}"><span style="font-size:22px">${got ? ACH[id][0] : '🔒'}</span><div class="grow"><b>${ACH[id][1]}</b><div class="sub">${ACH[id][2]}</div></div></div>`; }
    openModal(h + '<div class="row" style="margin-top:12px"><button class="btn pri" id="stBack">Volver</button></div></div>', true); $('#stBack').onclick = showHome;
  }

  // fases
  function endMove() {
    const forced = T.pendingForced(S).filter(id => { const adj = T.adjEnemies(S, id); return adj.length && !adj.some(h => { const near = Object.keys(S.u).filter(o => S.u[o].st === 'map' && T.U(o).side === S.side && T.canAttackUnit(S, o) && T.NB[S.u[o].h].includes(h)); return T.preview(S, near, [h], 0).lvl >= 0; }); });
    const go = () => { if (S.side === 'A' && S.imp === 2 && T.noRetOn && T.noRetOn(S)) { const v = T.noRetList(S); if (v.length) { toast('No retirada (28.3): el Eje debe volver a controlar ' + v.slice(0, 4).map(hn).join(', ') + (v.length > 4 ? '…' : '')); centerOn(v[0], Math.max(A.view.z, .5)); return; } } go0(); };
    const go0 = () => askFn('Terminar el movimiento', 'Pasas a la fase de combate. Ya no podrás mover más unidades este impulso.' + (T.arrPending(S).length ? '<br><b>' + T.arrPending(S).length + ' refuerzo(s) sin colocar</b> quedarán en el recuadro de unidades fuera del mapa (20.1.1); partisanos y sustituciones se colocan automáticamente.' : ''), () => { snap(); T.endMove(S); clearSel(); A.tab = 'cb'; afterAction(); }, 'endmove');
    if (forced.length) confirmBox('Atención', `${forced.length} unidad(es) en zona de control enemiga no pueden hacer un ataque válido (peor que 1:6) y se rendirán:<br><b>${forced.map(i => T.U(i).name).join(', ')}</b>`, 'Continuar igualmente', go); else go();
  }
  function endCombat() {
    const pend = T.pendingForced(S).filter(id => T.adjEnemies(S, id).length);
    const go = () => askFn('Terminar los combates', 'Se cierra la fase de combate y avanza el turno.', () => { snap(); const before = S.side; T.endCombat(S); clearSel(); A.tab = 'hex'; if (S.side !== before) { A.needCurtain = true; A.undo = []; } afterAction(); }, 'endcombat');
    if (pend.length) confirmBox('Ataques obligatorios', `${pend.length} unidad(es) en zona de control enemiga deben atacar. Se resolverán automáticamente con la mejor ratio disponible.`, 'Resolver y terminar', go); else go();
  }
  function confirmBox(t, msg, ok, fn) { openModal(`<h2>${t}</h2><p>${msg}</p><div class="row" style="margin-top:12px"><button class="btn pri" id="cOk">${ok}</button><button class="btn" id="cNo">Volver</button></div>`, true); $('#cOk').onclick = () => { closeModal(); fn(); }; $('#cNo').onclick = closeModal; }

  // ---------------------------------------------------------------- render UI
  function unitChip(id, o) {
    o = o || {}; const u = T.U(id), q = S.u[id], sp = SPR(id), col = sp % 20, row = Math.floor(sp / 20);
    const sup = q.st === 'map' ? T.supplied(S, id) : true; let tags = '';
    if (q.st === 'map') { tags += sup ? '<span class="tag ok">suministrada</span>' : '<span class="tag bad">sin suministro</span>'; if (q.mv && !q.rail) tags += '<span class="tag">' + (T.moveCont(S, id) && T.reach(S, id).size > 1 ? 'movida · puede seguir' : 'movida') + '</span>'; if (q.rail) tags += '<span class="tag rail">ferrocarril</span>'; if (q.att) tags += '<span class="tag gold">ha atacado</span>'; if (q.va) tags += '<span class="tag gold">VA</span>'; }
    const own = o.sel;
    return `<div class="uchip ${o.sel || A.sel.includes(id) && !o.noSel ? 'sel' : ''} ${o.dim ? 'dim' : ''}" ${o.data ? `data-${o.data}="${id}"` : `data-u="${id}"`}><div class="thumb" style="background-position:-${col * 45}px -${row * 45}px;background-size:900px ${ctImg.height / 2}px"></div><div><div class="n">${u.name} <span class="sub">${u.kind === 'worker' ? 'trabajadores' : ''}</span></div><div class="s">FC ${u.cf}${u.cfd !== undefined ? ' (def. ' + u.cfd + ')' : ''}${o.cfx ? ' <b style="color:var(--gold)">' + o.cfx + '</b>' : ''} · FM ${u.mf} ${tags}${o.extra || ''}</div></div><div>${o.sel ? '✓' : ''}</div></div>`;
  }
  function render() {
    if (!S) return; needDraw = true; if (A.stk) stkRender(); const T0 = T.turnName(S.turn);
    $('#tname').innerHTML = `${T0}<small>Turno ${S.turn}/${S.opts && S.opts.t1 ? S.opts.t1 : T.LASTTURN}${T.vp(S) ? ' · PV ' + (T.vp(S).net > 0 ? '+' : '') + T.vp(S).net : ''}</small>`;
    const wx = $('#wxchip'); wx.className = 'chip wx-' + S.wx; wx.innerHTML = { C: '☀', L: '🌧', M: '🌫', N: '❄' }[S.wx] + '<span class="wxt">' + T.WXN[S.wx] + '</span>' + (S.wroll ? ` <span class="sub hide-s">(MTD ${S.wdrm >= 0 ? '+' : ''}${S.wdrm})</span>` : '');
    const sb = $('#sideb'); sb.className = 'side ' + S.side; sb.textContent = (A.busy ? '⏳ ' : '') + SIDE[S.side];
    const st = $('#steps').children; const idx = (S.imp - 1) * 2 + (S.phase === 'combat' ? 1 : 0); for (let i = 0; i < 4; i++) st[i].className = i === idx ? 'on' : i < idx ? 'done' : ''; $('#steps').title = `Impulso ${S.imp} · ${S.phase === 'move' ? 'Movimiento' : 'Combate'}`;
    $('#bLast').setAttribute('aria-pressed', A.showLast);
    // barra
    const bar = $('#bar'); bar.innerHTML = ''; const hum = humanTurn();
    const phase = S.phase === 'move' ? 'Movimiento' : 'Combate'; bar.append(el('div', 'chip', `<span class="bl">Impulso </span>${S.imp}<span class="bl"> ·</span> <b>${phase}</b>`)); { const fq = el('button', 'btn ic', '❓ <span class="bl">Reglas</span>'); fq.setAttribute('aria-label', 'Reglas que se aplican a la acción actual'); fq.onclick = () => showFaq(); bar.append(fq); }
    if (A.mode.type === 'rtc') { const cs = el('button', 'btn ic', rtcStatusHtml() + (RTC.open ? '' : ' <span class="bl">Reconectar</span>')); cs.onclick = () => { if (!RTC.open) (A.mode.human === (A.cfg && A.cfg.human) || !A.cfg ? (A.hostRole ? showRtcHost() : showRtcJoin()) : showRtcJoin()); }; bar.append(cs); }
    if (S.setup) { const sd = T.setupSide(S), miss = T.setupCover(S, sd).length; bar.append(el('div', 'grow')); bar.append(el('span', 'sub', 'Despliegue: ' + SIDE[sd] + (T.setup41(S) ? '' : (miss ? ' · sin cubrir: ' + miss : ' · línea cubierta ✓')))); { const rb = el('button', 'btn', A.sel.length === 1 ? '<span class="lg">Restaurar unidad</span><span class="sh">↺ Unidad</span>' : '<span class="lg">Despliegue automático</span><span class="sh">↺ Auto</span>'); rb.onclick = () => { const one = A.sel.length === 1 ? A.sel[0] : null; const n = T.setupReset(S, one); toast(n ? (one ? 'Unidad devuelta a su posición inicial' : 'Despliegue automático restaurado (' + n + ' unidades)') : 'Ya está en el despliegue automático'); save(); needDraw = true; render(); }; bar.append(rb); } const b = el('button', 'btn pri', 'Terminar despliegue ▶'); b.onclick = () => { const r = T.setupDone(S); if (!r.ok) { toast(r.why || ('Todos los hexágonos de la línea inicial deben estar ocupados o en tu zona de control (27.1.1): faltan ' + r.miss.length)); return; } A.sel = []; save(); if (S.setup) { A.needCurtain = true; toast('Ahora despliega el ' + SIDE[T.setupSide(S)]); render(); } else { render(); driver(); } }; bar.append(b); }
    else if (S.pend && hum) { const b = el('button', 'btn', 'Automática'); b.onclick = () => { T.resolveRet(S, S.pend.best); afterAction(); }; bar.append(b); }
    if (hum) {
      if (A.sel.length || A.plan || A.placing) { const b = el('button', 'btn ic', '✕ <span class="bl">Cancelar</span>'); b.onclick = () => { clearSel(); render(); }; bar.append(b); }
      const u = el('button', 'btn ic', '↩ <span class="bl">Deshacer</span>'); u.disabled = !A.undo.length; u.onclick = undo; bar.append(u); if (luckIdx() >= 0) { const lk = el('button', 'btn ic', '🎲↩ <span class="bl">Deshacer hasta el azar</span>'); lk.title = 'Deshace tu turno hasta antes de la tirada que favoreció al rival; el dado se vuelve a tirar'; lk.setAttribute('aria-label', 'Deshacer hasta la acción cuyo azar favoreció al rival'); lk.onclick = luckUndo; bar.append(lk); }
      if (S.phase === 'move') { const n = el('button', 'btn ic', '⏭ <span class="bl">Siguiente unidad</span>'); n.onclick = nextUnit; bar.append(n); }
      if (S.phase === 'combat') { const n = el('button', 'btn ic', '⚔ <span class="bl">Siguiente combate</span>'); n.onclick = nextFight; bar.append(n); }
      if (S.phase === 'move' && T.arrPending(S).length) { const n = el('button', 'btn ic', '➕ <span class="bl">Refuerzos (' + T.arrPending(S).length + ')</span>'); n.id = 'arrBtn'; n.onclick = () => { clearSel(); A.tab = 'info'; render(); const pn = $('#panel'); if (pn) pn.classList.remove('min'); const e = document.querySelector('[data-pm]'); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center' }); }; bar.append(n); }
      if (S.phase === 'part') { const n = el('button', 'btn ic', '🎗 <span class="bl">Partisanos</span>'); n.onclick = () => { clearSel(); A.tab = 'info'; render(); const pn = $('#panel'); if (pn) pn.classList.remove('min'); }; bar.append(n); }
      bar.append(el('div', 'grow'));
      const p = el('button', 'btn pri', S.phase === 'move' ? '<span class="lg">Fin del movimiento</span><span class="sh">Fin mov.</span> ▶' : (S.imp === 1 ? '<span class="lg">Terminar combates ▶ 2º impulso</span><span class="sh">Fin combate ▶</span>' : '<span class="lg">Terminar turno ▶</span><span class="sh">Fin turno ▶</span>')); p.disabled = !!S.pend; p.onclick = S.phase === 'part' ? (() => { snap(); const before = S.side; T.partDone(S); clearSel(); A.tab = 'hex'; if (S.side !== before) { A.needCurtain = true; A.undo = []; } afterAction(); }) : S.phase === 'move' ? endMove : endCombat; bar.append(p);
    } else if (!S.setup) { bar.append(el('div', 'grow')); bar.append(el('span', 'sub', A.busy ? 'Esperando a la IA…' : 'Turno del rival')); }
    A.targets = (hum && S.phase === 'combat' && !A.plan) ? targetHexes() : null;
    // hint
    { const ht = hintText(hum); A.hintLast = ht; const hn = $('#hint'); if (A.hintHide === ht) hn.style.display = 'none'; else { hn.style.display = 'flex'; if (hn.dataset.t !== ht) { hn.dataset.t = ht; hn.classList.remove('xp'); hn.innerHTML = '<span class="ht">' + ht + '</span><button class="hx" aria-label="Cerrar aviso">✕</button>'; } } }
    // leyenda acciones rival
    const lg = $('#legend'); if (A.showLast && S.last && S.last.length && hum) { const c = S.lastSide === 'A' ? '#86a893' : '#e0654b'; lg.style.display = 'block'; lg.innerHTML = `<b>Último turno: ${SIDE[S.lastSide]}</b><div><span class="k" style="background:${c}"></span>Fichas movidas (aro brillante) · origen en trazo discontinuo</div><div><span class="k" style="background:#ff5a46"></span>Ataques</div><div><span class="k" style="background:#ddd"></span>Retiradas · <span style="color:#ff3b2f">✕</span> bajas · <span style="color:#f2c14e">★</span> refuerzos</div><div style="margin-top:4px"><button class="btn sm" id="lgRe">▶ Repetir</button> <button class="btn sm" id="lgHide">Ocultar</button></div>`; $('#lgRe').onclick = () => { A.anim = { t0: performance.now(), dur: 3200 }; needDraw = true; }; $('#lgHide').onclick = () => { A.showLast = false; render(); }; } else lg.style.display = 'none';
    // panel
    const tabs = $('#tabs'); tabs.innerHTML = ''; [['hex', 'Casilla'], ['cb', 'Combate'], ['log', 'Diario'], ['info', 'Estado']].forEach(([k, n]) => { const b = el('button', A.tab === k ? 'on' : '', n + (k === 'cb' && A.targets && A.targets.length && A.tab !== 'cb' ? '<span class="dot"></span>' : '')); b.onclick = () => { A.tab = k; render(); expandPanel(); }; tabs.append(b); });
    { const tg = el('button', 'tog', $('#panel').classList.contains('min') ? '⌃' : '⌄'); tg.onclick = () => { $('#panel').classList.remove('dragged', 'snap'); $('#panel').classList.toggle('min'); render(); setTimeout(resize, 220); }; tabs.append(tg); }
    buildActMenu();
    const sbar = $('#sheetbar'); sbar.innerHTML = '';
    const body = $('#pbody'); body.innerHTML = '';
    if (humanTurn() && S.pendDebt) { let h = S.pendLeave ? `<h3>Abandono del frente oriental</h3><p class="sub">Regla 20.9: debes elegir <b style="color:var(--fg)">${S.pendLeave.need}</b> unidad(es) que abandonan el frente (se sacan del mapa sin más).</p>` : `<h3>Salida por margen enemigo</h3><p class="sub">Regla 20.10.1: tu rival sacó unidades por tu margen. Antes de colocar refuerzos o reemplazos debes eliminar al menos <b style="color:var(--fg)">${S.pendDebt}</b> factores de combate (puedes usar unidades del mapa o refuerzos que llegan este turno).</p>`; T.debtPool(S).sort((x, y) => T.U(x).cf - T.U(y).cf).forEach(id => { h += `<div data-debt="${id}">${unitChip(id, { noSel: 1 })}</div>`; }); body.innerHTML = h; body.querySelectorAll('[data-debt]').forEach(n => n.onclick = () => { snap(); if (T.payDebt(S, n.dataset.debt)) afterAction(); }); }
    else if (A.tab === 'cb' && A.plan) { if (!renderPlan(body)) { A.plan = null; renderCbTab(body); } } else if (A.tab === 'cb') renderCbTab(body); else if (A.tab === 'hex') renderHexTab(body); else if (A.tab === 'log') renderLog(body); else renderInfo(body);
    // handlers genéricos de chips
    body.querySelectorAll('[data-u]').forEach(n => n.onclick = () => { const id = n.dataset.u; const nw = Date.now(), lc = A.lastChip; if (lc && lc.id === id && nw - lc.t < 380) { A.lastChip = null; showCard(id); return; } A.lastChip = { id, t: nw }; if (!humanTurn() || !mine(id)) { centerOn(S.u[id].h); return; } if (A.sel.includes(id)) A.sel = A.sel.filter(x => x !== id); else if (canAct(id)) A.sel.push(id); else toast('Esa unidad no puede moverse ahora'); calcReach(); render(); });
    needDraw = true;
  }
  function expandPanel() { $('#panel').classList.remove('min'); if (A.land) setDrawer(true); }
  function setDrawer(on) { $('#panel').classList.toggle('open', on); document.body.classList.toggle('pnl-open', on); const m = $('#actmenu'); if (m && on) m.classList.remove('on'); setTimeout(() => { needDraw = true; }, 240); }
  function buildActMenu() {
    const m = $('#actmenu'); if (!m) return; m.innerHTML = ''; const bar = $('#bar'); let head = '';
    [...bar.children].forEach(c => { if (c.tagName === 'BUTTON') { const b = el('button', 'amitem' + (c.classList.contains('pri') ? ' pri' : ''), c.innerHTML); b.disabled = c.disabled; b.onclick = () => { m.classList.remove('on'); c.click(); }; m.append(b); } else if (c.classList.contains('chip')) head = c.textContent; else if (c.classList.contains('sub')) head += (head ? ' · ' : '') + c.textContent; });
    if (head) { const hd = el('div', 'amhead', head); m.prepend(hd); } if (!m.querySelector('.amitem')) m.append(el('div', 'amhead', 'No hay acciones disponibles ahora'));
    const ab = $('#actBtn'); if (ab) ab.classList.toggle('pri', !!m.querySelector('.amitem.pri:not(:disabled)'));
  }
  const landMQ = window.matchMedia('(orientation:landscape) and (max-height:600px)');
  function applyLand() { A.land = landMQ.matches; document.body.classList.toggle('land', A.land); if (!A.land) { setDrawer(false); $('#actmenu').classList.remove('on'); } setTimeout(() => { resize(); if (S) render(); }, 60); }
  function targetHexes() {
    const set = new Set(); for (const id in S.u) { if (!mine(id) || !T.canAttackUnit(S, id)) continue; for (const n of T.NB[S.u[id].h]) if (S._occ[n].length && T.enemyAt(S, n, S.side)) set.add(n); if (T.shareChute(S, id)) set.add(S.u[id].h); } return [...set];
  }
  function hintText(hum) {
    if (S.over) return 'Partida terminada';
    if (S.setup && T.setup41(S)) return '<b>Despliegue inicial del ' + SIDE[T.setupSide(S)] + ' (3.3–3.4)</b>: toca una unidad y luego un hexágono verde. ' + (T.setupSide(S) === 'S' ? 'Las unidades de distrito van a cualquier hexágono de su distrito militar; las de ciudad no se mueven.' : 'Alemania, Polonia, Hungría o Rumanía («R» solo en Rumanía, finlandeses en Finlandia), nunca adyacente a una unidad soviética.');
    if (S.setup) return '<b>Despliegue inicial del ' + SIDE[T.setupSide(S)] + ' (27.1.1)</b>: toca una unidad y luego un hexágono verde para recolocarla. Los hexágonos rojos de la línea deben quedar ocupados o en tu ZC.';
    if (!hum) return A.busy ? 'Observa el mapa mientras juega el rival…' : 'Turno del rival';
    if (S.pend) return '<b style="color:#ff9628">Elige la casilla de retirada</b> de ' + (S.pend.sd === S.side ? 'tus unidades' : 'las unidades rivales') + ' (naranja) o pulsa «Automática»';
    if (S.pendDebt && A.placing === null) return (S.pendLeave ? '<b style="color:#ff9628">Elige ' + S.pendLeave.need + ' unidad(es) que abandonan el frente</b> (regla 20.9): elige en el panel' : '<b style="color:#ff9628">Debes eliminar ' + S.pendDebt + ' factores de combate</b> (regla 20.10.1): elige unidades en el panel');
    if (A.placing && A.rin === 2) return 'Toca un puerto (o costa del mar Negro, para invadir) en verde: transporte marítimo desde el RUFM';
    if (A.placing && A.rin) return 'Toca un hexágono verde del margen para que la unidad entre desde el RUFM';
    if (S.phase === 'move' && !A.placing && !A.sel.length && T.arrPending(S).length) return '<b style="color:#ff9628">Tienes ' + T.arrPending(S).length + ' refuerzo(s) por colocar</b>: pulsa «Refuerzos» y elige por dónde entran (20.2). Los que no coloques quedan en el RUFM.';
    if (S.phase === 'part') return A.placing ? 'Toca un hexágono verde para colocar los partisanos' : '<b>Recoloca los partisanos (19.4)</b>: elige uno en el panel y después pulsa «Terminar turno»';
    if (A.placing && A.pmode) return 'Toca un hexágono verde para colocar la unidad';
    if (A.placing) return A.chute ? 'Toca un hexágono verde para colocar los paracaidistas' : 'Toca una ciudad verde para colocar el reemplazo';
    if (A.plan) return 'Ajusta los atacantes y lanza el dado';
    if (S.phase === 'move') { const f = T.pendingForced(S).length; return A.sel.length ? 'Toca una casilla <b style="color:var(--ok)">verde</b> (a pie) o <b style="color:var(--rail)">azul</b> (ferrocarril) para mover' : 'Toca tus unidades para moverlas.' + (f ? ' <b style="color:var(--gold)">' + f + ' en contacto deben atacar</b>.' : '') + (S.imp === 1 ? ' Los ataques 10:1 se pueden resolver ya.' : ''); }
    const t = A.targets ? A.targets.length : 0; return t ? `Toca un objetivo <b style="color:var(--bad)">rojo</b> para atacar (${t} posibles)` : 'No hay más ataques posibles: termina los combates';
  }
  function renderCbTab(body) {
    let h = '<h3>Combate</h3>';
    if (!humanTurn()) h += '<p class="sub">Observando…</p>'; else if (S.phase === 'move') h += '<p class="sub">Primero termina el movimiento. Excepción: los ataques 10:1 (victoria automática) se pueden lanzar ahora tocando al defensor.</p>';
    else h += A.targets && A.targets.length ? `<p>Hay <b>${A.targets.length}</b> posibles objetivos (casillas rojas). Toca uno para planificar el ataque.</p>` : '<p class="sub">No hay combates disponibles.</p>';
    h += crtHtml(); body.innerHTML = h;
  }
  function crtHtml() {
    const cols = ['1:6', '1:4', '1:2', '1:1', '2:1', '3:1', '4:1', '5:1', '7:1']; const rows = [['AE', 'AE', 'AE', 'A1', 'A1', 'AR', 'C', 'EX', 'DR'], ['AE', 'AE', 'A1', 'A1', 'AR', 'C', 'EX', 'DR', 'D1'], ['AE', 'A1', 'AR', 'AR', 'C', 'EX', 'DR', 'D1', 'DE'], ['A1', 'AR', 'AR', 'C', 'EX', 'DR', 'D1', 'DE', 'DE'], ['AR', 'AR', 'C', 'EX', 'DR', 'D1', 'DE', 'DE', 'DS'], ['AR', 'C', 'EX', 'DR', 'D1', 'DE', 'DS', 'DS', 'DS']];
    return `<details><summary>Tabla de resultados del combate</summary><table class="crt"><tr><th></th>${cols.map(c => '<th>' + c + '</th>').join('')}</tr>${rows.map((r, i) => '<tr><th>' + (i + 1) + '</th>' + r.map(x => '<td>' + x + '</td>').join('') + '</tr>').join('')}</table><p class="sub">AE atacante eliminado · A1 pierde 1 unidad · AR atacante se retira · C contacto · EX intercambio · DR defensor se retira · D1 defensor pierde 1 · DE eliminado · DS se rinde. 10:1 = victoria automática. Los factores se redondean a favor del defensor; montaña, ciudad principal y río duplican al defensor.</p></details>`;
  }
  function renderHexTab(body) {
    const h = A.hex; let html = '';
    if (A.sel.length) { html += `<h3>Selección (${A.sel.length})</h3><div class="row" style="margin-bottom:8px"><button class="btn sm" id="selAll">Todas</button><button class="btn sm" id="selNone">Ninguna</button></div>`; A.sel.forEach(id => html += unitChip(id)); }
    if (h >= 0) {
      const hx = D.hexes[h]; const ctrl = S.ctrl[h] === 1 ? 'Eje' : S.ctrl[h] === 0 ? 'Nadie (en ZC de ambos, 17.2.1)' : 'Soviéticos';
      html += `<h3 style="margin-top:12px">${T.hexName(h)}</h3><dl class="kv"><dt>Terreno</dt><dd>${TERN[hx.t]}${hx.city ? ' · ' + (hx.city === 2 ? 'ciudad principal' : 'ciudad') : ''}${T.OIL[h] ? ' · yacimiento petrolífero' : ''}</dd><dt>Control</dt><dd>${ctrl}</dd><dt>Ferrocarril</dt><dd>${hx.t !== 4 && T.RAILN[h].length ? (S.axr[h] === 1 ? 'Convertido (Eje)' : 'Vía soviética') : '—'}</dd></dl>`;
      const ids = S._occ[h]; if (ids.length) { html += '<div class="lab">Unidades</div>'; ids.forEach(id => { if (!A.sel.includes(id)) html += unitChip(id, { noSel: 1 }); }); }
    }
    if (!A.sel.length && h < 0) html += '<h3>Casilla</h3><p class="sub">Toca el mapa: tus unidades para moverlas, las del rival para ver sus datos o atacarlas.</p>';
    if (A.sel.length === 1 && humanTurn()) { const id = A.sel[0]; if (T.canRufm(S, id)) html += '<button class="btn sm" id="toRufm">Enviar al RUFM (reserva)</button> '; if (T.canSeaRufm(S, id)) html += '<button class="btn sm" id="seaRufm">Por mar al RUFM</button> '; if (T.canExit(S, id)) html += '<button class="btn sm red" id="exitM">Salir por el margen enemigo</button> '; if (T.canStrat(S, id) || (S.u[id].stratReq && humanTurn())) html += `<button class="btn sm" id="stratB">${S.u[id].stratReq ? '☑' : '☐'} Movimiento estratégico (26.10)</button> `; if (T.evacPath(S, id)) html += '<button class="btn sm" id="evacB">Evacuar a los Urales (26.2)</button>'; if (S.fortC && S.fortC[id] && S.u[id].st === 'map') html += `<button class="btn sm" id="fortB">${S.fortWant && S.fortWant[id] ? '☑' : '☐'} Fortificar la ciudad al final del turno (26.9)</button> `; if (S.u[id].st === 'map' && T.gbSwapHexes(S, id).length) html += '<button class="btn sm" id="gbSwapB">Reemplazar un grupo de batalla (26.4.2)</button>'; }
    body.innerHTML = html; const fb = body.querySelector('#fortB'); if (fb) fb.onclick = () => askFn('Fortificación', 'Cambiar el estado de fortificación de <b>' + nmU(A.sel[0]) + '</b>.', () => { T.fortToggle(S, A.sel[0]); save(); render(); }); const gsb = body.querySelector('#gbSwapB'); if (gsb) gsb.onclick = () => { A.gbs = A.sel[0]; toast('Elige el hexágono verde con el grupo de batalla que sustituyes'); render(); }; const tr = body.querySelector('#toRufm'); if (tr) tr.onclick = () => { snap(); const id = A.sel[0]; if (T.toRufm(S, id)) { clearSel(); afterAction(); } }; const sr = body.querySelector('#seaRufm'); if (sr) sr.onclick = () => { snap(); const id = A.sel[0]; const r = T.sea(S, id, -1); if (r) { toast((r.ok ? '⚓ Al RUFM' : '💥 Transporte hundido') + ' (dado ' + r.die + ', hacía falta ≤ ' + r.lim + ')', 4000); clearSel(); afterAction(); } else A.undo.pop(); }; const sb2 = body.querySelector('#stratB'); if (sb2) sb2.onclick = () => { snap(); const id = A.sel[0]; if (T.setStrat(S, id, !S.u[id].stratReq)) { calcReach(); render(); } else A.undo.pop(); }; const ev2 = body.querySelector('#evacB'); if (ev2) ev2.onclick = () => { snap(); const id = A.sel[0]; if (T.evac(S, id)) { clearSel(); afterAction(); } else A.undo.pop(); }; const ex = body.querySelector('#exitM'); if (ex) ex.onclick = () => { snap(); const id = A.sel[0]; if (T.exitEnemy(S, id)) { clearSel(); afterAction(); } }; const a = body.querySelector('#selAll'); if (a) { a.onclick = () => { const own = S._occ[A.hex].filter(canAct); A.sel = [...new Set(A.sel.concat(own))]; calcReach(); render(); }; body.querySelector('#selNone').onclick = () => { clearSel(); render(); }; }
    body.querySelectorAll('.uchip:not([data-u])').forEach(n => n.onclick = null);
  }
  function evText(e) {
    const nm = e.id ? T.U(e.id).name : '', hn = x => T.hexName(x);
    return e.t === 'mv' ? `🚶 ${nm}: ${hn(e.a)} → ${hn(e.b)}` : e.t === 'rail' ? `🚂 ${nm}: ${hn(e.a)} → ${hn(e.b)}` : e.t === 'sea' ? `⚓ ${nm}: ${hn(e.a)} → ${hn(e.b)}` : e.t === 'ret' ? `↩ ${nm} se retira a ${hn(e.b)}` : e.t === 'att' ? `⚔ Ataque (${e.ids.length} unid.) a ${e.to.map(hn).join(' + ')}${e.r ? ' · ' + (e.odds >= 0 && e.odds !== undefined ? T.lvlName(e.odds) + ' · ' : '') + (e.die ? 'dado ' + e.die + ' · ' : '') + '<b>' + e.r + '</b>' : ''}` : e.t === 'kill' ? `✕ ${nm} ${e.rufm ? 'pasa al RUFM / Urales desde' : 'eliminado en'} ${hn(e.h)}` : `★ ${nm} llega a ${hn(e.h)}`;
  }
  function histAll() { const cur = (S.cur || []).filter(e => ['mv', 'rail', 'sea', 'att', 'ret', 'kill', 'arr'].includes(e.t)).map(e => Object.assign({}, e, { k: e.k || S.turn, sd: e.sd || S.side })); return (S.hist || []).concat(cur); }
  function evFocus(e) { A.focusEv = A.focusEv === e ? null : e; A.showLast = true; if (A.focusEv) { const t = e.t === 'att' ? e.to[0] : (e.b !== undefined ? e.b : e.h); if (t >= 0) centerOn(t, Math.max(A.view.z, .7)); } render(); needDraw = true; }
  function renderLog(body) {
    A.logView = A.logView || 'last';
    let h = `<div class="seg" id="lgView"><button data-v="last" class="${A.logView === 'last' ? 'on' : ''}">Último turno</button><button data-v="hist" class="${A.logView === 'hist' ? 'on' : ''}">Historial de acciones</button></div>`;
    if (A.logView === 'hist') {
      const all = histAll(), turns = [...new Set(all.map(e => e.k))].sort((a, b) => a - b); if (A.histTurn === undefined || (A.histTurn !== 0 && !turns.includes(A.histTurn))) A.histTurn = turns.length ? turns[turns.length - 1] : 0; A.histSide = A.histSide || 'all';
      h += `<div class="row" style="margin:8px 0;flex-wrap:wrap"><select id="hTurn" class="inp"><option value="0" ${A.histTurn === 0 ? 'selected' : ''}>Todos los turnos</option>${turns.slice().reverse().map(k => `<option value="${k}" ${A.histTurn === k ? 'selected' : ''}>${T.turnName(k)} · turno ${k}</option>`).join('')}</select><div class="seg" id="hSide" style="flex:1"><button data-v="all" class="${A.histSide === 'all' ? 'on' : ''}">Ambos</button><button data-v="A" class="${A.histSide === 'A' ? 'on' : ''}">Eje</button><button data-v="S" class="${A.histSide === 'S' ? 'on' : ''}">Soviéticos</button></div></div>`;
      const evs = all.filter(e => (A.histTurn === 0 || e.k === A.histTurn) && (A.histSide === 'all' || e.sd === A.histSide)); A._evs = evs;
      if (!evs.length) h += '<div class="sub">Sin acciones registradas todavía.</div>';
      const sum = { mv: 0, rail: 0, sea: 0, att: 0, ret: 0, kill: 0, arr: 0 }, per = {}; evs.forEach(e => { sum[e.t]++; (per[e.sd] = per[e.sd] || { mv: 0, att: 0, kill: 0 })[e.t === 'mv' || e.t === 'rail' || e.t === 'sea' ? 'mv' : e.t === 'att' ? 'att' : e.t === 'kill' ? 'kill' : 'x']++; });
      if (evs.length) h += `<div class="sub" style="margin:4px 0 8px">${sum.mv + sum.rail + sum.sea} movimientos (${sum.rail} por tren, ${sum.sea} por mar) · ${sum.att} ataques · ${sum.ret} retiradas · ${sum.kill} bajas · ${sum.arr} entradas</div>`;
      let lastK = null, lastS = null;
      evs.forEach((e, i) => { if (e.k !== lastK || e.sd !== lastS) { lastK = e.k; lastS = e.sd; const n = evs.filter(x => x.k === e.k && x.sd === e.sd).length; h += `<div class="lab" style="margin-top:8px">${T.turnName(e.k)} · ${SIDE[e.sd]} <span class="sub">(${n} acciones)</span></div>`; } h += `<div class="evi${A.focusEv === e ? ' on' : ''}" data-ev="${i}" style="padding:4px 6px;border-bottom:1px solid var(--line,#2b3139);cursor:pointer;font-size:13px">${evText(e)}</div>`; });
      body.innerHTML = h;
      body.querySelectorAll('#lgView button').forEach(b => b.onclick = () => { A.logView = b.dataset.v; render(); });
      const ht = body.querySelector('#hTurn'); if (ht) ht.onchange = () => { A.histTurn = +ht.value; render(); };
      body.querySelectorAll('#hSide button').forEach(b => b.onclick = () => { A.histSide = b.dataset.v; render(); });
      body.querySelectorAll('[data-ev]').forEach(n => n.onclick = () => evFocus(A._evs[+n.dataset.ev]));
      return;
    }
    h += '<h3>Diario de la partida</h3><div class="row" style="margin-bottom:8px"><button class="btn sm" id="repl">▶ Repetir último turno rival</button></div><div class="log">';
    const evs = (S.last || []).filter(e => ['mv', 'rail', 'sea', 'att', 'ret', 'kill', 'arr'].includes(e.t)); A._evs = evs;
    if (evs.length) {
      h = h.replace('<div class="log">', '') + `<div class="lab">Qué hizo ${SIDE[S.lastSide] || 'el rival'} (${evs.length} acciones · toca para ver en el mapa)</div><div class="evl">`;
      evs.forEach((e, i) => { h += `<div class="evi${A.focusEv === e ? ' on' : ''}" data-ev="${i}" style="padding:4px 6px;border-bottom:1px solid var(--line,#2b3139);cursor:pointer;font-size:13px">${evText(e)}</div>`; });
      h += '</div><div class="lab" style="margin-top:10px">Diario</div><div class="log">';
    }
    const items = S.log.slice(-160).reverse(); items.forEach(l => { h += `<div class="${l.s} ${l.t}"><span class="sub">T${l.k}${l.s}${l.i}</span> ${l.m}</div>`; }); h += '</div>'; body.innerHTML = h;
    body.querySelectorAll('#lgView button').forEach(b => b.onclick = () => { A.logView = b.dataset.v; render(); });
    body.querySelectorAll('[data-ev]').forEach(n => n.onclick = () => evFocus(A._evs[+n.dataset.ev]));
    const r = body.querySelector('#repl'); if (r) r.onclick = () => { A.showLast = true; A.anim = { t0: performance.now(), dur: 3500 * (ST.anim || 1) }; render(); needDraw = true; };
  }
  function renderInfo(body) {
    const sc = T.score(S), ob = T.objectives(S); let h = '<h3>Estado de la campaña</h3>';
    h += `<dl class="kv">${T.scenOf(S).name !== 'Campaña completa' ? '<dt>Escenario</dt><dd>' + T.scenOf(S).name + '</dd>' : ''}<dt>Turno</dt><dd>${T.turnName(S.turn)} (${S.turn}/${S.opts && S.opts.t1 ? S.opts.t1 : T.LASTTURN})</dd>${T.vp(S) ? '<dt>Puntos de victoria</dt><dd>' + (T.vp(S).net > 0 ? '+' : '') + T.vp(S).net + ' (el Eje necesita ' + (T.vp(S).goal > 0 ? '+' : '') + T.vp(S).goal + ')</dd>' : ''}<dt>Tiempo</dt><dd>${T.WXN[S.wx]}${S.wroll ? ' · dado ' + S.wroll.die : ''}</dd><dt>Ciudades/petróleo</dt><dd>Eje ${sc.A} · Soviéticos ${sc.S}</dd><dt>Bajas (factores)</dt><dd>Eje ${fmt(S.stats.A.lost)} · Sov. ${fmt(S.stats.S.lost)}</dd><dt>Aviación</dt><dd>${S.side === 'A' ? 'Stuka disponibles: ' + (S.air.A - S.airUsed) : 'Sturmovik disponibles: ' + (S.air.S - S.airUsed)}</dd><dt>Ferrocarril</dt><dd>${S.railUsed}/${T.railCap(S)} unidades este turno</dd></dl>`;
    if (ob.list.length) { h += `<div class="lab" style="margin-top:10px">Objetivos de desenlace repentino ${ob.year} (Eje)</div><div>`; ob.list.forEach(o => h += `<span class="tag ${o.ctrl === 1 ? 'ok' : 'bad'}" style="cursor:pointer" data-go="${o.i}">${T.hexName(o.i).replace(/ \(.*/, '')}</span>`); h += '</div>'; }
    { const scn = T.scenOf(S), vp = T.vp(S); h += `<div class="lab" style="margin-top:10px">Victoria</div>`; if (vp) h += `<p class="sub">${scn.name}: el Eje gana si al acabar el turno soviético de ${T.turnName(scn.t1)} suma ${vp.goal > 0 ? '+' : ''}${vp.goal} PV o más con la línea inicial punteada (ciudades principales y petróleo 2 PV, secundarias 1 PV: ciudades del Eje al este de la línea suman; ciudades soviéticas al oeste restan). Ahora: Eje ${vp.axis} · Soviéticos −${vp.sov}${vp.extra ? ' · especiales ' + (vp.extra > 0 ? '+' : '') + vp.extra : ''} = ${vp.net > 0 ? '+' : ''}${vp.net}.${scn.nosd ? ' Gana el Eje al instante si controla Moscú en 1941.' : (S.opts.scen === 'barb' ? ' Gana el Eje al instante si controla Moscú en 1941; valen además las victorias de campaña y por desenlace repentino.' : ' Valen además las victorias de campaña y por desenlace repentino.')}</p>`; else h += `<p class="sub">Soviéticos: capturar Berlín (E31). Eje: controlar Moscú tras eliminar a Stalin, o que los soviéticos no controlen Berlín al acabar MAY-JUN 1945.</p>`; }
    if (humanTurn() && S.phase === 'part') { h += '<div class="lab" style="margin-top:10px">Partisanos (19.4)</div><p class="sub">Puedes recolocar todos los partisanos que ya han entrado en juego. Toca uno y después un hexágono verde. Al acabar, pulsa «Terminar turno».</p>'; T.partList(S).forEach(id => { h += `<div class="uchip" data-pm="part:${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">${S.u[id].st === 'map' ? hn(S.u[id].h) : 'fuera del mapa'}</div></div>`; }); }
    if (humanTurn() && S.phase === 'move') { const al = T.arrPending(S); if (al.length) { h += '<div class="lab" style="margin-top:10px">Refuerzos por colocar (' + al.length + ')</div><p class="sub">Tú eliges por dónde entran (20.2, 20.5). Los que no coloques antes de acabar el movimiento quedan en el RUFM (20.1.1).</p>'; al.forEach(id => { h += `<div class="uchip" data-pm="arr:${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">Colocar</div></div>`; }); } }
    { const rl = T.rufmList(S, S.side); if (humanTurn() && rl.length) { h += '<div class="lab" style="margin-top:10px">Unidades fuera del mapa (RUFM)</div>'; rl.forEach(id => { h += `<div class="uchip" data-rin="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">Entrar</div></div><button class="btn sm" data-rsea="${id}" style="margin:-2px 0 6px">⚓ Por mar</button>`; }); } }
    // reemplazos
    if (humanTurn() && S.phase === 'move' && (S.imp === 1 || T.canStavka(S))) {
      if (S.side === 'A') { h += '<div class="lab" style="margin-top:10px">Reemplazos del Eje</div><p class="sub">Entran solos como refuerzos al inicio de MAY-JUN de 1942, 1943 y 1944 (regla 21): un Panzerkorps por yacimiento controlado, SS, Luftwaffe, CG, 3 cuerpos de infantería, 1 de montaña, 1 motorizado y 1 unidad por aliado menor.</p>'; } else {
      const rp = T.replaceable(S); h += `<div class="lab" style="margin-top:10px">Reemplazos (${S.side === 'A' ? 'unidades disponibles: ' + S.rpAvail : 'PR: ' + fmt(S.rpAvail)})</div>`;
      if (S.side === 'S' && S.imp === 1) h += `<label class="chk"><input type="checkbox" id="rbuy" ${A.rbuy ? 'checked' : ''}> Dejar el reemplazo directamente en el RUFM</label>`;
      if (T.opt(S, 'fort')) h += `<label class="chk"><input type="checkbox" id="fortkeep" ${S.fortKeep && S.fortKeep[S.side] ? '' : 'checked'}> En mi ciudad fortificada, perder una unidad en vez de retirarla con DR/AR (26.9)</label>`;
      if (S.side === 'S' && T.opt(S, 'bank')) h += `<label class="chk"><input type="checkbox" id="bankchk" ${S.bankSave ? 'checked' : ''}> Acumular los PR sin gastar (26.15)${S.bank ? ' · ya acumulados: ' + S.bank : ''}</label>`;
      if (S.side === 'S' && T.opt(S, 'rec') && S.turn >= 13) { const rl = T.recoverList(S); if (rl.length) { h += '<div class="lab" style="margin-top:8px">Recuperar unidades rendidas (26.12)</div>'; rl.forEach(id => { const ok = T.canRecover(S, id); h += `<div class="uchip" data-rec="${id}" style="grid-template-columns:48px 1fr auto;${ok ? '' : 'opacity:.5'}">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">−${T.U(id).cf} PR</div></div>`; }); } }
      if (S.side === 'S' && T.utPending(S).length) { h += '<div class="lab" style="margin-top:8px">Trabajadores que llegan como refuerzo (28.7)</div>'; T.utPending(S).forEach(id => { h += `<div class="uchip" data-utp="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">Al mapa</div></div><div class="uchip" data-uts="${id}" style="grid-template-columns:48px 1fr auto"><div></div><div class="sub">…o directo a Siberia (3 turnos sin producir)</div></div>`; }); }
      if (S.side === 'S' && T.opt(S, 'v286j') && S.turn >= 4) { const sm = T.sibSum(S), sl = Object.keys(S.u).filter(i => S.u[i].st === 'sib');
        h += `<div class="lab" style="margin-top:8px">Siberia (28.6) · factor enviado: ${sm}</div>`;
        if (S.sibMust) h += '<p class="sub" style="color:var(--bad)">Debes desviar a Siberia uno de los reemplazos de este turno (se paga con PR) antes de comprar otros, hasta sumar 40 de factor.</p>';
        if (T.sibCanSend(S)) T.sibAfford(S).forEach(id => { h += `<div class="uchip" data-sibs="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">Enviar a Siberia (−${T.U(id).cf} PR)</div></div>`; });
        if (T.sibCanReturn(S)) sl.forEach(id => { h += `<div class="uchip" data-sibr="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">Traer de vuelta</div></div>`; });
        else if (sl.length) h += '<p class="sub">' + sl.length + ' unidad(es) en Siberia' + (S.sib60 === undefined ? ' (podrás traerlas de vuelta al llegar a 60 de factor)' : '') + '.</p>'; }
      if (T.canStavka(S)) h += '<button class="btn sm" id="stavkaBtn">Reemplazar a la Stavka (1 PR, Moscú)</button>';
      if (!rp.length) h += '<p class="sub">No hay unidades eliminadas.</p>'; else rp.forEach(id => { const ok = T.canBuy(S, id) && T.replacementHexes(S, id).length; h += `<div class="uchip" data-buy="${id}" style="grid-template-columns:48px 1fr auto;${ok ? '' : 'opacity:.5'}">${unitChip(id, { noSel: 1 }).replace(/^<div class="uchip[^>]*>/, '').replace(/<\/div>$/, '')}<div class="sub">${S.side === 'S' ? '−' + T.U(id).cf + ' PR' : '−1'}</div></div>`; });
      }
    }
    if (humanTurn() && S.side === 'A' && S.phase === 'move' && T.opt(S, 'v286d')) {
      const pr = T.paraReserve(S).filter(id => T.paraHexes(S, id).length), off = Object.keys(S.u).filter(id => T.U(id).kind === 'para' && T.U(id).side === 'A' && S.u[id].st === 'map' && T.paraOffOK && T.paraOffOK(S, id));
      if (pr.length || off.length) h += '<div class="lab" style="margin-top:10px">Paracaidistas alemanes (28.6)</div><p class="sub">' + (S.wx === 'C' && S.imp === 1 ? 'Turno despejado: puedes lanzarlos a ≤8 hexágonos de un CG (no bosque ni montaña); no se mueven ese turno.' : 'Solo se lanzan en el primer impulso de un turno despejado.') + ' Pueden salir del mapa por el margen oeste y reutilizarse.</p>';
      pr.forEach(id => { h += `<div class="uchip" data-chute="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 })}</div>`; });
      off.forEach(id => { h += `<div class="uchip" data-poff="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 })}<span class="sub">Sacar del mapa</span></div>`; });
    }
    if (humanTurn() && S.side === 'S' && S.phase === 'move') {
      const pr = T.paraReserve(S).filter(id => T.paraHexes(S, id).length); if (pr.length) { h += `<div class="lab" style="margin-top:10px">Paracaidistas en reserva (${pr.length})</div><p class="sub">${S.wx === 'N' ? (S.imp === 1 ? 'Hay nieve: puedes lanzarlos a ≤8 hexágonos de la Stavka (no se mueven ese turno) o hacerlos entrar como refuerzo normal.' : 'Los lanzamientos solo se hacen en el primer impulso; pueden entrar como refuerzo normal.') : 'Entran como refuerzo normal: Moscú en el impulso en que llegan, después margen este. Los lanzamientos solo se permiten con nieve.'}</p>`; pr.forEach(id => { h += `<div class="uchip" data-chute="${id}" style="grid-template-columns:48px 1fr auto">${unitChip(id, { noSel: 1 })}</div>`; }); }
    }
    if (humanTurn() && T.akOK && T.akOK(S)) h += '<div class="lab" style="margin-top:10px">Alzamiento de Varsovia (28.5)</div><p class="sub">Puedes colocar el AK polaco en Varsovia (no cuenta para el apilamiento, siempre suministrado, no puede salir).</p><button class="btn sm" id="akBtn">Colocar el AK en Varsovia</button>';
    h += `<div class="lab" style="margin-top:12px">Opciones</div><div class="row"><button class="btn sm" id="oSup" aria-pressed="${!!A.showSup}">${A.showSup ? '☑' : '☐'} Marcar sin suministro</button><button class="btn sm" id="oSnd">${A.sound ? '🔊 Sonido' : '🔇 Silencio'}</button></div>`;
    h += crtHtml(); h += mvTable(); body.innerHTML = h;
    body.querySelectorAll('[data-go]').forEach(n => n.onclick = () => { centerOn(+n.dataset.go, .8); A.hex = +n.dataset.go; render(); });
    const rb = body.querySelector('#rbuy'); if (rb) rb.onchange = () => { A.rbuy = rb.checked; };
    const fk = body.querySelector('#fortkeep'); if (fk) fk.onchange = () => { S.fortKeep = S.fortKeep || {}; S.fortKeep[S.side] = fk.checked ? 0 : 1; save(); };
    const bk = body.querySelector('#bankchk'); if (bk) bk.onchange = () => { S.bankSave = bk.checked; save(); };
    body.querySelectorAll('[data-rec]').forEach(n => n.onclick = () => askFn('Recuperar unidad', 'Recuperar <b>' + nmU(n.dataset.rec) + '</b> pagando sus puntos de reemplazo.', () => { snap(); if (T.recover(S, n.dataset.rec)) afterAction(); else { A.undo.pop(); toast('No se puede recuperar (PR insuficientes o límite de Guardia/blindados)'); } }));
    const ab = body.querySelector('#akBtn'); if (ab) ab.onclick = () => askFn('Alzamiento de Varsovia', 'Colocar el AK polaco en Varsovia.', () => { snap(); if (T.akPlace(S)) afterAction(); else A.undo.pop(); });
    const sb = body.querySelector('#stavkaBtn'); if (sb) sb.onclick = () => askFn('Usar la Stavka', 'Activar la Stavka este turno.', () => { snap(); if (T.stavka(S)) afterAction(); });
    body.querySelectorAll('[data-rsea]').forEach(n => n.onclick = () => { const id = n.dataset.rsea; if (!T.rufmSea(S, id).size) { toast('Sin transporte marítimo disponible'); return; } clearSel(); A.placing = id; A.rin = 2; A.tab = 'hex'; render(); });
    body.querySelectorAll('[data-rin]').forEach(n => n.onclick = () => { const id = n.dataset.rin; if (!T.rufmHexes(S, id).length) { toast('Solo en tu fase de movimiento'); return; } clearSel(); A.placing = id; A.rin = 1; A.tab = 'hex'; render(); });
    body.querySelectorAll('[data-buy]').forEach(n => n.onclick = () => { const id = n.dataset.buy; if (!T.canBuy(S, id)) { toast('No tienes puntos de reemplazo suficientes o has agotado el límite de blindados/Guardia (22.5)'); return; } if (A.rbuy) { snap(); if (T.buyRufm(S, id)) afterAction(); return; } if (!T.replacementHexes(S, id).length) { toast('No hay ciudad válida'); return; } clearSel(); A.placing = id; A.tab = 'hex'; render(); });
    body.querySelectorAll('[data-poff]').forEach(n => n.onclick = () => { snap(); if (T.paraOff(S, n.dataset.poff)) { clearSel(); render(); } });
    body.querySelectorAll('[data-utp]').forEach(n => n.onclick = () => { snap(); if (T.utPlace(S, n.dataset.utp)) render(); });
    body.querySelectorAll('[data-uts]').forEach(n => n.onclick = () => { snap(); if (T.utToSiberia(S, n.dataset.uts)) render(); });
    body.querySelectorAll('[data-sibs]').forEach(n => n.onclick = () => { snap(); if (T.sibSend(S, n.dataset.sibs)) render(); });
    body.querySelectorAll('[data-sibr]').forEach(n => n.onclick = () => { const id = n.dataset.sibr; if (!T.sibRetHexes(S, id).length) { toast('No hay ciudad válida para que vuelva como reemplazo'); return; } clearSel(); A.placing = id; A.pmode = 'sibret'; A.tab = 'hex'; render(); });
    body.querySelectorAll('[data-pm]').forEach(n => n.onclick = () => { const [m, id] = n.dataset.pm.split(':'); clearSel(); A.placing = id; A.pmode = m; if (!pmHexes().length) { A.placing = null; A.pmode = null; toast('No hay hexágonos válidos'); return; } A.tab = 'hex'; { const hs = pmHexes(); try { centerOn(hs[hs.length >> 1], Math.min(A.view.z, .45)); } catch (e) { } } render(); });
    body.querySelectorAll('[data-chute]').forEach(n => n.onclick = () => { const id = n.dataset.chute; if (!T.paraHexes(S, id).length) { toast('No hay hexágonos válidos'); return; } clearSel(); A.placing = id; A.chute = 1; A.tab = 'hex'; render(); });
    $('#oSup').onclick = () => { A.showSup = !A.showSup; render(); }; $('#oSnd').onclick = () => { A.sound = !A.sound; LS.set('trc.sound', A.sound); render(); };
  }
  function mvTable() { return `<details><summary>Tabla de movimiento</summary><table class="crt"><tr><th>Tiempo</th><th>1.º impulso</th><th>2.º Pz/Mot alemán</th><th>2.º otras</th></tr><tr><td>Despejado</td><td>Completo</td><td>4</td><td>2</td></tr><tr><td>Embarrado</td><td>4</td><td>2</td><td>2</td></tr><tr><td>Lodazal</td><td>2</td><td>0</td><td>0</td></tr><tr><td>Nieve</td><td>½</td><td>1</td><td>1</td></tr></table><p class="sub">Infantería de ambos bandos y unidades soviéticas no de la Guardia no mueven en el 2.º impulso. Bosque, montaña y pantano obligan a detenerse (infantería no en bosque). Las ZC enemigas detienen el movimiento.</p></details>`; }
  function nextUnit() {
    const ids = Object.keys(S.u).filter(id => mine(id) && canAct(id) && T.U(id).kind !== 'hq'); if (!ids.length) { toast('No quedan unidades por mover'); return; }
    A.nu = ((A.nu || 0) + 1) % ids.length; const id = ids[A.nu]; A.sel = S._occ[S.u[id].h].filter(canAct); A.hex = S.u[id].h; centerOn(A.hex, Math.max(A.view.z, .5)); calcReach(); A.tab = 'hex'; render();
  }
  function nextFight() { const t = targetHexes(); if (!t.length) { toast('No hay más combates posibles'); return; } A.nf = ((A.nf || 0) + 1) % t.length; centerOn(t[A.nf], Math.max(A.view.z, .5)); openPlan(t[A.nf]); }

  // ---------------------------------------------------------------- modales

  // ===== Galería con TODAS las imágenes originales del módulo VASSAL =====
  let GAL = null;
  const GCAT = [['Cartas y tablas', /^(Chart_|CP_|Scenario_|TRC5_PAC|TRC5_Lvov|Splash)/], ['Marcadores', /^(Markers_|Layer_|Arrow|D6|Icon_)/], ['Alemania', /^GE-/], ['Unión Soviética', /^(SU-|SS-)/], ['Aliados del Eje', /^(RU-|HU-|IT-|FN-|BU-|PO-|YU-|LW-|UK-)/]];
  async function showGallery(cat, big) {
    if (!GAL) { try { GAL = await (await fetch('vassal.json')).json(); } catch (e) { toast('No se pudo cargar la galería'); return; } }
    const lab = n => n.replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ');
    if (big) {
      openModal(`<div class="row" style="justify-content:space-between"><h2 style="margin:0;font-size:16px">${lab(big[0])}</h2><button class="btn sm" id="gBack">← Galería</button></div><div class="rimg" style="margin-top:10px"><img id="gImg" alt="${lab(big[0])}" src="vassal/${big[1]}"></div><div class="sub" style="margin-top:6px">Toca la imagen para ampliar o reducir.</div>`, true);
      $('#gImg').onclick = e => e.target.parentNode.classList.toggle('z'); $('#gBack').onclick = () => showGallery(cat); return;
    }
    const used = new Set(), groups = GCAT.map(([t, re]) => { const l = GAL.filter(([o]) => re.test(o)); l.forEach(x => used.add(x[1])); return [t, l]; });
    const rest = GAL.filter(x => !used.has(x[1])); if (rest.length) groups.push(['Otros', rest]);
    const open = cat || groups[0][0];
    openModal(`<h2>Galería VASSAL</h2><div class="sub">${GAL.length} imágenes originales del módulo (más el mapa de la partida).</div>` + groups.map(([t, l]) => `<details class="gg" ${t === open ? 'open' : ''} data-t="${t}"><summary>${t}&nbsp;<span class="sub">(${l.length})</span></summary><div class="ggrid">${l.map(([o, f]) => `<button class="gth" data-f="${f}" title="${lab(o)}"><img loading="lazy" alt="${lab(o)}" src="vassal/${f}"><span>${lab(o)}</span></button>`).join('')}</div></details>`).join('') + '<div class="row" style="margin-top:12px"><button class="btn" id="gClose">Cerrar</button></div>', true);
    const m = $('#mcard'); m.querySelectorAll('.gth').forEach(b => b.onclick = () => { const f = b.dataset.f, it = GAL.find(x => x[1] === f); showGallery(b.closest('details').dataset.t, it); });
    $('#gClose').onclick = closeModal;
  }
  function openModal(html, closable) { $('#mcard').innerHTML = html; $('#modal').classList.add('on'); A.modalClosable = !!closable; const h2 = $('#mcard').querySelector('h1,h2'); $('#modal').setAttribute('aria-label', h2 ? h2.textContent : 'Ventana'); const f = $('#mcard').querySelector('button, input, select, textarea'); if (f) setTimeout(() => { try { f.focus({ preventScroll: true }); } catch (e) { } }, 30); }
  function closeModal() { $('#modal').classList.remove('on'); }
  const OPTS = [['hist', '26.3 Tiempo histórico', 'tabla fija de meteorología en vez de tirar el dado'], ['nav', '26.7 Restricciones navales', 'sin invasiones con nieve · Eje 1 / URSS 2 · solo infantería'], ['nat', '26.6 Restricciones nacionales', 'finlandeses hasta la fila H · italianos, húngaros y rumanos no al norte de la L · sin apilar minorías distintas · 2 unidades a Helsinki'], ['ss', '26.1 Reconstrucción de las SS', 'reemplazo alemán adicional por cada unidad SS viva'], ['evac', '26.2 Evacuación de la industria', 'la URSS evacúa una UT por turno a los Urales (ferrocarril)'], ['strat', '26.10 Movimiento estratégico', 'movimiento doble lejos del enemigo (1.er impulso)'], ['rec', '26.12 Recuperación soviética', 'desde 1943, gastar PR para recuperar unidades rendidas'], ['bomb', '26.13 Bombardeo de artillería soviética', '+3 niveles de ratio (1 vez en 1943, 2 por año después)'], ['bank', '26.15 Acumular reemplazos', 'la URSS puede guardar PR sin gastar'], ['fort', '26.9 Ciudades fortificadas', 'hasta 4 ciudades principales por bando; combate voluntario y pérdida de una unidad en vez de retirarse'], ['hung', '26.11 Neutralidad húngara', 'nadie despliega ni entra en Hungría en el 1.er impulso de MAY-JUN 1941'], ['lead', '26.16 Líderes móviles', 'Hitler y Stalin 1-8: ferrocarril en el 1.er impulso y MF 8 en el 2.º'], ['gb', '26.4 Grupos de batalla', 'desde 1942, los defensores alemanes y soviéticos de la Guardia eliminados (IN, D1, DE) dejan un GB si logra retirarse'], ['arty', '26.5 Artillería', 'cuerpos de artillería: +1 nivel de ratio por unidad atacante (máx. +3 con aire); se eliminan si se retiran'], ['wopt', '26.14 Trabajadores opcionales', 'con puja positiva, parte de los PR extra llega como trabajadores adicionales'], ['lvov', '26.17 Montañas de Lvov', 'T24, T25 y U24 pasan a campo abierto'], ['v282', '28.2 Despliegue histórico revisado', 'montañas de Lvov a campo abierto y el Eje no entra en Rumanía por ferrocarril en el 1.er turno'], ['v283', '28.3 Hitler prohíbe toda retirada', 'desde NOV-DIC 1941 el Eje debe mantener controlados los hexágonos más orientales que ocupaba al empezar su turno'], ['v284', '28.4 Unidades adicionales', 'Flakkorps, cuerpos y ejércitos extra de ambos bandos, 38 Panzerkorps, CG OKH y Vístula, ejércitos de la Guardia 8/10/11 y XII SS (con 28.4.4)'], ['v286s', '28.6 Reacción soviética', 'refuerzos soviéticos de 1941 llegan un turno antes (Ejército Siberiano)'], ['v286j', '28.6 Maniobra japonesa', 'desde NOV-DIC 1941 la URSS envía reemplazos a Siberia (40 CF mínimo; con 60 vuelven de uno en uno)'], ['v286d', '28.6 Diversión mediterránea', 'empieza en MAR-ABR 1941 (turno 0); Arcángel x2. En desarrollo: paracaidistas alemanes y neutralidad de Rumanía/Hungría'], ['v286i', '28.6 Claudicación italiana', 'sin italianos · DAK llega en JUL 1941 · dos Panzerkorps salen en MAY-JUN 1942 · PR soviéticos extra por puertos del mar Negro (no combinable con Túnez)'], ['v286t', '28.6 Túnez', 'NOV-DIC 1942: sin italianos · HG en ENE 1943 · las SS se retiran en MAY 1943 · blindado extra en 1943'], ['v286r', '28.6 Redoblar esfuerzos en el este', 'SEP-OCT 1944: vuelven los Panzerkorps retirados y hay reemplazos del Eje en NOV-DIC 1944'], ['v287','28.7 Fichas políticas','una ficha soviética al azar: sin purgas (ejércitos apilan 3) o camiones (MF +1) , sin sorpresa (Stalin) o Finlandia neutral · Eje: OKH invierno, bombarderos pesados o Yugoslavia'],['v287', '28.7 Fichas políticas', 'ficha soviética al azar: sin purgas (ejércitos apilan 3) o camiones (MF +1)'], ['v285', '28.5 Alzamiento de Varsovia', 'unidad polaca AK 2-0 que la URSS puede colocar en Varsovia desde el turno 14']];
  function showSetup() {
    const c = { step: 1, type: 'ai', human: 'A', level: 'medium', scen: 'full', bid: 0, o: {}, tut: !LS.get('trc.tutdone', false) };
    const draw = () => {
      openModal(`<h2>La Campaña de Rusia</h2><div class="sub">1941 – 1945 · campaña y escenarios del libro</div>
      <div class="wzs" aria-label="Paso ${c.step} de 2"><i class="${c.step === 1 ? 'on' : 'done'}"></i><i class="${c.step === 2 ? 'on' : ''}"></i><span>Paso ${c.step} de 2 · ${c.step === 1 ? 'Partida' : 'Escenario'}</span></div>
      <div class="wz1" ${c.step === 2 ? 'hidden' : ''}><div class="lab">Modo de juego</div><div class="seg" id="sMode"><button data-v="ai" class="${c.type === 'ai' ? 'on' : ''}">Contra la IA<small>un jugador</small></button><button data-v="local" class="${c.type === 'local' ? 'on' : ''}">2 jugadores<small>mismo dispositivo</small></button><button data-v="code" class="${c.type === 'code' ? 'on' : ''}">2 jugadores por código<small>cada uno en su móvil, por turnos</small></button><button data-v="rtc" class="${c.type === 'rtc' ? 'on' : ''}">2 jugadores en directo<small>conexión directa entre móviles · tiempo real</small></button></div>${c.type === 'rtc' && !rtcSupported() ? '<p class="sub" style="color:var(--bad)">Este navegador o entorno no permite la conexión directa (WebRTC).</p>' : ''}
      ${c.type !== 'local' ? `<div class="lab">Tu bando</div><div class="seg" id="sSide"><button data-v="A" class="${c.human === 'A' ? 'on' : ''}">Eje<small>Alemania y aliados · atacan primero</small></button><button data-v="S" class="${c.human === 'S' ? 'on' : ''}">Soviéticos<small>Ejército Rojo · defienden y contraatacan</small></button></div>` : ''}
      ${c.type === 'ai' ? `<div class="lab">Nivel de la IA</div><div class="seg" id="sLv"><button data-v="easy" class="${c.level === 'easy' ? 'on' : ''}">Fácil<small>comete errores, evita riesgos</small></button><button data-v="medium" class="${c.level === 'medium' ? 'on' : ''}">Medio<small>táctica sólida</small></button><button data-v="hard" class="${c.level === 'hard' ? 'on' : ''}">Difícil<small>autoaprendizaje activo</small></button></div>` : ''}
      <div class="row" style="margin-top:8px"><button class="btn pri grow" id="sNext">Siguiente: escenario ▸</button></div>
      <div class="row" style="margin-top:8px"><button class="btn sm" id="sLoad">Cargar código de partida</button><button class="btn sm" id="sJoin">🔗 Unirme a una partida en directo</button></div></div>
      <div class="wz2" ${c.step === 1 ? 'hidden' : ''}><div class="lab">Escenario</div><div class="seg" id="sScen">${Object.keys(T.SC).map(k => { const x = T.SC[k]; const sub = { full: '25 turnos · 1941-1945', estalla: '5 turnos · MAY-JUN 1941 → ENE-FEB 1942 · gana el Eje con ≥ −1 PV', barb: '10 turnos · MAY-JUN 1941 → NOV-DIC 1942 · gana el Eje con ≥ +4 PV', fb: '8 turnos · MAY-JUN 1942 → JUL-AGO 1943 · gana el Eje con ≥ +4 PV · despliegue sobre la línea del libro', zit: '6 turnos · MAY-JUN 1943 → MAR-ABR 1944 · gana el Eje con ≥ −6 PV', bag: '7 turnos · MAY-JUN 1944 → MAY-JUN 1945 · victoria de campaña' }[k]; return `<button data-v="${k}" class="${c.scen === k ? 'on' : ''}">${x.name}<small>${sub}</small></button>`; }).join('')}</div>
      <div class="lab">Puja por el bando (26.8)</div><div class="row"><input id="sBid" type="number" value="${c.bid || 0}" style="width:90px;padding:8px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg)"><span class="sub">PR soviéticos extra repartidos por turno (negativo = se restan al final). 0 = sin puja.</span></div>
      <details style="margin-top:8px"><summary>Reglas opcionales (capítulo 26)</summary><div style="display:grid;gap:4px;margin-top:6px">${OPTS.map(([k, n, d]) => `<label class="chk" style="align-items:flex-start"><input type="checkbox" data-opt="${k}" ${c.o[k] ? 'checked' : ''}> <span><b>${n}</b><br><span class="sub">${d}</span></span></label>`).join('')}</div><p class="sub">Todas las reglas opcionales del capítulo 26 están implementadas (con las salvedades indicadas en la ayuda).</p></details>
      <div class="row" style="margin-top:6px"><button class="btn" id="sPrev">◂ Atrás</button><button class="btn pri grow" id="sGo">Empezar partida</button><button class="btn" id="sHelp">Cómo se juega</button></div></div>`, false);
      $('#sMode').onclick = e => { const b = e.target.closest('button'); if (b) { c.type = b.dataset.v; draw(); } };
      const s1 = $('#sSide'); if (s1) s1.onclick = e => { const b = e.target.closest('button'); if (b) { c.human = b.dataset.v; draw(); } };
      const s2 = $('#sLv'); if (s2) s2.onclick = e => { const b = e.target.closest('button'); if (b) { c.level = b.dataset.v; draw(); } };
      $('#sScen').onclick = e => { const b = e.target.closest('button'); if (b) { c.scen = b.dataset.v; draw(); } };
      $('#sBid').onchange = e => { c.bid = parseInt(e.target.value) || 0; };
      document.querySelectorAll('[data-opt]').forEach(n => n.onchange = () => { c.o[n.dataset.opt] = n.checked ? 1 : 0; });
      $('#sNext').onclick = () => { c.step = 2; draw(); const m = $('#mcard'); if (m) m.scrollTop = 0; }; $('#sPrev').onclick = () => { c.step = 1; draw(); }; $('#sGo').onclick = () => { closeModal(); startGame(c); }; $('#sHelp').onclick = () => showHelp(0, showSetup); if ($('#sJoin')) $('#sJoin').onclick = showRtcJoin; $('#sLoad').onclick = () => showLoad(showSetup);
    }; draw();
  }
  function startGame(c) {
    if (c.type !== 'rtc') rtcClose(); A.nseq = 0; A.cfg = c; learn(false); A.pos = null; A.slides = {}; A.fan = null;
    S = T.newGame({ seed: (Math.random() * 1e9) | 0, scen: c.scen, o: Object.assign({}, c.o), bid: c.bid | 0, man: c.type === 'ai' ? { [c.human]: 1 } : { A: 1, S: 1 } }); A.mode = { type: c.type, human: c.type === 'local' ? 'A' : c.human, level: c.level }; A.mySide = A.mode.human; { const sc = T.SC[c.scen] || {}; if (sc.deploy || T.setup41(S)) { const ord = (T.setup41(S) || sc.first === 'S') ? ['S', 'A'] : ['A', 'S']; T.beginSetup(S, c.type === 'local' ? ord : ord.filter(x => x === A.mode.human)); } } A.undo = []; clearSel(); A.hex = -1; A.showLast = true; A.sumFor = null; A.needCurtain = false; A.learned = null; try { const pf = profFor(); if (pf) { AI.profDecay(pf); profSave(); } } catch (e) { }
    if (A.mode.type === 'ai') ensureCand(T.other(A.mode.human), A.mode.level);
    try { if (A.mode.type !== 'local' && window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { }
    frontVer = -1; lastSideSeen = S.side; lastTurnSeen = S.turn; fitFront(); A.tab = 'hex'; save(); render();
    if (c.type === 'rtc') { showRtcHost(); return; }
    if (c.tut || !LS.get('trc.tutdone', false)) { showHelp(0, () => { LS.set('trc.tutdone', true); startTour(driver); }); } else driver();
  }
  function openMenu(first) {
    const sv = S && !S.over;
    openModal(`<h2>${first ? 'Partida en curso' : 'Menú'}</h2>${S ? `<div class="sub">${T.turnName(S.turn)} · turno del ${SIDE[S.side]} · ${A.mode.type === 'ai' ? 'vs IA ' + { easy: 'fácil', medium: 'media', hard: 'difícil' }[A.mode.level] : A.mode.type === 'local' ? '2 jugadores (local)' : '2 jugadores por código'}</div>` : ''}
    <div class="mgrp"><div class="lab">Partida</div>${sv ? '<button class="btn pri" id="mCont">▶ Continuar</button>' : ''}<div class="mgrid"><button class="btn" id="mNew">⚔ Nueva partida</button><button class="btn" id="mSlots">💾 Guardar / cargar</button>${S ? '<button class="btn" id="mCode">📋 Copiar código</button>' : ''}<button class="btn" id="mLoad">🔗 Cargar código</button><button class="btn" id="mHome">🏠 Inicio</button></div></div>
    <div class="mgrp"><div class="lab">Ayuda</div><div class="mgrid"><button class="btn" id="mRules">📚 Reglamento y ayudas (PDF)</button><button class="btn" id="mHelp">❓ Cómo se juega</button><button class="btn" id="mPrac">🎓 Tutorial práctico</button><button class="btn" id="mTour">🧭 Visita guiada</button></div></div>
    <div class="mgrp"><div class="lab">Ajustes</div><div class="mgrid"><button class="btn" id="mConf">✔ Confirmar acciones: <b>${ST.confirm ? 'Sí' : 'No'}</b></button><button class="btn" id="mSet">⚙ Ajustes</button><button class="btn" id="mFull">⛶ Pantalla completa</button><button class="btn" id="mInst">📱 Instalar como app</button></div></div>
    <div class="mgrp"><div class="lab">Más</div><div class="mgrid"><button class="btn" id="mWin">🎯 % de victoria</button><button class="btn" id="mGal">🖼 Galería VASSAL</button><button class="btn" id="mTrain">🧠 Entrenar la IA</button></div></div></div>`, true);
    const g = i => $(i); if (g('#mGal')) g('#mGal').onclick = () => showGallery(); if (g('#mCont')) g('#mCont').onclick = () => { closeModal(); driver(); }; g('#mNew').onclick = () => { closeModal(); showSetup(); }; if (g('#mCode')) g('#mCode').onclick = () => showCodeOut(true); g('#mSlots').onclick = showSlots; g('#mHome').onclick = showHome; g('#mConf').onclick = () => { ST.confirm = !ST.confirm; saveST(); toast(ST.confirm ? 'Confirmación activada: verás un resumen antes de cada acción' : 'Confirmación desactivada'); openMenu(); }; g('#mRules').onclick = () => { closeModal(); showRules(); }; g('#mWin').onclick = () => showWinRates(openMenu); g('#mPrac').onclick = startPractice; g('#mTour').onclick = () => startTour(); g('#mSet').onclick = () => showSettings(openMenu); g('#mLoad').onclick = () => showLoad(openMenu); g('#mHelp').onclick = () => showHelp(0, openMenu); g('#mTrain').onclick = showTrain; g('#mFull').onclick = () => { closeModal(); try { (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen).call(document.documentElement).catch(() => toast('Tu navegador no permite pantalla completa aquí')); } catch (e) { toast('Pantalla completa no disponible'); } }; g('#mInst').onclick = showInstall;
  }
  // ---------------------------------------------------------------- FAQ contextual: reglas que se aplican a la acción actual
  function faqContext(key) {
    const ax = S.side === 'A', ctx = { title: 'Fase actual', why: '', secs: [], ch: null };
    const phaseMove = S.phase === 'move';
    if (key === 'endmove') return { title: 'Terminar el movimiento', why: 'Al terminar el movimiento pasas a la fase de combate: las unidades en ZC enemiga deben atacar.', secs: ['7.2', '12.1', '12.4', '13.1'] };
    if (key === 'endcombat') return { title: 'Terminar los combates', why: 'Se cierra la fase de combate. Los ataques obligatorios pendientes se resuelven.', secs: ['12.1', '12.4', '13.1', '16.1'] };
    if (S.setup) return { title: 'Despliegue inicial', why: 'Colocas tus unidades en el mapa según su lugar de despliegue.', secs: [], ch: 3 };
    if (S.pend) return { title: 'Retirada', why: 'Elige el hexágono al que se retira la unidad.', secs: ['13.4', '13.5', '13.6', '13.7'] };
    if (A.placing) {
      if (A.chute) return { title: 'Lanzar paracaidistas', why: 'Eliges el hexágono de aterrizaje del cuerpo.', secs: ['18.1', '18.2', '18.3', '18.4'] };
      if (A.rin === 2) return { title: 'Transporte marítimo desde el RUFM', why: 'Salida por mar de una unidad del RUFM.', secs: ['10.1', '10.3', '10.4', '10.6'] };
      if (A.rin) return { title: 'Entrada desde el RUFM', why: 'La unidad entra en el mapa desde el recuadro de unidades fuera del mapa.', secs: ['20.1', '20.2', '20.3'] };
      return { title: ax ? 'Colocar reemplazos del Eje' : 'Colocar reemplazos soviéticos', why: 'Eliges el hexágono donde entra la unidad.', secs: ax ? ['21.1', '21.3', '21.4'] : ['22.5', '22.6'] };
    }
    if (A.plan) {
      const P = A.plan, secs = ['12.1', '12.2', '12.3', '12.4', '13.1', '13.2', '13.3', '14.1', '14.2'];
      if (P.air) secs.push('15.1', '15.2', ax ? '15.5' : '15.7');
      secs.push('16.1'); return { title: 'Atacar', why: 'Atacas con las unidades seleccionadas al hexágono defensor. Después se tira el dado.', secs };
    }
    if (phaseMove && A.sel.length) {
      const secs = ['5.2', '5.3', '5.4', '6.1', '7.2', '8.2', '8.3'], per = A.reach ? A.reach.per : {}; let rail = false, sea = false; A.sel.forEach(id => { const p = per[id]; if (p && p.r && p.r.size) rail = true; if (p && p.s && p.s.size) sea = true; });
      if (rail) secs.push('9.1', '9.3'); if (sea) secs.push('10.1', '10.3'); return { title: 'Mover unidades', why: 'Mueves las unidades seleccionadas a un hexágono resaltado.', secs };
    }
    if (phaseMove) return { title: 'Fase de movimiento', why: 'Selecciona una unidad tuya para ver a dónde puede ir.', secs: ['5.2', '5.4', '6.1', '7.1', '7.2'] };
    return { title: 'Fase de combate', why: 'Elige un hexágono enemigo en contacto para preparar un ataque.', secs: ['12.1', '12.4', '12.5', '13.1', '13.2', '16.1'] };
  }
  function ruleBlock(R, num) {
    const p0 = R.sec[num]; if (!p0) return null; let pi = p0 - 1, i = R.pages[pi].x.findIndex(t => t.startsWith(num + ' ')); if (i < 0) return null; const out = [R.pages[pi].x[i]]; let n = 0;
    for (;;) { i++; if (i >= R.pages[pi].x.length) { pi++; i = 0; if (pi >= R.pages.length || pi > 35) break; } const t = R.pages[pi].x[i]; if (t === undefined) break; const m = t.match(/^(\d{1,2}(?:\.\d{1,2}){1,3})\s/); if (m && !(m[1] + '.').startsWith(num + '.')) break; if (/^\d{1,2}\.\s+[A-ZÁÉÍÓÚ]{4}/.test(t)) break; out.push(t); if (++n > 12) break; }
    return { page: p0, paras: out };
  }
  async function showFaq(key, back) {
    if (!S) return; const ctx = faqContext(key); openModal('<h2>❓ Reglas aplicables</h2><p class="sub">Cargando…</p>', true);
    let R; try { R = await loadRules(); } catch (e) { openModal('<h2>❓ Reglas aplicables</h2><p>No se pudo cargar el reglamento.</p><div class="row"><button class="btn pri" id="fqOk">Cerrar</button></div>', true); $('#fqOk').onclick = closeModal; return; }
    const esc3 = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let h = `<h2>❓ ${esc3(ctx.title)}</h2><p class="sub">${esc3(ctx.why)}</p><div class="faq">`, n = 0;
    ctx.secs.forEach(num => { const b = ruleBlock(R, num); if (!b) return; n++; const title = b.paras[0].replace(/^\d{1,2}(?:\.\d{1,2}){1,3}\s+/, ''), head = title.length > 70 ? title.slice(0, 67) + '…' : title; h += `<details${n === 1 ? ' open' : ''}><summary><b>${num}</b> · ${esc3(head)} <span class="sub">pág. ${b.page}</span></summary>${b.paras.map(t => '<p>' + esc3(t).replace(/^(\d{1,2}(?:\.\d{1,2}){1,3})\b/, '<b>$1</b>') + '</p>').join('')}<button class="btn sm" data-fqp="${b.page}" data-fqs="${num}">📖 Ver en el reglamento</button></details>`; });
    if (ctx.ch) { const t = R.toc.find(x => x.n === ctx.ch); h += `<div class="gcard"><div class="grow"><b>Capítulo ${ctx.ch}. ${t.t}</b><div class="sub">Pág. ${t.p}</div></div><button class="btn sm pri" data-fqp="${t.p}">📖 Abrir</button></div>`; }
    if (!n && !ctx.ch) h += '<p class="sub">No hay reglas específicas para este momento.</p>';
    h += `</div><p class="sub" style="margin-top:8px">Texto del reglamento (reconocimiento óptico; puede tener erratas). El resumen se elige según lo que tienes seleccionado ahora.</p><div class="row" style="margin-top:10px"><button class="btn" id="fqAll">📖 Reglamento completo</button><button class="btn pri" id="fqOk">Cerrar</button></div>`;
    openModal(h, true); if (back) $('#fqOk').textContent = 'Volver'; $('#fqOk').onclick = back || closeModal; $('#fqAll').onclick = () => { closeModal(); showRules(); };
    document.querySelectorAll('[data-fqp]').forEach(b => b.onclick = () => { closeModal(); showRules(+b.dataset.fqp, ''); });
  }
  // ---------------------------------------------------------------- reglamento consultable
  async function loadRules() { if (A.rules) return A.rules; const r = await fetch('rules.json'); A.rules = await r.json(); const nz = t => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); A.rules.pages.forEach(pg => { pg.n = pg.x.map(nz); }); A.rules.nz = nz; return A.rules; }
  async function showRules(page, q) { return showDocs('reglamento', page, q); }

  // ===== Visor de documentos PDF (reglamento, ayudas, instrucciones del módulo) con desplegable y buscador =====
  const DOCS = [
    { id: 'reglamento', t: '📖 Reglamento (PDF original, 43 págs.)', f: 'docs/reglamento.pdf' },
    { id: 'ayudas', t: '📊 Hojas de ayuda: CRT, terreno, clima, movimiento, mar, aire', f: 'docs/ayudas.pdf' },
    { id: 'modulo', t: '🧩 Instrucciones del módulo VASSAL', f: 'docs/modulo.pdf' }
  ];
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(); if (A._pdfP) return A._pdfP;
    return A._pdfP = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'docs/pdf.min.js'; s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'docs/pdf.worker.min.js'; ok(); }; s.onerror = () => { A._pdfP = null; ko(new Error('pdf.js')); }; document.head.append(s); });
  }
  const nzd = t => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  async function docOpen(id) {
    A.docs = A.docs || {}; if (A.docs[id]) return A.docs[id]; const d = DOCS.find(x => x.id === id);
    const pdf = await window.pdfjsLib.getDocument({ url: d.f }).promise; const o = A.docs[id] = { pdf, n: pdf.numPages, tx: null }; return o;
  }
  async function docText(o) { // texto de todas las páginas (para el buscador)
    if (o.tx) return o.tx; const tx = []; for (let i = 1; i <= o.n; i++) { const pg = await o.pdf.getPage(i), c = await pg.getTextContent(); tx.push(c.items.map(x => x.str).join(' ').replace(/\s+/g, ' ')); } return o.tx = tx;
  }
  async function showDocs(id, pageArg, q) {
    let ov = $('#rules'); if (!ov) { ov = document.createElement('div'); ov.id = 'rules'; document.body.append(ov); }
    const st = A.dst = Object.assign({ id: 'reglamento', p: 1, q: '', z: 1 }, A.dst || {}); if (id) { st.id = id; st.p = 1; st.q = ''; } if (pageArg) st.p = pageArg; if (q !== undefined) st.q = q;
    ov.innerHTML = '<div class="rhead"><b>📚 Documentos</b></div><div class="rbody"><p class="sub" style="padding:16px">Cargando…</p></div>'; ov.classList.add('on');
    try { await loadPdfJs(); } catch (e) { return showRulesOld(pageArg, q); }
    const esc2 = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    ov.innerHTML = `<div class="rhead"><button class="btn sm" id="dClose" aria-label="Cerrar documentos">✕</button><select id="dSel" class="inp grow" aria-label="Documento">${DOCS.map(d => `<option value="${d.id}" ${d.id === st.id ? 'selected' : ''}>${d.t}</option>`).join('')}</select></div>
    <div class="rhead"><input id="dQ" class="inp grow" type="search" placeholder="Buscar palabra en este documento" value="${esc2(st.q)}" aria-label="Buscar palabra"><button class="btn sm" id="dAll" title="Buscar en todos los documentos">Todos</button></div>
    <div class="rtools"><button class="btn sm" id="dPrev" aria-label="Página anterior">◀</button><span id="dPg" class="sub grow" style="text-align:center"></span><button class="btn sm" id="dNext" aria-label="Página siguiente">▶</button><button class="btn sm" id="dZm" aria-label="Alejar">−</button><button class="btn sm" id="dZp" aria-label="Acercar">+</button></div>
    <div class="rbody" id="dBody" style="padding:6px"></div>`;
    $('#dClose').onclick = closeRules; $('#dSel').onchange = e => { st.id = e.target.value; st.p = 1; st.q = ''; st.z = 1; showDocs(); };
    const body = $('#dBody'); let o; try { o = await docOpen(st.id); } catch (e) { body.innerHTML = '<p style="padding:16px">No se pudo abrir el PDF.</p>'; return; }
    const matches = async (qq, ids) => { const out = []; const nq = nzd(qq); for (const id2 of ids) { const o2 = await docOpen(id2), tx = await docText(o2); tx.forEach((t, i) => { const n = nzd(t); let k = n.indexOf(nq), c = 0; while (k >= 0 && c < 3) { const a = Math.max(0, k - 60); out.push({ id: id2, p: i + 1, s: (a ? '… ' : '') + t.slice(a, k + nq.length + 90) }); k = n.indexOf(nq, k + nq.length); c++; } }); } return out; };
    let tok = 0;
    const draw = async () => {
      const my = ++tok; st.p = Math.max(1, Math.min(o.n, st.p)); $('#dPg').textContent = 'Página ' + st.p + ' / ' + o.n;
      const pg = await o.pdf.getPage(st.p), w0 = body.clientWidth - 12, v1 = pg.getViewport({ scale: 1 }), sc = (w0 / v1.width) * st.z, dpr = Math.min(2.5, window.devicePixelRatio || 1), vp = pg.getViewport({ scale: sc });
      if (my !== tok) return; body.innerHTML = `<div id="dWrap" style="position:relative;margin:0 auto;width:${vp.width}px;height:${vp.height}px;background:#fff"><canvas id="dCv" style="width:${vp.width}px;height:${vp.height}px"></canvas><div id="dHl" style="position:absolute;inset:0;pointer-events:none"></div></div>`;
      const cv = $('#dCv'); cv.width = vp.width * dpr; cv.height = vp.height * dpr; await pg.render({ canvasContext: cv.getContext('2d'), viewport: pg.getViewport({ scale: sc * dpr }) }).promise;
      if (my !== tok) return; const qq = st.q.trim(); if (qq.length >= 2) { const nq = nzd(qq), c = await pg.getTextContent(), hl = $('#dHl'); let first = null; c.items.forEach(it => { if (!nzd(it.str).includes(nq)) return; const m = window.pdfjsLib.Util.transform(vp.transform, it.transform), h = Math.hypot(m[2], m[3]) || 12, w = it.width * sc, d = document.createElement('div'); d.style.cssText = `position:absolute;left:${m[4]}px;top:${m[5] - h}px;width:${w}px;height:${h * 1.15}px;background:rgba(255,200,0,.42);border-radius:2px`; hl.append(d); if (!first) first = d; }); if (first) body.scrollTop = Math.max(0, first.offsetTop - body.clientHeight / 3); }
    };
    const results = async () => {
      const qq = st.q.trim(); if (qq.length < 2) { draw(); return; } const my = ++tok; body.innerHTML = '<p class="sub" style="padding:12px">Buscando…</p>';
      const r = await matches(qq, st.all ? DOCS.map(d => d.id) : [st.id]); if (my !== tok) return; const nm = id2 => (DOCS.find(x => x.id === id2) || {}).t || '';
      body.innerHTML = `<div class="sub" style="margin:4px 2px 8px">${r.length} resultado(s) para «${esc2(qq)}»${st.all ? ' en todos los documentos' : ''}. Toca uno para abrir la página.${r.length ? '' : ' Si el término está en una lámina, prueba otra palabra.'}</div>` + r.slice(0, 120).map((x, i) => `<div class="rres" data-i="${i}"><span class="sub">${st.all ? esc2(nm(x.id).replace(/^\S+\s/, '').slice(0, 28)) + ' · ' : ''}pág. ${x.p}</span><div>${esc2(x.s)}</div></div>`).join('');
      body.querySelectorAll('.rres').forEach(n => n.onclick = async () => { const x = r[+n.dataset.i]; if (x.id !== st.id) { st.id = x.id; st.p = x.p; showDocs(); return; } st.p = x.p; draw(); });
    };
    const qi = $('#dQ'); qi.oninput = () => { st.q = qi.value; st.all = false; clearTimeout(A._dt); A._dt = setTimeout(() => results(), 350); };
    qi.onsearch = () => { results(); }; $('#dAll').onclick = () => { st.all = true; results(); };
    $('#dPrev').onclick = () => { st.p--; draw(); }; $('#dNext').onclick = () => { st.p++; draw(); }; $('#dZp').onclick = () => { st.z = Math.min(4, st.z * 1.3); draw(); }; $('#dZm').onclick = () => { st.z = Math.max(0.6, st.z / 1.3); draw(); };
    draw();
  }
  async function showRulesOld(page, q) {
    let ov = $('#rules'); if (!ov) { ov = document.createElement('div'); ov.id = 'rules'; document.body.append(ov); }
    ov.innerHTML = '<div class="rhead"><b>📖 Reglamento</b></div><div class="rbody"><p class="sub" style="padding:16px">Cargando…</p></div>'; ov.classList.add('on');
    let R; try { R = await loadRules(); } catch (e) { ov.innerHTML = '<div class="rhead"><b>📖 Reglamento</b><button class="btn sm" id="rClose">✕</button></div><div class="rbody"><p style="padding:16px">No se pudo cargar el reglamento (rules.json).</p></div>'; $('#rClose').onclick = closeRules; return; }
    const st = A.rst = Object.assign({ p: 5, q: '', img: false, zoom: false }, A.rst || {}); if (page) st.p = page; if (q !== undefined) st.q = q;
    const nz = R.nz, esc2 = x => x.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const hl = (txt, qq) => { let h = esc2(txt); if (qq && qq.length > 1) { const re = new RegExp('(' + nz(qq).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'); const n = nz(txt); let out = '', last = 0, m; const raw = txt; while ((m = re.exec(n))) { out += esc2(raw.slice(last, m.index)) + '<mark>' + esc2(raw.slice(m.index, m.index + m[0].length)) + '</mark>'; last = m.index + m[0].length; if (m[0].length === 0) re.lastIndex++; } h = out + esc2(raw.slice(last)); } return h.replace(/\b(\d{1,2}(?:\.\d{1,2}){1,3})\b(?![^<]*>)/g, (m0, n) => R.sec[n] ? `<a class="rref" data-sec="${n}">${n}</a>` : m0); };
    const draw = () => {
      const q = st.q.trim(), tocOpts = R.toc.map(t => `<option value="${t.p}" ${st.p >= t.p && (R.toc.filter(x => x.p <= st.p).pop() === t) ? 'selected' : ''}>${t.n ? t.n + '. ' : ''}${t.t} · pág. ${t.p}</option>`).join('');
      let body = '';
      if (q.length >= 2) {
        const direct = R.sec[q.replace(/,/g, '.')]; const nq = nz(q), res = []; R.pages.forEach(pg => pg.n.forEach((t, i) => { if (t.includes(nq)) res.push({ p: pg.p, i }); }));
        body += (direct ? `<div class="gcard cur"><div class="grow"><b>Regla ${q}</b><div class="sub">Está en la página ${direct}</div></div><button class="btn sm pri" data-go="${direct}">Ir</button></div>` : '') + `<div class="sub" style="margin:6px 2px">${res.length} resultado(s)${res.length > 80 ? ' (se muestran 80)' : ''}</div>`;
        res.slice(0, 80).forEach(r => { const t = R.pages[r.p - 1].x[r.i], k = nz(t).indexOf(nq), a = Math.max(0, k - 70), snip = (a ? '… ' : '') + t.slice(a, k + nq.length + 110) + (k + nq.length + 110 < t.length ? ' …' : ''); body += `<div class="rres" data-go="${r.p}"><span class="sub">pág. ${r.p}</span><div>${hl(snip, q)}</div></div>`; });
      } else if (st.img) {
        body = `<div class="rimg${st.zoom ? ' z' : ''}"><img id="rImg" alt="Página ${st.p} del reglamento (original escaneado)" src="rules/p-${String(st.p).padStart(2, '0')}.jpg"></div><div class="sub" style="text-align:center;padding:4px">Toca la imagen para ${st.zoom ? 'reducir' : 'ampliar'}</div>`;
      } else {
        const pg = R.pages[st.p - 1]; body = `<div class="rpage"><div class="sub">Página ${st.p} de ${R.pages.length}</div>${pg.x.length ? pg.x.map(t => `<p>${hl(t, st.hl || '')}</p>`).join('') : '<p class="sub">Esta página es una lámina (mapa, tablas o ilustración). Usa «Ver original».</p>'}<div class="sub" style="margin-top:14px">El texto procede de un reconocimiento óptico del reglamento y puede contener erratas: ante la duda, consulta la imagen original.</div></div>`;
      }
      ov.innerHTML = `<div class="rhead"><button class="btn sm" id="rClose" aria-label="Cerrar el reglamento">✕</button><b>📖 Reglamento</b><input id="rQ" class="inp grow" type="search" placeholder="Buscar (p. ej. suministro, 14.1.1)" value="${esc2(st.q)}" aria-label="Buscar en el reglamento"></div>
      <div class="rtools"><select id="rToc" class="inp grow" aria-label="Capítulo">${tocOpts}</select><button class="btn sm" id="rPrev" aria-label="Página anterior">◀</button><button class="btn sm" id="rNext" aria-label="Página siguiente">▶</button><button class="btn sm${st.img ? ' pri' : ''}" id="rImgB">${st.img ? 'Texto' : 'Ver original'}</button></div><div class="rbody" id="rBody">${body}</div>`;
      $('#rClose').onclick = closeRules; const qi = $('#rQ'); qi.oninput = () => { st.q = qi.value; const pos = qi.selectionStart; clearTimeout(A._rt); A._rt = setTimeout(() => { draw(); const n = $('#rQ'); n.focus(); n.setSelectionRange(pos, pos); }, 220); };
      $('#rToc').onchange = e => { st.p = +e.target.value; st.q = ''; st.hl = ''; draw(); }; const go = d => { st.p = Math.max(1, Math.min(R.pages.length, st.p + d)); st.q = ''; st.hl = ''; draw(); $('#rBody').scrollTop = 0; }; $('#rPrev').onclick = () => go(-1); $('#rNext').onclick = () => go(1); $('#rImgB').onclick = () => { st.img = !st.img; st.zoom = false; draw(); };
      ov.querySelectorAll('[data-go]').forEach(n => n.onclick = () => { st.p = +n.dataset.go; const hold = st.q; st.q = ''; st.hl = hold; draw(); }); ov.querySelectorAll('.rref').forEach(n => n.onclick = () => { st.p = R.sec[n.dataset.sec]; st.q = ''; st.hl = n.dataset.sec; draw(); $('#rBody').scrollTop = 0; });
      const im = $('#rImg'); if (im) im.onclick = () => { st.zoom = !st.zoom; draw(); };
    };
    draw();
  }
  function closeRules() { const ov = $('#rules'); if (ov) ov.classList.remove('on'); }
  // ---------------------------------------------------------------- tutorial guiado sobre la interfaz
  function startTour(done) {
    const L = () => A.land;
    const steps = [
      ['#tname', 'Turno y clima', 'Cada turno son dos meses y a cada bando le tocan dos impulsos. El clima (despejado, lluvia, barro o nieve) cambia el movimiento y el combate.'],
      ['#stage', 'El mapa', 'Arrastra para desplazarte y pellizca (o rueda) para acercar. Toca una ficha tuya para seleccionarla: se marcan en verde las casillas a las que llega a pie y en azul las de ferrocarril. Toca una casilla marcada para mover.'],
      ['#stage', 'Doble toque', 'Doble toque sobre un hexágono: despliega todas las fichas que hay en él para elegir cuáles mover. Doble toque sobre una ficha: la muestra ampliada con todos sus datos.'],
      ['#zoomcol', 'Zoom y vistas', 'Acerca, aleja, mira todo el mapa o vuelve al frente con estos botones.'],
      ['#bUnits', 'Mapa limpio', 'Oculta todas las fichas para ver el mapa sin estorbos; púlsalo otra vez y vuelven a su sitio.'],
      ['#bLast', 'Acciones del rival', 'Tras el turno del rival, el mapa ilumina sus movimientos, ataques y bajas. Aquí los muestras u ocultas.'],
      [() => L() ? '#actBtn' : '#bar', 'Acciones', L() ? 'El desplegable Acciones reúne lo que puedes hacer ahora: deshacer, siguiente unidad y terminar la fase.' : 'Aquí tienes las acciones del momento: cancelar, deshacer, pasar a la siguiente unidad y terminar la fase.'],
      [() => L() ? '#pnlBtn' : '#panel', 'Panel de información', 'Casilla (unidades y terreno), Combate (preparar ataques), Diario (historial de acciones de cada bando) y Estado (suministros, refuerzos y reglas opcionales).'],
      ['#bMenu', 'Menú', 'Guarda la partida, cambia los ajustes, consulta cómo se juega o vuelve a la pantalla de inicio.']
    ];
    const blk = document.createElement('div'); blk.style.cssText = 'position:fixed;inset:0;z-index:64'; document.body.append(blk); const hole = document.createElement('div'); hole.id = 'tourhole'; document.body.append(hole); const co = $('#coach'); let i = 0;
    const end = () => { blk.remove(); hole.remove(); co.style.display = 'none'; window.removeEventListener('resize', place); if (done) done(); };
    function place() {
      const [sel, t, d] = steps[i]; const q = typeof sel === 'function' ? sel() : sel; const el0 = document.querySelector(q); if (!el0) { i++; if (i >= steps.length) end(); else place(); return; }
      if (L() && document.body.classList.contains('pnl-open') === false && q === '#pnlBtn') { } const r = el0.getBoundingClientRect(), pad = 6;
      Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + 2 * pad + 'px', height: r.height + 2 * pad + 'px' });
      co.innerHTML = `<b>${t}</b><div style="margin:6px 0 10px">${d}</div><div class="row"><span class="sub" style="color:#555">${i + 1}/${steps.length}</span><span class="grow"></span><button class="btn sm" id="tkSkip">Saltar</button><button class="btn sm pri" id="tkNext">${i === steps.length - 1 ? 'Empezar' : 'Siguiente'}</button></div>`;
      co.style.display = 'block'; const cw = co.offsetWidth, ch = co.offsetHeight, vw = innerWidth, vh = innerHeight; let x = r.left + r.width / 2 - cw / 2, y = r.bottom + 14; if (y + ch > vh - 8) y = r.top - ch - 14; if (y < 8) y = Math.max(8, vh / 2 - ch / 2); x = Math.max(8, Math.min(vw - cw - 8, x)); co.style.left = x + 'px'; co.style.top = y + 'px';
      $('#tkSkip').onclick = end; $('#tkNext').onclick = () => { i++; if (i >= steps.length) end(); else place(); };
    }
    window.addEventListener('resize', place); closeModal(); place();
  }
  // ---------------------------------------------------------------- tutorial práctico sobre el mapa
  window.__A = A;
  function startPractice() {
    if (A.mode && A.mode.type === 'rtc' && S && !S.over) { toast('Sal de la partida en directo antes de hacer el tutorial'); return; }
    closeModal(); closeRules();
    const prev = S ? { S, mode: A.mode, mySide: A.mySide, gameId: A.gameId } : null;
    A.practice = { prev, i: -1, P: {}, hid: 0 };
    S = T.newGame({ seed: 20241, scen: 'barb', o: {}, bid: 0 });
    A.mode = { type: 'ai', human: 'A', level: 'easy' }; A.mySide = 'A'; A.gameId = null; A.undo = []; clearSel(); A.hex = -1; A.fan = null; A.pos = null; A.slides = {}; A.hideUnits = false; A.showLast = false; A.needCurtain = false; A.sumFor = null;
    ensureCand('S', 'easy'); frontVer = -1; lastSideSeen = S.side; lastTurnSeen = S.turn; fitFront(); A.tab = 'hex'; render();
    let ring = $('#pring'); if (!ring) { ring = document.createElement('div'); ring.id = 'pring'; document.body.append(ring); } ring.style.display = 'none';
    A.practice.tick = setInterval(practiceTick, 250); practiceGo(0);
  }
  function pracTargets() {
    let best = null, bs = -1;
    for (const id of Object.keys(S.u)) {
      const q = S.u[id], u = T.U(id); if (q.st !== 'map' || u.side !== 'A' || ['hq', 'leader', 'worker', 'partisan'].includes(u.kind) || !canAct(id) || T.adjEnemies(S, id).length) continue;
      const rw = T.reach(S, id); let n = 0, tgt = null, td = 1e9;
      rw.forEach((e, h) => { if (h === q.h || e.noEnd || S._occ[h].length) return; n++; const d = T.nearestEnemy(S, h, 'A'); if (d >= 2 && d < td) { td = d; tgt = h; } });
      if (tgt !== null && n > bs && n >= 3) { bs = n; best = { id, h0: q.h, tgt }; }
    }
    let stack = null; for (let h = 0; h < S._occ.length; h++) if (S._occ[h].length >= 2 && S._occ[h].every(x => T.U(x).side === 'A')) { stack = h; break; }
    if (stack === null) for (let h = 0; h < S._occ.length; h++) if (S._occ[h].length >= 2) { stack = h; break; }
    return { tu: best, stack };
  }
  function practiceGo(i) {
    const p = A.practice; if (!p) return; const P = p.P;
    if (i === 6) Object.assign(P, pracAtk());
    while (PSTEPS[i] && PSTEPS[i].skip && PSTEPS[i].skip(P)) i++;
    p.i = i; A._card = false; p.hid = 0; p.adv = 0;
    if (i === 1 || i === 2 || i === 3) Object.assign(P, pracTargets());
    if (i === 1 && P.tu) centerOn(P.tu.h0, Math.max(A.view.z, 0.7));
    if (i === 3 && P.stack !== null) centerOn(P.stack, Math.max(A.view.z, 0.7));
    if (i === 6 && P.at) centerOn(P.at.h0, Math.max(A.view.z, 0.7));
    if (i === 9 && P.at) centerOn(P.at.eh, Math.max(A.view.z, 0.7));
    if (PSTEPS[i] && PSTEPS[i].t === 'Lanza el dado') P.cur0 = S.cur.length;
    practiceDraw();
  }
  function pracAtk() { // pareja (ficha, casilla vacía junto al enemigo, casilla enemiga) con el defensor más débil
    let best = null, bd = 1e9;
    for (const id of Object.keys(S.u)) {
      const q = S.u[id], u = T.U(id); if (q.st !== 'map' || u.side !== 'A' || ['hq', 'leader', 'worker', 'partisan'].includes(u.kind) || !canAct(id) || u.cf < 3) continue;
      const rw = T.reach(S, id);
      rw.forEach((e, h) => { if (h === q.h || e.noEnd || S._occ[h].length) return; if (T.NB[h].filter(n => S._occ[n].length && T.enemyAt(S, n, 'A')).length !== 1) return; for (const n of T.NB[h]) { if (!S._occ[n].length || !T.enemyAt(S, n, 'A')) continue; let d = 0; for (const x of S._occ[n]) d += T.U(x).cf; d = d * 10 - u.cf; if (d < bd) { bd = d; best = { id, h0: q.h, h, eh: n }; } } });
    }
    return { at: best };
  }
  const noAtk = P => !P.at;
  const endRing = () => A.land ? '#actBtn' : '#bar .btn.pri';
  const PSTEPS = [
    { t: 'Tutorial práctico', d: 'Vas a jugar unos minutos con el <b>Eje</b> en <i>Operación Barbarossa</i> contra una IA fácil, tocando el mapa de verdad: mover, desplegar, atacar. Es una partida de prueba: no toca tus partidas guardadas. Sigue los círculos amarillos.', btn: 'Empezar' },
    { t: 'Selecciona una ficha', d: 'Toca la ficha del círculo. En verde se marcan las casillas a las que llega andando; en azul, las de ferrocarril.', ring: P => P.tu && P.tu.h0, ok: P => P.tu && A.sel.includes(P.tu.id) },
    { t: 'Muévela', d: 'Toca la casilla verde del círculo para mover la ficha hasta allí.', ring: P => P.tu && P.tu.tgt, ok: P => P.tu && S.u[P.tu.id].h !== P.tu.h0 },
    { t: 'Despliega una casilla', d: '<b>Doble toque</b> en la casilla del círculo: se abren todas las fichas que hay en ella para elegir cuáles mover.', ring: P => P.stack, ok: () => A.fan != null },
    { t: 'Ficha ampliada', d: '<b>Doble toque</b> sobre una de las fichas desplegadas para verla ampliada con todos sus datos. Después ciérrala con «Aceptar».', rect: () => A.fan != null && A.fanRects && A.fanRects[0], ok: () => A._card && !$('#modal').classList.contains('on') },
    { t: 'Mapa sin fichas', d: 'Pulsa el botón del círculo para ocultar todas las fichas y vuelve a pulsarlo para recuperarlas.', ringEl: () => '#bUnits', ok: (P, p) => { if (A.hideUnits) p.hid = 1; return p.hid === 1 && !A.hideUnits; } },
    { t: 'Prepara un ataque: elige atacante', d: 'Para atacar hay que estar junto al enemigo. Toca la ficha del círculo: es una de tus unidades más fuertes y puede llegar a una casilla pegada a una unidad soviética.', ring: P => P.at && P.at.h0, ok: P => P.at && A.sel.includes(P.at.id), skip: noAtk },
    { t: 'Acércate al enemigo', d: 'Toca la casilla verde del círculo. Al entrar junto al enemigo la ficha queda en su <b>zona de control</b> (no podrá seguir avanzando este impulso).', ring: P => P.at && P.at.h, ok: P => P.at && S.u[P.at.id].h === P.at.h, skip: noAtk },
    { t: 'Termina el movimiento', d: () => A.land ? 'Abre el desplegable <b>Acciones</b> y elige «Fin del movimiento». Pasarás a la fase de combate.' : 'Pulsa el botón de fin del movimiento. Pasarás a la fase de combate.', ringEl: endRing, ok: () => S.phase !== 'move' || S.side !== 'A' },
    { t: 'Elige el defensor', d: 'En la fase de combate se ataca tocando el hexágono enemigo. Toca la casilla del círculo: se abre la pestaña <b>Combate</b> con las unidades que pueden atacar y las probabilidades.', ring: P => P.at && P.at.eh, ok: (P) => { if (A.plan) P.sawPlan = 1; return !!A.plan; }, skip: noAtk },
    { t: 'Lanza el dado', d: () => 'Revisa la ratio de fuerzas y las probabilidades del panel' + (A.land ? ' (se abre con el botón de panel)' : '') + '. Cuando quieras, pulsa <b>Lanzar dado</b>. Si lo prefieres, puedes cancelar un ataque que te parezca malo.', ringEl: () => '#goAtk', ok: (P) => S.cur.length > (P.cur0 || 0) && !$('#modal').classList.contains('on'), skip: noAtk },
    { t: 'Termina el combate', d: () => A.land ? 'Abre <b>Acciones</b> y elige terminar los combates; después juega la IA.' : 'Pulsa el botón del círculo para terminar los combates; después juega la IA.', ringEl: endRing, ok: () => S.phase === 'move' || S.side !== 'A' },
    { t: '¡Listo!', d: 'Ya sabes lo esencial: seleccionar, mover, desplegar, ver fichas, ocultar el mapa, atacar y cerrar fases. Para dudas puntuales usa «❓ Reglas» antes de cada acción y el reglamento del menú.', btn: 'Salir', btn2: 'Seguir practicando' }
  ];
  function practiceDraw() {
    const p = A.practice; if (!p) return; const st = PSTEPS[p.i], co = $('#coach'); if (!st) return;
    co.innerHTML = `<b>${p.i > 0 && p.i < PSTEPS.length - 1 ? p.i + ' · ' : ''}${st.t}</b><div style="margin:6px 0 10px">${typeof st.d === 'function' ? st.d() : st.d}</div><div class="row"><span class="sub" style="color:#555">${p.i + 1}/${PSTEPS.length}</span><span class="grow"></span>${st.btn2 ? `<button class="btn sm" id="pcKeep">${st.btn2}</button>` : '<button class="btn sm" id="pcQuit">Salir</button>'}${st.btn ? `<button class="btn sm pri" id="pcBtn">${st.btn}</button>` : ''}</div>`;
    co.style.display = 'block';
    if ($('#pcQuit')) $('#pcQuit').onclick = practiceExit; if ($('#pcKeep')) $('#pcKeep').onclick = () => { clearInterval(p.tick); $('#pring').style.display = 'none'; co.style.display = 'none'; A.practice.free = true; toast('Sigues en la partida de prueba. Menú → Pantalla de inicio para salir.'); };
    if ($('#pcBtn')) $('#pcBtn').onclick = () => { if (st.btn === 'Salir') practiceExit(); else practiceGo(p.i + 1); };
    practiceTick(true);
  }
  function practiceTick(force) {
    const p = A.practice; if (!p || p.free) return; const st = PSTEPS[p.i], P = p.P; if (!st) return;
    const ring = $('#pring'), co = $('#coach'); let rr = null;
    if (st.ring) { const h = st.ring(P); if (h !== null && h !== undefined && h >= 0) { const hx = D.hexes[h], r = cv.getBoundingClientRect(); rr = { x: r.left + A.view.x + hx.x * A.view.z, y: r.top + A.view.y + hx.y * A.view.z, d: A.R * 2.2 * A.view.z }; } }
    else if (st.rect) { const fr = st.rect(); if (fr) { const r = cv.getBoundingClientRect(); rr = { x: r.left + A.view.x + (fr.x + fr.w / 2) * A.view.z, y: r.top + A.view.y + (fr.y + fr.h / 2) * A.view.z, d: Math.max(fr.w, fr.h) * A.view.z * 1.15 }; } }
    else if (st.ringEl) { const el = document.querySelector(st.ringEl()); if (el) { const r = el.getBoundingClientRect(); rr = { x: r.left + r.width / 2, y: r.top + r.height / 2, d: Math.max(r.width, r.height) + 14 }; } }
    if (rr && rr.x > -50 && rr.y > -50 && rr.x < innerWidth + 50 && rr.y < innerHeight + 50) { const d = Math.max(36, rr.d); Object.assign(ring.style, { display: 'block', left: rr.x - d / 2 + 'px', top: rr.y - d / 2 + 'px', width: d + 'px', height: d + 'px' }); } else ring.style.display = 'none';
    const cw = co.offsetWidth, ch = co.offsetHeight, yb = Math.max(8, innerHeight - ch - 84), xc = Math.max(8, (innerWidth - cw) / 2), xr = Math.max(8, innerWidth - cw - 8); const cands = [[xc, 64], [xc, yb], [8, 64], [xr, 64], [8, yb], [xr, yb]]; let pick = cands[0]; for (const c of cands) { if (!rr || c[0] + cw < rr.x - rr.d / 2 - 12 || c[0] > rr.x + rr.d / 2 + 12 || c[1] + ch < rr.y - rr.d / 2 - 12 || c[1] > rr.y + rr.d / 2 + 12) { pick = c; break; } } co.style.left = pick[0] + 'px'; co.style.top = pick[1] + 'px';
    if (st.ok && !st.btn) { let ok = false; try { ok = !!st.ok(P, p); } catch (e) { } if (ok && !p.adv) { p.adv = 1; setTimeout(() => { if (A.practice === p) { p.adv = 0; practiceGo(p.i + 1); } }, 450); } }
  }
  function practiceExit() {
    const p = A.practice; if (!p) return; clearInterval(p.tick); const r = $('#pring'); if (r) r.remove(); $('#coach').style.display = 'none'; A.practice = null; A._card = false;
    closeModal(); clearSel(); A.fan = null; A.pos = null; A.slides = {}; A.hideUnits = false;
    if (p.prev) { S = p.prev.S; A.mode = p.prev.mode; A.mySide = p.prev.mySide; A.gameId = p.prev.gameId; } else { S = null; A.mode = null; }
    frontVer = -1; fitFront(); needDraw = true; if (S) render(); showHome();
  }
  // ---------------------------------------------------------------- % de victoria por escenario, bando y dificultad (simulación IA contra IA)
  const WINRATE = {"n":30,"sc":{"bag":{"easy":[30,0],"medium":[30,0],"hard":[30,0]},"barb":{"easy":[1,29],"medium":[1,29],"hard":[1,29]},"estalla":{"easy":[0,30],"medium":[2,28],"hard":[1,29]},"fb":{"easy":[7,23],"medium":[21,9],"hard":[23,7]},"full":{"easy":[2,28],"medium":[17,13],"hard":[6,24]},"zit":{"easy":[30,0],"medium":[16,14],"hard":[6,24]}}};
  function showWinRates(back) {
    const W = WINRATE, LV = [['easy', 'Fácil'], ['medium', 'Media'], ['hard', 'Difícil']];
    let h = '<div class="home"><h1 style="font-size:22px">🎯 % de victoria</h1><div class="sub" style="margin-bottom:10px">Resultados de partidas simuladas de la IA contra sí misma al mismo nivel en cada escenario (' + W.n + ' partidas por casilla), sin reglas opcionales ni puja. Muestran el equilibrio entre bandos y la dificultad de cada escenario contra la IA; una persona puede jugar mejor o peor que ella.</div>';
    h += '<div class="row" style="gap:14px;margin-bottom:8px"><span><i style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#3f5a4b;vertical-align:-2px"></i> Eje</span><span><i style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#7c2f22;vertical-align:-2px"></i> Soviéticos</span></div>';
    for (const k of Object.keys(T.SC)) {
      const r = W.sc[k]; if (!r) continue; h += `<div style="margin:12px 0 4px"><b style="font-family:var(--head);letter-spacing:.06em;text-transform:uppercase">${T.SC[k].name}</b></div>`;
      for (const [lv, nm] of LV) {
        const c = r[lv]; if (!c) continue; const n = c[0] + c[1]; const a = n ? Math.round(100 * c[0] / n) : 0, s = n ? 100 - a : 0;
        h += `<div style="display:grid;grid-template-columns:62px 1fr;gap:8px;align-items:center;margin:3px 0"><span class="sub">${nm}</span><div style="display:flex;height:24px;border-radius:6px;overflow:hidden;border:1px solid var(--line);font:500 12px var(--mono)" role="img" aria-label="${nm}: Eje ${a}%, Soviéticos ${s}%"><div style="width:${a}%;background:#3f5a4b;color:#e6f3ea;display:grid;place-items:center;min-width:${a ? 30 : 0}px">${a ? a + '%' : ''}</div><div style="width:${s}%;background:#7c2f22;color:#ffe9e4;display:grid;place-items:center;min-width:${s ? 30 : 0}px">${s ? s + '%' : ''}</div></div></div>`;
      }
    }
    h += '<div class="row" style="margin-top:14px"><button class="btn pri" id="wrBack">Volver</button></div></div>';
    openModal(h, true); $('#wrBack').onclick = back || showHome;
  }
  // ---------------------------------------------------------------- partidas guardadas
  const MODE_TXT = m => m.type === 'rtc' ? 'en directo' : m.type === 'ai' ? 'vs IA ' + ({ easy: 'fácil', medium: 'media', hard: 'difícil' }[m.level] || '') : m.type === 'local' ? '2 jugadores' : 'por código';
  function getGames() {
    let g = LS.get('trc.games', null);
    if (!g) { g = []; const sl = LS.get('trc.slots', {}); for (const k in sl) { const x = sl[k]; if (x && x.state) g.push({ id: 's' + k, name: 'Ranura ' + k, mode: x.mode, state: x.state, t: x.t || 0 }); } LS.set('trc.games', g); }
    return g;
  }
  function putGames(g) { try { localStorage.setItem('trc.games', JSON.stringify(g)); return true; } catch (e) { return false; } }
  function gameInfo(g) { try { const st = JSON.parse(g.state); return T.turnName(st.turn) + ' · turno del ' + SIDE[st.side] + ' · ' + MODE_TXT(g.mode) + ' · ' + new Date(g.t).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function esc(x) { return String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function saveCurrent(name, id) {
    const g = getGames(); const e = { id: id || ('g' + Date.now()), name: name || ('Partida ' + (g.length + 1)), mode: A.mode, state: T.save(trimLog(S)), t: Date.now() };
    const k = g.findIndex(x => x.id === e.id); if (k >= 0) g[k] = e; else g.unshift(e);
    while (g.length > 20) g.pop();
    if (!putGames(g)) { toast('No hay espacio en el dispositivo: borra alguna partida guardada'); return false; }
    A.gameId = e.id; return true;
  }
  function loadGame(g) {
    A.cfg = null; A.pos = null; A.fan = null; A.slides = {}; S = T.load(g.state); A.mode = g.mode; A.mySide = g.mode.human || 'A'; A.gameId = g.id; A.undo = []; clearSel(); frontVer = -1; lastSideSeen = S.side; lastTurnSeen = S.turn; A.sumFor = null; closeModal(); save(); fitFront(); render(); driver();
  }
  function gamesListHtml(withSave) {
    const g = getGames(); let h = '';
    if (!g.length) h += '<div class="sub" style="padding:8px 0">Aún no hay partidas guardadas.</div>';
    g.forEach(x => { h += `<div class="gcard"><div class="grow"><b>${esc(x.name)}</b><div class="sub">${gameInfo(x)}</div></div><button class="btn sm pri" data-gl="${x.id}">Cargar</button>${withSave && S ? `<button class="btn sm" data-go="${x.id}" title="Guardar la partida actual aquí">Sobrescribir</button>` : ''}<button class="btn sm red" data-gd="${x.id}">✕</button></div>`; });
    return h;
  }
  function bindGames(back) {
    document.querySelectorAll('[data-gl]').forEach(b => b.onclick = () => { const x = getGames().find(y => y.id === b.dataset.gl); if (x) loadGame(x); });
    document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const g = getGames().find(y => y.id === b.dataset.go); if (g && saveCurrent(g.name, g.id)) { toast('Partida guardada'); back(); } });
    document.querySelectorAll('[data-gd]').forEach(b => b.onclick = () => { const id = b.dataset.gd, x = getGames().find(y => y.id === id); if (!x) return; if (b.dataset.sure) { putGames(getGames().filter(y => y.id !== id)); back(); } else { b.dataset.sure = 1; b.textContent = '¿Borrar?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕'; } }, 3000); } });
  }
  function showSlots() {
    let h = '<h2>Partidas guardadas</h2><p class="sub">Se guardan en este dispositivo (hasta 20).</p>';
    if (S) h += '<div class="row" style="margin:8px 0"><input id="svName" class="inp grow" maxlength="40" placeholder="Nombre de la partida" value="' + esc(T.turnName(S.turn) + ' · ' + MODE_TXT(A.mode)) + '"><button class="btn sm pri" id="svNew">Guardar como nueva</button></div>';
    h += gamesListHtml(true) + '<div class="row" style="margin-top:10px"><button class="btn" id="slBack">Volver</button></div>'; openModal(h, true);
    const sn = $('#svNew'); if (sn) sn.onclick = () => { if (saveCurrent($('#svName').value.trim())) { toast('Partida guardada'); showSlots(); } };
    bindGames(showSlots); $('#slBack').onclick = () => openMenu();
  }

  // ===== Estado de descarga offline: indica cuándo todo está guardado en el dispositivo =====
  const OFF_CORE = ['index.html', 'engine.js', 'ai.js', 'app.js', 'ux.js', 'worker.js', 'data.json', 'weights.json', 'rules.json', 'map.jpg', 'counters.png', 'vassal.json', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'docs/pdf.min.js', 'docs/pdf.worker.min.js', 'docs/modulo.pdf', 'docs/ayudas.pdf', 'docs/reglamento.pdf'];
  async function offStatus() {
    try {
      if (!window.caches || !('serviceWorker' in navigator) || !/^https?:/.test(location.protocol)) return { ok: false, na: true };
      const have = new Set(); for (const k of await caches.keys()) { const c = await caches.open(k); for (const r of await c.keys()) { const u = new URL(r.url); have.add(u.pathname.replace(/^.*\//, u.pathname.includes('/vassal/') ? 'vassal/' : u.pathname.includes('/docs/') ? 'docs/' : '')); } }
      let list = OFF_CORE.slice(); try { const v = await (await fetch('vassal.json')).json(); v.forEach(x => list.push('vassal/' + x[1])); } catch (e) { }
      const hit = list.filter(x => have.has(x) || have.has(x.replace(/^.*\//, ''))).length; return { ok: hit >= list.length, hit, n: list.length };
    } catch (e) { return { ok: false, na: true }; }
  }
  function offPill(sel) {
    const el = $(sel); if (!el) return; offStatus().then(st => {
      if (!$(sel)) return; if (st.na) { el.innerHTML = '<span class="sub">Para jugar sin conexión, abre esta página desde internet y añádela a la pantalla de inicio.</span>'; return; }
      if (st.ok) { LS.set('trc.offok', 1); el.innerHTML = '<div class="gcard cur" style="padding:8px 12px"><div class="grow"><b>✓ Todo descargado en este dispositivo</b><div class="sub">Ya puedes jugar sin conexión (mapa, fichas, reglas, ayudas y la IA).</div></div></div>'; }
      else { const p = Math.round(100 * st.hit / st.n); el.innerHTML = `<div class="gcard" style="padding:8px 12px"><div class="grow"><b>⬇ Descargando para jugar sin conexión… ${p}%</b><div class="sub">Mantén la app abierta con internet hasta que ponga «Todo descargado».</div></div></div>`; setTimeout(() => offPill(sel), 3000); }
    });
  }
  function showHome() {
    const sv = LS.get('trc.save', null); let cont = '';
    if (S && !S.over) cont = `<div class="gcard cur"><div class="grow"><b>Partida en curso</b><div class="sub">${T.turnName(S.turn)} · turno del ${SIDE[S.side]} · ${MODE_TXT(A.mode)}${sv && sv.t ? ' · ' + new Date(sv.t).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</div></div><button class="btn pri" id="hCont">▶ Continuar</button></div>`;
    openModal(`<div class="home"><div class="hk">GMT · Deluxe 5ª edición</div><h1>La Campaña de Rusia</h1><div class="sub" style="margin-bottom:12px">1941 – 1945 · Eje contra la Unión Soviética</div><div id="offPill" style="margin-bottom:10px"></div>${cont}<button class="btn pri big" id="hNew">⚔ Nueva partida</button><h3>Partidas guardadas</h3><div class="glist">${gamesListHtml(false)}</div><details class="more" style="margin-top:12px"><summary>Más opciones</summary><div class="mgrid" style="margin-top:8px"><button class="btn" id="hLoad">Cargar código</button><button class="btn" id="hJoin">🔗 Unirme en directo</button><button class="btn" id="hHelp">❓ Cómo se juega</button><button class="btn" id="hTrain">🧠 Entrenar IA</button><button class="btn" id="hTut">🎓 Tutorial práctico</button><button class="btn" id="hRules">📚 Reglamento y ayudas (PDF)</button><button class="btn" id="hStat">📊 Estadísticas</button><button class="btn" id="hWin">🎯 % de victoria</button><button class="btn" id="hSet">⚙ Ajustes</button><button class="btn" id="hMenu">☰ Menú</button></div></details></div></div>`, !!S);
    offPill('#offPill'); const g = i => $(i); if (g('#hCont')) g('#hCont').onclick = () => { closeModal(); driver(); }; g('#hNew').onclick = () => { closeModal(); showSetup(); }; g('#hTut').onclick = startPractice; g('#hLoad').onclick = () => showLoad(showHome); g('#hJoin').onclick = showRtcJoin; g('#hHelp').onclick = () => showHelp(0, showHome); g('#hTrain').onclick = showTrain; g('#hRules').onclick = () => { closeModal(); showRules(); }; g('#hStat').onclick = showStats; g('#hWin').onclick = () => showWinRates(); g('#hSet').onclick = () => showSettings(showHome); g('#hMenu').onclick = () => S ? openMenu() : toast('Empieza o carga una partida primero');
    bindGames(showHome);
  }
  function showSettings(back) {
    back = back || openMenu; const seg = (id, opts, cur) => `<div class="seg" id="${id}" style="margin:4px 0 10px">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    openModal(`<h2>⚙ Ajustes</h2>
    <div class="lab">Sonido</div>${seg('sSnd', [[1, 'Activado'], [0, 'Silencio']], A.sound ? 1 : 0)}
    <div class="row" style="margin-bottom:10px"><span class="sub" style="width:70px">Volumen</span><input type="range" id="sVol" min="0" max="100" value="${Math.round(ST.vol * 100)}" class="grow"></div>
    <div class="lab">Vibración</div>${seg('sVib', [[1, 'Activada'], [0, 'Desactivada']], ST.vib ? 1 : 0)}
    <div class="lab">Cámara guía en el turno del rival</div>${seg('sGuide', [['x1', 'Normal'], ['x05', 'Mitad (x½)'], ['off', 'Desactivada']], ST.guide || 'x1')}
    <div class="lab">Animaciones de fichas</div>${seg('sAnim', [[0, 'Sin animar'], [0.6, 'Rápidas'], [1, 'Normales'], [1.6, 'Lentas']], ST.anim)}
    <div class="lab">Tamaño de las fichas</div>${seg('sSize', [[0.85, 'Pequeñas'], [1, 'Normales'], [1.2, 'Grandes']], ST.csize)}
    <div class="lab">Texto de la interfaz</div>${seg('sBig', [[0, 'Normal'], [1, 'Grande']], ST.big ? 1 : 0)}
    <div class="lab">Confirmar mis acciones</div>${seg('sCf', [[0, 'Desactivado'], [1, 'Activado']], ST.confirm ? 1 : 0)}
    <div class="lab">Contraste</div>${seg('sHc', [[0, 'Normal'], [1, 'Alto contraste']], ST.hc ? 1 : 0)}
    <div class="lab">Copia de seguridad</div><div class="row" style="flex-wrap:wrap"><button class="btn sm" id="sExp">Exportar partidas</button><button class="btn sm" id="sImp">Importar partidas</button></div>
    <div class="row" style="margin-top:14px"><button class="btn pri" id="sBack">Hecho</button></div>`, true);
    const bind = (id, fn) => document.querySelectorAll('#' + id + ' button').forEach(b => b.onclick = () => { fn(b.dataset.v); document.querySelectorAll('#' + id + ' button').forEach(x => x.classList.toggle('on', x === b)); saveST(); });
    bind('sSnd', v => { A.sound = v === '1'; LS.set('trc.sound', A.sound); if (A.sound) sfx.good(); }); bind('sVib', v => { ST.vib = v === '1'; if (ST.vib) vib(15); });
    bind('sGuide', v => { ST.guide = v; }); bind('sAnim', v => { ST.anim = +v; }); bind('sSize', v => { ST.csize = +v; needDraw = true; }); bind('sBig', v => { ST.big = v === '1'; applyST(); }); bind('sCf', v => { ST.confirm = v === '1'; }); bind('sHc', v => { ST.hc = v === '1'; applyST(); });
    $('#sVol').oninput = e => { ST.vol = e.target.value / 100; saveST(); }; $('#sVol').onchange = () => sfx.click();
    $('#sBack').onclick = () => { closeModal(); back(); }; $('#sExp').onclick = () => showBackup(false, back); $('#sImp').onclick = () => showBackup(true, back);
  }
  function showBackup(imp, back) {
    const data = JSON.stringify({ v: 1, games: getGames(), cur: LS.get('trc.save', null), set: ST });
    openModal(`<h2>${imp ? 'Importar' : 'Exportar'} partidas</h2><p class="sub">${imp ? 'Pega aquí el texto de una copia de seguridad o elige un archivo. Las partidas se añadirán a las que ya tienes.' : 'Copia este texto o guárdalo como archivo para conservarlo o pasarlo a otro dispositivo.'}</p><textarea class="code" id="bkTa" style="height:120px" ${imp ? '' : 'readonly'}>${imp ? '' : esc(data)}</textarea><div class="row" style="margin-top:8px;flex-wrap:wrap">${imp ? '<button class="btn pri" id="bkGo">Importar</button><input type="file" id="bkFile" accept=".json,application/json" style="max-width:190px">' : '<button class="btn pri" id="bkCopy">Copiar</button><button class="btn" id="bkFile2">Guardar archivo</button>'}<button class="btn" id="bkBack">Volver</button></div>`, true);
    $('#bkBack').onclick = () => showSettings(back);
    if (imp) {
      $('#bkFile').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { $('#bkTa').value = r.result; }; r.readAsText(f); };
      $('#bkGo').onclick = () => { try { const o = JSON.parse($('#bkTa').value); if (!o || !Array.isArray(o.games)) throw 0; const g = getGames(); let n = 0; o.games.forEach(x => { if (x && x.state && x.mode && !g.some(y => y.id === x.id)) { g.push(x); n++; } }); g.sort((a, b) => b.t - a.t); while (g.length > 20) g.pop(); if (!putGames(g)) { toast('No hay espacio en el dispositivo'); return; } toast(n + ' partida(s) importada(s)'); showSettings(back); } catch (e) { toast('El texto no es una copia de seguridad válida'); } };
    } else {
      $('#bkCopy').onclick = () => { const t = $('#bkTa'); t.select(); const fb = () => { try { document.execCommand('copy'); toast('Copiado'); } catch (e2) { toast('Selecciona y copia el texto manualmente'); } }; try { navigator.clipboard.writeText(t.value).then(() => toast('Copiado'), fb); } catch (e) { fb(); } };
      $('#bkFile2').onclick = () => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = 'campana-de-rusia-partidas.json'; document.body.append(a); a.click(); a.remove(); toast('Si no se descarga, usa «Copiar»'); } catch (e) { toast('Usa «Copiar» para guardar el texto'); } };
    }
  }
  function showInstall() { openModal(`<h2>Usar como app</h2><p>Abre el enlace de esta partida en el navegador de tu móvil y añádelo a la pantalla de inicio:</p><p><b>iPhone / iPad (Safari):</b> botón Compartir → «Añadir a pantalla de inicio».<br><b>Android (Chrome):</b> menú ⋮ → «Añadir a la pantalla de inicio» / «Instalar aplicación».</p><p class="sub">Se abrirá a pantalla completa, sin barra del navegador, y la partida se guarda automáticamente en el dispositivo. En horizontal el mapa ocupa casi toda la pantalla. Nota: dentro de esta página no es posible registrar un service worker, por lo que el juego necesita conexión para abrirse; la partida guardada se conserva.</p><button class="btn pri" id="mOk">Entendido</button>`, true); $('#mOk').onclick = () => openMenu(); }
  function showTrain() {
    openModal(`<h2>Entrenar la IA</h2><p>La IA mejora sus pesos de decisión jugando contra sí misma (mutación y selección de variantes) sin bloquear la pantalla. Ya viene pre-entrenada con cientos de partidas simuladas; aquí puedes seguir afinándola.</p><div class="seg" id="tSide"><button data-v="A" class="on">Eje</button><button data-v="S">Soviéticos</button></div><div style="height:10px;border-radius:5px;background:#10171c;overflow:hidden;border:1px solid var(--line)"><div id="trainbar" style="height:100%;width:0;background:var(--gold)"></div></div><div class="row" style="margin-top:10px"><button class="btn pri" id="tGo">Entrenar 12 generaciones (~1 min)</button><button class="btn" id="tBack">Volver</button></div>`, true);
    let sd = 'A'; $('#tSide').onclick = e => { const b = e.target.closest('button'); if (b) { sd = b.dataset.v; [...$('#tSide').children].forEach(x => x.classList.toggle('on', x === b)); } };
    $('#tBack').onclick = () => openMenu(); $('#tGo').onclick = () => { if (!worker || !worker.ready) { toast('El motor de entrenamiento aún no está listo'); return; } worker.postMessage({ cmd: 'train', W: A.weights0 || AI.defaultW, side: sd, games: 12, seed: Date.now() & 0xffff }); toast('Entrenando…'); };
  }
  const HELP = [
    ['Objetivo', '<p>Revive la campaña de 1941-1945. El <b>Eje</b> intenta tomar Moscú y las ciudades soviéticas; los <b>soviéticos</b> resisten, contraatacan y buscan llegar a <b>Berlín</b>. Cada turno son dos meses (25 turnos en total).</p><p>Cada turno de jugador tiene <b>dos impulsos</b>: movimiento y después combate. El segundo impulso es mucho más limitado (casi solo blindados alemanes y Guardias soviéticas).</p>'],
    ['Mover', '<p>Toca una de tus unidades: se iluminan en <b style="color:var(--ok)">verde</b> las casillas alcanzables a pie y en <b style="color:var(--rail)">azul</b> las que alcanzas por ferrocarril (solo 1.er impulso, capacidad limitada) y en <b style="color:#aa6eff">violeta</b> los puertos de destino por mar (1 operación por mar y turno; riesgo de hundimiento, se resuelve con dado). Toca la casilla para mover.</p><p>Bosques, montañas y pantanos te obligan a parar. Entrar en la zona de control (los 6 hexágonos vecinos) de un enemigo también para tu movimiento. Máximo 2 ejércitos o 3 cuerpos por casilla.</p>'],
    ['Combatir', '<p>En la fase de combate toca un objetivo <b style="color:var(--bad)">rojo</b>, elige atacantes y mira la <b>ratio</b> y las probabilidades. La ratio se redondea a favor del defensor; montaña, ciudades principales y ataques a través de ríos <b>duplican</b> al defensor. Con 10:1 la victoria es automática.</p><p>Tus unidades pegadas a un enemigo <b>deben atacar</b>. Los Stuka (Eje) y Sturmovik (soviéticos) mejoran la ratio en el 1.er impulso.</p>'],
    ['Suministro', '<p>Las unidades necesitan una línea de ≤ 8 hexágonos (≤ 4 con nieve) hasta una fuente: borde de tu mapa, ferrocarril propio o ciudad. Si al final de tu turno no tienen suministro, <b>se eliminan</b>. Activa «Marcar sin suministro» en Estado para verlo. El Eje debe «convertir» los ferrocarriles soviéticos avanzando.</p><p>Con barro y nieve todo se ralentiza: ¡planifica la ofensiva en verano!</p>'],
    ['Información del rival', '<p>Al empezar tu turno, el mapa <b>sombrea las acciones del rival</b>: casillas por donde pasó, flechas de movimiento, ataques (rojo), retiradas, bajas ✕ y refuerzos ★. Pulsa «Repetir» para verlas animadas. El botón 👁 lo muestra u oculta, y el Diario guarda todos los combates.</p><p>Si juegas por código o con la pantalla en segundo plano, recibirás un aviso cuando el rival termine su turno.</p>']
  ];
  function showHelp(i, back) {
    const [t, b] = HELP[i];
    openModal(`<h2>${t}</h2>${b}<div class="row" style="margin-top:12px"><span class="sub">${i + 1}/${HELP.length}</span><div class="grow"></div>${i > 0 ? '<button class="btn" id="hP">◀</button>' : ''}<button class="btn pri" id="hN">${i < HELP.length - 1 ? 'Siguiente ▶' : 'Entendido'}</button></div>`, true);
    const n = $('#hN'); n.onclick = () => { if (i < HELP.length - 1) showHelp(i + 1, back); else { closeModal(); if (back) back(); } }; const p = $('#hP'); if (p) p.onclick = () => showHelp(i - 1, back);
  }
  // códigos
  async function encode() {
    const copy = JSON.parse(T.save(S)); copy.log = copy.log.slice(-40); const json = JSON.stringify({ m: A.mode, s: copy });
    try { if (window.CompressionStream) { const cs = new CompressionStream('gzip'); const w = cs.writable.getWriter(); w.write(new TextEncoder().encode(json)); w.close(); const buf = new Uint8Array(await new Response(cs.readable).arrayBuffer()); let b = ''; buf.forEach(x => b += String.fromCharCode(x)); return 'TRC2:' + btoa(b); } } catch (e) { }
    return 'TRC1:' + btoa(unescape(encodeURIComponent(json)));
  }
  async function decode(txt) {
    txt = txt.trim(); let json;
    if (txt.startsWith('TRC2:')) { const b = atob(txt.slice(5)); const u8 = Uint8Array.from(b, c => c.charCodeAt(0)); const ds = new DecompressionStream('gzip'); const w = ds.writable.getWriter(); w.write(u8); w.close(); json = await new Response(ds.readable).text(); }
    else if (txt.startsWith('TRC1:')) json = decodeURIComponent(escape(atob(txt.slice(5)))); else throw new Error('Código no válido');
    return JSON.parse(json);
  }
  async function showCodeOut(fromMenu) {
    const code = await encode(); const waiting = A.mode.type === 'code' && S.side !== A.mode.human;
    openModal(`<h2>${waiting ? 'Turno terminado' : 'Código de partida'}</h2><p>${waiting ? 'Envía este código a tu rival (mensajería, correo…). Cuando juegue y te devuelva el suyo, cárgalo con «Cargar código».' : 'Copia este código para guardar o continuar la partida en otro dispositivo.'}</p><textarea class="code" id="codeTa" readonly>${code}</textarea><div class="row" style="margin-top:8px"><button class="btn pri" id="cCopy">📋 Copiar</button><button class="btn" id="cLoad">Cargar código del rival</button><button class="btn" id="cClose">${fromMenu ? 'Volver' : 'Cerrar'}</button></div>`, true);
    $('#cCopy').onclick = async () => { const ta = $('#codeTa'); try { await navigator.clipboard.writeText(code); toast('Código copiado'); } catch (e) { ta.select(); try { document.execCommand('copy'); toast('Código copiado'); } catch (e2) { toast('Selecciona el texto y cópialo'); } } };
    $('#cLoad').onclick = () => showLoad(() => showCodeOut(fromMenu)); $('#cClose').onclick = () => { if (fromMenu) openMenu(); else closeModal(); };
  }
  function showLoad(back) {
    openModal(`<h2>Cargar código</h2><p class="sub">Pega aquí el código de partida.</p><textarea class="code" id="ldTa" placeholder="TRC2:…"></textarea><div class="row" style="margin-top:8px"><button class="btn pri" id="ldGo">Cargar</button><button class="btn" id="ldBack">Volver</button></div>`, true);
    $('#ldBack').onclick = () => back ? back() : closeModal();
    $('#ldGo').onclick = async () => { try { const o = await decode($('#ldTa').value); A.pos = null; A.fan = null; S = T.load(o.s); const my = A.mode && A.mode.type === 'code' ? A.mode.human : null; A.mode = o.m; if (o.m.type === 'code') { A.mode.human = my || (S.side === 'A' ? 'S' : 'A'); if (!my) A.mode.human = S.side; } A.undo = []; clearSel(); frontVer = -1; lastSideSeen = S.side; lastTurnSeen = S.turn; A.sumFor = null; closeModal(); save(); fitFront(); render(); sfx.turn(); driver(); } catch (e) { toast('Código no válido'); } };
  }
  function showCurtain() {
    A.curtainFor = S.side + S.turn + S.imp; A.needCurtain = false; const c = $('#curtain'); c.classList.add('on');
    c.innerHTML = `<div class="side ${S.side}" style="font-size:16px">${SIDE[S.side]}</div><div class="big">Turno de ${S.side === 'A' ? 'el Eje' : 'los Soviéticos'}</div><div class="sub">${T.turnName(S.turn)} · pasa el dispositivo al otro jugador</div><button class="btn pri" id="cuGo" style="min-width:220px;min-height:52px;font-size:16px">Estoy listo</button>`;
    $('#cuGo').onclick = () => { c.classList.remove('on'); render(); driver(); };
  }

  // visibilidad: aviso en pestaña
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = 'La Campaña de Rusia'; });
  document.addEventListener('pointerdown', () => { if (A.sound) audio(); }, { once: true });
  $('#sheetbar') && $('#sheetbar').addEventListener('click', () => { });
  $('#tabs').addEventListener('dblclick', () => $('#panel').classList.toggle('min'));
  // Panel inferior deslizable (móvil/tablet en vertical): arrastra la barra de pestañas hacia arriba o abajo
  (() => {
    const tb = $('#tabs'), pn = $('#panel'), bottom = () => window.matchMedia('(orientation:portrait) and (max-width:1100px)').matches; let dr = null, sup = false;
    tb.addEventListener('pointerdown', e => { if (!bottom() || (e.pointerType === 'mouse' && e.button !== 0)) return; dr = { y: e.clientY, h: pn.getBoundingClientRect().height, moved: false, id: e.pointerId, last: e.clientY, t: e.timeStamp }; });
    const mv = e => {
      if (!dr) return; const dy = dr.y - e.clientY; if (!dr.moved) { if (Math.abs(dy) < 8) return; dr.moved = true; }
      pn.classList.remove('min', 'snap'); pn.classList.add('dragged'); const hh = Math.max(44, Math.min(innerHeight * 0.8, dr.h + dy)); pn.style.setProperty('--ph', hh + 'px'); dr.cur = hh; dr.v = e.clientY - dr.last; dr.last = e.clientY;
    };
    const end = () => {
      if (!dr) return; const d = dr; dr = null; if (!d.moved) return; sup = true; setTimeout(() => { sup = false; }, 350);
      const vh = innerHeight, pts = [44, Math.round(vh * 0.34), Math.round(vh * 0.74)]; let h = d.cur; if (d.v < -3) h += 60; else if (d.v > 3) h -= 60;
      const tgt = pts.reduce((a, b) => Math.abs(b - h) < Math.abs(a - h) ? b : a);
      pn.classList.add('snap');
      if (tgt === 44) { pn.classList.remove('dragged'); pn.classList.add('min'); pn.style.removeProperty('--ph'); } else { pn.classList.add('dragged'); pn.style.setProperty('--ph', tgt + 'px'); }
      render(); setTimeout(() => { pn.classList.remove('snap'); resize(); }, 260);
    };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
    tb.addEventListener('click', e => { if (sup) { e.stopPropagation(); e.preventDefault(); } }, true);
    window.addEventListener('resize', () => { if (!bottom()) { pn.classList.remove('dragged', 'snap'); pn.style.removeProperty('--ph'); } });
  })();
  window.TRCAPP = { A, snap, luckUndo, luckIdx, get D() { return D; }, get view() { return A.view; }, get ST() { return ST; }, toast, get S() { return S; }, render, T, AI, after: afterAction, openPlan, addDef, set S(v) { S = v; } };
  boot();
})();
