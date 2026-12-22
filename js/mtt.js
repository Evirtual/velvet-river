// The big tournament: many tables, one of them yours. Your table is played hand by hand by the real computer
// players (js/engine.js). Every other table plays one hand for each of yours, by a light model of the same bots:
// blinds and antes go in, players at the same table now and then get all their chips in against each other, and
// the pot goes to someone at that table. Its rates were tuned against full tournaments played by the real bots at
// every table (900 and 5,000 players); players at the other tables bust at about the same pace. Chips are never
// made or lost: the total in play is always the starting stack times the players.
const MTT = (() => {
  const START = 2000000;                                 // 20,000.00 chips, 100 big blinds at level 1
  const FIELDS = [1000, 5000, 10000], BUYINS = [1000, 5000, 10000, 50000], PERS = [6, 10, 15];
  const BBS = [200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000,
    25000, 30000, 40000, 50000, 60000, 80000, 100000, 120000, 150000, 200000, 250000, 300000, 400000, 500000, 600000, 800000,
    1000000, 1200000, 1500000, 2000000, 2500000, 3000000, 4000000, 5000000];
  // [small blind, big blind, ante] in cents; antes from level 3, a tenth of the big blind
  const LEVELS = BBS.map((bb, k) => [bb * 50, bb * 100, k < 2 ? 0 : bb * 10]);
  const level = k => LEVELS[Math.min(LEVELS.length - 1, k)];
  const SKILLS = ['rookie', 'regular', 'expert'];
  // model rates: chance per hand of getting all in, by stack in big blinds (<5, <10, <20, <40, <80, more)
  const ALLIN = [0.9, 0.2, 0.08, 0.04, 0.03, 0.03], SKILLX = [2, 1, 0.3], EDGE = 0.06;
  const depth = d => d < 5 ? 0 : d < 10 ? 1 : d < 20 ? 2 : d < 40 ? 3 : d < 80 ? 4 : 5;

  // ---------- prizes ----------
  // About 15% of the field is paid. Everyone paid gets at least 1.5 buy-ins; the rest of the pool falls off by
  // place (each place's extra share goes as 1 / place^1.1). Places 10 and below are paid in bands of equal prizes,
  // as in big live events. Every cent of the pool is paid out: rounding leftovers go to 1st.
  function bandSize(start) { return start < 100 ? 9 : start < 400 ? 27 : start < 1000 ? 54 : 108; }
  function bandsTo(n) {
    const out = []; let a = 10;
    while (a <= n) { const b = a + bandSize(a) - 1; out.push([a, b]); a = b + 1; }
    return out;
  }
  function paidCount(n) {
    const target = n * 0.15;
    let best = 9;
    for (const [, b] of bandsTo(n)) if (Math.abs(b - target) < Math.abs(best - target)) best = b;
    return best;
  }
  function payouts(n, buy) {
    const pool = n * buy, P = paidCount(n), floor = Math.floor(buy * 1.5);
    const w = Array.from({ length: P }, (_, i) => 1 / Math.pow(i + 1, 1.1)), W = w.reduce((a, b) => a + b, 0);
    const extra = pool - floor * P;
    let each = w.map(x => floor + extra * x / W);
    const bands = [];
    for (let i = 1; i <= Math.min(9, P); i++) bands.push([i, i]);
    for (const [a, b] of bandsTo(P)) bands.push([a, b]);
    const per = new Array(P);
    for (const [a, b] of bands) { let s = 0; for (let i = a; i <= b; i++) s += each[i - 1]; const v = Math.floor(s / (b - a + 1)); for (let i = a; i <= b; i++) per[i - 1] = v; }
    per[0] += pool - per.reduce((x, y) => x + y, 0);
    return { pool, paid: P, per, bands: bands.map(([a, b]) => ({ from: a, to: b, each: per[a - 1] })) };
  }
  const prizeFor = (n, buy, place) => { const p = payouts(n, buy); return place <= p.paid ? p.per[place - 1] : 0; };

  // ---------- the other tables ----------
  // field: { st: stacks in cents, sk: skill index }, everyone not at your table
  function newField(n, rnd) {
    const st = new Array(n).fill(START), sk = new Array(n);
    for (let i = 0; i < n; i++) { const x = rnd(); sk[i] = x < 0.35 ? 0 : x < 0.75 ? 1 : 2; }
    return { st, sk };
  }
  // take one player out of the field (to sit at your table)
  function take(f, rnd) {
    const i = Math.floor(rnd() * f.st.length), stack = f.st[i], skill = SKILLS[f.sk[i]];
    const last = f.st.length - 1;
    f.st[i] = f.st[last]; f.sk[i] = f.sk[last]; f.st.pop(); f.sk.pop();
    return { stack, skill };
  }
  // one hand at every other table (size players to a table); returns the stacks the busted players started the hand with
  function step(f, k, rnd, size = 9) {
    const n = f.st.length;
    if (n < 2) return [];
    const [sb, bb, ante] = level(k);
    const ord = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const x = ord[i]; ord[i] = ord[j]; ord[j] = x; }
    const before = f.st.slice(), nt = Math.ceil(n / size), st = f.st, sk = f.sk;
    for (let k = 0; k < nt; k++) {
      const tab = []; for (let i = k; i < n; i += nt) tab.push(ord[i]);
      const m = tab.length; if (m < 2) continue;
      let pot = 0;
      const put = (i, x) => { const y = Math.min(st[i], x); st[i] -= y; pot += y; };
      const b = Math.floor(rnd() * m);
      for (const i of tab) put(i, ante);
      put(tab[b], sb); put(tab[(b + 1) % m], bb);
      for (const i of tab) {
        if (st[i] <= 0 || rnd() >= ALLIN[depth((st[i] + 1) / bb)] * SKILLX[sk[i]]) continue;
        const others = tab.filter(o => o !== i && st[o] > 0); if (!others.length) continue;
        const o = others[Math.floor(rnd() * others.length)], amt = Math.min(st[i], st[o]);
        if (rnd() < 0.5 + EDGE * (sk[o] - sk[i])) { st[i] -= amt; st[o] += amt; } else { st[o] -= amt; st[i] += amt; }
      }
      const live = tab.filter(i => st[i] > 0), pool = live.length ? live : tab;
      st[pool[Math.floor(rnd() * pool.length)]] += pot;
    }
    const busted = [], keepSt = [], keepSk = [];
    for (let i = 0; i < n; i++) { if (st[i] > 0) { keepSt.push(st[i]); keepSk.push(sk[i]); } else busted.push(before[i]); }
    f.st = keepSt; f.sk = keepSk;
    return busted;
  }
  return { START, FIELDS, BUYINS, PERS, LEVELS, SKILLS, level, payouts, prizeFor, paidCount, newField, take, step };
})();
