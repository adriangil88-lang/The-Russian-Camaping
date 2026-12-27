'use strict';
// ORÁCULO 2 (independiente) — La Campaña de Rusia.
// No reutiliza la lógica del motor para calcular lo esperado: geometría, ZC, alcance, ratio, TRC, clima, apilamiento
// y suministro se recalculan aquí a partir de data.json (hexágonos x/y, terreno, ríos, ferrocarril) y del texto del reglamento.
// Uso: node audit/oracle2.js <partidas> <semilla> [escenario]    (env: ONLY=n para una sola partida, LEVEL=easy|medium|hard)
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const T = require(ROOT + '/engine.js');
const DATA = JSON.parse(fs.readFileSync(ROOT + '/data.json'));
T.init(DATA);
const AI = require(ROOT + '/ai.js');
const WT = JSON.parse(fs.readFileSync(ROOT + '/weights.json'));

// ============================================================ informe de violaciones
var DBGR; let DBGN = 0; const V = {}; let CUR = { g: 0, step: 0 };
function viol(id, msg) { const v = V[id] = V[id] || { n: 0, ex: [] }; v.n++; if (v.ex.length < 4) v.ex.push('g' + CUR.g + ' ' + CUR.step + ' T' + (CUR.turn || '?') + ': ' + msg); }
const COV = {}; function cov(id) { COV[id] = (COV[id] || 0) + 1; }

// ============================================================ tablas transcritas de las imágenes del módulo (ayudas.pdf)
const CRT = { // columnas: 1-6/1-5, 1-4/1-3, 1-2, 1-1, 2-1, 3-1, 4-1, 5-1/6-1, 7-1/9-1 ; filas dado 1..6
  c: [['AE', 'AE', 'AE', 'A1', 'AR', 'AR'], ['AE', 'AE', 'A1', 'AR', 'AR', 'C'], ['AE', 'A1', 'AR', 'AR', 'C', 'EX'], ['A1', 'A1', 'AR', 'C', 'EX', 'DR'], ['A1', 'AR', 'C', 'EX', 'DR', 'D1'], ['AR', 'C', 'EX', 'DR', 'D1', 'DE'], ['C', 'EX', 'DR', 'D1', 'DE', 'DS'], ['EX', 'DR', 'D1', 'DE', 'DE', 'DS'], ['DR', 'D1', 'DE', 'DS', 'DS', 'DS']],
  // ratio (a favor del atacante: n:1 -> n ; 1:n -> -n) a columna
  col(r) { if (r <= -5) return 0; if (r <= -3) return 1; if (r === -2) return 2; if (r === 1) return 3; if (r === 2) return 4; if (r === 3) return 5; if (r === 4) return 6; if (r <= 6) return 7; return 8; }
};
// tabla meteorológica: por mes (0=MAY-JUN,1=JUL-AGO,2=SEP-OCT,3=NOV-DIC,4=ENE-FEB,5=MAR-ABR) filas dado+MTD 0..7 -> [clima, variación MTD]
const WX = {
  5: [['C', 3], ['L', 2], ['L', 2], ['L', 2], ['L', 2], ['M', -3], ['M', -3], ['N', -6]],
  2: [['C', 1], ['C', 1], ['C', 1], ['C', 1], ['L', 0], ['L', 0], ['L', 0], ['M', -3]],
  3: [['L', 4], ['L', 4], ['L', 4], ['M', -2], ['N', -3], ['N', -3], ['N', -3], ['N', -3]]
};
// 15.6 / 15.9 apoyo aéreo disponible [año][clima] — Stuka (Eje) y Sturmovik (URSS)
const STUKA = { 1941: { C: 3, L: 1, M: 1, N: 0 }, 1942: { C: 2, L: 1, M: 1, N: 0 }, 1943: { C: 1, L: 0, M: 0, N: 0 } };
const STURM = { 1943: { C: 1, L: 0, M: 0, N: 0 }, 1944: { C: 2, L: 1, M: 0, N: 0 }, 1945: { C: 3, L: 1, M: 1, N: 0 } };

// ============================================================ geometría propia (a partir de x/y)
const H = DATA.hexes, N = H.length, STEP = DATA.hw;
const NB = H.map(() => []);
{ const cell = {}; const key = (x, y) => Math.floor(x / 90) + ',' + Math.floor(y / 90);
  H.forEach((h, i) => { if (h.off) return; (cell[key(h.x, h.y)] = cell[key(h.x, h.y)] || []).push(i); });
  H.forEach((h, i) => { if (h.off) return; const cx = Math.floor(h.x / 90), cy = Math.floor(h.y / 90);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of (cell[(cx + a) + ',' + (cy + b)] || [])) { if (j === i) continue; const d = Math.hypot(H[j].x - h.x, H[j].y - h.y); if (d < STEP * 1.1) NB[i].push(j); } }); }
const LAB = {}; H.forEach((h, i) => LAB[h.l] = i);
const LAND = H.map(h => h.t !== 4 && !h.off);
const RIV = new Set(); DATA.rivx.forEach(([a, b]) => { RIV.add(a * 4096 + b); RIV.add(b * 4096 + a); });
const RAIL = H.map(() => []); DATA.rail.forEach(([a, b]) => { RAIL[a].push(b); RAIL[b].push(a); });
// lados prohibidos (líneas de puntos blancas, TET) — transcritos de la imagen del mapa
const PROH = new Set(); [['B15', 'C15'], ['B4', 'B3'], ['C28', 'D28'], ['C28', 'D29'], ['C2', 'C1'], ['E5', 'F5'], ['F18', 'F17'], ['G24', 'G23'], ['II20', 'JJ21'], ['JJ17', 'KK17'], ['KK19', 'KK18'], ['B5', 'C5'], ['C5', 'C4'], ['E5', 'E4'], ['G23', 'H24']].forEach(([a, b]) => { if (LAB[a] !== undefined && LAB[b] !== undefined) { PROH.add(LAB[a] * 4096 + LAB[b]); PROH.add(LAB[b] * 4096 + LAB[a]); } });
const STRAIT = new Set([LAB.KK19 * 4096 + LAB.KK20, LAB.KK20 * 4096 + LAB.KK19]);
const adj = (a, b) => NB[a].includes(b) && !PROH.has(a * 4096 + b);
function hdist(a, b) { // distancia en hexágonos por BFS ignorando terreno (independiente de cubos)
  if (a === b) return 0; let fr = [a]; const seen = new Set([a]); for (let d = 1; d <= 40; d++) { const nx = []; for (const h of fr) for (const n of NB[h]) { if (seen.has(n)) continue; if (n === b) return d; seen.add(n); nx.push(n); } fr = nx; } return 99; }

