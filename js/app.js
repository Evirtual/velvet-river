(() => {
const E = Engine, R = E.RULES;
const KEY = 'velvetRiver6', START = 500000;          // cents: 5,000.00
const SIZES = [2, 6, 9];
const TEST = new URLSearchParams(location.search).has('test');
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const $ = id => document.getElementById(id);
const fmt = E.fmt;
// bets, raises and split pots go in steps of the smallest chip, in cents: this at the cash tables, a whole chip (100) in a Sit & Go or a tournament.
// A call and an all-in are always the exact amount
const STEP = 5;
const sfmt = c => c > 0 ? '+' + fmt(c) : c < 0 ? '\u2212' + fmt(-c) : fmt(0);
// the system's cryptographic random numbers, fetched a block at a time (a call for each was slow); each is used once, then wiped
const RANDOM = new Uint32Array(1024); let randomAt = RANDOM.length;
const word = () => {
  if (randomAt === RANDOM.length) { crypto.getRandomValues(RANDOM); randomAt = 0; }
  const x = RANDOM[randomAt]; RANDOM[randomAt++] = 0;
  return x;
};
const seed = () => word() || 1;
const rng = () => seed() / 2 ** 32;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const NAMES = ['Ava', 'Rin', 'Milo', 'Noor', 'Theo', 'Juno', 'Kai', 'Lena', 'Omar', 'Sage', 'Ivy', 'Bram', 'Zoe', 'Finn', 'Ines', 'Tomas', 'Mara', 'Leo', 'Yuki', 'Ezra', 'Pia', 'Otis'];
const STYLES = ['tight', 'loose', 'solid', 'station'];

// ---------- state + storage ----------
let S = { v: 1, theme: 'velvet', back: 'lattice', mute: false, size: 6, table: null, lastNet: null, mode: 'cash', sng: null, stakes: 'low', sngBuyIn: 10000, sngRebuys: 0, sngPer: 8,
  sngSize: 6, mtt: null, mttBuyIn: 10000, mttField: 1000, mttPer: 10, mttSize: 9 };
// Sit & Go: buy-in and prizes are credit; chips are tournament chips. All in cents.
// cash game stakes: blinds and what a new opponent sits down with
const STAKES = { micro: { sb: 50, bb: 100, stack: 50000, name: 'Micro' }, low: { sb: 100, bb: 200, stack: 100000, name: 'Low' },
  mid: { sb: 500, bb: 1000, stack: 250000, name: 'Mid' }, high: { sb: 2500, bb: 5000, stack: 500000, name: 'High' } };
const stake = () => STAKES[S.stakes] || STAKES.low;
const BUYINS = [2000, 10000, 50000, 100000];
const PERS = [5, 8, 12];   // Sit & Go: hands played at each blind level (the player picks; there is no clock)
const REBUY_LEVELS = 3;                                   // rebuys are open during the first three blind levels
const SNG = { chips: 150000, per: { 2: 6, 6: 8, 9: 10 }, pay: { 2: [100], 6: [65, 35], 9: [50, 30, 20] },
  levels: [[1000, 2000, 0], [1500, 3000, 0], [2500, 5000, 0], [5000, 10000, 0], [7500, 15000, 0], [10000, 20000, 2500], [15000, 30000, 4000],
    [20000, 40000, 5000], [30000, 60000, 7500], [50000, 100000, 10000], [75000, 150000, 15000], [100000, 200000, 25000]] };
const num = n => n.toLocaleString('en-US');
const ord = n => num(n) + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const list = a => a.length < 2 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
// the whole pool is paid out: buy-ins and rebuys. Shares are rounded down to the cent; what that leaves goes to 1st.
function prizes(n, buy = S.sngBuyIn, entries = n) {
  const pool = buy * entries, out = SNG.pay[n].map(p => Math.floor(pool * p / 100));
  out[0] += pool - out.reduce((a, b) => a + b, 0);
  return out;
}
const prizesFor = g => prizes(g.size, g.buyIn, g.entries);
// hands per level: chosen when the Sit & Go starts (a game saved before the choice existed keeps the old pace by table size)
const perOf = g => g.per || SNG.per[g.size];
const rebuyOpen = g => g.rebuys > 0 && g.hands <= REBUY_LEVELS * perOf(g);
const levelNo = g => Math.min(SNG.levels.length - 1, Math.floor(g.hands / perOf(g)));
const blindsAt = k => { const [sb, bb, ante] = SNG.levels[k]; return { sb, bb, ante }; };
let finale = null;   // the finish card waiting to be shown, once the last hand has played out
let busy = false, timer = null, fast = false, note = '', saveFailed = false, revealing = false;
let rig = null, script = [], botMode = null, amt = 0, amtKey = '';
// a move chosen before your turn: { kind: 'checkfold' | 'check' | 'call' | 'callany', amt, hand }
let preAct = null;

function newBot(used, stack = stake().stack) {
  const free = NAMES.filter(n => !used.has(n));
  const name = free[Math.floor(rng() * free.length)] || 'Guest';
  used.add(name);
  return { name, stack, bot: true, style: STYLES[Math.floor(rng() * STYLES.length)], skill: randomSkill(), out: false };
}
// a mixed table: about a third beginners, four in ten regulars, a quarter experts
const randomSkill = () => { const x = rng(); return x < 0.35 ? 'rookie' : x < 0.75 ? 'regular' : 'expert'; };
const giveSkills = t => t && t.seats.forEach((s, i) => { if (i && !E.SKILLS[s.skill]) s.skill = randomSkill(); });
function newTable(size, credit) {
  const used = new Set(['You']), seats = [{ name: 'You', stack: credit, bot: false }];
  // every style at the table once before any repeats
  const order = [...STYLES].sort(() => rng() - 0.5);
  for (let k = 1; k < size; k++) { const b = newBot(used); b.style = order[(k - 1) % order.length]; seats.push(b); }
  const st = stake();
  return E.createTable(seats, { sb: st.sb, bb: st.bb, ante: 0 });
}
function newSng(size) {
  const t = newTable(size, SNG.chips);
  t.seats.forEach(s => { s.stack = SNG.chips; s.rebuys = 0; });
  t.blinds = blindsAt(0); t.unit = 100;
  return { size, state: 'ready', table: t, hands: 0, place: null, prize: 0, out: [], lastOut: [], lastRebuy: [],
    buyIn: S.sngBuyIn, rebuys: S.sngRebuys, per: S.sngPer, entries: size, offer: false };
}
const sngMatches = g => g.size === S.sngSize && g.buyIn === S.sngBuyIn && g.rebuys === S.sngRebuys && perOf(g) === S.sngPer;
const mBlinds = k => { const [sb, bb, ante] = MTT.level(k); return { sb, bb, ante }; };
const mCap = k => Math.min(MTT.LEVELS.length - 1, k);
const mLevel = g => mCap(Math.floor(g.hands / g.per));                     // the level the next hand is played at
const mLevelNow = g => mCap(Math.floor(Math.max(0, g.hands - 1) / g.per)); // the level of the hand just dealt
const mLeft = g => g.field.st.length + g.table.seats.filter(E.canPlay).length;
const mPaid = g => MTT.paidCount(g.entries);
// what the table shows during a hand: who is all-in is still in it, and the chips in the pot still count for the player who bet them, until the hand is over
const midHand = t => t.hand && t.hand.phase === 'betting' ? t.hand : null;
const chipsOf = (t, i) => { const h = midHand(t), p = h && h.players[i]; return t.seats[i].stack + (p ? p.total : 0); };
const leftNow = g => { const h = midHand(g.table); return (g.field ? g.field.st.length : 0) + g.table.seats.filter((s, i) => !s.out && (s.stack > 0 || (h && h.players[i]) || (g.offer && !i))).length; };
function mRank(g) {
  const me = chipsOf(g.table, 0);
  let r = 1;
  for (const x of g.field.st) if (x > me) r++;
  g.table.seats.forEach((st, i) => { if (i && !st.out && chipsOf(g.table, i) > me) r++; });
  return r;
}
function newMtt() {
  const n = S.mttField, used = new Set(['You']), seats = [{ name: 'You', stack: MTT.START, bot: false }];
  const order = [...STYLES].sort(() => rng() - 0.5);
  const size = S.mttSize;
  for (let k = 1; k < size; k++) { const b = newBot(used, MTT.START); b.style = order[(k - 1) % order.length]; seats.push(b); }
  const t = E.createTable(seats, mBlinds(0));
  return { state: 'ready', table: t, field: MTT.newField(n - size, rng), hands: 0, entries: n, buyIn: S.mttBuyIn, per: S.mttPer, size,
    place: null, prize: 0, lastOut: [], moved: [], itm: false, itmHand: -1, final: false, endedHand: null };
}
const mttMatches = g => g.entries === S.mttField && g.buyIn === S.mttBuyIn && g.per === S.mttPer && g.size === S.mttSize;
const okSeat = x => x && typeof x.name === 'string' && Number.isInteger(x.stack) && x.stack >= 0;
// a hand saved before blinds were stored with it was a cash hand
function fixHand(t) {
  const h = t.hand;
  if (!h) return;
  if (h.blinds == null) h.blinds = { sb: R.sb, bb: R.bb, ante: 0 };
  const good = Array.isArray(h.players) && h.players.length === t.seats.length && Array.isArray(h.deck) && h.deck.length === 52 &&
    Array.isArray(h.board) && (h.phase === 'done' ? Array.isArray(h.results) && Array.isArray(h.pots) : h.phase === 'betting' && !!h.players[h.toAct]);
  if (!good) {
    // never lose a stake to a damaged save: everything bet in that hand goes back
    if (h.phase !== 'done' && Array.isArray(h.players)) h.players.forEach((p, i) => { if (p && Number.isInteger(p.total) && t.seats[i]) t.seats[i].stack += p.total; });
    t.hand = null; note = 'The saved hand was damaged: every bet in it was returned';
  } else if (h.phase === 'betting') note = 'Hand restored after reload';
}
function load() {
  let s = null, raw = null;
  try { raw = localStorage.getItem(KEY); s = JSON.parse(raw); } catch {}
  if (!s || typeof s !== 'object' || Array.isArray(s)) s = null;   // a save that is not an object ("x", 5, []) is unreadable, not a crash
  if (s && typeof s === 'object') for (const k of ['theme', 'back', 'card', 'mute', 'size', 'lastNet', 'mode', 'stakes', 'sngBuyIn', 'sngRebuys', 'sngPer', 'sngSize', 'mttBuyIn', 'mttField', 'mttPer', 'mttSize']) if (k in s) S[k] = s[k];
  if (s && !('sngSize' in s) && SIZES.includes(s.size)) S.sngSize = s.size;   // before the lobby, one table size served both games
  if (!SIZES.includes(S.sngSize)) S.sngSize = 6;
  if (!MTT.BUYINS.includes(S.mttBuyIn)) S.mttBuyIn = 10000;
  if (!MTT.FIELDS.includes(S.mttField)) S.mttField = 1000;
  if (![6, 9].includes(S.mttSize)) S.mttSize = 9;
  if (!MTT.PERS.includes(S.mttPer)) S.mttPer = 10;
  if (!STAKES[S.stakes]) S.stakes = 'low';
  if (!BUYINS.includes(S.sngBuyIn)) S.sngBuyIn = 10000;
  if (S.sngRebuys !== 0 && S.sngRebuys !== 2) S.sngRebuys = 0;
  if (!PERS.includes(S.sngPer)) S.sngPer = 8;
  if (!SIZES.includes(S.size)) S.size = 6;
  if (typeof S.lastNet !== 'number') S.lastNet = null;
  const t = s && s.table;
  const okTable = t => t && Array.isArray(t.seats) && SIZES.includes(t.seats.length) && t.seats.every(okSeat) && !t.seats[0].bot;
  if (okTable(t)) {
    S.table = t; S.size = t.seats.length;
    // a table saved before stakes existed played 1.00 / 2.00
    if (!t.blinds) { t.blinds = { sb: R.sb, bb: R.bb, ante: 0 }; S.stakes = 'low'; }
    S.stakes = Object.keys(STAKES).find(k => STAKES[k].bb === t.blinds.bb) || 'low';
    fixHand(t);
  } else {
    S.table = newTable(S.size, START);
    if ((raw && !s) || (s && s.table)) note = 'The saved game could not be read: a new table with 5,000.00 credit';
  }
  const g = s && s.sng;
  if (g && okTable(g.table) && ['ready', 'running', 'done'].includes(g.state) && SIZES.includes(g.size) && Number.isInteger(g.hands)) {
    S.sng = g; g.out = Array.isArray(g.out) ? g.out : []; g.lastOut = []; g.lastRebuy = [];
    if (!Number.isInteger(g.buyIn)) g.buyIn = 10000;
    if (!Number.isInteger(g.rebuys)) g.rebuys = 0;
    if (!PERS.includes(g.per)) delete g.per;   // older save, or a value we do not offer: the pace by table size
    if (!Number.isInteger(g.entries)) g.entries = g.size;
    g.offer = !!g.offer;
    if (S.mode === 'sng') fixHand(g.table);
  } else S.sng = null;
  const m = s && s.mtt, okField = f => f && Array.isArray(f.st) && Array.isArray(f.sk) && f.st.length === f.sk.length && f.st.every(x => Number.isInteger(x) && x > 0);
  if (m && okTable(m.table) && [6, 9].includes(m.table.seats.length) && ['ready', 'running', 'done'].includes(m.state) && okField(m.field) && Number.isInteger(m.hands)
    && MTT.FIELDS.includes(m.entries) && MTT.BUYINS.includes(m.buyIn) && MTT.PERS.includes(m.per)) {
    S.mtt = m; m.lastOut = []; m.moved = []; m.size = m.table.seats.length;   // saves from before the choice were nine-handed
    if (S.mode === 'mtt') fixHand(m.table);
  } else S.mtt = null;
  giveSkills(S.table); if (S.sng) giveSkills(S.sng.table);   // saves from before skill levels
  if (!['cash', 'sng', 'mtt'].includes(S.mode)) S.mode = 'cash';
  if (S.mode === 'sng' && !S.sng) S.sng = newSng(S.sngSize);
  if (S.mode === 'mtt' && !S.mtt) S.mtt = newMtt();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; } catch { saveFailed = true; }
}
load();
const sngMode = () => S.mode === 'sng' && !!S.sng;
const mttMode = () => S.mode === 'mtt' && !!S.mtt;
const T = () => sngMode() ? S.sng.table : mttMode() ? S.mtt.table : S.table, H = () => T().hand;
const inPlay = () => E.inPlay(T());
const credit = () => S.table.seats[0].stack;
const BB = () => (H() && H().blinds ? H().blinds : E.blindsOf(T())).bb;

// ---------- sound ----------
const SND = { card1: 'card-place-1', card2: 'card-place-2', shuffle: 'card-fan-1', chip: 'chips-handle-1', win: 'jingles_PIZZI08', big: 'jingles_STEEL02' };
let AC = null, flipflop = 0;
const BUF = {};
// quiet as soon as the game is out of sight: another tab, another app, the screen off
document.addEventListener('visibilitychange', () => { if (AC) document.hidden ? AC.suspend() : wake(); });
// the sound engine sleeps after 8 quiet seconds; a touch or the next sound wakes it
let napT = null;
function wake() { if (AC.state === 'suspended') AC.resume().catch(() => {}); clearTimeout(napT); napT = setTimeout(() => { if (AC.state === 'running') AC.suspend().catch(() => {}); }, 8000); }

function audioInit() {
  if (AC) return wake();
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)(); wake();
    for (const [k, f] of Object.entries(SND))
      fetch('sounds/' + f + '.ogg').then(r => r.arrayBuffer()).then(b => AC.decodeAudioData(b)).then(d => { BUF[k] = d; }).catch(() => {});
  } catch { AC = null; }
}
// made in code, not files: a knuckle knock (check), a card swish (fold), a rising chime (blinds up), a falling one (out / lost)
const SYNTH = { knock: 1, swish: 1, rise: 1, fall: 1 };
let NOISE = null;
function synth(k, vol) {
  const t0 = AC.currentTime, out = AC.createGain(); out.gain.value = vol; out.connect(AC.destination);
  const tone = (f1, f2, at, len, type = 'sine', peak = .5) => {
    const o = AC.createOscillator(), g = AC.createGain(); o.type = type;
    o.frequency.setValueAtTime(f1, t0 + at); o.frequency.exponentialRampToValueAtTime(f2, t0 + at + len);
    g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(peak, t0 + at + .006); g.gain.exponentialRampToValueAtTime(.001, t0 + at + len);
    o.connect(g).connect(out); o.start(t0 + at); o.stop(t0 + at + len + .02);
  };
  if (k === 'knock') { tone(180, 70, 0, .07, 'sine', .9); tone(180, 70, .12, .07, 'sine', .9); }
  else if (k === 'rise') { tone(659, 659, 0, .16, 'triangle', .35); tone(988, 988, .12, .3, 'triangle', .35); }
  else if (k === 'fall') { tone(440, 415, 0, .2, 'triangle', .3); tone(330, 311, .16, .38, 'triangle', .3); }
  else if (k === 'swish') {
    if (!NOISE) { NOISE = AC.createBuffer(1, AC.sampleRate * .3, AC.sampleRate); const d = NOISE.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    n.buffer = NOISE; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(3200, t0); f.frequency.exponentialRampToValueAtTime(900, t0 + .2);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.7, t0 + .03); g.gain.exponentialRampToValueAtTime(.001, t0 + .22);
    n.connect(f).connect(g).connect(out); n.start(t0); n.stop(t0 + .25);
  }
}
function play(k, vol = 1) {
  if (TEST && !S.mute) (window.__sounds = window.__sounds || []).push(k);   // tests read what would be heard
  if (S.mute || !AC || document.hidden) return;   // a sound started out of sight would wait and play on the way back
  wake();
  if (SYNTH[k]) { try { synth(k, vol); } catch {} return; }
  if (!BUF[k]) return;
  try { const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = BUF[k]; g.gain.value = vol; s.connect(g).connect(AC.destination); s.start(); } catch {}
}
const cardSound = () => play((flipflop ^= 1) ? 'card1' : 'card2', .6);
addEventListener('pointerdown', audioInit);
// iPhone Safari ignores user-scalable=no: stop its pinch gestures here (the CSS already stops double-tap zoom)
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
addEventListener('keydown', audioInit);

