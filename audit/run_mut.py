import subprocess, shutil, os, sys, json
SRC='/home/claude/the-russian-camaping'
MUTS={
 'M1_CRT':("['AE', 'AE', 'AE', 'A1', 'AR', 'AR']","['AE', 'AE', 'AE', 'A1', 'AR', 'C']"),
 'M2_SUPRANGE':("const R = S.wx === 'N' ? 4 : 8, ez = getZoc(S, other(sd));\n    const seen = new Map([[q.h, 0]])","const R = S.wx === 'N' ? 4 : 9, ez = getZoc(S, other(sd));\n    const seen = new Map([[q.h, 0]])"),
 'M3_STACK':("return n <= (army ? 2 : 3);","return n <= (army ? 2 : 4);"),
 'M4_HQZOC':("const noZoc = u => u.kind === 'worker';","const noZoc = u => u.kind === 'worker' || u.kind === 'hq' || u.kind === 'leader';"),
 'M5_TIER2':("if (u.kind === 'armor' || u.kind === 'mech') return 'B'; // TCM: blindados soviéticos","if (u.gd && u.kind === 'armor') return 'B'; // TCM: blindados soviéticos"),
 'M6_STUKA':("add = 3; o.airN = 1;","add = 2; o.airN = 1;"),
 'M7_MUD':("wx === 'M' ? Math.min(m, 2)","wx === 'M' ? Math.min(m, 3)"),
 'M8_STURM':("if (S.turn >= 14) { if (y === 1943)","if (S.turn >= 12) { if (y === 1943)"),

 'M9_RAILCAP':("T.railCap = S => S.side === 'A' ? (S.wx === 'N' ? 3 : 6) : 5;","T.railCap = S => S.side === 'A' ? (S.wx === 'N' ? 3 : 7) : 5;"),
 'M10_COMBSUP':("if (lvl === 3) { const ez = getZoc(S, 'S'); if (NB[q.h].some(n => !ez[n] && NB[n].some(axCity))) return true; }","/*mut*/"),
 'M11_STRAITZOC':("if (LAND[n] && !T.STRAIT.has(h * 4096 + n)) z[n] = 1;","if (LAND[n]) z[n] = 1;"),
 'M12_FIN':("if (S.turn >= 21 && !S.surr.FN && S.ctrl[LAB.E10] !== 1) surrenderNation(S, 'FN');","if (S.turn >= 22 && !S.surr.FN && S.ctrl[LAB.E10] !== 1) surrenderNation(S, 'FN');"),
 'M13_SNOWSUP':("const R = S.wx === 'N' ? 4 : 8, ez = getZoc(S, other(sd));\n    const seen = new Map([[q.h, 0]])","const R = S.wx === 'N' ? 5 : 8, ez = getZoc(S, other(sd));\n    const seen = new Map([[q.h, 0]])"),
 'M14_BERLIN':("if (S.ctrl[LAB.E31] === 2) S.over = { w: 'S', why: 'Los soviéticos controlan Berlín' }; // 25.1.2","/*mut*/"),
 'M15_WOODS':("(u.kind === 'inf' || u.kind === 'mtn' || u.kind === 'para' || u.kind === 'lw');\n    if (t === 2)","(u.kind === 'inf' || u.kind === 'mtn' || u.kind === 'para');\n    if (t === 2)"),

 'M16_SEABALT':("if (sea === 'b' && sd === 'S') lim -= 2;","/*mut*/"),
 'M17_PARTSS':("!ez[i] && !ss.some(x => T.dist(x, i) <= 5));","!ez[i] && !ss.some(x => T.dist(x, i) <= 3));"),
 'M18_PARADROP':("T.dist(org, k) <= 8 && !ez[k]","T.dist(org, k) <= 9 && !ez[k]"),
 'M21_EASTEXTRA':("filter(i => T.EAST[i] && LAND[i]).concat(S.s","filter(i => T.EAST[i] && LAND[i]).concat([LAB.CC4]).concat(S.s"),
 'M22_MOTCF':("A077: 3, A079: 3","A077: 2, A079: 3"),
 'M23_REPLOIL':("S.ctrl[h] === 1 && !(T.neutralOn(S) && T.romSet().has(h))) oil++;","S.ctrl[h] === 1 && !(T.neutralOn(S) && T.romSet().has(h))) oil += 2;"),
 'M24_REPLCITY':("S._occ[i].some(x => U(x).kind === 'worker') && !rb.cities[i]);","S._occ[i].some(x => U(x).kind === 'worker'));"),
 'M25_GARRBG':("near('BB31', 5)) call(['A088', 'A089'], 'Guarnición búlgara llega","near('BB31', 6)) call(['A088', 'A089'], 'Guarnición búlgara llega"),
 'M26_GARRWAR':("near('L26', 2)) call(T.opt","near('L26', 3)) call(T.opt"),
 'M27_LEADPEN':("(u.side === 'A' ? (u.nat === 'GE' || u.nat === 'SS' || u.nat === 'LW') : true)) return 0;","true) return 0;"),
 'M28_WORKZOC':("const noZoc = u => false;","const noZoc = u => u.kind === 'worker';"),
 'M29_CTRLBOTH':("else if (za[h] && zs[h]) c = 0;","else if (za[h] && zs[h]) c = S.cl[h];"),
 'M30_CTRLZOC':("else if (za[h]) c = 1;\n      else if (zs[h]) c = 2;","else if (za[h]) c = 1;\n      else if (zs[h]) c = S.cl[h];"),
 'M31_RAILZOC':("(CITY[h] ? true : !ez[h]);\n    let fr = []","true;\n    let fr = []"),
 'M32_RAILCITY':("S.ctrl[h] === 1 && RAILN[h].length && S.axr[h] !== 1) S.axr[h] = 1; // 9.4.3","S.ctrl[h] === 1 && RAILN[h].length && S.axr[h] !== 1 && h % 2) S.axr[h] = 1; // 9.4.3"),
 'M33_MOTAUTO':("if (manArr(S) && c.length > 1) { q.motWait = 1;","if (false && manArr(S) && c.length > 1) { q.motWait = 1;"),
 'M34_NORTHAUTO':("if (manArr(S) && c.length > 1) { q.st = 'arr'; q.north = 1;","if (false && manArr(S) && c.length > 1) { q.st = 'arr'; q.north = 1;"),
 'M35_LEAVEAUTO':("if (manArr(S) && pool.length > need) {","if (false && manArr(S) && pool.length > need) {"),
 'M36_EXITTURN':("|| !combatKind(u) || S.turn < 5) return false;\n    return T.enemyMargin","|| !combatKind(u) || S.turn < 4) return false;\n    return T.enemyMargin"),
 'M37_DEBTLOSS':("if (debtPool(S).reduce((a, i) => a + U(i).cf, 0) < S.pendDebt) {","if (false && debtPool(S).reduce((a, i) => a + U(i).cf, 0) < S.pendDebt) {"),
 'M38_DEBTAMT':("S.debt[other(S.side)] += u.cf;","S.debt[other(S.side)] += 1;"),
 'M39_RUFMRAIL':("T.ownMargin = (sd, h) => LAND[h] && RAILN[h].length > 0 &&","T.ownMargin = (sd, h) => LAND[h] &&"),
 'M40_RUFMFREE':("setLoc(S, id, h); q.free = 0; q.mv = 0; q.arrT = S.turn;\n    if (S.side === 'S' && T.letterOf(h) === 'QQ')","setLoc(S, id, h); q.free = 1; q.mv = 0; q.arrT = S.turn;\n    if (S.side === 'S' && T.letterOf(h) === 'QQ')"),
 'M41_VASURR':("if (!cov) { log(S, U(id).name + ' se rinde (16.3:","if (false && !cov) { log(S, U(id).name + ' se rinde (16.3:"),
 'M42_VPSEC':("CITY[h] === 2 ? 2 : CITY[h] === 1 ? 1 : 0;","CITY[h] === 2 ? 2 : CITY[h] === 1 ? 2 : 0;"),
 'M43_VPZIT':("vp: -6,","vp: 60,"),
 'M44_VPXHQ':("S.vpx = (S.vpx || 0) - 1; }","S.vpx = (S.vpx || 0) + 1; }"),
 'M45_PARTZOC':("if (u.kind === 'partisan') part = true; else if (!noZoc(u)) any = true; }","if (u.kind === 'partisan') any = true; else if (!noZoc(u)) any = true; }"),
 'M46_KERCHZOC':("if (any) { z[h] = 1; for (const n of NB[h]) if (LAND[n] && !T.STRAIT.has(h * 4096 + n)) z[n] = 1; }","if (any) { z[h] = 1; for (const n of NB[h]) if (LAND[n]) z[n] = 1; }"),
 'M19_INVEARLY':("!(sd === 'A' && S.turn < 2)","true"),
 'M20_PARAWOODS':("LAND[k] && TER[k] !== 1 && TER[k] !== 2 && T.dist(org, k) <= 8","LAND[k] && TER[k] !== 2 && T.dist(org, k) <= 8"),
}
sel=sys.argv[1:] or list(MUTS)
for k in sel:
    a,b=MUTS[k]
    d='/tmp/mut_'+k
    shutil.rmtree(d,ignore_errors=True)
    os.makedirs(d)
    for f in os.listdir(SRC):
        if f in('docs','.git','vassal','rules','audit'): continue
        sp=os.path.join(SRC,f)
        if os.path.isfile(sp): shutil.copy(sp,d)
    shutil.copytree(SRC+'/audit',d+'/audit')
    s=open(d+'/engine.js').read()
    if a not in s: print(k,'PATRON NO ENCONTRADO'); continue
    open(d+'/engine.js','w').write(s.replace(a,b,1))
    r=subprocess.run(['node',d+'/audit/oracle2.js',('16' if k=='M44_VPXHQ' else '4'),('17' if k=='M44_VPXHQ' else '7'),{'M42_VPSEC':'barb','M43_VPZIT':'zit','M44_VPXHQ':'estalla'}.get(k,'full')],capture_output=True,text=True,timeout=500)
    out=r.stdout+r.stderr
    ids=[l.split(']')[0][1:] for l in out.splitlines() if l.startswith('[')]
    print(k,'DETECTADA' if ids else 'NO DETECTADA',ids)
