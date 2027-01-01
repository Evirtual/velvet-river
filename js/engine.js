// Texas Hold'em engine: pure functions over a plain, JSON-safe table object. No DOM, no clock, no Math.random.
// Money is kept in whole cents (100 = 1.00), so pots split exactly and no chip can be lost to rounding.
const Engine = (() => {
  const RANKS = '23456789TJQKA', SUITS = 'SHDC';
  const RULES = { sb: 100, bb: 200, sizes: [2, 6, 9], botStack: 100000 };
  const RV = {}; [...RANKS].forEach((r, i) => { RV[r] = i + 2; });
  const MONEY = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });   // made once: a new one for every amount was slow
  const fmt = c => MONEY.format(c / 100);

  // ---------- cards ----------
  // seeded generator (mulberry32): the same seed always gives the same shuffle
  function rng32(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const fullDeck = () => { const d = []; for (const s of SUITS) for (const r of RANKS) d.push(r + s); return d; };
  function shuffle(seed, cards = fullDeck()) {
    const d = [...cards], rnd = rng32(seed);
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  // a deck for a real deal: every step draws its own number. word() gives whole numbers from 0 to 2^32 - 1; the few at the top that would
  // make some cards likelier than others are thrown away and drawn again
  function drawBelow(n, word) { const fair = 4294967296 - 4294967296 % n; let x; do x = word(); while (x >= fair); return x % n; }
  function fairDeck(word) {
    const d = fullDeck();
    for (let i = d.length - 1; i > 0; i--) { const j = drawBelow(i + 1, word); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  // ---------- hand ranking ----------
  // categories: 0 high card, 1 pair, 2 two pair, 3 trips, 4 straight, 5 flush, 6 full house, 7 quads, 8 straight flush
  function straightHigh(mask) {
    if (mask & (1 << 14)) mask |= 1 << 1;          // an Ace also plays low: A-2-3-4-5, the wheel
    for (let hi = 14; hi >= 5; hi--) { const m = 0b11111 << (hi - 4); if ((mask & m) === m) return hi; }
    return 0;
  }
  const mk = (cat, ranks) => { let score = cat; for (let i = 0; i < 5; i++) score = score * 15 + (ranks[i] || 0); return { cat, ranks, score }; };
  // best hand out of 5, 6 or 7 cards; a higher score is a better hand, equal scores tie
  function evaluate(cards) {
    const cnt = new Array(15).fill(0), bySuit = { S: [], H: [], D: [], C: [] };
    let mask = 0;
    for (const c of cards) { const v = RV[c[0]]; cnt[v]++; bySuit[c[1]].push(v); mask |= 1 << v; }
    let flush = null;
    for (const s of SUITS) if (bySuit[s].length >= 5) flush = bySuit[s].sort((a, b) => b - a);
    if (flush) { let fm = 0; for (const v of flush) fm |= 1 << v; const sf = straightHigh(fm); if (sf) return mk(8, [sf]); }
    const quads = [], trips = [], pairs = [];
    for (let v = 14; v >= 2; v--) { if (cnt[v] === 4) quads.push(v); else if (cnt[v] === 3) trips.push(v); else if (cnt[v] === 2) pairs.push(v); }
    // top n cards that are not in `skip`, counted with repeats (a third pair can be a two-pair kicker)
    const kick = (skip, n) => { const out = []; for (let v = 14; v >= 2 && out.length < n; v--) if (!skip.includes(v)) for (let k = 0; k < cnt[v] && out.length < n; k++) out.push(v); return out; };
    if (quads.length) return mk(7, [quads[0], ...kick([quads[0]], 1)]);
    if (trips.length && (trips.length > 1 || pairs.length)) return mk(6, [trips[0], Math.max(trips[1] || 0, pairs[0] || 0)]);
    if (flush) return mk(5, flush.slice(0, 5));
    const st = straightHigh(mask);
    if (st) return mk(4, [st]);
    if (trips.length) return mk(3, [trips[0], ...kick([trips[0]], 2)]);
    if (pairs.length >= 2) return mk(2, [pairs[0], pairs[1], ...kick([pairs[0], pairs[1]], 1)]);
    if (pairs.length) return mk(1, [pairs[0], ...kick([pairs[0]], 3)]);
    return mk(0, kick([], 5));
  }
  // the five cards that make the hand (for highlighting)
  function best5(cards) {
    if (cards.length <= 5) return { cards: [...cards], ...evaluate(cards) };
    let best = null;
    const n = cards.length, pick = [];
    (function rec(start) {
      if (pick.length === 5) { const hand = pick.map(i => cards[i]), ev = evaluate(hand); if (!best || ev.score > best.score) best = { cards: hand, ...ev }; return; }
      for (let i = start; i <= n - (5 - pick.length); i++) { pick.push(i); rec(i + 1); pick.pop(); }
    })(0);
    return best;
  }
  const ONE = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };
  const MANY = { 2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens', 8: 'Eights', 9: 'Nines', 10: 'Tens', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces' };
  const CATS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
  function handName(ev) {
    const r = ev.ranks;
    switch (ev.cat) {
      case 8: return r[0] === 14 ? 'Royal flush' : `Straight flush, ${ONE[r[0]]} high`;
      case 7: return `Four of a kind, ${MANY[r[0]]}`;
      case 6: return `Full house, ${MANY[r[0]]} full of ${MANY[r[1]]}`;
      case 5: return `Flush, ${ONE[r[0]]} high`;
      case 4: return `Straight, ${ONE[r[0]]} high`;
      case 3: return `Three of a kind, ${MANY[r[0]]}`;
      case 2: return `Two pair, ${MANY[r[0]]} and ${MANY[r[1]]}`;
      case 1: return `Pair of ${MANY[r[0]]}`;
      default: return `High card, ${ONE[r[0]]}`;
    }
  }

  // ---------- table ----------
  // blinds: { sb, bb, ante } in cents for the next hand; the cash game uses RULES.sb / RULES.bb and no ante
  function createTable(players, blinds) {
    const t = { seats: players.map(p => ({ name: p.name, stack: p.stack, bot: !!p.bot, style: p.style || null, skill: p.skill || null, out: !!p.out })), button: -1, handNo: 0, hand: null };
    if (blinds) t.blinds = { sb: blinds.sb, bb: blinds.bb, ante: blinds.ante || 0 };
    return t;
  }
  const blindsOf = tbl => tbl.blinds || { sb: RULES.sb, bb: RULES.bb, ante: 0 };
  const canPlay = s => !!s && !s.out && s.stack > 0;
  function nextIdx(n, from, ok) { for (let k = 1; k <= n; k++) { const i = ((from + k) % n + n) % n; if (ok(i)) return i; } return -1; }
  const inPlay = tbl => !!(tbl.hand && tbl.hand.phase === 'betting');
  // which seat gets the button next hand: the next seat round the table that has chips
  const nextButton = tbl => nextIdx(tbl.seats.length, tbl.button, i => canPlay(tbl.seats[i]));
  // seats in the order they get cards: starting left of the button
  function dealOrder(tbl, button) {
    const n = tbl.seats.length, out = [];
    for (let k = 1; k <= n; k++) { const i = (button + k) % n; if (canPlay(tbl.seats[i])) out.push(i); }
    return out;
  }
  // a deck that deals the given hole cards and board (burn cards included); everything else is shuffled by seed
  function stackDeck(tbl, button, holes = {}, board = [], seed = 1) {
    const order = dealOrder(tbl, button), N = order.length, deck = new Array(52).fill(null);
    order.forEach((seat, k) => { const h = holes[seat]; if (h) { if (h[0]) deck[k] = h[0]; if (h[1]) deck[N + k] = h[1]; } });
    const bpos = [2 * N + 1, 2 * N + 2, 2 * N + 3, 2 * N + 5, 2 * N + 7];
    board.forEach((c, k) => { deck[bpos[k]] = c; });
    const used = new Set(deck.filter(Boolean));
    if (used.size !== deck.filter(Boolean).length) throw new Error('a card is stacked twice');
    const rest = shuffle(seed, fullDeck().filter(c => !used.has(c)));
    for (let i = 0; i < 52; i++) if (!deck[i]) deck[i] = rest.pop();
    return deck;
  }

  function put(tbl, i, amt) {
    const h = tbl.hand, p = h.players[i], s = tbl.seats[i];
    amt = Math.min(amt, s.stack);
    s.stack -= amt; p.bet += amt; p.total += amt;
    if (s.stack === 0) p.allIn = true;
    return amt;
  }
  function startHand(tbl, opts = {}) {
    if (inPlay(tbl)) throw new Error('a hand is already in play');
    const n = tbl.seats.length;
    if (tbl.seats.filter(canPlay).length < 2) throw new Error('need two players with chips');
    const button = opts.button != null && canPlay(tbl.seats[opts.button]) ? opts.button : nextButton(tbl);
    const seed = opts.deck ? 0 : (opts.seed >>> 0) || 1;   // 0: the deck was given, no number makes it again
    const deck = opts.deck ? [...opts.deck] : shuffle(seed);
    const P = tbl.seats.map(s => canPlay(s) ? { cards: [], bet: 0, total: 0, folded: false, allIn: false, actedAt: -1, label: '' } : null);
    const dealt = i => P[i] !== null;
    const heads = P.filter(Boolean).length === 2;
    // heads-up the button posts the small blind and acts first before the flop
    const sb = heads ? button : nextIdx(n, button, dealt), bb = nextIdx(n, sb, dealt);
    const B = blindsOf(tbl);
    const h = { no: tbl.handNo + 1, seed, deck, pos: 0, button, sb, bb, board: [], street: 'preflop', players: P,
      toAct: -1, currentBet: 0, minRaise: B.bb, fullRaises: 0, phase: 'betting', pots: [], results: null, refunds: [], log: [],
      startStacks: tbl.seats.map(s => s.stack), blinds: { sb: B.sb, bb: B.bb, ante: B.ante } };
    tbl.hand = h; tbl.button = button; tbl.handNo++;
    // antes: every player dealt in puts in the same small amount; it goes straight into the pot, it is not a bet
    if (B.ante > 0) for (const i of dealOrder(tbl, button)) {
      const s = tbl.seats[i], paid = Math.min(B.ante, s.stack);
      s.stack -= paid; P[i].total += paid;
      if (s.stack === 0) P[i].allIn = true;
      P[i].label = `Ante ${fmt(paid)}` + (P[i].allIn ? ' all-in' : '');
      h.log.push({ seat: i, street: 'preflop', type: 'ante', amount: paid });
    }
    for (const [i, amt, tag] of [[sb, B.sb, 'SB'], [bb, B.bb, 'BB']]) {
      const paid = put(tbl, i, amt);
      P[i].label = `${tag} ${fmt(paid)}` + (P[i].allIn ? ' all-in' : '');
      h.log.push({ seat: i, street: 'preflop', type: tag.toLowerCase(), amount: paid });
    }
    h.currentBet = B.bb;   // a short big blind still means a full big blind to call
    const order = dealOrder(tbl, button);
    for (let r = 0; r < 2; r++) for (const i of order) P[i].cards.push(deck[h.pos++]);
    return progress(tbl, bb);
  }

  const live = h => h.players.map((p, i) => p && !p.folded ? i : -1).filter(i => i >= 0);
  const able = h => live(h).filter(i => !h.players[i].allIn);
  // still has to act this round: has not acted yet, or faces a bigger bet. A lone player who can still bet,
  // with everyone else all-in, has nothing to do once their bet is matched.
  function needsAct(h, i) {
    const p = h.players[i];
    if (!p || p.folded || p.allIn) return false;
    if (able(h).length === 1 && p.bet >= topOther(h, i)) return false;
    return p.actedAt < 0 || p.bet < h.currentBet;
  }
  // the biggest bet in front of any other player still in the hand
  const topOther = (h, i) => Math.max(0, ...live(h).filter(j => j !== i).map(j => h.players[j].bet));
  const potTotal = h => h.players.reduce((a, p) => a + (p ? p.total : 0), 0);

  function legal(tbl) {
    const h = tbl.hand;
    if (!h || h.phase !== 'betting') return null;
    const i = h.toAct, p = h.players[i], s = tbl.seats[i];
    const others = able(h).filter(j => j !== i).length;
    // with everyone else all-in, only what they actually put in can be called
    const target = others > 0 ? h.currentBet : Math.max(p.bet, Math.min(h.currentBet, topOther(h, i)));
    const toCall = Math.min(target - p.bet, s.stack);
    const maxTo = p.bet + s.stack;
    // a raise needs chips above the current bet, someone left to call it, and the betting open to this player:
    // an all-in for less than a full raise does not reopen it for players who have already acted
    const canRaise = maxTo > h.currentBet && others > 0 && p.actedAt !== h.fullRaises;
    const minTo = Math.min(h.currentBet + h.minRaise, maxTo);
    return { seat: i, toCall, canCheck: toCall === 0, canRaise, minTo, maxTo, isBet: h.currentBet === 0, currentBet: h.currentBet, myBet: p.bet, pot: potTotal(h) };
  }

  function act(tbl, a) {
    const h = tbl.hand;
    if (!h || h.phase !== 'betting') throw new Error('no betting now');
    const i = h.toAct, p = h.players[i], L = legal(tbl);
    let amount = 0, wasBet = false;
    if (a.type === 'fold') { p.folded = true; p.label = 'Fold'; }
    else if (a.type === 'check') { if (!L.canCheck) throw new Error('cannot check: there is a bet to call'); p.label = 'Check'; }
    else if (a.type === 'call') {
      if (L.canCheck) throw new Error('nothing to call');
      amount = put(tbl, i, L.toCall);
      p.label = p.allIn ? `All-in ${fmt(p.bet)}` : `Call ${fmt(amount)}`;
    } else if (a.type === 'raise') {
      const to = Math.round(a.to);
      if (!L.canRaise) throw new Error('raising is not open to this player');
      if (!(to >= L.minTo && to <= L.maxTo)) throw new RangeError(`raise must be to ${fmt(L.minTo)} - ${fmt(L.maxTo)}`);
      const by = to - h.currentBet;
      wasBet = h.currentBet === 0;
      if (by >= h.minRaise) { h.minRaise = by; h.fullRaises++; }   // a full raise sets the next minimum and reopens the betting
      h.currentBet = to;
      amount = put(tbl, i, to - p.bet);
      p.label = p.allIn ? `All-in ${fmt(to)}` : wasBet ? `Bet ${fmt(to)}` : `Raise to ${fmt(to)}`;
    } else throw new Error('unknown action ' + a.type);
    p.actedAt = h.fullRaises;
    h.log.push({ seat: i, street: h.street, type: a.type, amount, to: p.bet, allIn: p.allIn, bet: wasBet });
    return progress(tbl, i);
  }

  // a bet nobody matched goes back to the player who made it
  function returnUncalled(tbl) {
    const h = tbl.hand;
    let top = -1, m1 = 0, m2 = 0;
    h.players.forEach((p, i) => { if (!p) return; if (p.bet > m1) { m2 = m1; m1 = p.bet; top = i; } else if (p.bet > m2) m2 = p.bet; });
    if (top < 0 || m1 <= m2) return;
    const d = m1 - m2, p = h.players[top];
    p.bet -= d; p.total -= d; tbl.seats[top].stack += d;
    if (tbl.seats[top].stack > 0) p.allIn = false;
    h.refunds.push({ seat: top, amount: d, street: h.street });
  }
  function dealStreet(h) {
    h.pos++;   // burn
    const n = h.street === 'preflop' ? 3 : 1;
    for (let k = 0; k < n; k++) h.board.push(h.deck[h.pos++]);
    h.street = { preflop: 'flop', flop: 'turn', turn: 'river' }[h.street];
  }
  function progress(tbl, from) {
    const h = tbl.hand, n = h.players.length;
    const L = live(h);
    if (L.length === 1) return finish(tbl, L[0]);
    const nxt = nextIdx(n, from, i => needsAct(h, i));
    if (nxt >= 0) { h.toAct = nxt; return tbl; }
    // the betting round is over
    returnUncalled(tbl);
    for (const p of h.players) if (p) { p.bet = 0; p.actedAt = -1; if (!p.folded && !p.allIn) p.label = ''; }
    h.currentBet = 0; h.minRaise = h.blinds.bb; h.fullRaises = 0;
    if (h.street === 'river') return showdown(tbl);
    dealStreet(h);
    if (able(h).length < 2) {             // nobody left to bet against: run the board out
      while (h.street !== 'river') dealStreet(h);
      return showdown(tbl);
    }
    h.toAct = nextIdx(n, h.button, i => needsAct(h, i));
    return tbl;
  }

  // main pot and side pots from what each player put in. Folded players' chips stay in, but they can't win.
  function pots(h, withoutBets = false) {
    const c = h.players.map(p => p ? p.total - (withoutBets ? p.bet : 0) : 0);
    const L = live(h);
    const levels = [...new Set(L.map(i => c[i]))].sort((a, b) => a - b);
    const out = [];
    let prev = 0;
    for (const lv of levels) {
      let amount = 0;
      for (const x of c) amount += Math.max(0, Math.min(x, lv) - prev);
      if (amount > 0) out.push({ amount, eligible: L.filter(i => c[i] >= lv) });
      prev = lv;
    }
    let extra = 0;
    for (const x of c) extra += Math.max(0, x - prev);
    if (extra) { if (out.length) out[out.length - 1].amount += extra; else out.push({ amount: extra, eligible: L }); }
    return out;
  }
  function results(tbl, won, shown) {
    const h = tbl.hand;
    h.results = h.players.map((p, i) => p ? { won: won[i] || 0, net: (won[i] || 0) - p.total, shown: !!shown[i], hand: shown[i] ? shown[i].name : null, best: shown[i] ? shown[i].cards : null } : null);
    h.players.forEach((p, i) => { if (p) tbl.seats[i].stack += won[i] || 0; });
    h.phase = 'done'; h.toAct = -1;
    return tbl;
  }
  function finish(tbl, w) {
    const h = tbl.hand;
    returnUncalled(tbl);
    const amount = potTotal(h);
    h.pots = [{ amount, eligible: [w], winners: [w], shares: { [w]: amount } }];
    h.players.forEach(p => { if (p) p.bet = 0; });
    return results(tbl, { [w]: amount }, {});
  }
  function showdown(tbl) {
    const h = tbl.hand, n = h.players.length;
    h.street = 'showdown';
    const shown = {}, won = {};
    for (const i of live(h)) { const b = best5([...h.players[i].cards, ...h.board]); shown[i] = { score: b.score, name: handName(b), cards: b.cards }; }
    // odd chips go to the winner closest to the left of the button. tbl.unit: the smallest chip in cents; what is less than one goes to the first of them
    const unit = tbl.unit || 1;
    const fromButton = i => (i - h.button - 1 + n) % n;
    h.pots = pots(h).map(pot => {
      const top = Math.max(...pot.eligible.map(i => shown[i].score));
      const winners = pot.eligible.filter(i => shown[i].score === top).sort((a, b) => fromButton(a) - fromButton(b));
      const each = Math.floor(pot.amount / winners.length / unit) * unit, left = pot.amount - each * winners.length, odd = Math.floor(left / unit);
      const shares = {};
      winners.forEach((w, k) => { shares[w] = each + (k < odd ? unit : 0) + (k === 0 ? left % unit : 0); won[w] = (won[w] || 0) + shares[w]; });
      return { ...pot, winners, shares, hand: shown[winners[0]].name };
    });
    return results(tbl, won, shown);
  }

  // ---------- computer players ----------
  // Bots decide from a view that holds only what a real player could know: their own two cards, the board,
  // the bets and stacks. Nobody's hidden cards and no deck order are in it.
  const STYLES = {
    tight:   { label: 'Tight',  play: 8, raise: 10, bet: 0.62, reraise: 0.82, margin: 0.04, bluff: 0.03 },
    solid:   { label: 'Solid',  play: 7, raise: 9,  bet: 0.56, reraise: 0.76, margin: 0,    bluff: 0.08 },
    loose:   { label: 'Loose',  play: 5, raise: 8,  bet: 0.50, reraise: 0.70, margin: -0.04, bluff: 0.16 },
    station: { label: 'Caller', play: 4, raise: 12, bet: 0.70, reraise: 0.90, margin: -0.10, bluff: 0.02 }
  };
  // How well a computer player plays. All three see exactly the same: what is on the table.
  const SKILLS = {
    rookie: { label: 'Beginner', pips: 1 },
    regular: { label: 'Regular', pips: 2 },
    expert: { label: 'Expert', pips: 3 }
  };
  function view(tbl, i = tbl.hand.toAct) {
    const h = tbl.hand, L = legal(tbl), seat = tbl.seats[i];
    const inHand = h.players.map((p, j) => p ? j : -1).filter(j => j >= 0), n = tbl.seats.length;
    const dist = (i - h.button + n) % n, N = inHand.length;
    const rank = inHand.map(j => (j - h.button + n) % n).sort((a, b) => a - b).indexOf(dist);   // 0 = button, 1 = SB, ...
    // public facts: who made the last raise before the flop, and whether this seat acts last after the flop
    const pre = h.log.filter(e => e.street === 'preflop' && e.type === 'raise');
    const after = j => (j - h.button - 1 + n) % n;
    const actors = live(h).filter(j => !h.players[j].allIn);
    return { seat: i, style: seat.style, skill: seat.skill || 'regular',
      aggressor: pre.length ? pre[pre.length - 1].seat === i : false,
      inPosition: actors.length > 0 && actors.every(j => after(j) <= after(i)),
      streetBets: h.log.filter(e => e.street === h.street && e.type === 'raise').length,
      cards: [...h.players[i].cards], board: [...h.board], street: h.street,
      toCall: L.toCall, canCheck: L.canCheck, canRaise: L.canRaise, minTo: L.minTo, maxTo: L.maxTo, currentBet: h.currentBet,
      myBet: h.players[i].bet, stack: seat.stack, pot: potTotal(h), bb: h.blinds.bb, raises: h.fullRaises,
      opponents: live(h).length - 1, dealt: N, late: rank === 0 || (N > 3 && rank === N - 1), early: N >= 6 && (rank === 3 || rank === 4) };
  }
  // Chen formula: a quick preflop score for two cards (AA 20, AKs 12, 72o -1)
  function chen(cards) {
    const pts = v => v === 14 ? 10 : v === 13 ? 8 : v === 12 ? 7 : v === 11 ? 6 : v / 2;
    let a = RV[cards[0][0]], b = RV[cards[1][0]];
    if (b > a) [a, b] = [b, a];
    if (a === b) return Math.max(5, pts(a) * 2);
    let s = pts(a);
    if (cards[0][1] === cards[1][1]) s += 2;
    const gap = a - b - 1;
    s -= [0, 1, 2, 4][gap] ?? 5;
    if (gap <= 1 && a < 12) s += 1;
    return Math.ceil(s);
  }
  // chance to win against `opp` random hands, by sampling the unseen cards
  function equity(cards, board, opp, iters, rnd) {
    const known = new Set([...cards, ...board]);
    const rest = fullDeck().filter(c => !known.has(c));
    const need = 2 * opp + (5 - board.length);
    let score = 0;
    for (let it = 0; it < iters; it++) {
      for (let k = 0; k < need; k++) { const j = k + Math.floor(rnd() * (rest.length - k)); [rest[k], rest[j]] = [rest[j], rest[k]]; }
      const full = [...board, ...rest.slice(2 * opp, need)];
      const me = evaluate([...cards, ...full]).score;
      let ties = 0, lose = false;
      for (let o = 0; o < opp && !lose; o++) {
        const s = evaluate([rest[2 * o], rest[2 * o + 1], ...full]).score;
        if (s > me) lose = true; else if (s === me) ties++;
      }
      if (!lose) score += 1 / (ties + 1);
    }
    return score / iters;
  }
  function decide(v, rnd, opts = {}) {
    if (v.skill === 'rookie') return rookie(v, rnd, opts);
    if (v.skill === 'expert') return expert(v, rnd, opts);
    return regular(v, rnd, opts);
  }
  // Regular: the plain plan. A starting-hand score before the flop; after it, chance of winning against
  // random hands compared with the price of a call.
  function regular(v, rnd, opts = {}) {
    const S = STYLES[v.style] || STYLES.solid;
    const to = x => ({ type: 'raise', to: Math.max(v.minTo, Math.min(v.maxTo, Math.round(x / 100) * 100)) });
    const passive = () => v.canCheck ? { type: 'check' } : { type: 'call' };
    const raise = x => v.canRaise ? to(x) : passive();
    const give = () => v.canCheck ? { type: 'check' } : { type: 'fold' };
    if (v.street === 'preflop') {
      // fewer players dealt in means weaker hands win, so ranges widen: heads-up about 3 points
      const c = chen(v.cards) + (v.late ? 1 : 0) - (v.early ? 1 : 0) + Math.max(0, 6 - (v.dealt || 6)) * 0.75;
      // a short stack (12 big blinds or less) has no room to raise and fold: it goes all-in or gets out
      const bbs = (v.stack + v.myBet) / v.bb;
      if (bbs <= 12 && v.canRaise) {
        const need = v.currentBet <= v.bb ? S.play - 1 - (12 - bbs) / 4 : S.play + 1 - (12 - bbs) / 6;
        if (c >= need) return { type: 'raise', to: v.maxTo };
        return v.canCheck ? { type: 'check' } : v.toCall * 3 <= v.pot && c >= S.play - 2 ? { type: 'call' } : { type: 'fold' };
      }
      if (v.currentBet <= v.bb) {               // nobody has raised yet
        if (c >= S.raise) return raise(v.bb * (2.5 + rnd() * 1.5) + v.pot * 0.5);
        return c >= S.play ? passive() : give();
      }
      const price = v.toCall / v.bb;
      if (c >= S.raise + 2 * (v.raises - 1) + (price > 20 ? 2 : 0)) return raise(v.currentBet * 3);
      if (c >= S.play + Math.min(5, price / 3) || (v.toCall <= v.bb && c >= S.play - 1)) return passive();
      return give();
    }
    const eq = equity(v.cards, v.board, Math.max(1, v.opponents), opts.iters || 160, rnd);
    if (v.canCheck) {
      if (eq >= S.bet) return raise(v.currentBet + v.pot * (0.5 + rnd() * 0.25));
      if (rnd() < S.bluff) return raise(v.pot * 0.5);
      return { type: 'check' };
    }
    const odds = v.toCall / (v.pot + v.toCall);
    if (eq >= S.reraise && rnd() < 0.7) return raise(v.currentBet + (v.pot + v.toCall) * 0.75);
    return eq >= odds + S.margin ? { type: 'call' } : { type: 'fold' };
  }
  // Beginner: the usual mistakes. Plays too many hands and ignores position, misjudges its chances by a lot,
  // calls too much, sizes bets at random and bluffs at random moments.
  function rookie(v, rnd, opts = {}) {
    const loose = { ...v, late: false, early: false };
    if (v.street === 'preflop') {
      const a = regular({ ...loose, cards: v.cards }, rnd, opts);
      // limps and calls with hands a regular would throw away
      if (a.type === 'fold' && !v.canCheck && v.toCall <= v.bb * 4 && chen(v.cards) + 3 >= (STYLES[v.style] || STYLES.solid).play) return { type: 'call' };
      if (a.type === 'raise' && rnd() < 0.35) return v.canCheck ? { type: 'check' } : { type: 'call' };
      return a;
    }
    const raw = equity(v.cards, v.board, Math.max(1, v.opponents), opts.iters || 60, rnd);
    const eq = Math.max(0, Math.min(1, raw + (rnd() - 0.4) * 0.3));    // over-rates its hand more often than not
    const size = x => ({ type: 'raise', to: Math.max(v.minTo, Math.min(v.maxTo, Math.round(x / 100) * 100)) });
    if (v.canCheck) {
      if (v.canRaise && (eq > 0.6 || rnd() < 0.1)) return size(v.pot * (0.3 + rnd() * 1.0));
      return { type: 'check' };
    }
    const odds = v.toCall / (v.pot + v.toCall);
    if (v.canRaise && eq > 0.8 && rnd() < 0.5) return size(v.currentBet * 2 + v.pot * rnd() * 0.5);
    return eq + 0.1 >= odds || (v.toCall <= v.pot * 0.5 && rnd() < 0.5) ? { type: 'call' } : { type: 'fold' };
  }
  // Expert: reads position and stack sizes, discounts its chances against players who bet big (they rarely
  // hold random hands), continues as the pre-flop raiser, sizes bets by strength, picks bluffs where they
  // work (few opponents, last to act, checked to), slow-plays now and then, and calls with draws only when
  // the chips behind make it pay.
  function expert(v, rnd, opts = {}) {
    const S = STYLES[v.style] || STYLES.solid;
    const to = x => ({ type: 'raise', to: Math.max(v.minTo, Math.min(v.maxTo, Math.round(x / 100) * 100)) });
    const raise = x => v.canRaise ? to(x) : v.canCheck ? { type: 'check' } : { type: 'call' };
    if (v.street === 'preflop') {
      const base = chen(v.cards) + Math.max(0, 6 - (v.dealt || 6)) * 0.75;
      const c = base + (v.late ? 1.6 : 0) - (v.early ? 1.4 : 0);
      const bbs = (v.stack + v.myBet) / v.bb;
      if (bbs <= 15 && v.canRaise) {             // push or fold, wider late and when nobody has raised
        const need = (v.currentBet <= v.bb ? S.play - 1.5 : S.play + 0.5) - (15 - bbs) / 4 - (v.late ? 1 : 0);
        if (c >= need) return { type: 'raise', to: v.maxTo };
        return v.canCheck ? { type: 'check' } : { type: 'fold' };
      }
      if (v.currentBet <= v.bb) {
        if (c >= S.raise - (v.late ? 1 : 0)) return raise(v.bb * 2.5 + (v.pot - v.bb * 1.5));   // 2.5 big blinds, one more per limper
        if (v.late && v.canRaise && c >= S.play - 1 && rnd() < 0.35) return raise(v.bb * 2.5 + (v.pot - v.bb * 1.5));   // steal
        return c >= S.play + (v.early ? 0.5 : 0) ? (v.canCheck ? { type: 'check' } : { type: 'call' }) : v.canCheck ? { type: 'check' } : { type: 'fold' };
      }
      const price = v.toCall / v.bb;
      if (c >= S.raise + 1.5 * (v.raises - 1) + (price > 20 ? 2 : 0)) return raise(v.currentBet * (v.inPosition ? 3 : 3.5));
      if (v.late && v.raises === 1 && c >= S.play && rnd() < 0.12) return raise(v.currentBet * 3);   // a light 3-bet in position
      const deep = (v.stack - v.toCall) / v.bb > 40;   // small pairs and suited connectors want deep stacks
      if (c >= S.play + Math.min(5, price / 3) - (deep && (v.cards[0][0] === v.cards[1][0] || v.cards[0][1] === v.cards[1][1]) ? 1 : 0)) return { type: 'call' };
      return { type: 'fold' };
    }
    const opp = Math.max(1, v.opponents);
    const eq0 = equity(v.cards, v.board, opp, opts.iters || 320, rnd);
    // a bet or raise narrows what the bettor holds: the bigger and the more of them, the stronger
    const pressure = v.canCheck ? 0 : Math.min(1, v.toCall / Math.max(1, v.pot - v.toCall)) * 0.12 + v.streetBets * 0.05;
    const eq = eq0 - pressure;
    const spr = v.stack / Math.max(1, v.pot);
    if (v.canCheck) {
      if (eq0 >= 0.85 && rnd() < 0.25 && v.street !== 'river') return { type: 'check' };     // slow-play a monster
      if (eq0 >= 0.7) return raise(v.currentBet + v.pot * (0.6 + rnd() * 0.2));
      if (eq0 >= S.bet - 0.04) return raise(v.currentBet + v.pot * (0.45 + rnd() * 0.15));
      if (v.aggressor && v.street === 'flop' && opp <= 2 && rnd() < 0.6) return raise(v.pot * 0.4);   // continue as the raiser
      if (v.inPosition && opp <= 2 && rnd() < S.bluff * 2.5) return raise(v.pot * 0.55);            // checked to, last to act
      return { type: 'check' };
    }
    const odds = v.toCall / (v.pot + v.toCall);
    // with cards to come and chips behind, a draw can call a little light (implied odds)
    const implied = v.street !== 'river' && spr > 3 ? 0.04 : 0;
    if (eq >= S.reraise - 0.04 && v.canRaise) return raise(v.currentBet + (v.pot + v.toCall) * (0.7 + rnd() * 0.2));
    if (v.street === 'flop' && v.canRaise && opp === 1 && eq0 >= 0.3 && eq0 < 0.45 && rnd() < 0.15) return raise(v.currentBet * 3);   // semi-bluff
    return eq >= odds - implied + S.margin / 2 ? { type: 'call' } : { type: 'fold' };
  }
  const botAction = (tbl, rnd, opts) => decide(view(tbl), rnd, opts);

  return { RULES, STYLES, SKILLS, RV, fmt, rng32, fullDeck, shuffle, drawBelow, fairDeck, evaluate, best5, handName, createTable, blindsOf, canPlay, inPlay, nextButton, dealOrder,
    stackDeck, startHand, legal, act, pots, potTotal, view, chen, equity, decide, botAction };
})();
