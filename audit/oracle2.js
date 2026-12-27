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
function viol(id, msg) { const v = V[id] = V[id] || { n: 0, ex: [] }; v.n++; if (v.ex.length < 4) v.ex.push('g' + CUR.g + (CUR.seed ? '[semilla ' + CUR.seed + ']' : '') + ' ' + CUR.step + ' T' + (CUR.turn || '?') + ': ' + msg); }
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
  for (const [h, ids] of OCC) { let full = false, part = false; for (const id of ids) { const u = U(id); if (u.side !== side) continue; if (u.kind === 'partisan') part = true; else full = true; /* 22.2: las UT generan ZC */ }
    if (full) { z.add(h); for (const n of NB[h]) if (LAND[n] && !PROH.has(h * 4096 + n) && !STRAIT.has(h * 4096 + n)) z.add(n);/*8.5.2*/ } else if (part) z.add(h); }
  return z;
}
const size = u => T.usize(u); // el tamaño de cada ficha es dato de la ficha
function stackLegal(S, hex, ids) { let n = 0, army = false; for (const id of ids) { const u = U(id); if (u.kind === 'hq' || u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan' || u.id === 'A050') continue; n++; if (size(u) >= 4) army = true; } return n <= (army ? 2 : 3); }

// ============================================================ TCM (movimiento) — transcrito de la tabla del módulo
const PEN = { A: null, S: null }; // 11.3: índice del impulso (turno*4 + 2·bando + imp-1) con factor de movimiento cero
function allowance(S, id, imp, wx) {
  const u = U(id); if (u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan') return 0;
  if (PEN[u.side] !== null && PEN[u.side] === S.turn * 4 + (S.side === 'A' ? 0 : 2) + (imp - 1) && !(u.side === 'A' && !(u.nat === 'GE' || u.nat === 'SS' || u.nat === 'LW'))) return 0; // 11.3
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
const MXX = Math.max(...H.map(h => h.x));
// márgenes del mapa (20.5): hexágonos de tierra con algún vecino fuera del mapa; occidental = mitad izquierda del borde, oriental = derecha
const EDGE = H.map((h, i) => i).filter(i => LAND[i] && NB[i].length < 6);
const MWEST = new Set(EDGE.filter(i => H[i].x < 400)), MEAST = new Set(H.map((h, i) => i).filter(i => LAND[i] && /^[A-Z]+[01]$/.test(H[i].l)));
const hexNm = h => H[h].l;
const PORTSET = new Set();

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

const origAF = T.autoForced; let INFORCED = 0; T.autoForced = function (S) { INFORCED++; try { return origAF.apply(T, arguments); } finally { INFORCED--; } };
T.attack = function (S, atk, defHexes, air, manual, cap, bomb) {
  if (INFORCED) cov('ATT.forced');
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
    if ((res.pv.A !== mo.A || res.pv.D !== mo.D) && process.env.DBGR) console.log('ATTDBG', atk.map(i => U(i).name + '@' + hexNm(pre.u[i].h) + ' cf' + U(i).cf + ' engSup ' + T.combatSupplied(pre, i) + ' myCS ' + supplied(i)).join(' | '), 'adjCity', NB[pre.u[atk[0]].h].concat([pre.u[atk[0]].h]).filter(h => H[h].city >= 1).map(h => hexNm(h) + ':ctrl' + pre.ctrl[h] + ':occ' + (OCC.get(h) || []).map(i => U(i).name + U(i).side).join('/')).join(','), 'wx', pre.wx, 'turn', pre.turn, 'imp', pre.imp, 'side', pre.side);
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
  { // 13.4/13.5: una unidad que debía retirarse solo se elimina si no hay ruta válida (≤2 hexágonos, sin ZC enemiga ni unidades enemigas)
    const allowed = { D1: [0, 1], A1: [1, 0], EX: [1, 1], DR: [0, 0], AR: [0, 0] }[r];
    if (allowed) for (const [side, ids, oppSide, nLoss] of [[sd, atk, ds, allowed[0]], [ds, defIds, sd, allowed[1]]]) {
      const byHex = new Map(); for (const i of ids) { if (!onMap(pre, i)) continue; const h = pre.u[i].h; (byHex.get(h) || byHex.set(h, []).get(h)).push(i); }
      for (const [h, g] of byHex) { const dead = g.filter(i => !onMap(post, i) && post.u[i].st === 'pool'); const alive = g.filter(i => onMap(post, i)); if (alive.length || dead.length <= nLoss) continue;
        if (g.some(i => ['leader', 'worker'].includes(U(i).kind) || pre.u[i].invT === pre.turn || U(i).arty)) continue;
        if (g.some(i => H[pre.u[i].h].t === 1)) continue;
        const ezR = zoc(post, oppSide, OCCp, post.__hqzoc); const steps = side === sd ? [1, 2] : [2]; const cand = new Set();
        for (const k of steps) { let fr = [[h]]; for (let d = 0; d < k; d++) { const nx = []; for (const path of fr) { const x = path[path.length - 1]; for (const n of NB[x]) { if (!LAND[n] || !adj(x, n) || path.includes(n) || ezR.has(n) || (OCCp.get(n) || []).some(o => sideOf(o) === oppSide)) continue; nx.push(path.concat(n)); } } fr = nx; } fr.forEach(pth => { if (pth[pth.length - 1] !== h) cand.add(pth[pth.length - 1]); }); }
        const ok = [...cand].filter(n => stackLegal(post, n, (OCCp.get(n) || []).concat(g)));
        cov('RET.elim'); if (ok.length) viol('RET.elim', g.map(i => U(i).name).join(',') + ' eliminadas en la retirada desde ' + hexNm(h) + ' habiendo ruta válida a ' + hexNm(ok[0]) + ' (13.4/13.5)'); } } }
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
  const r = origEndMove.apply(T, arguments); watchTurn(S); watchFlow(S); cov("ENDMOVE");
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
  watchFlow(S, true);
  if (preSup && snapR) checkRailEnd(preSup, snapR, sideBefore);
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
  if (axc(q.h) || NB[q.h].some(n => adj(q.h, n) && axc(n))) return true;
  if (lvl === 3) { const ez = zoc(S, 'S', OCC, true); if (NB[q.h].some(n => adj(q.h, n) && !ez.has(n) && NB[n].some(m => adj(n, m) && axc(m)))) return true; }
  return false;
}


// ---------- flujo de unidades: refuerzos (20), reemplazos (21, 22), paracaidistas (18), partisanos (19)
const FLOW = { on: {}, seen: {}, died: {}, surr: {}, rep: {}, init: false };
function flowReset() { FLOW.ret45 = 0; FLOW.maxW = {}; FLOW.arkMax = 1; FLOW.on = {}; FLOW.seen = {}; FLOW.died = {}; FLOW.surr = {}; FLOW.rep = {}; FLOW.arrT = {}; FLOW.vpx = 0; FLOW.init = false; }
let MAIN = null;
function entryChk(S, id, u, q, plain) {
        if (plain && !(S.opts && S.opts.scen && S.opts.scen !== 'full' && S.turn <= ({ estalla: 1, barb: 1, fb: 7, zit: 13, bag: 19 }[S.opts.scen] || 1)) && !S.log.slice(-8).some(l => l.m && l.m.indexOf('Refuerzo en el norte (regla 20.6): ' + U(id).name) === 0 || (FLOW.replSeen && FLOW.replSeen[id])) && !S.log.slice(-8).some(l => l.m && (l.m.indexOf(U(id).name + ' se lanza') === 0 || l.m.indexOf(U(id).name + ' sustituye a') === 0))) { cov('REINF.entry'); const h = q.h, sd = u.side, pl = u.place, nme = U(id).name, en = sd === 'A' ? 2 : 1;
          if (!LAND[h]) viol('REINF.entry', nme + ' entra en ' + hexNm(h) + ' que no es tierra (20.2)');
          { const here = Object.keys(S.u).filter(i => (S.u[i].st === 'map' || S.u[i].st === 'arr') && S.u[i].h === h && U(i).side === sd); cov('REINF.stack'); if (!stackLegal(S, h, here)) viol('REINF.stack', nme + ' entra en ' + hexNm(h) + ' incumpliendo el apilamiento (20.4)'); }
          if (S.ctrl[h] === en && pl !== 'PART' && !(S.opts && S.opts.o && Object.keys(S.opts.o).length) && u.kind !== 'worker') viol('REINF.entry', nme + ' entra en ' + hexNm(h) + ' controlado por el enemigo (20.4)');
          const CITYH = { MOSCOW: 'R9', KURSK: 'X13', MURM: 'C1', STALINO: 'FF16', SEVASTOPOL: 'JJ23', ROSTOV: 'II14', STALINGRAD: 'II7', WAR: 'L26', BUC: 'BB31', BERLIN: 'E31', LAP: null, HUNG: 'T33' };
          const south = H[h].l.match(/^QQ(\d+)$/) && +H[h].l.slice(2) >= 5 && +H[h].l.slice(2) <= 16;
          if (sd === 'A') { if (!['UKR', 'VLASOV', 'PART', 'WORK'].includes(pl) && !(CITYH[pl] && H[h].l === CITYH[pl]) && !MWEST.has(h) && !PORTSET.has(h) && !(pl === 'LAP' && RAIL[h].length)) viol('REINF.entry', nme + ' (' + (pl || 'margen') + ') entra en ' + hexNm(h) + ': ni su ciudad ni el margen occidental (20.2, 20.4, 20.5)'); }
          else if (!['WORK', 'PART'].includes(pl) && !(CITYH[pl] && H[h].l === CITYH[pl]) && !MEAST.has(h) && !south && !PORTSET.has(h) && !(pl === 'LAP' && RAIL[h].length)) viol('REINF.entry', nme + ' (' + (pl || 'margen') + ') entra en ' + hexNm(h) + ': ni su ciudad ni el margen oriental/meridional (20.2, 20.4, 20.5)');
          if (south && sd === 'S') { FLOW.south = FLOW.south || {}; const k = 'R' + CUR.g + '|' + S.turn; FLOW.south[k] = (FLOW.south[k] || 0) + 1; if (FLOW.south[k] > 1) viol('REINF.south', 'más de un refuerzo soviético por el margen meridional en el turno ' + S.turn + ' (20.5)'); }
          if (S.imp === 2 && plain) { const ez = zoc(S, sd === 'A' ? 'S' : 'A', occ(S), true); if (ez.has(h)) FLOW.frozen = (FLOW.frozen || new Set()).add(id + '|' + S.turn); } } 
}
function ctrlCheck(S) {
  if (S !== MAIN || S.over) return; const ctl = true;
  { const OC = occ(S); const za = zoc(S, 'A', OC, true), zs = zoc(S, 'S', OC, true); FLOW.CL = FLOW.CL || {}; FLOW.CLg = FLOW.CLg !== CUR.g ? CUR.g : FLOW.CLg; if (FLOW.CLinit !== CUR.g) { FLOW.CLinit = CUR.g; FLOW.CL = {}; }
    // partisanos: solo su hexágono y no sirven para tomar el control (19.2)
    const zA = new Set(), zS = new Set(); for (const [h, ids] of OC) for (const id of ids) { const u = U(id); if (u.kind === 'partisan') continue; const set = u.side === 'A' ? zA : zS; set.add(h); for (const n of NB[h]) if (LAND[n] && !PROH.has(h * 4096 + n) && !STRAIT.has(h * 4096 + n)) set.add(n); }
    let bad = 0; for (let h = 0; h < N; h++) { if (!(H[h].city >= 1 || H[h].oil) || !LAND[h]) continue; if (FLOW.CL[h] === undefined) FLOW.CL[h] = S.ctrl[h] === 1 ? 1 : 2;
      const oc = (OC.get(h) || []).filter(i => U(i).kind !== 'partisan'); let c; if (oc.length) c = U(oc[0]).side === 'A' ? 1 : 2; else if (zA.has(h) && zS.has(h)) c = 0; else if (zA.has(h)) c = 1; else if (zS.has(h)) c = 2; else c = FLOW.CL[h]; if (c) FLOW.CL[h] = c;
      if (ctl) cov('CTRL'); if (ctl && S.ctrl[h] !== c && !(S.opts && S.opts.o && Object.keys(S.opts.o).length)) { if (bad++ < 2 && false) console.log('CTRLDBG', hexNm(h), [h, ...NB[h]].flatMap(x => (OC.get(x) || []).map(i => hexNm(x) + ':' + U(i).name + ':' + U(i).kind + ':' + U(i).side)).join(' | '), 'za', zA.has(h), 'zs', zS.has(h), 'ENG', [h, ...NB[h]].flatMap(x => (S._occ[x] || []).map(i => hexNm(x) + ':' + U(i).name + ':' + S.u[i].st)).join(',')); if (bad++ < 2 && process.env.DBGR) console.log('CTRLDBG', hexNm(h), 'engA', T.zoc(S, 'A', true)[h], 'engS', T.zoc(S, 'S', true)[h], 'mineA', zA.has(h), 'mineS', zS.has(h), 'ctrl', S.ctrl[h], 'cl', S.cl && S.cl[h], 'occ', S._occ[h].length); if (bad++ < 2) viol('CTRL', 'control de ' + hexNm(h) + (H[h].name ? ' (' + H[h].name + ')' : '') + ': motor ' + S.ctrl[h] + ' oráculo ' + c + ' (17.2.1)'); } } }
}
const origUpdCtl = T.updateControl; T.updateControl = function (S) { const r = origUpdCtl.apply(T, arguments); if (S.side === 'S') globalThis.__CS = { turn: S.turn, ctrl: S.ctrl.slice() }; try { ctrlCheck(S); } catch (e) { viol('CTRL.crash', String(e.stack).slice(0, 200)); } return r; };
function watchFlow(S, ctl) {
  if (S !== MAIN) return;
  if (S.ctrl[LAB.C1] === 1) FLOW.arkMax = 0;
  { const wn = Object.keys(S.u).filter(i => U(i).kind === 'worker' && (S.u[i].st === 'map' || (S.u[i].st === 'arr' && U(i).turn <= S.turn))).reduce((a, i) => a + U(i).cf, 0); FLOW.maxW = FLOW.maxW || {}; const k = CUR.g + '|' + S.turn; FLOW.maxW[k] = Math.max(FLOW.maxW[k] || 0, wn); }
  const plain = !(S.opts && S.opts.o && Object.keys(S.opts.o).length); const first = !FLOW.init; FLOW.init = true; const t = S.turn;
  const rk = S.turn + '|' + S.imp;
  { const lg = S.log || []; const li = FLOW.lastLog ? lg.lastIndexOf(FLOW.lastLog) : -1; FLOW.logN = li + 1; // 23: motorización y registro de eventos
    for (const e of lg.slice(FLOW.logN)) { const n6 = e.m && e.m.match(/^Refuerzo en el norte \(regla 20\.6\): (.+) llega a (\S+)$/); if (n6) { cov('REINF.north'); const id6 = Object.keys(S.u).find(i => U(i).name === n6[1] && U(i).turn !== undefined), h6 = LAB[n6[2]]; if (id6 !== undefined && h6 !== undefined) { const sd6 = U(id6).side;
        if (!/^A\d+$/.test(H[h6].l) || !LAND[h6] || !RAIL[h6].length) viol('REINF.north', n6[1] + ' llega a ' + n6[2] + ', que no es un hexágono con ferrocarril del margen septentrional (20.6)');
        if (Object.keys(S.u).some(i => i !== id6 && onMap(S, i) && S.u[i].h === h6 && U(i).side !== sd6)) viol('REINF.north', n6[1] + ' llega a ' + n6[2] + ' ocupado por el enemigo (20.6)');
        const trig = sd6 === 'S' ? S.ctrl[LAB.B14] === 2 : S.ctrl[LAB.C1] === 1; if (!trig && !(S.opts && S.opts.o && Object.keys(S.opts.o).length) && sd6 === 'A') viol('REINF.north', n6[1] + ' llega sin que el Eje controle Arcángel (20.6)');
        if (sd6 === 'S' && !trig && !(S.opts && S.opts.o && Object.keys(S.opts.o).length)) viol('REINF.north', n6[1] + ' llega sin que los soviéticos controlen Helsinki (20.6)'); } }
      { const gm = e.m && e.m.match(/^Guarnición búlgara( \(1944\))? llega a Bucarest: (.+)$/), wm = e.m && e.m.match(/^Guarnición de Varsovia: llegan/); const opts0 = S.opts && S.opts.o && Object.keys(S.opts.o).length;
        const sovNear = (lab, r) => { const sets = [FLOW.sovPrev || [], Object.keys(S.u).filter(i => U(i).side === 'S' && onMap(S, i) && !['worker', 'partisan'].includes(U(i).kind)).map(i => S.u[i].h)]; return sets.some(a => a.some(h => hdist(h, LAB[lab]) <= r)); };
        const yr = 1941 + Math.floor((e.k + 1) / 6);
        if (gm && !opts0) { cov('GARR.BG'); if (yr < 1943 || (gm[1] && yr < 1944)) viol('GARR.BG', 'guarnición búlgara en ' + yr + ' (20.7: desde 1943; la de 1944 desde 1944)'); if (!sovNear('BB31', 5)) viol('GARR.BG', 'guarnición búlgara sin unidad soviética a ≤5 hexágonos de Bucarest (20.7)'); if (e.i !== 1 || e.s !== 'A') viol('GARR.BG', 'guarnición búlgara fuera del primer impulso del Eje (20.7)');
          const nm = gm[2].split(', '), okSet = gm[1] ? ['91 Mtñ', '97 Mtñ', '5 SS Mtñ', '15 Mtñ', '21 Mtñ'] : ['15 Mtñ', '21 Mtñ']; for (const n of nm) if (!okSet.includes(n)) viol('GARR.BG', n + ' no pertenece a la guarnición búlgara (20.7)'); }
        if (wm && !opts0) { cov('GARR.WAR'); if (yr < 1944) viol('GARR.WAR', 'guarnición de Varsovia en ' + yr + ' (20.8: desde 1944)'); if (!sovNear('L26', 2)) viol('GARR.WAR', 'guarnición de Varsovia sin unidad soviética a ≤2 hexágonos de Varsovia (20.8)'); if (e.i !== 1 || e.s !== 'A') viol('GARR.WAR', 'guarnición de Varsovia fuera del primer impulso del Eje (20.8)'); }
        const lv = e.m && e.m.match(/^Abandonan el frente oriental: (.+)$/); if (lv && !opts0) { cov('LEAVE'); const nms = lv[1].split(', '), ids = nms.map(n => Object.keys(S.u).find(i => U(i).name === n && U(i).side === 'A')); 
          if (e.k === 19) { if (nms.length !== 2) viol('LEAVE', 'en MAY-JUN 1944 abandonan ' + nms.length + ' unidades (20.9.2: dos Panzerkorps)'); if (ids.some(i => i === undefined || U(i).kind !== 'armor')) viol('LEAVE', 'abandono de 1944 que no son Panzerkorps (20.9.2)');
            const ssLeft = Object.keys(S.u).filter(i => U(i).side === 'A' && U(i).nat === 'SS' && U(i).kind === 'armor' && S.u[i].st === 'map' && FLOW.on[i]).length, ssOut = ids.filter(i => i !== undefined && U(i).nat === 'SS').length; if (ssLeft > 0 && ssOut < Math.min(2, ssOut + ssLeft)) viol('LEAVE', 'se retira un Panzerkorps no SS habiendo SS en el mapa (20.9.2): salen ' + nms.join(',') + ' quedan SS en el mapa'); }
          else if (e.k === 24 || e.k === 25) { if (nms.length !== 1 || ids[0] === undefined || !['inf', 'armor', 'mech', 'mtn', 'lw', 'para', 'cav'].includes(U(ids[0]).kind)) viol('LEAVE', 'abandono de ' + (e.k === 24 ? 'marzo' : 'mayo') + ' de 1945 inválido (20.9.3: un cuerpo)'); FLOW.leave45 = FLOW.leave45 || {}; const k45 = CUR.g + '|' + e.k; if (FLOW.leave45[k45]) viol('LEAVE', 'dos abandonos en el mismo turno de 1945 (20.9.3)'); FLOW.leave45[k45] = 1; }
          else if (e.k !== 7 && !(S.opts && S.opts.o)) viol('LEAVE', 'abandono del frente en el turno ' + e.k + ' (solo 19, 24 y 25, 20.9)'); } }
      { const ld = e.m && e.m.match(/^(.+) eliminado: penalización de liderazgo \(11\.3\)/); if (ld && S === MAIN) { cov('LEADER'); const L = DATA.units.find(u => u.name === ld[1] && u.kind === 'leader'); if (L) { const ev0 = e.k * 4 + (e.s === 'A' ? 0 : 2) + (e.i - 1), base = L.side === 'A' ? 0 : 2; let j = ev0 + 1; while (![base, base + 1].includes(j % 4)) j++; PEN[L.side] = j; } } }
      if (e.m && e.m.indexOf('La Stavka es reemplazada') === 0 && S === MAIN) { cov('REPL.stavka'); FLOW.stav = FLOW.stav || {}; const yk = CUR.g + '|' + (1941 + Math.floor((e.k + 1) / 6));
        if (e.k % 6 !== 5) viol('REPL.stavka', 'la Stavka se reemplaza en el turno ' + e.k + ' (solo ENE-FEB, 22.8)'); if (e.i !== 2) viol('REPL.stavka', 'la Stavka se reemplaza en el impulso ' + e.i + ' (22.8: segundo)'); if (e.s !== 'S') viol('REPL.stavka', 'reemplazo de la Stavka en turno del Eje (22.8)');
        if (FLOW.stav[yk]) viol('REPL.stavka', 'la Stavka se reemplaza dos veces en el mismo año (22.8)'); FLOW.stav[yk] = 1; if (S.ctrl[LAB.R9] === 1) viol('REPL.stavka', 'la Stavka se reemplaza con Moscú controlado por el Eje (22.8)'); }
      const rp = e.m && e.m.match(/^Reemplazo: (.+) entra en (.+)$/); if (rp && S === MAIN && rp[1] !== 'Stavka') { cov('REPL.entry'); { const i0 = Object.keys(S.u).find(i => U(i).name === rp[1] && U(i).side === e.s); if (i0 !== undefined) { FLOW.replSeen = FLOW.replSeen || {}; FLOW.replSeen[i0] = 1; } } const sd = e.s, nm = rp[1], idr = Object.keys(S.u).find(i => U(i).name === nm && U(i).side === sd), tt = e.k, rk2 = CUR.g + '|' + tt + '|' + sd;
        if (idr !== undefined) { const ur = U(idr), lbm = rp[2].match(/\(([A-Z]+\d+)\)$/) || rp[2].match(/^([A-Z]+\d+)$/), hr = lbm ? LAB[lbm[1]] : S.u[idr].h; FLOW.R = FLOW.R || {}; const R = FLOW.R[rk2] = FLOW.R[rk2] || { pz: 0, inf: 0, inf5: 0, inf45: 0, mtn: 0, mot: 0, nat: {}, cities: {}, n: 0 }; R.n++;
          const isCG = ur.kind === 'hq' || ur.kind === 'leader', isSSLW = ur.nat === 'SS' || ur.nat === 'LW';
          if (sd === 'A') { if (isCG ? e.i !== 2 : e.i !== 1) viol('REPL.imp', nm + ' entra como reemplazo en el impulso ' + e.i + ' (21.2: CG en el 2.º, el resto en el 1.º)');
            if (!isCG && !isSSLW && ur.nat === 'GE' && !(S.opts && S.opts.o && Object.keys(S.opts.o).length)) { if (ur.kind === 'armor') R.pz++; else if (ur.kind === 'mech') R.mot++; else if (ur.kind === 'mtn') R.mtn++; else if (ur.kind === 'inf') { R.inf++; if (ur.cf === 5) R.inf5++; if (ur.cf >= 4) R.inf45++; }
              let oil = 0; for (const hh of H) if (hh.oil && S.ctrl[LAB[hh.l]] === 1) oil++;
              const slackSub = Math.max(0, oil - R.pz) + Math.max(0, 1 - R.mtn) + Math.max(0, 1 - R.mot) + Math.max(0, 3 - R.inf);
              if (R.pz > oil) viol('REPL.pz', 'más Panzerkorps de reemplazo (' + R.pz + ') que yacimientos controlados (' + oil + ') (21.4)');
              if (R.mtn > 1 + 0) viol('REPL.class', 'más de un cuerpo de montaña alemán de reemplazo (21.4)');
              if (R.mot > 1) viol('REPL.class', 'más de un cuerpo motorizado alemán de reemplazo (21.4)');
              if (R.inf5 > 1 || R.inf45 > 2 || R.inf > 3 + Math.max(0, oil - R.pz) + Math.max(0, 1 - R.mtn) + Math.max(0, 1 - R.mot)) viol('REPL.class', 'demasiados cuerpos de infantería alemanes de reemplazo: ' + R.inf + ' (5-4: ' + R.inf5 + ', ≥4-4: ' + R.inf45 + ') (21.4, 21.6)'); }
            if (['FN', 'IT', 'RM', 'HU'].includes(ur.nat)) { R.nat[ur.nat] = (R.nat[ur.nat] || 0) + 1; if (R.nat[ur.nat] > 1) viol('REPL.ally', 'más de una unidad ' + ur.nat + ' de reemplazo (21.4)'); if (ur.nat === 'IT' && (tt === 13 || tt === 19)) viol('REPL.ally', 'reemplazo italiano en ' + (tt === 13 ? 1943 : 1944) + ' (21.5)'); if (ur.nat === 'FN' && hr !== LAB.B14) viol('REPL.ally', 'unidad finlandesa de reemplazo en ' + hexNm(hr) + ' y no en Helsinki (21.1)'); }
            if (!['GE', 'SS', 'LW', 'FN', 'IT', 'RM', 'HU'].includes(ur.nat)) viol('REPL.class', nm + ' (' + ur.nat + ') no puede volver como reemplazo del Eje (21.4)'); }
          else { { if (e.i !== 1) viol('REPL.imp', nm + ' entra como reemplazo soviético en el impulso ' + e.i + ' (22.6)');
              const lb = H[hr].l, south = /^QQ\d+$/.test(lb) && +lb.slice(2) >= 5 && +lb.slice(2) <= 16, wk = Object.keys(S.u).some(i => U(i).kind === 'worker' && (S.u[i].st === 'map' || S.u[i].st === 'arr') && S.u[i].h === hr);
              if (south) { FLOW.south = FLOW.south || {}; const k = 'P' + CUR.g + '|' + tt; FLOW.south[k] = (FLOW.south[k] || 0) + 1; if (FLOW.south[k] > 1) viol('REINF.south', 'más de un reemplazo soviético por el margen meridional en el turno ' + tt + ' (22.6)'); }
              else if (wk) { R.cities[hr] = (R.cities[hr] || 0) + 1; if (R.cities[hr] > 1) viol('REPL.city', 'más de un reemplazo soviético en ' + hexNm(hr) + ' en el turno ' + tt + ' (22.6)'); }
              else if (!MEAST.has(hr)) viol('REPL.entry', nm + ' entra como reemplazo en ' + hexNm(hr) + ': ni margen oriental/meridional ni ciudad con UT (22.6)'); } } } }
      const m = e.m && e.m.match(/^(\d+ Mot) sustituye a (.+) \(motorización/); if (!m) continue; cov('MOT');
      const WANT = { '11 Mot': 4, '26 Mot': 3, '29 Mot': 3, '43 Mot': 5 }, need = WANT[m[1]]; const y = Object.keys(S.u).find(i => U(i).name === m[2] && U(i).side === 'A' && U(i).nat === 'GE'), mt = Object.keys(S.u).find(i => U(i).name === m[1]);
      if (S.turn !== 14 && S.turn !== 16) viol('MOT.turn', m[1] + ' sustituye a ' + m[2] + ' en el turno ' + S.turn + ' (solo JUL-AGO y NOV-DIC 1943, 23.1)');
      if (!y) { viol('MOT.unit', m[2] + ' no es una unidad alemana (23.1)'); continue; }
      if (!(U(y).kind === 'inf' && U(y).name.endsWith('Cp'))) viol('MOT.unit', m[2] + ' no es un cuerpo de infantería alemán (23.1)');
      if (need && U(y).cf < need) viol('MOT.cf', m[1] + ' sustituye a ' + m[2] + ' con factor ' + U(y).cf + ' < ' + need + ' (23.1.x)');
      if (need && U(y).cf > need) { const sameCf = Object.keys(S.u).some(i => i !== y && U(i).side === 'A' && U(i).nat === 'GE' && U(i).kind === 'inf' && U(i).name.endsWith('Cp') && U(i).cf === need && S.u[i].st === 'map'); if (sameCf) viol('MOT.cf', m[1] + ' sustituye a ' + m[2] + ' (factor ' + U(y).cf + ') habiendo cuerpos de factor ' + need + ' en el mapa (23.2)'); }
      if (FLOW.lastH && FLOW.lastH[y] !== undefined && hdist(S.u[mt].h, FLOW.lastH[y]) > 2) viol('MOT.hex', m[1] + ' aparece en ' + hexNm(S.u[mt].h) + ' y no en el hexágono de ' + m[2] + ' (23.1)');
      if (S.u[y].st === 'map') viol('MOT.elim', m[2] + ' no queda eliminado tras ser sustituido (23.1)'); }
    FLOW.lastLog = lg[lg.length - 1] || FLOW.lastLog; FLOW.sovPrev = Object.keys(S.u).filter(i => U(i).side === 'S' && onMap(S, i)).map(i => S.u[i].h); }
  FLOW.arrChk = FLOW.arrChk || {};
  if (!first) for (const id in S.u) { const q = S.u[id]; if (q.st === 'arr' && q.h >= 0 && !FLOW.arrChk[id] && !FLOW.seen[id]) { FLOW.arrChk[id] = 1; entryChk(S, id, U(id), q, plain); } }
  for (const id in S.u) { const u = U(id), q = S.u[id], now = q.st === 'map' && q.h >= 0, was = FLOW.on[id];
    if (first) { FLOW.on[id] = now; if (now) FLOW.seen[id] = 1; continue; }
    if (now && !was) {
      if (!FLOW.seen[id]) { // primera aparición = refuerzo (20)
        cov('FLOW.reinf'); FLOW.seen[id] = 1;
        if (!q.rail && !q.mv) entryChk(S, id, u, q, plain); // si ya se movió/ferrocarril, la posición de llegada es desconocida
        if (u.turn !== undefined && plain && !(S.opts && S.opts.scen && S.opts.scen !== 'full' && u.turn < ({ estalla: 1, barb: 1, fb: 7, zit: 13, bag: 19 }[S.opts.scen] || 1)) && (S.turn < u.turn || (S.turn === u.turn && S.imp < (u.month || 1)))) viol('REINF.early', U(id).name + ' entra en el turno ' + S.turn + ' imp ' + S.imp + ' pero llega en el turno ' + u.turn + ' mes ' + (u.month || 1) + ' (20)');
      } else if (FLOW.died[id] && plain) { // reaparición = reemplazo (21/22)
        cov('FLOW.repl'); const k = t + '|' + u.side; FLOW.rep[k] = FLOW.rep[k] || { cf: 0, armor: 0, guard: 0, ids: [] }; const r = FLOW.rep[k]; r.cf += u.cf; if (u.kind === 'armor') r.armor++; if (u.gd && (u.kind === 'inf' || u.kind === 'cav')) r.guard++; r.ids.push(id);
        if (FLOW.surr[id]) viol('REPL.surrendered', U(id).name + ' volvió como reemplazo tras rendirse (21.3, 22.2)');
        if (u.kind === 'worker') viol('REPL.worker', 'una UT volvió como reemplazo (22.2)');
        if (u.side === 'A' && t === 23 && u.kind === 'armor') { FLOW.ret45 = (FLOW.ret45 || 0) + 1; if (FLOW.ret45 > 2) viol('REPL.ret45', 'más de dos Panzerkorps regresan en ENE-FEB 1945 (20.9.2)'); } else if (u.side === 'A' && ![7, 13, 19].includes((FLOW.arrT && FLOW.arrT[id]) || t) && !u.nat.match(/FN/)) (process.env.DBGR && console.log('AXT2', JSON.stringify(globalThis.__hg), 'AXT', id, JSON.stringify(S.log.slice(-12).map(e => e.m)), JSON.stringify(q)), 0) || viol('REPL.axisTurn', U(id).name + ' vuelve como reemplazo del Eje en el turno ' + t + ' (solo MAY-JUN 1942/43/44, 21.2)');
        if (u.side === 'A' && S.imp !== (u.kind === 'hq' ? 2 : 1) && ![7, 13, 19].includes(t) === false) viol('REPL.axisImp', U(id).name + ' reemplazo del Eje en impulso ' + S.imp + ' (21.2: CG en el 2.º, el resto en el 1.º)');
        if (u.side === 'S') { const lim = t >= 17 ? 2 : 1; const W = FLOW.maxW[CUR.g + '|' + S.turn] * (t >= 13 ? 2 : 1); const arc = (t >= 5 && S.ctrl[LAB.C1] !== 1 || t >= 5 && FLOW.arkMax) ? 6 + (t >= 11 && t <= 22 ? 1 : 0) : 0; const rr = r.ids.filter(i => U(i).kind !== 'hq').reduce((a, i) => a + U(i).cf * 1, 0);
          if (process.env.DBGPR && rr > W + arc) console.log('DBGPR T', t, 'rr', rr, 'W', W, 'arc', arc, 'ids', r.ids.map(i => U(i).name + ':' + U(i).cf).join(','), 'workers', Object.keys(S.u).filter(i => U(i).kind === 'worker').map(i => U(i).cf + S.u[i].st).join(','), 'rp', S.rp, S.rpAvail);
          if (u.kind !== 'hq' && rr > W + arc) viol('REPL.PR', 'reemplazos soviéticos del turno ' + t + ' suman ' + rr + ' > PR máximos posibles ' + (W + arc) + ' (22.1, 22.4, 22.5, 22.7)');
          if (r.armor > lim) viol('REPL.armorLimit', 'más de ' + lim + ' blindados como reemplazo soviético en el turno ' + t + ' (22.5)'); if (r.guard > lim) viol('REPL.guardLimit', 'más de ' + lim + ' unidades de la Guardia (inf./cab.) como reemplazo soviético en el turno ' + t + ' (22.5)');
          if (S.imp !== 1 && u.kind !== 'hq') viol('REPL.sovImp', U(id).name + ' reemplazo soviético fuera del primer impulso (22.6)'); }
      } else cov('FLOW.other'); }
    if (process.env.DBGR && id === 'A086' && (now !== was || q.st !== globalThis.__lst)) { console.log('HG', S.turn, S.imp, S.side, was, now, q.st, S.log.slice(-2).map(e => e.m).join(' / ')); globalThis.__lst = q.st; }
    if (q.st === 'arr' && FLOW.died[id] && !(FLOW.arrT || (FLOW.arrT = {}))[id]) FLOW.arrT[id] = S.turn; else if (q.st !== 'arr' && FLOW.arrT) delete FLOW.arrT[id];
    if (!now && was && S.opts && S.opts.scen === 'estalla') { const dv = (id === 'S000' || id === 'S001') ? 1 : (U(id).side === 'A' && (U(id).kind === 'hq' || U(id).kind === 'leader')) ? -1 : 0; if (dv) { FLOW.vpx = (FLOW.vpx || 0) + dv; cov('VIC.vpx'); } } // 27.2.1: +1 Stavka, +1 Stalin; −1 por cada CG y −1 Hitler
    if (!now && was) { if (q.st === 'surr') FLOW.surr[id] = 1; if (q.st === 'pool' || q.st === 'surr') FLOW.died[id] = 1; }
    FLOW.on[id] = now; if (now) { FLOW.lastH = FLOW.lastH || {}; FLOW.lastH[id] = q.h; } }
  // 19.3 partisanos: tras el movimiento del Eje, ninguno en ZC del Eje ni a ≤5 hexágonos de las SS
  const OCC = occ(S);
  if (plain) { const ss = Object.keys(S.u).filter(i => onMap(S, i) && U(i).nat === 'SS' && U(i).side === 'A').map(i => S.u[i].h), zA = zoc(S, 'A', OCC, true);
    for (const id in S.u) { if (U(id).kind !== 'partisan' || !onMap(S, id)) continue; cov('PART'); const h = S.u[id].h;
      if (S.side === 'S' && S.phase === 'combat' && false) continue;
      if (S.side === 'A' && S.imp >= 1 && S.phase === 'combat') { if (zA.has(h) && !(OCC.get(h) || []).some(x => sideOf(x) === 'A')) viol('PART.zoc', 'partisanos en ZC del Eje al final de la fase de movimiento (19.3) en ' + hexNm(h)); if (ss.some(x => hdist(x, h) <= 5)) viol('PART.ss', 'partisanos a ≤5 hexágonos de las SS al final de la fase de movimiento (19.3) en ' + hexNm(h)); } } }
}
const origPartPlace = T.partPlace;
T.partPlace = function (S, id, h) { // 19.1 en el instante de la colocación
  const pre = (S === MAIN) ? cloneS(S) : null; const r = origPartPlace.apply(T, arguments);
  if (r && pre && !(S.opts && S.opts.o && Object.keys(S.opts.o).length)) { cov('PART.place'); const OCC = occ(pre), zA = zoc(pre, 'A', OCC, true), ss = Object.keys(pre.u).filter(i => onMap(pre, i) && U(i).nat === 'SS' && U(i).side === 'A').map(i => pre.u[i].h);
    if (!(H[h].city >= 1 || RAIL[h].length)) viol('PART.place', 'partisanos en ' + hexNm(h) + ' sin ciudad ni ferrocarril (19.1)');
    if (pre.ctrl[h] !== 1) viol('PART.place', 'partisanos en ' + hexNm(h) + ' no controlado por el Eje (19.1)');
    if (T.isAxisSide(h)) viol('PART.place', 'partisanos fuera de Rusia en ' + hexNm(h) + ' (19.1)');
    if (zA.has(h)) viol('PART.place', 'partisanos colocados en ZC del Eje en ' + hexNm(h) + ' (19.1)');
    if (ss.some(x => hdist(x, h) <= 5)) viol('PART.place', 'partisanos a ≤5 hexágonos de las SS en ' + hexNm(h) + ' (19.1)'); }
  return r;
};
// 18.3: hexágonos de lanzamiento de paracaidistas
const origParaOpts = T.paraOpts;
T.paraOpts = function (S, id) {
  const o = origParaOpts.apply(T, arguments);
  if (U(id).side === 'S' && U(id).kind === 'para' && o.drop && o.drop.length && !(S.opts && S.opts.o && Object.keys(S.opts.o).length)) { cov('PARA');
    const OCC = occ(S), ez = zoc(S, 'A', OCC, true), st = Object.keys(S.u).find(i => U(i).kind === 'hq' && U(i).side === 'S' && onMap(S, i)); 
    if (!(S.wx === 'N' && S.imp === 1)) viol('PARA.when', 'lanzamiento posible fuera del primer impulso de un turno con nieve (18.1)');
    if (!st) viol('PARA.stavka', 'lanzamiento sin Stavka en el mapa (18.3)');
    const mine = new Set(); if (st) for (let h = 0; h < N; h++) if (LAND[h] && H[h].t !== 1 && H[h].t !== 2 && hdist(S.u[st].h, h) <= 8 && !ez.has(h) && !(OCC.get(h) || []).some(x => sideOf(x) !== 'S')) mine.add(h);
    for (const h of o.drop) if (!mine.has(h)) viol('PARA.extra', 'el motor permite lanzar a ' + hexNm(h) + ' y el oráculo no (18.3)');
    for (const h of mine) if (!o.drop.includes(h) && stackLegal(S, h, [id].concat(OCC.get(h) || []))) viol('PARA.missing', 'el oráculo permite lanzar a ' + hexNm(h) + ' y el motor no (18.3: solo prohíbe ZC enemiga, bosque y montaña)'); }
  return o;
};


// ---------- transporte marítimo (10)
const PORTS = { b: ['F17', 'D15', 'B14', 'E10'], s: ['DD24', 'JJ23', 'II14'] }; // 10.4 / 10.5
for (const z in PORTS) for (const l of PORTS[z]) PORTSET.add(LAB[l]);
const WATER = (() => { const comp = new Array(N).fill(-1); let c = 0; for (let i = 0; i < N; i++) { if (LAND[i] || H[i].off || comp[i] >= 0) continue; const st = [i]; comp[i] = c; while (st.length) { const h = st.pop(); for (const x of NB[h]) if (!LAND[x] && !H[x].off && comp[x] < 0) { comp[x] = c; st.push(x); } } c++; } const zone = {}; for (const k of ['b', 's']) for (const l of PORTS[k]) for (const x of NB[LAB[l]]) if (!LAND[x]) zone[comp[x]] = k; return { comp, zone }; })();
const coastZone = h => { if (h < 0 || !LAND[h]) return null; for (const x of NB[h]) if (!LAND[x] && WATER.zone[WATER.comp[x]]) return WATER.zone[WATER.comp[x]]; return null; };
const SEAC = {}; 
const origSea = T.sea;
T.sea = function (S, id, dest) {
  if (S !== MAIN) return origSea.apply(T, arguments);
  const pre = cloneS(S), q = pre.u[id], u = U(id), sd = u.side, from = q.st === 'rufm' ? -1 : q.h; const plain = !(S.opts && S.opts.o && Object.keys(S.opts.o).length);
  const r = origSea.apply(T, arguments); if (!r || !plain) return r;
  cov('SEA'); const zone = coastZone(dest >= 0 ? dest : from) || coastZone(from); const portsOf = z => PORTS[z].filter(l => pre.ctrl[LAB[l]] === (sd === 'A' ? 1 : 2)).length;
  const ctl = h => h >= 0 && pre.ctrl[h] === (sd === 'A' ? 1 : 2); const isPort = h => h >= 0 && ['b', 's'].some(z => PORTS[z].includes(H[h].l));
  const base = zone === 'b' ? 2 : 3; const evac = r.kind === 'evac'; const lim = base + portsOf(zone) - (evac ? 1 : 0) - (zone === 'b' && sd === 'S' ? 2 : 0); // 10.5: +2 al dado soviético en el Báltico
  if (r.lim !== lim) viol('SEA.lim', U(id).name + ' (' + r.kind + ', zona ' + zone + '): motor exige dado ≤' + r.lim + ' y el oráculo ≤' + lim + ' (10.3.3, 10.4, 10.5)');
  if (r.die < 1 || r.die > 6) viol('DIE', 'dado marítimo fuera de rango');
  if (r.ok !== (r.die <= lim)) viol('SEA.result', 'resultado marítimo inconsistente: dado ' + r.die + ' lim ' + lim + ' ok=' + r.ok);
  const key = CUR.g + '|' + S.turn + sd + zone; SEAC[key] = (SEAC[key] || 0) + 1; if (SEAC[key] > 1) viol('SEA.perZone', 'más de una operación marítima en la zona ' + zone + ' en el turno ' + S.turn + ' (10.2)');
  if (r.kind === 'inv') { const k2 = CUR.g + '|inv' + sd; SEAC[k2] = (SEAC[k2] || 0) + 1; if (SEAC[k2] > 2) viol('SEA.invCount', 'más de 2 invasiones por partida (10.3.2)'); if (zone === 'b') viol('SEA.invBaltic', 'invasión en el Báltico (10.5)'); if (sd === 'A' && S.turn < 2) viol('SEA.invEarly', 'invasión del Eje antes de julio de 1941 (10.7)'); if (dest >= 0 && (pre.u && Object.keys(pre.u).some(i => onMap(pre, i) && pre.u[i].h === dest && sideOf(i) !== sd))) viol('SEA.invOcc', 'invasión sobre hexágono ocupado por el enemigo (10.3.2)'); if (!ctl(from) || !isPort(from)) viol('SEA.invPort', 'invasión desde un hexágono que no es puerto propio (10.3.2)'); }
  if (r.kind === 'transfer') { if (from >= 0 && !(isPort(from) && ctl(from))) viol('SEA.xferSrc', 'transferencia desde un hexágono que no es puerto controlado (10.3.1)'); if (dest >= 0 && !(isPort(dest) && ctl(dest))) viol('SEA.xferDst', 'transferencia a un hexágono que no es puerto controlado (10.3.1)'); }
  if (zone === 'b' && sd === 'S' && pre.ctrl[LAB.E10] !== 2) viol('SEA.balticSov', 'el soviético usa el Báltico sin controlar Leningrado (10.5)');
  if (from >= 0 && T.allow(pre, id) <= 0 && q.st !== 'rufm') viol('SEA.immobile', U(id).name + ' usa transporte marítimo sin poder moverse en este impulso (10.1)');
  return r;
};

// ---------- victoria (25): condiciones de campaña, desenlace repentino y duración de cada escenario (27.x)
const nm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const byName = n => H.findIndex(h => h.name && nm(h.name) === nm(n));
const OBJN = { 1942: ['Kiev', 'Kalinin', 'Leningrado', 'Rostov', 'Jarkov', 'Stalino'], 1943: ['#oil:Maikop', 'Moscu', 'Stalingrado', 'Kursk', 'Leningrado', 'Rostov'], 1944: ['Leningrado', 'Smolensko', 'Kiev', 'Dnipropetrovsk', 'Sebastopol', 'Jarkov'] };
const objIdx = n => n.startsWith('#oil:') ? H.findIndex(h => h.oil && nm(h.oil) === nm(n.slice(5))) : byName(n);
const GERN = ['Berlin', 'Posen', 'Konigsberg', 'Breslau'];
const END_TURN = { full: 25, estalla: 5, barb: 10, fb: 14, zit: 18, bag: 25 }; // 27.x: MAY-JUN 1945 = T25 …
function checkVictory(S, turn, plain) {
  cov('VIC'); const scen = (S.opts && S.opts.scen) || 'full'; const y = 1941 + Math.floor((turn + 1) / 6), mi = ((turn - 1) % 6 + 6) % 6;
  const CS = globalThis.__CS && globalThis.__CS.turn === turn ? globalThis.__CS.ctrl : S.ctrl; // 25.2.1: el control se mide al final del turno (antes del inicio del siguiente)
  const c = i => CS[i]; let expect = null; const why = [];
  const berlin = byName('Berlin'), moscow = byName('Moscu');
  if (scen !== 'estalla') { if (c(berlin) === 2) { expect = 'S'; why.push('Berlín soviética (25.1.2)'); } if (S.u.S000 && S.u.S000.st !== 'map' && c(moscow) === 1) { expect = expect || 'A'; why.push('Moscú + Stalin eliminado (25.1.1)'); } }
  if ((scen === 'estalla' || scen === 'barb') && y === 1941 && turn <= 4 && c(moscow) === 1) { expect = 'A'; why.push('Moscú en 1941 (27.2/27.3)'); }
  if (mi === 4 && scen !== 'estalla' && !expect) {
    if (OBJN[y]) { const ob = OBJN[y].map(objIdx); if (ob.every(i => i >= 0 && c(i) === 1)) { expect = 'A'; why.push('objetivos ' + y + ' (25.2)'); } else if (ob.every(i => i >= 0 && c(i) === 2)) { expect = 'S'; why.push('objetivos ' + y + ' en manos soviéticas (25.2, "cualquier jugador": lectura simétrica del texto)'); } }
    else if (y === 1945) { const oils = H.map((h, i) => h.oil ? i : -1).filter(i => i >= 0), ger = GERN.map(byName); const sv = S.surr.FN && S.surr.RM && S.surr.HU && ger.some(i => c(i) === 2) && oils.every(i => c(i) === 2), ax = ger.every(i => c(i) === 1) && oils.some(i => c(i) === 1) && !S.surr.RM && !S.surr.HU; if (sv) { expect = 'S'; why.push('1945 soviético (25.2.5)'); } else if (ax) { expect = 'A'; why.push('1945 Eje (25.2.6)'); } }
  }
  { // 27.1.2/27.2–27.5: puntuación final por PV con la línea inicial; ciudades principales y petróleo 2 PV, secundarias 1; sin control no resta
    const LN = { estalla: ['fb', -1, 5], barb: ['fb', 4, 10], fb: ['fb', 4, 14], zit: ['zit', -6, 18] }[scen];
    if (LN && turn === LN[2] && !expect && S.side !== undefined) { const west = new Set(DATA.scen[LN[0]].west.map(l => LAB[l]).filter(x => x !== undefined)); let net = 0;
      for (let i = 0; i < H.length; i++) { const v = H[i].oil ? 2 : H[i].city === 2 ? 2 : H[i].city === 1 ? 1 : 0; if (!v) continue; if (!west.has(i) && c(i) === 1) net += v; if (west.has(i) && c(i) === 2) net -= v; }
      const ex = scen === 'estalla' ? (FLOW.vpx || 0) : 0; if ((S.vpx || 0) !== ex) viol('VIC.PV', 'PV extra de ' + scen + ': el motor ' + (S.vpx || 0) + ' y el oráculo ' + ex + ' (27.2.1: Stavka/Stalin +1, CG/Hitler −1)'); net += ex; const want = net >= LN[1] ? 'A' : 'S'; cov('VIC.PV');
      if (S.over && S.over.w !== want && /puntuaci/.test(S.over.why || '')) viol('VIC.PV', scen + ': PV netos ' + net + ' (umbral ' + LN[1] + ') deben dar la victoria a ' + want + ' y el motor da ' + S.over.w);
      if (S.over) { const m = /puntuación final ([+-]?\d+) PV/.exec(S.over.why || ''); if (m && +m[1] !== net) viol('VIC.PV', scen + ': el motor puntúa ' + m[1] + ' PV y el oráculo ' + net + ' (27.1.2)'); }
      else viol('VIC.PV', scen + ': el escenario debe terminar en el turno ' + turn + ' por puntos (' + net + ' PV)'); } }
  if (expect && (!S.over || S.over.w !== expect) && process.env.DBGR) console.log('VICDBG', turn, S.turn, S.side, (OBJN[y] || []).map(n => n + ':' + c(objIdx(n)) + ':' + H[objIdx(n)].name + ':' + T.LAB && Object.keys(T.LAB).find(k => T.LAB[k] === objIdx(n))).join(' '), T.OBJ[y].map(l => l + ':' + S.ctrl[T.LAB[l]]).join(' '));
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
function checkRailEnd(pre, R, side) { // 9.4: conversión ferroviaria al final del turno (R = estado tras railConvert, antes de la limpieza de suministro)
  if (!pre.axr || !R.axr) return; cov('RAILCONV'); const OC = occ(R); const zS = new Set(), zA = new Set();
  for (const [h, ids] of OC) for (const id of ids) { const u = U(id); const st = u.side === 'A' ? zA : zS; st.add(h); if (u.kind === 'partisan') continue; /* 19.2: el partisano solo ejerce ZC en su hexágono (también impide la conversión del Eje) */ for (const n of NB[h]) if (LAND[n] && !PROH.has(h * 4096 + n) && !STRAIT.has(h * 4096 + n)) st.add(n); }
  if (side === 'A') {
    for (let h = 0; h < N; h++) { if (H[h].city >= 1 && R.ctrl[h] === 1 && RAIL[h].length && R.axr[h] !== 1) viol('RAIL.city', 'ciudad controlada por el Eje con ferrocarril sin convertir en ' + hexNm(h) + ' (9.4.3)');
      if (pre.axr[h] === 1 && R.axr[h] !== 1 && R.ctrl[h] === 1) viol('RAIL.lost', 'el Eje pierde el ferrocarril convertido de ' + hexNm(h) + ' durante su turno (9.4.1)');
      if (pre.axr[h] !== 1 && R.axr[h] === 1) { if (!RAIL[h].length) viol('RAIL.new', 'conversión en ' + hexNm(h) + ' sin ferrocarril (9.4)');
        if (zS.has(h) && !(H[h].city >= 1 && R.ctrl[h] === 1)) viol('RAIL.zoc', 'conversión en ' + hexNm(h) + ' bajo ZC soviética (9.4.1)');
        const seen = new Set([h]); const st = [h]; let ok = false; while (st.length && !ok) { const x = st.pop(); if ((H[x].city >= 1 && R.ctrl[x] === 1) || MWEST.has(x)) { ok = true; break; } for (const n of RAIL[x]) if (!seen.has(n) && (!zS.has(n) || (H[n].city >= 1 && R.ctrl[n] === 1)) && !(H[n].city >= 1 && R.ctrl[n] !== 1) && !(OC.get(n) || []).some(i => U(i).side === 'S')) { seen.add(n); st.push(n); } } // ruta limpia: sin ZC soviética ni ciudades no controladas (9.4.4)
        if (!ok && process.env.DBGR) console.log('RAILDBG', hexNm(h), 'comp', [...seen].map(x => hexNm(x) + (H[x].city ? 'C' + R.ctrl[x] : '') + 'z' + (zS.has(x) ? 1 : 0)).join(' '), 'nbrRail', RAIL[h].map(n => hexNm(n) + ':' + R.axr[n] + ':' + R.ctrl[n]).join(' '));
        if (!ok) viol('RAIL.route', 'ferrocarril convertido en ' + hexNm(h) + ' sin ruta limpia hasta una ciudad del Eje o el margen occidental (9.4.4)'); } } }
  else for (let h = 0; h < N; h++) { if (pre.axr[h] !== 1 && R.axr[h] === 1) viol('RAIL.sovGain', 'el soviético convierte a ancho alemán ' + hexNm(h) + ' (9.4.5)'); if (H[h].city >= 1 && R.ctrl[h] === 2 && RAIL[h].length && R.axr[h] === 1) viol('RAIL.sovCity', 'ciudad soviética con ferrocarril alemán en ' + hexNm(h) + ' (9.4.3)'); }
}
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
    if (sup && !alive && supNames.includes(U(id).name) && process.env.DBGR) { const rs = railSources(R0, side, OCC, ez); const q = R0.u[id]; const L = R0.wx === 'N' ? 4 : 8; const seen = new Map([[q.h, 0]]); let fr = [q.h]; const found = []; for (let d = 1; d <= L; d++) { const nx = []; for (const h of fr) for (const n of NB[h]) { if (seen.has(n) || !LAND[n] || PROH.has(h * 4096 + n)) continue; const ecity = H[n].city >= 1 && R0.ctrl[n] === (side === 'A' ? 2 : 1); if ((H[n].city >= 1 && R0.ctrl[n] === (side === 'A' ? 1 : 2)) || rs.has(n)) found.push(hexNm(n) + '@' + d + (rs.has(n) ? 'rail' : 'city') + ' ctrl' + R0.ctrl[n]); if (ez.has(n) || ecity) continue; seen.set(n, d); nx.push(n); } fr = nx; } console.log('SUPDBG', U(id).name, hexNm(q.h), 'turn', R0.turn, found.slice(0, 5).join(' '), 'invT', q.invT); }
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

  // colocación de partisanos 19.1 (estático): ciudad/ferrocarril controlado por el Eje, Rusia, sin ZC del Eje, a ≥6 de las SS
  { const S6 = T.newGame({ seed: 9, scen: 'full', bid: 0 }); const ssId = DATA.units.find(u => u.nat === 'SS' && u.side === 'A' && !u.gb).id;
    for (const hx of [LAB.R9, LAB.O19, LAB.W19]) { for (const i in S6.u) { S6.u[i].st = 'pool'; S6.u[i].h = -1; } S6.u[ssId].st = 'map'; S6.u[ssId].h = hx; for (let h = 0; h < N; h++) S6.ctrl[h] = (h % 3 === 0) ? 2 : 1; T.rebuild(S6); S6.side = 'S';
      const eng = new Set(T.partCands(S6)), OCC = occ(S6), zA = zoc(S6, 'A', OCC, true); cov('S.PART');
      for (let h = 0; h < N; h++) { const want = LAND[h] && S6.ctrl[h] === 1 && (H[h].city >= 1 || RAIL[h].length) && !T.isAxisSide(h) && !(OCC.get(h) || []).length && !zA.has(h) && hdist(hx, h) > 5; if (!!want !== eng.has(h)) { viol("S.PART", 'SS en ' + hexNm(hx) + ': colocación de partisanos en ' + hexNm(h) + ' motor ' + eng.has(h) + ' oráculo ' + want); break; } } } }

  // transporte marítimo 10.3.3 / 10.4 / 10.5: límite del dado según puertos, evacuación y Báltico soviético
  { for (const sd of ['A', 'S']) for (const zone of ['b', 's']) for (const nPorts of [0, 1, 2, 3]) { const S7 = T.newGame({ seed: 9, scen: 'full', bid: 0 }); for (const i in S7.u) { S7.u[i].st = 'pool'; S7.u[i].h = -1; } const my = sd === 'A' ? 1 : 2;
      const ports = PORTS[zone].map(l => LAB[l]); for (const p of ports) S7.ctrl[p] = my === 1 ? 2 : 1; ports.slice(0, Math.min(nPorts, ports.length)).forEach(p => S7.ctrl[p] = my);
      const uid = DATA.units.find(u => u.side === sd && u.kind === 'inf').id; S7.u[uid].st = 'map'; S7.u[uid].h = ports[0]; S7.side = sd; T.rebuild(S7); const dst = ports[1]; cov('S.SEA');
      const got = T.seaOdds(S7, uid, dst); const nc = ports.filter(p => S7.ctrl[p] === my).length; const want = (zone === 'b' ? 2 : 3) + nc - (zone === 'b' && sd === 'S' ? 2 : 0);
      if (got.kind === 'xfer' && got.lim !== want) viol('S.SEA', 'lado ' + sd + ' zona ' + zone + ' con ' + nc + ' puertos: motor ≤' + got.lim + ' oráculo ≤' + want); } }

  // reemplazos del Eje 21.2–21.6 con reserva completa: cantidades exactas según yacimientos y turno
  { const OIL = H.map((h, i) => i).filter(i => H[i].oil); for (const t of [7, 13, 19]) for (let no = 0; no <= OIL.length; no++) { const S8 = T.newGame({ seed: 4, scen: 'full', bid: 0 }); for (const i in S8.u) { const un = U(i); if (un.side === 'A' && un.kind !== 'leader' && !un.gb) { S8.u[i].st = 'pool'; S8.u[i].h = -1; } }
      S8.turn = t; S8.side = 'A'; S8.imp = 1; S8.phase = 'move'; OIL.forEach((h, k) => S8.ctrl[h] = k < no ? 1 : 2); T.rebuild(S8); T.axisRepl(S8); cov('S.REPL');
      const pk = Object.keys(S8.u).filter(i => S8.u[i].st === 'arr' && S8.u[i].repl && U(i).side === 'A'); const cnt = f => pk.filter(i => f(U(i))).length;
      const pz = cnt(u => u.nat === 'GE' && u.kind === 'armor'), mtn = cnt(u => u.nat === 'GE' && u.kind === 'mtn'), mot = cnt(u => u.nat === 'GE' && u.kind === 'mech'), inf = cnt(u => u.nat === 'GE' && u.kind === 'inf'), ss = cnt(u => u.nat === 'SS'), lw = cnt(u => u.nat === 'LW'), hq = cnt(u => u.kind === 'hq');
      const tot = k => Object.keys(S8.u).filter(i => U(i).side === 'A' && U(i).nat === k && !U(i).gb).length;
      const bad = (w, g) => { if (g !== w) viol('S.REPL', 'turno ' + t + ' con ' + no + ' yacimientos: ' + w.toString() + ' esperado vs ' + g + ' motor'); };
      if (pz !== no) viol('S.REPL', 'T' + t + ' con ' + no + ' yacimientos: ' + pz + ' Panzerkorps de reemplazo (esperados ' + no + ', 21.4)');
      if (mtn !== 1) viol('S.REPL', 'T' + t + ': ' + mtn + ' cuerpos de montaña de reemplazo (esperado 1, 21.4)');
      if (mot !== 1) viol('S.REPL', 'T' + t + ': ' + mot + ' cuerpos motorizados de reemplazo (esperado 1, 21.4)');
      if (inf !== 3) viol('S.REPL', 'T' + t + ': ' + inf + ' cuerpos de infantería alemanes de reemplazo (esperado 3: 3-4, 4-4 y 5-4, 21.4)');
      for (const cf of [3, 4, 5]) if (pk.filter(i => U(i).nat === 'GE' && U(i).kind === 'inf' && U(i).cf === cf).length !== 1) viol('S.REPL', 'T' + t + ': infantería alemana ' + cf + '-4 de reemplazo ≠ 1 (21.4)');
      const ssAll = Object.keys(S8.u).filter(i => U(i).nat === 'SS' && !U(i).gb).length; if (ss < 1 || cnt(u => u.nat === 'SS') > ssAll) viol('S.REPL', 'T' + t + ': SS de reemplazo ' + ss + ' (todas las unidades SS disponibles, 21.4)');
      if (hq < 1) viol('S.REPL', 'T' + t + ': ningún CG entra como reemplazo (21.4)');
      for (const nat of ['FN', 'IT', 'RM', 'HU']) { const g = cnt(u => u.nat === nat), w = (nat === 'IT' && t > 7) ? 0 : 1; if (g !== w) viol('S.REPL', 'T' + t + ': ' + g + ' unidades ' + nat + ' de reemplazo (esperado ' + w + ', 21.4/21.5)'); } } }

  // motorización 23.1/23.2 con infantería alemana de todos los factores en el mapa
  { const GEI = DATA.units.filter(u => u.side === 'A' && u.nat === 'GE' && u.kind === 'inf' && /Cp$/.test(u.name) && !u.gb && !u.arty);
    const cases = [[14, [2, 3, 4, 5], { '11 Mot': 4, '26 Mot': 3 }], [16, [2, 3, 4, 5], { '29 Mot': 3, '43 Mot': 5 }], [14, [2, 5], { '11 Mot': 5, '26 Mot': null }], [14, [3], { '26 Mot': 3 }], [16, [2, 4], { '29 Mot': 4, '43 Mot': null }]];
    for (const [t, cfs, want] of cases) { const S9 = T.newGame({ seed: 5, scen: 'full', bid: 0 }); for (const i in S9.u) { const un = U(i); if (un.side === 'A' && (un.kind === 'inf' || un.kind === 'mech') && un.nat === 'GE') { S9.u[i].st = 'pool'; S9.u[i].h = -1; } }
      const pick = {}; cfs.forEach((cf, k) => { const un = GEI.find(u => u.cf === cf && !Object.values(pick).includes(u.id)); if (un) { pick[cf] = un.id; S9.u[un.id].st = 'map'; S9.u[un.id].h = LAB['Q' + (10 + k)] !== undefined ? LAB['Q' + (10 + k)] : LAB['R' + (12 + k)]; } });
      S9.turn = t; S9.side = 'A'; S9.imp = 1; S9.phase = 'move'; for (const id of ['A076', 'A077', 'A079', 'A080']) { if (DATA.units.find(u => u.id === id).turn === t) { S9.u[id].st = 'arr'; S9.u[id].h = -1; } }
      T.rebuild(S9); S9.log = []; T.axisSpecial(S9); cov('S.MOT'); const done = {}; for (const e of S9.log) { const m = e.m.match(/^(\d+ Mot) sustituye a (.+) \(motor/); if (m) done[m[1]] = m[2]; }
      for (const mot in want) { const w = want[mot]; const got = done[mot]; const gcf = got ? DATA.units.find(u => u.name === got && u.side === 'A').cf : null;
        if (w === null) { if (got) viol('S.MOT', 'T' + t + ' con factores ' + cfs + ': ' + mot + ' sustituye a ' + got + ' y no hay unidad de mayor factor (23.2: queda en reemplazos)'); } else if (gcf !== w) viol('S.MOT', 'T' + t + ' con factores ' + cfs + ': ' + mot + ' sustituye a factor ' + gcf + ' (esperado ' + w + ', 23.1/23.2)'); } } }

  // alcance en bosque/montaña/pantano (14.x, TCM) por tipo de unidad, sin ZC enemigas
  { const woods = H.map((h, i) => i).filter(i => LAND[i] && H[i].t === 1 && NB[i].filter(n => LAND[n] && H[n].t === 0).length >= 2).slice(0, 12);
    for (const kind of ['inf', 'mtn', 'para', 'lw', 'armor', 'mech', 'cav']) for (const sd of ['A', 'S']) { const un = DATA.units.find(u => u.side === sd && u.kind === kind && !u.gb && !u.arty); if (!un) continue;
      for (const w of woods.slice(0, 4)) { const S10 = T.newGame({ seed: 6, scen: 'full', bid: 0 }); for (const i in S10.u) { S10.u[i].st = 'pool'; S10.u[i].h = -1; } const st = NB[w].find(n => LAND[n] && H[n].t === 0); S10.u[un.id].st = 'map'; S10.u[un.id].h = st; S10.side = sd; S10.imp = 1; S10.phase = 'move'; S10.wx = 'C'; T.rebuild(S10); cov('S.REACH');
        const me = new Set(myReach(S10, un.id, occ(S10)).keys()), en = new Set(T.reach(S10, un.id).keys());
        for (const h of en) if (h !== st && !me.has(h)) { viol('S.REACH', un.name + ' (' + kind + ') alcanza ' + hexNm(h) + ' según el motor y no el oráculo (desde ' + hexNm(st) + ', bosque ' + hexNm(w) + ')'); break; }
        for (const h of me) if (h !== st && !en.has(h)) { viol('S.REACH', un.name + ' (' + kind + ') debería alcanzar ' + hexNm(h) + ' (desde ' + hexNm(st) + ')'); break; } } } }
  // invasión anfibia del Eje: no antes de JUL-AGO 1941 (10.6)
  { for (const t of [1, 2]) { const S11 = T.newGame({ seed: 8, scen: 'full', bid: 0 }); for (const i in S11.u) { S11.u[i].st = 'pool'; S11.u[i].h = -1; } const un = DATA.units.find(u => u.side === 'A' && u.kind === 'inf' && u.nat === 'GE'); S11.u[un.id].st = 'map'; S11.u[un.id].h = LAB.DD24; S11.ctrl[LAB.DD24] = 1; S11.turn = t; S11.side = 'A'; S11.imp = 1; S11.phase = 'move'; T.rebuild(S11); cov('S.INV');
      const opts = T.seaOpts ? T.seaOpts(S11, un.id, 'map') : null; if (opts) { const inv = [...opts.values()].includes('inv'); if (t === 1 && inv) viol('S.INV', 'el Eje puede invadir en el turno 1 (10.6: no antes de JUL-AGO 1941)'); if (t === 2 && !inv) viol('S.INV', 'el Eje no puede invadir en el turno 2 desde un puerto propio (10.6)'); } } }

  // guarniciones búlgara y de Varsovia (20.7/20.8): año y distancia exactos
  { const hexAt = (c, d) => H.map((h, i) => i).find(i => LAND[i] && hdist(i, c) === d);
    const cases = [['BB31', 10, 1, 1, false], ['BB31', 11, 5, 1, true], ['BB31', 11, 6, 1, false], ['BB31', 17, 5, 1, true], ['L26', 16, 1, 1, false], ['L26', 17, 2, 1, true], ['L26', 17, 3, 1, false]];
    for (const [c, t, d, _, want] of cases) { const S12 = T.newGame({ seed: 9, scen: 'full', bid: 0 }); for (const i in S12.u) { if (U(i).side === 'S' && U(i).kind !== 'worker') { S12.u[i].st = 'pool'; S12.u[i].h = -1; } }
      const sv = DATA.units.find(u => u.side === 'S' && u.kind === 'inf'); const hx = hexAt(LAB[c], d); S12.u[sv.id].st = 'map'; S12.u[sv.id].h = hx; S12.turn = t; S12.side = 'A'; S12.imp = 1; S12.phase = 'move'; T.rebuild(S12); S12.log = []; T.axisSpecial(S12); cov('S.GARR');
      const got = S12.log.some(e => /^Guarnición (búlgara|de Varsovia)/.test(e.m)); if (got !== want) viol('S.GARR', c + ' turno ' + t + ' soviético a distancia ' + d + ': motor ' + (got ? 'llama' : 'no llama') + ' a la guarnición, el oráculo ' + (want ? 'sí' : 'no') + ' (20.7/20.8)'); } }

  // 11.3: penalización de liderazgo: MF cero para alemanes (no aliados) / todos los soviéticos mientras dura
  { for (const sd of ['A', 'S']) { const S13 = T.newGame({ seed: 3, scen: 'full', bid: 0 }); S13.side = sd; S13.imp = 1; S13.phase = 'move'; S13.wx = 'C'; S13.leaderPen[sd] = 2; T.rebuild(S13); cov('S.LEAD');
      for (const un of DATA.units.filter(u => u.side === sd && ['inf', 'armor', 'mech'].includes(u.kind) && !u.gb).slice(0, 80)) { const id = un.id; if (!S13.u[id] || S13.u[id].st !== 'map') continue; const aff = sd === 'S' || ['GE', 'SS', 'LW'].includes(un.nat), got = T.allow(S13, id); cov('S.LEAD.n');
        if (aff && got !== 0) viol('S.LEAD', un.name + ' conserva MF ' + got + ' con la penalización de liderazgo (11.3)'); if (!aff && got === 0) viol('S.LEAD', un.name + ' (aliado) pierde su MF por la penalización (11.3: no afecta a aliados)'); } } }

  // decisiones del jugador humano (popup/selección): motorización 23.1 y Laponia 20.6
  { const GEI = DATA.units.filter(u => u.side === 'A' && u.nat === 'GE' && u.kind === 'inf' && /Cp$/.test(u.name) && !u.gb && !u.arty);
    const S14 = T.newGame({ seed: 5, scen: 'full', bid: 0, man: { A: 1 } }); for (const i in S14.u) { const un = U(i); if (un.side === 'A' && (un.kind === 'inf' || un.kind === 'mech') && un.nat === 'GE') { S14.u[i].st = 'pool'; S14.u[i].h = -1; } }
    const c4 = GEI.filter(u => u.cf === 4).slice(0, 3); c4.forEach((u, k) => { S14.u[u.id].st = 'map'; S14.u[u.id].h = LAB['R' + (12 + k)]; });
    S14.turn = 14; S14.side = 'A'; S14.imp = 1; S14.phase = 'move'; S14.u.A076.st = 'arr'; S14.u.A076.h = -1; T.rebuild(S14); T.axisSpecial(S14); cov('S.MOTCH');
    const pend = T.arrPending(S14).includes('A076'); if (!pend) viol('S.MOTCH', 'con 3 cuerpos 4-4 elegibles, el humano no puede elegir cuál sustituye el 11.º Motorizado (23.1: «puede sustituir a cualquiera»)');
    else { const hs = T.arrHexes(S14, 'A076'); const want = c4.map(u => S14.u[u.id].h).sort().join(','); if ([...hs].sort().join(',') !== want) viol('S.MOTCH', 'candidatos de motorización ' + hs.map(hexNm) + ' ≠ los 3 cuerpos 4-4'); const pick = c4[1]; T.arrPlace(S14, 'A076', S14.u[pick.id].h);
      if (S14.u[pick.id].st === 'map' || S14.u.A076.st !== 'map' || S14.u.A076.h !== LAB['R13']) viol('S.MOTCH', 'el 11.º Motorizado no sustituye al cuerpo elegido por el jugador (23.1)'); } }
  { const S15 = T.newGame({ seed: 5, scen: 'full', bid: 0, man: { A: 1 } }); S15.turn = 8; S15.side = 'A'; S15.imp = 1; S15.phase = 'move'; S15.ctrl[LAB.C1] = 1; T.rebuild(S15); S15.u.A084.st = 'oob'; cov('S.NORTHCH');
    T.northRein(S15); { const pend = T.arrPending(S15).includes('A084'); if (!pend) viol('S.NORTHCH', 'el humano no puede elegir el hexágono de entrada del 36.º Cuerpo de Montaña en Laponia (20.6: «por cualquier hexágono con ferrocarril del margen septentrional»)'); else { const hs = T.arrHexes(S15, 'A084'); if (!hs.length || hs.some(h => !/^A\d+$/.test(H[h].l) || !RAIL[h].length)) viol('S.NORTHCH', 'candidatos de Laponia inválidos'); } } }
  // 20.9: el jugador humano elige qué Panzerkorps (SS primero) / cuerpos abandonan el frente
  { const mk = () => { const S16 = T.newGame({ seed: 5, scen: 'full', bid: 0, man: { A: 1 } }); S16.turn = 19; S16.side = 'A'; S16.imp = 1; S16.phase = 'move'; for (const i in S16.u) { const un = U(i); if (un.side === 'A' && un.kind === 'armor' && S16.u[i].st === 'map') { S16.u[i].st = 'pool'; S16.u[i].h = -1; } } return S16; };
    const arm = DATA.units.filter(u => u.side === 'A' && u.kind === 'armor' && !u.gb && !u.arty); const ss = arm.filter(u => u.nat === 'SS'), ge = arm.filter(u => u.nat === 'GE');
    if (ss.length >= 2 && ge.length >= 2) { const S16 = mk(); [ss[0], ss[1], ss[2], ge[0], ge[1]].forEach((u, k) => { S16.u[u.id].st = 'map'; S16.u[u.id].h = LAB['R' + (12 + k)]; }); T.rebuild(S16); cov('S.LEAVECH'); T.axisSpecial(S16);
      if (!S16.pendLeave) viol('S.LEAVECH', 'con 3 Panzerkorps SS y 2 del Heer en el mapa, el humano no puede elegir (20.9.2: «de las SS, si es posible»)');
      else if (S16.pendLeave.pool.some(i => U(i).nat !== 'SS')) viol('S.LEAVECH', 'el pool de elección incluye Panzerkorps no SS habiendo 3 SS (20.9.2)');
      const S17 = mk(); [ss[0], ge[0], ge[1], ge[2] || ge[1]].forEach((u, k) => { S17.u[u.id].st = 'map'; S17.u[u.id].h = LAB['R' + (12 + k)]; }); T.rebuild(S17); T.axisSpecial(S17); if (S17.pendLeave) S17.pendDebt = 1;
      if (!S17.pendLeave || S17.u[ss[0].id].st !== 'away') viol('S.LEAVECH', 'con un solo Panzerkorps SS este debe salir obligatoriamente y el jugador elige el otro (20.9.2)');
      else { const pick = S17.pendLeave.pool[S17.pendLeave.pool.length - 1]; T.payDebt(S17, pick); if (process.env.DBGR) console.log('LV', pick, S17.u[pick].st, JSON.stringify(S17.pendLeave), S17.pendDebt); if (S17.u[pick].st !== 'away' || S17.pendLeave || S17.pendDebt) viol('S.LEAVECH', 'elegir el cuerpo no resuelve el abandono (20.9)'); } } }
  // 20.10.1/20.10.2: salida por el margen enemigo (desde 1942), deuda de factores del rival y pérdida si no puede igualarla
  { const mkx = sd => { const S18 = T.newGame({ seed: 7, scen: 'full', bid: 0 }); S18.side = sd; S18.imp = 1; S18.phase = 'move'; S18.wx = 'C'; return S18; };
    const un = sd => DATA.units.find(u => u.side === sd && u.kind === 'inf' && !u.gb && u.cf >= 3);
    for (const sd of ['A', 'S']) for (const turn of [4, 5]) { const u0 = un(sd); const rowEx = {}; H.forEach((h, i) => { if (h.off) return; const L = h.l.replace(/\d+$/, ''); const o = rowEx[L] = rowEx[L] || { a: i, b: i }; if (h.x < H[o.a].x) o.a = i; if (h.x > H[o.b].x) o.b = i; }); const exp = new Set(Object.values(rowEx).map(o => sd === 'A' ? o.b : o.a).filter(i => LAND[i])); if (sd === 'A') for (let i = 0; i < H.length; i++) if (LAND[i] && /^QQ/.test(H[i].l)) exp.add(i); // 20.10.1: margen = último hexágono de cada fila (Eje: este y sur QQ; soviético: oeste)
      const S18 = mkx(sd); S18.turn = turn; for (const i in S18.u) { if (S18.u[i].st === 'map') { S18.u[i].st = 'pool'; S18.u[i].h = -1; } } cov('S.EXIT'); let bad = 0, n = 0;
      for (let h = 0; h < H.length && bad < 3; h++) { if (!LAND[h]) continue; S18.u[u0.id].st = 'map'; S18.u[u0.id].h = h; T.rebuild(S18); const got = T.canExit(S18, u0.id), want = turn >= 5 && exp.has(h); n++; if (got !== want) { bad++; viol('S.EXIT', (sd === 'A' ? 'Eje' : 'Soviético') + ' en ' + hexNm(h) + ' turno ' + turn + ': el motor ' + (got ? 'permite' : 'no permite') + ' salir por el margen enemigo y el oráculo ' + (want ? 'sí' : 'no') + ' (20.10.1: desde 1942)'); } } }
    { const S19 = mkx('A'); S19.turn = 5; for (const i in S19.u) { if (S19.u[i].st === 'map') { S19.u[i].st = 'pool'; S19.u[i].h = -1; } } const u0 = un('A'); const he = H.findIndex(h => h.l === 'B1'); S19.u[u0.id].st = 'map'; S19.u[u0.id].h = he; T.rebuild(S19); S19.debt = { A: 0, S: 0 };
      if (T.canExit(S19, u0.id)) { T.exitEnemy(S19, u0.id); if (S19.debt.S !== u0.cf || S19.u[u0.id].st === 'map') viol('S.EXIT', 'salir por el margen debe sacar la unidad y cargar ' + u0.cf + ' factores al rival (motor: deuda ' + S19.debt.S + ')'); } } }
  // 20.10.1/20.10.2: la deuda se paga en el siguiente turno del rival, antes de colocar refuerzos; si no puede igualarla pierde de inmediato
  { const mk2 = (debt) => { const S20 = T.newGame({ seed: 7, scen: 'full', bid: 0, man: { S: 1 } }); S20.turn = 6; S20.side = 'A'; S20.imp = 2; S20.phase = 'combat'; S20.debt = { A: 0, S: debt }; T.rebuild(S20); return S20; };
    const tot = DATA.units.filter(u => u.side === 'S' && !['hq', 'leader', 'worker', 'partisan', 'para'].includes(u.kind) && !u.gb).reduce((a, u) => a + u.cf, 0);
    cov('S.DEBT'); const Sa = mk2(tot + 5000); T.endCombat(Sa);
    if (!Sa.over || Sa.over.w !== 'A') viol('S.DEBT', 'el soviético no puede igualar ' + (tot + 5000) + ' factores y no pierde de inmediato (20.10.2): S.over=' + JSON.stringify(Sa.over && Sa.over.w));
    const Sb = mk2(4); T.endCombat(Sb); if (Sb.over || Sb.pendDebt !== 4 || Sb.side !== 'S') viol('S.DEBT', 'con deuda 4 el rival debe eliminar ' + 4 + ' factores antes de colocar refuerzos (motor pendDebt=' + Sb.pendDebt + ', side=' + Sb.side + ')');
    else { const pool = T.debtPool(Sb); if (!pool.length) viol('S.DEBT', 'sin unidades elegibles para pagar la deuda'); else { const big = pool.find(i => U(i).cf >= 4); if (big) { T.payDebt(Sb, big); if (Sb.pendDebt !== 0 || S.u && Sb.u[big].st === 'map') viol('S.DEBT', 'pagar con una unidad de cf≥deuda debe saldar la deuda (pendDebt=' + Sb.pendDebt + ')'); } } } }
  // 20.1: RUFM. Se llega por el margen propio con ferrocarril; la unidad que sale del RUFM no tiene transporte ferroviario gratuito
  { const rowEx = {}; H.forEach((h, i) => { if (h.off) return; const L = h.l.replace(/\d+$/, ''); const o = rowEx[L] = rowEx[L] || { a: i, b: i }; if (h.x < H[o.a].x) o.a = i; if (h.x > H[o.b].x) o.b = i; });
    for (const sd of ['A', 'S']) { const own = new Set(Object.values(rowEx).map(o => sd === 'A' ? o.a : o.b).filter(i => LAND[i])); if (sd === 'S') for (let i = 0; i < H.length; i++) if (LAND[i] && /^QQ\d+$/.test(H[i].l)) own.add(i);
      const S21 = T.newGame({ seed: 7, scen: 'full', bid: 0 }); S21.side = sd; S21.imp = 1; S21.phase = 'move'; S21.turn = 6; S21.wx = 'C'; for (const i in S21.u) { if (S21.u[i].st === 'map') { S21.u[i].st = 'pool'; S21.u[i].h = -1; } }
      const u0 = DATA.units.find(u => u.side === sd && u.kind === 'inf' && !u.gb && u.cf >= 3); cov('S.RUFM'); let bad = 0;
      for (let h = 0; h < H.length && bad < 3; h++) { if (!LAND[h]) continue; S21.u[u0.id].st = 'map'; S21.u[u0.id].h = h; S21.u[u0.id].arrT = 0; S21.u[u0.id].mv = 0; S21.u[u0.id].rail = 0; T.rebuild(S21); const got = T.canRufm(S21, u0.id), want = own.has(h) && RAIL[h].length > 0;
        if (got !== want) { bad++; viol('S.RUFM', (sd === 'A' ? 'Eje' : 'Soviético') + ' en ' + hexNm(h) + ': el motor ' + (got ? 'permite' : 'no permite') + ' pasar al RUFM por ferrocarril y el oráculo ' + (want ? 'sí' : 'no') + ' (20.1.1)'); } }
      S21.u[u0.id].st = 'rufm'; S21.u[u0.id].h = -1; T.rebuild(S21); const hx = T.rufmHexes(S21, u0.id); if (!hx.length) viol('S.RUFM', 'desde el RUFM no hay hexágonos de entrada (20.1.2)'); else { T.fromRufm(S21, u0.id, hx[0]); const q = S21.u[u0.id]; if (q.st !== 'map' || q.free || q.mv) viol('S.RUFM', 'la unidad que sale del RUFM no debe tener ferrocarril gratuito (20.1.2): free=' + q.free + ' mv=' + q.mv); } } }
  // 16.2/16.3: VA del primer impulso: no ataca en el segundo; si hay enemigos adyacentes y nadie más los ataca, se rinde tras el movimiento
  { const pickHex = () => { for (let h = Math.floor(H.length / 2); h < H.length; h++) { if (!LAND[h] || H[h].t === 2 || H[h].city) continue; const nb = NB[h].filter(n => LAND[n] && adj(h, n) && !H[n].city); for (const e of nb) { const others = NB[e].filter(n => n !== h && LAND[n] && adj(e, n) && !NB[n].includes(h) && n !== h && !H[n].city); if (others.length) return [h, e, others[0]]; } } return null; };
    const trio = pickHex(); const inf = sd => DATA.units.filter(u => u.side === sd && u.kind === 'inf' && !u.gb && u.cf >= 3);
    if (trio) { const [x, e, o] = trio; cov('S.VA16');
      for (const helper of [false, true]) { const S22 = T.newGame({ seed: 7, scen: 'full', bid: 0 }); S22.turn = 6; S22.side = 'A'; S22.imp = 2; S22.phase = 'move'; S22.wx = 'C'; for (const i in S22.u) { if (S22.u[i].st === 'map') { S22.u[i].st = 'pool'; S22.u[i].h = -1; } }
        const [va, hp] = inf('A'); const sv = inf('S')[0]; S22.u[va.id].st = 'map'; S22.u[va.id].h = x; S22.u[va.id].va2 = 1; S22.u[sv.id].st = 'map'; S22.u[sv.id].h = e; if (helper) { S22.u[hp.id].st = 'map'; S22.u[hp.id].h = o; } T.rebuild(S22);
        if (T.canAttackUnit(S22, va.id)) viol('S.VA16', 'una unidad que hizo VA en el primer impulso puede atacar en el segundo (16.2)');
        T.endMove(S22); const alive = S22.u[va.id].st === 'map';
        if (helper && !alive) viol('S.VA16', 'la VA del primer impulso se rinde aunque otra unidad ataca a los adyacentes (16.3)'); if (!helper && alive) viol('S.VA16', 'la VA del primer impulso con enemigos adyacentes y sin otra unidad que ataque no se rinde tras el movimiento (16.3)'); } } }
  // 19.2: la ZC de un partisano impide la conversión ferroviaria del Eje en su hexágono (y el soviético no convierte a ancho alemán)
  { let path = null; const isC = h => H[h].city >= 1 || H[h].junc; for (let c = 0; c < H.length && !path; c++) { if (!LAND[c] || !isC(c) || !RAIL[c].length) continue; for (const n1 of RAIL[c]) { if (isC(n1)) continue; for (const n2 of RAIL[n1]) { if (n2 === c || isC(n2) || !LAND[n2]) continue; for (const n3 of RAIL[n2]) { if (n3 !== n1 && n3 !== c && isC(n3) && LAND[n3] && !NB[c].includes(n3)) { path = [c, n1, n2, n3]; break; } } if (path) break; } if (path) break; } }
    if (path) { cov('S.PART2'); for (const withP of [false, true]) { const S23 = T.newGame({ seed: 7, scen: 'full', bid: 0 }); S23.turn = 6; S23.side = 'A'; S23.imp = 2; for (const i in S23.u) { if (S23.u[i].st === 'map') { S23.u[i].st = 'pool'; S23.u[i].h = -1; } }
        path.forEach(h => { S23.ctrl[h] = 1; S23.axr[h] = 0; }); path.slice(0, 1).concat(path.slice(3)).forEach(h => { S23.axr[h] = 1; });
        if (withP) { const pt = DATA.units.find(u => u.kind === 'partisan'); S23.u[pt.id].st = 'map'; S23.u[pt.id].h = path[1]; S23.u[pt.id].pent = 1; } T.rebuild(S23); T.railConvert(S23, 'A');
        const conv = S23.axr[path[2]] === 1, convP = S23.axr[path[1]] === 1;
        if (!withP && (!conv || !convP)) viol('S.PART2', 'ferrocarril limpio entre dos ciudades del Eje sin convertir (9.4.3): ' + path.map(hexNm).join('-') + ' conv ' + convP + '/' + conv);
        if (withP && convP) viol('S.PART2', 'el hexágono con partisanos (' + hexNm(path[1]) + ') se convierte pese a su ZC (19.2)'); } } }
  // 8.5 Kerch: ZC no cruza el estrecho; el ataque a través es voluntario (no forzado) y es posible; el suministro lo atraviesa; el movimiento se detiene al cruzar
  { const a = LAB.KK19, b = LAB.KK20; const S24 = T.newGame({ seed: 7, scen: 'full', bid: 0 }); S24.turn = 6; S24.side = 'A'; S24.imp = 1; S24.phase = 'move'; S24.wx = 'C'; for (const i in S24.u) { if (S24.u[i].st === 'map') { S24.u[i].st = 'pool'; S24.u[i].h = -1; } }
    const ia = DATA.units.find(u => u.side === 'A' && u.kind === 'inf' && !u.gb && u.cf >= 3), is = DATA.units.find(u => u.side === 'S' && u.kind === 'inf' && !u.gb); S24.u[ia.id].st = 'map'; S24.u[ia.id].h = a; S24.u[is.id].st = 'map'; S24.u[is.id].h = b; T.rebuild(S24); cov('S.KERCH');
    if (!NB[a].includes(b) || !adj(a, b)) viol('S.KERCH', 'KK19 y KK20 deben ser adyacentes a través del estrecho (8.5)');
    const pf = T.pendingForced(S24); if (pf.includes(ia.id)) viol('S.KERCH', 'una unidad al otro lado del estrecho queda en ZC y se ve obligada a atacar (8.5.2: las ZC no cruzan; ataques voluntarios)');
    if (!T.canAttackUnit(S24, ia.id) || !T.preview(S24, [ia.id], [b], 0).ok) viol('S.KERCH', 'no se puede atacar voluntariamente a través del estrecho de Kerch (8.5.2)');
    S24.side = 'A'; const zc = T.zocOf ? T.zocOf(S24, 'S') : null; if (zc && zc[a]) viol('S.KERCH', 'la ZC soviética cruza el estrecho (8.5.2)'); }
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
  PEN.A = null; PEN.S = null; CUR = { g, step: 0, seed }; flowReset(); prevSurr.FN = 0; prevSurr.RM = 0; prevT.turn = null; prevT.wdrm = null;
  const S = T.newGame({ seed, scen, o: undefined, bid: 0 }); S.__hqzoc = true; MAIN = S;
  let n = 0; while (!S.over && n++ < 160) { const sd = S.side; const lv = sd === (g % 2 ? 'S' : 'A') ? level : (level === 'hard' ? 'medium' : level); AI.playTurn(S, { level: lv, W: lv === 'hard' ? WT : AI.defaultW }); }
  return S;
}

// ============================================================ LÍMITES (lo que este oráculo NO verifica o verifica solo parcialmente) — se imprimen en cada informe
const LIMITS = [
  'DATOS-MAPA: mar/lago/tierra (t==4) y ríos (rv, rivx) contrastados contra map.jpg con audit/map_check.py (1378 hexágonos; corregidos 17 hexágonos de mar bajo paneles, 4 lagos, 18 rv falsos, 49 rivx sin río; añadidos 2 ríos de borde). Terreno por color (21 bosque, 103 montaña, 82 pantano): corregidos S20/S21 (pantano del Pripet, eran bosque) y 7 hexágonos de los Cárpatos (K33,P30,P33,X28,X33,Y29,Y33, eran llano); resto de desajustes son borde de mapa/mar. Ciudades solo visualmente; ferrocarril (rail): superpuesto sobre map.jpg y revisado visualmente en el centro y el sur-este (las líneas siguen las vías dibujadas; no hay prueba automática por píxeles porque las vías son curvas); lados prohibidos (PROH) transcritos a mano, sin verificar contra la imagen.',
  'REGIÓN: «en Rusia» (17.3), fronteras de Hungría/Rumanía/Bulgaria/Finlandia (5.5, 24.x) se toman de data.json/motor (T.isAxisSide, D.ctry, T.finSet): no se recalculan.',
  'BULGARIA: S.bgOpen (20.7, llegada de la guarnición búlgara a Bucarest) es estado del motor; no se verifica su activación.',
  'COMBATE FORZADO: los ataques de T.autoForced (16.3/12.3) SÍ pasan por el gancho de ataque (ATT.forced, auditados factores/resultado/retirada); NO se audita la decisión del motor entre rendir o atacar con otras unidades al agruparlas, solo que el ataque resultante sea legal.',
  'EFECTOS DE COMBATE: se verifican bajas por resultado (AE/A1/AR/C/EX/D1/DR/DE/DS), distancia de retirada ≤2, no ZC, no agua, bosque (14.2), apilamiento y que una unidad solo se elimine en la retirada si no había ruta válida (RET.elim, 13.4/13.5); NO qué unidad concreta elige el propietario como baja (13.3: cualquiera, la regla no impone restricción), ni el hexágono concreto de retirada entre los válidos.',
  'ARTILLERÍA (26.5) y opciones/variantes (cap. 26–28): ninguna auditada (se corre sin opciones). Las comprobaciones de movimiento/ferrocarril se desactivan si hay S.opts.o.',
  'TRANSPORTE MARÍTIMO: auditados dado/límite/puertos/zonas/invasiones (10.1–10.7); NO la corrección de las rutas puerto→puerto concretas ni la regla 13.8 (combate tras invasión) ni el estrecho de Kerch al atacar.',
  'REFUERZOS/REEMPLAZOS/MOTORIZACIÓN: auditados turno/impulso de llegada (20), hexágono de entrada: ciudad o margen oriental/occidental/meridional y Laponia (20.2–20.6), reemplazos del Eje (21.1–21.6: cantidades exactas con reserva completa, turnos, impulso, aliados, Italia 21.5) y soviéticos (22.1–22.8), motorización (23.1/23.2), guarniciones búlgara y de Varsovia (20.7/20.8) y abandono del frente (20.9). NO auditados (apilamiento SÍ auditado al llegar): la posición de llegada de refuerzos que se mueven por ferrocarril en el mismo impulso (se ve solo la final), restricción del 2.º impulso en ZC (20.3), RUFM (20.1) y embolsamientos fuera del mapa (20.10). La elección del cuerpo sustituido en la motorización (23.1) y del hexágono de Laponia (20.6) ya es del jugador humano (S.MOTCH, S.NORTHCH); la de los Panzerkorps/cuerpos que abandonan el frente (20.9) la sigue haciendo el motor: pendiente de implementar como decisión del jugador.',
  'PARACAIDISTAS Y PARTISANOS: auditados lanzamiento (18.1, 18.3), colocación/retirada (19.1, 19.3), ZC solo en su hexágono (19.2: movimiento, ferrocarril, control, suministro, conversión S.PART2) y 19.4 (vuelven todos los ya entrados); NO la elección concreta del hexágono de recolocación (aleatoria del motor, solo legalidad).',
  'VICTORIA: Berlín/Moscú+Stalin/desenlace repentino/duración de escenarios y puntuación PV 27.1.2 (VIC.PV) y 25.1.1(3)/25.1.2(2) vía deuda 20.10.2 (S.EXIT, S.DEBT) auditados; PV extra de «Estalla la tormenta» (Stavka/Stalin/CG/Hitler) recalculados por eliminaciones observadas; NO la línea inicial (conjunto west de data.json, no recalculado de la hoja de escenario).',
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