// ============================================================ utilidades de estado
const U = id => T.units[id];
const onMap = (S, id) => S.u[id].st === 'map' && S.u[id].h >= 0;
function occ(S) { const o = new Map(); for (const id in S.u) if (onMap(S, id)) { const h = S.u[id].h; if (!o.has(h)) o.set(h, []); o.get(h).push(id); } return o; }
const sideOf = id => U(id).side;
// 7.1 / 7.3: ZC de un bando (todas las unidades salvo partisanos: hexágono propio + 6 adyacentes; partisanos solo su hexágono)
function zoc(S, side, OCC, withHQ) {
  const z = new Set();
  for (const [h, ids] of OCC) { let full = false, part = false; for (const id of ids) { const u = U(id); if (u.side !== side) continue; if (u.kind === 'partisan') part = true; else if (u.kind !== 'worker') full = true; }
    if (full) { z.add(h); for (const n of NB[h]) if (LAND[n] && !PROH.has(h * 4096 + n) && !STRAIT.has(h * 4096 + n)) z.add(n);/*8.5.2*/ } else if (part) z.add(h); }
  return z;
}
const size = u => T.usize(u); // el tamaño de cada ficha es dato de la ficha
function stackLegal(S, hex, ids) { let n = 0, army = false; for (const id of ids) { const u = U(id); if (u.kind === 'hq' || u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan' || u.id === 'A050') continue; n++; if (size(u) >= 4) army = true; } return n <= (army ? 2 : 3); }

// ============================================================ TCM (movimiento) — transcrito de la tabla del módulo
function allowance(S, id, imp, wx) {
  const u = U(id); if (u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan') return 0;
  const mf = u.mf;
  if (u.kind === 'hq') return imp === 1 ? 0 : mf; // 11.1
  if (imp === 1) return wx === 'C' ? mf : wx === 'L' ? Math.min(mf, 4) : wx === 'M' ? Math.min(mf, 2) : Math.ceil(mf / 2);
  // segundo impulso (columnas de la TCM)
  let col;
  const ger = u.side === 'A' && (u.nat === 'GE' || u.nat === 'SS' || u.nat === 'LW');
  if (ger && (u.kind === 'armor' || u.kind === 'mech')) col = 'A'; // alemán blindado/motorizado
  else if (ger) col = 'B';
  else if (u.side === 'A') col = (u.kind === 'armor' || u.kind === 'mech') ? 'B' : 'C';
  else col = (u.kind === 'armor' || (u.gd && (u.kind === 'inf' || u.kind === 'cav'))) ? 'B' : 'C'; // TCM: blindados rusos y Guardia (inf./cab.) = 2
  const v = col === 'A' ? { C: 4, L: 2, M: 0, N: 1 } : col === 'B' ? { C: 2, L: 2, M: 0, N: 1 } : { C: 0, L: 0, M: 0, N: 0 };
  return Math.min(mf, v[wx]);
}
function mustStop(S, id, h) { // TET: bosque / montaña / pantano
  const u = U(id); const t = H[h].t; const k = u.kind === 'leader' ? 'mtn' : u.kind;
  if (t === 1) return !(k === 'inf' || k === 'mtn' || k === 'para' || k === 'lw');
  if (t === 2) return k !== 'mtn';
  if (t === 3) return S.wx !== 'N';
  return false;
}
// alcance independiente de movimiento terrestre (sin ferrocarril/mar), opciones por defecto
function myReach(S, id, OCC) {
  const u = U(id), q = S.u[id], sd = u.side, es = sd === 'A' ? 'S' : 'A';
  const A = allowance(S, id, S.imp, S.wx); const out = new Map(); if (A <= 0) return out;
  const ez = zoc(S, es, OCC, S.__hqzoc); const start = q.h;
  if (S.imp === 2 && ez.has(start)) return out; // 8.4
  out.set(start, 0); let fr = [start]; const stopped = new Set();
  for (let step = 1; step <= A; step++) { const nx = [];
    for (const h of fr) { if (h !== start && stopped.has(h)) continue;
      for (const n of NB[h]) {
        if (!LAND[n] || PROH.has(h * 4096 + n) || out.has(n)) continue;
        const o = OCC.get(n); if (o && o.some(x => sideOf(x) !== sd)) continue; // no se entra en hexágonos enemigos
        if (bgShut(S, n)) continue; // 5.5
        if (S.surr && S.surr.FN && T.finSet().has(n)) continue; // 24.5 (LÍMITE: el conjunto de hexágonos de Finlandia se toma del motor)
        const inz = ez.has(n);
        if (inz && S.imp === 2 && VA.has(id)) continue; // 16.2
        if (ez.has(start) && ez.has(h) && inz && h === start) continue; // 8.3 de ZC a ZC
        if ((u.kind === 'hq' || u.kind === 'leader') && inz && !(o && o.some(x => U(x).kind !== 'hq'))) continue; // 11.1
        out.set(n, step); nx.push(n); if (inz || mustStop(S, id, n) || STRAIT.has(h * 4096 + n)) stopped.add(n);
      } }
    fr = nx; if (!fr.length) break; }
  return out;
}

// ============================================================ razón de combate (13.1) y TET (14)
function mine_odds(S, atk, defHexes, opt) {
  const OCC = opt.OCC, sd = U(atk[0]).side; let A = 0;
  for (const id of atk) A += opt.cfA(id);
  let D = 0; const ah = atk.map(id => S.u[id].h); const first = S.turn === (S.f0 === 0 ? 0 : 1) && S.imp === 1 && sd === 'A';
  for (const h of defHexes) {
    const river = ah.every(a => H[a].rv && !RIV.has(a * 4096 + h)) || ah.every(a => STRAIT.has(a * 4096 + h));
    for (const id of OCC.get(h) || []) { const u = U(id); if (u.side === sd) continue; let f = opt.cfD(id), m = 1;
      if (H[h].t === 2 || H[h].city === 2) m = 2;
      if (river && !first) m = 2; // 14.1.3
      if (u.kind === 'partisan') m = 1; D += f * m; }
  }
  let lvl; if (D <= 0) return null;
  // 13.1: ratio simplificada, redondeada a favor del defensor
  if (A >= D) lvl = Math.floor(A / D + 1e-9); else lvl = -Math.ceil(D / A - 1e-9); // n:1 = n ; 1:n = -n
  return { A, D, ratio: lvl };
}
const ratioToLvl = r => r > 0 ? 4 + r : 6 + r; // 1:1 -> 5, 2:1 -> 6, 1:2 -> 4, 1:6 -> 0
const lvlToRatio = l => l >= 5 ? l - 4 : l - 6;

// ============================================================ envoltorios de acciones del motor
let S0 = null; // estado vigilado
const VA = new Set(); let vaKey = '';
function cloneS(S) { return T.clone(S); }
const origMove = T.move, origAttack = T.attack, origEndMove = T.endMove, origEndCombat = T.endCombat;
const hexNm = h => H[h].l;

T.move = function (S, id, dest, mode) {
  CUR.step++; CUR.turn = S.turn; { const k = S.turn + S.side; if (k !== vaKey) { VA.clear(); vaKey = k; } }
  const pre = cloneS(S); const OCC = occ(pre); const q = pre.u[id];
  let mineR = null, engR = null, doCmp = false;
  if (mode !== 'rail' && !(q.mv || q.va || q.rail) && S.phase === 'move' && !S.opts.o) { doCmp = true; mineR = myReach(pre, id, OCC); engR = origReach(pre, id); }
  const r = origMove.apply(T, arguments);
  if (doCmp) {
    cov('MOVE.reach');
    const me = new Set([...mineR.keys()].filter(h => h !== q.h)), en = new Set([...engR.keys()].filter(h => h !== q.h));
    for (const h of en) if (!me.has(h)) viol('MOVE.extra', U(id).name + ' (' + U(id).kind + ') puede ir a ' + hexNm(h) + ' según el motor pero no según el oráculo (imp ' + pre.imp + ', clima ' + pre.wx + ', desde ' + hexNm(q.h) + ')');
    for (const h of me) if (!en.has(h)) viol('MOVE.missing', U(id).name + ' (' + U(id).kind + ') debería poder ir a ' + hexNm(h) + ' según el oráculo pero el motor no lo permite (imp ' + pre.imp + ', clima ' + pre.wx + ', desde ' + hexNm(q.h) + ')');
  }
  return r;
};
let origReach = (S, id) => T.reach(S, id);
// (ferrocarril más abajo)


// ---------- ferrocarril (9): capacidad, propiedad de la vía, ZC, trayecto continuo, márgenes (9.3.4), tramo GG19–HH21 (8.6)
const RAILCNT = {}; 
function ownRailMine(S, sd, h, OCC) { return RAIL[h].length > 0 && (sd === 'A' ? S.axr[h] === 1 : (S.axr[h] !== 1 && S.ctrl[h] === 2)); }
const BGSET = new Set(((DATA.ctry && DATA.ctry.BG) || []).map(l => LAB[l])); const bgShut = (S, n) => !S.bgOpen && BGSET.has(n); // 5.5 (LÍMITE: el conjunto BG sale de data.json y bgOpen (20.7) del estado)
function myRailReach(S, id, OCC, ez, margins) {
  const sd = sideOf(id), start = S.u[id].h, out = new Set([start]); if (!ownRailMine(S, sd, start, OCC) || ez.has(start)) return out;
  const mk = h => sd === 'A' ? isWest(h) : (isEast(h) || H[h].l.startsWith('QQ'));
  const marg = []; if (margins) for (let h = 0; h < N; h++) if (RAIL[h].length && LAND[h] && ownRailMine(S, sd, h, OCC) && mk(h) && !(OCC.get(h) || []).some(x => U(x).kind === 'partisan') && !ez.has(h)) marg.push(h);
  const nb = h => { const l = RAIL[h].slice(); if (H[h].l === 'GG19') l.push(LAB.HH21); if (H[h].l === 'HH21') l.push(LAB.GG19); if (margins && marg.includes(h)) l.push(...marg); return l; };
  let fr = [start]; while (fr.length) { const nx = []; for (const h of fr) for (const n of nb(h)) { if (out.has(n) || !LAND[n] || bgShut(S, n) || (S.surr.FN && T.finSet().has(n)) || !ownRailMine(S, sd, n, OCC) || ez.has(n) || (OCC.get(n) || []).some(x => sideOf(x) !== sd)) continue; out.add(n); nx.push(n); } fr = nx; }
  return out;
}
const origMove2 = T.move;
T.move = function (S, id, dest, mode) {
  if (mode !== 'rail') return origMove2.apply(T, arguments);
  CUR.turn = S.turn; const pre = cloneS(S), q = pre.u[id];
  const OCC = occ(pre), sd = sideOf(id), ez = zoc(pre, sd === 'A' ? 'S' : 'A', OCC, true);
  const plain = !(S.opts && S.opts.o && Object.keys(S.opts.o).length);
  const withM = myRailReach(pre, id, OCC, ez, true), noM = myRailReach(pre, id, OCC, ez, false);
  const eligible = S.imp === 1 && q.st === 'map' && !q.mv && !q.rail && !q.va && !['hq', 'worker', 'partisan'].includes(U(id).kind) && (q.free || true);
  const r = origMove2.apply(T, arguments);
  if (r) { cov('RAIL.move'); const k = CUR.g + '|' + S.turn + sd; if (!q.free) RAILCNT[k] = (RAILCNT[k] || 0) + 1; const cap = sd === 'A' ? (pre.wx === 'N' ? 3 : 6) : 5;
    if (S.imp !== 1) viol('RAIL.imp', 'ferrocarril fuera del primer impulso (9.3.1)');
    if (RAILCNT[k] > cap) viol('RAIL.cap', 'más de ' + cap + ' unidades por ferrocarril en el turno ' + S.turn + ' (' + sd + ', clima ' + pre.wx + ') (9.2)');
    if (!withM.has(dest)) viol('RAIL.dest', U(id).name + ' fue por ferrocarril de ' + hexNm(q.h) + ' a ' + hexNm(dest) + ' pero el oráculo no ve vía propia continua sin ZC enemiga (9.3.2)');
    if (ez.has(q.h)) viol('RAIL.startZoc', U(id).name + ' empezó el ferrocarril en ZC enemiga (9.3.2)'); }
  if (plain && eligible && !q.rail) { cov('RAIL.reach'); const er = T.railReach(pre, id); const capOk = q.free || (RAILCNT[CUR.g + '|' + S.turn + sd] || 0) - (r ? 1 : 0) < (sd === 'A' ? (pre.wx === 'N' ? 3 : 6) : 5);
    if (capOk) { for (const h of er.keys()) if (h !== q.h && !withM.has(h)) viol('RAIL.extra', U(id).name + ': el motor permite ferrocarril a ' + hexNm(h) + ' desde ' + hexNm(q.h) + ' y el oráculo no'); 
      for (const h of noM) if (h !== q.h && !er.has(h) && stackLegal(pre, h, [id].concat(OCC.get(h) || []))) viol('RAIL.missing', U(id).name + ': el oráculo permite ferrocarril a ' + hexNm(h) + ' desde ' + hexNm(q.h) + ' y el motor no'); } }
  return r;
};

T.attack = function (S, atk, defHexes, air, manual, cap, bomb) {
  CUR.step++; CUR.turn = S.turn;
  const pre = cloneS(S); const OCC = occ(pre); const sd = pre.side;
  const supplied = id => myCombatSupplied(pre, id, OCC);
  const cfA = id => { const u = U(id); return supplied(id) ? u.cf : Math.ceil(u.cf / 2); };
  const cfD = id => { const u = U(id), c = u.cfd !== undefined ? u.cfd : u.cf; return supplied(id) ? c : Math.ceil(c / 2); };
  const mo = pre.opts && pre.opts.o && Object.keys(pre.opts.o).length ? null : mine_odds(pre, atk, defHexes, { OCC, cfA, cfD });
  const res = origAttack.apply(T, arguments);
  if (!res || !res.ok) return res;
  const post = S;
  cov('ATT');
  if (mo) {
    const base = ratioToLvl(mo.ratio);
    if (res.pv.A !== mo.A || res.pv.D !== mo.D) viol('ATT.factors', 'A/D motor ' + res.pv.A + '/' + res.pv.D + ' vs oráculo ' + mo.A + '/' + mo.D + ' (' + atk.map(i => U(i).name).join('+') + ' → ' + defHexes.map(hexNm).join('+') + ')');
    if (res.pv.base !== undefined && Math.min(14, base) !== Math.min(14, res.pv.base) && !(res.pv.base > 13 && base > 13)) viol('ATT.ratio', 'ratio base motor ' + T.lvlName(res.pv.base) + ' vs oráculo ' + lvlName(base) + ' (A' + mo.A + ' D' + mo.D + ')');
    // aire (15)
    let add = 0; if (res.pv.airN) add = pre.side === 'A' ? 3 : res.pv.airN; if (res.pv.arty) add = Math.max(add, 0);
    if (res.pv.airN) { cov('AIR'); if (pre.side === 'A' && add !== 3) viol('AIR.stuka', 'Stuka debe sumar 3 niveles'); }
    const want = Math.min(14, base + add);
    if (cap === undefined || cap === null || cap < 0 || cap >= want) { if (!res.pv.arty && !res.pv.bomb) { let w2 = want; if (pre.side === 'S' && pre.turn < 10 && w2 > 13) w2 = 13; if (res.pv.lvl !== w2) viol('ATT.level', 'nivel final motor ' + lvlName(res.pv.lvl) + ' vs oráculo ' + lvlName(w2)); } }
  }
  // TRC
  if (res.pv.auto) { { const k = pre.turn + pre.side; if (k !== vaKey) { VA.clear(); vaKey = k; } } atk.forEach(i => VA.add(i)); cov('VA'); if (res.pv.lvl < 14) viol('VA.lvl', 'VA con nivel < 10:1'); for (const id of defHexes.flatMap(h => OCC.get(h) || []).filter(x => sideOf(x) !== sd)) if (post.u[id].st === 'map') viol('VA.kill', U(id).name + ' sigue en mapa tras VA'); for (const id of atk) if (!post.u[id].va) viol('VA.flag', U(id).name + ' participó en VA sin marca (16.2)'); }
  else {
    const col = CRT.col(lvlToRatio(res.pv.lvl)), die = res.die, want = CRT.c[col][die - 1];
    if (res.r !== want) viol('CRT', 'dado ' + die + ' ratio ' + lvlName(res.pv.lvl) + ': motor ' + res.r + ' oráculo ' + want);
    if (die < 1 || die > 6) viol('DIE', 'dado fuera de 1..6: ' + die);
    checkEffects(pre, post, atk, defHexes, res, OCC);
  }
  return res;
};
const lvlName = l => l < 5 ? '1:' + (6 - l) : (l - 4) + ':1';

function checkEffects(pre, post, atk, defHexes, res, OCC) {
  const sd = pre.side, ds = sd === 'A' ? 'S' : 'A', r = res.r;
  const defIds = defHexes.flatMap(h => OCC.get(h) || []).filter(x => sideOf(x) !== sd);
  const gone = ids => ids.filter(i => !onMap(post, i));
  const lostA = gone(atk), lostD = gone(defIds);
  const woodsA = id => H[pre.u[id].h].t === 1, woodsD = id => H[pre.u[id].h].t === 1;
  const retLines = (res.lines || []).filter(l => /retirada/.test(l)).length;
  const moved = ids => ids.filter(i => onMap(post, i) && post.u[i].h !== pre.u[i].h);
  cov('EFF.' + r);
  const nameOf = ids => ids.map(i => U(i).name).join(',');
  switch (r) {
    case 'AE': if (lostA.length !== atk.length) viol('EFF.AE', 'AE: no se eliminaron todos los atacantes'); if (lostD.length) viol('EFF.AE', 'AE: el defensor perdió unidades'); break;
    case 'C': if (lostA.length || lostD.length || moved(atk).length || moved(defIds).length) viol('EFF.C', 'Contacto: hubo bajas o retiradas'); break;
    case 'A1': if (lostD.length) viol('EFF.A1', 'A1: bajas defensoras'); if (lostA.length !== 1 + retLines) viol('EFF.A1', 'A1: bajas atacantes ' + lostA.length + ' (retirada-eliminadas ' + retLines + ')'); if (moved(defIds).length) viol('EFF.A1', 'A1: el defensor se movió'); break;
    case 'AR': if (lostD.length || moved(defIds).length) viol('EFF.AR', 'AR: el defensor sufrió efectos'); if (lostA.length !== retLines) viol('EFF.AR', 'AR: bajas atacantes sin ser por retirada: ' + lostA.length + '/' + retLines); break;
    case 'EX': if (lostA.length < 1 || lostD.length < 1) viol('EFF.EX', 'IN: debe haber baja de ambos bandos (A' + lostA.length + ' D' + lostD.length + ')'); break;
    case 'D1': if (lostA.length) viol('EFF.D1', 'D1: bajas atacantes'); if (lostD.length < 1) viol('EFF.D1', 'D1: sin baja defensora'); break;
    case 'DR': if (lostA.length) viol('EFF.DR', 'DR: bajas atacantes'); break;
    case 'DE': if (lostD.length !== defIds.length) viol('EFF.DE', 'DE: sobreviven defensores ' + nameOf(defIds.filter(i => onMap(post, i)))); if (lostA.length) viol('EFF.DE', 'DE: bajas atacantes'); break;
    case 'DS': if (lostD.length !== defIds.length) viol('EFF.DS', 'DS: sobreviven defensores'); for (const i of defIds) if (post.u[i].st !== 'surr' && post.u[i].st !== 'gone' && post.u[i].st !== 'oob') viol('EFF.DS', U(i).name + ' no quedó rendido (st=' + post.u[i].st + ')'); break;
  }
  // 14.2 bosque: ni atacantes (AR, A1) ni defensores (DR, EX, D1) se retiran
  if (['AR', 'A1'].includes(r)) for (const i of atk) if (woodsA(i) && onMap(post, i) && post.u[i].h !== pre.u[i].h) viol('WOODS.att', U(i).name + ' se retiró desde bosque');
  if (['DR', 'EX', 'D1'].includes(r)) for (const i of defIds) if (woodsD(i) && onMap(post, i) && post.u[i].h !== pre.u[i].h) viol('WOODS.def', U(i).name + ' se retiró desde bosque');
  // retiradas (13.5-13.7): ≤2 hexágonos, sin ZC enemiga, no fuera de mapa, apilamiento
  const OCCp = occ(post);
  const chk = (ids, side) => { const ez = zoc(post, side === 'A' ? 'S' : 'A', OCCp, post.__hqzoc); for (const i of ids) { if (!onMap(post, i) || !onMap(pre, i)) continue; const a = pre.u[i].h, b = post.u[i].h; if (a === b) continue; cov('RET'); const d = hdist(a, b); if (d > 2) viol('RET.dist', U(i).name + ' se retiró ' + d + ' hexágonos'); if (ez.has(b) && !res.manual) viol('RET.zoc', U(i).name + ' terminó la retirada en ZC enemiga (' + hexNm(b) + ')'); if (!LAND[b]) viol('RET.water', U(i).name + ' terminó en agua'); if (OCCp.get(b) && OCCp.get(b).some(x => sideOf(x) !== side)) viol('RET.enemy', 'retirada a hexágono enemigo'); } };
  chk(atk, sd); chk(defIds, ds);
  for (const [h, ids] of OCCp) if (!stackLegal(post, h, ids)) viol('STACK.afterCombat', 'apilamiento ilegal en ' + hexNm(h) + ': ' + ids.map(i => U(i).name).join(','));
}

// ============================================================ vigilancia de turno: clima, ferrocarril, apoyo aéreo, apilamiento, suministro
const prevT = { turn: null, wdrm: null };
function watchTurn(S) {
  if (prevT.turn !== S.turn) {
    if (prevT.turn !== null && S.turn > prevT.turn) {
      const mi = ((S.turn - 1) % 6 + 6) % 6; const w = S.wx, nd = S.wdrm - prevT.wdrm; let okk = false;
      if (mi === 0 || mi === 1) okk = (w === 'C' && nd === 0); else if (mi === 4) okk = (w === 'N' && nd === 0);
      else if (S.opts && S.opts.scen === 'estalla' && S.turn === 4 && (prevT.wx === 'C' || prevT.wx === 'L')) okk = (w === (prevT.wx === 'C' ? 'N' : 'L')); // 27.2.1.3
      else for (let d = 1; d <= 6; d++) { const row = Math.max(0, Math.min(7, d + prevT.wdrm)), e = WX[mi][row]; if (e[0] === w && e[1] === nd) okk = true; }
      cov('WX'); if (!okk && !(S.opts && S.opts.hist)) viol('WX', 'turno ' + S.turn + ' mes ' + mi + ': clima ' + w + ', MTD ' + prevT.wdrm + '→' + S.wdrm + ' no es posible con ninguna tirada');
      // apoyo aéreo disponible (15.6, 15.9)
      const y = 1941 + Math.floor((S.turn + 1) / 6); const hqN = Object.keys(S.u).filter(i => U(i).kind === 'hq' && U(i).side === 'A' && S.u[i].st === 'map').length; const st = Math.min(STUKA[y] ? STUKA[y][w] : 0, hqN);
      cov('AIRAV'); if (S.air.A !== st) viol('AIR.avail', 'Stuka disponibles ' + S.air.A + ' (esperado ' + st + ', año ' + y + ', ' + w + ')');
      const sv2 = (S.turn >= 14 && STURM[y]) ? STURM[y][w] : 0; // 15.9: desde JUL-AGO 1943 (turno 14) if (S.air.S !== sv2) viol('AIR.avail', 'Sturmovik disponibles ' + S.air.S + ' (esperado ' + sv2 + ', año ' + y + ', ' + w + ')');
    }
    prevT.turn = S.turn; prevT.wdrm = S.wdrm; prevT.wx = S.wx;
  }
}
function watchStack(S, when) { // 6.2: al final de cada fase de movimiento y tras cada combate
  const OCC = occ(S); for (const [h, ids] of OCC) if (!stackLegal(S, h, ids)) viol('STACK.' + when, 'apilamiento ilegal en ' + hexNm(h) + ': ' + ids.map(i => U(i).name + '(' + size(U(i)) + ')').join(','));
}
T.endMove = function (S) {
  CUR.step++;
  const r = origEndMove.apply(T, arguments); watchTurn(S); cov('ENDMOVE');
  // 6.2 se cumple al terminar la fase de movimiento (el motor puede dejar pendiente de rendición, ver 12.5)
  watchStack(S, 'endMove');
  if (S.railUsed > (S.side === 'A' ? (S.wx === 'N' ? 3 : 6) : 5) + 99) viol('RAIL.cap', 'capacidad ferroviaria superada');
  return r;
};
const origSupplied = T.supplied; let inEnd = false, snapR = null;
T.supplied = function (S, id) { if (inEnd && !snapR && S.imp === 2) snapR = cloneS(S); return origSupplied.apply(T, arguments); };
T.endCombat = function (S) {
  CUR.step++;
  const sideBefore = S.side, impBefore = S.imp, turnBefore = S.turn;
  const preSup = impBefore === 2 ? cloneS(S) : null;
  inEnd = true; snapR = null; let r; try { r = origEndCombat.apply(T, arguments); } finally { inEnd = false; } watchTurn(S);
  if (preSup && snapR) checkSupplyEnd(preSup, S, sideBefore, snapR); else if (preSup) cov('SUP.noSnap');
  if (sideBefore === 'S' && impBefore === 2) { checkSurr(S, turnBefore); checkVictory(S, turnBefore, !(S.opts && S.opts.o && Object.keys(S.opts.o).length)); }
  watchStack(S, 'endCombat');
  return r;
};

const prevSurr = {}; // la rendición es permanente (24.1)
function checkSurr(S, turn) { // 24.3 Helsinki / Bucarest bajo control soviético en la fase final del TJS; 24.4 Italia SEP-OCT 1943; 24.5 Finlandia SEP-OCT 1944
  cov('SURR'); const hel = S.ctrl[LAB.B14] === 2, buc = LAB.H5 !== undefined ? null : null;
  const bucH = H.findIndex(h => h.name === 'Bucarest'); const bu = bucH >= 0 && S.ctrl[bucH] === 2;
  const lenAx = S.ctrl[LAB.E10] === 1; const sepoct44 = S.turn >= 21 && !lenAx; // 24.5: al inicio del primer impulso del TJE
  if ((hel || sepoct44) && !S.surr.FN && S.turn !== undefined && (hel || S.side === 'A')) viol('SURR.FN', 'Helsinki bajo control soviético al final del turno ' + turn + ' y Finlandia no se rinde (24.3)');
  if (S.surr.FN && !prevSurr.FN) prevSurr.FNwhy = (hel || sepoct44) ? 1 : 0;
  if (S.surr.FN && !prevSurr.FN && !hel && !sepoct44) viol('SURR.FN', 'Finlandia rendida en turno ' + turn + ' sin control soviético de Helsinki (24.3/24.5)');
  if (bu && !S.surr.RM) viol('SURR.RM', 'Bucarest soviética y Rumanía no se rinde (24.3)');
  if (!bu && S.surr.RM && !prevSurr.RM) viol('SURR.RM', 'Rumanía rendida sin Bucarest soviética (24.3)');
  prevSurr.FN = S.surr.FN; prevSurr.RM = S.surr.RM;
}


// 17.3 suministro en combate — reimplementado (LÍMITE: «en Rusia» usa T.isAxisSide del motor: frontera de Rusia vs países del Eje)
function myCombatSupplied(S, id, OCC) {
  const u = U(id), q = S.u[id]; if (u.side === 'S' || u.nat === 'FN' || u.nat === 'VL' || S.wx !== 'N') return true;
  if (q.invT === S.turn) return true; if (T.isAxisSide(q.h)) return true;
  const t = S.turn; const lvl = (t >= 4 && t <= 6) ? 2 : (t >= 10 && t <= 12) ? 3 : 0; if (!lvl) return true;
  const axc = h => H[h].city >= 1 && S.ctrl[h] === 1;
  if (axc(q.h) || NB[q.h].some(axc)) return true;
  if (lvl === 3) { const ez = zoc(S, 'S', OCC, true); if (NB[q.h].some(n => !ez.has(n) && NB[n].some(axc))) return true; }
  return false;
}

// ---------- victoria (25): condiciones de campaña, desenlace repentino y duración de cada escenario (27.x)
const nm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const byName = n => H.findIndex(h => h.name && nm(h.name) === nm(n));
const OBJN = { 1942: ['Kiev', 'Kalinin', 'Leningrado', 'Rostov', 'Jarkov', 'Stalino'], 1943: ['#oil:Maikop', 'Moscu', 'Stalingrado', 'Kursk', 'Leningrado', 'Rostov'], 1944: ['Leningrado', 'Smolensko', 'Kiev', 'Dnipropetrovsk', 'Sebastopol', 'Jarkov'] };
const objIdx = n => n.startsWith('#oil:') ? H.findIndex(h => h.oil && nm(h.oil) === nm(n.slice(5))) : byName(n);
const GERN = ['Berlin', 'Posen', 'Konigsberg', 'Breslau'];
const END_TURN = { full: 25, estalla: 5, barb: 10, fb: 14, zit: 18, bag: 25 }; // 27.x: MAY-JUN 1945 = T25 …
function checkVictory(S, turn, plain) {
  cov('VIC'); const scen = (S.opts && S.opts.scen) || 'full'; const y = 1941 + Math.floor((turn + 1) / 6), mi = ((turn - 1) % 6 + 6) % 6;
  const c = i => S.ctrl[i]; let expect = null; const why = [];
  const berlin = byName('Berlin'), moscow = byName('Moscu');
  if (scen !== 'estalla') { if (c(berlin) === 2) { expect = 'S'; why.push('Berlín soviética (25.1.2)'); } if (S.u.S000 && S.u.S000.st !== 'map' && c(moscow) === 1) { expect = expect || 'A'; why.push('Moscú + Stalin eliminado (25.1.1)'); } }
  if ((scen === 'estalla' || scen === 'barb') && y === 1941 && turn <= 4 && c(moscow) === 1) { expect = 'A'; why.push('Moscú en 1941 (27.2/27.3)'); }
  if (mi === 4 && scen !== 'estalla' && !expect) {
    if (OBJN[y]) { const ob = OBJN[y].map(objIdx); if (ob.every(i => i >= 0 && c(i) === 1)) { expect = 'A'; why.push('objetivos ' + y + ' (25.2)'); } else if (ob.every(i => i >= 0 && c(i) === 2)) { expect = 'S'; why.push('objetivos ' + y + ' en manos soviéticas (25.2, "cualquier jugador": lectura simétrica del texto)'); } }
    else if (y === 1945) { const oils = H.map((h, i) => h.oil ? i : -1).filter(i => i >= 0), ger = GERN.map(byName); const sv = S.surr.FN && S.surr.RM && S.surr.HU && ger.some(i => c(i) === 2) && oils.every(i => c(i) === 2), ax = ger.every(i => c(i) === 1) && oils.some(i => c(i) === 1) && !S.surr.RM && !S.surr.HU; if (sv) { expect = 'S'; why.push('1945 soviético (25.2.5)'); } else if (ax) { expect = 'A'; why.push('1945 Eje (25.2.6)'); } }
  }
  if (expect && (!S.over || S.over.w !== expect)) viol('VIC.missed', 'turno ' + turn + ' (' + scen + '): debía ganar ' + expect + ' por ' + why.join(', ') + ' y S.over=' + JSON.stringify(S.over && S.over.w));
  if (S.over && plain) { const endT = END_TURN[scen]; const reasonOK = expect || turn >= endT; if (!reasonOK && !/Siberia|20\.9|20\.10|compensar|claudicación/.test(S.over.why || '')) viol('VIC.early', 'partida terminada en turno ' + turn + ' sin causa del reglamento: ' + (S.over.why || '').slice(0, 100)); }
  if (turn >= END_TURN[scen] && !S.over) viol('VIC.noend', 'escenario ' + scen + ' no termina tras el turno ' + END_TURN[scen] + ' (27.x)');
}

// ============================================================ suministro general (17.2) — cálculo propio
function mySupplied(S, id, OCC, ezEnemy) {
  const u = U(id), q = S.u[id]; if (u.kind === 'para' || u.kind === 'partisan') return true; if (q.invT === S.turn) return true;
  const sd = u.side, my = sd === 'A' ? 1 : 2, L = S.wx === 'N' ? 4 : 8;
  const isCityMine = h => H[h].city >= 1 && S.ctrl[h] === my;
  // fuentes de ferrocarril: se evalúa aparte (contraste con el motor); aquí solo urbanas + ferroviarias con propia BFS
  const rs = railSources(S, sd, OCC, ezEnemy);
  const start = q.h; const seen = new Map([[start, 0]]); let fr = [start];
  const src = h => isCityMine(h) || rs.has(h);
  if (src(start)) return true;
  for (let d = 1; d <= L; d++) { const nx = [];
    for (const h of fr) for (const n of NB[h]) { if (seen.has(n) || !LAND[n] || PROH.has(h * 4096 + n)) continue;
      // la línea no atraviesa ZC enemiga ni ciudad controlada por el enemigo (los extremos pueden estar en ZC)
      const enemyCity = H[n].city >= 1 && S.ctrl[n] === (sd === 'A' ? 2 : 1);
      if (src(n)) return true;
      if (ezEnemy.has(n) || enemyCity) continue;
      seen.set(n, d); nx.push(n); }
    fr = nx; }
  return false;
}
function railSources(S, sd, OCC, ez) { // 17.2.2: hexágonos con ferrocarril CONTROLADOS, en línea continua de hexágonos controlados con ferrocarril hasta ciudad controlada o margen propio
  const key = sd + '|' + S.turn + '|' + S.imp + '|' + S.side + '|' + Object.keys(OCC).length; if (S.__rs && S.__rs.k === key) return S.__rs.v;
  const my = sd === 'A' ? 1 : 2, en = sd === 'A' ? 2 : 1;
  const own = h => RAIL[h].length > 0 && LAND[h] && S.ctrl[h] === my && !(OCC.get(h) || []).some(x => sideOf(x) !== sd) && (!ez.has(h) || (OCC.get(h) || []).length > 0);
  const out = new Set(), st = [];
  const margin = h => sd === 'A' ? isWest(h) : (isEast(h) || H[h].l.startsWith('QQ'));
  for (let h = 0; h < N; h++) if (own(h) && ((H[h].city >= 1) || margin(h))) { out.add(h); st.push(h); }
  while (st.length) { const h = st.pop(); for (const n of RAIL[h]) { if (out.has(n) || !own(n)) continue; if (H[n].city >= 1 && S.ctrl[n] === en) continue; out.add(n); st.push(n); } }
  S.__rs = { k: key, v: out }; return out;
}
function rowExt() { if (rowExt.c) return rowExt.c; const c = {}; H.forEach((h, i) => { if (h.off) return; const o = c[h.r] = c[h.r] || { a: i, b: i }; if (h.x < H[o.a].x) o.a = i; if (h.x > H[o.b].x) o.b = i; }); return rowExt.c = c; }
const isWest = h => rowExt()[H[h].r].a === h, isEast = h => rowExt()[H[h].r].b === h; const isSouth = h => H[h].r >= 1 + Math.max(...H.filter(x => !x.off).map(x => x.r)) - 1;
function checkSupplyEnd(preEnd, post, side, R0) {
  // 4.1.6 / 4.2.5 / 17.2: en la fase final se actualiza el control y se elimina toda unidad del jugador activo sin suministro general.
  // R0 = estado exacto en el instante de comprobar el suministro (captura en la primera consulta del motor, antes de eliminar).
  cov('SUP'); const OCC = occ(R0); const es = side === 'A' ? 'S' : 'A'; const ez = zoc(R0, es, OCC, false);
  const newLog = (post.log || []).slice(preEnd.log ? preEnd.log.length : 0).map(l => l.m || String(l)).join('\n');
  const mm = newLog.match(/(\d+) unidades eliminadas por falta de suministro: ([^\n]*)/); const supNames = mm ? mm[2].split(', ').map(x => x.replace('…', '').trim()) : [];
  if (mm && +mm[1] > 8) cov('SUP.listTruncated');
  for (const id in R0.u) { if (!onMap(R0, id) || sideOf(id) !== side) continue; const k = U(id).kind; if (k === 'worker' || k === 'leader' || k === 'partisan') continue;
    const sup = mySupplied(R0, id, OCC, ez); const alive = onMap(post, id); const exempt = k === 'para' || R0.u[id].invT !== undefined && R0.turn <= R0.u[id].invT;
    if (exempt) continue;
    if (!sup && alive) viol('SUP.unsuppliedAlive', U(id).name + ' en ' + hexNm(R0.u[id].h) + ' sin suministro (oráculo) sigue en mapa (clima ' + R0.wx + ')');
    if (sup && !alive && supNames.includes(U(id).name)) viol('SUP.killedSupplied', U(id).name + ' en ' + hexNm(R0.u[id].h) + ' eliminada por falta de suministro pero el oráculo la ve con suministro (clima ' + R0.wx + ')'); }
}


// ============================================================ comprobaciones ESTÁTICAS (no dependen de que las partidas lleguen a la situación)
function staticChecks() {
  CUR = { g: -1, step: 0 };
  // CRT completa (13.x / hoja de ayuda): 15 niveles × 6 dados
  for (let l = 0; l <= 15; l++) for (let d = 1; d <= 6; d++) { cov('S.CRT'); const want = l >= 14 ? 'VA' : CRT.c[CRT.col(lvlToRatio(l))][d - 1]; const got = T.crtRes(l, d); if (got !== want) viol('S.CRT', 'nivel ' + lvlName(l) + ' dado ' + d + ': motor ' + got + ' oráculo ' + want); }
  // tabla meteorológica
  for (const mi of [2, 3, 5]) for (let r = 0; r < 8; r++) { cov('S.WTAB'); const a = T.WTAB[mi][r], b = WX[mi][r]; if (a[0] !== b[0] || a[1] !== b[1]) viol('S.WTAB', 'mes ' + mi + ' fila ' + r + ': motor ' + a + ' oráculo ' + b); }
  // capacidad de movimiento: cada ficha × impulso × tiempo
  const S = T.newGame({ seed: 5, scen: 'full', bid: 0 });
  for (const u of DATA.units) { const id = u.id; if (!S.u[id]) continue; const q = S.u[id];
    for (const imp of [1, 2]) for (const wx of ['C', 'L', 'M', 'N']) { S.imp = imp; S.wx = wx; q.mv = q.rail = q.va = q.strat = q.stratReq = 0; cov('S.MAF');
      const want = allowance(S, id, imp, wx), got = T.allow(S, id); if (want !== got) viol('S.MAF', u.name + ' (' + u.kind + (u.gd ? '/Guardia' : '') + ', ' + u.side + ') impulso ' + imp + ' clima ' + wx + ': motor ' + got + ' oráculo ' + want); } }
  // apoyo aéreo (15.6 / 15.9) por turno y tiempo
  for (let turn = 1; turn <= 24; turn++) for (const wx of ['C', 'L', 'M', 'N']) { S.turn = turn; S.wx = wx; for (const i in S.u) if (U(i).kind === 'hq' && U(i).side === 'A') { S.u[i].st = 'map'; S.u[i].h = 100; } cov('S.AIR'); T.airTokens(S);
    const y = 1941 + Math.floor((turn + 1) / 6); const st = wx === 'N' ? 0 : (STUKA[y] ? STUKA[y][wx] : 0), sm = (wx === 'N' || turn < 14) ? 0 : (STURM[y] ? STURM[y][wx] : 0);
    if (S.air.A !== st) viol('S.AIR', 'turno ' + turn + ' ' + wx + ': Stuka motor ' + S.air.A + ' oráculo ' + st); if (S.air.S !== sm) viol('S.AIR', 'turno ' + turn + ' ' + wx + ': Sturmovik motor ' + S.air.S + ' oráculo ' + sm); }

  // capacidad ferroviaria 9.2
  for (const sd of ['A', 'S']) for (const wx of ['C', 'L', 'M', 'N']) { cov('S.RAILCAP'); const want = sd === 'A' ? (wx === 'N' ? 3 : 6) : 5, got = T.railCap({ side: sd, wx }); if (got !== want) viol('S.RAILCAP', 'lado ' + sd + ' clima ' + wx + ': motor ' + got + ' oráculo ' + want); }
  // suministro en combate 17.3: todos los turnos × tiempos × muestra de hexágonos
  { const S3 = T.newGame({ seed: 9, scen: 'full', bid: 0 }); const gid = DATA.units.find(u => u.side === 'A' && u.nat === 'GE' && u.kind === 'inf').id; for (const i in S3.u) { S3.u[i].st = 'pool'; S3.u[i].h = -1; }
    for (let t = 1; t <= 25; t++) for (const wx of ['C', 'N']) for (let h = 0; h < N; h += 5) { if (!LAND[h]) continue; S3.turn = t; S3.wx = wx; const q = S3.u[gid]; q.st = 'map'; q.h = h; S3._sup = {}; T.rebuild(S3); cov('S.COMBSUP'); const got = T.combatSupplied(S3, gid), want = myCombatSupplied(S3, gid, occ(S3)); if (got !== want) viol('S.COMBSUP', 'turno ' + t + ' ' + wx + ' hex ' + hexNm(h) + ': motor ' + got + ' oráculo ' + want); } }
  // ZC y estrecho de Kerch (8.5.2) / CG y líderes sí ejercen ZC (7.1)
  { const S4 = T.newGame({ seed: 9, scen: 'full', bid: 0 }); for (const i in S4.u) { S4.u[i].st = 'pool'; S4.u[i].h = -1; }
    const place = (id, h) => { S4.u[id].st = 'map'; S4.u[id].h = h; }; const sov = DATA.units.find(u => u.side === 'S' && u.kind === 'inf').id, stv = 'S001', hit = 'S000';
    for (const [uid, hex] of [[sov, LAB.KK19], [sov, LAB.O10], [stv, LAB.O10], [hit, LAB.O10]]) { for (const i in S4.u) { S4.u[i].st = 'pool'; S4.u[i].h = -1; } place(uid, hex); S4._sup = {}; T.rebuild(S4); const mine = zoc(S4, 'S', occ(S4), true), eng = T.zoc(S4, 'S'); cov('S.ZOC'); for (let h = 0; h < N; h++) if (!!eng[h] !== mine.has(h)) { viol('S.ZOC', U(uid).name + ' en ' + hexNm(hex) + ': ZC motor/oráculo difieren en ' + hexNm(h) + ' (' + !!eng[h] + '/' + mine.has(h) + ')'); break; } } }
  // victoria inmediata: Berlín soviética y Moscú + Stalin eliminado
  for (const k of ['berlin', 'moscu']) { const S5 = T.newGame({ seed: 9, scen: 'full', bid: 0 }); S5.turn = 8; S5.phase = 'move'; S5.imp = 1; S5.side = 'A'; S5.wx = 'C'; S5.over = null; for (const i in S5.u) { S5.u[i].st = 'pool'; S5.u[i].h = -1; } const mv = DATA.units.find(u => u.side === 'A' && u.nat === 'GE' && u.kind === 'inf').id, h0 = LAB.K22; S5.u[mv].st = 'map'; S5.u[mv].h = h0; S5.u.S000.st = 'gone'; S5.u.S000.h = -1; if (k === 'berlin') { S5.ctrl[LAB.E31] = 2; } else { S5.ctrl[LAB.R9] = 1; } cov('S.VIC'); try { T.rebuild(S5); const dn = NB[h0].find(n => LAND[n] && H[n].t === 0); T.move(S5, mv, dn, 'walk'); } catch (e) { viol('S.VIC', 'excepción: ' + e.message); } const exp = k === 'berlin' ? 'S' : 'A'; if (!S5.over || S5.over.w !== exp) viol('S.VIC', k + ': tras fin de movimiento debía ganar ' + exp + ' y S.over=' + JSON.stringify(S5.over && S5.over.w)); }
  // línea de suministro general 17.2: longitud 8 (4 con nieve) a una ciudad propia, sin ferrocarril ni ZC
  for (const sd of ['S', 'A']) for (const wx of ['C', 'N']) {
    const S2 = T.newGame({ seed: 5, scen: 'full', bid: 0 }); S2.wx = wx; for (const i in S2.u) { S2.u[i].st = 'pool'; S2.u[i].h = -1; }
    const my = sd === 'A' ? 1 : 2; for (let h = 0; h < N; h++) S2.ctrl[h] = my === 1 ? 2 : 1; S2.axr = S2.axr.map(() => 0);
    const cities = H.map((h, i) => i).filter(i => H[i].city >= 1 && LAND[i]);
    const src = cities.find(c => hdist(c, LAB.H29) > 20 && NB[c].every(n => LAND[n])); if (src === undefined) continue; S2.ctrl[src] = my;
    const dist = new Map([[src, 0]]); let fr = [src]; for (let d = 1; d <= 10; d++) { const nx = []; for (const h of fr) for (const n of NB[h]) { if (dist.has(n) || !LAND[n] || PROH.has(h * 4096 + n) || (H[n].city >= 1 && n !== src)) continue; dist.set(n, d); nx.push(n); } fr = nx; }
    const L = wx === 'N' ? 4 : 8;
    const id = DATA.units.find(u => u.side === sd && u.kind === 'inf').id;
    for (const d of [L - 1, L, L + 1]) { const pk = [...dist].filter(([h, dd]) => dd === d && RAIL[h].length === 0 && !T.isSource(S2, sd, h))[0]; if (!pk) continue; const q = S2.u[id]; q.st = 'map'; q.h = pk[0]; S2._sup = {}; S2._rs = {}; T.bump && T.bump(S2); S2._occ = null; try { T.rebuild && T.rebuild(S2); } catch (e) { }
      cov('S.SUP'); const got = T.supplied(S2, id), want = d <= L; if (got !== want) viol('S.SUP', 'lado ' + sd + ' clima ' + wx + ': a ' + d + ' hexágonos de la fuente motor=' + got + ' oráculo=' + want); } }
}

// ============================================================ bucle de partidas
function runGame(g, seed, scen, level) {
  CUR = { g, step: 0 }; prevSurr.FN = 0; prevSurr.RM = 0; prevT.turn = null; prevT.wdrm = null;
  const S = T.newGame({ seed, scen, o: undefined, bid: 0 }); S.__hqzoc = true;
  let n = 0; while (!S.over && n++ < 160) { const sd = S.side; const lv = sd === (g % 2 ? 'S' : 'A') ? level : (level === 'hard' ? 'medium' : level); AI.playTurn(S, { level: lv, W: lv === 'hard' ? WT : AI.defaultW }); }
  return S;
}

// ============================================================ LÍMITES (lo que este oráculo NO verifica o verifica solo parcialmente) — se imprimen en cada informe
const LIMITS = [
  'DATOS-MAPA: el terreno de cada hexágono (t), los ríos (rivx), el ferrocarril (rail) y las ciudades salen de data.json y NO se han contrastado hexágono a hexágono con map.jpg; solo la geometría (vecindad) se recalcula desde x/y. Lados prohibidos (PROH) transcritos a mano, sin verificar visualmente.',
  'REGIÓN: «en Rusia» (17.3), fronteras de Hungría/Rumanía/Bulgaria/Finlandia (5.5, 24.x) se toman de data.json/motor (T.isAxisSide, D.ctry, T.finSet): no se recalculan.',
  'BULGARIA: S.bgOpen (20.7, llegada de la guarnición búlgara a Bucarest) es estado del motor; no se verifica su activación.',
  'COMBATE FORZADO: los ataques que resuelve T.autoForced (16.3) dentro de endCombat no pasan por el gancho de ataque: sus efectos no se auditan.',
  'EFECTOS DE COMBATE: se verifican bajas por resultado (AE/A1/AR/C/EX/D1/DR/DE/DS), distancia de retirada ≤2, no ZC, no agua, bosque (14.2) y apilamiento; NO se verifica qué unidad concreta elige el defensor/atacante para las bajas (13.x «a elección») ni la retirada «hacia adelante».',
  'ARTILLERÍA (26.5) y opciones/variantes (cap. 26–28): ninguna auditada (se corre sin opciones). Las comprobaciones de movimiento/ferrocarril se desactivan si hay S.opts.o.',
  'TRANSPORTE MARÍTIMO (10), invasiones, estrecho de Kerch al atacar, evacuación: sin auditar (solo ZC del estrecho 8.5.2).',
  'REFUERZOS (20), REEMPLAZOS (21/22), RUFM, motorización (23), paracaidistas (18), partisanos (19), CG/líderes (11.3), conversión ferroviaria/TF (9.4) y control de hexágonos (17.2.1): sin oráculo propio (se usa S.ctrl/S.axr del motor como dato).',
  'VICTORIA: Berlín/Moscú+Stalin/desenlace repentino/duración de escenarios auditados; NO la puntuación por PV con línea inicial (27.x «Fall Blau», «Zitadelle»), ni 25.1.1(3)/25.1.2(2) (factores salidos por un margen, 20.10).',
  'INTERPRETACIÓN: en 25.2 «cualquier jugador» se lee simétricamente (el soviético también gana por desenlace repentino si controla todos los objetivos del año).',
  'ALEATORIEDAD: el dado y la tabla meteorológica se verifican por consistencia (posible con alguna tirada), no por distribución.',
  'IA: solo se audita que las acciones sean legales; la calidad de decisión de la IA no es objeto de este oráculo.'
];
function report(done) {
  const ids = Object.keys(V).sort(); console.log('\n===== INFORME ORÁCULO 2 =====');
  console.log('Cobertura de comprobaciones:', JSON.stringify(COV));
  if (!ids.length) console.log('Sin violaciones.'); for (const id of ids) { console.log('\n[' + id + '] ' + V[id].n + ' violaciones'); V[id].ex.forEach(e => console.log('   ' + e)); }
  console.log('\nLÍMITES (no verificados por este oráculo):'); LIMITS.forEach((l, i) => console.log(' L' + (i + 1) + '. ' + l));
  fs.writeFileSync(path.join(__dirname, 'oracle2_last.json'), JSON.stringify({ V, COV, done }, null, 1));
}
if (require.main === module) {
  const n = +process.argv[2] || 4, seed0 = +process.argv[3] || 1, scen = process.argv[4] || 'full', level = process.env.LEVEL || 'medium', only = process.env.ONLY ? +process.env.ONLY : null;
  staticChecks();
  const t0 = Date.now(); let done = 0;
  for (let g = 0; g < n; g++) { if (only !== null && g !== only) continue; const S = runGame(g, seed0 + g * 977, scen, level); done++; if (Date.now() - t0 > 540000) break; }
  console.log('partidas', done, 'en', ((Date.now() - t0) / 1000).toFixed(0) + 's'); report(done);
}
module.exports = { viol, V, COV, report, runGame, LIMITS };
