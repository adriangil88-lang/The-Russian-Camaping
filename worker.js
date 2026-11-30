/* Worker: calcula el turno de la IA y entrena pesos fuera del hilo principal */
importScripts('engine.js', 'ai.js');
let ready = false, W0 = null;
const T = self.TRC, AI = self.TRCAI;
self.onmessage = async function (e) {
  const m = e.data;
  try {
    if (m.cmd === 'init') {
      const d = await (await fetch('data.json')).json(); T.init(d); ready = true; self.postMessage({ ready: 1 });
    } else if (m.cmd === 'ai') {
      const S = T.load(m.state); const t0 = Date.now();
      AI.playTurn(S, { level: m.level, W: m.W, prof: m.prof || null });
      self.postMessage({ id: m.id, state: T.save(S), ms: Date.now() - t0 });
    } else if (m.cmd === 'train') { // (1+1)-ES por autojuego
      let W = m.W, side = m.side, best = JSON.parse(JSON.stringify(W[side])), n = m.games, maxT = m.maxT || 8;
      let seedR = m.seed || 99; const rng = () => { seedR = (seedR * 1664525 + 1013904223) >>> 0; return seedR / 4294967296; };
      const fit = (Wc) => { let tot = 0; for (const sd of [101, 202]) { const S = T.newGame({ seed: sd }); while (!S.over && S.turn <= maxT) AI.playTurn(S, { level: 'hard', W: Wc }); tot += AI.evalPosition(S, side); } return tot / 2; };
      let bf = fit(Object.assign({}, W, { [side]: best }));
      for (let g = 0; g < n; g++) {
        const c = AI.mutate(best, 0.35, rng), f = fit(Object.assign({}, W, { [side]: c }));
        if (f > bf) { bf = f; best = c; }
        self.postMessage({ prog: (g + 1) / n, best, bf });
      }
      self.postMessage({ done: 1, best, bf, side });
    }
  } catch (err) { self.postMessage({ error: String(err && err.stack || err), id: m.id }); }
};