// ---------- cards ----------
const SUIT = { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' };
const SUITNAME = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const RNAME = { A: 'Ace', T: '10', J: 'Jack', Q: 'Queen', K: 'King' };
function paint(s, code) {
  const r = code[0] === 'T' ? '10' : code[0], u = SUIT[code[1]];
  s.classList.toggle('red', code[1] === 'H' || code[1] === 'D');
  s.classList.toggle('court', 'JQK'.includes(code[0]));
  s.querySelector('.face').innerHTML = `<span class="ix">${r}<i>${u}</i></span><span class="pip">${'JQK'.includes(code[0]) ? r : u}</span><span class="ix b">${r}<i>${u}</i></span>`;
  s.setAttribute('aria-label', `${RNAME[code[0]] || code[0]} of ${SUITNAME[code[1]]}`);
  s.dataset.code = code;
}
function slotEl(code, i) {
  const s = document.createElement('div');
  s.className = 'slot';
  s.setAttribute('role', 'img');
  s.addEventListener('animationend', () => s.classList.remove('in'));   // dealt once: nothing can replay it
  s.style.setProperty('--i', i);
  s.innerHTML = '<div class="card"><div class="face"></div><div class="back"></div></div>';
  if (code) paint(s, code); else { s.classList.add('down'); s.dataset.code = ''; s.setAttribute('aria-label', 'face-down card'); }
  return s;
}
// a face-down card's face is not in the page until it is shown
function flip(s, code) { paint(s, code); s.classList.remove('down'); }

// ---------- seats ----------
function seatEl(i) {
  const d = document.createElement('div');
  d.className = 'seat' + (i === 0 ? ' hero' : '');
  d.dataset.seat = i;
  d.innerHTML = (i ? '<div class="av" aria-hidden="true"></div>' : '') + '<div class="hole"></div><div class="plate"><span class="nm"></span><b class="stk"></b><span class="mk"></span></div><div class="tag"></div>';
  return d;
}
// ---------- robot faces ----------
const HUES = ['#5ee6ff', '#8dff7a', '#ffc94d', '#ff7ab8', '#b59bff', '#ff9a55', '#5effc4', '#ff6b6b'];
const hueOf = name => { let x = 7; for (const ch of name) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return HUES[x % HUES.length]; };
// The eyes that blink or look about are drawn in svgs of their own, laid over the face: the whole <svg> moves, which the
// graphics chip does alone. Moving shapes inside the face made Chrome restyle the page and redraw the face, shadow and all, every frame.
const FACE = `<svg class="bd" viewBox="0 0 44 38">
  <line class="f ant" x1="22" y1="4.5" x2="22" y2="1.6" style="stroke-width:1.6"/><circle class="fill ant" cx="22" cy="1.6" r="1.7"/>
  <rect x="1" y="4.5" width="42" height="33" rx="8" fill="#241c30" stroke="#00000080"/>
  <rect class="scr" x="5" y="8" width="34" height="21" rx="5"/><rect class="glow" x="5" y="8" width="34" height="21" rx="5"/>
  <circle class="pip p1" cx="17" cy="33.4" r="1.5"/><circle class="pip p2" cx="22" cy="33.4" r="1.5"/><circle class="pip p3" cx="27" cy="33.4" r="1.5"/>
  <g class="m m-idle"><path class="f" d="M17 23.2Q22 26 27 23.2"/></g>
  <g class="m m-think"><path class="f" d="M18 24H26"/></g>
  <g class="m m-happy"><path class="f" d="M12.3 17.5Q15 13.8 17.7 17.5M26.3 17.5Q29 13.8 31.7 17.5"/><path class="f fill" d="M15.5 21.5Q22 29 28.5 21.5Z"/></g>
  <g class="m m-sad"><path class="f" d="M12.3 17.6L17.7 14.8M31.7 17.6L26.3 14.8"/><path class="f" d="M17 26Q22 22 27 26"/></g>
  <g class="m m-meh"><path class="f" d="M12.5 17H17.5M26.5 17H31.5"/><path class="f" d="M18.5 24.5H25.5"/></g>
  <g class="m m-shock"><circle class="f" cx="15" cy="16.3" r="3.1"/><circle class="f" cx="29" cy="16.3" r="3.1"/><ellipse class="f" cx="22" cy="24.4" rx="2.2" ry="2.6"/></g>
  <g class="m m-bold"><path class="f" d="M12 13.6L17.6 15.2M32 13.6L26.4 15.2"/><path class="f" d="M17 23.6Q22.5 26.2 27.5 22.2"/></g>
  <g class="m m-off"><path class="f" d="M13 14.5l4 4m0-4l-4 4M27 14.5l4 4m0-4l-4 4"/><path class="f" d="M18.5 24.5H25.5"/></g>
</svg><svg class="ey bl" viewBox="0 0 44 38">
  <g class="m m-idle"><circle class="fill" cx="15" cy="16.5" r="2.5"/><circle class="fill" cx="29" cy="16.5" r="2.5"/></g>
  <g class="m m-bold"><rect class="fill" x="12.6" y="16.3" width="5" height="2.6" rx="1.2"/><rect class="fill" x="26.4" y="16.3" width="5" height="2.6" rx="1.2"/></g>
</svg><svg class="ey lk" viewBox="0 0 44 38"><g class="m m-think"><circle class="fill" cx="15" cy="16" r="2.3"/><circle class="fill" cx="29" cy="16" r="2.3"/></g></svg>`;
// a mood from public facts only: whose turn it is, what was bet, who folded, who won
function moodOf(i) {
  const t = T(), h = t.hand, seat = t.seats[i], p = h && h.players[i];
  if (seat.out || (!p && (h || seat.stack === 0))) return 'off';
  if (!h || !p) return 'idle';
  if (h.phase === 'done' && !revealing) {
    const r = h.results[i];
    return r.won > 0 ? 'happy' : r.shown && r.net < 0 ? 'sad' : p.folded ? 'meh' : 'idle';
  }
  if (p.folded) return 'meh';
  if (h.phase === 'betting' && h.toAct === i) return 'think';
  const mine = h.log.filter(e => e.seat === i && e.street === h.street && e.type !== 'ante' && e.type !== 'sb' && e.type !== 'bb').pop();
  const last = h.log[h.log.length - 1];
  if (last && last.seat !== i && last.allIn && last.type === 'raise' && !p.allIn) return 'shock';
  if (p.allIn || (mine && mine.type === 'raise')) return 'bold';
  return 'idle';
}
function paintFace(i) {
  const el = seatNode(i).querySelector('.av');
  if (!el) return;
  const seat = T().seats[i];
  if (el.dataset.who !== seat.name) {
    el.innerHTML = FACE; el.dataset.who = seat.name;
    el.style.setProperty('--hue', hueOf(seat.name));
    el.style.setProperty('--bd', (i * 0.73 % 4).toFixed(2) + 's');
  }
  const pips = (E.SKILLS[seat.skill] || E.SKILLS.regular).pips;
  el.querySelectorAll('.pip').forEach((c, k) => c.classList.toggle('on', k < pips));
  const m = moodOf(i);
  if (el.dataset.mood !== m) el.dataset.mood = m;
}
function buildSeats() {
  const box = $('seats'), n = T().seats.length;
  if (box.children.length !== n) box.replaceChildren(...Array.from({ length: n }, (_, i) => seatEl(i)));
}
const seatNode = i => $('seats').children[i];

// Where each seat sits: x as % of the table width, and a vertical anchor. Seat 0 (you) at the bottom, then
// clockwise, the way play moves. "above" and "below" hug the board, "mid" is level with it. Each layout is
// mirror-symmetric about the centre line.
const SPOTS = {
  p: { 2: [[50, 'hero'], [50, 'top']],
       6: [[50, 'hero'], [13, 'below'], [13, 'above'], [50, 'top'], [87, 'above'], [87, 'below']],
       9: [[50, 'hero'], [15, 'below'], [10, 'mid'], [15, 'above'], [35, 'top'], [65, 'top'], [85, 'above'], [90, 'mid'], [85, 'below']] },
  l: { 2: [[50, 'hero'], [50, 'top']],
       6: [[50, 'hero'], [15, 'below'], [15, 'above'], [50, 'top'], [85, 'above'], [85, 'below']],
       9: [[50, 'hero'], [26, 'bottom'], [9, 'mid'], [17, 'above'], [37, 'top'], [63, 'top'], [83, 'above'], [91, 'mid'], [74, 'bottom']] }
};
const SIDEWAYS = matchMedia('(orientation: landscape) and (max-height: 959px)');   // as in css/fit.css: the table left, the buttons right of it
const SPOT_CACHE = new Map();
let betsWanted = false;   // the places for the bets are looked for when you come to the table, or once the main page has been up a while: not while it loads
let PLACE = null;   // where things are on the table, in px from its corner: seats, bets, the pot's chips
let TZ = 1;         // the phone's own text size setting (Android: 1.3 is 130%). It multiplies every font size, also one set here
function readTextSize() {
  const z = parseFloat(getComputedStyle($('tz')).fontSize) / 100 || 1;
  if (z !== TZ) { TZ = z; document.documentElement.style.setProperty('--tz', z); }
}
function layout() {
  readTextSize(); renderPlaying();
  fitNow();   // the buttons' texts first: they decide how high the table is
  const tb = $('table'), w = tb.clientWidth, h = tb.clientHeight, n = T().seats.length;
  if (!w || !h) return;
  const tight = h < 320 || w < 300;   // a low or very narrow table: thinner, narrower seats, so the board keeps its size
  tb.classList.toggle('tight', tight);
  const big = parseFloat(getComputedStyle(tb).getPropertyValue('--k')) || 1;   // big monitors: how much larger (css/fit.css)
  const portrait = h > w * 0.9 && !(SIDEWAYS.matches && h < 360), spots = SPOTS[portrait ? 'p' : 'l'][n];
  const wide = (innerWidth > innerHeight && h < w * 1.12) || (w >= 480 && h < w * .97), upright = h > w && !wide;   // a phone held sideways, a laptop: every bet has its own place here too, and the board's cards take what is left
  const phone = wide && h < 440, low1 = wide && h < 360;   // phones sideways, and the smallest of them: everything a little lower, so the board's cards stay easy to read
  const st = tb.style, NINE = 0.93;   // nine on an upright phone: the players a little smaller, so the board has air beside it
  // a low table is limited by its height, but its seats still need the width a stack of 19,900.00 can be read at
  const lowKey = [w, h, n].join(), held = !wide && w < 480 && innerHeight > innerWidth, lower = held && SMALLER.has(lowKey);   // a small upright phone where smaller cards alone do not make the room (found below)
  const less = (wide && (n === 9 || h < 340)) || lower ? 0.9 : 1;   // nine sideways, and everybody on a very low screen: the players a little smaller, and their letters half as much, so the table has air
  const sw = Math.round(less * (tight ? clamp(w * (n === 9 ? 0.19 : 0.25), 48, 72) : clamp(Math.min(w * (n === 9 ? (portrait ? 0.19 * NINE : 0.12) : portrait ? 0.25 : 0.14), h * 0.24), n === 9 && portrait ? 60 : 62, 132 * big)));
  const sc = Math.round(clamp(Math.min(sw * 0.38, h * (portrait ? 0.06 : 0.085)), less < 1 ? 17 : 20, 48 * big));
  const hc = Math.round(clamp(Math.min(w * 0.16, h * (low1 || lower ? 0.112 : phone ? 0.125 : 0.14)), (wide && tight) || lower ? 33 : 38, 96 * big));
  const pf = (tight ? 1 : clamp(sw / 100, n === 9 && portrait ? 0.95 : 1, 1.6)) * (1 + less) / 2;   // larger seats have larger letters
  // a changed variable restyles the whole table: written only when it is another value
  const put = (k, v) => { if (st.getPropertyValue(k) !== v) st.setProperty(k, v); };
  put('--sw', sw + 'px'); put('--sc', sc + 'px'); put('--hc', hc + 'px'); put('--pf', pf.toFixed(2));
  const boxes = [...$('seats').children];
  if (!boxes.length) return;
  // the tallest seat sets the room: an empty seat (one that is out of a tournament) is shorter than the rest
  // robot faces grow up to 30% bigger, as far as the seat's own width allows (the face may not reach past the seat's left edge,
  // so the seats and the board keep their places)
  put('--avk', clamp((sw / 2 - sc * 0.13) / (sc * 1.18), 1, 1.3).toFixed(3));
  const others = boxes.slice(1), sH = Math.max(...others.map(b => b.offsetHeight)), sW = Math.max(...others.map(b => b.offsetWidth)), hH = boxes[0].offsetHeight;
  // a winning card lifts by an eighth of its width: the top seats leave room for it inside the table
  const T0 = 2 + Math.ceil(sc * 0.13);
  // your own winning cards rise too (css: .hero .slot.hi): the board keeps that much room above them
  const topB = T0 + sH, heroT = h - 2 - hH - Math.ceil(hc * 0.08);
  // the pot and board sit in the middle of the felt (whose rail runs through the seats), so the table looks the
  // same above and below; they only move off-centre when that is the only way to keep clear of the seats
  const feltMid = (T0 + sH * 0.45 + h - hH * 0.45) / 2;
  const centreFor = bh => clamp(feltMid, topB + 4 + bh / 2, heroT - 4 - bh / 2);
  // nine at a narrow table: the outer top and bottom seats move out by what they would overlap the ones beside them
  const out = n === 9 && portrait ? clamp(sW + 1 - w * 0.2, 0, 6) : 0;
  const xOf = px => clamp(px / 100 * w + (px === 15 ? -out : px === 85 ? out : 0), sW / 2 + 2, w - sW / 2 - 2);
  // the felt runs under the seats, so they sit on its rail; on an upright phone it is wide, so the board lies inside the rail
  const side = Math.min(...spots.map(([px], i) => i ? xOf(px) : w / 2)), fx = Math.round(n === 2 ? w * (portrait ? 0.03 : 0.1) : side * (portrait ? 0.36 : low1 && n === 6 ? 0.45 : 0.85));
  const ft = Math.round(T0 + sH * 0.45), fb = h - Math.round(hH * 0.45), RAIL = 12;
  const fr = n === 9 && portrait && h < 460 ? 64 : 999;   // nine players on a small phone: squarer corners, so there is felt for everyone's chips
  put('--fr', fr + 'px');
  // half the width of the felt, y px from the top of the table
  const feltHalf = y => { const W = w - 2 * fx, r = Math.min(W / 2, (fb - ft) / 2, fr), over = Math.abs(y - (ft + fb) / 2) - ((fb - ft) / 2 - r); return W / 2 - r + (over <= 0 ? r : over < r ? Math.sqrt(r * r - over * over) : 0); };
  const line = tight || phone ? 12 : 14 * pf, gap = tight || phone ? 3 : 5, tour = sngMode() || mttMode();
  // above the pot is free room as high as a pile (`up`); side pots and the blind level have a line each. On a table without room for that,
  // the board keeps its size instead, and the two lines take turns in one place
  const pileW = bc => clamp(bc * 0.42, 13, 40 * big), pileH = bc => pileW(bc) * CHIPS.height(4) - 4;
  function solve(up, two, cap) {
    const blockH = bc => bc * 1.4 + (bc * 0.36 + 6) + line + gap * 2 + (tight ? 3 : 6) + bc * 0.12 + (two ? line + gap : 0) + (up ? pileH(bc) : 0);   // pot, lines, board and the gaps, and room for a winning card to lift
    let bc = Math.round(Math.min(w * 0.15, h * 0.15, 104 * big, cap)), ys = null, cy = (topB + heroT) / 2;
    const place = (bt, bb) => spots.map(([, a]) => a === 'hero' ? h - 2 - hH / 2 : a === 'top' ? T0 + sH / 2 : a === 'bottom' ? h - 2 - sH / 2 : a === 'mid' ? cy
      : a === 'above' ? Math.max(T0 + sH / 2, bt - 6 - sH / 2) : Math.min(h - 2 - sH / 2, bb + 6 + sH / 2));
    for (; bc > 26; bc--) {
      const bh = blockH(bc); cy = centreFor(bh); const bt = cy - bh / 2, bb = cy + bh / 2;
      if (bt < topB + 4 || bb > heroT - 4) continue;
      ys = place(bt, bb);
      // the cards lie on the felt, inside the rail, corners too (not on the very smallest screens: there they would be too small to read)
      let room = bc > 34 ? 2 * (Math.min(feltHalf(bb), feltHalf(bb - bc * 1.4)) - RAIL) : w - 4;
      // seats that end up level with the board limit how wide it can be
      spots.forEach(([px, a], i) => {
        if (a === 'hero') return;
        if (ys[i] + sH / 2 < bt - 4 || ys[i] - sH / 2 > bb + 4) return;
        const x = xOf(px), edge = x > w / 2 ? x - sW / 2 - w / 2 : w / 2 - (x + sW / 2);
        room = Math.min(room, 2 * edge - (tight ? 6 : n === 9 && portrait ? 22 : 12));
      });
      if (5 * bc + 4 * bc * 0.08 <= room) break;
    }
    if (!ys || bc <= 26) { bc = 26; const bh = blockH(bc); cy = topB + 4 + bh / 2 <= heroT - 4 - bh / 2 ? centreFor(bh) : (topB + heroT) / 2; ys = place(cy - bh / 2, cy + bh / 2); }
    return { bc, cy, ys, up, two };
  }
  // the largest cards that leave the pot its 8px, where your own seat holds the board up (found below)
  const capKey = [w, h, n, sH, hH, tight].join(), cap = CARD_CAP.get(capKey) || Infinity;
  const least = solve(false, false, cap); let fits = [[true, tour], [false, tour], [true, false]].map(o => solve(...o, cap)).find(r => r.bc >= least.bc - 1) || least;
  if (wide) { fits = { ...least, up: true, two: false }; }
  // sideways: the top player's bet, the pot with its chips on top, the line, the board and your own bet lie under each other. At a table of nine the two bets at the top have the pot's chips between them
  const roofW = T0 + sH - (tight ? 9 : 20 * pf), heroW = h - 2 - hH, betW = tight ? 10 : low1 ? 11 : held ? Math.round(clamp(sc * .5, 11, 26) * 2) / 2 : Math.round(clamp(sc * .5, 11, 26) * (n === 9 ? 1.15 : phone ? 1.06 : 1.15) * 2) / 2, bets = (phone && (n !== 9 || low1)) || (held && h < 480) ? 3 : 4, betH = betW * CHIPS.height(bets) + 10 * pf * TZ + 1, highW = h > 480 ? 4 : held || (phone && (n !== 9 || low1)) ? 2 : 3;
  // and beside the board is room for the bets of the players at the sides
  const betsW = Math.max(betW * 2 + 2, (phone ? 33 : 46) * pf * TZ), besideW = n === 2 ? 1e4 : n === 9 ? w / 2 - xOf(spots[2][0]) - sW / 2 - betsW - (phone ? 10 : 16) : w / 2 - xOf(spots[1][0]) - sW * .46 - betsW / 2 - 8;
  if (wide) fits.bc = Math.min(least.bc, cap, Math.round(h * .125), Math.max(phone && n === 9 ? 31 : 38, Math.floor(besideW / 2.66)));
  const overPot = bc => { const p = pileW(bc) * CHIPS.height(highW) - 2; return n === 9 ? Math.max(betH + 7, p + 3) : betH + 7 + p; }, underBoard = betH + 11;
  const crowded = (bc, air = 0) => air + overPot(bc) + bc * .36 + 6 + line + gap * 2 + bc * 1.52 + underBoard > heroW - roofW;
  // a small upright phone, where the bets would not all find their places beside cards this large: the same there. Cards down to 28px, then the players smaller too
  const slim = held && n > 2 && crowded(solve(false, false, Infinity).bc, 36), packed = wide || slim;
  if (slim) { fits = { ...solve(false, false, Infinity), up: true, two: false }; fits.bc = Math.min(fits.bc, cap, n === 6 ? Math.max(28, Math.round(h * .115)) : 99); }
  if (packed) while (fits.bc > (slim ? 28 : 25) && crowded(fits.bc)) fits.bc--;
  const small = () => { if (SMALLER.size > 60) SMALLER.clear(); SMALLER.add(lowKey); return layout(); };
  if (slim && !lower && crowded(fits.bc)) return small();
  if (wide && n === 9) fits.bc = Math.max(Math.min(fits.bc, 28), Math.round(fits.bc * .92));   // a little smaller than they could be, for the same reason, but always easy to read
  const { bc, cy, ys } = fits, two = fits.two || !tour;
  tb.classList.toggle('turns', !two);
  boxes.forEach((el, i) => {
    const x = spots[i][1] === 'hero' ? w / 2 : xOf(spots[i][0]);
    el.style.left = x + 'px'; el.style.top = ys[i] + 'px';
  });
  put('--bc', bc + 'px');
  put('--fi', `${ft}px ${fx}px ${h - fb}px`);
  // the board is measured where it is now, and moved once
  const was = parseFloat(st.getPropertyValue('--cy')) || 0;
  if (!was) st.setProperty('--cy', cy + 'px');
  // the pot's name as wide as it will be: from its letters, so nothing has to be measured again
  const h0 = H(), edgeX = n === 6 && upright ? Math.min(...spots.slice(1).map(([x]) => xOf(x))) : 0,
    capX = edgeX ? Math.max(48, w / 2 - edgeX - sw * .46 - Math.max(23, 23 * pf * TZ) - 6) : Infinity, half0 = Math.min(capX, Math.max(bc, potHalf(h0 ? E.potTotal(h0) : 0, bc))), half = Math.min(capX, w < 380 ? Math.ceil(half0 / 4) * 4 : Math.ceil(half0 / 12) * 12), pw = pileW(bc);   // in steps, so the bets keep their places while the pot grows
  const from = was || cy, middle = () => packed ? centreWide(cy - from, roofW + overPot(bc), heroW - underBoard, cy, topB, heroT) : centreBoard(cy, cy - from, fits.up ? pileH(bc) : 0, half);
  let to = middle();
  // no room for 8px both over the pot and under the board: the seats beside you that hold the board up go down by what is missing, as far as they can
  if (potLack > 0.5 && !packed) {
    let moved = false;
    spots.forEach(([, a], i) => { const y = a === 'below' ? Math.min(h - 2 - sH / 2, ys[i] + Math.ceil(potLack)) : ys[i]; if (y > ys[i]) { ys[i] = y; boxes[i].style.top = y + 'px'; moved = true; } });
    if (moved) to = middle();
  }
  if (slim && !lower && potLack > 0.5 && bc <= 28) return small();
  if (potLack > 0.5 && bc > (wide ? 20 : slim ? 28 : 30)) { if (CARD_CAP.size > 60) CARD_CAP.clear(); CARD_CAP.set(capKey, bc - 1); return layout(); }   // cards a pixel smaller, until it has them
  // the game's pop-up pills sit level with the board's cards, not with the pot and cards together
  const t = tb.getBoundingClientRect(), at = e => { const b = e.getBoundingClientRect(); return { l: b.left - t.left, r: b.right - t.left, t: b.top - t.top + to - from, b: b.bottom - t.top + to - from }; };
  const board = at($('board')), pot = at($('pot')); { const d = potTop(); pot.t -= d; pot.b -= d; }
  // on an upright screen, while there are no side pots, the pot and the level stand lower, in the line kept free for them (nine in a cash game: the pot stays clear of the chips beside it)
  const pd = upright && !slim && two && (n !== 9 || tour) ? $('sidepots').offsetHeight + (tight ? 3 : 5) : 0; potDown = pd; put('--pd', pd + 'px');
  put('--by', +((board.t + board.b) / 2).toFixed(2) + 'px'); put('--th', Math.floor(2 * (heroT - (board.t + board.b) / 2) - 8) + 'px');
  put('--cy', to + 'px');
  // the pot's chips stand on top of its name, as high as the room under the top players' boxes allows; beside it only where there is none
  const POT_AIR = -2, potH = k => pw * CHIPS.height(k) + POT_AIR, above = pot.t - (T0 + sH - (tight ? 9 : 20 * pf)) - (n % 2 ? 2 : clamp(sc * .5, 11, 26) * CHIPS.height(4) + 10 * pf * TZ + 12);
  const fit = room => packed ? highW : upright && [4, 3, 2].find(k => potH(k) <= room) || 0, high = fits.up && !packed ? 4 : fit(above), low = (high && n !== 9) || tb.classList.contains('sides') ? 0 : pd, live = n === 9 ? low : 0, up = high || (low && fit(above + low));   // (on small phones they fit only while the pot stands low)
  const key = [w, h, n, bc, to, pd, low, sw, sc, hc, ys.join(), up, tight, half, TZ].join('|');
  if (!PLACE || PLACE.key !== key || (betsWanted && !PLACE.bet)) {
    PLACE = { key, w, h, up, pw, tight, pf, sH, sW, high: packed ? bets : 4, held, apart: slim && n === 9 ? 16 : 2, wide: packed && { roof: roofW + overPot(bc), floor: heroW - underBoard, above: topB, below: heroT } };
    PLACE.seats = boxes.map((el, i) => { const p = el.children[i ? 2 : 1]; return { x: i ? xOf(spots[i][0]) : w / 2, y: ys[i], top: ys[i] - (i ? sH : hH) / 2, plate: ys[i] - el.offsetHeight / 2 + p.offsetTop + p.offsetHeight / 2 }; });
    // labels may be a little wider than their player, but never reach the next one's
    { let room = 18; const p = PLACE.seats; for (let i = 1; i < p.length; i++) for (let k = i + 1; k < p.length; k++) if (Math.abs(p[i].y - p[k].y) < sH * .5) room = Math.min(room, Math.abs(p[i].x - p[k].x) - sW); const v = clamp(Math.floor(room - 2), 0, 16) + 'px'; if (tb.style.getPropertyValue('--tw') !== v) { tb.style.setProperty('--tw', v); FITTED = new WeakMap(); } }
    PLACE.pot = { cap: capX, bc, y: up ? pot.t - POT_AIR : pot.b, half, top: up ? pot.t + low - potH(up) : pot.t, t: pot.t + live, air: fits.up && !packed ? pileH(bc) : 0 };
    const old = SPOT_CACHE.get(key);
    if (old) Object.assign(PLACE, old);
    else if (betsWanted) placeBets({ half: half + (up ? 0 : pw + 4), board, pot: { ...pot, t: pot.t + live, b: pot.b + live }, feltHalf, low: n === 9 ? 0 : pd, ft, fb, RAIL, heroHalf: Math.max(sW * 0.625, hc * 0.9), hH, bc, wide: (wide || (slim && n === 6)) && betW, high: packed ? bets : 4 });
    if (SPOT_CACHE.size > 30) SPOT_CACHE.clear();
    if (PLACE.bet) { const { bet, cw, tw, solid, letter } = PLACE; SPOT_CACHE.set(key, { bet, cw, tw, solid, letter }); layBets(); }
  }
  potSize();
  { const el = $('toast'), key = [bc, tb.style.getPropertyValue('--th'), TZ].join(); if (el.classList.contains('on') && el.dataset.fit !== key) { el.dataset.fit = key; fitToast(el, /^Level /.test(el.textContent)); } }
  fitAll();   // last: how much room the blinds line has depends on where it ends up
}
// A place on the felt for each player's bet: the nearest free spot between the player and the middle, clear of every
// seat, the board, the pot and each other. Places left and right mirror each other. Looked for only when the table changes size or shape
let around = null, step = 0;   // steps away from a point, the nearest first
function placeBets(o) {
  const small = PLACE.w < 380 && PLACE.seats.length === 9, by = small ? 2 : 3;
  if (step !== by) { step = by; around = []; for (let y = -180; y <= 180; y += by) for (let x = -180; x <= 180; x += by) { const d = Math.hypot(x, y); if (d <= 180) around.push([x, y, d]); } around.sort((a, b) => a[2] - b[2]); }
  const { w, h, seats, sW, sH, pf } = PLACE, upright = (h > w || PLACE.held) && !o.wide, n = seats.length, cx = w / 2, cyB = (o.board.t + o.board.b) / 2, sc = parseFloat($('table').style.getPropertyValue('--sc'));
  const lineW = o.wide ? Math.max(62 * pf * TZ, o.bc * 1.3) : sngMode() || mttMode() ? 62 * pf * TZ * (PLACE.tight ? .9 : 1) : o.bc * (n === 6 ? 1.3 : 2.1);   // (cash: only side pots, which get shorter beside a bet: fitPots)
  const middle = i => n === 9 && upright && (i === 2 || i === 7);   // the two in the middle of the long sides
  // a seat ends a strip below its box (css: --un); these players' chips may lie in it
  const first = Math.min(...seats.slice(1).map(s => s.y)), top = i => i > 0 && (o.wide ? n !== 9 || i === 4 || i === 5 : n > 2 && upright) && seats[i].y < first + 2;
  const corner = i => upright && ((n === 6 && Math.abs(cx - seats[i].x) > sW && cyB - seats[i].plate > sH * .6) || (n === 9 && (i === 3 || i === 6)));   // the upper ones at the sides
  const lower = i => n === 6 && upright && Math.abs(cx - seats[i].x) > sW && seats[i].plate - cyB > sH * .6;   // and the two beside you, their mirror image
  const strip = i => top(i) || corner(i) || (n === 9 && h <= w) || o.wide ? PLACE.tight ? 9 : 20 * pf : 0;
  const box = (l, t, r, b) => ({ l, t, r, b }), blocks = seats.map((s, i) => i ? box(s.x - sW / 2 - (small ? 2 : 6), s.y - sH / 2 - 2, s.x + sW / 2 + (small ? 2 : 6), s.y + sH / 2 + 1 - strip(i)) : box(cx - o.heroHalf - 8, h - 2 - o.hH - 6, cx + o.heroHalf + 8, h));
  blocks.push(box(o.board.l - 3, o.board.t - o.bc * 0.12 - 2, o.board.r + 3, o.board.b + 3), box(cx - o.half - 3, PLACE.pot.t - 2, cx + o.half + 3, o.pot.b + 2), box(cx - o.half + 3, o.pot.b, cx + o.half - 3, o.pot.b + 2 + o.low), box(cx - PLACE.pw * 1.5 - 4, PLACE.pot.top - 2, cx + PLACE.pw * 1.5 + 4, o.pot.b),
    ...(n === 9 && upright && !PLACE.tight && (sngMode() || mttMode()) ? [box(cx - lineW, o.pot.b, cx + lineW, o.pot.b + 5 + 14 * pf), box(cx - o.bc * 1.4, o.pot.b, cx + o.bc * 1.4, o.board.t)] : [box(cx - (n === 9 && upright ? Math.min(lineW, o.bc * 1.4) : lineW), o.pot.b, cx + (n === 9 && upright ? Math.min(lineW, o.bc * 1.4) : lineW), o.board.t)]));   // under the pot: the line with the side pots or the level
  const free = (x, y, W, H2) => { const l = x - W / 2, r = x + W / 2, t = y - H2 / 2, b = y + H2 / 2; return l > 1 && r < w - 1 && t > 1 && b < h - 1 && !blocks.some(k => k.l < r && k.r > l && k.t < b && k.b > t); };
  // chips lie nearer to the player who bet them than to anybody else, or not at all: a wrong owner is worse than none
  const gap = (x, y, W, H2, k) => Math.hypot(Math.max(k.l - x - W / 2, x - W / 2 - k.r, 0), Math.max(k.t - y - H2 / 2, y - H2 / 2 - k.b, 0));
  const place = seats.map((s, i) => i ? box(s.x - sW / 2, s.y - sH / 2, s.x + sW / 2, s.y + sH / 2 - (PLACE.tight ? 9 : 20 * pf)) : box(cx - o.heroHalf, h - 2 - o.hH, cx + o.heroHalf, h));   // (without the empty strip under the box)
  // asked for the room kept for it, and for what is seen of a small bet (one or two chips), which fills only the middle of that room
  const near = (i, x, y, W, H2) => { const g = gap(x, y, W, H2, place[i]) - 1; for (let k = 0; k < n; k++) if (k !== i && gap(x, y, W, H2, place[k]) < g) return false; return true; };
  const mine = (i, x, y, W, H2) => near(i, x, y, W, H2) && near(i, x, y, W * .5, H2 * .5) && near(i, x, y, W * .5, H2 * .8);
  // the free place nearest to (ix, iy). pair: its mirror image has to be free too, and it stays on its own side
  function find(ix, iy, W, H2, pair, reach, lean = 0, own = -1) {
    let best = null, low = Infinity;
    for (const [ox, oy, far] of around) {   // from near to far: the first ones found are the best
      if (far >= low || far > reach) break;
      const x = ix + ox, y = iy + oy; if ((pair && x + W / 2 > cx - 1) || y - H2 / 2 < o.ft - 30 || y + H2 / 2 > o.fb + 30) continue;
      const half = o.feltHalf(y), out = Math.abs(x - cx) + W / 2, inner = out <= half - o.RAIL && y - H2 / 2 > o.ft + o.RAIL && y + H2 / 2 < o.fb - o.RAIL, d = far + (inner ? 0 : 26) + (lean ? (x - cx) * lean > 0 ? 0 : 3 : 0);
      if (d >= low || (!inner && (out > half + 2 || y - H2 / 2 < o.ft || y + H2 / 2 > o.fb)) || !free(x, y, W, H2) || (pair && !free(w - x, y, W, H2)) || (own >= 0 && !mine(own, x, y, W, H2))) continue;   // never off the table
      best = { x, y, inner }; low = d;
    }
    return best;
  }
  const letter = 10 * pf * TZ, base = clamp(sc * 0.5 / (n === 9 && upright ? 0.93 : 1), 11, 26);   // (the chips keep their size)
  const sizes = [];
  for (const k of o.wide ? [o.wide / base, .8] : n === 9 && upright ? [1.3, 1.15, 1, .8] : [1.6, 1.3, 1, .8]) for (const tw of o.wide ? [46, 36, 33, 27] : [46, 36, 27]) {
    if (n === 6 && upright && k > (w < 380 ? 1 : 1.3)) continue;   // larger ones would fit, but look too heavy
    if (n === 2 && upright && k > 1.3) continue;   // the same size in every game
    if (small && (k > 1 || (k === 1 && tw > 36))) continue;   // no use trying
    if ((k === 1.6 && tw < 46) || ((k === 1.3 || k === 1.15) && tw < 36) || (k === .8 && tw > 36)) continue;
    const cw = Math.round(base * k * 2) / 2, t = tw * pf * TZ, tall = cw * CHIPS.height(o.high);
    // the amount under the chips, or beside them where the room is low
    sizes.push({ k, cw, tw: t, shapes: [[Math.max(cw * 2 + 2, t), tall + letter + 1, false], [cw * 2 + 4 + t, Math.max(tall, letter), true]] });
  }
  // Players on the left and right share their places in mirror image, so only the left is worked out: every free spot there, and then who gets which.
  // Whoever chooses first can take the only place another one has, so every order is tried and the one with the shortest ways wins
  const orders = (function all(a) { return a.length < 2 ? [a] : a.flatMap((x, k) => all([...a.slice(0, k), ...a.slice(k + 1)]).map(r => [x, ...r])); })(Array.from({ length: Math.ceil(n / 2) - 1 }, (_, k) => k + 1));
  const solid = blocks.length, reach = Math.round(sH * 1.1 + 20); let got = null;
  for (const z of sizes) {
    blocks.length = solid; const bet = Array(n).fill(null); let cost = (n === 9 && (upright || o.wide) ? 8 : 45) * sizes.indexOf(z);   // smaller chips count as a longer way
    if (got && cost >= got.cost) break;
    const ideal = (i, [W, H2]) => { const s = seats[i], dx = cx - s.x, dy = cyB - s.plate;
      if (o.wide) {
        const under = s.y + sH / 2 - strip(i) + H2 / 2 + 3, over = s.y - sH / 2 - H2 / 2 - 3, to = Math.sign(dx);
        if (i === 0) return [cx, Math.round(h - 2 - o.hH - 7 - H2 / 2)];
        if (Math.abs(dx) < 1 || (n === 9 && (i === 4 || i === 5))) return [Math.round(s.x), Math.round(under)];   // at the top: straight under the box
        if (n === 9 && (i === 2 || i === 7)) return [Math.round(s.x + to * (sW / 2 + W / 2 + 8)), Math.round(s.plate)];   // at the sides: beside it
        if (n === 9 && (i === 1 || i === 8)) return [Math.round(s.x), Math.round(over)];   // beside you: above their cards
        return [Math.round(s.x + to * sW * .46), Math.round(dy > 0 ? under : over)];   // at the corners: diagonally, towards the middle
      }
      // nine: the top players' chips under their boxes, everybody else's on the inner side: the two beside you off the corner of their cards, and the two in the middle have them beside
      // their cards, on the inner side, just above the board
      if (n === 9 && upright && (i === 1 || i === 8)) return [Math.round(s.x + Math.sign(dx) * (sW / 2 + 5)), Math.round(s.y - sH / 2 - H2 / 2 - 3)];
      if (middle(i)) return [Math.round(s.x + Math.sign(dx) * (sW / 2 + W / 2 + 9)), Math.round(o.board.t - o.bc * .12 - 3 - H2 / 2)];
      if (n === 6 && corner(i)) return [Math.round(s.x + Math.sign(dx) * sW * .46), Math.round(s.y + sH / 2 - strip(i) + H2 / 2 + 2)];   // the upper players at the sides: diagonally below the box
      if (lower(i)) return [Math.round(s.x + Math.sign(dx) * sW * .46), Math.round(s.y - sH / 2 - H2 / 2 - 3)];
      if (top(i) && !corner(i)) return [Math.round(s.x), Math.round(s.y + sH / 2 - strip(i) + H2 / 2 + 7)];
      if (n === 9 && corner(i)) return [Math.round(s.x + Math.sign(dx) * (sW / 2 + W / 2 + 8)), Math.round(Math.min(s.y + sH / 2 - strip(i) + H2 * .3, PLACE.pot.t - 3) - H2 / 2)];   // beside the box, a little lower, and over the pot's line
      const k = Math.min(Math.abs(dx) > 1 ? (sW / 2 + W / 2 + 6) / Math.abs(dx) : 9, Math.abs(dy) > 1 ? (sH / 2 + H2 / 2 + 4) / Math.abs(dy) : 9, 1);
      // from a corner seat inwards and past the plate, not beside it: there it would be next to somebody else
      if (n > 2 && Math.abs(dx) > sW * .6 && Math.abs(dy) > sH * .6) return [Math.round(s.x + Math.sign(dx) * (sW / 2 + W * .3)), Math.round(s.y + Math.sign(dy) * (sH / 2 + H2 * .4))];
      return [Math.round(s.x + dx * k), Math.round(s.plate + dy * k)]; };
    const put = (j, x, y, [W, H2, row]) => { bet[j] = { x, y, row }; blocks.push(box(x - W / 2 - 2, y - H2 / 2 - 2, x + W / 2 + 2, y + H2 / 2 + 2)); };
    for (const [i, lean] of n % 2 === 0 ? [[n / 2, 1], [0, -1]] : [[0, -1]]) { let done = false; for (const sh of z.shapes) { const [ix, iy] = ideal(i, sh), p = find(ix, iy, sh[0], sh[1], false, reach, lean, i); if (p) { put(i, p.x, p.y, sh); cost += Math.hypot(p.x - ix, p.y - iy) + (p.inner ? 0 : 26) + (sh[2] && n === 6 ? 60 : 0); done = true; break; } } if (!done) cost += 1e4; }
    if (n > 2) {
      const by = small ? 2 : 3, at = orders[0].reduce((l, i) => (l[i] = [], l), []);
      for (const sh of z.shapes) {
        const [W, H2, row] = sh, want = orders[0].map(i => [i, ...ideal(i, sh)]);
        for (const [i, x, y] of want) if ((upright || o.wide) && x + W / 2 <= cx - 1 && cx - x + W / 2 <= Math.min(o.feltHalf(y - H2 / 2), o.feltHalf(y + H2 / 2)) + 2 && free(x, y, W, H2) && free(w - x, y, W, H2) && mine(i, x, y, W, H2)) at[i].push([x, y, row ? 150 : 0, sh]);
        for (let y = Math.ceil(o.ft + H2 / 2); y + H2 / 2 <= o.fb; y += by) { const half = o.feltHalf(y), dry = y - H2 / 2 > o.ft + o.RAIL && y + H2 / 2 < o.fb - o.RAIL;
          for (let x = Math.ceil(cx - half - 2 + W / 2); x + W / 2 <= cx - 1; x += by) if (free(x, y, W, H2) && free(w - x, y, W, H2)) for (const [i, ix, iy] of want) { const d = Math.hypot(x - ix, y - iy) + (dry && cx - x + W / 2 <= half - o.RAIL ? 0 : 26) + (row ? 150 : 0) + (n === 6 && corner(i) && y - H2 / 2 < seats[i].y + sH / 2 - strip(i) - 4 ? 50 : 0);   // the amount belongs under the chips: beside them only where there is no other way
            if (d < reach + 226 && mine(i, x, y, W, H2)) at[i].push([x, y, d, sh]); } }
      }
      for (const l of at) if (l) l.sort((a, b) => a[2] - b[2]);
      let best = null;
      for (const order of orders) {
        const took = []; let sum = 0;
        for (const i of order) { const p = at[i].find(p => took.every(q => Math.abs(p[0] - q[0]) >= (p[3][0] + q[3][0]) / 2 + PLACE.apart || Math.abs(p[1] - q[1]) >= (p[3][1] + q[3][1]) / 2 + 2)); if (p) { took.push(p); sum += p[2] * p[2] / 30; } else { took.push([-1e4, -1e4, 0, [0, 0]]); sum += 1e4; } }
        if (!best || sum < best.sum) best = { sum, took: order.map((i, k) => [i, took[k]]) };
      }
      cost += best.sum;
      for (const [i, p] of best.took) if (p[0] > 0) { put(i, p[0], p[1], p[3]); put(n - i, w - p[0], p[1], p[3]); }
    }
    if (!got || cost < got.cost) got = { bet, cost, ...z };
  }
  blocks.length = solid;
  // (what a long amount has to keep clear of, without the air around it)
  PLACE.solid = blocks.map((k, j) => { const a = j && j < n ? small ? 2 : 6 : j === n + 1 ? 1 : j ? 3 : 8; return { ...k, l: k.l + a, r: k.r - a }; }); PLACE.letter = letter;
  Object.assign(PLACE, { bet: got.bet, cw: got.cw, tw: got.tw });
}
// sideways: the pot's name starts at `roof` at the earliest and the board ends at `floor`; between them it splits the free room 58 : 42, as below
function centreWide(off, roof, floor, cy, above, below) {
  const t0 = $('table').getBoundingClientRect().top, up = roof - ($('pot').getBoundingClientRect().top - t0 - potTop() + off), b = $('board').getBoundingClientRect(), down = floor - (b.bottom - t0 + off);
  potLack = Math.max(0, up - down);
  return +(cy + (up > down ? (up + down) / 2 : clamp(above + (below - above - b.height) * .58 - (b.top - t0 + off), up, down))).toFixed(2);
}
// The board's cards sit a little below halfway between the seats above them and the seats below them (the free room
// splits 58 : 42, so the pot and level line above have room and the table looks balanced) (only seats the cards
// reach across count), so they never hug the heads below while there is room above. The pot stays 8px clear of
// any seat it reaches across.
// `pile`: how much room stays free above the pot
// `off` is how far the board still has to go to `cy`; returns where its middle should be
const CARD_CAP = new Map(), SMALLER = new Set();
let potDown = 0;   // how far the pot and the level stand below their places while there are no side pots
const potTop = () => parseFloat(getComputedStyle($('pot')).top) || 0;   // where they are now, also on the way
let potLack = 0;   // how many px the pot is short of those 8, where the seats below leave no room for both
function centreBoard(cy, off, pile = 0, half = 0) {
  const tb = $('table'), seats = [...$('seats').children].slice(1).filter(s => s.offsetParent);
  potLack = 0;
  if (!seats.length) return cy;
  const t0 = tb.getBoundingClientRect().top, R = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top - t0, b: r.bottom - t0 }; };
  const bd = R($('board')), pt = R($('pot')), low = potTop(); pt.t -= low; pt.b -= low; for (const a of [bd, pt]) { a.t += off; a.b += off; }
  pt.t -= pile; { const m = (pt.l + pt.r) / 2; pt.l = Math.min(pt.l, m - half); pt.r = Math.max(pt.r, m + half); }   // as wide as it can get, so the board stays put while the pot grows
  const mid = (bd.t + bd.b) / 2, across = (a, s) => s.l < a.r && s.r > a.l;
  const rs = seats.map(R), up = rs.filter(s => across(bd, s) && s.b <= mid), dn = rs.filter(s => across(bd, s) && s.t >= mid);
  // the pot (above the board) may not come closer than 8px to a seat it reaches across
  const potRoof = Math.max(0, ...rs.filter(s => across(pt, s) && s.b <= pt.t + 1).map(s => s.b));
  if (!up.length || !dn.length) { potLack = Math.max(0, potRoof + 8 - pt.t); return cy; }
  const above = Math.max(...up.map(s => s.b)), below = Math.min(...dn.map(s => s.t));
  const free = (below - above) - (bd.b - bd.t);
  let shift = (above + free * 0.58) - bd.t;
  shift = Math.max(shift, potRoof + 8 - pt.t);
  // nor may the board come closer than 8px to the seats below
  shift = Math.min(shift, below - 8 - bd.b);
  potLack = Math.max(0, potRoof + 8 - pt.t - shift);
  return Math.abs(shift) < 0.5 ? cy : +(cy + shift).toFixed(2);
}

