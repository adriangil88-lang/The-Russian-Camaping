/* The Russian Campaign — motor de reglas (UMD). Sin dependencias de DOM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TRC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const T = {};
  const MONTHS = ['MAY-JUN', 'JUL-AGO', 'SEP-OCT', 'NOV-DIC', 'ENE-FEB', 'MAR-ABR'];
  const LASTTURN = 25;
  T.LASTTURN = LASTTURN;
  T.turnName = k => MONTHS[(((k - 1) % 6) + 6) % 6] + ' ' + (1941 + Math.floor((k + 1) / 6));
  T.turnYear = k => 1941 + Math.floor((k + 1) / 6);
  T.turnMonth = k => (((k - 1) % 6) + 6) % 6;
  const WXN = { C: 'Despejado', L: 'Embarrado', M: 'Lodazal', N: 'Nieve' };
  T.WXN = WXN;
  const WTAB = { // mes idx -> filas 0..7 [tiempo, modificador]
    5: [['C', 3], ['L', 2], ['L', 2], ['L', 2], ['L', 2], ['M', -3], ['M', -3], ['N', -6]],
    2: [['C', 1], ['C', 1], ['C', 1], ['C', 1], ['L', 0], ['L', 0], ['L', 0], ['M', -3]],
    3: [['L', 4], ['L', 4], ['L', 4], ['M', -2], ['N', -3], ['N', -3], ['N', -3], ['N', -3]]
  };
  // TRC: niveles 0..14 (1:6 .. 10:1)
  const CRT = [
    ['AE', 'AE', 'AE', 'A1', 'AR', 'AR'], ['AE', 'AE', 'A1', 'AR', 'AR', 'C'], ['AE', 'A1', 'AR', 'AR', 'C', 'EX'],
    ['A1', 'A1', 'AR', 'C', 'EX', 'DR'], ['A1', 'AR', 'C', 'EX', 'DR', 'D1'], ['AR', 'C', 'EX', 'DR', 'D1', 'DE'],
    ['C', 'EX', 'DR', 'D1', 'DE', 'DS'], ['EX', 'DR', 'D1', 'DE', 'DE', 'DS'], ['DR', 'D1', 'DE', 'DS', 'DS', 'DS']];
  const lvlCol = l => l <= 1 ? 0 : l <= 3 ? 1 : l === 4 ? 2 : l === 5 ? 3 : l === 6 ? 4 : l === 7 ? 5 : l === 8 ? 6 : l <= 10 ? 7 : 8;
  const RESN = { AE: 'Atacante eliminado', A1: 'Atacante pierde 1 unidad', AR: 'Atacante se retira', C: 'Contacto', EX: 'Intercambio', DR: 'Defensor se retira', D1: 'Defensor pierde 1 unidad', DE: 'Defensor eliminado', DS: 'Defensor se rinde' };
  T.RESN = RESN;
  T.WTAB = WTAB;
  T.crtRes = (l, d) => l >= 14 ? 'VA' : CRT[lvlCol(l)][d - 1];
  T.lvlName = l => l < 5 ? '1:' + (6 - l) : (l - 4) + ':1';
  // ---- ciudades-objetivo
  const OBJ = {
    1942: ['W19', 'O8', 'E10', 'II14', 'AA14', 'FF16'],
    1943: ['PP13', 'R9', 'II7', 'X13', 'E10', 'II14'],
    1944: ['E10', 'P14', 'W19', 'DD18', 'JJ23', 'AA14']
  };
  const GER = ['E31', 'H23', 'K30', 'H29'];
  const FRONT = { A: 6, B: 6, C: 6, D: 19, E: 19, F: 19, G: 18, H: 19, I: 19, J: 20, K: 20, L: 22, M: 21, N: 22, O: 22, P: 23, Q: 23, R: 24, S: 24, T: 25, U: 25, V: 25, W: 24, X: 24, Y: 24, Z: 24, AA: 24, BB: 24, CC: 24, DD: 25, EE: 26, FF: 26, GG: 26, HH: 26, II: 26, JJ: 26, KK: 26 };

  // ------------------------------------------------------------ estática
  let D = null, N = 0, LAB = {}, NB = [], LAND = [], TER = [], RIVX = new Set(), RAILN = [], CITY = [], OIL = [], JUNC = [], CUBE = [];
  T.init = function (data) {
    D = data; const H = data.hexes; N = H.length; LAB = {}; NB = []; LAND = []; TER = []; CITY = []; OIL = []; CUBE = [];
    const rc = {}; H.forEach((h, i) => { LAB[h.l] = i; if (!h.off) rc[h.r + ',' + h.c] = i; }); // h.off: casilla fuera del mapa (no existe en el tablero)
    H.forEach((h, i) => {
      const r = h.r, c = h.c;
      const d = r % 2 === 0 ? [[0, 1], [0, -1], [-1, -1], [-1, 0], [1, -1], [1, 0]] : [[0, 1], [0, -1], [-1, 0], [-1, 1], [1, 0], [1, 1]];
      NB.push(d.map(([a, b]) => rc[(r + a) + ',' + (c + b)]).filter(x => x !== undefined));
      LAND.push(h.t !== 4 && !h.off); TER.push(h.off ? 4 : h.t); CITY.push(h.city || 0);
      const q = c - (r - (r & 1)) / 2; CUBE.push([q, r, -q - r]);
    });
    // lados de hexágono prohibidos (regla 8.1/TET: líneas de puntos blancos): sin movimiento, ZC, ataques ni retiradas a través
    const PROHIB = [['B15', 'C15'], ['B4', 'B3'], ['C28', 'D28'], ['C28', 'D29'], ['C2', 'C1'], ['E5', 'F5'], ['F18', 'F17'], ['G24', 'G23'], ['II20', 'JJ21'], ['JJ17', 'KK17'], ['KK19', 'KK18'], ['B5', 'C5'], ['C5', 'C4'], ['E5', 'E4'], ['G23', 'H24']];
    PROHIB.forEach(([a, b]) => { const x = LAB[a], y = LAB[b]; if (x === undefined || y === undefined) return; NB[x] = NB[x].filter(n => n !== y); NB[y] = NB[y].filter(n => n !== x); });
    T.STRAIT = new Set([LAB.KK19 * 4096 + LAB.KK20, LAB.KK20 * 4096 + LAB.KK19]); // estrecho de Kerch (8.5)
    RIVX = new Set(); data.rivx.forEach(([a, b]) => { RIVX.add(a * 4096 + b); RIVX.add(b * 4096 + a); });
    RAILN = Array.from({ length: N }, () => []); data.rail.forEach(([a, b]) => { RAILN[a].push(b); RAILN[b].push(a); });
    OIL = new Array(N).fill(0); ['AA29', 'PP13', 'QQ7'].forEach(l => OIL[LAB[l]] = 1);
    JUNC = new Array(N).fill(0); (data.junc || []).forEach(l => { if (LAB[l] !== undefined) JUNC[LAB[l]] = 1; }); T.JUNC = JUNC; // 9.4.2: nudos ferroviarios (hexágonos sin ciudad donde las vías se cruzan o bifurcan)
    T.units = {}; data.units.forEach(u => T.units[u.id] = u);
    { const rw = {}; H.forEach((h, i) => { if (h.off) return; const o = rw[h.r] = rw[h.r] || { a: i, b: i }; if (h.x < H[o.a].x) o.a = i; if (h.x > H[o.b].x) o.b = i; }); T.WEST = new Uint8Array(N); T.EAST = new Uint8Array(N); for (const r in rw) { T.WEST[rw[r].a] = 1; T.EAST[rw[r].b] = 1; } } // márgenes occidental y oriental reales del mapa
    T.D = data; T.N = N; T.NB = NB; T.LAB = LAB; T.LAND = LAND; T.CITY = CITY; T.OIL = OIL; T.RAILN = RAILN;
    T.hexOf = l => LAB[l];
    return T;
  };
  T.dist = (a, b) => { const p = CUBE[a], q = CUBE[b]; return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2])); };
  T.hasRiver = (a, b) => RIVX.has(a * 4096 + b);
  // 14.1.1: el defensor está «al otro lado de un río» si el atacante está en un hexágono de río y el defensor no está en un hexágono de ese mismo río
  // (dos hexágonos de río adyacentes están conectados si el río atraviesa el lado común)
  T.acrossRiver = (a, h) => !!D.hexes[a].rv && !RIVX.has(a * 4096 + h);
  const hn = i => D.hexes[i];
  T.hexLabel = i => D.hexes[i].l;
  T.hexName = i => { const h = D.hexes[i]; return h.name ? h.name + ' (' + h.l + ')' : h.l; };
  T.letterOf = i => D.hexes[i].l.replace(/[0-9]/g, '');
  T.numOf = i => +D.hexes[i].l.replace(/[A-Z]/g, '');
  // 3.5: la «línea inicial» es la frontera de 1941 dibujada en el mapa; D.ussr = hexágonos de la URSS, D.md = distritos militares (L, B, W, K, O)
  T.inUSSR = h => { if (!T._su) T._su = new Set(((D && D.ussr) || []).map(l => LAB[l])); return T._su.has(h); };
  T.mdOf = h => { if (!T._md) { T._md = new Map(); const m = (D && D.md) || {}; for (const k in m) for (const l of m[k]) T._md.set(LAB[l], k); } return T._md.get(h) || null; };
  T.isAxisSide = i => (D && D.ussr) ? !T.inUSSR(i) : T.numOf(i) >= (FRONT[T.letterOf(i)] || 24);

  // -------------------------------------------------------------- utilidades
  function rnd(S) { // mulberry32
    S.rng = (S.rng + 0x6D2B79F5) | 0; let t = S.rng; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  T.rnd = rnd;
  const d6 = S => 1 + Math.floor(rnd(S) * 6);
  const U = id => T.units[id];
  T.U = U;
  const other = s => s === 'A' ? 'S' : 'A';
  T.other = other;
  const exempt = u => u.kind === 'hq' || u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan' || u.cond === 'ak' || u.id === 'A050'; // 6.3: la 2-7 de Reserva SS no cuenta para el apilamiento
  const noZoc = u => false; // 22.2: las UT generan ZC ("se consideran unidades de combate a efectos de generar una ZC"); 7.1 "cada unidad crea una ZC" + nota de diseño 5.ª ed. ("los líderes vuelven a crear ZC"): CG y líderes SÍ ejercen ZC
  const usize = u => u.size || (/Ej/.test(u.name) && !/Gd$/.test('') ? 4 : 3);
  let NOPURGE = false;
  T.usize = u => (u.size || (/ Ej|^Ej| Ej/.test(u.name) ? (NOPURGE ? 3 : 4) : 3));
  const bump = S => { S._v = (S._v || 0) + 1; S._zc = null; S._sup = null; S._rs = null; };
  T.bump = bump;

  let TER0 = null;
  function setTer(S) { // 26.17: T24, T25 y U24 pasan a campo abierto
    if (!TER0) TER0 = {}; const want = !!(S.opts && S.opts.o && (S.opts.o.lvov || S.opts.o.v282));
    for (const l of ['T24', 'T25', 'U24']) { const h = LAB[l]; if (h === undefined) continue; if (TER0[h] === undefined) TER0[h] = TER[h]; TER[h] = want ? 0 : TER0[h]; }
  }
  function rebuild(S) {
    setTer(S);
    S._occ = new Array(N).fill(null).map(() => []);
    for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && q.h >= 0) S._occ[q.h].push(id); }
    bump(S);
  }
  T.rebuild = rebuild;
  const occ = (S, h) => S._occ[h];
  T.occ = occ;
  const side = id => U(id).side;
  function setLoc(S, id, h) {
    const q = S.u[id];
    if (q.h >= 0 && q.st === 'map') { const a = S._occ[q.h]; const k = a.indexOf(id); if (k >= 0) a.splice(k, 1); }
    q.h = h; if (h >= 0) { q.st = 'map'; S._occ[h].push(id); }
    bump(S);
  }
  function log(S, msg, kind) { S.log.push({ k: S.turn, s: S.side, i: S.imp, m: msg, t: kind || '' }); if (S.log.length > 500) S.log.shift(); }
  function ev(S, o) { o.k = S.turn; o.sd = S.side; S.cur.push(o); }
  const HK = ['mv', 'rail', 'sea', 'ret', 'att', 'kill', 'arr'];
  function histPush(S) { // registro histórico compacto de las acciones de cada bando
    S.hist = S.hist || []; for (const e of S.cur) { if (!HK.includes(e.t)) continue; const c = { t: e.t, k: e.k, sd: e.sd }; if (e.id) c.id = e.id; if (e.a !== undefined) c.a = e.a; if (e.b !== undefined) c.b = e.b; if (e.h !== undefined) c.h = e.h; if (e.t === 'att') { c.ids = e.ids; c.from = e.from; c.to = e.to; if (e.r) c.r = e.r; if (e.odds !== undefined) c.odds = e.odds; if (e.die) c.die = e.die; } if (e.t === 'kill') { c.s = e.s; if (e.rufm) c.rufm = 1; } S.hist.push(c); }
    if (S.hist.length > 6000) S.hist.splice(0, S.hist.length - 6000);
    S.series = S.series || []; { let cit = 0; for (let h = 0; h < N; h++) if (CITY[h] >= 1 && S.ctrl[h] === 1) cit++; const v = T.vp(S); S.series.push({ k: S._endK || S.turn, sd: S.side, la: S.stats.A.lost, ls: S.stats.S.lost, ci: cit, vp: v ? v.net : null }); }
  }
  T.log = log;

  // ---- reglas por unidad
  function tier2(u) { // capacidad 2º impulso: 'A' blindado alemán, 'B', 'C' (=0)
    if (u.kind === 'hq') return 'H';
    if (u.side === 'A') {
      const ger = u.nat === 'GE' || u.nat === 'SS' || u.nat === 'LW';
      if (ger && (u.kind === 'armor' || u.kind === 'mech')) return 'A';
      if (ger) return 'B';
      if (u.kind === 'armor' || u.kind === 'mech') return 'B';
      return 'C';
    }
    if (u.kind === 'armor' || u.kind === 'mech') return 'B'; // TCM: blindados soviéticos (guardias o no) 2 hexágonos en el 2.º impulso
    if (u.gd && (u.kind === 'inf' || u.kind === 'cav')) return 'B'; // TCM: infantería y caballería de la Guardia
    return 'C';
  }
  T.allow = function (S, id) {
    const u = U(id), wx = S.wx, imp = S.imp;
    if (u.kind === 'leader' && T.opt(S, 'lead')) return imp === 2 ? 8 : 0; // 26.16: MF 8 en el 2.º impulso, sin efecto del tiempo
    if (u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan') return 0;
    if (S.leaderPen && S.leaderPen[u.side] === 2 && (u.side === 'A' ? (u.nat === 'GE' || u.nat === 'SS' || u.nat === 'LW') : true)) return 0;
    let m = u.mf;
    if (u.kind === 'hq') return imp === 1 ? 0 : m;
    if (imp === 2 && S.u[id] && S.u[id].strat) return 0; // 26.10: sin 2.º impulso tras un movimiento estratégico
    if (imp === 1) { const a = wx === 'C' ? m : wx === 'L' ? Math.min(m, 4) : wx === 'M' ? Math.min(m, 2) : Math.ceil(m / 2); return S.u[id] && S.u[id].stratReq ? (wx === 'N' ? m : a * 2) : a; }
    const t = tier2(u); if (t === 'C') return 0;
    const v = t === 'A' ? { C: 4, L: 2, M: 0, N: 1 }[wx] : { C: 2, L: 2, M: 0, N: 1 }[wx];
    return Math.min(m, v);
  };
  function stopsIn(u, h, wx) { // ¿debe detenerse al entrar?
    const t = TER[h];
    if (u.kind === 'leader') u = { kind: 'mtn' };
    if (t === 1) return !(u.kind === 'inf' || u.kind === 'mtn' || u.kind === 'para' || u.kind === 'lw');
    if (t === 2) return u.kind !== 'mtn';
    if (t === 3) return wx !== 'N';
    return false;
  }
  function getZoc(S, sd, noPart) { // hexes bajo ZC del bando sd (noPart: sin la ZC de los partisanos, 19.2)
    S._zc = S._zc || {}; const key = noPart ? sd + 'np' : sd;
    if (S._zc[key]) return S._zc[key];
    const z = new Uint8Array(N);
    for (let h = 0; h < N; h++) {
      const o = S._occ[h]; if (!o.length) continue;
      let any = false, part = false;
      for (const id of o) { const u = U(id); if (u.side !== sd) continue; if (u.kind === 'para' && shareChute(S, id)) continue; if (u.kind === 'partisan') part = true; else if (!noZoc(u)) any = true; }
      if (any) { z[h] = 1; for (const n of NB[h]) if (LAND[n] && !T.STRAIT.has(h * 4096 + n)) z[n] = 1; } else if (part && !noPart) z[h] = 1;
    }
    S._zc[key] = z; return z;
  }
  T.zoc = getZoc;
  const enemyAt = (S, h, sd) => { const o = S._occ[h]; return o.length && o.some(x => U(x).side !== sd); };
  const shareChute = (S, id) => { const q = S.u[id]; return q.paraOn !== undefined && q.paraOn === q.h && q.st === 'map' && S._occ[q.h].some(x => U(x).side !== U(id).side); }; // 28.6.5.c: paracaidistas compartiendo hexágono con enemigos
  T.shareChute = shareChute;
  const defOcc = (S, h, sd) => S._occ[h].filter(x => U(x).side !== sd);
  const adjA = (S, id, h) => NB[S.u[id].h].includes(h) || (S.u[id].h === h && shareChute(S, id));
  T.enemyAt = enemyAt;
  const MINOR = { FN: 1, IT: 1, HU: 1, RM: 1 };
  let ROW = null;
  function ctrySet(k) { T._ct = T._ct || {}; if (!T._ct[k]) { const o = new Set(); ((D.ctry && D.ctry[k]) || []).forEach(l => { if (LAB[l] !== undefined) o.add(LAB[l]); }); T._ct[k] = o; } return T._ct[k]; }
  T.ukSet = function () { // 28.7.5: territorio ucraniano = D.ukr: al oeste del curso del Don hasta Vorónezh y al sureste del ferrocarril Vorónezh–Kursk–Kiev–Odesa (ambos del mapa), con Crimea
    if (!T._uk) T._uk = new Set(((D && D.ukr) || []).map(l => LAB[l]).filter(x => x !== undefined)); return T._uk;
  };
  T.stalinOn = S => !!(S && T.opt(S, 'v287') && S.chit && S.chit.S === 'stalin' && T.turnYear(S.turn) <= 1942);
  T.stalinHex = h => { if (!T._st) { T._st = new Set(((D && D.stalin) || []).map(l => LAB[l]).filter(x => x !== undefined)); } return T._st.has(h); }; // 28.7.3: Línea Stalin (hexágonos al este de los límites orientales de los distritos militares)
  T.hungSet = () => ctrySet('HU'); // fronteras leídas de las líneas gruesas del mapa
  T.romSet = () => ctrySet('RM');
  T.bgSet = () => ctrySet('BG');
  T.bgBlock = (S, h) => !S.bgOpen && T.bgSet().has(h); // 5.5: Bulgaria cerrada hasta que llegue la guarnición búlgara a Bucarest
  T.ctryOK = function (S, id, h) { // 26.6.2: no acabar el turno en el país de otro aliado menor
    const u = U(id); if (u.side !== 'A' || !(u.nat === 'IT' || u.nat === 'HU' || u.nat === 'RM')) return true;
    if (ctrySet('HU').has(h)) return u.nat === 'HU'; if (ctrySet('RM').has(h)) return u.nat === 'RM'; return true;
  };
  T.romBlock = (S, a, b) => !!(S.opts && S.opts.o && S.opts.o.hung && S.turn === 1 && S.side === 'A' && T.romSet().has(b) && !T.romSet().has(a)); // 26.11: sin ferrocarril a Rumanía en el turno 1
  T.neutralOn = S => !!(S.opts && S.opts.o && S.opts.o.v286d && !S.warOn); // 28.6 Diversión: Rumanía y Hungría neutrales
  const rmhu = h => T.romSet().has(h) || T.hungSet().has(h);
  T.neutBlock = (S, h, id) => { // 28.6.2: nadie entra en Rumanía/Hungría; sus unidades no salen de su país ni pisan hexágonos fronterizos
    if (!T.neutralOn(S)) return false;
    const u = id ? U(id) : null, own = u && u.side === 'A' && (u.nat === 'RM' || u.nat === 'HU') ? (u.nat === 'RM' ? T.romSet() : T.hungSet()) : null;
    if (!own) return rmhu(h);
    return !own.has(h) || NB[h].some(n => LAND[n] && !own.has(n));
  };
  T.hungBlock = (S, h, id) => !!(S.opts && S.opts.o && S.opts.o.hung && S.turn === 1 && S.imp === 1 && T.hungSet().has(h)) || T.neutBlock(S, h, id); // 26.11 / 28.6
  T.natOK = function (S, id, h) { // 26.6.1 / 26.6.2
    if (U(id).nat === 'UK') return T.ukSet().has(h); // 28.7.5: el Ejército ucraniano nunca sale de Ucrania
    if (!S.opts || !S.opts.o || !S.opts.o.nat) return true;
    const u = U(id); if (u.side !== 'A' || !MINOR[u.nat]) return true;
    if (!ROW) ROW = { H: D.hexes[LAB.H29].r, L: D.hexes[LAB.L26].r };
    const r = D.hexes[h].r;
    return u.nat === 'FN' ? r <= ROW.H : r >= ROW.L;
  };
  function stackOK(S, h, extra, ignoreIds) {
    let n = 0, army = false;
    if (S.opts && S.opts.o && S.opts.o.nat) { const ns = new Set(); for (const id of S._occ[h]) { if (ignoreIds && ignoreIds.includes(id)) continue; const u = U(id); if (u.side === 'A' && MINOR[u.nat]) ns.add(u.nat); } for (const id of extra) { const u = U(id); if (u.side === 'A' && MINOR[u.nat]) ns.add(u.nat); } if (ns.size > 1) return false; }
    for (const id of S._occ[h]) { if (ignoreIds && ignoreIds.includes(id)) continue; const u = U(id); if (exempt(u)) continue; n++; if (T.usize(u) >= 4) army = true; }
    for (const id of extra) { const u = U(id); if (exempt(u)) continue; n++; if (T.usize(u) >= 4) army = true; }
    return n <= (army ? 2 : 3);
  }
  T.stackOK = stackOK;

  // 26.10 movimiento estratégico
  function adjEnemyRC(S, sd, h, self) {
    const ec = sd === 'A' ? 2 : 1, isRC = g => LAND[g] && (RAILN[g].length || CITY[g] || OIL[g]) && S.ctrl[g] === ec;
    if (self && isRC(h)) return true;
    for (const g of NB[h]) if (isRC(g)) return true; return false;
  }
  T.canStrat = function (S, id) {
    const q = S.u[id], u = U(id); if (!T.opt(S, 'strat') || S.over || S.pendDebt || S.phase !== 'move' || S.imp !== 1 || S.turn < 2 || !q || q.st !== 'map' || u.side !== S.side) return false;
    if (q.mv || q.rail || q.va || ['hq', 'leader', 'worker', 'partisan'].includes(u.kind)) return false;
    if (getZoc(S, other(u.side))[q.h]) return false;
    return !adjEnemyRC(S, u.side, q.h, false);
  };
  T.fortToggle = function (S, id) { if (!S.fortC || !S.fortC[id] || S.u[id].side === undefined && 0) return false; S.fortWant = S.fortWant || {}; S.fortWant[id] = S.fortWant[id] ? 0 : 1; return true; };
  T.setStrat = function (S, id, on) { const q = S.u[id]; if (on && !T.canStrat(S, id)) return false; if (q) q.stratReq = on ? 1 : 0; return true; };
  // alcance de movimiento terrestre -> Map hex => {c, p}
  const legKey = S => S.turn * 8 + S.imp * 2 + (S.side === 'A' ? 0 : 1);
  T.moveCont = (S, id) => { const q = S.u[id]; return !!(q && q.mv && q.mpk === legKey(S) && !q.mstop && !q.rail && !q.va && !q.att && !q.strat && !q.stratReq && S.phase === 'move' && U(id).side === S.side); };
  T.reach = function (S, id) {
    const q = S.u[id], u = U(id), sd = u.side; const out = new Map();
    const cont = T.moveCont(S, id); // el jugador elige la ruta: una unidad puede seguir moviéndose, hexágono a hexágono, mientras le quede capacidad de movimiento
    if (q.st !== 'map' || (q.mv && !cont) || q.rail || q.va) return out;
    const A = T.allow(S, id) - (cont ? q.mpu : 0); if (A <= 0) return out;
    const ez = getZoc(S, other(sd)), start = q.h;
    if (!cont && (ez[start] || q.zs) && S.imp === 2) return out; // 8.4: aunque la ZC desaparezca por una VA
    if (u.kind === 'hq') { /* sin cambios */ }
    out.set(start, { c: 0, p: -1 });
    let fr = [start];
    for (let step = 1; step <= A; step++) {
      const nx = [];
      for (const h of fr) {
        const info = out.get(h);
        if (h !== start && (info.stop)) continue;
        for (const n of NB[h]) {
          if (!LAND[n] || out.has(n) && out.get(n).c <= step || (S.surr.FN && T.finSet().has(n))) continue; // 24.5: nadie entra en Finlandia
          if (S._occ[n].length && enemyAt(S, n, sd)) continue;
          if (!T.natOK(S, id, n) || T.hungBlock(S, n, id) || T.bgBlock(S, n)) continue;
          const inz = ez[n] === 1;
          if (inz && q.va2) continue; // 16.2
          if (inz && u.gb && u.nat !== 'SS') continue; // 26.4.1: los GB (salvo los de las SS) no pueden entrar en una ZC enemiga
          if (q.stratReq && (inz || adjEnemyRC(S, sd, n, true))) continue;
          if (ez[start] && ez[h] && inz && h === start) continue; // 8.3
          if ((u.kind === 'hq' || u.kind === 'leader') && inz && !S._occ[n].some(x => U(x).kind !== 'hq')) continue; // 11.1 / 26.16: solo con una unidad amiga que no sea CG
          if (out.has(n)) continue;
          const stop = inz || stopsIn(u, n, S.wx) || T.STRAIT.has(h * 4096 + n);
          out.set(n, { c: step, p: h, stop });
          nx.push(n);
        }
      }
      fr = nx; if (!fr.length) break;
    }
    // destinos legales (apilamiento)
    for (const [h] of out) if (h !== start && !stackOK(S, h, [id])) out.get(h).noEnd = true;
    return out;
  };
  T.pathTo = function (reach, h) { const p = []; while (h >= 0) { p.push(h); h = reach.get(h).p; } return p.reverse(); };

  // ---- ferrocarril
  T.axRailHas = (S, h) => S.axr[h] === 1;
  T.ownRail = function (S, sd, h) {
    if (!RAILN[h].length) return false;
    if (sd === 'A') return S.axr[h] === 1;
    return S.axr[h] !== 1 && S.ctrl[h] === 2; // 9.3.2: hexágonos controlados con ferrocarril propio
  };
  T.railCap = S => S.side === 'A' ? (S.wx === 'N' ? 3 : 6) : 5;
  // 8.6: el tramo GG19–HH21 solo vale para transporte ferroviario; 9.3.4: ferrocarril fuera del mapa por los márgenes
  let MARG = null;
  function railNbrs(S, sd, h) {
    const l = RAILN[h].slice();
    if (D.hexes[h].l === 'GG19') l.push(LAB.HH21); else if (D.hexes[h].l === 'HH21') l.push(LAB.GG19);
    if (!MARG) { MARG = { A: [], S: [] }; D.hexes.forEach((x, i) => { if (!RAILN[i].length || !LAND[i]) return; if (T.WEST[i]) MARG.A.push(i); if (T.EAST[i] || T.letterOf(i) === 'QQ') MARG.S.push(i); }); }
    const m = MARG[sd];
    const own0 = S.mgOwn && S.mgOwn[sd]; // 9.3.4: salida y entrada ya eran propias antes del turno
    if (m.includes(h) && own0 && own0[h] && !S._occ[h].some(x => U(x).kind === 'partisan')) for (const o of m) if (o !== h && own0[o] && !S._occ[o].some(x => U(x).kind === 'partisan')) l.push(o);
    return l;
  }
  T.railReach = function (S, id) {
    const q = S.u[id], u = U(id), sd = u.side; const out = new Map();
    if (S.imp !== 1 || q.st !== 'map' || q.mv || q.rail || q.va || u.kind === 'hq' || u.kind === 'worker' || u.kind === 'partisan') return out;
    if (!q.free && S.railUsed >= T.railCap(S)) return out;
    if (!T.ownRail(S, sd, q.h)) return out;
    const ez = getZoc(S, other(sd)); if (ez[q.h]) return out;
    out.set(q.h, { c: 0, p: -1 }); let fr = [q.h];
    while (fr.length) {
      const nx = [];
      for (const h of fr) for (const n of railNbrs(S, sd, h)) {
        if (out.has(n) || !LAND[n] || (S.surr.FN && T.finSet().has(n)) || !T.natOK(S, id, n) || T.hungBlock(S, n, id) || T.bgBlock(S, n) || T.romBlock(S, h, n) || !T.ownRail(S, sd, n) || ez[n] || (S._occ[n].length && enemyAt(S, n, sd)) || (S.turn === 1 && sd === 'A' && T.opt(S, 'v282') && T.romSet().has(n))) continue; // 28.2: sin ferrocarril a Rumanía el 1.er turno
        out.set(n, { c: out.get(h).c + 1, p: h }); nx.push(n);
      }
      fr = nx;
    }
    for (const [h] of out) if (h !== q.h && !stackOK(S, h, [id])) out.get(h).noEnd = true;
    return out;
  };

  // ---- transporte marítimo (regla 10)
  const SEAS = { b: ['F17', 'D15', 'B14', 'E10'], s: ['DD24', 'JJ23', 'II14'] };
  let WCOMP = null;
  function waterComp() { // componentes de agua: Báltico {0,2,3}, Negro/Azov {7,8}
    if (WCOMP) return WCOMP; const comp = new Array(N).fill(-1); let c = 0;
    for (let i = 0; i < N; i++) { if (LAND[i] || comp[i] >= 0) continue; const st = [i]; comp[i] = c; while (st.length) { const h = st.pop(); for (const x of NB[h]) if (!LAND[x] && comp[x] < 0) { comp[x] = c; st.push(x); } } c++; }
    const sea = {}; for (const k of ['b', 's']) for (const l of SEAS[k]) for (const x of NB[LAB[l]]) if (!LAND[x]) sea[comp[x]] = k;
    WCOMP = { comp, sea }; return WCOMP;
  }
  T.seaOf = h => { const l = D.hexes[h].l; return SEAS.b.includes(l) ? 'b' : SEAS.s.includes(l) ? 's' : null; };
  T.coastSea = h => { if (!LAND[h]) return null; const W = waterComp(); for (const x of NB[h]) if (!LAND[x] && W.sea[W.comp[x]]) return W.sea[W.comp[x]]; return null; };
  const seaOk = (S, sd, sea) => !(sea === 'b' && sd === 'S' && S.ctrl[LAB.E10] !== 2);
  const isPort = (S, sd, h) => (T.seaOf(h) !== null) && S.ctrl[h] === (sd === 'A' ? 1 : 2);
  // opciones desde la posición actual (mapa) o desde el RUFM: Map hex -> 'xfer' | 'evac' | 'inv'
  function seaOpts(S, id, src) {
    const q = S.u[id], u = U(id), sd = u.side, out = new Map(); if (S.over || S.pendDebt) return out;
    if (['leader', 'worker', 'partisan'].includes(u.kind) || (u.kind === 'hq' && (S.imp !== 2 || src !== 'map'))) return out; // 11.1: los CG solo usan el transporte marítimo en el 2.º impulso
    if (src === 'map') { if (q.st !== 'map' || q.mv || q.rail || q.va || T.allow(S, id) <= 0) return out; }
    else if (q.st !== 'rufm' || T.allow(S, id) <= 0) return out; // 10.1: la unidad que no puede moverse en este impulso tampoco se transporta (también desde el RUFM)
    S.seaUsed = S.seaUsed || {}; const own = sd === 'A' ? 1 : 2;
    const seas = []; // mares desde los que se puede salir
    if (src === 'map') { const sx = T.coastSea(q.h); if (!sx) return out; seas.push(sx); } else seas.push('b', 's');
    for (const sea of seas) {
      if (sea === 's' && sd === 'A' && T.neutralOn(S)) continue; // 28.6: sin transporte marítimo del Eje en el mar Negro con Rumanía neutral
      if (S.seaUsed[sd + sea] || !seaOk(S, sd, sea)) continue;
      const fromPort = src === 'rufm' || isPort(S, sd, q.h) && T.seaOf(q.h) === sea;
      const kind = fromPort ? 'xfer' : 'evac';
      for (const l of SEAS[sea]) { const h = LAB[l]; if (src === 'map' && h === q.h) continue; if (h === LAB.B14 && sd === 'A' && T.opt(S, 'nat') && (u.kind === 'armor' || (S.helsea || 0) >= 2)) continue; if (S.ctrl[h] !== own || S._occ[h].some(x => enemyAt(S, h, sd)) || !stackOK(S, h, [id])) continue; out.set(h, kind); }
      // invasión: solo en el mar Negro/Azov, desde puerto propio o RUFM, 2 por partida, no antes de julio de 1941 (Eje)
      if (sea === 's' && fromPort && ((S.inv && S.inv[sd]) || 0) < T.invMax(S, sd) && !(sd === 'A' && S.turn < 2) && !(T.opt(S, 'nav') && (S.wx === 'N' || !['inf', 'mtn', 'lw'].includes(u.kind)))) {
        for (let h = 0; h < N; h++) { if (!LAND[h] || T.coastSea(h) !== 's' || out.has(h) || (S.surr.FN && T.finSet().has(h))) continue; if (S._occ[h].some(x => enemyAt(S, h, sd)) || !stackOK(S, h, [id])) continue; out.set(h, 'inv'); }
      }
    }
    return out;
  }
  T.seaReach = (S, id) => seaOpts(S, id, 'map');
  T.rufmSea = (S, id) => seaOpts(S, id, 'rufm');
  // evacuación al RUFM (10.3.3) y transferencia puerto→RUFM (10.3.1)
  T.canSeaRufm = function (S, id) {
    const q = S.u[id], u = U(id); if (S.over || S.pendDebt || S.phase !== 'move' || u.side !== S.side || q.st !== 'map' || q.mv || q.rail || q.va || T.allow(S, id) <= 0 || ['hq', 'leader', 'worker', 'partisan'].includes(u.kind)) return false;
    const sea = T.coastSea(q.h); S.seaUsed = S.seaUsed || {}; return !!sea && !S.seaUsed[u.side + sea] && seaOk(S, u.side, sea);
  };
  T.seaOdds = function (S, id, dest) {
    const q = S.u[id], u = U(id), sd = u.side; const opts = q.st === 'rufm' ? seaOpts(S, id, 'rufm') : seaOpts(S, id, 'map');
    let kind = dest !== undefined && opts.get(dest) || 'xfer', sea = dest !== undefined && dest >= 0 ? (kind === 'inv' ? 's' : T.seaOf(dest)) : T.coastSea(q.h);
    if (dest === -1) { sea = T.coastSea(q.h); kind = isPort(S, sd, q.h) ? 'xfer' : 'evac'; }
    if (!sea) sea = 's';
    let m = 0; for (const l of SEAS[sea]) if (S.ctrl[LAB[l]] === (sd === 'A' ? 1 : 2)) m++;
    let lim = (sea === 'b' ? 2 : 3) + m; if (sea === 's' && sd === 'S' && T.neutralOn(S)) lim = 6; if (sea === 'b' && sd === 'S') lim -= 2; if (kind === 'evac') lim -= 1;
    return { lim, sea, kind };
  };
  T.seaOpts = seaOpts;
  T.sea = function (S, id, dest) { // dest = hex o -1 (RUFM)
    const q = S.u[id], u = U(id); if (S.over || u.side !== S.side || S.phase !== 'move') return null;
    const src = q.st === 'rufm' ? 'rufm' : 'map';
    if (dest === -1) { if (src !== 'map' || !T.canSeaRufm(S, id)) return null; } else if (!seaOpts(S, id, src).has(dest)) return null;
    const o = T.seaOdds(S, id, dest), die = d6(S), from = q.h; S.seaUsed[u.side + o.sea] = 1;
    if (dest === LAB.B14 && u.side === 'A') S.helsea = (S.helsea || 0) + 1;
    if (o.kind === 'inv') { S.inv = S.inv || { A: 0, S: 0 }; S.inv[u.side]++; }
    const rname = o.kind === 'inv' ? 'invasión' : o.kind === 'evac' ? 'evacuación' : 'transferencia';
    if (die <= o.lim) {
      if (dest === -1) { setLoc(S, id, -1); q.st = 'rufm'; ev(S, { t: 'kill', id, h: from, s: u.side, rufm: 1 }); log(S, u.name + ' por mar al RUFM (' + rname + ', dado ' + die + ' ≤ ' + o.lim + ')', 'mv'); return { ok: true, die, lim: o.lim, kind: o.kind }; }
      q.st = src === 'rufm' ? 'oob' : q.st; setLoc(S, id, dest); q.mv = 1; q.rail = 1; q.free = 0; q.arrT = S.turn;
      if (o.kind === 'inv') { q.invT = S.turn; q.invPrev = S.ctrl[dest]; S.ctrl[dest] = u.side === 'A' ? 1 : 2; }
      ev(S, { t: 'sea', id, a: from, b: dest }); log(S, u.name + (src === 'rufm' ? ' desde el RUFM' : '') + ' por mar (' + rname + '): ' + (from >= 0 ? T.hexName(from) + ' → ' : '') + T.hexName(dest) + ' (dado ' + die + ' ≤ ' + o.lim + ')', 'mv'); return { ok: true, die, lim: o.lim, kind: o.kind };
    }
    if (src === 'map') killUnit(S, id); else { q.st = 'pool'; } // 10.6: vuelve a la reserva de reemplazos
    log(S, u.name + ' se hunde en el transporte marítimo (' + rname + ', dado ' + die + ' > ' + o.lim + ')', 'big'); return { ok: false, die, lim: o.lim, kind: o.kind };
  };

  // ---- suministro
  // 17.2.1 ciudades controladas y 17.2.2 hexágonos de ferrocarril unidos por línea continua controlada a una ciudad propia o a un margen propio
  function railSrc(S, sd) {
    S._rs = S._rs || {}; if (S._rs[sd]) return S._rs[sd];
    const my = sd === 'A' ? 1 : 2, ez = getZoc(S, other(sd)), set = new Uint8Array(N); let fr = [];
    const okh = h => RAILN[h].length && LAND[h] && !(T.neutralOn(S) && rmhu(h)) && S.ctrl[h] === my && !(S._occ[h].length && enemyAt(S, h, sd)) && (!ez[h] || S._occ[h].length > 0);
    const margin = h => sd === 'A' ? !!T.WEST[h] : (!!T.EAST[h] || T.letterOf(h) === 'QQ');
    for (let h = 0; h < N; h++) if (okh(h) && (CITY[h] >= 1 || margin(h))) { set[h] = 1; fr.push(h); }
    while (fr.length) { const nx = []; for (const h of fr) for (const n of RAILN[h]) if (!set[n] && okh(n) && !(CITY[n] && S.ctrl[n] !== my)) { set[n] = 1; nx.push(n); } fr = nx; }
    S._rs[sd] = set; return set;
  }
  function isSource(S, sd, h) { return (CITY[h] >= 1 && S.ctrl[h] === (sd === 'A' ? 1 : 2)) || railSrc(S, sd)[h] === 1; }
  T.isSource = isSource;
  T.supplied = function (S, id) {
    S._sup = S._sup || {}; if (S._sup[id] !== undefined) return S._sup[id];
    const q = S.u[id], u = U(id), sd = u.side; let res = false;
    if (q.st !== 'map') return false;
    if (u.cond === 'ak') return true; // 28.5: siempre suministrado
    if (q.invT !== undefined && S.turn <= q.invT) return true; // 17.2 / 10.3.2: exenta en el turno de la invasión; se comprueba al final del turno siguiente
    if (u.kind === 'para' && q.para) return true;
    const R = S.wx === 'N' ? 4 : 8, ez = getZoc(S, other(sd));
    const seen = new Map([[q.h, 0]]); let fr = [q.h];
    if (isSource(S, sd, q.h)) res = true;
    for (let d = 1; d <= R && !res && fr.length; d++) {
      const nx = [];
      for (const h of fr) for (const n of NB[h]) {
        if (seen.has(n) || !LAND[n]) continue;
        const o = S._occ[n];
        if (o.length && enemyAt(S, n, sd)) { if (U(o[0]).kind === 'partisan' && sd === 'A' && isSource(S, sd, n)) { res = true; break; } continue; }
        if (ez[n]) { if ((CITY[n] >= 1 && S.ctrl[n] === (sd === 'A' ? 1 : 2)) || railSrc(S, sd)[n] === 1) { res = true; break; } continue; } // un hexágono ferroviario fuente ocupado por unidades propias en ZC es fuente (17.2.2, igual que railSrc) // 17.2.3: la línea no atraviesa ZC enemigas (solo la ciudad fuente y la unidad pueden estar en ellas)
        if (CITY[n] >= 1 && S.ctrl[n] !== (sd === 'A' ? 1 : 2)) continue;
        seen.set(n, d); if (isSource(S, sd, n)) { res = true; break; } nx.push(n);
      }
      fr = nx;
    }
    S._sup[id] = res; return res;
  };

  // ---------------------------------------------------------- nueva partida
  T.newGame = function (opts) {
    opts = opts || {};
    const S = { v: 1, turn: 1, side: 'A', imp: 1, phase: 'move', wx: 'C', wdrm: 0, u: {}, ctrl: new Array(N).fill(2), axr: new Array(N).fill(0),
      log: [], cur: [], last: [], lastSide: null, over: null, rng: (opts.seed || (Date.now() & 0x7fffffff)) | 0, rp: 0, railUsed: 0, air: { A: 0, S: 0 }, airUsed: 0,
      manArr: opts.man || null, leaderPen: { A: 0, S: 0 }, debt: { A: 0, S: 0 }, pendDebt: 0, surr: { FN: 0, RM: 0, HU: 0, IT: 0 }, sd: [], opts: opts, stats: { A: { lost: 0, kills: 0 }, S: { lost: 0, kills: 0 } }, arrived: {} };
    for (let i = 0; i < N; i++) { S.ctrl[i] = T.isAxisSide(i) ? 1 : 2; }
    D.units.forEach(u => {
      const q = { h: -1, st: 'oob', mv: 0, rail: 0, va: 0, att: 0, free: 0 };
      const dep = D.deploy[u.id];
      if (dep !== undefined) { q.h = LAB[dep]; q.st = 'map'; }
      else if (u.turn) q.st = 'arr';
      S.u[u.id] = q;
    });
    rebuild(S);
    const sc = T.scenOf(S);
    if (sc.deploy) deployScenario(S, sc);
    if (sc.t0 > 1 || sc.wdrm !== undefined) { S.turn = sc.t0; S.wdrm = sc.wdrm || 0; }
    if (T.opt(S, 'v286d') && S.opts.scen === 'full') { S.turn = 0; S.f0 = 0; S.wdrm = 0; } // 28.6 Diversión mediterránea: la partida empieza en MAR-ABR 1941
    if (sc.inv) S.invLim = { A: sc.inv.A, S: sc.inv.S };
    S.opts.t1 = sc.t1;
    if (opts.hist && T.histOn) { /* tiempo histórico (26.3) se aplica en weatherRoll */ }
    if (S.opts.scen === 'estalla' && S.u.S065) { S.u.S065.st = 'gone'; }
    if (T.opt(S, 'v286i') && S.opts.o && S.opts.o.v286t) S.opts.o.v286t = 0; // 28.6: Túnez no puede activarse tras la claudicación italiana
    if (T.opt(S, 'v287')) { const SC = ['nopurge', 'trucks', 'stalin', 'fin', 'evac', 'resist']; S.chit = { S: SC[Math.floor(rnd(S) * SC.length)], A: ['okh', 'hbomb', 'yugo', 'vlasov', 'ukr'][Math.floor(rnd(S) * 5)] }; }
    T.applyVar(S);
    if (T.opt(S, 'v286i') || T.opt(S, 'v286d')) for (const u of D.units) if (u.nat === 'IT') { const q = S.u[u.id]; q.st = 'gone'; q.h = -1; } // 28.6: sin italianos
    if (S.chit && S.chit.S === 'fin' && T.opt(S, 'v287')) { S.surr.FN = 1; for (const u of D.units) if (u.nat === 'FN') { const q = S.u[u.id]; q.st = 'gone'; q.h = -1; } } // 28.7: Finlandia neutral
    for (const u of D.units) { // 28: unidades de variante
      if (!u.v && !u.nv) continue; const q = S.u[u.id];
      if ((u.chit && !(S.chit && (S.chit.A === u.chit || S.chit.S === u.chit))) || (u.v && !T.opt(S, u.v)) || (u.nv && T.opt(S, u.nv)) || (u.v && sc.deploy && (u.turn === undefined || u.turn < sc.t0))) { q.st = 'gone'; q.h = -1; }
    }
    rebuild(S);
    S.vpx = 0;
    if (T.opt(S, 'wopt') && (opts.bid | 0) > 0) { // 26.14
      const n = sc.t1 - sc.t0 + 1; let q = Math.floor(opts.bid / n); const pick = [];
      for (const id of ['S904', 'S902', 'S903', 'S900', 'S901']) { const cf = U(id).cf; if (q >= cf) { pick.push(id); q -= cf; } }
      const cs = D.hexes.map((h, i) => i).filter(i => CITY[i] && S.ctrl[i] === 2 && !S._occ[i].length);
      pick.forEach((id, k) => { const h = cs[Math.floor(k * cs.length / pick.length)]; if (h !== undefined) setLoc(S, id, h); });
    }
    if (opts.o && (opts.o.hung || opts.o.v286d) && !sc.deploy) { // 26.11: nadie despliega en Hungría; en Rumanía solo las unidades «R»
      const HS = new Set([...T.hungSet(), ...T.romSet()]);
      for (const id in S.u) { const q = S.u[id]; if (q.st !== 'map' || !HS.has(q.h) || (!opts.o.v286d && U(id).start === 'R' && T.romSet().has(q.h)) || (opts.o.v286d && ((U(id).nat === 'RM' && T.romSet().has(q.h)) || (U(id).nat === 'HU' && T.hungSet().has(q.h))))) continue; let best = -1, bd = 99; for (let h = 0; h < N; h++) { if (!LAND[h] || ((U(id).start === 'R' && !opts.o.v286d) ? !T.romSet().has(h) : HS.has(h)) || (!T.isAxisSide(h) && !T.romSet().has(h)) || S._occ[h].some(x => U(x).side !== U(id).side)) continue; const d = T.dist(q.h, h); if (d < bd && stackOK(S, h, [id])) { bd = d; best = h; } } if (best >= 0) setLoc(S, id, best); }
    }
    if (setup41(S)) deploy41(S);
    for (let h = 0; h < N; h++) if (RAILN[h].length && S.ctrl[h] === 1) S.axr[h] = 1;
    S.axr = S.axr.slice();
    if (S.chit && S.chit.S === 'resist' && T.opt(S, 'v287')) for (const id of ['S059', 'S074', 'S075', 'S062', 'S064', 'S065']) if (S.u[id]) { S.u[id].st = 'gone'; S.u[id].h = -1; } // 28.7.5: los paracaidistas entran como partisanos (resistencia eficaz)
    for (const u of D.units) if (u.vl || u.uk) { const q = S.u[u.id]; q.st = 'gone'; q.h = -1; } // 28.7 Vlasov: las fichas ROA se incorporan al rendirse unidades soviéticas
    S.sov0 = []; for (let h = 0; h < N; h++) if (CITY[h] >= 1 && S.ctrl[h] === 2 && !(D.ctry && ['HU', 'RM', 'BG'].some(k => (D.ctry[k] || []).includes(D.hexes[h].l)))) S.sov0.push(h);
    // Hitler en Berlín, Stalin/Stavka en Moscú si no están
    startTurn(S);
    return S;
  };

  // ---------------------------------------------------------- escenarios (cap. 27)
  const SC = {
    full:    { name: 'Campaña completa', t0: 1, t1: 25 },
    estalla: { name: 'Estalla la tormenta', t0: 1, t1: 5, line: 'fb', vp: -1, inv: { A: 1, S: 1 }, nosd: 1 },
    barb:    { name: 'Operación Barbarossa', t0: 1, t1: 10, line: 'fb', vp: 4 },
    fb:      { name: 'Fall Blau', t0: 7, t1: 14, line: 'fb', vp: 4, wdrm: -1, inv: { A: 1, S: 1 }, deploy: 1 },
    zit:     { name: 'Operación Zitadelle', t0: 13, t1: 18, line: 'zit', vp: -6, wdrm: 0, inv: { A: 0, S: 1 }, deploy: 1 },
    bag:     { name: 'Operación Bagratión', t0: 19, t1: 25, wdrm: 1, inv: { A: 0, S: 0 }, deploy: 1, first: 'S' }
  };
  T.SC = SC;
  // 26.8 puja: PR adicionales soviéticos repartidos de forma uniforme (prioridad a los primeros turnos); negativos: se restan desde el último turno
  T.bidExtra = function (S, t) {
    const b = (S.opts && S.opts.bid) | 0; if (!b) return 0;
    const sc = T.scenOf(S), n = sc.t1 - sc.t0 + 1, i = t - sc.t0; if (i < 0 || i >= n) return 0;
    if (b > 0 && T.opt(S, 'wopt')) return i < b % n ? 1 : 0; // 26.14: la parte entera llega en forma de trabajadores
    if (b > 0) return Math.floor(b / n) + (i < b % n ? 1 : 0);
    const m = -b, full = Math.floor(m / n), rem = m % n; return -(full + (i >= n - rem ? 1 : 0));
  };
  T.invMax = (S, sd) => (S.invLim ? S.invLim[sd] : (T.opt(S, 'nav') ? (sd === 'A' ? 1 : 2) : 2));
  T.scenOf = S => SC[(S.opts && S.opts.scen) || 'full'] || SC.full;
  T.opt = (S, k) => !!(S.opts && S.opts.o && S.opts.o[k]);
  function westSet(key) { const sc = D.scen[key]; if (!sc._w) sc._w = new Set(sc.west.map(l => LAB[l]).filter(x => x !== undefined)); return sc._w; }
  // 27.1.2 puntos de victoria: ciudades principales y petróleo 2, secundarias 1
  T.vpOf = h => OIL[h] ? 2 : CITY[h] === 2 ? 2 : CITY[h] === 1 ? 1 : 0;
  T.vp = function (S) {
    const sc = T.scenOf(S); if (!sc.line) return null;
    const W = westSet(sc.line); let a = 0, s = 0; const list = [];
    for (let h = 0; h < N; h++) {
      const v = T.vpOf(h); if (!v) continue;
      if (!W.has(h) && S.ctrl[h] === 1) { a += v; list.push({ h, v }); }
      if (W.has(h) && S.ctrl[h] === 2) { s += v; list.push({ h, v: -v }); }
    }
    const x = S.vpx || 0;
    return { net: a - s + x, axis: a, sov: s, extra: x, list, goal: sc.vp };
  };
  const GRP = { A: { F: 0, N: 1, C: 2, S: 3, I: 3, R: 4, H: 4.4 }, S: { L: 0, B: 1, W: 2, C: 3, M: 3.4, K: 4, O: 5 } };
  function grpRank(u) {
    const p = u.img.split('-'); let g = p[1] || '';
    if (u.kind === 'hq' && u.side === 'A') return { North: 1, Center: 2, South: 3 }[p[2]] || 2;
    const r = GRP[u.side][g]; return r === undefined ? 2.5 : r;
  }
  function deployScenario(S, sc) {
    const key = S.opts.scen, F = D.scen[key], W = westSet(key), T0 = sc.t0;
    const inA = new Set(F.A), inS = new Set(F.S), inSr = new Set(F.surr);
    const todo = { A: [], S: [] };
    for (const id in S.u) {
      const u = U(id), q = S.u[id]; q.h = -1; q.st = 'oob';
      if (inSr.has(id)) q.st = 'surr';
      else if (inA.has(id) || inS.has(id)) { if (u.kind === 'partisan' || u.kind === 'para') q.st = 'arr'; else { q.st = 'pend'; todo[u.side].push(id); } }
      else if (u.turn !== undefined ? u.turn < T0 : D.deploy[id] !== undefined) q.st = (u.kind === 'worker' || u.kind === 'leader' || u.kind === 'para' || u.kind === 'partisan') ? 'gone' : 'pool';
      else if (u.turn !== undefined) q.st = 'arr';
    }
    // regiones controladas (27.1.1)
    for (let h = 0; h < N; h++) S.ctrl[h] = W.has(h) ? 1 : 2;
    S.surr = { FN: 0, RM: 0, HU: 0, IT: 0 };
    rebuild(S);
    const sdOf = h => W.has(h) ? 'A' : 'S';
    const Y = h => D.hexes[h].y;
    const finZ = (() => { const z = new Set(T.finSet()); for (let h = 0; h < N; h++) { const l = T.letterOf(h), n = T.numOf(h); if (l.length === 1 && ((l <= 'D' && n <= 14) || (l === 'E' && n <= 10))) z.add(h); } return z; })();
    const okAt = (id, h) => { const u = U(id); if (!LAND[h] || sdOf(h) !== u.side || S._occ[h].some(x => U(x).side !== u.side)) return false; if (u.side === 'A' && u.nat !== 'FN' && finZ.has(h)) return false; return T.natOK(S, id, h) && stackOK(S, h, [id]); };
    const put = (id, h) => { S.pendTmp = 1; setLoc(S, id, h); S.u[id].free = 0; };
    const take = (arr, id) => { const k = arr.indexOf(id); if (k >= 0) arr.splice(k, 1); };
    // jefes y capitales
    const fix = (id, lab) => { if (S.u[id] && S.u[id].st === 'pend') { put(id, LAB[lab]); take(todo[U(id).side], id); } };
    fix('A049', 'E31'); fix('S000', 'R9'); fix('S001', 'R9');
    const army = todo.S.find(i => U(i).kind === 'inf' && U(i).cf === 5 && U(i).mf === 3 && stackOK(S, LAB.R9, [i]));
    if (army) { put(army, LAB.R9); take(todo.S, army); }
    // trabajadores: uno por ciudad soviética
    const wk = todo.S.filter(i => U(i).kind === 'worker'); wk.forEach(i => take(todo.S, i));
    const cityHome = { 'SU-Workers-Moscow': 'R9', 'SU-Workers-Leningrad': 'E10', 'SU-Workers-Stalino': 'FF16', 'SU-Workers-Kharkov': 'AA14', 'SU-Workers-Kiev': 'W19' };
    const hasW = h => S._occ[h].some(x => U(x).kind === 'worker');
    const rest = [];
    for (const id of wk) { const lab = cityHome[U(id).img]; const h = lab && LAB[lab]; if (h !== undefined && S.ctrl[h] === 2 && !hasW(h)) put(id, h); else rest.push(id); }
    const cities = ['II7', 'CC4', 'U1', 'AA9', 'DD18', 'II14', 'PP5', 'C1', 'W19', 'AA14', 'FF16', 'DD24', 'JJ23', 'NN16', 'E10', 'R9'].map(l => LAB[l]).filter(h => h !== undefined && S.ctrl[h] === 2);
    rest.sort((a, b) => U(a).cf - U(b).cf);
    for (const id of rest) { const h = cities.find(c => !hasW(c)); if (h !== undefined) put(id, h); else S.u[id].st = 'gone'; }
    if (!sc.noStal && S.opts.scen === 'fb' && !hasW(LAB.II7)) { const w = Object.keys(S.u).find(i => U(i).kind === 'worker' && S.u[i].st === 'map' && U(i).cf === 1 && !['R9', 'E10'].includes(T.hexLabel ? T.hexLabel(S.u[i].h) : '') && S.ctrl[S.u[i].h] === 2); if (w) { setLoc(S, w, LAB.II7); } }
    // despliegue en línea
    const dep = side => {
      const own = h => LAND[h] && sdOf(h) === side;
      const front = []; for (let h = 0; h < N; h++) if (own(h) && NB[h].some(n => LAND[n] && sdOf(n) !== side)) front.push(h);
      front.sort((a, b) => Y(a) - Y(b));
      const fset = new Set(front);
      const isInf = u => ['inf', 'mtn', 'lw'].includes(u.kind);
      const byRank = (a, b) => grpRank(U(a)) - grpRank(U(b)) || U(a).cf - U(b).cf;
      let q1 = todo[side].filter(i => isInf(U(i))).sort(byRank), q2 = todo[side].filter(i => !isInf(U(i))).sort(byRank);
      const pull = h => { // primera unidad de la cola que puede ocupar h
        for (const qq of [q1, q2]) { const k = qq.findIndex(i => okAt(i, h)); if (k >= 0) return qq.splice(k, 1)[0]; }
        return null;
      };
      let miss = 0;
      for (const f of front) {
        const z = getZoc(S, side);
        if (z[f] || S._occ[f].length) continue;
        let best = -1, bs = -1;
        for (const p of [f].concat(NB[f])) {
          if (!own(p) || S._occ[p].length >= 3) continue;
          let sc2 = 0; for (const x of [p].concat(NB[p])) if (fset.has(x) && !z[x] && !S._occ[x].length) sc2++;
          if (sc2 > bs || (sc2 === bs && p === f)) { bs = sc2; best = p; }
        }
        let id = best >= 0 ? pull(best) : null;
        if (id === null) { for (const p of [f].concat(NB[f])) { if (!own(p)) continue; id = pull(p); if (id !== null) { best = p; break; } } }
        if (id === null) { miss++; continue; }
        put(id, best);
      }
      // segunda línea: distancia al frente
      const dist = new Map(); let fr = front.slice(); front.forEach(h => dist.set(h, 0));
      for (let d = 1; d <= 6; d++) { const nx = []; for (const h of fr) for (const n of NB[h]) if (own(n) && !dist.has(n)) { dist.set(n, d); nx.push(n); } fr = nx; }
      const left = q1.concat(q2).sort(byRank);
      const cand = d0 => [...dist.keys()].filter(h => dist.get(h) >= d0[0] && dist.get(h) <= d0[1]).sort((a, b) => Y(a) - Y(b));
      const C1 = cand([0, 2]), C2 = cand([2, 4]), C3 = cand([1, 6]);
      left.forEach((id, k) => {
        const u = U(id), list = isInf(u) ? C1 : C2; let placed = false;
        for (const L of [list, C3]) {
          if (!L.length) continue;
          const t = Math.floor((k + 0.5) / left.length * L.length);
          let bestH = -1, bsc = 1e9;
          for (let j = Math.max(0, t - 40); j < Math.min(L.length, t + 40); j++) { const h = L[j]; if (!okAt(id, h)) continue; const sc3 = S._occ[h].length * 1000 + Math.abs(j - t); if (sc3 < bsc) { bsc = sc3; bestH = h; } }
          if (bestH >= 0) { put(id, bestH); placed = true; break; }
        }
        if (!placed) { S.u[id].st = 'pool'; miss++; }
      });
      if (miss) log(S, 'Despliegue: ' + miss + ' unidades sin hueco quedan en reserva (' + (side === 'A' ? 'Eje' : 'URSS') + ')', 'big');
    };
    const order = sc.first === 'S' ? ['S', 'A'] : ['A', 'S'];
    order.forEach(dep);
    // el resto de 'pend' (si lo hubiera) pasa a la reserva
    for (const id in S.u) if (S.u[id].st === 'pend') S.u[id].st = 'pool';
    S.log = []; S.cur = [];
    rebuild(S);
  }
  // 27.1.1 despliegue libre: cada jugador puede recolocar sus unidades iniciales (lado de su línea, hexágonos de la línea ocupados o en ZC propia)
  function finZone() { const z = new Set(T.finSet()); for (let h = 0; h < N; h++) { const l = T.letterOf(h), n = T.numOf(h); if (l.length === 1 && ((l <= 'D' && n <= 14) || (l === 'E' && n <= 10))) z.add(h); } return z; }
  T.beginSetup = function (S, sides) { const sc = T.scenOf(S); if ((sc.deploy || setup41(S)) && sides && sides.length) { const orig = {}; for (const id in S.u) if (S.u[id].st === 'map' && S.u[id].arrT !== S.turn) orig[id] = S.u[id].h; S.setup = { q: sides.slice(), i: 0, orig }; } };
  // 27.1.1: restaurar el despliegue automático del escenario (todas las unidades del bando, o solo la indicada)
  T.setupReset = function (S, id) {
    const sd = T.setupSide(S); if (!sd || !S.setup || !S.setup.orig) return 0; let n = 0;
    const ids = id ? [id] : T.setupUnits(S);
    for (const i of ids) { const o = S.setup.orig[i]; if (o === undefined || U(i).side !== sd || S.u[i].st !== 'map' || S.u[i].h === o) continue; setLoc(S, i, o); S.u[i].free = 0; n++; }
    bump(S); return n;
  };
  T.setupSide = S => (S.setup ? S.setup.q[S.setup.i] : null);
  T.setupUnits = function (S) { const sd = T.setupSide(S); return Object.keys(S.u).filter(id => S.u[id].st === 'map' && U(id).side === sd && S.u[id].arrT !== S.turn && U(id).kind !== 'partisan'); };
  // 3.3 / 3.4 despliegue inicial de 1941: el soviético coloca sus unidades de distrito en cualquier lugar de su distrito militar; el Eje, en Alemania, Polonia, Hungría o Rumanía («R» en Rumanía, «F» en Finlandia), nunca adyacente a una unidad enemiga
  const setup41 = S => { const sc = T.scenOf(S); return !sc.deploy && sc.t0 === 1 && !!(D.md && D.ussr); };
  T.setup41 = setup41;
  const MDS = ['L', 'B', 'W', 'K', 'O'];
  function sovSetupOK(S, id, h) {
    const u = U(id); if (!MDS.includes(u.start) || !LAND[h] || S._occ[h].some(x => U(x).side !== 'S')) return false;
    if (u.start === 'L' && T.opt(S, 'v287') && S.chit && S.chit.S === 'fin') return CITY[h] > 0 && T.inUSSR(h) && !T.mdOf(h) && stackOK(S, h, [id]); // 28.7.1: Finlandia neutral
    return T.mdOf(h) === u.start && stackOK(S, h, [id]);
  }
  function axisSetupOK(S, id, h) {
    const u = U(id); if (!LAND[h] || T.inUSSR(h) || u.kind === 'leader' || (D.ctry && (D.ctry.BG || []).includes(D.hexes[h].l))) return false;
    const fin = T.finSet().has(h), rom = T.romSet().has(h), hun = T.hungSet().has(h);
    if (u.start === 'F' || u.nat === 'FN') { if (!fin) return false; }
    else {
      if (fin) return false;
      if (T.opt(S, 'v286d')) { if (u.nat === 'RM') { if (!rom) return false; } else if (u.nat === 'HU') { if (!hun) return false; } else if (rom || hun) return false; if (T.neutBlock(S, h, id)) return false; }
      else { if (u.start === 'R' && !rom) return false; if (T.opt(S, 'hung') && (hun || (rom && u.start !== 'R'))) return false; }
    }
    if (S._occ[h].some(x => U(x).side !== 'A') || NB[h].some(n => S._occ[n].some(x => U(x).side === 'S'))) return false; // 3.4: nunca adyacente a una unidad enemiga
    return stackOK(S, h, [id]);
  }
  function nearestOK(S, id, fn) { const q = S.u[id]; let best = -1, bd = 1e9; for (let h = 0; h < N; h++) { if (h === q.h || !fn(S, id, h)) continue; const d = T.dist(q.h, h) + (S._occ[h].length ? 0.4 : 0); if (d < bd) { bd = d; best = h; } } return best; }
  function axisFix41(S) { // recoloca las unidades del Eje que no cumplan 3.4
    for (const id of Object.keys(S.u)) { const q = S.u[id], u = U(id); if (u.side !== 'A' || q.st !== 'map' || u.kind === 'leader') continue; const h0 = q.h; setLoc(S, id, -1); q.st = 'map'; q.h = h0; const ok = axisSetupOK(S, id, h0); if (ok) { q.h = -1; q.st = 'oob'; setLoc(S, id, h0); continue; } const b = nearestOK(S, id, axisSetupOK); q.h = -1; q.st = 'oob'; setLoc(S, id, b >= 0 ? b : h0); }
  }
  function deploy41(S) { // despliegue por defecto legal (los jugadores pueden cambiarlo en la fase de despliegue)
    const sov = Object.keys(S.u).filter(id => U(id).side === 'S' && S.u[id].st === 'map' && MDS.includes(U(id).start)).sort((a, b) => U(b).cf - U(a).cf);
    for (const id of sov) { const q = S.u[id], h0 = q.h; setLoc(S, id, -1); q.st = 'map'; q.h = h0; const ok = sovSetupOK(S, id, h0); if (ok) { q.h = -1; q.st = 'oob'; setLoc(S, id, h0); continue; } const b = nearestOK(S, id, sovSetupOK); q.h = -1; q.st = 'oob'; setLoc(S, id, b >= 0 ? b : h0); }
    axisFix41(S);
    for (let h = 0; h < N; h++) S.ctrl[h] = T.isAxisSide(h) ? 1 : 2; // 3.5
  }
  T.setupHexes = function (S, id) {
    const sd = T.setupSide(S), u = U(id), q = S.u[id]; if (!sd || u.side !== sd || q.st !== 'map' || q.arrT === S.turn) return [];
    if (setup41(S)) { const r = [], fn = sd === 'S' ? sovSetupOK : axisSetupOK; if (u.kind === 'worker' || u.kind === 'leader') return r; const h0 = q.h; setLoc(S, id, -1); q.st = 'map'; for (let h = 0; h < N; h++) if (h !== h0 && fn(S, id, h)) r.push(h); q.st = 'oob'; setLoc(S, id, h0); return r; }
    if (id === 'A049' || id === 'S000' || id === 'S001') return []; // hojas de escenario: Hitler empieza en Berlín; Stalin y la Stavka, en Moscú
    const W = westSet(S.opts.scen), fz = finZone(), r = [];
    for (let h = 0; h < N; h++) {
      if (!LAND[h] || h === q.h || (W.has(h) ? 'A' : 'S') !== sd || S._occ[h].some(x => U(x).side !== sd)) continue;
      if (u.kind === 'worker') { if (!CITY[h] || S._occ[h].some(x => U(x).kind === 'worker')) continue; r.push(h); continue; }
      if (sd === 'A' && u.nat !== 'FN' && fz.has(h)) continue;
      if (sd === 'A' && u.nat === 'FN' && !fz.has(h) && false) continue;
      if (!T.natOK(S, id, h) || !stackOK(S, h, [id])) continue;
      r.push(h);
    }
    return r;
  };
  T.setupMove = function (S, id, h) { if (!T.setupHexes(S, id).includes(h)) return false; setLoc(S, id, h); S.u[id].free = 0; return true; };
  T.setupCover = function (S, sd) { // hexágonos de la línea sin ocupar ni ZC propia
    if (setup41(S)) return [];
    const W = westSet(S.opts.scen), z = getZoc(S, sd), r = [];
    for (let h = 0; h < N; h++) { if (!LAND[h] || (W.has(h) ? 'A' : 'S') !== sd || !NB[h].some(n => LAND[n] && (W.has(n) ? 'A' : 'S') !== sd)) continue; if (!z[h] && !S._occ[h].length) r.push(h); }
    return r;
  };
  T.setupDone = function (S) {
    const sd = T.setupSide(S); if (!sd) return { ok: false };
    const miss = T.setupCover(S, sd); if (miss.length) return { ok: false, miss };
    if (!setup41(S) && sd === 'S') { // notas de las hojas de escenario
      if (!S._occ[LAB.R9].some(x => U(x).kind === 'inf' && U(x).cf === 5 && U(x).mf === 3)) return { ok: false, miss: [LAB.R9], why: 'Un ejército de infantería 5-3 debe empezar en Moscú (hoja del escenario)' };
      if (S.opts.scen === 'fb' && !S._occ[LAB.II7].some(x => U(x).kind === 'worker' && U(x).cf === 1)) return { ok: false, miss: [LAB.II7], why: 'Una unidad de trabajadores de valor 1 debe empezar en Stalingrado (hoja del escenario)' };
    }
    if (setup41(S)) { if (sd === 'S') axisFix41(S); else { const bad = Object.keys(S.u).filter(id => U(id).side === 'A' && S.u[id].st === 'map' && U(id).kind !== 'leader' && NB[S.u[id].h].some(n => S._occ[n].some(x => U(x).side === 'S'))); if (bad.length) return { ok: false, miss: bad.map(id => S.u[id].h), why: 'Hay unidades del Eje adyacentes a unidades soviéticas (3.4)' }; } }
    S.setup.i++; if (S.setup.i >= S.setup.q.length) S.setup = null; bump(S); return { ok: true };
  };
  T.clone = S => { const c = JSON.parse(T.save(S)); rebuild(c); return c; };
  T.save = S => JSON.stringify(S, (k, v) => k[0] === '_' ? undefined : v);
  T.load = s => { const S = typeof s === 'string' ? JSON.parse(s) : s; for (const k of ['ctrl', 'axr']) if (Array.isArray(S[k])) while (S[k].length < N) S[k].push(k === 'ctrl' ? 2 : 0); /* partidas guardadas antes de añadir los hexágonos del margen oriental */ rebuild(S); T.applyVar(S); return S; };
  // variantes del cap. 28: estadísticas alternativas (cfv) y unidades que solo existen con/sin la variante (v / nv)
  T.applyVar = function (S) {
    for (const u of D.units) { if (u.side !== 'S' || u.turn === undefined || u.turn === null) continue; if (u.turn0 === undefined) u.turn0 = u.turn; u.turn = (T.opt(S, 'v286s') && u.turn0 >= 2 && u.turn0 <= 4) ? u.turn0 - 1 : u.turn0; } // 28.6 Reacción soviética
    NOPURGE = !!(T.opt(S, 'v287') && S.chit && S.chit.S === 'nopurge'); // 28.7: sin purgas, ejércitos apilan como cuerpos
    for (const u of D.units) { if (u.side !== 'S' || !u.mf || u.kind === 'leader' || u.kind === 'hq') continue; if (u.mf0 === undefined) u.mf0 = u.mf; u.mf = u.mf0 + (T.opt(S, 'v287') && S.chit && S.chit.S === 'trucks' ? 1 : 0); } // 28.7: camiones MF+1
    for (const u of D.units) { if (!u.cfv) continue; if (u.cf0 === undefined) u.cf0 = u.cf; const k = Object.keys(u.cfv).find(x => T.opt(S, x)); u.cf = k ? u.cfv[k] : u.cf0; }
  };

  function hexArr(l) { return l.map(x => LAB[x]).filter(x => x !== undefined); }
  function entryHexes(S, id, plOver) {
    const u = U(id), sd = u.side, ez = getZoc(S, other(sd)); let c = [];
    const ok = h => LAND[h] && !(S.surr.FN && T.finSet().has(h)) && S.ctrl[h] !== (sd === 'A' ? 2 : 1) && !S._occ[h].some(x => U(x).side !== sd) && stackOK(S, h, [id]); // 20.3 / 20.4: no controlada por el enemigo: puede aparecer en ZC enemiga (en el 2.º impulso no se mueve)
    const pl = plOver || u.place;
    if (sd === 'A') {
      if (pl === 'UKR') c = [...T.ukSet()].filter(h => CITY[h] >= 1 && S.ctrl[h] === 1);
      else if (pl === 'VLASOV') c = (S.sov0 || []).filter(h => S.ctrl[h] === 1);
      else if (pl === 'WAR') c = [LAB.L26];
      else if (pl === 'BUC') c = [LAB.BB31];
      else if (pl === 'HUNG') c = [LAB.T33]; // 20.5: los húngaros llegan por el ferrocarril húngaro del margen occidental (T33)
      else if (pl === 'LAP') c = [LAB.B14];
      else if (pl === 'BERLIN') c = [LAB.E31];
      else c = D.hexes.map((h, i) => i).filter(i => T.WEST[i] && LAND[i]); // 20.5: cualquier hexágono del margen occidental
      if (T.neutralOn(S) && !(u.nat === 'RM' || u.nat === 'HU')) c = c.filter(h => !rmhu(h)); // 28.6: nada del Eje entra en países neutrales
      if (!c.filter(ok).length && pl !== 'VLASOV' && pl !== 'UKR') c = D.hexes.map((h, i) => i).filter(i => T.WEST[i] && LAND[i]); // 20.4: por un margen
      if (T.neutralOn(S) && !(u.nat === 'RM' || u.nat === 'HU')) c = c.filter(h => !rmhu(h));
    } else {
      if (pl === 'MOSCOW') c = [LAB.R9];
      else if (pl === 'KURSK') c = [LAB.X13];
      else if (pl === 'MURM') c = [LAB.C1];
      else if (pl === 'STALINO') c = [LAB.FF16];
      else if (pl === 'SEVASTOPOL') c = [LAB.JJ23];
      else if (pl === 'ROSTOV') c = [LAB.II14];
      else if (pl === 'STALINGRAD') c = [LAB.II7];
      else if (pl === 'WORK') { c = D.hexes.map((h, i) => i).filter(i => CITY[i] && S.ctrl[i] === 2 && T.numOf(i) <= 25 && !S._occ[i].some(x => U(x).kind === 'worker')); }
      const defSov = () => D.hexes.map((h, i) => i).filter(i => T.EAST[i] && LAND[i]).concat(S.southT !== S.turn ? D.hexes.map((h, i) => i).filter(i => T.letterOf(i) === 'QQ' && T.numOf(i) >= 5 && T.numOf(i) <= 16 && LAND[i]) : []); // 20.5: una unidad por turno por el margen meridional (QQ5-QQ16)
      if (!['MOSCOW', 'KURSK', 'MURM', 'WORK', 'STALINO', 'SEVASTOPOL', 'ROSTOV', 'STALINGRAD'].includes(pl)) c = defSov();
      if (!c.filter(ok).length) c = defSov(); // 20.4: por un margen
    }
    return c.filter(h => ok(h) && T.natOK(S, id, h));
  }
  T.entryHexes = entryHexes;
  function nearestEnemy(S, h, sd) {
    let best = 99;
    for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && U(id).side !== sd && !exempt(U(id))) { const d = T.dist(h, q.h); if (d < best) best = d; } }
    return best;
  }
  T.nearestEnemy = nearestEnemy;
  // 19. partisanos
  function ssNear(S, h, r) { for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && (U(id).nat === 'SS' || U(id).nat === 'UK') && !U(id).gb && U(id).side === 'A' && T.dist(q.h, h) <= r) return true; } return false; }
  function partCands(S) {
    const ez = getZoc(S, 'A'), ss = []; for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && (U(id).nat === 'SS' || U(id).nat === 'UK') && !U(id).gb && U(id).side === 'A') ss.push(q.h); }
    const ukP = T.opt(S, 'v287') && S.chit && S.chit.A === 'ukr' && Object.keys(S.u).some(i => U(i).kind === 'partisan' && S.u[i].st === 'map' && T.ukSet().has(S.u[i].h)); // 28.7.5: una sola unidad de partisanos en Ucrania
    return D.hexes.map((h, i) => i).filter(i => LAND[i] && S.ctrl[i] === 1 && (CITY[i] || RAILN[i].length) && !(ukP && T.ukSet().has(i)) && !T.isAxisSide(i) && !S._occ[i].length && !ez[i] && !ss.some(x => T.dist(x, i) <= 5));
  }
  T.partCands = S => partCands(S);
  T.axisRepl = S => axisRepl(S); T.axisSpecial = S => axisSpecial(S); T.northRein = S => northRein(S);
  function resCands(S) { // 28.7.5: además, Polonia a ≤3 hexágonos de Varsovia
    const ez = getZoc(S, 'A'), ss = []; for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && U(id).nat === 'SS' && !U(id).gb && U(id).side === 'A') ss.push(q.h); }
    const base = partCands(S);
    const extra = D.hexes.map((h, i) => i).filter(i => LAND[i] && T.dist(i, LAB.L26) <= 3 && S.ctrl[i] === 1 && (CITY[i] || RAILN[i].length) && !S._occ[i].length && !ez[i] && !ss.some(x => T.dist(x, i) <= 5) && !base.includes(i));
    return base.concat(extra);
  }
  function placePart(S, id) {
    const c = U(id).res ? resCands(S) : partCands(S); if (!c.length) return false;
    const h = c[Math.floor(rnd(S) * c.length)]; setLoc(S, id, h); S.u[id].free = 0; S.u[id].pent = 1; ev(S, { t: 'arr', id, h }); return true;
  }
  T.partisanRemove = function (S) { // 19.3 al final de la fase de movimiento del Eje
    const ez = getZoc(S, 'A'); let n = 0;
    for (const id in S.u) { const q = S.u[id]; if (U(id).kind !== 'partisan' || q.st !== 'map') continue; if (ez[q.h] || ssNear(S, q.h, 5)) { const h = q.h; setLoc(S, id, -1); q.st = 'part'; ev(S, { t: 'kill', id, h, s: 'S' }); n++; } }
    if (n) log(S, n + ' partisanos retirados del mapa (regla 19.3)', 'cb');
  };
  T.partisanReturn = function (S) { // 19.4 al final del segundo impulso soviético
    let n = 0; for (const id in S.u) { const q = S.u[id]; if (U(id).kind === 'partisan' && q.pent && q.st !== 'map') { if (placePart(S, id)) n++; } }
    if (n) log(S, n + ' partisanos vuelven a colocarse (regla 19.4)', 'arr');
  };
  const utHeld = (S, id) => { const u = U(id), q = S.u[id]; return u.kind === 'worker' && u.place === 'WORK' && S.side === 'S' && S.imp === 1 && S.turn === u.turn && q.sibDec === undefined && T.opt(S, 'v287') && S.chit && S.chit.S === 'evac' && !T.opt(S, 'evac'); };
  T.utPending = S => Object.keys(S.u).filter(i => S.u[i].st === 'arr' && utHeld(S, i));
  T.utToSiberia = function (S, id) { if (!T.utPending(S).includes(id)) return false; const q = S.u[id]; q.sibDec = 1; q.st = 'evac'; q.back = S.turn + 3; log(S, U(id).name + ' llega directamente a Siberia (28.7: 3 turnos de pérdida de producción)', 'rep'); return true; };
  T.utPlace = function (S, id) { if (!T.utPending(S).includes(id)) return false; S.u[id].sibDec = 0; placeArrivals(S); return true; };
  T.utAuto = function (S) { for (const id of T.utPending(S)) { const hs = entryHexes(S, id); const near = hs.length ? Math.min(...hs.map(h => nearestEnemy(S, h, 'S'))) : 0; if (near < 6) T.utToSiberia(S, id); else T.utPlace(S, id); } };
  function northCands(S, id) { const sd = U(id).side; return D.hexes.map((h, i) => i).filter(i => T.letterOf(i) === 'A' && LAND[i] && RAILN[i].length && !S._occ[i].some(x => enemyAt(S, i, sd)) && stackOK(S, i, [id])); }
  function motDo(S, id, tg) { // 23.1: la unidad motorizada sustituye al cuerpo elegido (por defecto, el más cercano al enemigo)
    const q = S.u[id], t = U(id).turn; const c = (q.motC || []).filter(i => S.u[i].st === 'map'); q.motWait = 0;
    if (!tg) { c.sort((a, b) => nearestEnemy(S, S.u[a].h, 'A') - nearestEnemy(S, S.u[b].h, 'A')); tg = c[0]; }
    if (!tg) { q.st = 'pool'; log(S, U(id).name + ' queda en la reserva de reemplazos (23.2: no hay infantería alemana que sustituir)', 'arr'); return; }
    const h = S.u[tg].h, nm = U(tg).name; killUnit(S, tg, 'surr'); setLoc(S, id, h); q.free = 1; q.arrT = t; ev(S, { t: 'arr', id, h });
    log(S, U(id).name + ' sustituye a ' + nm + ' (motorización, regla 23)', 'arr');
  }
  function arrDue(S, id) {
    const u = U(id), q = S.u[id], sd = S.side;
    if (u.side !== sd || q.st !== 'arr' || u.turn > S.turn || (u.kind === 'para' && (u.side === 'S' || u.early)) || (u.kind === 'mech' && u.nat === 'GE' && (u.turn === 14 || u.turn === 16) && !q.arrT && !q.motWait)) return false;
    if ((q.rimp || u.month || 1) > S.imp) return false;
    if (u.cond === 'warsaw' && S.ctrl[LAB.L26] !== 1) return false;
    if (utHeld(S, id)) return false; // 28.7.2: el jugador decide si la UT de refuerzo va al mapa o directamente a Siberia
    if (u.cond === 'ak') return false; // 28.5: se coloca con T.akPlace
    return true;
  }
  function arrCands(S, id) { // hexágonos entre los que el jugador puede elegir (20.2, 20.5, 19.1, 23.2)
    const u = U(id);
    if (u.subs) { if (substNamed(S, id)) return null; return [...new Set(substCands(S, id).map(i => S.u[i].h))]; }
    if (u.place === 'PART') return u.res ? resCands(S) : partCands(S);
    if (S.u[id].motWait) return [...new Set((S.u[id].motC || []).filter(i => S.u[i].st === 'map').map(i => S.u[i].h))]; // 23.1: el jugador elige qué cuerpo sustituye
    if (S.u[id].north) return northCands(S, id); // 20.6: cualquier hexágono con ferrocarril del margen septentrional no ocupado
    return [...new Set(entryHexes(S, id))];
  }
  const manArr = S => !!(S.manArr && S.manArr[S.side] && !S._autoArr);
  const CITYPL = { MOSCOW: 'R9', KURSK: 'X13', MURM: 'C1', STALINO: 'FF16', SEVASTOPOL: 'JJ23', ROSTOV: 'II14', STALINGRAD: 'II7', WAR: 'L26', BUC: 'BB31', LAP: 'B14', BERLIN: 'E31' };
  function arrOver(S, id) { // 20.4: llegan a la misma ciudad más unidades de las que caben: el propietario elige cuáles entran por el margen
    const u = U(id), c = CITYPL[u.place]; if (!c) return false; const h = LAB[c]; const grp = Object.keys(S.u).filter(i => U(i).place === u.place && U(i).side === u.side && arrDue(S, i));
    if (grp.length < 2 || !stackOK(S, h, [id])) return false; return !stackOK(S, h, grp);
  }
  const arrChoice = (S, id) => { const c = arrCands(S, id); return !!(c && (c.length > 1 || (c.length === 1 && arrOver(S, id)))); };
  function arrDo(S, id, bh) { const q = S.u[id], sd = S.side; q.north = 0; if (sd === 'S' && T.letterOf(bh) === 'QQ') S.southT = S.turn; setLoc(S, id, bh); q.free = S.imp === 1 ? 1 : 0; q.arrT = S.turn; ev(S, { t: 'arr', id, h: bh }); S.ctrl[bh] = sd === 'A' ? 1 : 2; }
  function placeArrivals(S) {
    const sd = S.side; const placed = [];
    for (const id in S.u) {
      const u = U(id), q = S.u[id];
      if (!arrDue(S, id)) continue;
      if (manArr(S) && arrChoice(S, id)) continue; // el jugador elige el hexágono
      if (u.subs && substArrive(S, id)) { placed.push(id); continue; }
      if (u.place === 'PART') { // partisanos: tras las líneas enemigas
        if (placePart(S, id)) placed.push(id); continue;
      }
      if (q.motWait) { motDo(S, id, null); placed.push(id); continue; }
      let c = q.north ? northCands(S, id) : entryHexes(S, id); if (!c.length) continue;
      let bh = c[0], bd = 1e9;
      for (const h of c) { const d = nearestEnemy(S, h, sd) + (S._occ[h].length ? 0.5 : 0) + rnd(S) * 0.1; if (d < bd) { bd = d; bh = h; } }
      arrDo(S, id, bh); placed.push(id);
    }
    if (placed.length) log(S, 'Llegan ' + placed.length + ' refuerzos: ' + placed.map(i => U(i).name).slice(0, 8).join(', ') + (placed.length > 8 ? '…' : ''), 'arr');
    return placed;
  }
  T.arrPending = S => (!S.manArr || !S.manArr[S.side] || S.over || S.phase !== 'move' || S.pendDebt) ? [] : Object.keys(S.u).filter(id => arrDue(S, id) && arrChoice(S, id));
  T.arrHexes = (S, id) => T.arrPending(S).includes(id) ? arrCands(S, id) : [];
  T.arrPlace = function (S, id, h) {
    if (!T.arrHexes(S, id).includes(h)) return false; const u = U(id), q = S.u[id];
    if (u.subs) { const tg = substCands(S, id).find(i => S.u[i].h === h); if (!tg || !substArrive(S, id, tg)) return false; }
    else if (q.motWait) { const tg = (q.motC || []).find(i => S.u[i].st === 'map' && S.u[i].h === h); if (!tg) return false; motDo(S, id, tg); placeArrivals(S); return true; }
    else if (u.place === 'PART') { setLoc(S, id, h); q.free = 0; q.pent = 1; ev(S, { t: 'arr', id, h }); }
    else arrDo(S, id, h);
    log(S, (q.repl ? 'Reemplazo: ' : 'Refuerzo: ') + u.name + ' entra en ' + T.hexName(h), 'arr'); placeArrivals(S); return true; // coloca los que ya no tengan elección
  };
  T.arrAuto = function (S) { S._autoArr = 1; const r = placeArrivals(S); delete S._autoArr; return r; };
  function arrLeft(S) { // fin de la fase de movimiento: lo no colocado queda en el RUFM (20.1.1); partisanos y sustituciones se colocan
    const l = T.arrPending(S); if (!l.length) return;
    for (const id of l) { if (S.u[id].motWait) motDo(S, id, null); }
    for (const id of l) { const u = U(id); if (S.u[id].st !== 'arr') continue; if (S.u[id].north) { S.u[id].north = 0; S.u[id].st = 'oob'; log(S, u.name + ' se queda en la hoja de OB (20.6)', 'arr'); continue; } if (u.subs || u.place === 'PART' || u.vl || u.uk || S.u[id].repl) continue; S.u[id].st = 'rufm'; log(S, u.name + ' queda en el RUFM (20.1.1: refuerzo retrasado voluntariamente)', 'arr'); }
    T.arrAuto(S);
  }
  // 19.4: al final del segundo impulso soviético, el jugador vuelve a colocar TODOS los partisanos que ya han entrado en juego
  T.partList = S => Object.keys(S.u).filter(id => U(id).kind === 'partisan' && U(id).side === 'S' && S.u[id].pent && (S.u[id].st === 'map' || S.u[id].st === 'part'));
  T.partHexes = function (S, id) { if (S.phase !== 'part' || !T.partList(S).includes(id)) return []; return partCands(S); };
  T.partPlace = function (S, id, h) {
    if (!T.partHexes(S, id).includes(h)) return false; const q = S.u[id];
    if (q.st === 'map') setLoc(S, id, -1); setLoc(S, id, h); q.free = 0; ev(S, { t: 'arr', id, h }); log(S, U(id).name + ' se recoloca en ' + T.hexName(h) + ' (19.4)', 'arr'); return true;
  };
  T.partDone = function (S) { if (S.phase !== 'part') return false; S.phase = 'combat'; T.endCombat(S); return true; };
  T.placeArrivals = placeArrivals;
  // 28.3 Hitler prohíbe toda retirada (variante)
  T.noRetOn = S => T.opt(S, 'v283') && !S.nrOff && S.turn >= 4;
  function noRetInit(S) {
    S.nrH = null; if (!T.opt(S, 'v283') || S.nrOff || S.turn < 4) return;
    if (T.turnYear(S.turn) === 1942 && S.wx !== 'N') { S.nrOff = 1; log(S, 'No retirada (28.3): turno de 1942 sin nieve, la regla deja de aplicarse', 'imp'); return; }
    const best = {};
    for (const id in S.u) { const q = S.u[id]; if (q.st !== 'map' || U(id).side !== 'A' || exempt(U(id)) || !T.supplied(S, id)) continue; const hx = D.hexes[q.h]; if (best[hx.r] === undefined || hx.x > D.hexes[best[hx.r]].x) best[hx.r] = q.h; }
    S.nrH = Object.values(best);
  }
  function supplyHex(S, sd, h0) { // ¿hay línea de suministro desde este hexágono? (17.2)
    const R = S.wx === 'N' ? 4 : 8, ez = getZoc(S, other(sd)); const seen = new Set([h0]); let fr = [h0];
    if (isSource(S, sd, h0)) return true;
    for (let d = 1; d <= R && fr.length; d++) { const nx = [];
      for (const h of fr) for (const n of NB[h]) { if (seen.has(n) || !LAND[n]) continue; const o = S._occ[n];
        if (o.length && enemyAt(S, n, sd)) continue;
        if (ez[n]) { if (CITY[n] >= 1 && S.ctrl[n] === (sd === 'A' ? 1 : 2)) return true; continue; }
        if (CITY[n] >= 1 && S.ctrl[n] !== (sd === 'A' ? 1 : 2)) continue;
        seen.add(n); if (isSource(S, sd, n)) return true; nx.push(n); }
      fr = nx; }
    return false;
  }
  T.noRetList = S => { // hexágonos que el Eje debía conservar y ha perdido por movimiento voluntario
    if (!S.nrH || !T.noRetOn(S)) return [];
    const ez = getZoc(S, 'A'), ctrl = h => S._occ[h].some(x => U(x).side === 'A') || ez[h], out = [];
    for (const h of S.nrH) {
      if (ctrl(h)) continue; const hx = D.hexes[h]; let behind = false;
      for (let k = 0; k < N && !behind; k++) { const kx = D.hexes[k]; if (kx.r === hx.r && kx.x > hx.x && LAND[k] && ctrl(k)) behind = true; }
      if (behind || !supplyHex(S, 'A', h)) continue; out.push(h);
    }
    return out;
  };
  // 28.5 Alzamiento de Varsovia
  T.akOK = S => { if (!T.opt(S, 'v285') || S.over || S.side !== 'S' || S.phase !== 'move' || S.turn < 14 || !S.u.S943 || S.u.S943.st !== 'arr') return false; return !S._occ[LAB.L26].some(x => U(x).side === 'A'); };
  T.akPlace = S => { if (!T.akOK(S)) return false; setLoc(S, 'S943', LAB.L26); const q = S.u.S943; q.st = 'map'; q.mv = 0; q.free = 0; q.arrT = S.turn; log(S, 'Alzamiento de Varsovia: el AK polaco se coloca en Varsovia (28.5)', 'big'); ev(S, { t: 'arr', id: 'S943', h: LAB.L26 }); return true; };
  function akRecruit(S) { // 28.5: una unidad soviética en Varsovia con el AK: reclutamiento forzoso (2 PR)
    if (S.side !== 'S' || S.imp !== 1 || !S.u.S943 || S.u.S943.st !== 'map') return;
    if (S._occ[LAB.L26].some(x => x !== 'S943' && U(x).side === 'S')) { killUnit(S, 'S943', 'gone'); S.prPay = (S.prPay || 0) + 2; log(S, 'Reclutamiento forzoso del AK polaco (28.5): coste 2 PR', 'rep'); }
  }
  // 28.4.3 / 28.4.5: la unidad nueva sustituye a otra (en su hexágono si está en el mapa); la URSS paga la diferencia de factores en PR
  function substCands(S, id) { const u = U(id); if (u.side !== 'A') return []; return Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && U(i).nat === 'GE' && U(i).kind === 'inf' && U(i).cf === 3 && U(i).mf === 4 && !U(i).arty && !U(i).gb); }
  function substNamed(S, id) { const u = U(id); return Object.keys(S.u).find(i => i !== id && U(i).side === u.side && U(i).name === u.subs && S.u[i].st !== 'gone'); }
  function substArrive(S, id, forced) {
    const u = U(id), q = S.u[id]; let tg = forced || substNamed(S, id);
    if (!tg && u.side === 'A') { const c = substCands(S, id); c.sort((a, b) => nearestEnemy(S, S.u[a].h, 'A') - nearestEnemy(S, S.u[b].h, 'A')); tg = c[0]; }
    if (!tg) return false;
    if (u.side === 'S') S.prPay = (S.prPay || 0) + Math.max(0, u.cf - U(tg).cf);
    const on = S.u[tg].st === 'map', h = S.u[tg].h, nm = U(tg).name; killUnit(S, tg, 'gone');
    log(S, U(id).name + ' sustituye a ' + nm + (u.side === 'S' ? ' (28.4.5: coste ' + Math.max(0, u.cf - U(tg).cf) + ' PR)' : ' (28.4.3)'), 'arr');
    if (!on) return false;
    setLoc(S, id, h); q.free = 1; q.arrT = S.turn; ev(S, { t: 'arr', id, h }); return true;
  }
  // ---- paracaidistas soviéticos (regla 18): reserva, lanzamiento en nieve (≤8 hex. de la Stavka) o entrada normal
  T.paraReserve = S => Object.keys(S.u).filter(id => U(id).kind === 'para' && U(id).side === S.side && S.u[id].st === 'arr' && (U(id).turn <= S.turn || U(id).early) && !(U(id).side === 'A' && !U(id).early && S.u[id].arrT === undefined));
  T.paraOpts = function (S, id) { // 18.1-18.3 (soviéticos) y 28.6.5 (paracaidistas alemanes)
    const o = { drop: [], entry: [] }, u = U(id), q = S.u[id];
    if (S.over || S.side !== u.side || S.phase !== 'move' || !q || q.st !== 'arr' || u.kind !== 'para' || (u.turn > S.turn && !u.early)) return o;
    if (u.side === 'A') { // 28.6.5.a-f: turno despejado, primer impulso, ≤8 hex. de un CG de grupo de ejércitos, ni bosque ni montaña; pueden caer en ZC enemiga; empiezan fuera del mapa
      if (S.wx !== 'C' || S.imp !== 1) return o;
      const hqs = Object.keys(S.u).filter(i => U(i).kind === 'hq' && U(i).side === 'A' && S.u[i].st === 'map').map(i => S.u[i].h); if (!hqs.length) return o;
      o.drop = D.hexes.map((h, k) => k).filter(k => LAND[k] && TER[k] !== 1 && TER[k] !== 2 && hqs.some(g => T.dist(g, k) <= 8) && !S._occ[k].some(x => U(x).side === 'A') && !(T.neutralOn(S) && rmhu(k)) && !(S.surr.FN && T.finSet().has(k)));
      return o;
    }
    if (u.turn === S.turn && S.imp < (u.month || 1)) return o; // aún no disponible
    const avail = u.turn === S.turn && S.imp === (u.month || 1); // 18.2: en el impulso en que pasan a estar disponibles, a Moscú (o se quedan en la reserva)
    o.entry = entryHexes(S, id, avail ? 'MOSCOW' : 'EAST');
    if (S.wx === 'N' && S.imp === 1) {
      const st = Object.keys(S.u).find(i => U(i).kind === 'hq' && U(i).side === 'S' && S.u[i].st === 'map');
      if (st) { const ez = getZoc(S, 'A'), org = S.u[st].h;
        o.drop = D.hexes.map((h, k) => k).filter(k => LAND[k] && TER[k] !== 1 && TER[k] !== 2 && T.dist(org, k) <= 8 && !ez[k] && !S._occ[k].some(x => U(x).side !== 'S') && stackOK(S, k, [id])); } // 18.3: solo se prohíben ZC enemiga, bosque y montaña (la ciudad controlada por el Eje no está excluida)
    }
    return o;
  };
  // 28.6.5.a: los paracaidistas alemanes pueden salir del mapa por el margen occidental y volver a lanzarse
  T.paraOffOK = (S, id) => { const u = U(id), q = S.u[id]; return T.opt(S, 'v286d') && !S.over && u.side === 'A' && u.kind === 'para' && q.st === 'map' && S.side === 'A' && S.phase === 'move' && S.imp === 1 && !!T.WEST[q.h] && S.ctrl[q.h] === 1; };
  T.paraOff = function (S, id) {
    const u = U(id), q = S.u[id]; if (!T.opt(S, 'v286d') || S.over || u.side !== 'A' || u.kind !== 'para' || q.st !== 'map' || S.side !== 'A' || S.phase !== 'move' || S.imp !== 1) return false;
    if (!T.WEST[q.h] || S.ctrl[q.h] !== 1) return false;
    setLoc(S, id, -1); q.st = 'arr'; q.arrT = S.turn; q.mv = 0; q.rail = 0; log(S, u.name + ' sale del mapa por el margen occidental (28.6.5.a)', 'mv'); return true;
  };
  T.paraHexes = function (S, id) { const o = T.paraOpts(S, id); return [...new Set(o.drop.concat(o.entry))]; };
  T.para = function (S, id, h) {
    const o = T.paraOpts(S, id); if (!o.drop.includes(h) && !o.entry.includes(h)) return false;
    const q = S.u[id], u = U(id), drop = !o.entry.includes(h); // lanzamiento (no puede moverse) o entrada normal como refuerzo
    setLoc(S, id, h); q.mv = drop ? 1 : 0; q.free = (!drop && S.imp === 1 && u.turn === S.turn) ? 1 : 0; q.arrT = S.turn; q.para = 1; q.paraOn = (drop && S._occ[h].some(x => U(x).side !== u.side)) ? h : undefined; if (q.paraOn !== undefined) log(S, u.name + ' cae sobre unidades enemigas (28.6.5.c): solo atacará ese apilamiento', 'cb'); if (!drop && u.side === 'S' && S.ctrl[h] !== 2) S.ctrl[h] = 2; if (T.letterOf(h) === 'QQ') S.southT = S.turn;
    ev(S, { t: 'arr', id, h }); log(S, u.name + (drop ? ' se lanza en paracaídas sobre ' : ' entra en ') + T.hexName(h), 'arr'); return true;
  };

  // ---------------------------------------------------------- turno
  function weatherRoll(S) {
    const mi = T.turnMonth(S.turn);
    if (mi === 0 || mi === 1) { S.wx = 'C'; S.wroll = null; return; }
    if (mi === 4) { S.wx = 'N'; S.wroll = null; return; }
    if (S.opts && S.opts.scen === 'estalla' && S.turn === 4 && (S.wxSep === 'C' || S.wxSep === 'L')) { S.wx = S.wxSep === 'C' ? 'N' : 'L'; S.wroll = null; return; } // 27.2.1.3
    if (T.opt(S, 'hist')) { const hw = { '1941:2': 'L', '1941:3': 'N', '1942:5': 'M', '1942:2': 'C', '1942:3': 'L', '1943:5': 'L', '1943:2': 'C', '1943:3': 'L', '1944:5': 'N', '1944:2': 'L', '1944:3': 'M', '1945:5': 'C' }[T.turnYear(S.turn) + ':' + mi]; if (hw) { S.wx = hw; S.wroll = null; if (S.turn === 3) S.wxSep = hw; return; } }
    const die = d6(S), row = Math.max(0, Math.min(7, die + S.wdrm)), [w, mod] = WTAB[mi][row];
    if (S.turn === 3) S.wxSep = w;
    S.wx = w; S.wroll = { die, drm: S.wdrm, row, mod }; S.wdrm = Math.max(-6, Math.min(6, S.wdrm + mod));
  }
  T.airTokens = S => airTokens(S);
  function airTokens(S) {
    const y = T.turnYear(S.turn), w = S.wx; let st = 0, sm = 0;
    if (w !== 'N') {
      if (y === 1941) st = { C: 3, L: 1, M: 1 }[w]; else if (y === 1942) st = { C: 2, L: 1, M: 1 }[w]; else if (y === 1943) st = { C: 1, L: 0, M: 0 }[w];
      if (S.turn >= 14) { if (y === 1943) sm = { C: 1, L: 0, M: 0 }[w]; else if (y === 1944) sm = { C: 2, L: 1, M: 0 }[w]; else if (y === 1945) sm = { C: 3, L: 1, M: 1 }[w]; }
    }
    const hq = Object.keys(S.u).filter(i => U(i).kind === 'hq' && U(i).side === 'A' && S.u[i].st === 'map').length;
    S.air = { A: Math.min(st, hq), S: sm };
  }
  function startTurn(S) { // al inicio de cada turno de jugador (side ya fijado)
    if (S.side === 'A') { weatherRoll(S); log(S, 'Turno ' + S.turn + ' · ' + T.turnName(S.turn) + ' — tiempo: ' + WXN[S.wx] + (S.wroll ? ' (dado ' + S.wroll.die + ', MTD ' + (S.wroll.drm >= 0 ? '+' : '') + S.wroll.drm + ')' : ''), 'wx'); }
    if (S.leaderPen[S.side] === 1) S.leaderPen[S.side] = 2;
    S.tfv = {};
    { railNbrs(S, S.side, 0); S.mgOwn = S.mgOwn || {}; const o = {}; for (const i of MARG[S.side]) if (T.ownRail(S, S.side, i) && S.ctrl[i] === (S.side === 'A' ? 1 : 2)) o[i] = 1; S.mgOwn[S.side] = o; }
    S.imp = 1; S.phase = 'move'; S.railUsed = 0; S.seaUsed = {}; S.airUsed = 0; S.airLog = [];
    airTokens(S);
    for (const id in S.u) { const q = S.u[id]; q.mv = 0; q.rail = 0; q.va = 0; q.att = 0; q.dfd = 0; q.va2 = 0; q.zs = 0; q.fa = 0; q.strat = 0; q.stratReq = 0; if (U(id).side !== S.side) q.free = 0; }
    // Italia se rinde
    if (S.side === 'A') {
      if (S.turn >= 15 && !S.surr.IT) surrenderNation(S, 'IT');
      if (S.turn >= 21 && !S.surr.FN && S.ctrl[LAB.E10] !== 1) surrenderNation(S, 'FN');
    }
    for (const id in S.u) S.u[id].repl = 0;
    if (T.opt(S, 'arty')) { // 26.5.1
      S.artyRel = S.artyRel || {};
      if (S.side === 'A' && S.imp === 1 && S.turn >= 7 && S.u.A910 && S.u.A910.st === 'oob' && !S.artyRel.A910) { S.artyRel.A910 = 1; S.u.A910.st = 'arr'; S.u.A910.rimp = 1; log(S, 'Llega como refuerzo el cuerpo de artillería alemán (26.5.1)', 'arr'); }
      if (S.side === 'S' && S.imp === 1) for (const [id, t] of [['S910', 11], ['S911', 17], ['S912', 23]]) if (S.turn >= t && S.u[id] && S.u[id].st === 'oob' && !S.artyRel[id]) { S.artyRel[id] = 1; S.u[id].st = 'pool'; log(S, 'La reserva de reemplazos soviética recibe el ' + U(id).name + ' (26.5.1)', 'rep'); }
    }
    // reemplazos
    S.fortC = {}; S.fortWant = {}; if (T.opt(S, 'fort')) { S.fort = S.fort || {}; for (const id in S.u) { const q = S.u[id], u = U(id); if (u.side === S.side && q.st === 'map' && ['inf', 'mtn', 'lw'].includes(u.kind) && CITY[q.h] === 2 && !OIL[q.h] && q.arrT !== S.turn && !S.fort[q.h]) S.fortC[id] = q.h; } }
    S.rpUsed = 0; S.rec = { gd: 0, arm: 0 }; S.evacUsed = 0; if (S.side === 'S') { uralBack(S); sibStart(S); if (S.over) return; } akRecruit(S); S.rp = computeRP(S); S.rbuy = { arm: 0, grd: 0, cities: {}, south: 0 };
    S.rpAvail = S.rp;
    if (S.side === 'S') { sibDuty(S); if (S.over) return; }
    if (S.side === 'A' && S.imp === 1) { axisSpecial(S); axisRepl(S); noRetInit(S); }
    if (S.pendLeave) { S.pendDebt = 1; log(S, 'Debes elegir ' + S.pendLeave.need + ' unidad(es) que abandonan el frente oriental (regla 20.9)', 'big'); return; }
    startDebt(S);
  }
  function startDebt(S) {
    S.pendDebt = (S.debt && S.debt[S.side]) || 0; if (S.debt) S.debt[S.side] = 0;
    if (S.pendDebt > 0) { // 20.10: antes de colocar refuerzos o reemplazos hay que eliminar factores equivalentes
      if (debtPool(S).reduce((a, i) => a + U(i).cf, 0) < S.pendDebt) { S.over = { w: other(S.side), why: (S.side === 'A' ? 'El Eje' : 'Los soviéticos') + ' no pueden compensar las unidades enemigas salidas por su margen (20.10.2)' }; return; }
      log(S, 'Debes eliminar ' + S.pendDebt + ' factores de combate (regla 20.10.1) antes de colocar refuerzos', 'big'); return;
    }
    if (S.imp === 1) northRein(S);
    placeArrivals(S);
  }
  // 20.1 RUFM y 20.10 salidas por márgenes
  T.ownMargin = (sd, h) => LAND[h] && RAILN[h].length > 0 && (sd === 'A' ? !!T.WEST[h] : (!!T.EAST[h] || T.letterOf(h) === 'QQ'));
  T.enemyMargin = (sd, h) => LAND[h] && (sd === 'A' ? (!!T.EAST[h] || T.letterOf(h) === 'QQ') : !!T.WEST[h]);
  const combatKind = u => !['hq', 'leader', 'worker', 'partisan'].includes(u.kind);
  T.canRufm = function (S, id) {
    const q = S.u[id], u = U(id); if (S.over || S.pendDebt || S.phase !== 'move' || !q || q.st !== 'map' || u.side !== S.side || u.kind === 'partisan' || u.kind === 'leader') return false;
    if (q.att || q.va) return false;
    if (q.arrT === S.turn && !q.mv && !q.rail) return true; // 20.1.1: retrasar refuerzos / reemplazos recién llegados
    return T.ownMargin(S.side, q.h);
  };
  T.toRufm = function (S, id) { if (!T.canRufm(S, id)) return false; const q = S.u[id], u = U(id); const h = q.h; setLoc(S, id, -1); q.st = 'rufm'; q.mv = 0; ev(S, { t: 'kill', id, h, s: u.side, rufm: 1 }); log(S, u.name + ' pasa al recuadro de unidades fuera del mapa', 'mv'); return true; };
  T.rufmList = (S, sd) => Object.keys(S.u).filter(i => U(i).side === (sd || S.side) && S.u[i].st === 'rufm');
  T.rufmHexes = (S, id) => (S.phase === 'move' && !S.pendDebt && S.u[id] && S.u[id].st === 'rufm' && U(id).side === S.side) ? entryHexes(S, id, 'RUFM') : [];
  T.fromRufm = function (S, id, h) {
    if (!T.rufmHexes(S, id).includes(h)) return false; const q = S.u[id]; setLoc(S, id, h); q.free = 0; q.mv = 0; q.arrT = S.turn;
    if (S.side === 'S' && T.letterOf(h) === 'QQ') S.southT = S.turn;
    S.ctrl[h] = S.side === 'A' ? 1 : 2; ev(S, { t: 'arr', id, h }); log(S, U(id).name + ' entra en el mapa desde el RUFM en ' + T.hexName(h), 'arr'); return true;
  };
  T.buyRufm = function (S, id) { // reemplazo directo al RUFM (22.x / 20.1.1)
    if (S.side !== 'S' || U(id).res || !T.canBuy(S, id)) return false; const u = U(id); S.rpAvail -= (u.arty ? 1 : u.cf); const rb = S.rbuy; if (u.res) rb.res = (rb.res || 0) + 1; if (u.arty) rb.arty = (rb.arty || 0) + 1; else if (u.kind === 'armor') rb.arm++; else if (u.gd) rb.grd++;
    S.u[id].st = 'rufm'; log(S, 'Reemplazo: ' + u.name + ' queda en el RUFM', 'rep'); return true;
  };
  T.canExit = function (S, id) {
    const q = S.u[id], u = U(id); if (S.over || S.pendDebt || S.phase !== 'move' || !q || q.st !== 'map' || u.side !== S.side || !combatKind(u) || S.turn < 5) return false;
    return T.enemyMargin(S.side, q.h);
  };
  T.exitEnemy = function (S, id) {
    if (!T.canExit(S, id)) return false; const u = U(id), q = S.u[id], h = q.h; setLoc(S, id, -1); q.st = u.gb ? 'oob' : 'gone'; S.debt = S.debt || { A: 0, S: 0 }; S.debt[other(S.side)] += u.cf;
    ev(S, { t: 'kill', id, h, s: u.side }); log(S, u.name + ' sale por el margen enemigo: el rival deberá eliminar ' + u.cf + ' factores (20.10.1)', 'big'); return true;
  };
  function debtPool(S) { if (S.pendLeave) return S.pendLeave.pool.filter(i => S.u[i].st === 'map'); return Object.keys(S.u).filter(i => { const u = U(i), q = S.u[i]; if (u.side !== S.side || !combatKind(u) || u.kind === 'para') return false; return q.st === 'map' || (q.st === 'arr' && u.turn <= S.turn && (q.rimp || u.month || 1) <= S.imp); }); }
  T.debtPool = debtPool;
  T.payDebt = function (S, id) {
    if (!S.pendDebt || !debtPool(S).includes(id)) return false; const u = U(id), q = S.u[id];
    if (S.pendLeave) { const pl = S.pendLeave; setLoc(S, id, -1); q.st = pl.back ? 'away' : 'gone'; pl.need--; log(S, u.name + ' abandona el frente oriental (20.9)', 'big');
      if (pl.need <= 0 || !debtPool(S).length) { S.pendLeave = null; S.pendDebt = 0; startDebt(S); } return true; }
    if (q.st === 'map') setLoc(S, id, -1); q.st = u.gb ? 'oob' : 'gone'; S.pendDebt -= u.cf; log(S, u.name + ' abandona el frente (20.10.1)', 'cb');
    if (S.pendDebt <= 0) { S.pendDebt = 0; if (S.imp === 1) northRein(S); placeArrivals(S); }
    return true;
  };
  T.autoDebt = function (S) {
    if (S.pendLeave) { const pl = S.pendLeave; const p = debtPool(S).sort((a, b) => (U(b).nat === 'SS') - (U(a).nat === 'SS') || U(a).cf - U(b).cf); while (S.pendLeave && p.length) T.payDebt(S, p.shift()); if (S.pendLeave) { S.pendLeave = null; S.pendDebt = 0; startDebt(S); } }
    while (S.pendDebt > 0) { const p = debtPool(S).sort((a, b) => (S.u[b].st === 'arr') - (S.u[a].st === 'arr') || U(a).cf - U(b).cf); if (!p.length) break; const need = S.pendDebt; const fit = p.find(i => U(i).cf >= need) || p[p.length - 1]; T.payDebt(S, fit); }
  };
  // 28.6 La maniobra japonesa: el jugador soviético elige qué reemplazos envía a Siberia y cuáles trae de vuelta
  const sibEligible = u => u.side === 'S' && !['worker', 'leader', 'para', 'partisan', 'hq'].includes(u.kind) && !u.res && !u.arty0;
  T.sibPool = S => Object.keys(S.u).filter(i => S.u[i].st === 'pool' && sibEligible(U(i)));
  T.sibSum = S => Object.keys(S.u).reduce((a, i) => a + (S.u[i].st === 'sib' ? U(i).cf : 0), 0);
  T.sibCanReturn = S => !!(T.opt(S, 'v286j') && S.side === 'S' && S.imp === 1 && S.sib60 !== undefined && S.turn > S.sib60 && !S.sibRetd);
  T.sibCanSend = S => !!(T.opt(S, 'v286j') && S.side === 'S' && S.imp === 1 && S.turn >= 4 && !S.sibSent && (S.sibMust || S.sibDone));
  function sibStart(S) { S.sibSent = 0; S.sibRetd = 0; S.sibMust = 0; }
  // 28.6 (texto original): "must send one of his replacement units to Siberia each time he gets replacements";
  // "If the Russian player is not able to divert one of his arriving replacements he loses the game" -> la unidad desviada es un reemplazo que llega (se paga con PR)
  T.sibAfford = S => T.sibPool(S).filter(id => T.canBuy(S, id, 1));
  function sibDuty(S) {
    if (!T.opt(S, 'v286j') || S.turn < 4) return;
    const sum = T.sibSum(S); if (sum >= 40) S.sibDone = 1; if (sum >= 60 && S.sib60 === undefined) S.sib60 = S.turn - 1;
    if (S.sibDone || S.rp <= 0) return; // solo "cada vez que reciba reemplazos"
    S.sibMust = 1;
    if (!T.sibAfford(S).length) { S.sibMust = 0; S.over = { w: 'A', why: 'El jugador soviético no puede desviar a Siberia ninguno de los reemplazos que le llegan (28.6, La maniobra japonesa)' }; }
    else log(S, 'Maniobra japonesa (28.6): debes enviar a Siberia uno de tus reemplazos de este turno (' + sum + '/40 de factor)', 'sys');
  }
  T.sibSend = function (S, id) {
    if (!T.sibCanSend(S) || !T.sibAfford(S).includes(id)) return false;
    const u = U(id); S.rpAvail -= u.cf; const rb = S.rbuy = S.rbuy || { arm: 0, grd: 0, cities: {}, south: 0 }; if (u.kind === 'armor') rb.arm++; else if (u.gd) rb.grd++;
    S.u[id].st = 'sib'; S.sibSent = 1; S.sibMust = 0; log(S, 'Reemplazo desviado a Siberia: ' + u.name + ' (−' + u.cf + ' PR)', 'sys');
    const sum = T.sibSum(S); if (sum >= 40) S.sibDone = 1; if (sum >= 60 && S.sib60 === undefined) S.sib60 = S.turn; return true;
  };
  // "These units are brought back one unit per turn and appear as replacements": vuelven como reemplazos (sin coste de PR), una por turno
  T.sibRetHexes = function (S, id) {
    if (!T.sibCanReturn(S) || !S.u[id] || S.u[id].st !== 'sib') return [];
    const q = S.u[id], sm = S.sibMust, rp = S.rpAvail; q.st = 'pool'; S.sibMust = 0; S.rpAvail = rp + U(id).cf;
    const r = T.canBuy(S, id) ? T.replacementHexes(S, id) : []; q.st = 'sib'; S.sibMust = sm; S.rpAvail = rp; return r;
  };
  T.sibReturn = function (S, id, h) {
    if (!T.sibRetHexes(S, id).includes(h)) return false;
    const q = S.u[id], sm = S.sibMust, c = U(id).cf; q.st = 'pool'; S.sibMust = 0; S.rpAvail += c;
    const ok = T.buy(S, id, h); S.sibMust = sm; if (!ok) { q.st = 'sib'; S.rpAvail -= c; return false; }
    S.sibRetd = 1; log(S, 'Vuelve de Siberia como reemplazo: ' + U(id).name, 'arr'); return true;
  };
  T.sibAuto = function (S) { // IA soviética
    if (S.side !== 'S' || S.imp !== 1 || !T.opt(S, 'v286j') || S.over) return;
    if (S.sibMust && T.sibCanSend(S)) { const p = T.sibAfford(S).sort((x, y) => U(y).cf - U(x).cf)[0]; if (p) T.sibSend(S, p); }
    if (T.sibCanReturn(S)) { const l = Object.keys(S.u).filter(i => S.u[i].st === 'sib').sort((x, y) => U(y).cf - U(x).cf); for (const r of l) { const hs = T.sibRetHexes(S, r); if (hs.length) { hs.sort((a, b) => nearestEnemy(S, a, 'S') - nearestEnemy(S, b, 'S')); T.sibReturn(S, r, hs.find(x => nearestEnemy(S, x, 'S') >= 3) || hs[hs.length - 1]); break; } } }
  };
  function computeRP(S) {
    if (S.side === 'S') {
      let rp = 0; const mult = S.turn >= 13 ? 2 : 1;
      for (const id in S.u) { const u = U(id); if (u.kind === 'worker' && ((S.u[id].st === 'map' && S.u[id].h >= 0 && S.ctrl[S.u[id].h] === 2) || S.u[id].st === 'ural')) rp += u.cf * mult; }
      if (T.opt(S, 'v286i') && S.turn >= 3 && SEAS.s.some(l => S.ctrl[LAB[l]] === 2)) rp += d6(S); // 28.6: PR adicionales por puerto del mar Negro
      if (S.turn >= 5 && !S.arkLost && S.ctrl[LAB.C1] !== 1) rp += d6(S) * (T.opt(S, 'v286d') ? 2 : 1) + (S.turn >= 11 && S.turn <= 22 ? 1 : 0); // 22.4: +1 solo en 1943 y 1944; 28.6 Diversión: tiradas de Arcángel duplicadas
      rp += T.bidExtra(S, S.turn);
      if (T.opt(S, 'v286j') && S.turn >= 13 && S.ctrl[LAB.PP5] === 2) { const r = d6(S); rp += r; log(S, 'Línea de suministros británica por el Caspio (Astracán, 28.6): +' + r + ' PR', 'sys'); } // 28.6.4: desde MAY-JUN 1943
      if (T.opt(S, 'v287') && S.chit && S.chit.A === 'hbomb') { const y = T.turnYear(S.turn); const r = d6(S) - (y % 10) - (S.wx === 'C' ? 0 : 1); if (r > 0) { rp -= r; log(S, 'Bombarderos pesados del Eje (28.7): la URSS pierde ' + r + ' PR', 'sys'); } } // 28.7
      if (S.prPay) { const pay = Math.min(rp, S.prPay); rp -= pay; S.prPay -= pay; }
      if (T.opt(S, 'bank') && S.bank) { rp += S.bank; S.bank = 0; }
      return Math.max(0, rp);
    }
    return 0; // los reemplazos del Eje son automáticos (regla 21)
  }
  // 26.2 evacuación de la industria
  function uralBack(S) { for (const id in S.u) { const q = S.u[id]; if (q.st === 'evac' && q.back <= S.turn) { q.st = 'ural'; log(S, U(id).name + ' llega a la industria soviética de los Urales (26.2)', 'rep'); } } }
  T.evacPath = function (S, id) {
    const q = S.u[id], u = U(id); const c28 = !T.opt(S, 'evac') && T.opt(S, 'v287') && S.chit && S.chit.S === 'evac'; // 28.7.2: evacuación de las fábricas (UT de valor 1, 2 puntos ferroviarios, 5 turnos)
    if (!(T.opt(S, 'evac') || c28) || S.over || S.pendDebt || S.side !== 'S' || S.phase !== 'move' || S.imp !== 1 || (!c28 && S.turn < 3) || u.kind !== 'worker' || (c28 && u.cf !== 1) || q.st !== 'map' || S.ctrl[q.h] !== 2 || S.evacUsed) return null;
    const mult = S.turn >= 13 ? 2 : 1, cost = c28 ? 2 : 2 * u.cf * mult; if (S.railUsed + cost > T.railCap(S) || S.rpAvail < u.cf * mult) return null;
    const ez = getZoc(S, 'A'); if (!T.ownRail(S, 'S', q.h) || ez[q.h]) return null;
    const seen = new Map([[q.h, -1]]); let fr = [q.h];
    while (fr.length) { const nx = []; for (const h of fr) { if (T.ownMargin('S', h) && !(S.surr.FN && T.finSet().has(h))) { const p = []; let g = h; while (g >= 0) { p.push(g); g = seen.get(g); } return p.reverse(); } for (const n of railNbrs(S, 'S', h)) { if (seen.has(n) || !LAND[n] || !T.ownRail(S, 'S', n) || ez[n] || (S._occ[n].length && enemyAt(S, n, 'S'))) continue; seen.set(n, h); nx.push(n); } } fr = nx; }
    return null;
  };
  T.evac = function (S, id) {
    const p = T.evacPath(S, id); if (!p) return false; const q = S.u[id], u = U(id), mult = S.turn >= 13 ? 2 : 1, h = q.h;
    const c28 = !T.opt(S, 'evac'); S.railUsed += c28 ? 2 : 2 * u.cf * mult; S.rpAvail -= u.cf * mult; S.evacUsed = 1; setLoc(S, id, -1); q.st = 'evac'; q.back = S.turn + (c28 ? 5 : 3);
    ev(S, { t: 'kill', id, h, s: 'S', rufm: 1 }); log(S, u.name + ' evacuada por ferrocarril a los Urales (26.2); volverá en el turno ' + q.back, 'mv'); return true;
  };
  // 20.6 refuerzos en Laponia: 14.º Ejército soviético si caen Helsinki; 36.º y Dietl si el Eje captura Arcángel
  function northRein(S) {
    const sd = S.side, ids = sd === 'S' ? (S.ctrl[LAB.B14] === 2 || (S.chit && S.chit.S === 'fin' && S.turn >= 2 && T.opt(S, 'v287')) ? ['S104'] : []) : (S.ctrl[LAB.C1] === 1 ? ['A084', 'A085'] : []);
    for (const id of ids) {
      const q = S.u[id]; if (!q || q.st !== 'oob') continue;
      const ez = getZoc(S, other(sd));
      const c = D.hexes.map((h, i) => i).filter(i => T.letterOf(i) === 'A' && LAND[i] && RAILN[i].length && !S._occ[i].some(x => enemyAt(S, i, sd)) && stackOK(S, i, [id]));
      if (!c.length) continue; if (manArr(S) && c.length > 1) { q.st = 'arr'; q.north = 1; log(S, U(id).name + ' entra por el margen septentrional (regla 20.6): elige el hexágono', 'arr'); continue; }
      const h = c[Math.floor(rnd(S) * c.length)];
      q.st = 'arr'; setLoc(S, id, h); q.free = S.imp === 1 ? 1 : 0; q.arrT = S.turn; ev(S, { t: 'arr', id, h }); log(S, 'Refuerzo en el norte (regla 20.6): ' + U(id).name + ' llega a ' + T.hexName(h), 'arr');
    }
  }
  // Reglas especiales del Eje: guarniciones (20.7/20.8), motorización (23) y abandono del frente (20.9)
  function axisSpecial(S) {
    const t = S.turn, y = T.turnYear(t);
    const soviets = Object.keys(S.u).filter(i => U(i).side === 'S' && S.u[i].st === 'map' && !['worker', 'partisan'].includes(U(i).kind));
    const near = (lab, r) => soviets.some(i => T.dist(S.u[i].h, LAB[lab]) <= r);
    const call = (ids, why) => { const l = ids.filter(i => S.u[i] && S.u[i].st === 'oob'); l.forEach(i => { S.u[i].st = 'arr'; S.u[i].rimp = 1; }); if (l.length && /búlgara/.test(why)) S.bgOpen = 1; if (l.length) log(S, why + ': ' + l.map(i => U(i).name).join(', '), 'arr'); };
    if (y >= 1943 && near('BB31', 5)) call(['A088', 'A089'], 'Guarnición búlgara llega a Bucarest');
    if (y >= 1944 && near('BB31', 5)) call(['A090', 'A091', 'A092', 'A088', 'A089'], 'Guarnición búlgara (1944) llega a Bucarest');
    if (y >= 1944 && near('L26', 2)) call(T.opt(S, 'v286t') ? ['A087'] : ['A086', 'A087'], 'Guarnición de Varsovia: llegan HG y IV SS');
    // 28.6 Redoblar esfuerzos en el este: los Panzerkorps retirados (y el HG) vuelven como refuerzos en el impulso de octubre de 1944
    if (t === 21 && T.opt(S, 'v286r')) { const r = Object.keys(S.u).filter(i => S.u[i].st === 'away' || (U(i).name === 'HG Pz' && S.u[i].st === 'oob')); r.forEach(i => { S.u[i].st = 'arr'; S.u[i].rimp = 2; }); if (r.length) log(S, 'Redoblar esfuerzos en el este (28.6): vuelven ' + r.map(i => U(i).name).join(', '), 'big'); }
    // 28.6 Túnez: sin italianos desde NOV-DIC 1942; el HG llega en ENE-FEB 1943
    if (T.opt(S, 'v286t')) {
      if (t === 10) { const r = Object.keys(S.u).filter(i => U(i).nat === 'IT' && !['gone'].includes(S.u[i].st)); r.forEach(i => { setLoc(S, i, -1); S.u[i].st = 'gone'; }); if (r.length) log(S, 'Túnez (28.6): eliminadas las unidades italianas', 'big'); }
      if (t === 11 && S.u.A086 && S.u.A086.st === 'oob') { S.u.A086.st = 'arr'; S.u.A086.rimp = 1; log(S, 'Túnez (28.6): llega el Panzerkorps Hermann Göring', 'arr'); }
    }
    // regreso de Panzerkorps que abandonaron el frente (ENE-FEB 1945)
    if (t === 23) { const r = Object.keys(S.u).filter(i => S.u[i].st === 'away'); r.forEach(i => { S.u[i].st = 'arr'; S.u[i].rimp = 1; }); if (r.length) log(S, 'Regresan al frente oriental: ' + r.map(i => U(i).name).join(', '), 'arr'); }
    // 23. motorización (JUL-AGO y NOV-DIC 1943): cada cuerpo motorizado sustituye a un cuerpo de infantería alemán del mapa
    if (t === 14 || t === 16) {
      const want = { A076: 4, A077: 3, A079: 3, A080: 5 };
      for (const id of Object.keys(want)) {
        const q = S.u[id]; if (!q || q.st !== 'arr' || U(id).turn !== t) continue;
        const inf = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && U(i).nat === 'GE' && U(i).kind === 'inf' && !U(i).arty && !U(i).gb);
        let c = inf.filter(i => U(i).cf === want[id]);
        if (!c.length) { const hi = inf.filter(i => U(i).cf > want[id]); const m = Math.min(99, ...hi.map(i => U(i).cf)); c = hi.filter(i => U(i).cf === m); } // 23.2: infantería alemana con factor de combate más alto
        if (!c.length) { q.st = 'pool'; log(S, U(id).name + ' queda en la reserva de reemplazos (23.2: no hay infantería alemana que sustituir)', 'arr'); continue; }
        if (manArr(S) && c.length > 1) { q.motWait = 1; q.motC = c.slice(); log(S, U(id).name + ': elige qué cuerpo de infantería alemán sustituye (23.1)', 'arr'); continue; }
        c.sort((a, b) => nearestEnemy(S, S.u[a].h, 'A') - nearestEnemy(S, S.u[b].h, 'A'));
        const h = S.u[c[0]].h, nm = U(c[0]).name; killUnit(S, c[0], 'surr'); setLoc(S, id, h); q.free = 1; q.arrT = t; ev(S, { t: 'arr', id, h });
        log(S, U(id).name + ' sustituye a ' + nm + ' (motorización, regla 23)', 'arr');
      }
    }
    if (T.opt(S, 'v284') && t === 22 && !S.xiiOut) { // 28.4.6: el XII SS Cuerpo abandona el frente al final de SEP-OCT 1944
      S.xiiOut = 1; const id = Object.keys(S.u).find(i => U(i).leave === 22);
      if (id && S.u[id].st === 'map') { setLoc(S, id, -1); S.u[id].st = 'gone'; log(S, 'El ' + U(id).name + ' abandona el frente oriental (28.4.6)', 'big'); }
      else { const c = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && U(i).nat === 'GE' && U(i).kind === 'inf' && U(i).cf === 4 && !U(i).arty && !U(i).gb).sort((a, b) => nearestEnemy(S, S.u[b].h, 'A') - nearestEnemy(S, S.u[a].h, 'A')); if (c.length) { setLoc(S, c[0], -1); S.u[c[0]].st = 'gone'; log(S, 'Abandona el frente ' + U(c[0]).name + ' en lugar del XII SS (28.4.6)', 'big'); } }
    }
    // 20.9 abandono del frente oriental
    const leaveCh = (pool, need, back, pref) => { // 20.9: si juega una persona y hay donde elegir, elige ella
      if (pref && manArr(S)) { const ss = pool.filter(i => U(i).nat === 'SS'); if (ss.length >= need) pool = ss; else if (ss.length) { leave(ss, back); pool = pool.filter(i => !ss.includes(i)); need -= ss.length; } } // 20.9.2: de las SS, si es posible
      if (manArr(S) && pool.length > need) { S.pendLeave = { pool: pool.slice(), need, back }; return; }
      leave(pool.slice(0, need), back); };
    const leave = (ids, back) => { ids.forEach(i => { setLoc(S, i, -1); S.u[i].st = back ? 'away' : 'gone'; }); log(S, 'Abandonan el frente oriental: ' + ids.map(i => U(i).name).join(', '), 'big'); };
    if (t === (T.opt(S, 'v286t') ? 13 : 19)) {
      const pz = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && U(i).kind === 'armor').sort((a, b) => (U(b).nat === 'SS') - (U(a).nat === 'SS') || U(a).cf - U(b).cf);
      if (pz.length < 2) { S.over = { w: 'S', why: 'El Eje no pudo retirar dos Panzerkorps del frente oriental (regla 20.9.2)' }; return; }
      leaveCh(pz, 2, true, true);
    }
    // 28.6 Claudicación italiana: sin italianos; dos Panzerkorps salen por el margen occidental en MAY-JUN 1942
    if (T.opt(S, 'v286i') && t === 7) {
      const pz = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && U(i).kind === 'armor').sort((x, y) => U(x).cf - U(y).cf);
      if (pz.length < 2) { S.over = { w: 'S', why: 'El Eje no pudo retirar dos Panzerkorps en MAY-JUN 1942 (28.6, claudicación italiana)' }; return; }
      leaveCh(pz, 2, true);
    }
    if (t === 24 || t === 25) {
      const c = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && ['GE', 'SS', 'LW'].includes(U(i).nat) && !U(i).gb && !U(i).arty && ['inf', 'armor', 'mech', 'mtn', 'lw'].includes(U(i).kind)).sort((a, b) => U(a).cf - U(b).cf);
      if (c.length) leaveCh(c, 1, false);
    }
  }
  // Reemplazos del Eje (regla 21): solo MAY-JUN 1942/43/44; entran como refuerzos (CG en el 2.º impulso)
  function axisRepl(S) {
    if (T.opt(S, 'v287') && S.chit && S.chit.A === 'ukr') { // 28.7.5: ejército ucraniano
      const city = [...T.ukSet()].some(h => CITY[h] >= 1 && S.ctrl[h] === 1);
      if (city && S.ukT !== undefined && S.turn > S.ukT && !S.ukArr) { S.ukArr = 1; const l = Object.keys(S.u).filter(i => U(i).uk && S.u[i].st === 'gone'); l.forEach(i => { S.u[i].st = 'arr'; S.u[i].rimp = 1; }); if (l.length) log(S, 'Llega el Ejército ucraniano (28.7): ' + l.map(i => U(i).name).join(', '), 'arr'); }
      const y = T.turnYear(S.turn); S.ukY = S.ukY || {};
      if (city && S.ukArr && S.wx === 'C' && !S.ukY[y]) { S.ukY[y] = 1; const l = Object.keys(S.u).filter(i => U(i).uk && S.u[i].st === 'pool').sort((a, b) => U(b).cf - U(a).cf).slice(0, 2); l.forEach(i => { S.u[i].st = 'arr'; S.u[i].rimp = 1; S.u[i].repl = 1; }); if (l.length) log(S, 'Reemplazos ucranianos (28.7): ' + l.map(i => U(i).name).join(', '), 'rep'); }
    }
    if (T.opt(S, 'v287') && S.chit && S.chit.A === 'vlasov' && S.wx === 'C') { // 28.7: una unidad ROA por turno despejado, en una ciudad soviética controlada por el Eje
      const v = Object.keys(S.u).filter(id => U(id).vl && S.u[id].st === 'pool').sort((x, y) => U(y).cf - U(x).cf)[0];
      if (v && (S.sov0 || []).some(h => S.ctrl[h] === 1)) { S.u[v].st = 'arr'; S.u[v].rimp = 1; S.u[v].repl = 1; log(S, 'Reemplazo del ROA (Vlásov, 28.7): ' + U(v).name, 'rep'); }
    }
    if (![7, 13, 19].includes(S.turn) && !(S.turn === 22 && T.opt(S, 'v286r'))) return;
    const pool = Object.keys(S.u).filter(id => U(id).side === 'A' && S.u[id].st === 'pool' && U(id).name !== '1 Cab');
    const isCG = u => u.kind === 'hq';
    const used = new Set(), pick = [];
    const take = (pred, n, fallback) => { // elige hasta n unidades por orden de factor de combate
      let c = pool.filter(i => !used.has(i) && pred(U(i))).sort((a, b) => U(b).cf - U(a).cf), got = 0;
      for (const i of c) { if (got >= n) break; used.add(i); pick.push(i); got++; }
      return got;
    };
    const ge = u => u.nat === 'GE' && !u.arty;
    let oil = 0; for (let h = 0; h < T.N; h++) if (T.OIL && T.OIL[h] && S.ctrl[h] === 1 && !(T.neutralOn(S) && T.romSet().has(h))) oil++; // 28.6: sin Ploiesti si Rumanía es neutral
    const missing = [];
    for (let k = 0; k < oil; k++) { if (!take(u => ge(u) && u.kind === 'armor' && !isCG(u), 1)) missing.push('pz'); }
    if (T.opt(S, 'v286t') && T.turnYear(S.turn) === 1943) take(u => ge(u) && u.kind === 'armor' && !isCG(u), 1); // 28.6 Túnez: blindado adicional en 1943
    take(u => u.nat === 'SS', 99); take(u => u.nat === 'LW' && !isCG(u), 99); take(isCG, 99);
    const infWant = [3, 4, 5];
    for (const w of infWant) { // exacto; si no hay, el siguiente más bajo
      let ok = false; for (const cf of [w, 4, 3].filter(c => c <= w)) { if (!ok) ok = take(u => ge(u) && u.kind === 'inf' && u.cf === cf, 1) > 0; } if (!ok) missing.push('inf'); // 21.4/21.6: 3-4, 4-4 y 5-4; si falta uno 5-4 o 4-4, sustituto: infantería alemana de factor menor
    }
    let mt = take(u => ge(u) && u.kind === 'mtn', 1); if (!mt) take(u => ge(u) && u.kind === 'inf' && u.cf === 3, 1); // 21.6: sustituto 3-4
    let mo = take(u => ge(u) && u.kind === 'mech', 1); if (!mo) take(u => ge(u) && u.kind === 'inf' && u.cf === 3, 1); // 21.6: sustituto 3-4
    for (const m of missing) if (m === 'pz') { if (!take(u => ge(u) && u.kind === 'inf' && u.cf === 3, 1)) take(u => ge(u) && u.kind === 'mech', 1); }
    for (const nat of ['FN', 'RM', 'HU', 'IT']) { if (nat === 'IT' && S.turn >= 13) continue; take(u => u.nat === nat, 1); }
    if (T.opt(S, 'ss')) { const y = T.turnYear(S.turn); for (const [id, a, b] of [['A050', 1942, 1944], ['A074', 1944, 1944], ['A071', 1943, 1944], ['A073', 1943, 1944], ['A078', 1944, 1944]]) { const q = S.u[id]; if (y >= a && y <= b && q && !['surr', 'pool', 'gone', 'oob'].includes(q.st)) take(u => ge(u) && u.kind === 'inf' && u.cf === 3, 1); } }
    if (T.opt(S, 'arty') && S.turn !== 7) take(u => u.arty, 1); // 26.5.2: MAY-JUN 1943 y 1944, solo si fue eliminada
    pick.forEach(i => { const q = S.u[i]; q.st = 'arr'; q.rimp = isCG(U(i)) ? 2 : 1; q.repl = 1; });
    if (pick.length) log(S, 'Reemplazos del Eje (regla 21): ' + pick.map(i => U(i).name).slice(0, 10).join(', ') + (pick.length > 10 ? '…' : ''), 'rep');
  }
  T.replaceable = function (S) {
    if (S.side === 'A') return [];
    const l = []; for (const id in S.u) { const u = U(id), q = S.u[id]; if (u.side === S.side && q.st === 'pool' && u.kind !== 'worker' && u.kind !== 'leader' && u.kind !== 'para' && u.kind !== 'partisan') l.push(id); }
    return l;
  };
  function gbCompat(S, uid, gid) { // 26.4.2: mismo tipo
    const u = U(uid), g = U(gid), q = S.u[gid]; if (!g.gb || u.side !== g.side || u.gb || u.arty) return false;
    if (u.side === 'S') return !!u.gd && (g.gbt === 'inf' ? u.kind === 'inf' : (u.kind === 'armor' || u.kind === 'mech'));
    const gn = q.gbn || g.nat, un = u.nat === 'SS' ? 'SS' : u.nat === 'GE' ? 'GE' : null; if (!un || un !== gn) return false;
    return g.gbt === 'inf' ? (u.kind === 'inf' || (gn === 'SS' && u.kind === 'mtn')) : (u.kind === 'armor' || u.kind === 'mech');
  }
  T.gbCompat = gbCompat;
  const anyMoved = (S, except) => Object.keys(S.u).some(i => i !== except && U(i).side === S.side && S.u[i].st === 'map' && (S.u[i].mv || S.u[i].rail || S.u[i].att || S.u[i].va));
  T.gbSwapHexes = function (S, id) { // hexes con GB propios que la unidad puede reemplazar (antes del movimiento)
    const q = S.u[id], u = U(id); if (!T.opt(S, 'gb') || S.over || S.pendDebt || S.imp !== 1 || S.phase !== 'move' || !q || u.side !== S.side || anyMoved(S, id)) return [];
    const ez = getZoc(S, other(u.side)), on = q.st === 'map';
    if (on && !(q.repl && q.arrT === S.turn && !q.mv && !q.rail)) return [];
    if (!on && !(q.st === 'pool' && S.side === 'S')) return [];
    const r = []; for (const g in S.u) { const gq = S.u[g]; if (gq.st !== 'map' || !U(g).gb || !gbCompat(S, id, g) || ez[gq.h]) continue; if (stackOK(S, gq.h, [id], [g].concat(on ? [id] : []))) r.push(gq.h); }
    return r;
  };
  T.gbSwap = function (S, id, h) { // reemplazo en sitio de un refuerzo/reemplazo ya colocado
    if (!T.gbSwapHexes(S, id).includes(h) || S.u[id].st !== 'map') return false;
    const g = S._occ[h].find(x => U(x).gb && gbCompat(S, id, x)); setLoc(S, g, -1); S.u[g].st = 'oob'; setLoc(S, id, h); const q = S.u[id]; q.repl = 0; q.arrT = S.turn; q.free = 1;
    log(S, U(id).name + ' reemplaza al ' + U(g).name + ' en ' + T.hexName(h) + ' (26.4.2)', 'rep'); ev(S, { t: 'arr', id, h }); return true;
  };
  T.replacementHexes = function (S, id) {
    const base = replBase(S, id); if (!T.opt(S, 'gb') || S.side !== 'S') return base;
    const ex = T.gbSwapHexes(S, id).filter(h => !base.includes(h)); return base.concat(ex);
  };
  function replBase(S, id) {
    const u = U(id), sd = u.side, ez = getZoc(S, other(sd)); let c;
    if (sd === 'A') c = D.hexes.map((h, i) => i).filter(i => CITY[i] === 2 && S.ctrl[i] === 1 && T.numOf(i) >= 20);
    else if (u.res) c = resCands(S);
    else {
      const rb = S.rbuy || { cities: {}, south: 0 };
      c = D.hexes.map((h, i) => i).filter(i => CITY[i] && S.ctrl[i] === 2 && S._occ[i].some(x => U(x).kind === 'worker') && !rb.cities[i]); // 22.6: una por ciudad y turno
      c = c.concat(D.hexes.map((h, i) => i).filter(i => T.EAST[i] && LAND[i] && S.ctrl[i] === 2));
      if (!rb.south) c = c.concat(D.hexes.map((h, i) => i).filter(i => { const l = D.hexes[i].l; return /^QQ(5|6|7|8|9|10|11|12|13|14|15|16)$/.test(l) && LAND[i] && S.ctrl[i] === 2; }));
    }
    return c.filter(h => !ez[h] && !S._occ[h].some(x => enemyAt(S, h, sd)) && stackOK(S, h, [id]));
  };
  // 22.8 reemplazo de la Stavka: una vez al año en ENE-FEB, coste 1 PR, en Moscú durante el segundo impulso, si el Eje no controla Moscú
  T.canStavka = function (S) {
    const q = S.u.S000; if (!q || S.side !== 'S' || S.imp !== 2 || S.turn % 6 !== 5 || q.st === 'map' || q.st === 'oob' || q.st === 'arr') return false;
    const m = LAB.R9; if (S.ctrl[m] !== 2 || S.rpAvail < 1 || S._occ[m].some(x => U(x).side === 'A') || (S.stavkaY === T.turnYear(S.turn))) return false;
    return stackOK(S, m, ['S000']);
  };
  T.stavka = function (S) {
    if (!T.canStavka(S)) return false;
    S.rpAvail -= 1; S.stavkaY = T.turnYear(S.turn); const q = S.u.S000; q.st = 'oob'; setLoc(S, 'S000', LAB.R9); q.free = 0;
    log(S, 'La Stavka es reemplazada en Moscú (regla 22.8, 1 PR)', 'rep'); ev(S, { t: 'arr', id: 'S000', h: LAB.R9 }); return true;
  };
  T.canBuy = function (S, id, sib) {
    const u = U(id); if (S.u[id].st !== 'pool' || u.side !== S.side || S.imp !== 1 || S.u[id].recT === S.turn || (S.sibMust && S.side === 'S' && !sib)) return false;
    if (S.side === 'A') return S.rpAvail >= 1;
    if (S.rpAvail < (u.arty ? 1 : u.cf)) return false;
    const rb = S.rbuy || { arm: 0, grd: 0 }, lim = S.turn >= 17 ? 2 : 1; // 22.5
    if (u.arty && (rb.arty || 0) >= 1) return false; // 26.5.2: un cuerpo de artillería por turno
    if (u.res && (rb.res || 0) >= 1) return false; // 28.7.5: una unidad de resistencia por turno
    if (u.kind === 'armor' && rb.arm >= lim) return false;
    if (u.gd && u.kind !== 'armor' && rb.grd >= lim) return false;
    return true;
  };
  T.canRecover = function (S, id) { // 26.12
    const u = U(id), q = S.u[id]; if (!T.opt(S, 'rec') || S.side !== 'S' || S.imp !== 1 || S.turn < 13 || S.over || S.pendDebt || !q || q.st !== 'surr' || u.side !== 'S' || ['worker', 'leader', 'para', 'partisan'].includes(u.kind)) return false;
    const rc = S.rec || { gd: 0, arm: 0 }; if (S.rpAvail < u.cf || (u.gd && rc.gd >= 1) || (u.kind === 'armor' && rc.arm >= 1)) return false; return true;
  };
  T.recover = function (S, id) {
    if (!T.canRecover(S, id)) return false; const u = U(id), q = S.u[id]; S.rec = S.rec || { gd: 0, arm: 0 };
    S.rpAvail -= u.cf; if (u.gd) S.rec.gd++; if (u.kind === 'armor') S.rec.arm++; q.st = 'pool'; q.recT = S.turn;
    log(S, 'Recuperación soviética (26.12): ' + u.name + ' pasa a la reserva de reemplazos (' + u.cf + ' PR)', 'rep'); return true;
  };
  T.recoverList = S => Object.keys(S.u).filter(i => U(i).side === 'S' && S.u[i].st === 'surr' && !['worker', 'leader', 'para', 'partisan'].includes(U(i).kind));
  T.buy = function (S, id, h) {
    if (!T.canBuy(S, id) || !T.replacementHexes(S, id).includes(h)) return false;
    const u = U(id); if (S.side === 'A') S.rpAvail -= 1; else S.rpAvail -= (u.arty ? 1 : u.cf);
    const gbh = !replBase(S, id).includes(h) ? S._occ[h].find(x => U(x).gb && gbCompat(S, id, x)) : null; // 26.4.2
    if (S.side === 'S') { const rb = S.rbuy = S.rbuy || { arm: 0, grd: 0, cities: {}, south: 0 }; if (u.res) rb.res = (rb.res || 0) + 1; if (u.arty) rb.arty = (rb.arty || 0) + 1; else if (u.kind === 'armor') rb.arm++; else if (u.gd) rb.grd++; if (!gbh) { if (CITY[h] && S._occ[h].some(x => U(x).kind === 'worker')) rb.cities[h] = 1; else if (/^QQ/.test(D.hexes[h].l)) rb.south = 1; } }
    if (gbh) { setLoc(S, gbh, -1); S.u[gbh].st = 'oob'; log(S, 'El ' + U(gbh).name + ' es reemplazado (26.4.2)', 'rep'); }
    setLoc(S, id, h); S.u[id].mv = 0; S.u[id].free = 1; S.ctrl[h] = S.side === 'A' ? 1 : 2;
    log(S, 'Reemplazo: ' + u.name + ' entra en ' + T.hexName(h), 'rep'); ev(S, { t: 'arr', id, h }); return true;
  };

  T.finSet = function () { if (!T._fin) { const f = new Set(); for (const r of ['A', 'B']) for (let n = r === 'A' ? 8 : 10; n <= 16; n++) if (LAB[r + n] !== undefined) f.add(LAB[r + n]); T._fin = f; } return T._fin; };
  function surrenderNation(S, nat) {
    S.surr[nat] = 1; let n = 0;
    for (const id in S.u) if (U(id).nat === nat && S.u[id].st !== 'gone') { setLoc(S, id, -1); S.u[id].st = 'gone'; n++; }
    if (nat === 'FN') { // regla 24.5: las unidades alemanas / aliadas en Finlandia quedan eliminadas
      const FIN = T.finSet(); S.ctrl[LAB.B14] = 2; // Helsinki pasa a control soviético
      let k = 0; for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && U(id).side === 'A' && FIN.has(q.h)) { killUnit(S, id, 'surr'); k++; } }
      if (k) log(S, k + ' unidades del Eje en Finlandia quedan eliminadas', 'big');
    }
    log(S, 'Se rinde ' + { FN: 'Finlandia', RM: 'Rumanía', HU: 'Hungría', IT: 'Italia' }[nat] + ' (' + n + ' unidades retiradas)', 'big');
  }

  // movimiento ------------------------------------------------------------
  T.move = function (S, id, dest, mode) { // mode 'walk' | 'rail'
    const q = S.u[id], u = U(id);
    if (S.over || u.side !== S.side || S.phase !== 'move' || S.pendDebt) return false;
    const from = q.h;
    if (mode === 'rail') {
      const r = T.railReach(S, id); const e = r.get(dest); if (!e || e.noEnd || dest === from) return false;
      q.rail = 1; if (!q.free) S.railUsed++; q.mv = 1;
      setLoc(S, id, dest); ev(S, { t: 'rail', id, a: from, b: dest });
      log(S, u.name + ' por ferrocarril: ' + T.hexName(from) + ' → ' + T.hexName(dest), 'mv');
    } else {
      const r = T.reach(S, id); const e = r.get(dest); if (!e || e.noEnd || dest === from) return false;
      const path = T.pathTo(r, dest);
      { const cont = T.moveCont(S, id); q.mpu = (cont ? q.mpu : 0) + e.c; q.mstop = (e.stop || q.stratReq) ? 1 : 0; q.mpk = legKey(S); }
      q.mv = 1; if (q.stratReq) { q.strat = 1; q.stratReq = 0; } setLoc(S, id, dest);
      const cs = S.side === 'A' ? 1 : 2; for (const p of path) if (!S._occ[p].some(x => enemyAt(S, p, S.side))) { if (S.ctrl[p] !== cs) setCtrl(S, p, cs); }
      { const okc = railClean(S, S.side); S.tfv = S.tfv || {}; for (const p of path) if (RAILN[p].length && okc[p]) S.tfv[p] = 1; } // 9.4.4 / 9.4.5
      ev(S, { t: 'mv', id, a: from, b: dest, path });
      log(S, u.name + ': ' + T.hexName(from) + ' → ' + T.hexName(dest), 'mv');
    }
    q.free = 0; checkInstant(S); return true;
  };
  function setCtrl(S, h, c) {
    S.ctrl[h] = c;
    if (c === 2 && S.axr[h] === 1) S.axr[h] = 0;
    if (c === 1 && S.axr[h] !== 1 && false) S.axr[h] = 0;
  }

  // combate ---------------------------------------------------------------
  const noAtk = u => u.kind === 'hq' || u.kind === 'leader' || u.kind === 'partisan';
  T.canAttackUnit = (S, id) => { const q = S.u[id], u = U(id); return q.st === 'map' && !q.att && !q.va && !q.va2 && !noAtk(u); };
  // 17.3 suministro en combate: soviéticos y finlandeses siempre; el resto siempre salvo en Rusia durante turnos con nieve de los dos primeros inviernos
  T.combatSupplied = function (S, id) {
    const u = U(id), q = S.u[id]; if (u.side === 'S' || u.nat === 'FN' || u.nat === 'VL' || S.wx !== 'N') return true;
    if (q.invT === S.turn) return true; // 10.3.2: la unidad invasora tiene suministro en combate durante el turno de la invasión
    const t = S.turn, russia = !T.isAxisSide(q.h); if (!russia) return true;
    let lvl = 0; if (t === 4 || t === 5 || t === 6) lvl = 2; else if (t === 10 || t === 11 || t === 12) lvl = 3; // NOV-DIC 41, ENE-FEB y MAR-ABR 42 | NOV-DIC 42, ENE-FEB y MAR-ABR 43
    if (!lvl) return true;
    if (lvl === 2 && T.opt(S, 'v287') && S.chit && S.chit.A === 'okh') { if (S.snowT === undefined) S.snowT = S.turn; if (S.snowT === S.turn) lvl = 3; } // 28.7 OKH prepara el invierno: primer turno con nieve con restricciones atenuadas
    const axCity = h => CITY[h] >= 1 && S.ctrl[h] === 1;
    if (axCity(q.h) || NB[q.h].some(axCity)) return true;
    if (lvl === 3) { const ez = getZoc(S, 'S'); if (NB[q.h].some(n => !ez[n] && NB[n].some(axCity))) return true; }
    return false;
  };
  function cfEff(S, id, def) { const u = U(id), c = def && u.cfd !== undefined ? u.cfd : u.cf; return T.combatSupplied(S, id) ? c : Math.ceil(c / 2); }
  T.preview = function (S, atk, defHexes, air, cap, bomb) {
    const sd = S.side, o = { ok: false, why: '', A: 0, D: 0, lvl: -1, auto: false, airN: 0, dbl: [] };
    if (!atk.length || !defHexes.length) { o.why = 'Selecciona atacantes y defensores'; return o; }
    for (const id of atk) { if (!T.canAttackUnit(S, id)) { o.why = U(id).name + ' no puede atacar'; return o; } }
    for (const h of defHexes) for (const id of defOcc(S, h, sd)) if (S.u[id].dfd) { o.why = U(id).name + ' ya ha combatido en este impulso (12.4)'; return o; }
    for (const id of atk) if (!defHexes.some(h => adjA(S, id, h))) { o.why = U(id).name + ' no está adyacente al objetivo'; return o; }
    { const fo = T.opt(S, 'fort') && S.fort; for (const id of atk) for (const n of T.adjEnemies(S, id)) if (!defHexes.includes(n) && !(fo && fo[n] === other(sd))) { o.why = U(id).name + ' debe atacar también a todos los defensores adyacentes (12.3)'; return o; } }
    for (const h of defHexes) if (!atk.some(id => adjA(S, id, h))) { o.why = 'Un defensor no tiene atacantes adyacentes'; return o; }
    if (T.opt(S, 'fort') && S.fort) for (const h of defHexes) for (const f of NB[h]) if (S.fort[f] === other(sd) && !defHexes.includes(f) && S._occ[f].length && atk.some(id => NB[S.u[id].h].includes(f))) { o.why = 'Si atacas junto a una ciudad fortificada enemiga y estás adyacente a ella, debes atacarla también (26.9)'; return o; }
    // restricción 1941: ataques a distritos
    const resDef = defHexes.some(h => defOcc(S, h, sd).some(x => U(x).res)); // 28.7.5: las SS duplican su factor contra la resistencia
    let A = 0; for (const id of atk) A += cfEff(S, id) * (resDef && U(id).nat === 'SS' ? 2 : 1);
    let Dd = 0; const ah = atk.map(id => S.u[id].h);
    const t1 = S.turn === (S.f0 === 0 ? 0 : 1) && S.imp === 1; // primer impulso de la partida (28.6 Diversión: MAR-ABR 1941)
    for (const h of defHexes) {
      const allRiver = ah.every(a => T.acrossRiver(a, h)) || ah.every(a => T.STRAIT.has(a * 4096 + h));
      for (const id of defOcc(S, h, sd)) {
        const u = U(id); let f = cfEff(S, id, 1), m = 1;
        if (TER[h] === 2 || CITY[h] === 2) m = 2;
        if (allRiver && !(t1 && sd === 'A' && !(T.opt(S, 'v287') && S.chit && S.chit.S === 'stalin'))) m = 2; // 28.7: Stalin autoriza preparativos: sin factor sorpresa
        if (u.kind === 'partisan') m = 1;
        Dd += f * m + (u.side === 'S' && T.stalinOn(S) && T.stalinHex(h) ? 1 : 0); if (m === 2) o.dbl.push(id); // 28.7.3: +1 no duplicado por el terreno
      }
    }
    o.A = A; o.D = Dd;
    if (Dd <= 0) { o.why = 'Sin defensores'; return o; }
    let lvl;
    if (A >= Dd) lvl = 4 + Math.floor(A / Dd + 1e-9); else lvl = 6 - Math.ceil(Dd / A - 1e-9);
    if (lvl < 0 && A === 0) lvl = -1;
    o.base = lvl;
    // aire
    air = air || 0; let add = 0;
    if (air > 0) {
      if (sd === 'A') { if (S.imp === 1 && S.air.A - S.airUsed > 0 && inAirRange(S, atk, defHexes, 'A')) { add = 3; o.airN = 1; } }
      else if (S.imp === 1) { const n = Math.min(air, S.air.S - S.airUsed); if (n > 0 && inAirRange(S, atk, defHexes, 'S')) { add = n; o.airN = n; } }
    }
    if (bomb) { const y = T.turnYear(S.turn), lim = y === 1943 ? 1 : y >= 1944 ? 2 : 0, used = (S.bombUsed && S.bombUsed[y]) || 0, st = S.u.S001;
      if (sd === 'S' && T.opt(S, 'bomb') && S.imp === 1 && S.wx === 'C' && !add && used < lim && st && st.st === 'map' && defHexes.every(h => T.dist(h, st.h) <= 5)) { add = 3; o.bomb = 1; }
      else { o.ok = false; o.why = 'No se puede usar el bombardeo de artillería (26.13)'; return o; } }
    if (T.opt(S, 'arty') && !o.bomb) { const na = atk.filter(id => U(id).arty).length; if (na) { add = add > 0 ? Math.min(3, add + na) : na; o.arty = na; } } // 26.5.3
    o.lvl = Math.min(14, lvl + add);
    const onlyGB = T.opt(S, 'gb') && defHexes.every(h => defOcc(S, h, sd).every(id => U(id).gb));
    if (sd === 'S' && S.turn < 10 && o.lvl > 13 && !onlyGB) o.lvl = 13; // 16.4: sin VA soviética antes de NOV-DIC 1942
    o.nat = o.lvl;
    if (cap !== undefined && cap !== null && cap >= 0 && cap < o.lvl) o.lvl = cap; // 13.1: ataque voluntario con ratio inferior
    if (o.lvl < 0) { o.why = 'Ratio peor que 1:6 (ataque no válido)'; return o; }
    o.auto = o.lvl >= 14; o.ok = true;
    // restricción 1941
    if (t1 && sd === 'A') {
      for (const id of atk) {
        const u = U(id); const tag = u.start; const dh = defHexes;
        if (tag === 'N' || tag === 'C' || tag === 'S') {
          const dist = dh.map(h => T.mdOf(h));
          const want = tag === 'N' ? 'B' : tag === 'C' ? 'W' : 'K';
          if (dist.some(x => x !== want)) { /* 3.7: solo unidades soviéticas EN su distrito militar */ o.ok = false; o.why = 'Restricción 1941: ' + u.name + ' solo puede atacar su distrito militar'; return o; }
        } else if (tag === 'R' && !(T.opt(S, 'v286d') && U(id).nat === 'GE')) { const dist = dh.map(h => T.mdOf(h)); if (dist.some(x => x !== 'K' && x !== 'O')) { o.ok = false; o.why = 'Restricción 1941: los rumanos solo atacan Kiev y Odesa'; return o; } }
      }
    }
    return o;
  };
  function districtOf(S, h) { // aproximación por la tabla de despliegue de la unidad defensora
    const o = S._occ[h]; if (!o.length) return null; const u = U(o[0]);
    const s = u.start; if (s === 'B' || s === 'W' || s === 'K' || s === 'O' || s === 'L') return s;
    const n = T.numOf(h), l = T.letterOf(h);
    if (l.length === 1 && l <= 'J') return 'B'; if (l.length === 1 && l <= 'S') return 'W'; if (l.length === 1 || l <= 'CC') return 'K'; return 'O';
  }
  function airSrcs(S, sd) {
    const out = [];
    if (sd === 'A') { for (const id in S.u) if (U(id).side === 'A' && U(id).kind === 'hq' && S.u[id].st === 'map') out.push({ id, h: S.u[id].h }); return out; }
    if (S.u.S001 && S.u.S001.st === 'map') return [{ id: 'S001', h: S.u.S001.h }]; // 15.8: desde la Stavka...
    if (S.u.S000 && S.u.S000.st === 'map') return [{ id: 'S000', h: S.u.S000.h }]; // ...o, si ha sido eliminada, desde Stalin
    return out;
  }
  function inAirRange(S, atk, defHexes, sd) {
    const srcs = airSrcs(S, sd);
    if (sd === 'S') return srcs.some(s => defHexes.every(h => T.dist(s.h, h) <= 8));
    // 15.5: cada CG alemán solo dispone de un Stuka: emparejamiento combates-CG
    const reqs = (S.airLog || []).concat([defHexes]);
    const can = r => srcs.filter(s => r.every(h => T.dist(s.h, h) <= 8)).map(s => s.id);
    const match = {}; const tryR = (k, seen) => { for (const c of can(reqs[k])) { if (seen.has(c)) continue; seen.add(c); if (match[c] === undefined || tryR(match[c], seen)) { match[c] = k; return true; } } return false; };
    for (let k = 0; k < reqs.length; k++) if (!tryR(k, new Set())) return false;
    return true;
  }
  T.airAvail = S => S.imp === 1 ? S.air[S.side] - S.airUsed : 0;

  function vlasovJoin(S, u) { // 28.7.4 El Ejército de Vlásov: 1941-43, d6 ≥ CF de la unidad rendida → se incorpora al Eje
    if (!(T.opt(S, 'v287') && S.chit && S.chit.A === 'vlasov') || S.turn > 18 || !['inf', 'armor', 'cav', 'mech', 'mtn', 'guard'].includes(u.kind) || u.cf < 1) return;
    const die = d6(S); if (die < u.cf) { log(S, 'Vlásov: ' + u.name + ' se rinde pero no se une al ROA (dado ' + die + ' < ' + u.cf + ')', 'cb'); return; }
    const kind = u.kind === 'armor' || u.kind === 'mech' ? 'armor' : u.kind === 'cav' ? 'cav' : 'inf';
    if (kind === 'armor' && (S.vlArm || 0) >= 2) return; // máximo dos unidades blindadas
    let slot = D.units.find(x => x.vl && x.kind === kind && x.cf === u.cf && S.u[x.id].st === 'gone' && !S.u[x.id].vlUsed);
    if (!slot && kind === 'armor') slot = D.units.find(x => x.vl && x.kind === 'armor' && x.cf <= u.cf && S.u[x.id].st === 'gone' && !S.u[x.id].vlUsed);
    if (!slot) slot = D.units.find(x => x.vl && x.kind === 'inf' && x.cf === u.cf && S.u[x.id].st === 'gone' && !S.u[x.id].vlUsed);
    if (!slot) return;
    const q = S.u[slot.id]; q.st = 'arr'; q.vlUsed = 1; q.rimp = 1; if (kind === 'armor') S.vlArm = (S.vlArm || 0) + 1;
    log(S, 'Ejército de Vlásov (28.7): ' + u.name + ' se rinde y se incorpora al Eje como ' + slot.name + ' (dado ' + die + ' ≥ ' + u.cf + ')', 'big');
  }
  function killUnit(S, id, to) {
    const q = S.u[id], u = U(id); const h = q.h;
    setLoc(S, id, -1); q.st = u.gb ? 'oob' : (to || (u.norep ? 'gone' : u.kind === 'worker' ? 'surr' : u.kind === 'leader' ? 'gone' : 'pool')); // 26.4: los GB nunca se rinden y vuelven a la hoja de OB
    S.stats[u.side].lost += u.cf;
    if (q.invT === S.turn && q.invPrev !== undefined && h >= 0 && !S._occ[h].some(x => U(x).side === u.side)) { S.ctrl[h] = q.invPrev; q.invPrev = undefined; } // 13.8: si la unidad invasora es eliminada, el control de la ciudad no cambia
    if (to === 'surr' && u.side === 'S') vlasovJoin(S, u);
    if (u.kind === 'leader') { S.leaderPen[u.side] = (S.side === u.side && S.imp === 1) ? 3 : 1; log(S, u.name + ' eliminado: penalización de liderazgo (11.3)', 'cb'); }
    if (S.opts && S.opts.scen === 'estalla') { if (id === 'S000' || id === 'S001') S.vpx = (S.vpx || 0) + 1; else if (u.side === 'A' && (u.kind === 'hq' || id === 'A049')) S.vpx = (S.vpx || 0) - 1; }
    ev(S, { t: 'kill', id, h, s: u.side });
  }
  function pickLoss(S, ids) { // se pierde la unidad de menor valor
    return ids.slice().sort((a, b) => U(a).cf - U(b).cf || (T.usize(U(a)) - T.usize(U(b))))[0];
  }
  function retreatOpts(S, id, from, n, sd, avoid) {
    // devuelve hexes de retirada a n pasos (n=1/2), válidos
    const ez = getZoc(S, other(sd)); const res = new Set();
    const walk = (h, k, seen) => {
      if (k === 0) { res.add(h); return; }
      for (const nb of NB[h]) {
        if (!LAND[nb] || seen.includes(nb)) continue;
        if (S._occ[nb].length && enemyAt(S, nb, sd)) continue;
        if (ez[nb]) continue;
        if (k === 1 || true) walk(nb, k - 1, seen.concat(nb));
      }
    };
    walk(from, n, [from]);
    for (const h of [...res]) if (T.bgBlock(S, h)) res.delete(h);
    let r = [...res]; if ((T.opt(S, 'nat') || U(id).nat === 'UK') && sd === 'A') { const ok = r.filter(h => T.natOK(S, id, h) && T.ctryOK(S, id, h)); if (ok.length) r = ok; }
    { const ok = r.filter(h => !T.hungBlock(S, h)); if (ok.length) r = ok; } // 26.11: solo se retira a Hungría si no hay otra ruta
    return r;
  }
  function doRetreat(S, ids, from, sd, steps, dirPref, manual) {
    const lost = [];
    ids = ids.filter(i => S.u[i].st === 'map');
    for (const i of ids.slice()) if (S.u[i].invT === S.turn) { killUnit(S, i); lost.push(i); ids.splice(ids.indexOf(i), 1); } // 10.3.2: la unidad invasora que debe retirarse queda eliminada
    for (const i of ids.slice()) if (U(i).kind === 'leader') { killUnit(S, i); lost.push(i); ids.splice(ids.indexOf(i), 1); } // 11.2: el líder que debe retirarse queda eliminado
    for (const i of ids.slice()) if (U(i).kind === 'worker') { killUnit(S, i, 'surr'); lost.push(i); ids.splice(ids.indexOf(i), 1); } // 22.2: las UT siempre se rinden si deben retirarse
    for (const i of ids.slice()) if (U(i).arty && T.opt(S, 'arty')) { killUnit(S, i, 'gone'); lost.push(i); ids.splice(ids.indexOf(i), 1); } // 26.5.5: la artillería que se retira queda eliminada definitivamente
    if (!ids.length) return lost;
    let opts = [];
    const os = new Set(); for (const k of steps) retreatOpts(S, ids[0], from, k, sd).forEach(h => { if (h !== from) os.add(h); }); opts = [...os];
    if (!opts.length) { for (const id of ids) { killUnit(S, id); lost.push(id); } return lost; }
    { const fits = opts.filter(h => stackOK(S, h, ids)); if (fits.length) opts = fits; } // 13.7: solo se acaba la retirada en exceso de apilamiento si es inevitable
    let best = null, bs = -1e9;
    for (const h of opts) {
      const fit = stackOK(S, h, ids); let s = fit ? 50 : 0;
      s += dirPref ? -T.dist(h, dirPref) * 2 : 0;
      s += nearestEnemy(S, h, sd) * 1.2; if (S._occ[h].length) s -= 0.3; s += rnd(S) * 0.5; if (T.retHook) s += T.retHook(S, sd, h, ids);
      if (s > bs) { bs = s; best = h; }
    }
    if (manual && opts.length > 1 && !S.pend) { S.pend = { ids: ids.slice(), from, sd, opts, best }; return lost; }
    return applyRetreat(S, ids, from, sd, best, lost);
  }
  function applyRetreat(S, ids, from, sd, best, lost) {
    const cs = sd === 'A' ? 1 : 2;
    for (const id of ids) setLoc(S, id, best);
    while (!stackOK(S, best, [])) {
      const mine = S._occ[best].filter(x => !exempt(U(x)));
      const v = pickLoss(S, mine.filter(x => ids.includes(x)).length ? mine.filter(x => ids.includes(x)) : mine);
      killUnit(S, v); lost.push(v);
    }
    for (const id of ids) if (S.u[id].st === 'map') ev(S, { t: 'ret', id, a: from, b: best });
    if (S.ctrl[best] !== cs && !S._occ[best].some(x => enemyAt(S, best, sd))) setCtrl(S, best, cs);
    return lost;
  }
  T.resolveRet = function (S, h) {
    const p = S.pend; if (!p || !p.opts.includes(h)) return false;
    const lost = applyRetreat(S, p.ids.filter(i => S.u[i].st === 'map'), p.from, p.sd, h, []); S.pend = null;
    lost.forEach(i => log(S, '   ' + U(i).name + ' eliminado en la retirada', 'cb')); checkInstant(S); return true;
  };
  function checkSurround() {}

  // 26.4: ficha de GB que sobrevive a la eliminación del defensor id (o null)
  T.gbToken = function (S, id) {
    const u = U(id); if (u.cf < 3 || u.gb || u.arty) return null;
    let cls;
    if (u.side === 'S') { if (!u.gd) return null; cls = ['armor', 'cav', 'mech'].includes(u.kind) ? ['S:armor'] : u.kind === 'inf' || u.kind === 'mtn' ? ['S:inf'] : null; }
    else if (u.nat === 'SS') cls = ['armor', 'mech', 'cav'].includes(u.kind) ? ['SS:mech', 'GE:mech'] : ['inf', 'mtn'].includes(u.kind) ? ['GE:inf'] : null;
    else if (u.nat === 'GE') cls = ['armor', 'mech'].includes(u.kind) ? ['GE:mech'] : u.kind === 'inf' ? ['GE:inf'] : null; // 26.4: blindados, motorizadas e infantería alemanas (la infantería de montaña es otro tipo, v. 8.2/21.4)
    if (!cls) return null;
    for (const c of cls) for (const g in S.u) { const gu = U(g); if (!gu.gb || S.u[g].st !== 'oob') continue; if ((gu.nat + ':' + gu.kind) === c || (c === 'S:armor' && gu.nat === 'SU' && gu.kind === 'armor') || (c === 'S:inf' && gu.nat === 'SU' && gu.kind === 'inf')) { if (gu.mf <= u.mf) return g; } }
    return null;
  };
  T.attack = function (S, atk, defHexes, air, manual, cap, bomb) {
    if (S.pend) return { ok: false, why: 'Hay una retirada pendiente' };
    if (S.phase === 'part') return { ok: false, why: 'Solo queda recolocar los partisanos (19.4)' };
    const pv = T.preview(S, atk, defHexes, air, cap, bomb);
    if (!pv.ok) return { ok: false, why: pv.why };
    if (pv.bomb) { const y = T.turnYear(S.turn); S.bombUsed = S.bombUsed || {}; S.bombUsed[y] = (S.bombUsed[y] || 0) + 1; }
    const sd = S.side, ds = other(sd);
    const defIds = []; for (const h of defHexes) for (const id of defOcc(S, h, sd)) defIds.push(id);
    const res = { ok: true, pv, atk: atk.slice(), defHexes: defHexes.slice(), die: 0, r: '', lines: [] };
    if (pv.airN) { S.airUsed += pv.airN; if (sd === 'A') (S.airLog = S.airLog || []).push(defHexes.slice()); }
    for (const id of atk) S.u[id].att = 1;
    for (const id of defIds) S.u[id].dfd = 1;
    const atkFrom = atk.map(i => S.u[i].h);
    const label = defHexes.map(h => T.hexName(h)).join(' + ');
    let msg = U(atk[0]).name + (atk.length > 1 ? ' +' + (atk.length - 1) : '') + ' atacan ' + label + ' (' + pv.A + ' vs ' + pv.D + ' → ' + T.lvlName(pv.lvl) + (pv.airN ? ' ✈' : '') + ')';
    const attEv = { t: 'att', from: atkFrom, to: defHexes.slice(), ids: atk.slice() }; ev(S, attEv);
    if (pv.auto) {
      for (const id of defIds) { killUnit(S, id, 'surr'); S.stats[sd].kills += U(id).cf; }
      for (const id of atk) S.u[id].va = 1;
      res.r = 'VA'; attEv.r = 'VA'; res.die = 0; res.lines.push('Victoria automática: los defensores se rinden');
      log(S, msg + ' → VICTORIA AUTOMÁTICA', 'cb'); checkInstant(S); S.last2 = res; return res;
    }
    if (T.opt(S, 'v283') && S.side === 'S' && S.wx === 'N' && S.turn >= 4 && !S.nrOff && pv.lvl >= 5) { S.nrOff = 1; log(S, 'No retirada (28.3): ataque soviético con nieve a 1:1 o mejor, la regla deja de aplicarse', 'imp'); }
    const die = d6(S); res.die = die; const r = CRT[lvlCol(pv.lvl)][die - 1]; res.r = r; attEv.r = r; attEv.die = die; attEv.odds = pv.lvl;
    msg += ' · dado ' + die + ' → ' + r;
    const woodsA = atk.every(id => TER[S.u[id].h] === 1);
    const anyAtkWood = id => TER[S.u[id].h] === 1;
    const dirA = (() => { // hacia dónde está el enemigo (para retiradas del defensor: lejos de atacantes)
      return atkFrom[0]; })();
    const defHexOf = {}; defIds.forEach(i => defHexOf[i] = S.u[i].h);
    const gbOn = T.opt(S, 'gb') && T.turnYear(S.turn) >= 1942, gbHex = new Set(), gbNew = [];
    const killDef = id => { // defensor eliminado (IN, D1, DE): puede sobrevivir un GB por hexágono (26.4)
      const h = S.u[id].h, tok = gbOn && !gbHex.has(h) && U(id).kind !== 'worker' ? T.gbToken(S, id) : null, nm = U(id).nat, sdd = U(id).side;
      killUnit(S, id); S.stats[sd].kills += U(id).cf;
      if (tok) { gbHex.add(h); setLoc(S, tok, h); const gq = S.u[tok]; gq.mv = 0; gq.att = 0; gq.va = 0; gq.rail = 0; gq.free = 0; gq.gbn = nm === 'SS' ? 'SS' : sdd === 'S' ? 'SU' : 'GE'; defIds.push(tok); gbNew.push(tok); ev(S, { t: 'arr', id: tok, h }); res.lines.push('Sobrevive un ' + U(tok).name + ' (grupo de batalla, 26.4)'); }
    };
    const atkLoss = () => { const id = pickLoss(S, atk.filter(i => S.u[i].st === 'map')); if (id) { killUnit(S, id); res.lines.push('Se pierde ' + U(id).name + ' (atacante)'); S.stats[ds].kills += U(id).cf; } };
    const defLoss = () => {
      const cand = []; defIds.forEach(i => { if (S.u[i].st === 'map') cand.push(i); });
      const id = pickLoss(S, cand); if (id) { res.lines.push('Se pierde ' + U(id).name + ' (defensor)'); killDef(id); }
    };
    const fortLoss = (grp, h, owner) => { if (T.opt(S, 'fort') && S.fort && S.fort[h] === owner && grp.length > 1 && !(S.fortKeep && S.fortKeep[owner])) { const id = pickLoss(S, grp); killUnit(S, id); res.lines.push('Ciudad fortificada (26.9): se pierde ' + U(id).name + ' en vez de retirarse'); S.stats[owner === sd ? ds : sd].kills += U(id).cf; return true; } return false; };
    const retAtk = (fz) => { // atacantes en bosque no se retiran
      const groups = {}; atk.filter(i => S.u[i].st === 'map' && !anyAtkWood(i) && U(i).cond !== 'ak').forEach(i => { (groups[S.u[i].h] = groups[S.u[i].h] || []).push(i); });
      for (const h in groups) { if (fz && fortLoss(groups[h], +h, sd)) continue; const lost = doRetreat(S, groups[h], +h, sd, [1, 2], null, manual); lost.forEach(i => res.lines.push(U(i).name + ' eliminado en la retirada')); }
    };
    const retDef = (k, fz) => {
      const groups = {}; defIds.filter(i => S.u[i].st === 'map' && U(i).cond !== 'ak').forEach(i => { (groups[S.u[i].h] = groups[S.u[i].h] || []).push(i); });
      for (const h in groups) {
        if (TER[+h] === 1 || (T.stalinOn(S) && T.stalinHex(+h) && U(groups[h][0]).side === 'S')) continue; // bosque (14.2) / Línea Stalin (28.7): no se retiran
        if (fz && fortLoss(groups[h], +h, ds)) continue;
        const lost = doRetreat(S, groups[h], +h, ds, k === 2 ? [2] : [1, 2], atkFrom[0], manual);
        lost.forEach(i => { res.lines.push(U(i).name + ' eliminado en la retirada'); if (!U(i).gb) S.stats[sd].kills += U(i).cf; });
      }
    };
    { const ak = defIds.filter(i => U(i).cond === 'ak' && S.u[i].st === 'map'); // 28.5: el AK defensor solo sufre IN (intercambio), DE y RD; no puede retirarse
      if (ak.length) { if (r === 'DR') { ak.forEach(i => killDef(i)); } if (!['EX', 'DE'].includes(r)) for (const i of ak) { const k = defIds.indexOf(i); if (k >= 0) defIds.splice(k, 1); } } }
    switch (r) {
      case 'AE': atk.forEach(i => { if (S.u[i].st === 'map') { killUnit(S, i); S.stats[ds].kills += U(i).cf; } }); break;
      case 'A1': atkLoss(); retAtk(); break;
      case 'AR': retAtk(true); break;
      case 'C': break;
      case 'EX': atkLoss(); defLoss(); retDef(1); break;
      case 'DR': retDef(2, true); break;
      case 'D1': defLoss(); retDef(2); break;
      case 'DE': defIds.slice().forEach(i => { if (S.u[i].st === 'map') killDef(i); });
        gbNew.forEach(g => { if (S.u[g].st === 'map') { const lost = doRetreat(S, [g], S.u[g].h, ds, [2], atkFrom[0], manual); lost.forEach(i => res.lines.push(U(i).name + ' eliminado (no puede retirarse)')); } });
        break;
      case 'DS': defIds.forEach(i => { if (S.u[i].st === 'map') { killUnit(S, i, 'surr'); S.stats[sd].kills += U(i).cf; } }); break;
    }
    log(S, msg, 'cb');
    res.lines.forEach(l => log(S, '   ' + l, 'cb'));
    // control de hexes vaciados no cambia (sin avance), pero control de ciudad por ocupación se mantiene
    checkInstant(S); S.last2 = res; return res;
  };

  // ¿debe atacar alguien aún? (unidades en ZC enemiga que no han atacado)
  T.pendingForced = function (S) {
    const sd = S.side, ez = getZoc(S, other(sd)), l = [];
    const fo = T.opt(S, 'fort') && S.fort;
    for (const id in S.u) { const q = S.u[id], u = U(id); if (u.side !== sd || q.st !== 'map' || noAtk(u) || q.att || q.va || q.va2) continue; if (!ez[q.h] || !T.adjEnemies(S, id).length) continue;
      if (fo) { if (fo[q.h] === sd) continue; const adj = T.adjEnemies(S, id); if (adj.length && adj.every(n => fo[n] === other(sd))) continue; } // 26.9: combate voluntario con ciudades fortificadas
      l.push(id); }
    return l;
  };
  // adyacentes enemigos de una unidad
  T.adjEnemies = function (S, id) { const q = S.u[id], r = []; if (shareChute(S, id)) return S._occ[q.h].some(x => U(x).side !== U(id).side && !S.u[x].dfd) ? [q.h] : []; // 28.6.5.c: solo atacan al apilamiento sobre el que han caído
    for (const n of NB[q.h]) if (S._occ[n].length && enemyAt(S, n, U(id).side) && !S._occ[n].some(x => S.u[x].dfd)) r.push(n); return r; };

  // rendición forzosa de unidades en ZC que no pueden hacer un ataque válido
  T.autoForced = function (S) {
    const lst = T.pendingForced(S).filter(id => T.adjEnemies(S, id).length > 0);
    for (const id of lst) {
      if (S.u[id].att || S.u[id].st !== 'map') continue; const adj = T.adjEnemies(S, id); let best = null, bl = -9;
      const fo = T.opt(S, 'fort') && S.fort, sdx = S.side; const all = adj.filter(n => !(fo && fo[n] === other(sdx)));
      let grp = null;
      if (all.length > 1) { const pv = T.preview(S, [id], all, 0); if (pv.ok) grp = all; }
      if (!grp) for (const h of adj) { const pv = T.preview(S, [id], [h], 0); if (pv.lvl > bl) { bl = pv.lvl; best = h; } }
      if (grp) { const mates = lst.filter(o => o !== id && S.u[o].st === 'map' && !S.u[o].att && T.adjEnemies(S, o).every(n => grp.includes(n)) && T.adjEnemies(S, o).length); T.attack(S, [id].concat(mates), grp, 0); }
      else if (bl >= 0 && best !== null) {
        const mates = lst.filter(o => o !== id && S.u[o].st === 'map' && !S.u[o].att && NB[S.u[o].h].includes(best) && T.adjEnemies(S, o).length === 1);
        T.attack(S, [id].concat(mates), [best], 0);
      } else { if (T.DBG) T.DBG(S, id, adj); log(S, U(id).name + ' se rinde (ataque no válido)', 'cb'); killUnit(S, id, 'surr'); }
    }
  };

  // fases --------------------------------------------------------------
  T.endMove = function (S) { // pasa de movimiento a combate
    if (S.phase !== 'move' || S.pend || S.pendDebt) return;
    arrLeft(S);
    // unidades en ZC que no puedan hacer ataque válido: rendición
    const pend = T.pendingForced(S);
    for (const id of pend) {
      const adj = T.adjEnemies(S, id); if (!adj.length) continue;
      const ok = adj.some(h => { const near = Object.keys(S.u).filter(o => S.u[o].st === 'map' && U(o).side === S.side && !noAtk(U(o)) && !S.u[o].att && !S.u[o].va2 && NB[S.u[o].h].includes(h)); const fo = T.opt(S, 'fort') && S.fort; const hs = [h]; let ch = true; while (ch) { ch = false; for (const o of near) for (const n of T.adjEnemies(S, o)) if (!hs.includes(n) && !(fo && fo[n] === other(S.side))) { hs.push(n); ch = true; } } const nr = Object.keys(S.u).filter(o => S.u[o].st === 'map' && U(o).side === S.side && !noAtk(U(o)) && !S.u[o].att && !S.u[o].va2 && hs.some(x => NB[S.u[o].h].includes(x))); return T.preview(S, nr, hs, 0).lvl >= 0; });
      if (!ok) { log(S, U(id).name + ' se rinde (ataque no válido)', 'cb'); killUnit(S, id, 'surr'); }
    }
    if (S.imp === 2) for (const id in S.u) { const q = S.u[id]; if (!q.va2 || q.st !== 'map') continue; // 16.3
      const adj = T.adjEnemies(S, id); if (!adj.length) continue;
      const cov = adj.every(h => Object.keys(S.u).some(o => o !== id && S.u[o].st === 'map' && U(o).side === S.side && !noAtk(U(o)) && !S.u[o].va2 && !S.u[o].att && NB[S.u[o].h].includes(h)));
      if (!cov) { log(S, U(id).name + ' se rinde (16.3: VA del 1.er impulso sin otras unidades que ataquen a las adyacentes)', 'cb'); killUnit(S, id, 'surr'); } }
    if (S.side === 'A') T.partisanRemove(S);
    S.phase = 'combat'; ev(S, { t: 'phase' });
  };
  T.endCombat = function (S) { // fin de impulso
    if (S.phase !== 'combat' || S.pend) return;
    if (S.imp === 2 && S.side === 'S' && S.manArr && S.manArr.S && S.partT !== S.turn && T.partList(S).length && partCands(S).length) { S.partT = S.turn; S.phase = 'part'; ev(S, { t: 'phase' }); return; } // 19.4
    T.autoForced(S);
    if (S.imp === 1) {
      if (S.leaderPen[S.side] === 2) S.leaderPen[S.side] = 0; else if (S.leaderPen[S.side] === 3) S.leaderPen[S.side] = 2;
      S.imp = 2; S.phase = 'move';
      { const sh = Object.keys(S.u).filter(i => U(i).kind === 'para' && shareChute(S, i)).sort((x, y) => U(x).cf - U(y).cf); const seen = {}; for (const i of sh) { const hh = S.u[i].h; if (seen[hh]) continue; seen[hh] = 1; log(S, U(i).name + ' es destruido: comparte hexágono con unidades rusas al comienzo de un segundo impulso (28.6.5.c)', 'cb'); killUnit(S, i, 'gone'); } } // una unidad de paracaidistas por hexágono
      for (const id in S.u) S.u[id].va2 = S.u[id].va ? 1 : 0;
      { const zE = {}; for (const sdx of ['A', 'S']) zE[sdx] = getZoc(S, sdx); for (const id in S.u) { const q = S.u[id]; q.zs = (q.st === 'map' && zE[U(id).side === 'A' ? 'S' : 'A'][q.h]) ? 1 : 0; } }
      for (const id in S.u) { const q = S.u[id]; if (q.mv || q.rail || q.att || q.va) q.fa = 1; } // 26.9: no se mueve ni ataca en ninguno de los dos impulsos
      for (const id in S.u) { const q = S.u[id]; q.mv = 0; q.rail = 0; q.att = 0; q.dfd = 0; if (!q.va) q.va = 0; q.free = 0; }
      for (const id in S.u) S.u[id].va = 0;
      northRein(S); placeArrivals(S); bump(S); // 20.6: también pueden entrar en el segundo impulso
      log(S, '— 2º impulso —', 'imp');
    } else finalPhase(S);
    checkInstant(S);
  };
  T.endMoveOnlyIfNoMoves = function () {};

  function railClean(S, sd) { // 9.4.1/9.4.4: hexágonos ferroviarios propios conectados a una ciudad propia o al margen propio sin ZC ni ciudades enemigas
    const own = sd === 'A' ? 1 : 2, ez = getZoc(S, other(sd)), ok = new Uint8Array(N);
    const pass = h => RAILN[h].length > 0 && LAND[h] && S.ctrl[h] === own && !(S._occ[h].length && enemyAt(S, h, sd)) && (CITY[h] ? true : !ez[h]);
    let fr = []; for (let h = 0; h < N; h++) if (pass(h) && (CITY[h] || T.ownMargin(sd, h))) { ok[h] = 1; fr.push(h); }
    while (fr.length) { const nx = []; for (const h of fr) for (const n of RAILN[h]) if (!ok[n] && pass(n)) { ok[n] = 1; nx.push(n); } fr = nx; }
    return ok;
  }
  T.railClean = railClean; T.railConvert = (S, sd) => railConvert(S, sd);
  function axisConnected(S, skip) { // hexes axr conectados por ferrocarril propio a una fuente del Eje (ciudad controlada o margen occidental)
    const seen = new Uint8Array(N); let fr = [];
    for (let h = 0; h < N; h++) if (S.axr[h] === 1 && !skip.has(h) && ((CITY[h] && S.ctrl[h] === 1) || T.ownMargin('A', h))) { seen[h] = 1; fr.push(h); }
    while (fr.length) { const nx = []; for (const h of fr) for (const n of RAILN[h]) if (!seen[n] && S.axr[n] === 1 && !skip.has(n)) { seen[n] = 1; nx.push(n); } fr = nx; }
    return seen;
  }
  function railRetreat(S) { // 9.4.5: el TF del Eje retrocede hasta justo más allá del hexágono ferroviario más lejano ocupado/atravesado por los soviéticos
    const ok = railClean(S, 'S'); const skip = new Set(); for (const k in S.tfv || {}) { const h = +k; if (ok[h] && S.axr[h] === 1) skip.add(h); }
    if (!skip.size) return;
    const before = axisConnected(S, new Set()), after = axisConnected(S, skip);
    for (let h = 0; h < N; h++) if (S.axr[h] === 1 && (skip.has(h) || (before[h] && !after[h]))) S.axr[h] = 0;
  }
  function railConvert(S, sd) {
    if (sd === 'S') { railRetreat(S); return; }
    const ok = railClean(S, 'A');
    for (let h = 0; h < N; h++) if (CITY[h] && S.ctrl[h] === 1 && RAILN[h].length && S.axr[h] !== 1) S.axr[h] = 1; // 9.4.3
    // 9.4.3: el ferrocarril entre dos ciudades controladas, sin unidades ni ZC enemigas, pasa a ser propio
    let budget = 40000; const cities = []; for (let h = 0; h < N; h++) if ((CITY[h] || JUNC[h]) && ok[h] && S.ctrl[h] === 1 && RAILN[h].length) cities.push(h); // 9.4.2: los nudos cuentan como ciudades al comprobar el control ferroviario
    for (const c of cities) {
      const stack = [c], on = new Set([c]);
      const dfs = h => { for (const n of RAILN[h]) { if (budget-- <= 0) return; if (on.has(n) || !ok[n]) continue;
        if (CITY[n] || JUNC[n]) { if (n !== c) { for (const x of stack) S.axr[x] = 1; S.axr[n] = 1; } continue; }
        on.add(n); stack.push(n); dfs(n); stack.pop(); on.delete(n); } };
      dfs(c);
    }
    // 9.4.4: el TF avanza hasta el hexágono ferroviario más lejano ocupado/atravesado por el Eje (con ruta limpia al ocupar y ahora)
    const par = new Map(); let fr = []; for (let h = 0; h < N; h++) if (S.axr[h] === 1 && ok[h]) { par.set(h, -1); fr.push(h); }
    while (fr.length) { const nx = []; for (const h of fr) for (const n of RAILN[h]) if (!par.has(n) && ok[n]) { par.set(n, h); nx.push(n); } fr = nx; }
    for (const k in S.tfv || {}) { let h = +k; if (!par.has(h)) continue; while (h >= 0 && S.axr[h] !== 1) { S.axr[h] = 1; h = par.get(h); } }
  }
  function finalPhase(S) {
    const sd = S.side; S._endK = S.turn; bump(S); T.updateControl(S); if (S.leaderPen[sd] === 2) S.leaderPen[sd] = 0;
    railConvert(S, sd);
    bump(S);
    // eliminar sin suministro
    const out = [];
    for (const id in S.u) { const u = U(id), q = S.u[id]; if (u.side !== sd || q.st !== 'map') continue; if (u.kind === 'worker' || u.kind === 'leader' || u.kind === 'partisan') continue; if (!T.supplied(S, id)) out.push(id); }
    out.forEach(id => { killUnit(S, id); });
    if (out.length) log(S, out.length + ' unidades eliminadas por falta de suministro: ' + out.map(i => U(i).name).slice(0, 8).join(', '), 'big');
    if (T.opt(S, 'fort') && S.fort) { // 26.9
      S.fortN = S.fortN || { A: 0, S: 0 };
      for (const id in S.fortC || {}) { const q = S.u[id], h = S.fortC[id]; if (q.st === 'map' && q.h === h && !q.mv && !q.rail && !q.att && !q.va && !q.fa && !S.fort[h] && S.fortWant && S.fortWant[id] && S.fortN[sd] < 4 && S.ctrl[h] === (sd === 'A' ? 1 : 2)) { S.fort[h] = sd; S.fortN[sd]++; log(S, 'Ciudad fortificada: ' + T.hexName(h) + ' (26.9)', 'arr'); } }
      for (const h in S.fort) if (S.ctrl[h] !== (S.fort[h] === 'A' ? 1 : 2)) { delete S.fort[h]; log(S, 'Se pierde la fortificación de ' + T.hexName(+h), 'big'); }
    }
    if (sd === 'A' && T.opt(S, 'nat')) { // 26.6.3
      const bad = []; for (const id in S.u) { const q = S.u[id], u = U(id); if (q.st === 'map' && u.side === 'A' && MINOR[u.nat] && (!T.natOK(S, id, q.h) || !T.ctryOK(S, id, q.h))) bad.push(id); }
      for (const h of new Set(Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && MINOR[U(i).nat]).map(i => S.u[i].h))) { const l = S._occ[h].filter(i => MINOR[U(i).nat] && U(i).side === 'A'); const g = {}; l.forEach(i => (g[U(i).nat] = g[U(i).nat] || []).push(i)); const ks = Object.keys(g); if (ks.length > 1) { ks.sort((a, b) => g[b].length - g[a].length); ks.slice(1).forEach(k => g[k].forEach(i => { if (!bad.includes(i)) bad.push(i); })); } }
      bad.forEach(id => killUnit(S, id)); if (bad.length) log(S, 'Restricciones nacionales (26.6.3): eliminadas ' + bad.map(i => U(i).name).join(', '), 'big');
    }
    if (sd === 'S') {
      if (T.opt(S, 'bank') && S.bankSave) S.bank = (S.bank || 0) + Math.max(0, S.rpAvail); S.bankSave = false;
      T.partisanReturn(S);
      if (!S.surr.FN && S.ctrl[LAB.B14] === 2) surrenderNation(S, 'FN');
      if (!S.surr.RM && S.ctrl[LAB.BB31] === 2) surrenderNation(S, 'RM');
      if (!S.surr.HU) { let n = 0; const HUN = T.hungSet(); /* 24.2: territorio húngaro según las fronteras del mapa */ for (const id in S.u) { const q = S.u[id]; if (U(id).side === 'S' && q.st === 'map' && HUN.has(q.h) && !['worker', 'partisan'].includes(U(id).kind)) n++; } if (n >= 5) surrenderNation(S, 'HU'); }
      // fin de turno de juego
      checkSudden(S);
      if (S.over) return;
      const scn = T.scenOf(S);
      if (S.turn >= scn.t1 && scn.line) {
        const v = T.vp(S), ok = v.net >= scn.vp;
        S.over = { w: ok ? 'A' : 'S', why: scn.name + ': puntuación final ' + (v.net >= 0 ? '+' : '') + v.net + ' PV (el Eje necesita ' + (scn.vp >= 0 ? '+' : '') + scn.vp + ' o más)' };
        return;
      }
      if (S.turn >= scn.t1 && scn.t1 < LASTTURN) { endCampaign(S); return; }
      if (S.turn >= LASTTURN) { endCampaign(S); return; }
      S.turn++;
    }
    histPush(S); S.lastSide = sd; S.last = S.cur; S.cur = [];
    S.side = other(sd); S.leaderPen[S.side] = S.leaderPen[S.side] && S.leaderPen[S.side] > 0 ? S.leaderPen[S.side] : 0;
    startTurn(S);
  }
  function checkSudden(S) {
    if (T.scenOf(S).nosd) return;
    if (T.turnMonth(S.turn) !== 4) return;
    const y = T.turnYear(S.turn), c = l => S.ctrl[LAB[l]];
    if (OBJ[y]) { if (OBJ[y].every(l => c(l) === 1)) S.over = { w: 'A', why: 'Victoria por desenlace repentino del Eje (' + y + '): controla todos los objetivos' }; else if (OBJ[y].every(l => c(l) === 2)) S.over = { w: 'S', why: 'Victoria soviética por desenlace repentino (' + y + '): controla todos los objetivos (25.2)' }; }
    else if (y === 1945) {
      const oils = ['AA29', 'PP13', 'QQ7'];
      if (S.surr.FN && S.surr.RM && S.surr.HU && GER.some(l => c(l) === 2) && oils.every(l => c(l) === 2)) S.over = { w: 'S', why: 'Victoria soviética por desenlace repentino (1945)' };
      else if (GER.every(l => c(l) === 1) && oils.some(l => c(l) === 1) && !S.surr.RM && !S.surr.HU) S.over = { w: 'A', why: 'Victoria del Eje por desenlace repentino (1945)' };
    }
  }
  function endCampaign(S) {
    if (S.ctrl[LAB.E31] === 2) S.over = { w: 'S', why: 'Los soviéticos controlan Berlín al final de MAY-JUN 1945' };
    else S.over = { w: 'A', why: 'Los soviéticos no controlan Berlín al final de MAY-JUN 1945' };
  }
  T._kill = killUnit; T._axisRepl = axisRepl; // solo para pruebas
  function ukCheck(S) { if (S.ukT === undefined && T.opt(S, 'v287') && S.chit && S.chit.A === 'ukr' && S.ctrl[LAB.W19] === 1 && S.ctrl[LAB.DD24] === 1) { S.ukT = S.turn; log(S, 'Kiev y Odesa en poder del Eje: el Ejército ucraniano estará disponible (28.7)', 'arr'); } }
  T.updateControl = function (S) { ukCheck(S); // 17.2.1: control de ciudades (ocupación / ZC propia no disputada / ninguno si ZC de ambos)
    if (S.over) return; S.cl = S.cl || {};
    const za = getZoc(S, 'A', true), zs = getZoc(S, 'S', true); // 19.2: la ZC de los partisanos no sirve para tomar el control
    for (let h = 0; h < N; h++) {
      if (!(CITY[h] || OIL[h] || JUNC[h]) || !LAND[h]) continue; // 9.4.2: el control de un nudo ferroviario se determina como el de una ciudad
      if (S.cl[h] === undefined) S.cl[h] = S.ctrl[h] === 1 ? 1 : 2;
      const o = S._occ[h]; let c;
      const oc = o.filter(x => U(x).kind !== 'partisan'); // una ciudad ocupada solo por partisanos no cambia de manos (19.2)
      if (oc.length) c = U(oc[0]).side === 'A' ? 1 : 2;
      else if (za[h] && zs[h]) c = 0;
      else if (za[h]) c = 1;
      else if (zs[h]) c = 2;
      else c = S.cl[h];
      if (c) S.cl[h] = c;
      if (S.ctrl[h] !== c) { if (JUNC[h] && !CITY[h] && !OIL[h]) { if (c) S.ctrl[h] = c; } else { setCtrl(S, h, c); if (c === 0) S.axr[h] = 0; } }
    }
    if (T.opt(S, 'v286d') && !S.warOn && SEAS.s.every(l => S.ctrl[LAB[l]] === 1)) { S.warOn = 1; log(S, 'Rumanía y Hungría entran en guerra: el Eje controla los tres puertos del mar Negro (28.6)', 'big'); }
    if (S.ctrl[LAB.C1] === 1 && !S.arkLost) { S.arkLost = 1; log(S, 'El Eje controla Arcángel: deja de generar PR de forma permanente (22.4)', 'big'); }
  };
  function checkInstant(S) {
    if (S.over) return;
    T.updateControl(S);
    const scn = T.scenOf(S);
    if ((S.opts.scen === 'estalla' || S.opts.scen === 'barb') && T.turnYear(S.turn) === 1941 && S.turn <= 4 && S.ctrl[LAB.R9] === 1) { S.over = { w: 'A', why: 'El Eje controla Moscú en 1941 (victoria inmediata del escenario)' }; return; }
    if (scn.nosd) return;
    if (S.ctrl[LAB.E31] === 2) S.over = { w: 'S', why: 'Los soviéticos controlan Berlín' }; // 25.1.2
    if (S.u.S000 && S.u.S000.st !== 'map' && S.ctrl[LAB.R9] === 1) S.over = { w: 'A', why: 'El Eje controla Moscú y Stalin ha sido eliminado' };
  }

  // información de puntuación
  T.score = function (S) {
    let a = 0, s = 0; const cities = [];
    D.hexes.forEach((h, i) => { if (h.city === 2 || OIL[i]) { if (S.ctrl[i] === 1) a++; else if (S.ctrl[i] === 2) s++; } });
    return { A: a, S: s };
  };
  T.objectives = function (S) {
    const y = T.turnYear(S.turn); const ny = T.turnMonth(S.turn) === 4 ? y : (T.turnMonth(S.turn) > 4 ? y + 0 : y + (T.turnMonth(S.turn) < 4 ? 1 : 0));
    const yy = T.turnMonth(S.turn) <= 3 ? y + 1 : y;
    return { year: yy, list: (OBJ[yy] || []).map(l => ({ l: l, i: LAB[l], ctrl: S.ctrl[LAB[l]] })) };
  };
  T.OBJ = OBJ; T.GER = GER;
  return T;
});
