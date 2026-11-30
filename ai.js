/* IA para The Russian Campaign: heurística con pesos aprendibles (autojuego + aprendizaje entre partidas) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.TRCAI = factory(root.TRC);
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';
  const AI = {};
  const KEYS = ['goal', 'coh', 'terr', 'contact', 'risk', 'sup', 'city', 'loss', 'edge', 'rail', 'agg'];
  AI.KEYS = KEYS;
  AI.defaultW = { A: { goal: 1.2, coh: 0.5, terr: 0.4, contact: 0.9, risk: 0.5, sup: 2.5, city: 1.2, loss: 0.9, edge: 0.3, rail: 0.5, agg: 0.2 },
    S: { goal: 0.5, coh: 0.6, terr: 0.9, contact: 0.5, risk: 1.0, sup: 2.5, city: 1.8, loss: 0.8, edge: 0.3, rail: 0.5, agg: 0 } };
  AI.scenW = {"estalla": {"A": {"goal": 46.076197834285324, "coh": 0.20420842927084187, "terr": 0.07831752487193341, "contact": 0.09627192132906993, "risk": 1.3026680296428583, "sup": 0.390291430174481, "city": 0.141259157570308, "loss": 0.13772811460561205, "edge": 0.0912841336483867, "rail": 0.06086239993306043, "agg": -2.6064501126790347}}, "bag": {"S": {"goal": 5.185390301363192, "coh": 2.002627156695836, "terr": 0.2682169734861685, "contact": 0.09729544960677948, "risk": 0.3303954960112179, "sup": 1.0051332420143826, "city": 7.4686469995594695, "loss": 0.2335191839723217, "edge": 0.05412714501115601, "rail": 0.062313545372206416, "agg": -0.5126584888490785}}, "barb": {"A": {"goal": 7.182429092473992, "coh": 0.05772055103909224, "terr": 0.06024465609202161, "contact": 0.1343811112180513, "risk": 0.40089076558455655, "sup": 0.13439685615015162, "city": 0.15606067495663142, "loss": 0.1019369266498702, "edge": 0.07631536028821637, "rail": 0.08907261326916154, "agg": -3.262990724100467}}}; // pesos aprendidos por autoentrenamiento para escenarios concretos
  AI.levels = {
    easy: { pairs: 0, sea: 0, noise: 2.8, skip: 0.45, thr: 1.2, air: 0.4, rail: 0.4, learn: false },
    medium: { noise: 0.8, skip: 0.08, thr: 0.35, air: 0.8, rail: 0.8 },
    hard: { noise: 0.3, skip: 0, thr: 0.0, air: 1, rail: 1 }
  };
  const U = id => T.U(id);
  const exempt = u => u.kind === 'hq' || u.kind === 'leader' || u.kind === 'worker' || u.kind === 'partisan';
  let RING = null;
  function rings() {
    if (RING) return RING; RING = new Array(T.N);
    for (let h = 0; h < T.N; h++) {
      const seen = new Map([[h, 0]]); let fr = [h]; const r = [[h]];
      for (let d = 1; d <= 4; d++) { const nx = []; for (const x of fr) for (const n of T.NB[x]) if (!seen.has(n)) { seen.set(n, d); nx.push(n); } r.push(nx); fr = nx; }
      RING[h] = r;
    }
    return RING;
  }
  const VAL = { 2: 3, 1: 1.2 };
  let SDSET = null; // ciudades-objetivo del próximo desenlace repentino (25.2): el Eje necesita tomar al menos una para negar la victoria soviética
  function sdSet(S) { const t = S.turn, nx = [5, 11, 17, 23].find(x => x >= t); const y = nx ? T.turnYear(nx) : 0; const k = y + ':' + t; if (!SDSET || SDSET.k !== k) { const o = new Set(); (T.OBJ[y] || []).forEach(l => o.add(T.hexOf(l))); SDSET = { k, o }; } return SDSET.o; }
  function cityVal(h) { const l = T.hexLabel(h); if (l === 'R9') return 5; if (l === 'E10' || l === 'W19' || l === 'II7') return 3.5; return (T.CITY[h] === 2 ? 3 : T.CITY[h] === 1 ? 1.2 : 0) + (T.OIL[h] ? 3 : 0); }
  function goalField(S, sd) {
    // BFS multi-fuente desde objetivos (ciudades/petróleo del enemigo si atacamos, propias si defendemos)
    const g = new Float32Array(T.N).fill(999); let fr = [];
    const my = sd === 'A' ? 1 : 2;
    for (let h = 0; h < T.N; h++) {
      let v = cityVal(h); if (!v) continue;
      if (sd === 'A' && sdSet(S).has(h)) v += 2.5; // 25.2: objetivos del desenlace repentino
      if (S.ctrl[h] !== my) { // objetivo ofensivo
        if (sd === 'A' && T.numOf(h) > 30) continue; // no ir hacia Alemania
        const off = (6 - v) * 1.2; if (off < g[h]) { g[h] = off; fr.push(h); }
      }
    }
    if (sd === 'S') { // Berlín y objetivos aliados lejanos son atractores débiles; cuando estemos fuertes
      for (const l of ['E31', 'BB31', 'L26']) { const h = T.hexOf(l); g[h] = Math.min(g[h], 2 + (S.turn < 12 ? 14 : 0)); fr.push(h); }
      if (!S.surr.RM && S.turn >= 12) { const h = T.hexOf('BB31'); g[h] = -4; fr.push(h); } // la rendición de Rumanía (BB31) evita la muerte súbita del Eje de 1945
    }
    // Dijkstra aproximado por capas con costos
    const q = fr.slice().sort((a, b) => g[a] - g[b]); const done = new Uint8Array(T.N);
    const heap = q; let guard = 0;
    while (heap.length && guard++ < 40000) {
      let bi = 0; // extraer mínimo (lista pequeña pero crece; usar búsqueda lineal acotada)
      for (let i = 1; i < heap.length && i < 60; i++) if (g[heap[i]] < g[heap[bi]]) bi = i;
      const h = heap.splice(bi, 1)[0]; if (done[h]) continue; done[h] = 1;
      for (const n of T.NB[h]) { if (!T.LAND[n]) continue; const c = g[h] + (T.D.hexes[n].t === 1 || T.D.hexes[n].t === 3 ? 1.4 : T.D.hexes[n].t === 2 ? 1.8 : 1); if (c < g[n]) { g[n] = c; heap.push(n); } }
    }
    return g;
  }
  function supplyField(S, sd) { // distancia exacta a una fuente de suministro (17.2): las líneas no atraviesan ZC enemigas ni ciudades enemigas
    const d = new Int16Array(T.N).fill(99); let fr = []; const my = sd === 'A' ? 1 : 2;
    for (let h = 0; h < T.N; h++) { if (!T.LAND[h]) continue; if (T.isSource(S, sd, h)) { d[h] = 0; fr.push(h); } }
    const ez = T.zoc(S, T.other(sd));
    while (fr.length) { const nx = []; for (const h of fr) { if (ez[h] && d[h] > 0) continue; for (const n of T.NB[h]) { if (d[n] !== 99 || !T.LAND[n]) continue; if (S._occ[n].length && T.enemyAt(S, n, sd)) continue; if (T.CITY[n] >= 1 && S.ctrl[n] !== my) continue; d[n] = d[h] + 1; nx.push(n); } } fr = nx; }
    return d;
  }
  function powerMap(S, sd) { // potencial ofensivo del enemigo hacia cada hex
    const en = T.other(sd), p = new Float32Array(T.N), R = rings();
    for (const id in S.u) {
      const q = S.u[id], u = U(id); if (q.st !== 'map' || u.side !== en || exempt(u)) continue;
      const reach = u.kind === 'armor' || u.kind === 'mech' || u.kind === 'cav' ? 3 : 2; const f = u.cf;
      for (let d = 0; d <= reach + 1; d++) { const w = d <= 1 ? 1 : d === 2 ? 0.7 : d === 3 ? 0.45 : 0.25; for (const h of R[q.h][d] || []) p[h] += f * w; }
    }
    return p;
  }
  function stackCf(S, h, extraCf) { let s = extraCf || 0; for (const id of S._occ[h]) { const u = U(id); if (!exempt(u)) s += u.cf; } return s; }
  function defMult(h) { return (T.D.hexes[h].t === 2 || T.CITY[h] === 2) ? 2 : 1; }
  function friendsAdj(S, h, sd) { let n = 0; for (const x of T.NB[h]) for (const id of S._occ[x]) { const u = U(id); if (u.side === sd && !exempt(u)) n++; } return n; }

  // urgencia de escenario: el bando que va perdiendo según la condición de victoria juega más ofensivo (equilibra los bandos en todos los niveles)
  function urgency(S, sd) {
    const scn = T.scenOf(S); if (!scn || !scn.t1) return 0; const left = Math.max(1, scn.t1 - S.turn + 1); let u = 0;
    const v = T.vp(S);
    if (v && scn.vp !== undefined) { const need = scn.vp - v.net; u = sd === 'A' ? need / (2 * left + 2) : (-need + 1) / (2 * left + 2); }
    else if (sd === 'S' && (S.opts.scen || 'full') !== 'full') u = 0.5 + (S.turn - scn.t0) / Math.max(1, scn.t1 - scn.t0 + 1);
    return Math.max(0, Math.min(2, u));
  }
  function adapt(S, sd, W, lv) { const k = lv && lv.noise > 2 ? 0.5 : 1, u = urgency(S, sd) * k; if (!u) return W; return Object.assign({}, W, { goal: W.goal * (1 + (AI.URG || 3.5) * u), agg: (W.agg || 0) + (AI.AGG || 0.8) * u }); }
  // Estilo de partida: cada partida la IA muestrea un "carácter" alrededor de los pesos aprendidos (autoaprendizaje por ES entre partidas ajusta el centro)
  function styled(S, sd, w, cfg) {
    const amp = cfg.level === 'hard' ? (AI.STY_H === undefined ? 0.18 : AI.STY_H) : cfg.level === 'medium' ? 0.3 : 0.4; if (!amp || AI.NOSTY) return w;
    S.sty = S.sty || {}; if (!S.sty[sd]) { const o = {}; for (const k of KEYS) o[k] = T.rnd(S) - 0.5; S.sty[sd] = o; }
    const o = Object.assign({}, w); for (const k of KEYS) { const v = o[k] === undefined ? 0 : o[k]; o[k] = k === 'agg' ? v + S.sty[sd][k] * amp * 1.5 : v * (1 + S.sty[sd][k] * 2 * amp); } return o;
  }
  function baseW(S, sd, cfg) { return styled(S, sd, baseW0(S, sd, cfg), cfg); }
  function baseW0(S, sd, cfg) { const w = cfg.W[sd] || AI.defaultW[sd]; if (AI.NOSCEN) return w; const sk = (S.opts && S.opts.scen) || 'full'; const oh = cfg.level === 'hard' && AI.scenWH && AI.scenWH[sk]; if (oh && oh[sd]) return Object.assign({}, w, oh[sd]); const o = AI.scenW[sk]; return o && o[sd] ? Object.assign({}, w, o[sd]) : w; }
  AI.scenWH = {"full": {"S": {"goal": 0.7101439888214229, "coh": 0.12902741595641598, "terr": 0.5223522435775839, "contact": 0.49602739708732063, "risk": 1.9911625271209465, "sup": 1.07867679581387, "city": 3.1306386986516577, "loss": 1.4767389015636574, "edge": 0.4411820863171686, "rail": 0.6021002869070038, "agg": -0.9722987019224091}}}; // pesos específicos del nivel Difícil por escenario y bando

  // ------------------------------------------------------------ perfil del jugador rival (estilo de juego observado)
  const PREF = 4; // ataques por turno de referencia
  const regKey = h => { const x = T.D.hexes[h]; return Math.floor(x.x / 90) * 100 + Math.floor(x.y / 90); };
  AI.profNew = side => ({ side, games: 0, turns: 0, att: 0, heat: {}, reg: {}, gl: [0, 0], _k: '' });
  AI.profDecay = (P, f) => { f = f || 0.9; P.games++; P.turns *= f; P.att *= f; P.gl = [P.gl[0] * f, P.gl[1] * f]; for (const k in P.heat) { P.heat[k] *= f; if (P.heat[k] < 0.05) delete P.heat[k]; } for (const k in P.reg) { P.reg[k] = [P.reg[k][0] * f, P.reg[k][1] * f]; } P._k = ''; };
  AI.observeAttack = (P, S, atk, hs) => { if (!P) return; P.att++; for (const h of hs) P.heat[h] = (P.heat[h] || 0) + 1; };
  AI.observeTurn = (P, S) => { // antes de jugar el rival de P: mira cómo ha dejado sus líneas
    if (!P) return; const k = S.turn + ':' + S.side; if (P._k === k) return; P._k = k; P.turns++;
    for (const id in S.u) { const q = S.u[id], u = U(id); if (q.st !== 'map' || u.side !== P.side || exempt(u)) continue; }
    for (let h = 0; h < T.N; h++) { if (!S._occ[h].length || !T.LAND[h]) continue; let d = 0, mine = false; for (const x of S._occ[h]) { const u = U(x); if (u.side !== P.side) { mine = false; d = -1; break; } mine = true; if (!exempt(u)) d += u.cf; }
      if (d < 0 || !mine) continue; if (!T.NB[h].some(n => S._occ[n].length && T.enemyAt(S, n, P.side))) continue; d *= defMult(h); const key = regKey(h), r = P.reg[key] || (P.reg[key] = [0, 0]); r[0]++; r[1] += d; P.gl[0]++; P.gl[1] += d; }
  };
  function profDerive(P, sd) {
    if (!P || AI.NOPROF || P.side === sd || P.turns < 3) return null;
    const conf = Math.min(1, P.turns / 14), rate = P.att / Math.max(1, P.turns), rateN = Math.max(-0.6, Math.min(1, rate / PREF - 1));
    const hm = new Float32Array(T.N), R = rings(); let mx = 0;
    for (const k in P.heat) { const h = +k, v = P.heat[k]; for (let d = 0; d <= 2; d++) for (const n of R[h][d] || []) hm[n] += v * (d === 0 ? 1 : d === 1 ? 0.5 : 0.2); }
    for (let h = 0; h < T.N; h++) if (hm[h] > mx) mx = hm[h]; if (mx > 0) for (let h = 0; h < T.N; h++) hm[h] /= mx;
    return { conf, rate, rateN, hm, mul: 1 + (AI.PFM || 0.35) * conf * Math.max(0, rateN) - 0.15 * conf * Math.max(0, -rateN), heat: (AI.PFH || 3) * conf, gAvg: P.gl[0] > 5 ? P.gl[1] / P.gl[0] : 0, reg: P.reg };
  }
  function profThin(f, h) { const r = f.reg[regKey(h)]; if (!r || r[0] < 3 || !f.gAvg) return 0; return f.conf * Math.max(-3, Math.min(3, (f.gAvg - r[1] / r[0]) * 0.6)); }
  function ctx(S, sd, cfg) {
    const R = rings();
    const c = { sd, cfg, g: goalField(S, sd), sup: supplyField(S, sd), pow: powerMap(S, sd), W: adapt(S, sd, baseW(S, sd, cfg), cfg.lv), rng: () => T.rnd(S) };
    c.u = urgency(S, sd) * (cfg.lv && cfg.lv.noise > 2 ? 0.5 : 1);
    c.pf = profDerive(cfg.prof, sd); if (c.pf) { const f = c.pf, p = c.pow; for (let h = 0; h < T.N; h++) p[h] = p[h] * f.mul + f.hm[h] * f.heat; if (f.rateN < 0) c.W = Object.assign({}, c.W, { agg: (c.W.agg || 0) + 0.5 * f.conf * -f.rateN }); }
    if (sd === 'S') { const m = T.hexOf('R9'); let th = 0; for (let h = 0; h < T.N; h++) if (T.LAND[h] && S._occ[h].length && T.dist(h, m) <= 7) for (const x of S._occ[h]) { const u = U(x); if (u.side === 'A' && !exempt(u)) th += u.cf; } c.cap = { h: m, th }; }
    return c;
  }
  // 3.7: en el primer impulso de la partida cada unidad del Eje solo puede atacar su distrito; no conviene terminar el movimiento junto a otros enemigos
  function t1Bad(S, u, h) {
    if (S.side !== 'A' || S.imp !== 1 || S.turn !== (S.f0 === 0 ? 0 : 1) || !(T.setup41 && T.setup41(S))) return false;
    const tag = u.start, want = tag === 'N' ? 'B' : tag === 'C' ? 'W' : tag === 'S' ? 'K' : null;
    for (const n of T.NB[h]) if (S._occ[n].length && T.enemyAt(S, n, 'A')) { const d = T.mdOf(n); if (want ? d !== want : tag === 'R' ? (d !== 'K' && d !== 'O') : false) return true; }
    return false;
  }
  function scoreDest(S, c, id, h, mode) {
    const u = U(id), W = c.W, sd = c.sd, q = S.u[id], cur = q.h, Rg = S.wx === 'N' ? 4 : 8;
    let s = 0; if (t1Bad(S, u, h)) s -= 60;
    const g0 = c.g[cur], g1 = c.g[h];
    if (g0 < 900 && g1 < 900) s += W.goal * (g0 - g1) * (u.kind === 'inf' && sd === 'A' ? 0.9 : 1);
    s += W.coh * Math.min(4, friendsAdj(S, h, sd)) + (S._occ[h].length && !U(S._occ[h][0]).side !== sd ? 0.3 : 0);
    // contacto
    const adjE = []; for (const n of T.NB[h]) if (S._occ[n].length && T.enemyAt(S, n, sd)) adjE.push(n);
    const mine = stackCf(S, h, u.cf) + 0; const myDef = mine * defMult(h);
    if (adjE.length) {
      let minD = 99, sumD = 0; for (const n of adjE) { let dd = 0; for (const x of S._occ[n]) dd += U(x).cf * defMult(n); sumD += dd; if (dd < minD) minD = dd; }
      const ratio = (mine + friendsAdj(S, h, sd) * 2.5) / (Math.max(1, minD));
      { let fcf = 0; const seen = new Set(); for (const x of T.NB[h]) for (const id2 of S._occ[x]) if (!seen.has(id2) && U(id2).side === sd && !exempt(U(id2)) && id2 !== id) { seen.add(id2); fcf += U(id2).cf; } if ((mine + fcf) * 6 < sumD * 0.95) s -= 40; } // ataque inviable (peor que 1:6): la unidad se rendiría al acabar el movimiento
      s += W.contact * Math.max(-2, Math.min(2.5, Math.log2(ratio + 0.05)));
    }
    // terreno defensivo si hay amenaza
    const th = c.pow[h];
    if (th > 0) s += W.terr * (defMult(h) - 1) * Math.min(1, th / 6) * 2 + (T.D.hexes[h].t === 1 ? 0.2 : 0) + (th > 0 && adjE.length && ([...T.NB[h]].some(n => T.acrossRiver(n, h))) ? 0.3 * W.terr : 0);
    // riesgo
    const r = th / (myDef + 0.5); s -= W.risk * Math.max(0, r - 0.9) * Math.min(3, 1 + mine / 8) * (1 - 0.5 * Math.min(1, c.u || 0));
    if (c.u && adjE.length) s += (AI.ASL || 1.5) * c.u * Math.min(3, friendsAdj(S, h, sd) * 0.5 + mine / 6); // asalto: concentrar fuerzas junto al enemigo cuando hay que atacar
    // suministro
    const sd1 = c.sup[h]; if (sd1 > Rg - 1) s -= W.sup * (sd1 - (Rg - 1)) * 2.5; else if (sd1 > Rg - 3) s -= W.sup * 0.3;
    // ciudades
    const cv = cityVal(h); if (cv) { const mineCtl = S.ctrl[h] === (sd === 'A' ? 1 : 2); s += W.city * cv * (mineCtl ? (th > 2 ? 0.6 : 0.2) : 1.0); }
    if (c.cap && c.cap.th > 0) { const dm = T.dist(h, c.cap.h), cw = W.capital === undefined ? 1.5 : W.capital; if (dm <= 2) s += cw * Math.min(6, c.cap.th / 6) * (3 - dm) * Math.min(1.5, u.cf / 4 + 0.3) / 3; } // defensa de la capital (R9): muerte súbita
    if (mode === 'rail') s -= W.rail * 0.3;
    // evitar apilar demasiado
    if (S._occ[h].filter(x => !exempt(U(x))).length >= 2) s -= 0.3;
    // lejos del frente = ocioso
    return s + (c.cfg.lv.noise ? (c.rng() - 0.5) * 2 * c.cfg.lv.noise : 0);
  }
  function hqScore(S, c, id, h) {
    const sd = c.sd; let sx = 0, sy = 0, n = 0;
    for (const o in S.u) { const q = S.u[o], u = U(o); if (q.st !== 'map' || u.side !== sd || exempt(u)) continue; if (u.kind === 'hq') continue; if (c.sup[q.h] > 6) continue; const ne = T.nearestEnemy(S, q.h, sd); if (ne <= 3) { sx += q.h; n++; } }
    let t = 0; if (n) { /* distancia media a unidades de frente */ let tot = 0; for (const o in S.u) { const q = S.u[o], u = U(o); if (q.st !== 'map' || u.side !== sd || exempt(u)) continue; if (T.nearestEnemy(S, q.h, sd) <= 3) tot += T.dist(h, q.h); } t = -tot / Math.max(1, n) * 0.5; }
    const ne = T.nearestEnemy(S, h, sd); if (ne < 3) t -= (3 - ne) * 2;
    if (c.sup[h] > 5) t -= 3;
    return t;
  }
  function planAssault(S, c, ids, done) { // elige objetivos enemigos con buena relación de fuerzas alcanzable y concentra allí unidades
    const sd = c.sd, tg = new Map();
    for (let h = 0; h < T.N; h++) { if (!S._occ[h].length || !T.enemyAt(S, h, sd)) continue; let d = 0; for (const x of S._occ[h]) { const u = U(x); if (!exempt(u)) d += u.cf; } if (!d) continue; tg.set(h, d * defMult(h)); }
    const rch = new Map(); for (const id of ids) { const u = U(id); if (exempt(u) || S.u[id].st !== 'map') continue; rch.set(id, T.reach(S, id)); }
    const thin = h => c.pf ? profThin(c.pf, h) : 0; const order = [...tg.keys()].sort((a, b) => (tg.get(a) - cityVal(a) * 2 - thin(a)) - (tg.get(b) - cityVal(b) * 2 - thin(b)));
    let used = 0;
    for (const h of order) { if (used >= 6) break; const D = tg.get(h); const nbs = T.NB[h].filter(n => T.LAND[n] && !S._occ[n].some(x => U(x).side !== sd));
      if (!nbs.length) continue;
      const cand = []; for (const [id, rw] of rch) { if (done.has(id) || S.u[id].st !== 'map') continue; if (T.dist(S.u[id].h, h) > 6) continue; let hit = null; for (const n of nbs) { const e = rw.get(n); if (e && !e.noEnd) { hit = n; break; } } if (S.u[id].h !== undefined && nbs.includes(S.u[id].h)) hit = S.u[id].h; if (hit !== null) cand.push({ id, n: hit, cf: U(id).cf }); }
      cand.sort((a, b) => b.cf - a.cf); let tot = 0; const pick = []; for (const k of cand) { pick.push(k); tot += k.cf; if (tot >= 3 * D) break; }
      if (tot < 1.6 * D) continue;
      let moved = 0; for (const k of pick) { const q = S.u[k.id]; if (q.h === k.n) { done.add(k.id); moved++; continue; } const rw = rch.get(k.id); let ok = false; for (const n of nbs) { const e = rw.get(n); if (!e || e.noEnd) continue; try { T.move(S, k.id, n, 'walk'); } catch (er) { continue; } if (S.u[k.id].h === n) { ok = true; break; } } if (ok) { done.add(k.id); moved++; } }
      if (moved) used++;
    }
  }
  AI.runMove = function (S, cfg) {
    const sd = S.side, c = ctx(S, sd, cfg), lv = cfg.lv;
    // reemplazos
    if (S.imp === 1) buyReplacements(S, c);
    const ids = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === sd);
    // orden: unidades más cerca del enemigo primero, aleatorio
    ids.sort((a, b) => T.nearestEnemy(S, S.u[a].h, sd) - T.nearestEnemy(S, S.u[b].h, sd) + (T.rnd(S) - 0.5) * 2);
    const done = new Set();
    if (c.u > 0.25 && lv.noise < 2 && !AI.NOPLAN) planAssault(S, c, ids, done); // concentración ofensiva cuando el escenario obliga a atacar
    for (const id of ids) {
      const q = S.u[id], u = U(id); if (q.st !== 'map' || u.kind === 'leader' || done.has(id)) continue;
      if (lv.skip && T.rnd(S) < lv.skip) continue;
      const rw = T.reach(S, id); let best = null, bs = -1e9, bm = 'walk';
      const sCur = u.kind === 'hq' ? hqScore(S, c, id, q.h) : scoreDest(S, c, id, q.h, 'walk');
      bs = sCur + 0.15;
      for (const [h, e] of rw) { if (h === q.h || e.noEnd) continue; const s = u.kind === 'hq' ? hqScore(S, c, id, h) : scoreDest(S, c, id, h, 'walk'); if (s > bs) { bs = s; best = h; bm = 'walk'; } }
      if (S.imp === 1 && lv.rail && u.kind !== 'hq' && T.rnd(S) < lv.rail) {
        const rr = T.railReach(S, id);
        for (const [h, e] of rr) { if (h === q.h || e.noEnd) continue; const s = scoreDest(S, c, id, h, 'rail'); if (s > bs + 0.2) { bs = s; best = h; bm = 'rail'; } }
      }
      if (best !== null) T.move(S, id, best, bm);
    }
    if (S.imp === 1 && sd === 'S') { // paracaidistas: lanzar en nieve cerca del frente, o entrar si hay reserva
      for (const id of T.paraReserve(S)) {
        const hs = T.paraHexes(S, id); if (!hs.length) continue;
        let bh = null, bd = 99; const snow = S.wx === 'N';
        for (const h of hs) { const d = T.nearestEnemy(S, h, sd); const sc = snow ? Math.abs(d - 3) : d; if (d >= 2 && sc < bd) { bd = sc; bh = h; } }
        if (bh !== null && (snow || (S.turn > 20 && T.rnd(S) < 0.5))) T.para(S, id, bh);
      }
    }
    if (S.imp === 1 && sd === 'A' && T.opt(S, 'v286d') && S.wx === 'C') { // 28.6.5: paracaidistas alemanes: caer cerca del frente con apoyo propio
      for (const id of T.paraReserve(S)) {
        const hs = T.paraHexes(S, id); if (!hs.length) continue;
        let bh = null, bs = -1;
        for (const h of hs) { const d = T.nearestEnemy(S, h, sd); if (d < 1 || d > 2) continue; let fr = 0; for (const o of ids) { const q = S.u[o]; if (q.st === 'map' && T.dist(q.h, h) <= 3) fr++; } if (fr >= 2 && fr - d > bs) { bs = fr - d; bh = h; } }
        if (bh !== null) T.para(S, id, bh);
      }
    }
    if (lv.sea !== 0 && S.imp === 1) { // transporte marítimo: llevar unidades ociosas a puertos cercanos al frente
      for (const id of ids) {
        const q = S.u[id]; if (!q || q.st !== 'map' || q.mv || U(id).kind === 'hq') continue;
        const rs = T.seaReach(S, id); if (!rs.size) continue;
        const od = T.seaOdds(S, id); if (od.lim < 4) continue;
        const cur = T.nearestEnemy(S, q.h, sd); let bh = null, bd = cur;
        for (const [h, kd] of rs) { if (kd === 'inv') continue; const d = T.nearestEnemy(S, h, sd); if (d >= 3 && d < bd - 3) { bd = d; bh = h; } }
        if (bh !== null) T.sea(S, id, bh);
      }
    }
  };
  function buyReplacements(S, c) {
    const sd = S.side; let guard = 0;
    if (sd === 'S' && T.opt(S, 'rec')) { const rl = T.recoverList(S).sort((a, b) => U(b).cf - U(a).cf); for (const id of rl) if (T.canRecover(S, id)) T.recover(S, id); } // 26.12
    while (guard++ < 12) {
      let l = T.replaceable(S).filter(id => T.canBuy(S, id));
      if (sd === 'S' && T.opt(S, 'v286j') && S.turn >= 2 && !S.sibDone) { // 28.6: reserva unidades (la más barata y las dos mayores) para poder desviar una a Siberia en los turnos siguientes
        const el = T.sibPool(S).sort((x, y) => U(x).cf - U(y).cf); const keep = el.slice(0, 1).concat(el.slice(-2)); l = l.filter(id => !keep.includes(id));
      }
      if (!l.length) break;
      l.sort((a, b) => U(b).cf - U(a).cf);
      let done = false;
      for (const id of l) {
        const hs = T.replacementHexes(S, id); if (!hs.length) continue;
        hs.sort((a, b) => T.nearestEnemy(S, a, sd) - T.nearestEnemy(S, b, sd));
        // el más cercano al frente pero no a menos de 3
        const h = hs.find(x => T.nearestEnemy(S, x, sd) >= 3) || hs[hs.length - 1];
        if (T.buy(S, id, h)) { done = true; break; }
      }
      if (!done) break;
    }
  }
  // ------------------------------------------------------------ combate
  const RV = { AE: 0, A1: 0, AR: 0, C: 0, EX: 0, DR: 0, D1: 0, DE: 0, DS: 0, VA: 0 };
  const modes = S => (S.side === 'S' && T.opt(S, 'bomb') ? [0, 1, 2] : [0, 1]); // 0 sin apoyo, 1 aire, 2 bombardeo 26.13
  function evalAttack(S, W, atk, defHexes, air, bomb) {
    { const fo = T.opt(S, 'fort') && S.fort, sd0 = S.side; defHexes = defHexes.slice(); for (const id of atk) for (const n of T.adjEnemies(S, id)) if (!defHexes.includes(n) && !(fo && fo[n] === T.other(sd0))) defHexes.push(n); }
    const pv = T.preview(S, atk, defHexes, air, undefined, bomb); if (!pv.ok) return null;
    const dIds = []; defHexes.forEach(h => S._occ[h].forEach(i => dIds.push(i)));
    const aCf = atk.map(i => U(i).cf).sort((a, b) => a - b), dCf = dIds.map(i => U(i).cf).sort((a, b) => a - b);
    const sumA = aCf.reduce((x, y) => x + y, 0), sumD = dCf.reduce((x, y) => x + y, 0);
    const minA = aCf[0] || 0, minD = dCf[0] || 0;
    const lam = W.loss; let tot = 0;
    const cityBonus = defHexes.reduce((a, h) => a + cityVal(h) * 0.3, 0);
    for (let d = 1; d <= 6; d++) {
      const r = T.crtRes(pv.lvl, d); let v = 0;
      switch (r) {
        case 'VA': v = sumD + 1 + cityBonus; break;
        case 'AE': v = -lam * sumA; break; case 'A1': v = -lam * minA - 0.5; break; case 'AR': v = -0.7; break;
        case 'C': v = 0; break; case 'EX': v = minD - lam * minA + 0.3 + cityBonus * 0.5; break;
        case 'DR': v = 0.9 + sumD * 0.1 + cityBonus; break; case 'D1': v = minD + 0.8 + cityBonus; break;
        case 'DE': v = sumD + 1 + cityBonus; break; case 'DS': v = sumD * 1.15 + 1 + cityBonus; break;
      }
      tot += v / 6;
    }
    return { ev: tot, pv, hs: defHexes };
  }
  AI.runCombat = function (S, cfg) {
    const sd = S.side, lv = cfg.lv, W = adapt(S, sd, baseW(S, sd, cfg), lv); let guard = 0;
    while (guard++ < 60) {
      // hexes enemigos adyacentes a mis unidades disponibles
      const cand = new Map();
      for (const id in S.u) {
        const q = S.u[id]; if (!T.canAttackUnit(S, id) || U(id).side !== sd || U(id).cond === 'ak') continue;
        for (const n of T.NB[q.h]) if (S._occ[n].length && T.enemyAt(S, n, sd)) { if (!cand.has(n)) cand.set(n, []); cand.get(n).push(id); }
      }
      if (!cand.size) break;
      let best = null;
      for (const [h, list] of cand) {
        list.sort((a, b) => U(b).cf - U(a).cf);
        for (let k = 1; k <= list.length; k++) {
          const atk = list.slice(0, k);
          for (const air of modes(S)) {
            if (air === 1 && !(T.airAvail(S) > 0)) continue;
            const e = evalAttack(S, W, atk, [h], air === 1 ? 1 : 0, air === 2); if (!e) continue;
            let ev = e.ev - (air ? 0.15 : 0) + (lv.noise ? (T.rnd(S) - 0.5) * lv.noise * 0.4 : 0);
            if (e.pv.auto) ev += 5;
            if (!best || ev > best.ev) best = { ev, atk, h, hs: e.hs, air: air === 1 ? 1 : 0, bomb: air === 2, pv: e.pv };
          }
        }
      }
      if (lv.pairs !== 0) { // ataques combinados contra dos hexágonos defensores
        const ks = [...cand.keys()];
        for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
          const h1 = ks[i], h2 = ks[j]; if (T.dist(h1, h2) > 2) continue;
          const l1 = cand.get(h1), l2 = cand.get(h2); const base = [l1[0]]; if (!base.includes(l2[0])) base.push(l2[0]); else if (l2[1]) base.push(l2[1]); else continue;
          const rest = [...new Set([...l1, ...l2])].filter(x => !base.includes(x)).sort((a, b) => U(b).cf - U(a).cf);
          for (let k = 0; k <= rest.length; k++) {
            const atk = base.concat(rest.slice(0, k));
            for (const air of modes(S)) {
              if (air === 1 && !(T.airAvail(S) > 0)) continue;
              const e = evalAttack(S, W, atk, [h1, h2], air === 1 ? 1 : 0, air === 2); if (!e) continue;
              let ev = e.ev - (air ? 0.15 : 0) - 0.1 + (lv.noise ? (T.rnd(S) - 0.5) * lv.noise * 0.4 : 0); if (e.pv.auto) ev += 5;
              if (!best || ev > best.ev) best = { ev, atk, h: h1, hs: e.hs, air: air === 1 ? 1 : 0, bomb: air === 2, pv: e.pv };
            }
          }
        }
      }
      if (!best) break;
      const forced = best.atk.some(i => T.zoc(S, T.other(sd))[S.u[i].h]);
      const thr = lv.thr - (W.agg || 0) + (best.pv.lvl < 5 ? 0.3 : 0);
      if (best.ev <= thr && !(forced && best.ev > -1.2)) {
        // buscar otro ataque que supere el umbral: marcar este hex como evaluado
        cand.delete(best.h); // intento siguiente
        let alt = null;
        for (const [h, list] of cand) { /* se reevalúa en la siguiente vuelta */ }
        // quitar defensor de candidatos y continuar con los demás
        const rest = [...cand.keys()]; if (!rest.length) break;
        let b2 = null;
        for (const h of rest) { const list = cand.get(h); list.sort((a, b) => U(b).cf - U(a).cf);
          for (let k = 1; k <= list.length; k++) for (const air of modes(S)) { if (air === 1 && !(T.airAvail(S) > 0)) continue; const e = evalAttack(S, W, list.slice(0, k), [h], air === 1 ? 1 : 0, air === 2); if (!e) continue; const ev = e.ev - (air ? 0.15 : 0) + (e.pv.auto ? 5 : 0); if (!b2 || ev > b2.ev) b2 = { ev, atk: list.slice(0, k), h, hs: e.hs, air: air === 1 ? 1 : 0, bomb: air === 2, pv: e.pv }; } }
        if (!b2 || b2.ev <= lv.thr - (W.agg || 0)) { break; }
        best = b2;
      }
      if (cfg.rec) AI.observeAttack(cfg.rec, S, best.atk, best.hs || [best.h]);
      T.attack(S, best.atk, best.hs || [best.h], best.air, false, undefined, best.bomb);
    }
  };
  AI.fixNoRet = function (S, cfg) { // 28.3: antes de terminar el turno, el Eje intenta cubrir los hexágonos que debía conservar
    for (let pass = 0; pass < 4; pass++) {
      const bad = T.noRetList(S); if (!bad.length) return;
      let fixed = false;
      for (const h of bad) {
        const ids = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === 'A' && !exempt(U(i)) && T.dist(S.u[i].h, h) <= 12).sort((a, b) => T.dist(S.u[a].h, h) - T.dist(S.u[b].h, h));
        for (const id of ids) { const rw = T.reach(S, id); const tg = [h, ...T.NB[h]].find(x => { const e = rw.get(x); return e && !e.noEnd && x !== S.u[id].h; }); if (tg === undefined) continue;
          try { T.move(S, id, tg, 'walk'); } catch (e) { continue; } if (S.u[id].h === tg) { fixed = true; break; } }
      }
      if (!fixed) return;
    }
  };
  // evita rendiciones por «ataque no válido»: simula el fin del movimiento y refuerza el ataque (otras unidades, hexágonos adyacentes al enemigo) o aleja a la unidad
  const nVic = (S, sd) => { let C; try { C = T.clone(S); } catch (e) { return [null, 0]; } C.log = []; T.endMove(C); return [C, Object.keys(S.u).filter(id => S.u[id].st === 'map' && U(id).side === sd && C.u[id] && C.u[id].st !== 'map' && C.u[id].st !== 'rufm')]; };
  AI.fixInvalid = function (S, cfg) {
    const sd = S.side, c = ctx(S, sd, cfg);
    let [C, vic] = nVic(S, sd); if (!C || !vic.length) return;
    for (let pass = 0; pass < 4 && vic.length; pass++) {
      let best = null, bv = vic.length;
      const cand = Object.keys(S.u).filter(i => S.u[i].st === 'map' && U(i).side === sd && U(i).kind !== 'leader' && !vic.includes(i) && !S.u[i].att).slice(0, 400);
      for (const id of cand.concat(vic)) {
        let rw; try { rw = T.reach(S, id); } catch (e) { continue; }
        for (const [h, e] of rw) {
          if (h === S.u[id].h || e.noEnd && false) continue;
          const near = vic.some(v => T.dist(S.u[v].h, h) <= 2); if (!near && !vic.includes(id)) continue;
          const T2 = T.clone(S); if (!T.move(T2, id, h, 'walk')) continue;
          const [C2, v2] = nVic(T2, sd); if (!C2) continue;
          if (v2.length < bv) { bv = v2.length; best = [id, h]; }
        }
        if (best && bv === 0) break;
      }
      if (!best) break;
      T.move(S, best[0], best[1], 'walk'); [C, vic] = nVic(S, sd);
    }
  };
  AI.playImpulse = function (S, cfg) {
    cfg.lv = AI.levels[cfg.level || 'medium']; cfg.W = cfg.W || AI.defaultW; AI.retW = cfg.W;
    const sd = S.side, t = S.turn, imp = S.imp;
    if (S.pendDebt) T.autoDebt(S);
    if (S.phase === 'move' && sd === 'S' && T.akOK && T.akOK(S) && Object.keys(S.u).some(i => S.u[i].st === 'map' && U(i).side === 'S' && U(i).cond !== 'ak' && T.dist(S.u[i].h, T.hexOf('L26')) <= 7)) T.akPlace(S); // 28.5
    if (S.phase === 'move') {
      AI.runMove(S, cfg);
      if (imp === 2 && sd === 'A' && T.noRetOn && T.noRetOn(S)) AI.fixNoRet(S, cfg); // 28.3
      if (imp === 2 && T.canExit) { // 20.10: una unidad aislada en el margen enemigo que va a perecer por falta de suministro sale y obliga al rival a eliminar factores
        for (const id of Object.keys(S.u)) { try { if (S.u[id].st === 'map' && U(id).side === sd && T.canExit(S, id) && !T.supplied(S, id)) T.exitEnemy(S, id); } catch (e) { } }
      }
      AI.fixInvalid(S, cfg);
      T.endMove(S);
    }
    if (S.phase === 'combat') { AI.runCombat(S, cfg); T.endCombat(S); }
  };
  AI.playTurn = function (S, cfg) {
    const sd = S.side, t = S.turn; let guard = 0;
    if (sd === 'S') T.sibAuto(S); // 28.6 Maniobra japonesa
    if (sd === 'S' && S.imp === 1) T.utAuto(S); // 28.7 evacuación de las fábricas
    if (T.opt(S, 'fort') && S.fortC) { S.fortWant = S.fortWant || {}; for (const id in S.fortC) S.fortWant[id] = 1; }
    if (S.imp === 1 && T.opt(S, 'gb')) for (const id of Object.keys(S.u)) { if (S.u[id].st !== 'map' || U(id).side !== sd || !S.u[id].repl) continue; const hs = T.gbSwapHexes(S, id); if (hs.length) T.gbSwap(S, id, hs.sort((a, b) => T.nearestEnemy(S, a, sd) - T.nearestEnemy(S, b, sd))[0]); } // 26.4.2
    while (!S.over && S.side === sd && S.turn === t && guard++ < 6) { if (S.phase === 'part') { T.partDone(S); continue; } if (S.manArr && S.manArr[sd] && S.phase === 'move') T.arrAuto(S); AI.playImpulse(S, cfg); }
  };
  // Retiradas del bando IA: decisión opcional guiada por los pesos aprendidos (defensa de objetivos, seguridad, suministro) + exploración
  AI.retW = null;
  T.retHook = function (S, sd, h, ids) {
    if (S.man && S.man[sd]) return 0; const W = AI.retW && AI.retW[sd] || AI.defaultW[sd]; if (!W) return 0;
    let s = 0; const cv = cityVal(h); if (cv) { const mine = S.ctrl[h] === (sd === 'A' ? 1 : 2); s += W.city * cv * (mine ? 0.5 : 0.2); }
    s += (W.risk - 0.5) * nearestEnemyD(S, h, sd) * 0.6 - W.terr * 0.3;
    return s + (T.rnd(S) - 0.5) * (AI.RETN === undefined ? 0.8 : AI.RETN);
  };
  function nearestEnemyD(S, h, sd) { let b = 9; for (const id in S.u) { const q = S.u[id]; if (q.st === 'map' && U(id).side !== sd && !exempt(U(id))) { const d = T.dist(h, q.h); if (d < b) b = d; } } return b; }
  // ------------------------------------------------------------ aprendizaje
  AI.mutate = function (W, rate, rng) {
    const o = {}; for (const k of KEYS) { const v = W[k] === undefined ? 0 : W[k]; o[k] = k === 'agg' ? v + (rng() - 0.5) * 2 * rate * 1.5 : Math.max(0.05, v * (1 + (rng() - 0.5) * 2 * rate)); } return o;
  };
  AI.evalPosition = function (S, sd) { // valor de la posición (para entrenamiento y estimación)
    let a = 0, s = 0, ca = 0, cs = 0;
    for (let h = 0; h < T.N; h++) { const v = cityVal(h); if (v) { if (S.ctrl[h] === 1) a += v; else s += v; } }
    for (const id in S.u) { const q = S.u[id], u = U(id); if (q.st === 'map' && !exempt(u)) { if (u.side === 'A') ca += u.cf; else cs += u.cf; } }
    for (const h of sdSet(S)) if (S.ctrl[h] === 1) a += 4; // 25.2: el Eje debe tomar al menos un objetivo para negar el desenlace repentino soviético
    let v = (a - s) * 1.0 + (ca - cs) * 0.08; { const vp = T.vp(S); if (vp) v += vp.net * 0.6; } // PV del escenario
    return sd === 'A' ? v : -v;
  };
  return AI;
});