// ---------- motion ----------
// Decoration only: the state is already settled when these run, and a timer cleans up each one even if the
// page runs animations late. None of it runs with reduced motion or in the tests' fast mode.
const motion = () => !RM.matches && !fast;
// What the table shows now. The state is settled the moment somebody acts; what you see follows it one step at a time: chips slide in front
// of the player, are pushed to the middle when the round is over, and go to the winner at the end. Every number about chips on the
// table (bets, pot, side pots) is written from here, when the chips are there. Without motion it is the state at once (settleChips)
let seen = { no: -1, log: 0, back: 0, street: '', bets: [], pot: 0, sides: [], due: [] };
let paying = false;    // the pot is on its way to the winners
let ride = 0;          // chips in the air belong to this number: settleChips takes them all out of the air
const potShown = () => seen.pot + (seen.air || 0) + seen.bets.reduce((a, b) => a + b, 0);
const later = (ms, fn) => { const r = ride; setTimeout(() => { if (r === ride) fn(); }, ms); };
// a player's chips as the screen has them: not yet what is being won, nor what is on its way back
function shownStack(i) {
  const t = T(), h = t.hand, p = h && h.players[i], due = (seen.no === (h ? h.no : 0) && seen.due[i]) || 0;
  if (!revealing || !p || !h.results || !h.results[i]) return t.seats[i].stack - due;
  return (h.startStacks ? h.startStacks[i] - p.total : t.seats[i].stack - h.results[i].won) - due;
}
function settleChips() {
  const h = H(), n = T().seats.length, over = h && h.phase === 'done';
  ride++; for (const e of $('chips').querySelectorAll('.air')) e.remove();
  const bets = Array.from({ length: n }, (_, i) => h && h.players[i] && !over ? h.players[i].bet : 0), total = !h || (over && !revealing) ? 0 : E.potTotal(h);
  seen = { no: h ? h.no : 0, log: h ? h.log.length : 0, back: h ? h.refunds.length : 0, street: h ? h.street : '', over, bets, pot: total - bets.reduce((a, b) => a + b, 0),
    sides: !h || (over && !revealing) ? [] : over ? h.pots : E.pots(h, true), due: Array(n).fill(0) };
  layBets();
}
// how wide an amount is under a bet, measured on the page itself (so the phone's own text size counts)
let ruler = null; const widths = new Map();
function textW(s) {
  const k = s + PLACE.pf + '/' + TZ; if (widths.has(k)) return widths.get(k);
  if (!ruler) { ruler = document.createElement('div'); ruler.className = 'bet'; ruler.setAttribute('aria-hidden', 'true'); ruler.append(document.createElement('b')); }
  if (!ruler.isConnected) $('chips').append(ruler);
  ruler.firstChild.textContent = s; const v = ruler.firstChild.getBoundingClientRect().width; ruler.remove();
  if (widths.size > 300) widths.clear(); if (v && (!document.fonts || document.fonts.status === 'loaded')) widths.set(k, v); return v;
}
// the bets and the pot's chips, where layout() found room for them
function layBets() {
  if (!PLACE || !PLACE.bet) return;
  const box = $('bets'), { bet, cw, tw } = PLACE, n = T().seats.length, st = $('chips').style;
  while (box.children.length > n) box.lastChild.remove();
  while (box.children.length < n) { const d = document.createElement('div'); d.className = 'bet'; d.innerHTML = '<span class="pile"></span><b></b>'; box.append(d); }
  if (st.getPropertyValue('--cw') !== cw + 'px') st.setProperty('--cw', cw + 'px');
  // an amount with no room under its chips: 200.00 as 200, then in few letters, then smaller
  const guess = s => [...s].reduce((a, c) => a + (/[.,]/.test(c) ? 2.8 : /[MBK]/.test(c) ? 8 : 6.2), 0) * PLACE.pf * TZ, long = s => guess(s) > tw + 2;
  const texts = bet.map((p, i) => { const full = seen.bets[i] > 0 ? chip(seen.bets[i]) : '', whole = full.replace(/\.00$/, ''); return !long(full) ? full : long(whole) ? brief(full).replace(/\.00$/, '') : whole; });
  const scale = texts.map(s => long(s) ? +(tw / guess(s)).toFixed(2) : 1), wide = texts.map((s, i) => s && bet[i] ? textW(s) * scale[i] + .5 : 0);
  // where each amount really lies: higher under a low pile
  const spot = bet.map((p, i) => { if (!p || !texts[i]) return null; CHIPS.draw(box.children[i].firstChild, seen.bets[i], 2, PLACE.high);
    const e = PLACE.letter, t = p.row ? 0 : cw * Math.max(...[...box.children[i].firstChild.children].map(c => +c.style.getPropertyValue('--h'))), b = p.y + (p.row ? e : t + 1 + e) / 2; return { t: b - e, b, top: b - e - 1 - t }; });
  for (let i = 0; i < n; i++) {
    const d = box.children[i], p = bet[i], a = seen.bets[i] || 0;
    d.classList.toggle('on', a > 0 && !!p); d.classList.toggle('row', !!p && p.row);
    if (p) { d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; }
    CHIPS.draw(d.firstChild, p ? a : 0, 2, PLACE.high);
    // a wide one lies a little beside its chips where one side has more room than the other, 4px clear of everything
    let size = 1, move = 0;
    if (wide[i] > cw * 2 + 2) {
      let l = tw / 2 + 1, r = l;
      if (!p.row) { const me = spot[i]; l = p.x - 2; r = PLACE.w - 2 - p.x;
        for (const k of PLACE.solid) if (k.t < me.b && k.b > me.t) { if (k.l >= p.x) r = Math.min(r, k.l - 4 - p.x); else if (k.r <= p.x) l = Math.min(l, p.x - k.r - 4); }
        spot.forEach((q, j) => { if (!q || j === i || q.top >= me.b || q.b <= me.t) return; const dx = bet[j].x - p.x, far = Math.abs(dx), to = q.t < me.b && q.b > me.t ? Math.max(far / 2 - 2, far - wide[j] / 2 - 4) : far - cw - 3; if (dx > 0) r = Math.min(r, to); else if (dx < 0) l = Math.min(l, to); });
        l = Math.max(l, tw / 2 - 1); r = Math.max(r, tw / 2 - 1); }
      const has = Math.min(wide[i], l + r); size = Math.min(1, has / wide[i]); move = has / 2 > l ? has / 2 - l : has / 2 > r ? r - has / 2 : 0;
    }
    const s = texts[i], b = d.lastChild, small = size * scale[i] < 1 ? `calc(10px * var(--pf, 1) * ${(Math.floor(size * scale[i] * 100) / 100)})` : '', to = Math.abs(move) > .5 ? `translateX(${move.toFixed(1)}px)` : '';
    if (b.textContent !== s) b.textContent = s;
    if (b.dataset.fs !== small) b.style.fontSize = b.dataset.fs = small;
    if (b.dataset.to !== to) b.style.transform = b.dataset.to = to;
    d.title = a > 0 ? chip(a) : '';
  }
  layPot();
}
function layPot() {
  const el = $('potpile'), { pw, up, pot, w } = PLACE;
  CHIPS.draw(el, seen.pot, up ? 3 : 2, up || 4, !up);
  if (el.style.getPropertyValue('--cw') !== pw + 'px') el.style.setProperty('--cw', pw + 'px');
  const k = el.children.length;
  [...el.children].forEach((c, i) => { c.style.left = (up ? w / 2 + (i - (k - 1) / 2) * (pw + 1) : w / 2 + (i % 2 ? 1 : -1) * (pot.half + 3 + pw / 2)) + 'px'; c.style.top = pot.y + 'px'; });
}
// half the width of the pot's name, from its letters
const potHalf = (sum, bc) => { const s = chip(sum); return (s.length + 3.5 - (s.match(/[.,]/g) || []).length * .45) * (bc * 0.27 + 3) * 0.3 * TZ + 15; };
// the pot's name and the line of side pots
// at a table of six its name never gets so wide that it would push the chips beside it off their places: larger pots get smaller letters
function potSize(total = H() ? potShown() : 0) {
  const p = PLACE && PLACE.pot, el = $('pot'), x = p ? potHalf(total, p.bc) : 0, v = p && x > p.cap ? (p.bc * .27 + 3) * Math.max(.6, (p.cap - 15) / (x - 15)) + 'px' : '';
  if (el.style.fontSize !== v) el.style.fontSize = v;
}
function drawPot() {
  const el = $('pot'), total = H() ? potShown() : 0, s = total > 0 ? 'Pot ' + chip(total) : '';
  if (el.textContent !== s) el.textContent = s;
  potSize(total);
  setPots(total > 0 ? seen.sides : []);
  if (PLACE && PLACE.bet) layBets();
}
// a stack of chips made for one trip
function pile(amount, cw) {
  const e = document.createElement('span'); e.className = 'pile'; e.style.setProperty('--cw', cw + 'px'); CHIPS.draw(e, amount, 2, 4);
  return e;
}
// moves chips over the table along points [x, y, size] and takes them away at the end
function slide(e, pts, ms, delay = 0, then = null) {
  // what sets off later is not there yet
  if (delay) { later(delay, () => slide(e, pts, ms, 0, then)); return; }
  e.classList.add('air'); $('chips').append(e);
  e.animate(pts.map(([x, y, k = 1]) => ({ transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(${k})` })), { duration: ms, easing: 'cubic-bezier(.35,.1,.25,1)', fill: 'both' });
  later(ms, () => { e.remove(); if (then) then(); });
}
const PUSH = 340, GATHER = 400;   // ms: chips in front of a player, bets to the middle
const potAt = () => [PLACE.w / 2, (PLACE.up ? PLACE.pot.y - PLACE.pw * .5 : PLACE.pot.y - 8) + ($('table').classList.contains('sides') ? 0 : potDown)];
const betAt = i => { const p = PLACE.bet[i]; return p ? [p.x, p.y - (p.row ? 0 : 5)] : potAt(); };
const plateAt = i => [PLACE.seats[i].x, PLACE.seats[i].plate];
// brings the chips in line with the state, step by step; returns how long until the middle has them all, when a betting round ended (else 0).
// from: when the first may move
function chipsFollow(anim, from = 0) {
  const h = H();
  if (paying) return 0;
  if (!anim || !motion() || !h || !PLACE || !PLACE.bet || (seen.no !== h.no && h.log.some(e => !/^(ante|sb|bb)$/.test(e.type)))) { settleChips(); return 0; }
  if (seen.no !== h.no) {
    ride++; for (const e of $('chips').querySelectorAll('.air')) e.remove();
    seen = { no: h.no, log: 0, back: 0, street: 'preflop', over: false, bets: h.players.map(() => 0), pot: 0, sides: [], due: h.players.map(() => 0) };
  }
  let at = from, land = from, blinds = 0;
  for (const e of h.log.slice(seen.log)) {
    if (e.type === 'fold') { foldCards(e.seat); continue; }
    if (!(e.amount > 0)) continue;
    const i = e.seat, ante = e.type === 'ante', d = e.type === 'sb' || e.type === 'bb' ? at + 120 * ++blinds : at;
    slide(pile(e.amount, PLACE.cw), [[...plateAt(i), .9], ante ? potAt() : betAt(i)], PUSH, d, () => { if (ante) seen.pot += e.amount; else seen.bets[i] += e.amount; drawPot(); bump(ante ? $('pot') : $('bets').children[i]); });
    land = Math.max(land, d + PUSH);
  }
  seen.log = h.log.length;
  const over = h.phase === 'done', closed = h.street !== seen.street || (over && !seen.over);
  seen.street = h.street; seen.over = over;
  if (!closed) return 0;
  // the round is over: a bet nobody called goes back to its player, the rest is pushed to the middle
  const back = h.refunds.slice(seen.back); seen.back = h.refunds.length;
  for (const r of back) seen.due[r.seat] += r.amount;
  if (land === from && !seen.bets.some(b => b > 0)) { seen.sides = over ? h.pots : E.pots(h, true); return 0; }
  if (land > from) land += 60;
  later(land, () => {
    for (const r of back) {
      seen.bets[r.seat] -= r.amount;
      slide(pile(r.amount, PLACE.cw), [betAt(r.seat), [...plateAt(r.seat), .9]], GATHER, 0, () => { seen.due[r.seat] = 0; writeStack(r.seat); });
    }
    const go = seen.bets.map((b, i) => [b, i]).filter(([b]) => b > 0), all = go.reduce((a, [b]) => a + b, 0);
    if (go.length) play('chip', .35);
    seen.bets = seen.bets.map(() => 0); seen.air = all;
    go.forEach(([b, i]) => slide(pile(b, PLACE.cw), [betAt(i), [...potAt(), PLACE.pw / PLACE.cw]], GATHER, 0));
    layBets();
    later(GATHER, () => { seen.pot += all; seen.air = 0; seen.sides = over ? h.pots : E.pots(h, true); drawPot(); if (all) bump($('pot')); });
  });
  return land + GATHER;
}
function writeStack(i) {
  const e = seatNode(i).querySelector('.stk'), s = chip(shownStack(i));
  if (e.dataset.cu) return;
  e.textContent = e.dataset.full = s; fitVal(e);
  if (i === 0) { const v = $('vCredit'); v.textContent = v.dataset.full = s; fitVal(v); }
}
function bump(el) {
  if (!motion()) return;
  const pot = el.id === 'pot', e = pot ? el : el.firstElementChild; if (!e) return;   // (an animation of its own starts again without the page being laid out in between)
  e.animate(pot ? [{ transform: 'none' }, { transform: 'scale(1.14)', boxShadow: '0 0 18px #f5c45199', offset: .45 }, { transform: 'none' }] : [{ transform: 'none' }, { transform: 'scale(1.06,.9)', offset: .4 }, { transform: 'none' }], { duration: pot ? 350 : 300, easing: 'ease-out' });
}
const here = r => { const t = $('table').getBoundingClientRect(); return [r.left - t.left + r.width / 2, r.top - t.top + r.height / 2]; };
// ---- cards that are put down
// a player who folds lowers their cards until more than half is behind the plate, and they turn pale (the filter of .seat.folded); they stay until the hand is over
function foldCards(i) {
  if (!motion()) return;
  const box = seatNode(i).querySelector('.hole');
  if (i === 0) box.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-7%)', opacity: 1, offset: .3 }, {}], { duration: 420, easing: 'ease-in-out' });
  else box.animate([{ transform: 'translate(calc(var(--w)*.49),0)' }, {}], { duration: FOLD, easing: 'cubic-bezier(.35,.1,.25,1)' });
}
const FOLD = 300, GONE = 160;
// a new hand: the cards of the last one fade where they lie. Gives back what keeps them there once the new hand is drawn (the board may move a little), or null
function cardsGo() {
  if (!motion() || view !== 'table') return null;
  const lay = [];
  for (const box of [...document.querySelectorAll('#seats .hole'), ...$('board').children]) {
    const slots = [...box.querySelectorAll(':scope>.slot')]; if (!slots.length) continue;
    // as they look now: their seat stops being a folded one in a moment
    const seat = box.matches('.hole'), old = document.createElement('div'); old.className = seat ? 'hole was' : 'was'; old.setAttribute('aria-hidden', 'true');
    if (seat) { old.style.transform = getComputedStyle(box).transform; old.style.left = box.offsetLeft + 'px'; old.style.top = box.offsetTop + 'px'; }
    for (const s of slots) { s.style.filter = getComputedStyle(s).filter; s.style.transition = 'none'; s.removeAttribute('data-code'); }
    const at = slots[0].getBoundingClientRect(); old.append(...slots); if (seat) box.after(old); else box.append(old); lay.push([old, slots[0], at]);
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: GONE, easing: 'ease-out', fill: 'both' });
    setTimeout(() => old.remove(), GONE + 20);
  }
  return lay.length ? () => { for (const [e, r, a] of lay.map(([e, s, a]) => [e, s.getBoundingClientRect(), a])) if (r.width) e.style.translate = `${a.left - r.left}px ${a.top - r.top}px`; } : null;
}
// ---- players come and go
const outward = i => { const s = PLACE.seats[i], k = s.x < PLACE.w * .4 ? -1 : s.x > PLACE.w * .6 ? 1 : 0; return [k * PLACE.sW * 1.3, k ? 0 : -PLACE.sH * 1.1]; };
// someone out of chips goes, away from the table; faceOnly: the plate stays and says which place they took
function leave(i, faceOnly) {
  if (!motion() || !PLACE || !PLACE.seats[i]) return;
  const c = seatNode(i).cloneNode(true), [dx, dy] = outward(i); c.removeAttribute('data-seat'); c.classList.add('going'); c.classList.remove('gone'); if (faceOnly) c.classList.add('faceonly');
  // their last cards fade as they go
  c.querySelector('.hole').animate([{ opacity: 1 }, { opacity: 0 }], { duration: GONE, easing: 'ease-out', fill: 'both' }); seatNode(i).querySelector('.hole').replaceChildren(); c.querySelector('.tag').remove(); c.querySelector('.mk').remove(); $('chips').append(c);
  c.animate([{ transform: 'translate(-50%,-50%)', opacity: 1 }, { opacity: 1, offset: .5 }, { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px)`, opacity: 0 }], { duration: 460, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'both' });
  setTimeout(() => c.remove(), 480);
}
function arrive(i) {
  if (!motion() || !PLACE || !PLACE.seats[i]) return;
  const [dx, dy] = outward(i);
  seatNode(i).animate([{ transform: `translate(-50%,-50%) translate(${dx}px,${dy}px)`, opacity: 0 }, { opacity: 1, offset: .5 }, { transform: 'translate(-50%,-50%)', opacity: 1 }], { duration: 440, delay: 260, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
}
let dealLead = 0;   // how long the table needs before the first card: the last cards gone, a player gone and a new one seated
// ---- the end of a hand: the pot goes in front of the winners, who then take it in; their stacks count up as it arrives
function payoutMotion(h) {
  if (!motion() || !PLACE || !PLACE.bet) { paying = false; settleChips(); drawPot(); return 0; }
  let end = 0;
  const first = [];
  h.pots.forEach((p, k) => { const at = 200 + k * 420, last = k === h.pots.length - 1;
    later(at, () => {
      seen.pot = Math.max(0, seen.pot - p.amount); seen.sides = last ? [] : h.pots.slice(k + 1); play('chip', .4);
      if (last) { paying = false; $('vPot').textContent = $('vPot').dataset.full = chip(0); }
      p.winners.forEach(w => slide(pile(p.shares[w], PLACE.pw), [potAt(), betAt(w), betAt(w), plateAt(w)], 1150, 0));
      drawPot();
    });
    p.winners.forEach(w => { if (first[w] == null) first[w] = at; }); end = at + 1150; });
  h.results.forEach((r, i) => {
    if (!r || r.won <= 0) return;
    const to = T().seats[i].stack, from = to - r.won, at = first[i] + 760;
    countUp(seatNode(i).querySelector('.stk'), from, to, at);
    if (i === 0) countUp($('vCredit'), from, to, at);
  });
  // who buys back in gets chips from outside
  if (sngMode()) for (const o of S.sng.lastRebuy) { const [dx, dy] = outward(o.seat), [x, y] = plateAt(o.seat);
    slide(pile(SNG.chips, PLACE.pw), [[x + dx, y + dy], [x, y]], 520, end); countUp(seatNode(o.seat).querySelector('.stk'), 0, SNG.chips, end + 420); }
  return end;
}
// a number that counts: the letters change, the text itself stays. A new text each time (textContent) made the browser go through the page's
// style rules for every number, the largest part of the work on the finish screen
function setNum(el, s) { const t = el.firstChild; if (t && t.nodeType === 3 && el.childNodes.length === 1) { if (t.data !== s) t.data = s; } else el.textContent = s; }
// chips in a Sit & Go or a tournament are whole numbers (an older saved game may still hold parts: they are shown); at a cash table they are money, with cents
const whole = () => sngMode() || mttMode(), plain = c => fmt(c).replace(/\.00$/, ''), chip = c => whole() ? plain(c) : fmt(c);
function countUp(el, from, to, delay) {
  const token = String(Math.random()), put = c => { const s = el.dataset.now = chip(whole() && c !== to ? Math.floor(c / 100) * 100 : c); setNum(el, el.dataset.brief ? brief(s) : s); };
  el.dataset.cu = token;
  const steps = 14;
  for (let k = 0; k <= steps; k++) setTimeout(() => {
    if (el.dataset.cu !== token) return;        // something newer has written this number
    put(Math.round(from + (to - from) * (k / steps)));
    if (k === steps) delete el.dataset.cu;
  }, delay + k * 40);
  put(from);
}
function popTag(tag) {
  if (motion()) tag.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
}

// Bring the table in line with the state. New cards appear in their places; returns how long that takes in ms.
// `later`: the chips are already following (or landed): they are left alone
function renderTable(anim, later = false) {
  const t = T(), h = t.hand, sp = anim && !RM.matches && !fast;
  buildSeats();
  const no = h ? h.no : 0, n = t.seats.length;
  const holeNew = [], flips = [], boardNew = [];
  t.seats.forEach((seat, i) => {
    const box = seatNode(i).querySelector('.hole');
    if (box.dataset.hand !== String(no)) { box.replaceChildren(); box.dataset.hand = no; }
    const p = h && h.players[i];
    const open = p && (i === 0 || (h.phase === 'done' && h.results[i] && h.results[i].shown));
    const codes = p ? p.cards.map(c => open ? c : '') : [];
    codes.forEach((code, k) => {
      const s = box.children[k];
      if (!s) { const ns = slotEl(code, k); box.append(ns); holeNew.push({ s: ns, k, i }); }
      else if (s.dataset.code !== code) { if (s.dataset.code === '' && code) flips.push({ s, code, i }); else { const ns = slotEl(code, k); s.replaceWith(ns); } }
    });
    while (box.children.length > codes.length) box.lastChild.remove();
  });
  const B = $('board');
  if (B.dataset.hand !== String(no)) { for (const b of B.children) { const s = b.querySelector(':scope>.slot'); if (s) s.remove(); } B.dataset.hand = no; }
  [...B.children].forEach((bs, k) => {
    const code = h && h.board[k];
    const s = bs.querySelector(':scope>.slot');
    if (code && (!s || s.dataset.code !== code)) { const ns = slotEl(code, 0); bs.replaceChildren(ns); boardNew.push({ s: ns, k }); }
    else if (!code && s) s.remove();
  });
  layout();
  // order: everybody's first card, everybody's second, then hands turned up, then the board street by street
  const from = i => h ? (i - h.button - 1 + n) % n : i;
  const fresh = holeNew.length > 0, chipsIn = later ? 0 : chipsFollow(anim, fresh ? dealLead : 0);
  let tm = fresh && sp ? dealLead : 0; dealLead = 0;
  let flipEnd = 0;
  // a card appears in its own place, at `at`. faceUp: face down first, then it turns over (your cards, the board)
  const show = (s, at, faceUp) => {
    s.style.setProperty('--d', at + 'ms'); s.classList.add('in');
    setTimeout(() => s.classList.remove('in'), at + 330);   // even if the page runs animations late
    if (!faceUp || !s.dataset.code) return;
    // turned at once, never seen turning, so its face can't show before the flip
    const cd = s.firstElementChild; cd.style.transition = 'none';
    s.classList.add('down'); void cd.offsetWidth; cd.style.transition = '';
    setTimeout(() => s.classList.remove('down'), at + 240);
    flipEnd = Math.max(flipEnd, at + 240 + 430);
  };
  if (sp && fresh) { for (const o of holeNew) show(o.s, tm + o.k * 90, o.i === 0); tm += 180; }   // the sound is the deck's, in deal()
  if (sp) tm = Math.max(tm, chipsIn);   // the bets are in the middle first
  if (flips.length) {
    // the showdown goes round the table from the left of the button, one player after the other
    if (sp) {
      const order = [...new Set(flips.map(f => f.i))].sort((a, b) => from(a) - from(b)), step = Math.min(340, 1500 / order.length); tm += 150;
      order.forEach((i, k) => setTimeout(() => { for (const f of flips) if (f.i === i) flip(f.s, f.code); play(k % 2 ? 'card1' : 'card2', .6); }, tm + k * step));
      tm += step * (order.length - 1) + 520;
    } else for (const f of flips) flip(f.s, f.code);
  }
  let street = -1;
  if (sp) for (const o of boardNew) {
    const g = o.k < 3 ? 0 : o.k;          // flop, turn, river
    if (street >= 0 && g !== street) tm += 650;   // an all-in run-out: a beat between streets
    street = g;
    show(o.s, tm, true); setTimeout(cardSound, tm + 60); tm += 140;
  }
  return sp ? Math.max(flipEnd, chipsIn, tm + (boardNew.length || holeNew.length || flips.length ? 260 : 0)) : 0;
}

const SHORT = n => n ? n.split(',')[0] : '';
// the label of a move is there for a second and a half
function fresh(el, h, i) {
  let k = -1; h.log.forEach((e, j) => { if (e.seat === i) k = j; }); const key = h.no + ':' + k;
  if (el._k !== key) { el._k = key; el._t = performance.now(); setTimeout(() => { const g = el.querySelector('.tag'); if (el._k !== key || !/^(Fold|Check|Call|Bet|Raise)\b/.test(g.textContent)) return; g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).onfinish = a => { a.target.cancel(); refreshSeats(); }; }, 1500); }
  return performance.now() - el._t < 1690;
}
// the winner's box says in turns what was won and with which hand
let turnsOf = null, turnNo = 0;
function takeTurns() {
  const h = H(), on = h && h.phase === 'done' && !revealing && !fast && view === 'table' && [...$('seats').children].some(el => el._two);
  if (!on) { clearInterval(turnsOf); turnsOf = null; turnNo = 0; return; }
  if (!turnsOf) turnsOf = setInterval(() => { turnNo++; for (const el of $('seats').children) if (el._two) { { const tag = el.querySelector('.tag'), two = el._two, text = two[turnNo % 2], fade = (a, b) => tag.animate([{ opacity: a }, { opacity: b }], { duration: 320, easing: 'ease-in-out', fill: 'both' });
    fade(1, 0).onfinish = () => { if (el._two === two) { tag.textContent = tag.dataset.full = text; fitVal(tag); } tag.getAnimations().forEach(a => a.cancel()); fade(0, 1).onfinish = e => e.target.cancel(); }; } } takeTurns(); }, 2600);
}
function refreshSeats() {
  if (holding && dueAll) dueTags = true;
  const tags = [], moved = markRects();
  const t = T(), h = t.hand, done = h && h.phase === 'done', final = done && !revealing;
  t.seats.forEach((seat, i) => {
    const el = seatNode(i), p = h && h.players[i], r = final && h.results[i];
    // a robot's level shows as dots after its name, in its own colour, on the plate that is always in front
    const nm = el.querySelector('.nm'); nm.textContent = ''; const nt = document.createElement('span'); nt.className = 'n'; nt.textContent = seat.name; nm.append(nt);
    if (seat.bot) { const lv = document.createElement('span'), on = (E.SKILLS[seat.skill] || E.SKILLS.regular).pips; lv.className = 'lv'; lv.setAttribute('aria-hidden', 'true'); lv.style.setProperty('--hue', hueOf(seat.name)); lv.innerHTML = [1, 2, 3].map(k => `<i${k <= on ? ' class="on"' : ''}></i>`).join(''); nm.append(lv); }
    el.title = seat.bot ? `${seat.name}: ${(E.STYLES[seat.style] || E.STYLES.solid).label} player, ${(E.SKILLS[seat.skill] || E.SKILLS.regular).label}` : 'You';
    if (i) paintFace(i);
    const stk = el.querySelector('.stk');
    // written only when it changes, and fitted at once: else the whole number would stand there until the next fitting, too wide for its box
    { const s = chip(shownStack(i)); if (stk.dataset.full !== s || stk.dataset.cu || !stk.textContent) { delete stk.dataset.cu; stk.textContent = stk.dataset.full = s; tags.push(stk); } }
    el.classList.toggle('gone', !!(i && seat.out && h && !p));
    el.classList.toggle('toact', !!(h && h.phase === 'betting' && h.toAct === i));
    el.classList.toggle('folded', !!(p && p.folded));
    el.classList.toggle('away', !p && !!h);
    el.classList.toggle('won', !!(r && r.won > 0));
    const tag = el.querySelector('.tag');
    let text = '', cls = '';
    el._two = r && r.won > 0 && r.shown ? [`Won ${chip(r.won)}`, SHORT(r.hand)] : null;
    if (r && r.won > 0) { text = el._two ? el._two[turnsOf ? turnNo % 2 : 0] : `Won ${chip(r.won)}`; cls = 'win'; }
    else if (final && seat.out && seat.place) { text = 'Out \u00b7 ' + ord(seat.place); cls = 'fold'; }   // their cards stay face up
    else if (r && r.shown) text = SHORT(r.hand);
    else if (p) { text = p.label; cls = p.folded ? 'fold' : p.allIn ? 'allin' : ''; if (p.allIn && !/All-in|all-in/.test(text)) text = 'All-in'; }
    else if (seat.out && seat.place) { text = 'Out \u00b7 ' + ord(seat.place); cls = 'fold'; }
    else if (h || seat.stack === 0) text = seat.stack === 0 ? 'Out of chips' : 'Sitting out';
    text = text.replace('Raise to', 'Raise').replace(/\d[\d,]*\.\d\d$/, a => chip(Math.round(a.replace(/,/g, '') * 100)));   // the box is narrow
    const changed = text && tag.dataset.full !== text;
    // a move is called out for a second and a half, with its amount. All-in, a win and the hands stay
    // (where a small table has no room for a player's chips, the amount is said here instead, as long as it lies in front)
    const told = p && p.bet > 0 && PLACE && PLACE.bet && !PLACE.bet[i];
    if (p && (!done || p.folded) && !told) text = /all-in/i.test(text) ? 'All-in' : !/^(SB|BB|Ante)/.test(text) && fresh(el, h, i) ? text : '';
    tag.textContent = tag.dataset.full = text; tag.className = 'tag' + (text ? ' on' : '') + (cls ? ' ' + cls : '');
    el.classList.toggle('said', !!text); { const move = /^(Fold|Check|Call|Bet|Raise|All-in)\b/.exec(text); if (move) tag.classList.add('say', 'say-' + move[1].toLowerCase()); if (told) tag.dataset.told = 1; else delete tag.dataset.told; }   // each move has its own colour
    tags.push(tag);
    if (changed) popTag(tag);
    const marks = [];
    const btn = h ? h.button : t.button;
    if (btn === i) marks.push('<i class="d" title="Dealer button">D</i>');
    if (h && h.sb === i) marks.push('<i class="sb" title="Small blind">SB</i>');
    if (h && h.bb === i) marks.push('<i class="bb" title="Big blind">BB</i>');
    const mk = el.querySelector('.mk'), html = marks.join(''); if (mk._html !== html) mk.innerHTML = mk._html = html;
  });
  if (moved) slideMarks(moved);
  tags.forEach(fitVal); takeTurns();
  // showdown: light up the five cards that won the main pot; the rest of those hands and the board dim
  const lit = new Set(), winners = new Set();
  if (final && h.street === 'showdown') for (const w of h.pots[0].winners) { winners.add(w); for (const c of h.results[w].best) lit.add(c); }
  const mark = (s, isWinnerCard) => {
    const c = s.dataset.code, on = lit.size > 0;
    s.classList.toggle('hi', on && lit.has(c));
    s.classList.toggle('lo', on && isWinnerCard && !lit.has(c));
  };
  for (const s of $('board').querySelectorAll('.slot')) mark(s, true);
  t.seats.forEach((_, i) => { for (const s of seatNode(i).querySelectorAll('.hole .slot')) mark(s, winners.has(i)); });
  drawPot();
}
// the dealer button and the blind buttons are handed on: with a new hand they slide to the next seats
let marksNo = -1;
function markRects() {
  const h = H(), no = h ? h.no : 0; if (no === marksNo) return null;
  marksNo = no; if (!h || !motion() || h.log.some(e => !/^(ante|sb|bb)$/.test(e.type))) return null;   // a hand that was already going (a reload, back at another table): they lie where they were
  const out = {}; for (const e of document.querySelectorAll('.mk i')) out[e.className] = here(e.getBoundingClientRect());
  return out;
}
function slideMarks(from) {
  for (const [e, b] of [...document.querySelectorAll('.mk i')].map(e => [e, here(e.getBoundingClientRect())])) {
    const a = from[e.className] || [PLACE.w / 2, PLACE.h / 2], seat = e.closest('.seat');
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 2) continue;
    seat.style.zIndex = 3; setTimeout(() => { seat.style.zIndex = ''; }, 540);
    e.animate([{ transform: `translate(${a[0] - b[0]}px,${a[1] - b[1]}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'backwards' });
  }
}

// ---------- text ----------
// the line under the pot, from every pot's amount to only how many there are: fitPots() shows the first that fits
let potTexts = [], shifting = 0;
function setPots(ps) {
  const n = ps.length - 1, sides = `${n} side pot${n > 1 ? 's' : ''}`, main = n > 0 ? 'Main ' + chip(ps[0].amount) : '';
  potTexts = n > 0 ? [ps.map((p, k) => `${k ? 'Side ' + (n > 1 ? k + ' ' : '') : 'Main '}${chip(p.amount)}`).join(' \u00b7 '),
    `${main} \u00b7 ${sides} ${chip(ps.slice(1).reduce((a, p) => a + p.amount, 0))}`, `${main} \u00b7 ${sides}`, `Main pot + ${sides}`] : [];
  const tb = $('table'), on = n > 0;
  if (tb.classList.contains('sides') !== on) { tb.classList.add('shift'); tb.classList.toggle('sides', on); clearTimeout(shifting); shifting = setTimeout(() => tb.classList.remove('shift'), 400); if (potDown && PLACE && !holding) layout(); }   // they make room for the line, or take it back
  if (potTexts.length) fitPots(); else $('sidepots').textContent = '';
}
// `shorter`: other ways to say it, for when the text is too long to be read in the pill (fitMsg)
let msgTexts = [''];
function setMsg(text, tone = '', shorter = []) {
  [text, ...shorter] = [text, ...shorter].map(x => x.replace(/ \u00b7 /g, '\u00a0\u00b7 '));   // a line never starts with a dot
  const m = $('msg'), s = m.firstElementChild, changed = msgTexts[0] !== text;
  m.className = tone;
  msgTexts = [text, ...shorter];
  s.dataset.full = text;
  s.textContent = text;
  fitMsg();
  if (changed && motion()) { s.classList.remove('pop'); if (holding) duePop = true; else { void s.offsetWidth; s.classList.add('pop'); } }
}
// what each text was fitted to: the same words in the same room keep their size without measuring again
let FITTED = new WeakMap();
const fitKey = b => [b.dataset.full || b.textContent, b.className.replace('pop', '').trim(), b.style.maxWidth, b.parentElement.clientWidth, b.parentElement.clientHeight, innerWidth, innerHeight, $('table').className].join('|');
const isFitted = (b, k) => { const w = FITTED.get(b); return !!w && w.k === k && w.t === b.textContent && w.fs === b.style.fontSize; };
const fitted = (b, k) => FITTED.set(b, { k, t: b.textContent, fs: b.style.fontSize });
document.fonts?.addEventListener?.('loadingdone', () => { FITTED = new WeakMap(); layout(); });   // the same words are wider or narrower in the real font
// while the table is brought in line after an action, texts are only noted here; they are measured once, at the end
let holding = 0, dueAll = false, dueMsg = false, dueTags = false, duePop = false;
const due = new Set();
function hold(fn) { holding++; try { return fn(); } finally { if (holding === 1) fitNow(); holding--; } }
function fitNow() {
  if (!dueAll && !dueMsg && !dueTags && !due.size) return;
  const h = holding, all = dueAll, tags = dueTags, bs = [...due]; holding = 0; dueAll = dueMsg = dueTags = false; due.clear();
  fitMany(bs.filter(b => b.isConnected && b.id !== 'sidepots'));
  for (const b of bs) if (b.isConnected) b.id === 'sidepots' ? fitPots() : fitVal(b);
  if (all) fitAll(); else fitMsg();
  // the seats were written again after that: their all-in tags show the amount again
  if (tags) for (const b of document.querySelectorAll('.tag.allin')) { if (b.textContent !== b.dataset.full) b.textContent = b.dataset.full; fitVal(b); }
  if (duePop) { duePop = false; const s = $('msg').firstElementChild; void s.offsetWidth; s.classList.add('pop'); }   // seen without it first, so it starts again
  holding = h;
}
// the largest size, in half pixels down from the one in the style sheet, at which the text fits: a guess first, then its neighbours
function shrink(b, base, min, most, over, ratio) {
  const N = Math.min(most, Math.max(0, Math.ceil((base - min) * 2))), set = n => { b.style.fontSize = Math.max(Math.min(min, base), base - n / 2) / TZ + 'px'; };
  if (!N || !over()) return;
  let n = clamp(Math.ceil((base - base * ratio()) * 2), 1, N); set(n);
  if (over()) { while (n < N) { set(++n); if (!over()) break; } }
  else while (n > 1) { set(n - 1); if (over()) { set(n); break; } n--; }
}
// an open window stops the pictures behind it (a class, not :has(): see app.css)
for (const d of document.querySelectorAll('dialog')) new MutationObserver(() => document.documentElement.classList.toggle('dlg', !!document.querySelector('dialog[open]'))).observe(d, { attributes: true, attributeFilter: ['open'] });
function fitMsg() {
  if (holding) { dueMsg = true; return; }
  const m = $('msg'), s = m.firstElementChild, key = fitKey(s) + '|' + m.className;
  if (isFitted(s, key)) return;
  const over = () => s.scrollHeight > m.clientHeight + .5 || s.scrollWidth > m.clientWidth - 16;
  for (const text of msgTexts) {
    s.textContent = text; s.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(s).fontSize), k = 0;
    const min = text === msgTexts[msgTexts.length - 1] ? 9 : 10;
    while (over() && fs > min && k++ < 40) { fs -= .5; s.style.fontSize = fs / TZ + 'px'; }   // (it wraps, so no guess)
    if (!over()) break;
  }
  fitted(s, key);
}
// an amount in few letters: 1,254,999.00 is 1.25M and 159,259.30 is 159.2K, rounded down so it never says more than there is
const brief = s => s.replace(/\d[\d,]*(\.\d\d)?(?![\d,.a-z])/g, a => {
  const c = Math.round(a.replace(/,/g, '') * 100); if (c < 100000) return a;
  const m = c >= 1e8, p = m && c < 1e10 ? 100 : 10; return Math.floor(c / (m ? 1e8 : 1e5) * p + 1e-9) / p + (m ? 'M' : 'K');
});
function fitVal(b) {
  if (holding) { due.add(b); return; }
  const key = fitKey(b);
  if (isFitted(b, key)) return;
  const actBox = b.parentElement.matches('.act') ? b.parentElement : null;
  const over = () => b.scrollWidth > b.clientWidth + .5 || (!!actBox && b.offsetHeight > actBox.clientHeight - 6), size = min => { b.style.fontSize = ''; shrink(b, parseFloat(getComputedStyle(b).fontSize), min, 60, over, () => Math.min(b.clientWidth / b.scrollWidth, actBox ? (actBox.clientHeight - 6) / b.offsetHeight : 1)); };
  // an amount that may be said in few letters (dataset.full: the whole text) keeps all its digits while they can be read
  if (b.dataset.snug) delete b.dataset.snug;
  const full = b.textContent !== 'All-in' && b.dataset.full, few = full ? brief(full) : full;
  if (full && few !== full) {
    const say = b.matches('.tag.say') && !b.dataset.told;   // a move with its amount
    b.textContent = full; size(b.closest('#panel') ? 8 : 9);   // your own credit stays exact the longest
    if (over() && b.matches('.stk')) { b.dataset.snug = 1; size(9); }   // nearer to the edges of its box first
    const short = over(); if (short) delete b.dataset.snug;
    if (short) { b.textContent = few; size(say ? 9 : b.matches('.tag') ? 7 : 8);   // (a label on the smallest phones)
      b.dataset.brief = 1; b.title = full; } else if (b.dataset.brief) { delete b.dataset.brief; b.removeAttribute('title'); }
    if (b.dataset.cu) b.textContent = short ? brief(b.dataset.now) : b.dataset.now;   // it is counting up to that amount
  } else { if (b.dataset.brief) { delete b.dataset.brief; b.removeAttribute('title'); }
    // a button always says the exact amount: over two lines when one is too narrow
    const act = b.parentElement.matches('.act'); if (act) b.style.whiteSpace = '';
    size(act || (full && b.matches('.tag.say')) ? 9 : 8); if (act && over()) { b.style.whiteSpace = 'normal'; size(8); } }
  // a move is read in a second and a half: where its amount would need letters under 9px, the word alone; the amount lies under the player's chips
  if (full && b.matches('.tag.say') && over()) { if (!b.dataset.told && / /.test(full)) b.textContent = /^\S+/.exec(full)[0]; size(b.dataset.told ? 7 : 8); }
  fitted(b, key);
}
// a line under the pot may be as wide as leaves 6px to the seats beside it (with their dealer and blind markers)
// the level line in the room it has; where even its smallest letters do not fit, in fewer words
function fitLevel(lv) {
  keepClear(lv); fitVal(lv);
  if (lv.scrollWidth > lv.clientWidth + .5 && / hands? left$/.test(lv.textContent)) { lv.textContent = lv.textContent.replace(/ hands? left$/, ' left'); fitVal(lv); }
  if (lv.scrollWidth > lv.clientWidth + .5) { const few = brief(lv.textContent); if (few !== lv.textContent) { lv.textContent = few; fitVal(lv); } }   // blinds in the millions
  if (lv.scrollWidth > lv.clientWidth + .5 && / \u00b7 ante /.test(lv.textContent)) { lv.textContent = lv.textContent.split(' \u00b7 ante ')[0]; fitVal(lv); }
}
function keepClear(line) {
  line.style.maxWidth = ''; line.style.fontSize = '';
  const r = line.getBoundingClientRect(), tb = $('table').getBoundingClientRect(), cx = (tb.left + tb.right) / 2; let half = tb.width / 2;
  for (const st of document.querySelectorAll('.seat')) {
    const sr = st.getBoundingClientRect(); if (sr.bottom + sr.height < r.top || sr.top - sr.height > r.bottom) continue;   // nowhere near the line (cards still flying in don't count: their places do)
    for (const e of [st, ...st.querySelectorAll('*:not(svg *):not(.slot.in, .slot.in *)')]) {
      const q = e.getBoundingClientRect(); if (!q.width || q.bottom < r.top || q.top > r.bottom) continue;
      if (q.right <= cx) half = Math.min(half, cx - q.right); else if (q.left >= cx) half = Math.min(half, q.left - cx);
    }
  }
  for (const e of document.querySelectorAll('.bet.on')) { const q = e.getBoundingClientRect(); if (q.bottom < r.top - 1 || q.top > r.bottom + 1) continue; if (q.left > cx) half = Math.min(half, q.left - cx); else if (q.right < cx) half = Math.min(half, cx - q.right); }
  line.style.maxWidth = Math.max(60, 2 * half - 12) + 'px';
}
// main and side pots: a little smaller if that is enough, else in fewer words, so the line never runs over a seat
function fitPots() {
  const el = $('sidepots');
  if (holding) { due.add(el); return; }
  if (!potTexts.length) return;
  el.textContent = potTexts[0];
  if (!el.offsetParent) return;
  keepClear(el);
  const base = parseFloat(getComputedStyle(el).fontSize), over = () => el.scrollWidth > el.clientWidth + .5;
  for (const text of potTexts) {
    el.textContent = text; el.style.fontSize = '';
    shrink(el, base, text === potTexts[potTexts.length - 1] ? 8 : Math.max(10, base * .9), 60, over, () => el.clientWidth / el.scrollWidth);
    if (!over()) break;
  }
}
// most texts fit at their full size: all of those are measured in one go (all written first, then all read), so the browser lays out the page once,
// not once for each. What does not fit is left for fitVal
function fitMany(list) {
  const todo = list.filter(b => !b.dataset.brief && !b.dataset.cu && !(b.dataset.full && brief(b.dataset.full) !== b.dataset.full)).map(b => [b, fitKey(b)]).filter(([b, k]) => !isFitted(b, k));
  for (const [b] of todo) { b.style.fontSize = ''; if (b.parentElement.matches('.act')) b.style.whiteSpace = ''; }
  const fit = todo.filter(([b]) => b.scrollWidth <= b.clientWidth + .5 && (!b.parentElement.matches('.act') || b.offsetHeight <= b.parentElement.clientHeight - 6));
  for (const [b, k] of fit) fitted(b, k);
}
function fitAll() {
  if (holding) { dueAll = true; dueTags = false; return; }
  for (const id of ['vCredit', 'vPot', 'vRes']) fitVal($(id));
  // a very narrow panel says "Place / left"
  { const l = $('lRes'); if (/^(Position|Place) \/ left$/.test(l.textContent)) l.textContent = l.clientWidth < 80 ? 'Place / left' : 'Position / left'; }
  // an all-in tag with no room for the amount says just "All-in"
  for (const b of document.querySelectorAll('.tag.allin')) if (b.textContent !== b.dataset.full && !isFitted(b, fitKey(b))) b.textContent = b.dataset.full;
  const texts = [...document.querySelectorAll('.stk, .nm, .tag.on, .act span')]; fitMany(texts);
  for (const b of texts) fitVal(b);
  for (const b of document.querySelectorAll('.tag.allin')) if (b.scrollWidth > b.clientWidth + .5 && /^All-in /.test(b.textContent)) { b.textContent = 'All-in'; fitVal(b); }
  // the three labels share one size, the smallest that fits
  const labs = [...document.querySelectorAll('#panel small')];
  if (!labs.every(l => isFitted(l, fitKey(l)))) {
    for (const l of labs) { FITTED.delete(l); fitVal(l); }
    let ls = Math.min(...labs.map(l => parseFloat(getComputedStyle(l).fontSize)));
    const all = () => { for (const l of labs) l.style.fontSize = ls / TZ + 'px'; }; all();
    while (ls > 6.5 && labs.some(l => l.scrollWidth > l.clientWidth)) { ls -= .5; all(); }   // whole words, whatever the phone does with the size
    for (const l of labs) fitted(l, fitKey(l));
  }
  // the blinds line under the pot keeps clear of the seats beside it (with their dealer and blind markers): it gets smaller instead
  const lv = $('level');
  if (lv && lv.offsetParent) {
    fitLevel(lv);
  }
  fitPots();
  fitMsg();
}
const who = i => i === 0 ? 'You' : T().seats[i].name;
const verb = (i, base, third) => `${who(i)} ${i === 0 ? base : third}`;
function describe(e) {
  const i = e.seat;
  switch (e.type) {
    case 'ante': return verb(i, 'post', 'posts') + ` the ante, ${chip(e.amount)}`;
    case 'sb': return verb(i, 'post', 'posts') + ` the small blind, ${chip(e.amount)}`;
    case 'bb': return verb(i, 'post', 'posts') + ` the big blind, ${chip(e.amount)}`;
    case 'fold': return verb(i, 'fold', 'folds');
    case 'check': return verb(i, 'check', 'checks');
    case 'call': return verb(i, 'call', 'calls') + (e.allIn ? ` all-in, ${chip(e.amount)}` : ` ${chip(e.amount)}`);
    case 'raise': return e.allIn ? verb(i, 'go', 'goes') + ` all-in for ${chip(e.to)}` : e.bet ? verb(i, 'bet', 'bets') + ` ${chip(e.to)}` : verb(i, 'raise', 'raises') + ` to ${chip(e.to)}`;
  }
  return '';
}
const STREET = { flop: 'The flop', turn: 'The turn', river: 'The river' };
function resultText(h) {
  if (h.street !== 'showdown') {
    const w = h.pots[0].winners[0], back = h.refunds.find(r => r.seat === w && r.street === h.street);
    return `${verb(w, 'win', 'wins')} ${chip(h.pots[0].amount)}: everyone else folded` + (back ? ` (${chip(back.amount)} uncalled returned)` : '');
  }
  return h.pots.map((p, k) => {
    const label = h.pots.length === 1 ? '' : k === 0 ? 'Main pot: ' : `Side pot${h.pots.length > 2 ? ' ' + k : ''}: `;
    if (p.winners.length === 1) return `${label}${verb(p.winners[0], 'win', 'wins')} ${chip(p.amount)} with ${p.hand}`;
    return `${label}${label ? 'split' : 'Split pot'} ${chip(p.amount)}: ${p.winners.map(w => `${who(w)}\u00a0${chip(p.shares[w])}`).join(', ')} with ${p.hand}`;
  }).join(' \u00b7 ');
}
// the same result in fewer words, for a hand with many pots: first each winner's pots added up, then only the main pot and the rest
function shortResults(h) {
  if (h.street !== 'showdown' || h.pots.length < 2) return [];
  const by = new Map(), sum = ps => chip(ps.reduce((a, p) => a + p.amount, 0));
  for (const p of h.pots) { const k = p.winners.join() + p.hand; by.set(k, [...(by.get(k) || []), p]); }
  const say = ps => { const w = ps[0].winners, from = ps.length > 1 ? ` from ${ps.length} pots` : '';
    return `${w.length > 1 ? list(w.map(who)) + ' split' : verb(w[0], 'win', 'wins')} ${sum(ps)}${from} with ${ps[0].hand}`; };
  const sides = h.pots.slice(1), ws = [...new Set(sides.flatMap(p => p.winners))], n = ws.length - 1;
  const to = n < 1 ? who(ws[0]) : ws.includes(0) ? `you and ${n} other${n > 1 ? 's' : ''}` : `${n + 1} players`;
  const won = [...by.values()].map(say).join('\u00a0\u00b7 ');   // a dot stays at the end of its line
  return by.size < 2 ? [won] : [won,
    `Main pot: ${say([h.pots[0]])}\u00a0\u00b7 ${sides.length} side pot${sides.length > 1 ? 's' : ''}: ${sum(sides)} to ${to === 'You' ? 'you' : to}`];
}
// `ending`: how the game ended for you, said alone when there is no room for the hand (its result is on the seats' tags too)
function setResult(h, tone, tail = '', shortTail = tail, ending = '') {
  const end = s => s ? ' \u00b7 ' + s : '', short = shortResults(h);
  setMsg(resultText(h) + end(tail), tone, [...short.map(s => s + end(tail)), ...(shortTail !== tail ? [resultText(h), ...short].map(s => s + end(shortTail)) : []), ...(ending ? [ending] : [])]);
}
// several notes are said one after the other, each long enough to read, not all together in tiny letters
let noteT = null;
function say(notes) {
  clearTimeout(noteT);
  if (fast || notes.length < 2) { note = notes.join(' \u00b7 '); return; }
  const next = k => {
    note = notes[k] || '';
    noteT = setTimeout(() => { if (note !== notes[k]) return; next(k + 1); message(); }, 2400);   // a note that something else has replaced ends the row
    if (k === notes.length - 1) clearTimeout(noteT);
  };
  next(0);
}
const outCount = n => `${n} players are out`;
function message() {
  const t = T(), h = t.hand;
  // a note (hand restored, new opponent, credit reset) stays up until your next move or the end of the hand
  if (note && !(h && h.phase === 'betting' && h.toAct === 0 && !busy)) return setMsg(note, 'gold');
  if (saveFailed) return setMsg('Can\u2019t save on this device: a reload will lose this hand', 'lose');
  if (!h && mttMode()) return setMsg(credit() >= S.mttBuyIn ? 'Press Register to start' : `You need ${fmt(S.mttBuyIn)} credit for the buy-in`, credit() >= S.mttBuyIn ? '' : 'lose');
  if (!h && sngMode()) return setMsg(credit() >= S.sngBuyIn ? 'Press Buy in to start' : `You need ${fmt(S.sngBuyIn)} credit for the buy-in`, credit() >= S.sngBuyIn ? '' : 'lose');
  if (!h) return setMsg(t.seats[0].stack ? 'Press Deal to start' : 'Out of credit', t.seats[0].stack ? '' : 'lose');
  if (h.phase === 'betting') {
    const L = E.legal(t), last = h.log[h.log.length - 1];
    if (h.toAct === 0 && !busy) return setMsg((note ? note + ' \u00b7 ' : '') + (L.canCheck ? 'Your turn: check or bet' : `Your turn: ${chip(L.toCall)} to call` + (L.toCall === t.seats[0].stack ? ' (all-in)' : '')), 'gold');
    if (preAct && h.toAct !== 0) return setMsg(`${preName(preAct)} chosen: played when your turn comes`, 'gold');
    if (last && last.street !== h.street) return setMsg(`${STREET[h.street]}: ${who(h.toAct)} to act`);
    return setMsg(last ? describe(last) : '');
  }
  if (revealing) return setMsg(h.street === 'showdown' ? 'Showdown' : describe(h.log[h.log.length - 1]));
  const me = h.results[0];
  if (mttMode()) {
    const g = S.mtt, outs = g.lastOut.filter(o => o.seat !== 0).map(o => `${o.name} is out in ${ord(o.place)}`);
    const short = outs.length > 1 ? [outCount(outs.length)] : [...outs];
    if (g.itm && g.itmHand === g.hands && g.state === 'running') for (const o of [outs, short]) o.push(`In the money: all ${num(mLeft(g))} left are paid`);
    let tail = outs.join(' \u00b7 '), tone = me && me.net > 0 ? 'win' : me && me.net < 0 ? 'lose' : 'gold';
    if (g.state === 'done' && g.endedHand === g.hands) {
      // the hand's own result stays on the seats' tags; the line says how the tournament ended for you
      return setMsg(mttResult(g), g.prize ? 'win' : 'lose');
    }
    return setResult(h, tone, tail, short.join(' \u00b7 '));
  }
  if (sngMode()) {
    const g = S.sng, rb = g.lastRebuy;
    const rebuys = rb.length === 1 ? [`${rb[0].name} rebuys (${rb[0].n} of ${g.rebuys})`] : rb.length ? [`${list(rb.map(o => o.name))} rebuy`] : [];
    const gone = g.lastOut.filter(o => o.seat !== 0).map(o => `${o.name} is out in ${ord(o.place)}`);
    let tail = [...rebuys, ...gone].join(' \u00b7 '), ending = '';
    let short = [...(rb.length > 1 ? [`${rb.length} players rebuy`] : rebuys), ...(gone.length > 1 ? [outCount(gone.length)] : gone)].join(' \u00b7 ');
    let tone = me && me.net > 0 ? 'win' : me && me.net < 0 ? 'lose' : 'gold';
    if (g.state === 'done' && g.endedHand === g.hands) {
      ending = (g.place === 1 ? `You win the Sit & Go: ${fmt(g.prize)} added to your credit`
        : g.prize ? `You finished ${ord(g.place)} of ${g.size}: ${fmt(g.prize)} added to your credit`
        : `You finished ${ord(g.place)} of ${g.size}: no prize (top ${SNG.pay[g.size].length} paid)`);
      tail = ending + (tail ? ' \u00b7 ' + tail : ''); short = ending;
      tone = g.prize ? 'win' : 'lose';
    }
    return setResult(h, tone, tail, short, ending);
  }
  setResult(h, me && me.net > 0 ? 'win' : me && me.net < 0 ? 'lose' : 'gold');
}

const mttResult = g => g.place === 1 ? `You win the tournament: ${fmt(g.prize)} added to your credit`
  : g.prize ? `You finished ${ord(g.place)} of ${num(g.entries)}: ${fmt(g.prize)} added to your credit`
  : `You finished ${ord(g.place)} of ${num(g.entries)}: no prize (top ${num(mPaid(g))} paid)`;
// ---------- controls + panel ----------
function show(id, on) { const e = $(id); e.classList.toggle('off', !on); e.inert = !on; }
function presetTo(kind, L) {
  const pot = L.pot + L.toCall;                         // the pot once you have called
  const x = kind === 'min' ? L.minTo : kind === 'all' ? L.maxTo
    : L.currentBet + (kind === 'half' ? pot / 2 : pot);
  return inSteps(x, L);
}

// while the others act you can choose your move ahead: what you would owe now, seen from your own seat
function myView() {
  const t = T(), h = t.hand;
  if (!h || h.phase !== 'betting' || h.toAct === 0) return null;
  const p = h.players[0], s = t.seats[0];
  if (!p || p.folded || p.allIn || !s.stack) return null;
  const toCall = Math.min(Math.max(0, h.currentBet - p.bet), s.stack);
  return { toCall, canCheck: toCall === 0, allIn: toCall >= s.stack };
}
const preName = p => p.kind === 'checkfold' ? 'Check / Fold' : p.kind === 'check' ? 'Check' : p.kind === 'callany' ? 'Call any' : `Call ${chip(p.amt)}`;
function togglePre(btn) {
  const v = myView(), h = H(); if (!v) return;
  const kind = btn === 'fold' ? 'checkfold' : btn === 'raise' ? 'callany' : v.canCheck ? 'check' : 'call';
  preAct = preAct && preAct.kind === kind ? null : { kind, amt: v.toCall, hand: h.no };
  note = '';
  renderControls(); message();
}
// a button's words: with an amount, the action on one line and the amount under it, so both stay large
function actText(id, s) {
  const sp = $(id).firstElementChild; if (sp.textContent === s) return;
  const m = /^(.*) ([\d.,]+)$/.exec(s);
  if (m) sp.innerHTML = `<i>${m[1]}</i> <i>${m[2]}</i>`; else sp.textContent = s;
  $(id).querySelector('small').style.visibility = m && m[2].length > 6 ? 'hidden' : '';   // the key's letter makes way for a long amount
  fitVal(sp);
}
// a line made of parts: it breaks only between them, and the dot stays at the end of its line
const parts = (el, ...a) => { a = a.filter(Boolean); el.innerHTML = a.map((x, k) => `<span class="seg">${x.replace(/&/g, '&amp;')}${k < a.length - 1 ? ' \u00b7' : ''}</span>`).join(' '); };
// the blind level on screen: the one of the hand being played or just finished; it changes with the next deal, as the blinds do
function levelNow() {
  const m = mttMode() ? S.mtt : null, g = m || S.sng, h = g.table.hand, per = m ? g.per : perOf(g), top = (m ? MTT.LEVELS : SNG.levels).length - 1;
  const k = Math.min(top, Math.floor(Math.max(0, h ? g.hands - 1 : g.hands) / per)), last = k === top;
  const after = (k + 1) * per - g.hands, live = !!h && h.phase === 'betting' || revealing, left = after + (live ? 1 : 0);   // hands at these blinds still to be dealt; and with the one being played
  return { k, last, b: (m ? mBlinds : blindsAt)(k), tag: `Level ${k + 1} \u00b7 ` + (last ? 'final level' : left < 1 ? 'blinds up next' : left === 1 && live ? 'last hand' : `${left} hand${left > 1 ? 's' : ''} left`),
    up: last ? '' : after < 1 ? 'Blinds go up next hand' : `Blinds go up in ${after} hand${after > 1 ? 's' : ''}` };
}
// the level line takes turns, with the same soft fade as the winner's box: the level, its blinds, and the next ones
let levelTexts = [], levelAt = 0, levelTimer = null;
function setLevel(tag, now) {
  const sum = b => `${chip(b.sb)} / ${chip(b.bb)}${b.ante ? ` \u00b7 ante ${chip(b.ante)}` : ''}`;
  const texts = !tag ? [] : !now ? [tag] : [tag, `Blinds ${sum(now.b)}`, ...(now.last ? [] : [`Next ${sum((mttMode() ? mBlinds : blindsAt)(now.k + 1))}`])];
  if (texts.join('|') !== levelTexts.join('|')) { levelTexts = texts; levelAt = 0; clearInterval(levelTimer); levelTimer = null; }
  const lv = $('level'), s = levelTexts[levelAt] || ''; if (lv.textContent !== s) lv.textContent = s;
  if (texts.length < 2 || fast || view !== 'table') { clearInterval(levelTimer); levelTimer = null; if (levelAt) { levelAt = 0; lv.textContent = levelTexts[0] || ''; } return; }
  if (!levelTimer) levelTimer = setInterval(() => {
    if (view !== 'table' || fast) return setLevel(tag, now);
    if (document.hidden || $('table').matches('.turns.sides')) return;   // (there it takes turns with the side pots)
    const mine = levelTexts, to = (levelAt + 1) % mine.length, fade = (a, b) => lv.animate([{ opacity: a }, { opacity: b }], { duration: 320, easing: 'ease-in-out', fill: 'both' });
    const out = fade(.9, 0); out.onfinish = () => { if (levelTexts === mine) { levelAt = to; lv.textContent = mine[to]; fitLevel(lv); } const back = fade(0, .9); out.cancel(); back.onfinish = () => back.cancel(); };
  }, 3200);
}
// is the game over for you? Not said while the cards are still being shown: no button, line or number may give the result away
const overNow = g => g.state !== 'running' && !(revealing && g.state === 'done');
function renderControls() {
  const t = T(), h = t.hand, betting = !!(h && h.phase === 'betting');
  const g = sngMode() ? S.sng : null, m = mttMode() ? S.mtt : null, buy = m ? S.mttBuyIn : S.sngBuyIn;
  const broke = !betting && !revealing && (g || m ? (g || m).state !== 'running' && credit() < buy : t.seats[0].stack === 0);
  const offer = !betting && !revealing && !!(g && g.offer);
  show('actCtl', betting); show('dealCtl', !betting && !broke && !offer); show('brokeCtl', broke && !offer); show('rebuyCtl', offer);
  if (offer) {
    const me = t.seats[0];
    $('rebuyAsk').textContent = `Out of chips. Rebuy for ${fmt(g.buyIn)} of your credit (${fmt(credit())}) and get ${plain(SNG.chips)} chips? Rebuy ${(me.rebuys || 0) + 1} of ${g.rebuys}.`;
    $('rebuy').disabled = busy || credit() < g.buyIn;
    $('rebuy').textContent = `Rebuy ${fmt(g.buyIn)}`;
    $('leave').disabled = busy;
  }
  const mine = betting && h.toAct === 0 && !busy, L = mine ? E.legal(t) : null;
  for (const b of document.querySelectorAll('#actCtl button')) b.disabled = !mine;
  const v = mine ? null : myView();
  // the choice lasts this hand while you are still in it; at your turn it stays for the turn to play it
  if (preAct && (!betting || preAct.hand !== h.no || (!v && h.toAct !== 0))) preAct = null;
  // a bet changed what you chose: the choice comes off, and you are told
  if (preAct && v && ((preAct.kind === 'check' && !v.canCheck) || (preAct.kind === 'call' && v.toCall !== preAct.amt))) {
    note = `The bet went up: your ${preName(preAct)} is off`; preAct = null;
  }
  $('actCtl').classList.toggle('ahead', !!v);
  for (const id of ['fold', 'call', 'raise']) {
    const b = $(id), k = id === 'fold' ? 'checkfold' : id === 'raise' ? 'callany' : (v && v.canCheck ? 'check' : 'call');
    if (v) { b.disabled = false; b.setAttribute('aria-pressed', String(!!preAct && preAct.kind === k)); } else b.removeAttribute('aria-pressed');
  }
  $('amt').disabled = !mine || !L.canRaise;
  const setLbl = actText;
  if (L) {
    const key = h.no + ':' + h.log.length;
    if (key !== amtKey) { amtKey = key; amt = L.minTo; }
    amt = clamp(amt, L.minTo, L.maxTo);
    const a = $('amt');
    a.min = L.minTo; a.max = L.maxTo; a.value = amt;
    setLbl('call', L.canCheck ? 'Check' : L.toCall >= t.seats[0].stack ? `All-in ${chip(L.toCall)}` : `Call ${chip(L.toCall)}`);
    setLbl('raise', !L.canRaise ? (L.isBet ? 'Bet' : 'Raise') : amt === L.maxTo ? `All-in ${chip(amt)}` : L.isBet ? `Bet ${chip(amt)}` : `Raise to ${chip(amt)}`);
    $('raise').disabled = !L.canRaise;
    $('raise').title = L.canRaise ? '' : L.maxTo <= L.currentBet ? 'You don\u2019t have chips beyond a call' : 'The betting isn\u2019t open to you: you can call or fold';
    for (const b of document.querySelectorAll('.pre')) b.disabled = !L.canRaise;
    $('dn').disabled = !L.canRaise || amt <= L.minTo; $('up').disabled = !L.canRaise || amt >= L.maxTo;
  } else if (v) {
    setLbl('fold', v.canCheck ? 'Check / Fold' : 'Fold');
    setLbl('call', v.canCheck ? 'Check' : v.allIn ? `All-in ${chip(v.toCall)}` : `Call ${chip(v.toCall)}`);
    setLbl('raise', 'Call any');
  } else if (betting) {
    setLbl('call', 'Check'); setLbl('raise', 'Raise');
  }
  if (!v) setLbl('fold', 'Fold');
  $('deal').disabled = busy;
  const dl = $('deal');
  const sizeName = n => n === 2 ? 'Heads-up' : n + '-max', dot = ' \u00b7 ';
  let info;
  let levelTag = '';
  if (m && !overNow(m)) {
    const { k, b, tag, up } = levelNow(), left = mLeft(m);
    info = [(k ? '' : `Tournament${dot}`) + `Level ${k + 1}`, `Blinds ${chip(b.sb)} / ${chip(b.bb)}${b.ante ? dot + 'ante ' + chip(b.ante) : ''}`];
    levelTag = tag;
    if (revealing) $('dealAsk').textContent = '';   // who is out is not said before the cards show it
    else parts($('dealAsk'), up, `${num(left)} of ${num(m.entries)} left`, m.final ? 'final table' : `you are ${ord(mRank(m))} in chips`, m.final ? '' : `${num(mPaid(m))} paid`);
    dl.textContent = 'DEAL'; dl.title = 'Deal (Space)'; fitVal(dl);
  } else if (m) {
    const P = MTT.payouts(S.mttField, S.mttBuyIn);
    info = [`Tournament${dot}${num(S.mttField)} players${dot}${S.mttSize}-max`, `Buy-in ${fmt(S.mttBuyIn)}${dot}blinds up every ${S.mttPer} hands`];
    parts($('dealAsk'), m.state === 'done' ? `You finished ${ord(m.place)} of ${num(m.entries)}${m.prize ? ': won ' + fmt(m.prize) : ''}` : '', `${m.state === 'done' ? 'next: ' : ''}${num(S.mttField)} players, ${num(P.paid)} paid`, `1st wins ${fmt(P.per[0])}`);
    dl.textContent = m.state === 'done' ? `PLAY AGAIN \u00b7 ${fmt(S.mttBuyIn)}` : `REGISTER ${fmt(S.mttBuyIn)}`; fitVal(dl);
    dl.title = `Pay ${fmt(S.mttBuyIn)} of your credit and start (Space)`;
  } else if (!g) { const st = stake(); info = [`Cash game${dot}${sizeName(t.seats.length)}`, `Blinds ${fmt(st.sb)} / ${fmt(st.bb)}`]; $('dealAsk').textContent = ''; dl.textContent = 'DEAL'; dl.title = 'Deal (Space)'; fitVal(dl); }
  else if (!overNow(g)) {
    const { k, b, tag, up } = levelNow(), left = t.seats.filter(E.canPlay).length;
    info = [(k ? '' : `Sit & Go${dot}`) + `Level ${k + 1}`, `Blinds ${chip(b.sb)} / ${chip(b.bb)}${b.ante ? dot + 'ante ' + chip(b.ante) : ''}`];
    levelTag = tag;   // the line under the pot stays while you play
    if (revealing) $('dealAsk').textContent = '';
    else parts($('dealAsk'), up, `${left} of ${g.size} left`, `pool ${fmt(g.buyIn * g.entries)}`, rebuyOpen(g) ? 'rebuys open' : '');
    dl.textContent = 'DEAL'; dl.title = 'Deal (Space)'; fitVal(dl);
  } else {
    const p = prizes(S.sngSize);
    info = [`Sit & Go${dot}${S.sngSize} players`, `Buy-in ${fmt(S.sngBuyIn)}${dot}${S.sngRebuys ? 'up to 2 rebuys' : 'no rebuys'}${dot}blinds up every ${S.sngPer} hands`];
    parts($('dealAsk'), g.state !== 'done' ? '' : g.prize ? `You finished ${ord(g.place)}: won ${fmt(g.prize)}` : `You finished ${ord(g.place)} of ${g.size}`,
      `Sit & Go, ${S.sngSize} players`, S.sngRebuys ? 'up to 2 rebuys' : 'no rebuys', `prizes ${p.map(fmt).join(' / ')}${S.sngRebuys ? ' + rebuys' : ''}`);
    dl.textContent = g.state === 'done' ? `PLAY AGAIN \u00b7 ${fmt(S.sngBuyIn)}` : `BUY IN ${fmt(S.sngBuyIn)}`; fitVal(dl);
    dl.title = `Pay ${fmt(S.sngBuyIn)} of your credit and start (Space)`;
  }
  if ((g || m) && overNow(g || m) && h) levelTag = levelNow().tag.split(' \u00b7 ')[0];   // over: the level it ended at stays, so the board does not move under the last cards
  gameInfo = info;
  if ((g || m) && !h && (g || m).state !== 'done') levelTag = levelNow().tag;   // from the start, so the board does not move when the first hand comes
  setLevel(levelTag, (g || m) && levelTag.includes(' \u00b7 ') ? levelNow() : null); $('table').classList.toggle('lvl', !!levelTag);
  popGame();
  $('brokeAsk').textContent = g || m ? `The buy-in is ${fmt(buy)} and you have ${fmt(credit())}. Credits are free and have no cash value.` : g ? `The buy-in is ${fmt(S.sngBuyIn)} and you have ${fmt(credit())}. Credits are free and have no cash value.` : 'You are out of credit. Credits are free and have no cash value.';
  // panel
  const p0 = h && h.players[0];
  delete $('vCredit').dataset.cu;
  $('vCredit').textContent = $('vCredit').dataset.full = chip(shownStack(0));
  $('lCredit').textContent = g || m ? 'Chips' : 'Credit';
  // in a Sit & Go or tournament the third cell is your place by chips among the players still in, while it runs
  const live = (g || m) && (g || m).state === 'running', over = (g || m) && (g || m).state === 'done';
  if (!revealing || !(g || m)) $('lRes').textContent = live ? 'Position / left' : over ? 'You finished' : g || m ? 'Players left' : 'Last hand';
  $('vPot').textContent = $('vPot').dataset.full = chip((betting || revealing || paying) && p0 ? p0.total : 0);   // yours until the pot is won
  const hideRes = betting || revealing || S.lastNet == null;
  const res = $('vRes'), first = (g || m) && (g || m).hands < 2 && (!h || betting || revealing);   // before the first hand is over everyone has the same chips: no place yet
  if (revealing && (g || m) && / \/ /.test(res.textContent)) { /* your place changes when the cards have shown why */ }
  else if (m) {
    const n = m.state === 'ready' ? S.mttField : m.entries;
    res.textContent = live ? `${first ? '\u2013' : num(mRank(m))} / ${num(leftNow(m))}` : over && m.place ? ord(m.place) : `${num(m.state === 'ready' ? n : leftNow(m))} / ${num(n)}`; res.className = '';
  } else if (g) {
    const n = g.state === 'ready' ? S.sngSize : g.size, left = g.state === 'ready' ? n : leftNow(g);
    const me = chipsOf(t, 0), rank = 1 + t.seats.filter((st, i) => i && !st.out && chipsOf(t, i) > me).length;
    res.textContent = live ? `${first ? '\u2013' : rank} / ${left}` : over && g.place ? ord(g.place) : `${left} / ${n}`; res.className = '';
  } else {
    res.textContent = hideRes ? '\u2014' : sfmt(S.lastNet);
    res.className = hideRes ? '' : S.lastNet > 0 ? 'pos' : S.lastNet < 0 ? 'neg' : '';
  }
  renderMute();
  if ($('menu').open) renderMenu();
  fitAll();
}
// the game and blinds pop up when they change (first visit, new game, stakes, table, blind level), then fade. Never over a finished hand or open
// board cards: what changes then waits for the next deal, so higher blinds are shown together with their sound
let gameInfo = null, shownInfo = '', toastTimer = null;
// not while the page is still loading or out of sight (an installed app's splash screen covers the first moments)
const onScreen = () => document.visibilityState === 'visible' && document.readyState === 'complete';
let toastWaiting = false;
function popWhenSeen() {
  if (toastWaiting) return;
  toastWaiting = true;
  const go = () => {
    if (!onScreen()) return;
    toastWaiting = false;
    removeEventListener('load', go); document.removeEventListener('visibilitychange', go);
    requestAnimationFrame(() => requestAnimationFrame(popGame));   // after the first frame is painted
  };
  addEventListener('load', go); document.addEventListener('visibilitychange', go);
}
function popGame() {
  if (!gameInfo || $('menu').open || view !== 'table') return;          // shown once the Menu closes, at the table
  if (!onScreen()) return popWhenSeen();
  const key = [S.mode, ...gameInfo].join('|');
  if (key === shownInfo) return;
  if (!toastRoom()) { shownInfo = ''; return; }                          // renderControls asks again at the next deal
  shownInfo = key;
  const el = $('toast'), level = /^Level /.test(gameInfo[0]), [blinds, ante] = gameInfo[1].split(' \u00b7 ante ');
  el.firstElementChild.textContent = gameInfo[0]; el.lastElementChild.textContent = gameInfo[1];
  if (ante) el.lastElementChild.innerHTML = `<i>${blinds}</i><i class="dot"> \u00b7 </i><i>ante ${ante}</i>`;
  el.style.transitionDuration = ''; el.style.transitionDelay = $('board').querySelector('.was') ? GONE + 20 + 'ms' : '';   // not over the last hand's cards
  el.classList.remove('on', 'two'); fitToast(el, level); void el.offsetWidth; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), level ? 2700 : 4200);
}
// before the first deal, and in a hand until its first board card
const toastRoom = () => { const h = H(); return !h || (h.phase === 'betting' && !h.board.length); };
function hideToast(atOnce) {
  const el = $('toast');
  clearTimeout(toastTimer); el.style.transitionDelay = ''; el.style.transitionDuration = atOnce ? '0s' : '.15s'; el.classList.remove('on');   // gone before a card that flies in turns over (340 ms)
}
// a little narrower than the five cards, so clear of the seats beside them. The ante goes on a line of its own first, then the text gets smaller,
// and at 9px the amounts get short (2.5M)
function fitToast(el, level) {
  const [b, s] = el.children, size = e => parseFloat(getComputedStyle(e).fontSize), room = $('board').offsetWidth - 8, high = parseFloat($('table').style.getPropertyValue('--th')) || 1e3, over = () => el.offsetWidth > room || el.offsetHeight > high;   // nor does it reach your cards
  b.style.fontSize = s.style.fontSize = '';
  if (!over()) return;
  if (level && el.offsetWidth > room) el.classList.add('two');
  const big = [size(b), size(s)];
  const smaller = () => {
    const fs = [...big];
    while (over()) { const wide = el.offsetWidth > room, k = wide ? (b.offsetWidth > s.offsetWidth ? 0 : 1) : fs[0] / big[0] > fs[1] / big[1] ? 0 : 1; if (fs[k] < 9.5) break; fs[k] -= .5; el.children[k].style.fontSize = fs[k] / TZ + 'px'; }
  };
  smaller();
  if (over()) { b.style.fontSize = s.style.fontSize = ''; for (const i of s.querySelectorAll('i')) i.textContent = brief(i.textContent); smaller(); }   // nine seats on the smallest phone, blinds in the millions
}
function renderMute() {
  const b = $('muteBtn');
  b.innerHTML = S.mute
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9h4l5-4v14l-5-4h-4z" fill="currentColor" stroke="none"/><path id="muteX" stroke-width="2.8" d="M15.5 8.5l6.5 7m0-7l-6.5 7"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  b.setAttribute('aria-label', S.mute ? 'Sound off' : 'Sound on');
  b.title = (S.mute ? 'Sound off' : 'Sound on') + ' (M)';
  b.setAttribute('aria-pressed', String(!S.mute));
  $('soundRow').setAttribute('aria-checked', String(!S.mute));
}

// ---------- signs of life ----------
// While the table waits for you, now and then a robot looks round, peeks at its cards or plays with a chip; a winner stacks a few. Which one and
// what is chance alone (never its cards), so it tells you nothing. Only small things slide or turn; nothing moves under an open window or out of sight
let lifeT = null;
const calmTable = () => view === 'table' && !busy && !paying && !document.querySelector('#chips .air') && motion() && !document.hidden && $('finale').hidden && !document.querySelector('dialog[open]') && PLACE && PLACE.bet;
const turning = new WeakSet();
// there, a look, and back; while it looks nothing moves, so nothing is drawn
function turnTo(e, pose, then) {
  const go = (from, to, end) => { const a = e.animate([{ transform: from }, { transform: to }], { duration: 330, easing: 'ease-in-out' }); a.onfinish = () => { e.style.transform = to === 'none' ? '' : to; a.cancel(); setTimeout(end, 60); }; };
  go('none', pose, () => setTimeout(() => { e.style.transform = ''; go(pose, 'none', then); }, 500));
}
function life() {
  clearTimeout(lifeT); lifeT = setTimeout(life, 1100 + Math.random() * 1500);
  if (!calmTable()) return;
  const t = T(), h = t.hand, here = t.seats.map((s, i) => i).filter(i => i && !t.seats[i].out && t.seats[i].stack > 0 && seatNode(i)), won = h && h.phase === 'done' ? here.filter(i => h.results[i] && h.results[i].won > 0) : [];
  if (!here.length) return;
  const i = won.length && Math.random() < .4 ? won[0] : here[Math.floor(Math.random() * here.length)], el = seatNode(i), av = el.querySelector('.av'), x = Math.random();
  const free = PLACE.bet[i] && !seen.bets[i], cards = [...el.querySelectorAll('.hole .slot.down')];
  if (free && (won.includes(i) || x < .3)) {
    // a chip out from under the plate, a hop, and back
    const [px, py] = plateAt(i), [bx, by] = betAt(i), qx = px + (bx - px) * .92, qy = py + (by - py) * .92, e = pile(won.includes(i) ? 300 : 500, PLACE.cw);
    slide(e, [[px, py], [qx, qy], [qx, qy - 6], [qx, qy], [qx, qy - 3], [qx, qy], [px, py]], 1500);
  } else if (cards.length === 2 && x < .6 && !el.classList.contains('folded')) {
    cards.forEach((c, k) => c.animate([{ transform: 'none' }, { transform: `translateY(-9%) rotate(${k ? 5 : -4}deg)`, offset: .3 }, { transform: `translateY(-9%) rotate(${k ? 5 : -4}deg)`, offset: .65 }, { transform: 'none' }], { duration: 1100, easing: 'ease-in-out' }));
  } else {
    if (turning.has(av)) return;   // still looking round
    turning.add(av);
    const way = Math.random() < .5 ? -1 : 1, eyes = [...av.querySelectorAll('.bl')].filter(y => getComputedStyle(y).display !== 'none');   // (hidden eyes would be moved by the main processor)
    // the blink rests meanwhile: two movements on one element would leave the graphics chip, and stay with the main processor for good
    for (const y of eyes) { y.style.animation = 'none'; turnTo(y, `translateX(${way * 6}%)`, () => { y.style.animation = ''; }); }
    turnTo(av, `translateX(${way * 3}%) rotate(${way * 5}deg)`, () => turning.delete(av));
  }
}

// ---------- game flow ----------
function think() {
  if (fast) return 0;
  const h = H(), me = h && h.players[0];
  return me && !me.folded ? 650 + rng() * 450 : 380 + rng() * 200;   // quicker once you are out of the hand
}
// draw the table, then (after any dealing) either wait for you or let the next computer player act
function pump(anim = true) { hold(() => draw(anim)); }
function draw(anim) {
  clearTimeout(timer); timer = null;
  paying = false;
  if (!toastRoom()) hideToast(!anim || fast || RM.matches);
  const d = renderTable(anim); renderPlaying();
  busy = true;
  refreshSeats(); renderControls(); message();
  const next = () => hold(() => {
    timer = null;
    const h = H();
    if (h && h.phase === 'betting' && h.toAct !== 0) { refreshSeats(); message(); timer = setTimeout(botTurn, think()); return; }
    busy = false;
    const ended = revealing; revealing = false; paying = ended && motion();
    renderTable(false, true); refreshSeats(); renderControls(); message();
    // your turn has come and you chose ahead: that move is played, if it still means what it said
    if (h && h.phase === 'betting' && h.toAct === 0 && preAct) {
      const L = E.legal(T()), p = preAct; preAct = null;
      const a = p.kind === 'checkfold' ? (L.canCheck ? { type: 'check' } : { type: 'fold' }) : p.kind === 'callany' ? passive(L)
        : p.kind === 'check' && L.canCheck ? { type: 'check' } : p.kind === 'call' && L.toCall === p.amt ? { type: 'call' } : null;
      if (a) {
        busy = true; renderControls();
        timer = setTimeout(() => { timer = null; busy = false; const hh = H(); if (hh === h && hh.phase === 'betting' && hh.toAct === 0) doAct(a); else { renderControls(); message(); } }, fast ? 0 : 260);
        return;
      }
      note = `The bet changed: your ${preName(p)} is off`; renderControls(); message();
    }
    let paid = 0;
    if (ended) { fitNow(); paid = payoutMotion(h); }   // the amounts are sized before they count up
    if (ended && h.results[0]) {
      const r = h.results[0];
      if (r.won === 0 && h.players[0] && !h.players[0].folded) play('fall', .6);
      if (r.won > 0 && !finale) play(r.won >= 20000 || (h.pots[0].hand && /flush|Full|Four/i.test(h.pots[0].hand) && h.pots[0].winners.includes(0)) ? 'big' : 'win', .8);
    }
    if (finale) setTimeout(showFinale, fast || !ended ? 0 : Math.max(1300, paid));   // over for you: the finish card, once the chips have gone to the winner
  });
  if (d > 0) timer = setTimeout(next, d); else if (fast) timer = setTimeout(next, 0); else next();
}
const passive = L => L.canCheck ? { type: 'check' } : { type: 'call' };
// every action is heard: fold swishes, check knocks, chips for a call or raise, and a second, louder stack when it is all-in
function actSound(a, t, seat, vol) {
  const p = t.hand && t.hand.players[seat];
  if (a.type === 'fold') play('swish', vol);
  else if (a.type === 'check') play('knock', vol);
  else { play('chip', vol); if (p && p.allIn) setTimeout(() => play('chip', Math.min(1, vol + .3)), 140); }
}
function botTurn() {
  timer = null;
  const t = T(), h = t.hand;
  if (!h || h.phase !== 'betting' || h.toAct === 0) return pump(false);
  const L = E.legal(t), seat = h.toAct;
  let a;
  if (script.length) {
    const s = String(script.shift());
    a = s === 'raise:all' ? { type: 'raise', to: L.maxTo } : s.startsWith('raise:') ? { type: 'raise', to: +s.slice(6) } : { type: s };
  } else a = botMode === 'passive' ? passive(L) : E.botAction(t, rng);
  try { E.act(t, a); } catch { E.act(t, passive(L)); }
  actSound(a, t, seat, .5);
  after();
}
// how this visit has gone (since the page opened; not saved). `shown` waits for the cards: the Menu must not give a result away
const visit = { hands: 0, won: 0, cash: 0 };
let visitShown = { ...visit };
function settle(h) {
  const r = h.players[0] && h.results[0];
  if (r) { visit.hands++; if (r.won > 0) visit.won++; if (!sngMode() && !mttMode()) { visit.cash += r.net; S.lastNet = r.net; } }
  if (mttMode()) settleMtt(h); else if (sngMode()) settleSng(h);
}
function after() {
  const h = H();
  if (h && h.phase === 'done') { settle(h); revealing = true; note = ''; }
  save(); pump();
}
const unsettled = g => { const h = g.table.hand; return g.state === 'running' && !g.offer && !!h && h.phase === 'done' && g.table.seats.some((s, i) => h.players[i] && s.stack === 0 && !s.out); };
// after each Sit & Go hand: who is out, in which place, and whether it is over for you
function settleSng(h) {
  const g = S.sng, t = g.table, n = t.seats.length;
  const left = t.seats.filter(E.canPlay).length;
  const fromButton = i => (i - h.button - 1 + n) % n;
  let busted = t.seats.map((_, i) => i).filter(i => h.players[i] && t.seats[i].stack === 0 && !t.seats[i].out)
    .sort((a, b) => h.startStacks[b] - h.startStacks[a] || fromButton(a) - fromButton(b));
  // during the rebuy levels a player with rebuys left buys back in: computer players always do; you are asked
  g.lastRebuy = [];
  if (rebuyOpen(g)) busted = busted.filter(i => {
    const st = t.seats[i];
    if ((st.rebuys || 0) >= g.rebuys) return true;
    if (i === 0) { g.offer = true; return false; }
    st.stack = SNG.chips; st.rebuys = (st.rebuys || 0) + 1; g.entries++;
    g.lastRebuy.push({ seat: i, name: st.name, n: st.rebuys });
    return false;
  });
  const alive = t.seats.filter(E.canPlay).length + (g.offer ? 1 : 0);
  g.lastOut = busted.map((i, k) => { const st = t.seats[i]; st.out = true; st.place = alive + 1 + k; g.out.push({ seat: i, name: st.name, place: st.place }); return { seat: i, name: st.name, place: st.place }; });
  finishSng(g);
}
// over for you once you are out, or once nobody else has chips
function finishSng(g) {
  const t = g.table, me = t.seats[0], left = t.seats.filter(E.canPlay).length;
  const place = me.out ? me.place : !g.offer && left === 1 ? 1 : null;
  if (place != null && g.state === 'running') {
    if (place === 1) me.place = 1;
    g.place = place; g.prize = prizesFor(g)[place - 1] || 0; g.state = 'done'; g.endedHand = g.hands;
    S.table.seats[0].stack += g.prize;
    setFinale('sng', g);
  }
}
// after each hand of the tournament: the other tables play theirs, then who is out and in which place
function settleMtt(h) {
  const g = S.mtt, t = g.table, n = t.seats.length;
  const before = g.field.st.length + h.players.filter(Boolean).length;
  const fieldOut = MTT.step(g.field, mLevelNow(g), rng, g.size);
  const fromButton = i => (i - h.button - 1 + n) % n;
  const tableOut = t.seats.map((_, i) => i).filter(i => h.players[i] && t.seats[i].stack === 0 && !t.seats[i].out);
  // everyone out in this hand, at any table: more chips at the start of the hand finishes higher
  const all = tableOut.map(i => ({ i, st: h.startStacks[i], o: fromButton(i) })).concat(fieldOut.map(st => ({ i: -1, st, o: n + rng() })));
  all.sort((a, b) => b.st - a.st || a.o - b.o);
  const after = before - all.length;
  g.lastOut = [];
  all.forEach((x, k) => {
    if (x.i < 0) return;
    const st = t.seats[x.i]; st.out = true; st.place = after + 1 + k;
    g.lastOut.push({ seat: x.i, name: st.name, place: st.place });
  });
  if (!g.itm && after <= mPaid(g)) { g.itm = true; g.itmHand = g.hands; }
  finishMtt(g, after);
}
// over for you once you are out, or once everyone else is
function finishMtt(g, left) {
  const me = g.table.seats[0], place = me.out ? me.place : left === 1 ? 1 : null;
  if (place == null || g.state !== 'running') return;
  me.place = place;
  g.place = place; g.prize = MTT.prizeFor(g.entries, g.buyIn, place); g.state = 'done'; g.endedHand = g.hands;
  S.table.seats[0].stack += g.prize;
  setFinale('mtt', g);
}
function heroRebuy() {
  const g = S.sng;
  if (!sngMode() || !g.offer || busy || credit() < g.buyIn) return;
  const me = g.table.seats[0];
  S.table.seats[0].stack -= g.buyIn;
  me.stack = SNG.chips; me.rebuys = (me.rebuys || 0) + 1; g.entries++; g.offer = false;
  note = `You rebuy for ${fmt(g.buyIn)}: ${plain(SNG.chips)} chips (${me.rebuys} of ${g.rebuys} rebuys used) \u00b7 prize pool ${fmt(g.buyIn * g.entries)}`;
  save(); pump(false);
}
// quitting a Sit & Go or tournament: you are out now, in the lowest place still open, and paid what that place pays
function quitOutcome() {
  const k = setupMode;
  if (k === 'sng' && S.sng && S.sng.state === 'running') {
    const g = S.sng, place = g.table.seats.filter(E.canPlay).length + (g.offer ? 1 : 0);
    return { k, g, place, of: g.size, prize: prizesFor(g)[place - 1] || 0, chips: g.table.seats[0].stack, name: 'Sit & Go' };
  }
  if (k === 'mtt' && S.mtt && S.mtt.state === 'running') {
    const g = S.mtt, place = mLeft(g);
    return { k, g, place, of: g.entries, prize: MTT.prizeFor(g.entries, g.buyIn, place), chips: g.table.seats[0].stack, name: 'tournament' };
  }
  return null;
}
function askQuit() {
  const q = quitOutcome();
  if (!q || busy || inPlay()) return;
  $('quitTitle').textContent = `Quit this ${q.name}?`;
  $('quitText').textContent = `You leave with your ${plain(q.chips)} chips still in play and finish ${ord(q.place)} of ${num(q.of)}: `
    + (q.prize ? `${fmt(q.prize)} is added to your credit.` : `no prize, and the ${fmt(q.g.buyIn)} buy-in is not returned.`);
  $('quitDlg').showModal();
}
function doQuit() {
  const q = quitOutcome();
  $('quitDlg').close();
  if (!q || busy || inPlay()) return;
  const me = q.g.table.seats[0];
  me.out = true; me.place = q.place;
  if (q.k === 'sng') { q.g.offer = false; q.g.out.push({ seat: 0, name: 'You', place: q.place }); finishSng(q.g); }
  else finishMtt(q.g, q.place);
  finale = null;               // quitting says the result on the setup page instead
  q.g.endedHand = -1;
  // the result is said right here, above the button for the next one
  const said = `You quit and finished ${ord(q.place)} of ${num(q.of)}: ` + (q.prize ? `${fmt(q.prize)} added to your credit` : 'no prize');
  save(); renderLobby();
  $('startAsk').textContent = said + '. ' + $('startAsk').textContent;
}
function heroLeave() {
  const g = S.sng;
  if (!sngMode() || !g.offer || busy) return;
  const t = g.table, me = t.seats[0];
  g.offer = false;
  me.out = true; me.place = t.seats.filter(E.canPlay).length + 1;
  g.out.push({ seat: 0, name: 'You', place: me.place });
  finishSng(g);
  if (finale) finale.left = true;
  g.endedHand = -1;            // the hand's own message is gone: say the result in a note
  note = (g.prize ? `You finished ${ord(g.place)} of ${g.size}: ${fmt(g.prize)} added to your credit` : `You finished ${ord(g.place)} of ${g.size}: no prize (top ${SNG.pay[g.size].length} paid)`);
  save(); pump(false);
}
function humanAct(kind) {
  const t = T(), h = t.hand;
  if (myView()) return togglePre(kind);
  if (busy || !h || h.phase !== 'betting' || h.toAct !== 0) return;
  const L = E.legal(t);
  let a;
  if (kind === 'fold') a = { type: 'fold' };
  else if (kind === 'call') a = passive(L);
  else { if (!L.canRaise) return; a = { type: 'raise', to: clamp(amt, L.minTo, L.maxTo) }; }
  doAct(a);
}
function doAct(a) {
  const t = T();
  E.act(t, a);
  note = '';
  actSound(a, t, 0, .7);
  after();
}
const unitNow = () => whole() ? 100 : STEP, inSteps = (x, L) => clamp(Math.round(x / unitNow()) * unitNow(), L.minTo, L.maxTo);
function setAmt(x) {
  const t = T(), h = t.hand;
  if (busy || !h || h.phase !== 'betting' || h.toAct !== 0) return;
  const L = E.legal(t);
  if (!L.canRaise) return;
  amt = inSteps(x, L);
  // only what the amount changes: everything else was drawn when your turn came
  const s = amt === L.maxTo ? `All-in ${chip(amt)}` : L.isBet ? `Bet ${chip(amt)}` : `Raise to ${chip(amt)}`;
  $('amt').value = amt;
  actText('raise', s);
  $('dn').disabled = amt <= L.minTo; $('up').disabled = amt >= L.maxTo;
}
function deal() {
  if (busy || inPlay()) return;
  const notes = [], newcomers = [];
  const run = sngMode() ? S.sng : mttMode() ? S.mtt : null;
  if (view === 'table' && run && run.state === 'running') T().seats.forEach((st, i) => { if (i && st.out && !seatNode(i).classList.contains('gone')) leave(i, !(mttMode() && S.mtt.field.st.length)); });
  if (sngMode()) {
    let g = S.sng;
    if (g.state !== 'running') {
      if (credit() < S.sngBuyIn) return;
      if (g.state === 'done' || !sngMatches(g)) { S.sng = g = newSng(S.sngSize); $('seats').replaceChildren(); }
      S.table.seats[0].stack -= g.buyIn; g.state = 'running';
      notes.push(`Bought in for ${fmt(g.buyIn)}: prize pool ${fmt(g.buyIn * g.entries)}${g.rebuys ? ' plus rebuys' : ''}, your credit is now ${fmt(credit())}`);
    }
    if (g.table.seats[0].stack === 0) return;
    const k = levelNo(g), b = blindsAt(k);
    g.table.blinds = b; g.table.unit = 100;
    if (g.hands > 0 && k > Math.min(SNG.levels.length - 1, Math.floor((g.hands - 1) / perOf(g)))) {
      play('rise', .6);
      notes.push(`Blinds up: level ${k + 1}, ${chip(b.sb)} / ${chip(b.bb)}${b.ante ? ', ante ' + chip(b.ante) : ''}`);
    }
    g.hands++;
  }
  if (mttMode()) {
    let g = S.mtt;
    if (g.state !== 'running') {
      if (credit() < S.mttBuyIn) return;
      if (g.state === 'done' || !mttMatches(g)) { S.mtt = g = newMtt(); $('seats').replaceChildren(); }
      S.table.seats[0].stack -= g.buyIn; g.state = 'running';
      notes.push(`Registered for ${fmt(g.buyIn)}: ${num(g.entries)} players, prize pool ${fmt(g.buyIn * g.entries)}, your credit is now ${fmt(credit())}`);
    }
    const t = g.table;
    if (t.seats[0].stack === 0) return;
    // empty seats fill up with players from tables that break
    const used = new Set(t.seats.map(st => st.name)), moved = [];
    t.seats.forEach((st, i) => {
      if (!i || E.canPlay(st) || !g.field.st.length) return;
      const p = MTT.take(g.field, rng), b = newBot(used, p.stack);
      for (const key of Object.keys(st)) delete st[key];
      Object.assign(st, b, { skill: p.skill });
      moved.push(st.name); newcomers.push(i);
    });
    g.moved = moved;
    if (moved.length) notes.push(`${list(moved)} ${moved.length > 1 ? 'move' : 'moves'} in from other tables`);
    if (!g.final && !g.field.st.length) { g.final = true; notes.push(`Final table: ${mLeft(g)} players left`); play('rise', .6); }
    const k = mLevel(g), b = mBlinds(k);
    t.blinds = b; t.unit = 100;
    if (g.hands > 0 && k > mLevelNow(g)) {
      play('rise', .6);
      notes.push(`Blinds up: level ${k + 1}, ${chip(b.sb)} / ${chip(b.bb)}${b.ante ? ', ante ' + chip(b.ante) : ''}`);
    }
    g.hands++;
  }
  const t = T();
  if (t.seats[0].stack === 0) return;
  // cash game: opponents who are out of chips leave; someone new sits down
  const used = new Set(t.seats.map(s => s.name));
  if (!sngMode() && !mttMode()) t.seats.forEach((s, i) => {
    if (i && s.stack === 0) { const old = s.name, b = newBot(used, stake().stack); leave(i); newcomers.push(i); Object.assign(s, b); notes.push(`${old} is out of chips: ${s.name} sits down with ${fmt(s.stack)}`); }
  });
  const opts = rig ? {} : { deck: E.fairDeck(word) };   // each step of the shuffle has its own secure number
  if (rig) {
    const b = rig.button != null ? rig.button : E.nextButton(t);
    opts.button = b; opts.deck = E.stackDeck(t, b, rig.holes || {}, rig.board || [], seed());
    rig = null;
  }
  E.startHand(t, opts);
  // the blinds alone can put everybody all-in: then the hand is over as soon as it is dealt, and nobody acts after whom it would be settled
  if (t.hand.phase === 'done') { settle(t.hand); revealing = true; }
  say(notes);
  play('shuffle', .6);
  save();
  if (!whole()) t.unit = STEP;
  const gone = cardsGo();
  dealLead = newcomers.length ? 560 : gone ? 170 : 0;
  pump();
  if (gone) gone();
  newcomers.forEach(arrive);
}

// back to 5,000.00 free credits; never while a hand is in play, because your bets are already out of your stack
function doReset() {
  if (busy || (!sngMode() && !mttMode() && inPlay())) return false;
  const t = S.table, before = t.seats[0].stack;
  t.seats[0].stack = START; S.lastNet = null; t.hand = null;
  save();
  note = `Credit reset: ${fmt(before)} \u2192 ${fmt(START)}` + (saveFailed ? ' (not saved on this device)' : '');
  pump(false);
  return true;
}
function renderCreditMenu(confirming = false) {
  const cashPlaying = S.mode === 'cash' && inPlay();
  $('credReset').hidden = confirming; $('credConfirm').hidden = !confirming;
  $('credReset').disabled = cashPlaying || busy;
  const tour = sngMode() || mttMode(), run = sngMode() ? S.sng : S.mtt, me = tour ? credit() - (revealing && run.state === 'done' ? run.prize : 0) : shownStack(0);   // (a prize is not said before the cards)
  $('credNow').textContent = fmt(me);
  $('credNote').textContent = cashPlaying
    ? 'Finish the hand first' + (H().players[0] && H().players[0].total ? `: ${chip(H().players[0].total)} of yours is in the pot.` : '.')
    : `Resetting sets your credit to ${fmt(START)}.` + (tour ? ' Your tournament chips stay as they are.' : " Your opponents' stacks stay as they are.");
  $('credAsk').textContent = `Set your credit from ${fmt(me)} to ${fmt(START)}?`;
}
const t0left = () => S.sng.table.seats.filter(E.canPlay).length;

// ---------- lobby: pick a game, set it up, sit down ----------
let view = 'home', setupMode = 'cash', starting = false;
const TITLES = { cash: 'Cash game', sng: 'Sit & Go', mtt: 'Tournament' };
const press = (sel, on, off) => document.querySelectorAll(sel).forEach(b => { b.setAttribute('aria-pressed', String(on(b))); b.disabled = !!off; });
function go(v, m) {
  if (m) setupMode = m;
  view = v;
  if (v === 'table') betsWanted = true;
  if (v === 'table') { pump(false); popGame(); }
  else { clearTimeout(toastTimer); $('toast').classList.remove('on'); }
  renderLobby();
  if (v === 'table') layout();
  else (v === 'setup' ? $('setup').querySelector('.sbody') : $('home')).scrollTop = 0;
}
// once you have folded (or are not in the hand) you can leave: the others finish the hand at once, and it counts as usual
const sittingOut = () => { const h = H(); return !!h && h.phase === 'betting' && (!h.players[0] || h.players[0].folded); };
function finishWithoutYou() {
  const t = T(), h = t.hand;
  clearTimeout(timer); timer = null;
  for (let n = 0; n < 500 && h.phase === 'betting'; n++) {
    const L = E.legal(t), a = botMode === 'passive' ? passive(L) : E.botAction(t, rng);
    try { E.act(t, a); } catch { E.act(t, passive(L)); }
  }
  if (h.phase === 'done') { settle(h); }
  revealing = false; busy = false; note = ''; finale = null;
  save();
}
// leaving in the middle of a hand: you check while that is free, and fold as soon as it is not; what you have bet stays in the pot
function foldAway() {
  const t = T(), h = t.hand;
  for (let n = 0; n < 500 && h.phase === 'betting' && !h.players[0].folded; n++) {
    const L = E.legal(t), a = h.toAct === 0 ? L.canCheck ? { type: 'check' } : { type: 'fold' } : botMode === 'passive' ? passive(L) : E.botAction(t, rng);
    try { E.act(t, a); } catch { E.act(t, h.toAct === 0 ? { type: 'fold' } : passive(L)); }
  }
}
function back() {
  if (view === 'setup') return go('home');
  if (view !== 'table') return;
  if (sittingOut()) { finishWithoutYou(); return go('home'); }
  if (inPlay()) { foldAway(); finishWithoutYou(); return go('home'); }
  if (busy) { clearTimeout(timer); timer = null; revealing = false; busy = false; note = ''; finale = null; }   // the cards of a decided hand are still being shown
  go('home');
}
const sizeName = n => n === 2 ? 'heads-up' : n + '-max';
// the second line of the title, at the table: what is being played here (not what is chosen for the next game). Sideways, where the title has no room,
// it stands in two short lines between the buttons
let playingKey = '';
function renderPlaying() {
  const el = $('playing'); el.hidden = view !== 'table'; if (el.hidden || app.classList.contains('lobby')) { playingKey = ''; return; }   // (the page is not switched yet)
  const t = T(), bl = inPlay() && H().blinds ? H().blinds : E.blindsOf(t), seats = `${t.seats.length} players`;
  const two = !document.querySelector('.brand').offsetParent, k = mttMode() ? S.mtt.entries / 1000 + 'K' : '';
  const [a, b, ...less] = mttMode() ? ['Tournament', num(S.mtt.entries) + ' players', ...(two ? [k + ' players'] : []), k] : sngMode() ? ['Sit & Go', `${S.sng.size} players`] : ['Cash', `${plain(bl.sb)} / ${plain(bl.bb)} \u00b7 ${seats}`, `${plain(bl.sb)} / ${plain(bl.bb)}`];
  const key = [a, b, innerWidth, innerHeight, TZ, document.fonts?.status].join('|'); if (key === playingKey) return; playingKey = key;
  const tl = $('back').getBoundingClientRect(), tr = $('rulesBtn').getBoundingClientRect();
  const mid = (tl.left + tr.right) / 2, room = two ? tr.left - tl.right - 8 : 2 * Math.min(mid - tl.right, tr.left - mid) - 12;
  el.classList.toggle('two', two); el.style.fontSize = '';
  const [x, dot, y] = el.children, base = parseFloat(getComputedStyle(el).fontSize), wide = () => Math.max(el.getBoundingClientRect().width, el.scrollWidth) > room;
  // smaller down to 10px, then in fewer words (10K for 10,000 players; cash without the players): never cut
  for (const last of [b, ...less]) { x.textContent = a; y.textContent = last; dot.textContent = last ? ' \u00b7 ' : ''; for (let fs = base; ; fs = Math.max(10, fs - .5)) { el.style.fontSize = fs / TZ + 'px'; if (!wide()) return; if (fs <= 10) break; } }
  y.textContent = dot.textContent = '';
}
function renderLobby() {
  const app = $('app');
  app.classList.toggle('lobby', view !== 'table'); app.classList.toggle('home', view === 'home');
  renderPlaying();
  $('home').hidden = view !== 'home'; $('setup').hidden = view !== 'setup';
  if (view === 'table') return;
  const c = credit(), dot = '\u00a0\u00b7 ', st = stake(), g = S.sng, m = S.mtt;
  $('lCred').textContent = fmt(c);
  const stat = (id, text, live) => { const e = $(id); e.textContent = text; e.classList.toggle('live', !!live); };
  stat('stCash', `${st.name} ${fmt(st.sb)} / ${fmt(st.bb)}${dot}${sizeName(S.table.seats.length)}`);
  stat('stSng', g && g.state === 'running' ? `Playing: level ${levelNo(g) + 1}${dot}${t0left()} of ${g.size} left`
    : g && g.state === 'done' ? `Last one: ${ord(g.place)} of ${g.size}${g.prize ? dot + 'won ' + fmt(g.prize) : ''}`
    : `Buy-in ${fmt(S.sngBuyIn)}${dot}${S.sngSize} players`, g && g.state === 'running');
  stat('stMtt', m && m.state === 'running' ? `Playing: level ${mLevel(m) + 1}${dot}${num(mLeft(m))} of ${num(m.entries)} left`
    : m && m.state === 'done' ? `Last one: ${ord(m.place)} of ${num(m.entries)}${m.prize ? dot + 'won ' + fmt(m.prize) : ''}`
    : `Buy-in ${fmt(S.mttBuyIn)}${dot}${num(S.mttField)} players`, m && m.state === 'running');
  if (view !== 'setup') return;
  const k = setupMode;
  $('setupTitle').textContent = TITLES[k];
  $('cashOpts').hidden = k !== 'cash'; $('sngOpts').hidden = k !== 'sng'; $('mttOpts').hidden = k !== 'mtt'; $('sizeOpts').hidden = k === 'mtt';
  const cashBusy = E.inPlay(S.table), sngRun = !!(g && g.state === 'running'), mttRun = !!(m && m.state === 'running');
  // cash
  press('.stakeopt', b => b.dataset.stake === S.stakes, cashBusy);
  $('stakeNote').textContent = `Blinds ${fmt(st.sb)} / ${fmt(st.bb)}. Opponents sit down with ${fmt(st.stack)} each; you play your whole credit.`;
  // Sit & Go
  press('.buyopt', b => +b.dataset.buy === S.sngBuyIn, sngRun);
  press('.rebuyopt', b => +b.dataset.rebuys === S.sngRebuys, sngRun);
  press('.peropt', b => +b.dataset.per === S.sngPer, sngRun);
  const p = prizes(S.sngSize);
  $('buyNote').textContent = (sngRun ? `Your Sit & Go in progress keeps its ${fmt(g.buyIn)} buy-in and blinds every ${perOf(g)} hands; these apply to the next one. ` : '')
    + `Prizes ${p.map(fmt).join(' / ')}`
    + (S.sngRebuys ? `, plus every rebuy (${fmt(S.sngBuyIn)} each) added to the pool. Rebuys are open for the first ${REBUY_LEVELS} blind levels, 2 per player.` : '. No rebuys: once you are out, you are out.');
  // table size: the cash table, or the next Sit & Go
  const size = k === 'sng' ? S.sngSize : S.table.seats.length;
  press('.sizeopt', b => +b.dataset.size === size, k === 'sng' ? sngRun : cashBusy);
  $('sizeNote').textContent = k === 'sng' ? (sngRun ? `Your Sit & Go in progress keeps its ${g.size} players.` : '')
    : `A new table size seats new opponents with ${fmt(st.stack)} each. Your credit comes with you.`;
  // tournament
  press('.mbuyopt', b => +b.dataset.buy === S.mttBuyIn, mttRun);
  press('.fieldopt', b => +b.dataset.field === S.mttField, mttRun);
  press('.mperopt', b => +b.dataset.per === S.mttPer, mttRun);
  press('.mszopt', b => +b.dataset.size === S.mttSize, mttRun);
  const P = MTT.payouts(S.mttField, S.mttBuyIn);
  $('mttNote').textContent = (mttRun ? 'These apply to the next tournament. ' : '')
    + `Pool ${fmt(P.pool)}: the top ${num(P.paid)} are paid. 1st ${fmt(P.per[0])}, 2nd ${fmt(P.per[1])}, 3rd ${fmt(P.per[2])}; at least ${fmt(P.per[P.paid - 1])}.`;
  $('paySum').textContent = `All ${P.bands.length} prizes`;
  $('mttPays').innerHTML = P.bands.map(x => `<li><span>${x.from === x.to ? ord(x.from) : num(x.from) + '\u2013' + num(x.to)}</span><b>${fmt(x.each)}</b></li>`).join('');
  // the button: sit down, buy in, register, or back to the game you left
  const run = k === 'sng' ? sngRun : k === 'mtt' ? mttRun : false, buy = k === 'sng' ? S.sngBuyIn : S.mttBuyIn;
  const btn = $('start'), short = k !== 'cash' && !run && c < buy;
  btn.textContent = run ? 'BACK TO THE TABLE' : k === 'cash' ? 'SIT DOWN' : `${k === 'mtt' ? 'REGISTER' : 'BUY IN'} ${fmt(buy)}`;
  btn.disabled = short;
  const qb = $('quit'), ql = k === 'mtt' ? 'Quit this tournament' : 'Quit this Sit & Go'; qb.hidden = !run; qb.setAttribute('aria-label', ql); qb.title = ql;
  $('startAsk').textContent = run ? (k === 'mtt' ? `Level ${mLevel(m) + 1}${dot}${num(mLeft(m))} of ${num(m.entries)} left${dot}your chips ${plain(m.table.seats[0].stack)}`
      : `Level ${levelNo(g) + 1}${dot}${t0left()} of ${g.size} left${dot}your chips ${plain(g.table.seats[0].stack)}`)
    : short ? `The buy-in is ${fmt(buy)} and you have ${fmt(c)}. You can reset your credit in the Menu.`
    : k === 'cash' ? `You play your whole credit: ${fmt(c)}` : `Paid from your credit: ${fmt(c)}`;
  fitVal(btn);
}
function startGame() { hold(openTable); }
function openTable() {
  const k = setupMode;
  if (busy) { starting = true; setTimeout(startGame, 30); return; }   // the table is still drawing: go once it is done
  starting = false;
  if (S.mode !== k && !setMode(k)) return;
  // a new game gets its table before it is shown: the last one may have had another size
  if (k === 'sng' && S.sng && S.sng.state !== 'running' && credit() >= S.sngBuyIn && (S.sng.state === 'done' || !sngMatches(S.sng))) { S.sng = newSng(S.sngSize); $('seats').replaceChildren(); finale = null; }
  if (k === 'mtt' && S.mtt && S.mtt.state !== 'running' && credit() >= S.mttBuyIn && (S.mtt.state === 'done' || !mttMatches(S.mtt))) { S.mtt = newMtt(); $('seats').replaceChildren(); finale = null; }
  const g = k === 'sng' ? S.sng : k === 'mtt' ? S.mtt : null;
  go('table');
  // deal as soon as the table has been drawn
  if (!inPlay() && (!g || g.state !== 'running')) { starting = true; const go1 = () => { if (busy) return setTimeout(go1, 30); starting = false; deal(); }; go1(); }
}
function setStakes(k) {
  if (!STAKES[k] || E.inPlay(S.table) || k === S.stakes) return false;
  S.stakes = k; S.table = newTable(S.table.seats.length, credit());
  if (S.mode === 'cash') $('seats').replaceChildren();
  save(); pump(false);
  return true;
}
function setSngOpt(buy, rebuys, per = null) {
  if (S.sng && S.sng.state === 'running') return false;
  if (buy != null) S.sngBuyIn = buy;
  if (rebuys != null) S.sngRebuys = rebuys;
  if (per != null && PERS.includes(per)) S.sngPer = per;
  if (S.sng && S.sng.state === 'ready') { S.sng = newSng(S.sngSize); if (sngMode()) $('seats').replaceChildren(); }
  save(); pump(false);
  return true;
}
function setMttOpt(buy, field, per, size = null) {
  if (S.mtt && S.mtt.state === 'running') return false;
  if (buy != null && MTT.BUYINS.includes(buy)) S.mttBuyIn = buy;
  if (field != null && MTT.FIELDS.includes(field)) S.mttField = field;
  if (per != null && MTT.PERS.includes(per)) S.mttPer = per;
  if (size != null && [6, 9].includes(size)) S.mttSize = size;
  if (S.mtt && S.mtt.state === 'ready') { S.mtt = newMtt(); if (mttMode()) $('seats').replaceChildren(); }
  save(); pump(false);
  return true;
}
// which game the table shows; never while a hand is in play
function setMode(m) {
  if (busy || inPlay() || m === S.mode) return false;
  S.mode = m;
  $('seats').replaceChildren();
  if (m === 'sng' && !S.sng) S.sng = newSng(S.sngSize);
  if (m === 'mtt' && !S.mtt) S.mtt = newMtt();
  if (m === 'sng' && S.sng.state === 'running') note = `Back to your Sit & Go: level ${levelNo(S.sng) + 1}, ${t0left()} of ${S.sng.size} left`;
  else if (m === 'mtt' && S.mtt.state === 'running') note = `Back to your tournament: level ${mLevel(S.mtt) + 1}, ${num(mLeft(S.mtt))} of ${num(S.mtt.entries)} left`;
  else note = '';
  save(); pump(false);
  return true;
}
// the cash table's size, or the next Sit & Go's
function setSize(n, m = setupMode) {
  if (!SIZES.includes(n) || busy) return false;
  if (m === 'sng') {
    if ((S.sng && S.sng.state === 'running') || n === S.sngSize) return false;
    S.sngSize = n;
    if (S.sng && S.sng.state === 'ready') { S.sng = newSng(n); if (sngMode()) $('seats').replaceChildren(); }
    save(); pump(false);
    return true;
  }
  if (E.inPlay(S.table) || n === S.table.seats.length) return false;
  S.size = n; S.table = newTable(n, credit());
  if (S.mode === 'cash') $('seats').replaceChildren();
  save(); pump(false);
  return true;
}

// ---------- wiring ----------
$('fold').onclick = () => humanAct('fold');
$('call').onclick = () => humanAct('call');
$('raise').onclick = () => humanAct('raise');
$('amt').addEventListener('input', e => setAmt(+e.target.value));
$('dn').onclick = () => setAmt(amt - BB());
$('up').onclick = () => setAmt(amt + BB());
const preset = k => { const t = T(); if (!inPlay() || H().toAct !== 0 || busy) return; const L = E.legal(t); if (L.canRaise) setAmt(presetTo(k, L)); };
document.querySelectorAll('.pre').forEach(b => b.addEventListener('click', () => preset(b.dataset.p)));
$('deal').onclick = deal;
$('reset').onclick = () => { if (credit() < (sngMode() ? S.sngBuyIn : mttMode() ? S.mttBuyIn : 1)) doReset(); };
const THEMES = ['velvet', 'emerald', 'midnight', 'graphite'], BACKS = ['lattice', 'stripes', 'dots', 'river'];
// the colour of the card backs, chosen apart from the table theme
const CARDS = ['purple', 'green', 'blue', 'red', 'grey'], CARD_OF = { velvet: 'purple', emerald: 'green', midnight: 'blue', ruby: 'red', graphite: 'grey' };
// the phone's status bar takes the colour at the very top of the screen, so there is no seam: the table's, the table's
// darkened behind an open popup (as dialog::backdrop does), the Menu's own where it fills the screen (css/fit.css), or black under the finish screen
const FULLMENU = matchMedia('(max-width:600px) and (orientation:portrait)');
addEventListener('resize', statusBar);   // turned or folded with the Menu open
function statusBar() {
  document.documentElement.classList.toggle('menufull', $('menu').open && FULLMENU.matches);
  const meta = document.querySelector('meta[name=theme-color]'), colour = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), glow = colour('--glow');
  const dim = () => '#' + [1, 3, 5].map(i => Math.round(parseInt(glow.slice(i, i + 2), 16) / 3).toString(16).padStart(2, '0')).join('');
  if (meta) meta.content = !$('finale').hidden ? '#000000' : $('menu').open && FULLMENU.matches ? colour('--rail') : document.querySelector('dialog[open]') ? dim() : glow;
}
document.querySelectorAll('dialog').forEach(d => new MutationObserver(statusBar).observe(d, { attributeFilter: ['open'] }));   // opened or closed, by any way
function applyTheme() {
  if (!THEMES.includes(S.theme)) S.theme = 'velvet';
  if (!BACKS.includes(S.back)) S.back = 'lattice';
  const d = document.documentElement;
  if (!CARDS.includes(S.card)) S.card = CARD_OF[S.theme] || 'purple';   // before there was a choice the cards took the table's colour
  d.dataset.theme = S.theme; d.dataset.back = S.back; d.dataset.card = S.card;
  document.querySelectorAll('.cardopt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.card === S.card)));
  document.querySelectorAll('.theme[data-theme]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.theme === S.theme)));
  document.querySelectorAll('.backopt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.back === S.back)));
  statusBar();
}
document.querySelectorAll('.theme[data-theme]').forEach(b => b.addEventListener('click', () => { S.theme = b.dataset.theme; save(); applyTheme(); }));
document.querySelectorAll('.backopt').forEach(b => b.addEventListener('click', () => { S.back = b.dataset.back; save(); applyTheme(); }));
document.querySelectorAll('.cardopt').forEach(b => b.addEventListener('click', () => { S.card = b.dataset.card; save(); applyTheme(); }));
const opt = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => { fn(b.dataset); renderLobby(); }));
// ---------- setup option icons: each option draws what it means, and the one you pick comes alive ----------
const CHIPC = ['#d8434a', '#3b7be0', '#2fa36e', '#3a3046'];
const chipStack = n => Array.from({ length: n }, (_, k) => {
  const y = 25 - k * 4.6, c = CHIPC[k % 4];
  return `<g class="${k === n - 1 ? 'top' : ''}"><path d="M9 ${y}v3a11 3.6 0 0 0 22 0v-3" fill="${c}"/><path d="M9 ${y}v3a11 3.6 0 0 0 22 0v-3" fill="#0004"/>`
    + `<ellipse cx="20" cy="${y}" rx="11" ry="3.6" fill="${c}"/><ellipse cx="20" cy="${y}" rx="8.6" ry="2.6" fill="none" stroke="#fff" stroke-width="1.1" stroke-dasharray="2.2 2.4" opacity=".85"/></g>`;
}).join('');
// a crowd: more rows and smaller people, the more players there are
const people = n => { const [rows, r] = [[[3, 2], 3.4], [[5, 4, 3], 2.7], [[7, 6, 5, 4], 2.2]][n - 1]; let s = '', y = 30;
  rows.forEach((c, k) => { for (let i = 0; i < c; i++) { const x = 20 + (i - (c - 1) / 2) * r * 2.35, d = ((i * 3 + k * 2) % 5) * .16;
    s = `<g class="pp" style="--d:${d.toFixed(2)}s" opacity="${1 - k * .16}"><circle cx="${x.toFixed(1)}" cy="${(y - r * 2.9).toFixed(1)}" r="${r}"/><path d="M${(x - r * 1.5).toFixed(1)} ${y}a${r * 1.5} ${r * 1.7} 0 0 1 ${r * 3} 0z"/></g>` + s; } y -= r * 2.5; });
  return s; };
const tableSeats = n => {
  let s = '<ellipse cx="20" cy="16.5" rx="12.5" ry="7.5" fill="#1f7a52" stroke="#f5c451" stroke-width="1.6"/>';
  for (let k = 0; k < n; k++) {
    const a = Math.PI / 2 + k * 2 * Math.PI / n;
    s += `<circle class="st${k ? '' : ' me'}" style="--d:${k * .12}s" cx="${(20 + Math.cos(a) * 17).toFixed(1)}" cy="${(16.5 + Math.sin(a) * 12).toFixed(1)}" r="${n > 6 ? 2.3 : 2.7}"/>`;
  }
  return s;
};
const watch = spd => `<rect x="17.5" y="1.5" width="5" height="3.5" rx="1" fill="#f5c451"/><circle cx="20" cy="18" r="11" fill="#2a2036" stroke="#f5c451" stroke-width="2.2"/>`
  + `<g class="hand" style="--spd:${spd}s"><path d="M20 18V9.5" stroke="#ffe7a3" stroke-width="2.2" stroke-linecap="round"/></g><circle cx="20" cy="18" r="1.8" fill="#f5c451"/>`;
function optIcon(b) {
  const idx = [...b.parentElement.children].indexOf(b), c = b.classList;
  let art = '', kind = '';
  if (c.contains('stakeopt') || c.contains('buyopt') || c.contains('mbuyopt')) { kind = 'chips'; art = chipStack(idx + 1); }
  else if (c.contains('rebuyopt')) {
    kind = b.dataset.rebuys === '0' ? 'lock' : 'again';
    art = kind === 'lock'
      ? '<path class="shk" d="M14.5 15v-4.5a5.5 5.5 0 0 1 11 0V15" fill="none" stroke="#e9e3f2" stroke-width="2.8"/><rect x="11" y="14" width="18" height="14" rx="3.5" fill="#f5c451"/><circle cx="20" cy="20.5" r="2" fill="#6b4a10"/><path d="M20 21.5v3" stroke="#6b4a10" stroke-width="1.8"/>'
      : '<g class="spin"><path d="M29.5 12A11 11 0 0 0 10 13" fill="none" stroke="#5fe08a" stroke-width="2.6" stroke-linecap="round"/><path d="M8 8.5l2 4.8 4.8-1.8" fill="none" stroke="#5fe08a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'
        + '<path d="M10.5 22A11 11 0 0 0 30 21" fill="none" stroke="#5fe08a" stroke-width="2.6" stroke-linecap="round"/><path d="M32 25.5l-2-4.8-4.8 1.8" fill="none" stroke="#5fe08a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></g>';
  } else if (c.contains('peropt') || c.contains('mperopt')) { kind = 'watch'; art = watch([1.2, 3, 7][idx]); }
  else if (c.contains('fieldopt')) { kind = 'people'; art = people(idx + 1); }
  else if (c.contains('sizeopt') || c.contains('mszopt')) { kind = 'seats'; art = tableSeats(+b.dataset.size); }
  if (!art) return;
  b.insertAdjacentHTML('afterbegin', `<svg class="oi oi-${kind}" viewBox="0 0 40 32" aria-hidden="true">${art}</svg>`);
}
document.querySelectorAll('#setup .theme').forEach(optIcon);
// more options below: the edge is soft there, so no option looks cut off
{ const b = $('setup').querySelector('.sbody'), more = () => b.classList.toggle('more', b.scrollHeight - b.clientHeight - b.scrollTop > 4); b.addEventListener('scroll', more, { passive: true }); new ResizeObserver(more).observe(b); for (const o of b.querySelectorAll('.opts')) new ResizeObserver(more).observe(o); }
// a pick pops: the button gives a little bounce and its icon jumps
document.getElementById('setup').addEventListener('click', e => {
  const b = e.target.closest('.theme');
  if (!b || b.disabled) return;
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
});
// ---------- the finish: once a Sit & Go or tournament is over for you, a card says your place and your prize ----------
function setFinale(k, g) {
  const me = g.table.seats[0];
  const spent = g.buyIn * (1 + (k === 'sng' ? me.rebuys || 0 : 0));
  finale = { k, place: g.place, of: k === 'sng' ? g.size : g.entries, prize: g.prize, spent, paid: k === 'sng' ? SNG.pay[g.size].length : mPaid(g) };
}
const FIN_ART = {
  trophy: '<svg viewBox="0 0 64 64"><defs><linearGradient id="fnG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1bf"/><stop offset=".45" stop-color="#f5c451"/><stop offset="1" stop-color="#a8741a"/></linearGradient></defs>'
    + '<path d="M18 10h28v10a14 14 0 0 1-28 0z" fill="url(#fnG)"/><path d="M18 13h-6a7 7 0 0 0 8 10M46 13h6a7 7 0 0 1-8 10" fill="none" stroke="#f5c451" stroke-width="3"/>'
    + '<path d="M29 33h6v9h-6z" fill="#d9a53a"/><rect x="21" y="42" width="22" height="6" rx="2" fill="url(#fnG)"/><rect x="17" y="48" width="30" height="7" rx="2.5" fill="#6b4a10"/><path d="M26 14l-2 9" stroke="#fff8" stroke-width="2.5" stroke-linecap="round"/></svg>',
  medal: c => `<svg viewBox="0 0 64 64"><path d="M20 4h9l5 18h-9zM44 4h-9l-5 18h9z" fill="#7a5cc8"/><path d="M24 4h4l5 18h-4zM40 4h-4l-5 18h4z" fill="#b59bff"/>`
    + `<circle cx="32" cy="40" r="16" fill="${c[0]}"/><circle cx="32" cy="40" r="11.5" fill="none" stroke="${c[1]}" stroke-width="2.5"/><path d="M26 34a9 9 0 0 1 8-4" stroke="#fff9" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>`,
  rosette: '<svg viewBox="0 0 64 64"><path d="M22 36l-6 22 9-4 5 7 2-20zM42 36l6 22-9-4-5 7-2-20z" fill="#3fb67a"/>'
    + '<g fill="#f5c451">' + Array.from({ length: 12 }, (_, k) => `<circle cx="${(32 + Math.cos(k * Math.PI / 6) * 15).toFixed(1)}" cy="${(28 + Math.sin(k * Math.PI / 6) * 15).toFixed(1)}" r="5"/>`).join('') + '</g>'
    + '<circle cx="32" cy="28" r="14" fill="#f5c451"/><circle cx="32" cy="28" r="10" fill="none" stroke="#a8741a" stroke-width="2"/></svg>',
  out: '<svg viewBox="0 0 64 64"><g transform="rotate(-12 22 34)"><rect x="10" y="15.4" width="24" height="34" rx="4" fill="#9d92b4"/><rect x="10" y="14" width="24" height="34" rx="4" fill="#e9e3f2"/><path d="M22 22.5c-4.5 5-7.5 7.2-7.5 10.8a4 4 0 0 0 6.7 2.9c-.2 2-.9 3.3-2.2 4.3h6c-1.3-1-2-2.3-2.2-4.3a4 4 0 0 0 6.7-2.9c0-3.6-3-5.8-7.5-10.8z" fill="#3a3046"/></g>'
    + '<g transform="rotate(12 42 34)"><rect x="30" y="15.4" width="24" height="34" rx="4" fill="#8b7fa6"/><rect x="30" y="14" width="24" height="34" rx="4" fill="#cfc4e3"/><path d="M42 23l6 8-6 8-6-8z" fill="#d8434a"/></g></svg>'
};
// the words of an element, counted per line they sit on
function celRows(x) {
  const out = new Map(), tw = document.createTreeWalker(x, NodeFilter.SHOW_TEXT), rg = document.createRange();
  for (let n; (n = tw.nextNode());) for (const m of n.data.matchAll(/\S+/g)) {
    rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
    const top = Math.round(rg.getClientRects()[0]?.top / 4); out.set(top, (out.get(top) || 0) + 1);
  }
  return [...out.values()];
}
// a small line may wrap, but no word is left on a line alone: if one would be, the line gets a little smaller
function celNoLone(x) {
  x.style.fontSize = '';
  let fs = parseFloat(getComputedStyle(x).fontSize), k = 0;
  const bad = () => { const r = celRows(x), w = r.reduce((a, b) => a + b, 0); return w > 1 && r.some(n => n < 2); };
  while (bad() && fs > 9 && k++ < 40) { fs -= .5; x.style.fontSize = fs / TZ + 'px'; }
}
// the finish screen's lines fit the screen they are on: when it opens, and again when the phone is turned
function fitFinale() {
  if ($('finale').hidden) return;
  const amt = $('finPrize'), now = amt.textContent;
  fitVal($('finTitle')); amt.textContent = amt.dataset.final; fitVal(amt); amt.textContent = now;   // sized for the full prize, also while it counts up
  celNoLone($('finPlace')); $('finSub').querySelectorAll('span').forEach(celNoLone);
}
// one coin of the rain, drawn once at its size: the gradient, its dark rim and its light inner ring
function coinPic(r, dpr) {
  const m = Math.ceil(r + dpr * 2), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = m * 2; g.translate(m, m);
  const gr = g.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r); gr.addColorStop(0, '#fff6b8'); gr.addColorStop(.5, '#ffc21a'); gr.addColorStop(1, '#a85a00');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 6.283); g.fill(); g.strokeStyle = '#7a3f00'; g.lineWidth = 1.5 * dpr; g.stroke();
  g.beginPath(); g.arc(0, 0, r * .62, 0, 6.283); g.strokeStyle = '#ffe58a'; g.lineWidth = 1.2 * dpr; g.stroke();
  return cv;
}
function showFinale() {
  const q = finale; finale = null;
  if (!q) return;
  const el = $('finale'), name = q.k === 'sng' ? 'Sit & Go' : 'Tournament', net = q.prize - q.spent;
  const tier = q.place === 1 ? 'win' : !q.prize ? 'out' : q.place === 2 ? 'second' : q.place === 3 ? 'third' : 'paid';
  el.dataset.tier = tier;
  el.style.setProperty('--rc', { win: '#ffc83a', second: '#cfdcf5', third: '#f0985a', paid: '#5fe08a', out: '#9b7bd8' }[tier]);
  el.querySelector('.fart').innerHTML = q.place === 1 ? FIN_ART.trophy : q.place === 2 && q.prize ? FIN_ART.medal(['#d9dde6', '#8f97a8'])
    : q.place === 3 && q.prize ? FIN_ART.medal(['#e0a06a', '#9a5b2c']) : q.prize ? FIN_ART.rosette : FIN_ART.out;
  $('finTitle').textContent = { win: 'Champion!', second: '2nd place!', third: '3rd place!', paid: 'In the money!', out: q.left ? 'You left' : 'Knocked out' }[tier];
  $('finPlace').textContent = `${name} \u00b7 ${ord(q.place)} of ${num(q.of)}`;
  const sub = q.prize ? ['added to your credit', `buy-in ${fmt(q.spent)} \u00b7 net ${net >= 0 ? '+' : '\u2212'}${fmt(Math.abs(net))}`]
    : [`top ${num(q.paid)} paid`, `buy-in ${fmt(q.spent)} lost`];
  $('finSub').replaceChildren(...sub.map(t => Object.assign(document.createElement('span'), { textContent: t })));
  const amt = $('finPrize'), final = q.prize ? `+${fmt(q.prize)}` : 'No prize';
  el.hidden = false; statusBar(); el.classList.remove('in', 'pulse'); void el.offsetWidth; el.classList.add('in');
  // the title and the prize keep to one line (smaller if they must); the small lines may wrap, but balanced, so no word is left alone
  amt.dataset.final = final; fitFinale();
  const calm = fast || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // coins rain for a prize (more for the win), drawn on a canvas behind the words
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr;
  const N = !q.prize || fast ? 0 : calm ? 12 : { win: 90, second: 70, third: 62 }[tier] || 55;
  const coins = Array.from({ length: N }, () => ({ x: Math.random() * W, y: -Math.random() * H * 1.2, vx: (Math.random() - .5) * 2 * dpr, vy: (2 + Math.random() * 4) * dpr, r: (8 + Math.random() * 8) * dpr, a: Math.random() * 6.28, va: .05 + Math.random() * .15 }));
  let alive = true;
  let prevT = 0;
  const draw = now => {
    if (!alive) return;
    // moved by time: the same speed on a 60, 90 or 120 Hz screen, the one it has at 60 (a long stall counts as at most 3 frames)
    const dt = prevT && now ? Math.min(3, (now - prevT) / (1000 / 60)) : 1; prevT = now || 0;
    ctx.clearRect(0, 0, W, H);
    for (const c of coins) {
      if (!calm) { c.vy += .12 * dpr * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.va * dt; if (c.y - c.r > H) { c.y = -c.r * 2; c.vy = (2 + Math.random() * 3) * dpr; c.x = Math.random() * W; } }
      else if (c.y < 0) c.y = Math.random() * H;
      const s = c.pic || (c.pic = coinPic(c.r, dpr));
      ctx.setTransform(Math.abs(Math.cos(c.a)) * .9 + .1, 0, 0, 1, c.x, c.y); ctx.drawImage(s, -s.width / 2, -s.height / 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!calm) requestAnimationFrame(draw);
  };
  if (N) draw(); else ctx.clearRect(0, 0, W, H);
  // the prize counts up with the clink of chips, then holds; a tap while counting speeds it up, never skips it
  let counting = !!q.prize && !calm, pos = 0, rate = 1 / (tier === 'win' ? 2600 : 1800), last = performance.now(), lastChip = 0, lastNum = 0, shownAt = 0;
  const done = () => { counting = false; amt.textContent = final; shownAt = performance.now(); el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); };
  const step = now => {
    if (!counting || !alive) return;
    pos = Math.min(1, pos + (now - last) * rate); last = now;
    if (now - lastNum > 30 || pos >= 1) { lastNum = now; setNum(amt, '+' + fmt(Math.round(q.prize * (1 - Math.pow(1 - pos, 3))))); }   // more than 30 numbers a second nobody can read
    if (now - lastChip > 200) { play('chip', .35); lastChip = now; }
    if (pos < 1) requestAnimationFrame(step); else done();
  };
  if (counting) { amt.textContent = '+' + fmt(0); setTimeout(() => { last = performance.now(); requestAnimationFrame(step); }, 450); }
  else done();
  if (!fast) setTimeout(() => play(tier === 'win' ? 'big' : tier === 'out' ? 'fall' : 'win', .9), 120);
  const tap = () => {
    if (counting) { rate = Math.max(rate, (1 - pos) / 600); return; }
    if (!fast && performance.now() - shownAt < 700) return;   // the result stays up a moment before a tap can close it
    alive = false; el.hidden = true; statusBar(); el.onclick = null; removeEventListener('keydown', key, true);
  };
  const key = e => { if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); tap(); } };
  el.onclick = tap; addEventListener('keydown', key, true);
}
opt('.stakeopt', d => setStakes(d.stake));
opt('.buyopt', d => setSngOpt(+d.buy, null));
opt('.rebuyopt', d => setSngOpt(null, +d.rebuys));
opt('.peropt', d => setSngOpt(null, null, +d.per));
opt('.sizeopt', d => setSize(+d.size));
opt('.mbuyopt', d => setMttOpt(+d.buy, null, null));
opt('.fieldopt', d => setMttOpt(null, +d.field, null));
opt('.mperopt', d => setMttOpt(null, null, +d.per));
opt('.mszopt', d => setMttOpt(null, null, null, +d.size));
document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => go('setup', b.dataset.go)));
// each card's drawing becomes a pile of layers (css/app.css, .pic): its shadow, the parts that stay put, and each moving part by itself.
// data-o: the middle of a moving part in the drawing, the point it turns and grows around
document.querySelectorAll('svg.art').forEach(art => {
  const box = document.createElement('div'), pic = document.createElement('div'), [, , W, H] = art.getAttribute('viewBox').split(' ').map(Number), empty = () => { const s = art.cloneNode(false); s.removeAttribute('class'); return s; };
  box.className = art.getAttribute('class'); box.setAttribute('aria-hidden', 'true'); box.style.setProperty('--w', W); box.style.setProperty('--h', H); pic.className = 'pic'; box.append(pic);
  const layer = (part, name, into = pic) => {
    const mv = document.createElement('span'), s = empty(), [x, y] = part.dataset.o.split(' '), inner = [...part.querySelectorAll('.shine')];
    mv.className = 'mv ' + name; mv.style.setProperty('--ox', x / W * 100 + '%'); mv.style.setProperty('--oy', y / H * 100 + '%');
    const p = part.cloneNode(true); p.removeAttribute('class'); p.querySelectorAll('.shine').forEach(e => e.remove()); s.append(p); mv.append(s); into.append(mv);
    inner.forEach(e => layer(e, 'shine', mv));   // the light on the cup goes up and down with it
    return mv;
  };
  const shade = art.cloneNode(true); shade.setAttribute('class', 'shade'); shade.querySelectorAll('.spark,.lit,.shine,.soft').forEach(e => e.remove());
  const still = art.cloneNode(true); still.removeAttribute('class'); still.querySelectorAll('.bob,.dealt,.cup,.spark,.lit').forEach(e => e.remove());
  pic.append(shade, still);
  let n = 0;
  for (const part of art.querySelectorAll('.bob,.dealt,.cup,.spark,.lit')) {
    const mv = layer(part, part.getAttribute('class')); if (part.matches('.lit')) mv.style.setProperty('--n', [0, 2, 4, 3, 1].indexOf(n++));   // round the table, from left to right
  }
  art.replaceWith(box);
});
setTimeout(() => (window.requestIdleCallback || setTimeout)(() => { if (!betsWanted) { betsWanted = true; layout(); } }), 3000);
$('start').onclick = startGame;
$('quit').onclick = askQuit;
$('quitYes').onclick = doQuit;
$('quitNo').onclick = () => $('quitDlg').close();
// so does a tap beside the question
$('quitDlg').onclick = e => { const r = $('quitDlg').getBoundingClientRect(); if (e.target === $('quitDlg') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('quitDlg').close(); };
$('back').onclick = back;
$('rebuy').onclick = heroRebuy;
$('leave').onclick = heroLeave;
const toggleMute = () => { S.mute = !S.mute; save(); renderMute(); };
$('muteBtn').onclick = toggleMute;
$('soundRow').onclick = toggleMute;
// what the Menu says about the table: only what the table itself shows (a pot being revealed is not counted yet)
const put = (id, html) => { const el = $(id); if (el._html !== html) { el._html = html; el.innerHTML = html; } };
const tiles = a => a.map(([v, l, c]) => `<div><b${c ? ` class="${c}"` : ''}>${v}</b><small>${l}</small></div>`).join('');
function renderTableCard() {
  const t = T(), h = t.hand, g = sngMode() ? S.sng : mttMode() ? S.mtt : null, live = inPlay();
  const bl = live && h.blinds ? h.blinds : E.blindsOf(t), blinds = [`${chip(bl.sb)} / ${chip(bl.bb)}`, bl.ante ? `Blinds, ante ${chip(bl.ante)}` : 'Blinds'];
  const pot = [chip(live ? potShown() : 0), 'Pot'], n = t.seats.length;
  const state = live || revealing ? 'Hand in progress' : g && g.state === 'ready' ? 'Not started' : g && g.state === 'done' ? 'Finished' : 'Between hands';
  let title, a;
  if (!g) { title = `Cash game \u00b7 ${stake().name}`; a = [blinds, pot, [fmt(shownStack(0)), 'Your stack'], [num(n), 'Players']]; }
  else {
    const mtt = mttMode(), k = mtt ? (live ? mLevelNow(g) : mLevel(g)) : live ? Math.min(SNG.levels.length - 1, Math.floor((g.hands - 1) / perOf(g))) : levelNo(g);
    // while the cards are being shown, who is out is not said yet
    const left = leftNow(g), of = mtt ? g.entries : g.size;
    title = mtt ? 'Tournament' : 'Sit & Go';
    a = [[g.state === 'done' && !revealing ? '\u2014' : String(k + 1), 'Blind level'], blinds, [chip(shownStack(0)), 'Your chips'],
      g.state === 'done' && g.place && !revealing ? [`${ord(g.place)} of ${num(of)}`, 'You finished'] : [revealing ? '\u2026' : `${num(left)} of ${num(of)}`, 'Players left']];
  }
  put('tableCard', `<div class="mchead"><b>${title.replace('&', '&amp;')}</b><span class="state${live || revealing ? ' on' : ''}">${state}</span></div><div class="tiles">${tiles(a)}</div>`);
}
function renderOpponents() {
  put('oppList', T().seats.slice(1).map((s, i) => {
    const sk = E.SKILLS[s.skill] || E.SKILLS.regular, out = !revealing && (s.out || (!inPlay() && s.stack === 0));
    return `<li${out ? ' class="out"' : ''} style="--dot:${hueOf(s.name)}"><span class="av" data-mood="${out ? 'off' : 'idle'}" style="--hue:${hueOf(s.name)}" aria-hidden="true">${FACE}</span><span class="who"><b>${s.name} <span class="dots" data-n="${sk.pips}" aria-hidden="true"><i></i><i></i><i></i></span></b><small>${(E.STYLES[s.style] || E.STYLES.solid).label}, ${sk.label}</small></span><span class="has">${out ? 'Out' : chip(shownStack(i + 1))}</span></li>`;
  }).join(''));
}
function renderVisit() {
  if (!revealing) visitShown = { ...visit };
  const v = visitShown;
  put('visit', tiles([[num(v.hands), v.hands === 1 ? 'Hand played' : 'Hands played'], [num(v.won), v.won === 1 ? 'Hand won' : 'Hands won'],
    [v.cash ? sfmt(v.cash) : fmt(0), 'Cash result', v.cash > 0 ? 'pos' : v.cash < 0 ? 'neg' : '']]));
}
// kept true while the Menu is open too: the table plays on behind it
function renderMenu() { renderCreditMenu(!$('credConfirm').hidden && !busy); renderTableCard(); renderOpponents(); renderVisit(); }
function openMenu(tab) { $('credConfirm').hidden = true; $('getApp').hidden = !!window.Capacitor;   // the app does not offer itself
  renderMenu(); showTab(tab); $('menu').showModal(); }
// the look you pick, on a small table; examples of every hand
$('lookView').lastElementChild.append(...['AS', 'KS', null, null].map((c, i) => { const s = slotEl(c, i); s.classList.replace('slot', 'lvc'); s.querySelector(c ? '.back' : '.face').remove(); return s; }));
$('ranks').innerHTML = [['Royal flush', 'AS KS QS JS TS', 5], ['Straight flush', '9H 8H 7H 6H 5H', 5], ['Four of a kind', 'QS QH QD QC 4S', 4], ['Full house', 'JS JH JD 8C 8S', 5], ['Flush', 'AD JD 8D 6D 3D', 5],
  ['Straight', '9S 8H 7D 6C 5S', 5, 'A-2-3-4-5 is the\u00a0lowest'], ['Three of a kind', '7S 7H 7D KC 2S', 3], ['Two pair', 'AS AH 6D 6C JS', 4], ['Pair', 'TS TH AD 8C 4S', 2], ['High card', 'AS JH 8D 6C 3S', 1]]
  .map(([n, c, k, x]) => `<li><span class="who"><b>${n}</b>${x ? `<small>${x}</small>` : ''}</span><span class="ex" aria-hidden="true">${c.split(' ').map((q, i) => `<i class="${'HD'.includes(q[1]) ? 'r' : ''}${i < k ? '' : ' no'}">${q[0] === 'T' ? '10' : q[0]}<s>${{ S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' }[q[1]]}</s></i>`).join('')}</span></li>`).join('');
document.querySelectorAll('[data-jump]').forEach(b => { b.onclick = () => $(b.dataset.jump).scrollIntoView(); });
const mtabs = [...document.querySelectorAll('.mtab')];
function showTab(id, focus) {
  for (const b of mtabs) { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); }
  document.querySelectorAll('.mpanel').forEach(p => { p.hidden = p.id !== 'tab-' + id; });
  $('menu').querySelector('.sheet').scrollTop = 0;
}
mtabs.forEach((b, i) => {
  b.addEventListener('click', () => showTab(b.dataset.tab));
  b.addEventListener('keydown', e => {
    const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: mtabs.length - 1 }[e.key];
    if (k === undefined) return;
    e.preventDefault(); showTab(mtabs[(k + mtabs.length) % mtabs.length].dataset.tab, true);
  });
});
$('menuBtn').onclick = () => openMenu('look');
// ? opens the Menu straight at the rules
$('rulesBtn').onclick = () => openMenu('rules');
$('menu').addEventListener('close', popGame);
$('credReset').onclick = () => { if (!inPlay()) { renderCreditMenu(true); $('credYes').focus(); } };
$('credNo').onclick = () => renderCreditMenu();
$('credYes').onclick = () => { if (doReset()) { $('menu').close(); renderLobby(); } else renderCreditMenu(); };
$('menuClose').onclick = () => $('menu').close();
$('menu').addEventListener('click', e => { if (e.target === $('menu')) $('menu').close(); });
// a mouse click shouldn't leave focus on a button, so Space keeps meaning "deal"
document.addEventListener('pointerup', e => { const b = e.target.closest('button'); if (b && e.pointerType !== '') setTimeout(() => b.blur(), 0); });
addEventListener('keydown', e => {
  if ($('menu').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(), onButton = e.target.closest && e.target.closest('button');
  if (k === 'escape') { e.preventDefault(); return back(); }
  if (view !== 'table') { if (k === 'm') toggleMute(); return; }   // the game keys only work at the table
  if (k === ' ' || k === 'enter') { if (onButton) return; e.preventDefault(); return deal(); }
  if (e.target === $('amt') && (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright')) { e.preventDefault(); }
  const map = { f: () => humanAct('fold'), c: () => humanAct('call'), r: () => humanAct('raise'), m: toggleMute,
    1: () => preset('min'), 2: () => preset('half'), 3: () => preset('pot'), 4: () => preset('all'),
    arrowup: () => setAmt(amt + BB()), arrowdown: () => setAmt(amt - BB()), arrowright: () => setAmt(amt + BB()), arrowleft: () => setAmt(amt - BB()) };
  if (map[k]) { e.preventDefault(); map[k](); }
});
addEventListener('resize', () => { layout(); fitFinale(); });

applyTheme();
pump(false);
$('stepRule').textContent = fmt(STEP);
// a Sit & Go or tournament saved before such hands were settled (see deal): who is out, and your prize
if (S.sng && unsettled(S.sng)) settleSng(S.sng.table.hand);
if (S.mtt && unsettled(S.mtt)) settleMtt(S.mtt.table.hand);
finale = null;
go(inPlay() ? 'table' : 'home');   // the lobby first, unless a hand was left in play
$('app').classList.remove('boot');

// Android's back (and the browser's) goes one step back: it closes the finish, the Menu or a question, else it does what the arrow does.
// The page keeps one history entry of its own for as long as there is a step to go back to; on the start screen there is none, so back leaves the game.
// After a step with more behind it, it goes forward onto the same entry: Chrome skips entries made without a touch.
{
  const inside = () => view !== 'home' || !$('finale').hidden || !!document.querySelector('dialog[open]'), onEntry = () => !!(history.state && history.state.step);
  let own = 0;   // the page itself is moving in the history: what arrives then is no press of back
  const move = way => { clearTimeout(own); own = setTimeout(() => { own = 0; keep(); }, 1000); history[way](); };
  const keep = () => { if (own) return; if (inside() && !onEntry()) history.pushState({ step: 1 }, ''); else if (!inside() && onEntry()) move('back'); };
  const step = () => { const d = document.querySelector('dialog[open]'); if (d) d.close(); else if (!$('finale').hidden) $('finale').click(); else back(); };
  addEventListener('popstate', () => {
    if (own) { clearTimeout(own); own = 0; return keep(); }
    if (onEntry()) return keep();   // the browser's forward
    step(); if (inside()) move('forward');
  });
  const seen = new MutationObserver(keep);
  seen.observe($('app'), { attributes: true, attributeFilter: ['class'] });
  for (const e of [$('finale'), ...document.querySelectorAll('dialog')]) seen.observe(e, { attributes: true, attributeFilter: ['hidden', 'open'] });
  keep();
}
document.fonts?.ready.then(() => layout());
life();

if (TEST) window.__vr = {
  finish(q) { finale = q; showFinale(); },   // shows the finish screen for a made-up result ({ k, place, of, prize, spent, paid })
  get S() { return S; }, get place() { return PLACE; }, get busy() { return busy || starting; }, get amt() { return amt; }, get view() { return view; }, E, MTT, save, go, startGame, setMode,
  // the next game: go to its setup and press the big button
  play(m) { go('setup', m); startGame(); },
  // fast: no thinking time, no dealing and no transitions, so a test never waits on the clock
  set fast(v) { fast = v; document.documentElement.classList.toggle('fast', !!v); },
  // the next deal uses these cards: { button, holes: { seat: ['AS','KD'] }, board: [...] }
  rig(o) { rig = o; },
  deck() { return E.fairDeck(word); },   // a deck as the next deal would get it
  // computer players take these actions in turn ('fold', 'check', 'call', 'raise:<cents>', 'raise:all'),
  // then play passively (check or call) when mode is 'passive'
  script(list, mode = 'passive') { script = [...list]; botMode = mode; },
  stacks(list) { if (inPlay()) throw new Error('mid-hand'); list.forEach((c, i) => { if (c != null) T().seats[i].stack = c; }); save(); pump(false); }
};
try { if ('serviceWorker' in navigator && !TEST && !window.Capacitor &&   // the Android app has every file inside already
    (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch {}
})();

showVersion(document.getElementById('ver'));
// long fixed text in the Menu: the last two words are joined, so one word never sits alone on the last line
document.querySelectorAll('.sheet li, .sheet p:not([id])').forEach(el => {   // fixed text only: a p with an id is rewritten by the game
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
  for (let n; (n = w.nextNode());) if (n.data.trim()) nodes.push(n);
  const n = nodes.pop(), i = n ? n.data.trimEnd().lastIndexOf(' ') : -1;
  if (i > 0) n.data = n.data.slice(0, i) + '\u00a0' + n.data.slice(i + 1);
  else if (i === 0 && n.previousSibling && n.previousSibling.nodeType === 1) {   // a key badge then one word: keep them together
    const keep = document.createElement('span'); keep.style.whiteSpace = 'nowrap';
    n.before(keep); keep.append(keep.previousSibling, n);
  }
});
