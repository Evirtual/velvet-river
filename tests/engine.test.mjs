// Engine tests. Run with:  npm test
// The engine is js/engine.js, the same file the page loads, so what is tested is exactly what players get.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8');
const E = new Function(src + ';return Engine')();

const $ = x => Math.round(x * 100);                       // 1.50 -> 150 cents
const ev = s => E.evaluate(s.split(' '));
const beats = (a, b) => ev(a).score > ev(b).score;
const ties = (a, b) => ev(a).score === ev(b).score;
const name = s => E.handName(ev(s));
const table = stacks => E.createTable(stacks.map((st, i) => ({ name: 'P' + i, stack: $(st), bot: true, style: 'solid' })));
// start a hand with these hole cards ({seat: ['AS','KD']}) and board, the rest shuffled
const deal = (t, button, holes = {}, board = []) => E.startHand(t, { button, deck: E.stackDeck(t, button, holes, board, 99) });
const A = (t, type, to) => E.act(t, to == null ? { type } : { type, to: $(to) });
const stacks = t => t.seats.map(s => s.stack / 100);

test('deck: 52 different cards; the same seed gives the same shuffle, another seed a different one', () => {
  const a = E.shuffle(12345), b = E.shuffle(12345), c = E.shuffle(54321);
  assert.equal(a.length, 52);
  assert.equal(new Set(a).size, 52);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

// whole numbers from 0 to 2^32 - 1, repeatable
const words = seed => { const r = E.rng32(seed); return () => r() * 2 ** 32; };
test('real deals: every card exactly once, and every step of the shuffle draws its own number', () => {
  const w = words(5); let n = 0;
  for (let k = 0; k < 2000; k++) { n = 0; const d = E.fairDeck(() => { n++; return w(); }); assert.equal(d.length, 52); assert.equal(new Set(d).size, 52); assert.ok(n >= 51, n + ' numbers for 51 steps'); }
  const t = table([100, 100]), d = E.fairDeck(w); E.startHand(t, { deck: d }); assert.deepEqual(t.hand.deck, d); assert.equal(t.hand.seed, 0, 'no number is kept that could make the deck again');
});

test('real deals: numbers that would make some cards likelier are thrown away', () => {
  // for 52 cards the last 2^32 % 52 = 48 numbers are one too many for some places
  assert.equal(2 ** 32 % 52, 48);
  const give = list => () => { assert.ok(list.length, 'asked for too many numbers'); return list.shift(); };
  assert.equal(E.drawBelow(52, give([2 ** 32 - 49])), 51, 'the last fair number');
  assert.equal(E.drawBelow(52, give([2 ** 32 - 48, 2 ** 32 - 1, 7])), 7, 'both unfair ones are drawn again');
  assert.equal(E.drawBelow(2, give([2 ** 32 - 1])), 1, 'two places divide evenly: nothing is thrown away');
});

test('real deals: over 40,000 shuffles every card lands in every place equally often, and pairs of neighbours too', () => {
  const w = words(2026), N = 40000, at = new Map(E.fullDeck().map((c, i) => [c, i])), place = new Float64Array(52 * 52), pair = new Float64Array(52 * 52);
  for (let k = 0; k < N; k++) { const d = E.fairDeck(w); for (let i = 0; i < 52; i++) place[i * 52 + at.get(d[i])]++; for (let i = 0; i < 51; i++) pair[at.get(d[i]) * 52 + at.get(d[i + 1])]++; }
  // chi-square: about as large as its degrees of freedom when fair, with a spread of sqrt(2 x that); five spreads allowed
  const chi = (a, e, skip) => a.reduce((s, x, i) => skip && i % 53 === 0 ? s : s + (x - e) ** 2 / e, 0), near = (x, df, m) => assert.ok(Math.abs(x - df) < 5 * Math.sqrt(2 * df), m + ': ' + x.toFixed(0) + ' for ' + df);
  near(chi(place, N / 52), 51 * 51, 'places'); near(chi(pair, N * 51 / (52 * 51), true), 52 * 51 - 1, 'neighbours');
});

test('hand ranking: every category beats the one below it, with its name', () => {
  const ladder = [
    ['AS KD 9H 7C 5S 3D 2H', 'High card, Ace'],
    ['QS QD 9H 7C 5S 3D 2H', 'Pair of Queens'],
    ['QS QD 9H 9C 5S 3D 2H', 'Two pair, Queens and Nines'],
    ['7S 7D 7H KC 5S 3D 2H', 'Three of a kind, Sevens'],
    ['9S 8D 7H 6C 5S KD 2H', 'Straight, Nine high'],
    ['AH JH 8H 4H 2H KS QD', 'Flush, Ace high'],
    ['3S 3D 3H KC KS 9D 2H', 'Full house, Threes full of Kings'],
    ['5S 5D 5H 5C KS 9D 2H', 'Four of a kind, Fives'],
    ['9H 8H 7H 6H 5H KS AD', 'Straight flush, Nine high'],
    ['AH KH QH JH TH 2S 3D', 'Royal flush']
  ];
  ladder.forEach(([h, n], i) => {
    assert.equal(name(h), n);
    if (i) assert.ok(beats(h, ladder[i - 1][0]), `${n} should beat ${ladder[i - 1][1]}`);
  });
});

test('kickers decide hands of the same rank', () => {
  assert.ok(beats('AS AD KH 7C 5S 3D 2H', 'AH AC QH 7D 5C 3S 2D'), 'pair: K kicker beats Q');
  assert.ok(beats('AS AD KH 9C 5S 3D 2H', 'AH AC KD 8C 5C 3S 2D'), 'pair: third kicker');
  assert.ok(beats('KS KD 4H 4C AS 3D 2H', 'KH KC 4D 4S QS 3S 2D'), 'two pair: kicker');
  assert.ok(beats('KS KD 5H 5C 2S 3D 7H', 'KH KC 4D 4S AS 3S 7D'), 'two pair: second pair before kicker');
  assert.ok(beats('7S 7D 7H AC 4S 3D 2H', '7S 7D 7H KC QS 3D 2H'), 'trips: kicker');
  assert.ok(beats('AH JH 9H 4H 2H', 'AD JD 8D 4D 2D'), 'flush: third card');
  assert.ok(beats('9S 9D 9H 9C AS', '9S 9D 9H 9C KS'), 'quads: kicker');
  assert.ok(beats('AS KD 9H 7C 4S', 'AH KC 9D 7S 3S'), 'high card: fifth card');
  assert.ok(beats('QS QD QH 2C 2S', 'JS JD JH AC AS'), 'full house: trips first');
  assert.ok(beats('QS QD QH 3C 3S', 'QS QD QH 2C 2S 9H 8D'), 'full house: then the pair');
});

test('wheel straight: A-2-3-4-5 is a five-high straight, the lowest one', () => {
  assert.equal(name('AS 2D 3H 4C 5S 9D JH'), 'Straight, Five high');
  assert.ok(beats('6S 2D 3H 4C 5S 9D JH', 'AS 2D 3H 4C 5S 9D JH'), 'six-high beats the wheel');
  assert.ok(beats('AS 2D 3H 4C 5S 9D JH', '9S 9D 9H 4C 5S 2D JH'), 'the wheel beats trips');
  assert.equal(name('AH 2H 3H 4H 5H KS KD'), 'Straight flush, Five high');
  assert.equal(name('AS KD QH JC TS 2D 3H'), 'Straight, Ace high');
  assert.equal(name('KS AD 2H 3C 4S 9D 8H'), 'High card, Ace', 'no wrap-around K-A-2-3-4');
});

test('ties: equal hands score the same; best five of seven is used', () => {
  assert.ok(ties('AS KS QD JC TH 2D 3C', 'AS KS QD JC TH 4H 4D'), 'board straight plays for both');
  assert.ok(ties('AS AD KH QC JS 3D 2H', 'AH AC KD QS JD 4C 3S'), 'same pair and same three kickers');
  assert.ok(ties('7S 7D 7H 7C AS 2D', '7S 7D 7H 7C AH KD'), 'quads with the same kicker');
  assert.equal(name('KS KD 9H 9C 4S 4D AH'), 'Two pair, Kings and Nines', 'three pairs: best two plus kicker');
  assert.ok(ties('KS KD 9H 9C 4S 4D AH', 'KS KD 9H 9C 2S 2D AH'), 'third pair does not count');
  assert.equal(name('9S 9D 9H 4C 4S 4D 2H'), 'Full house, Nines full of Fours', 'two sets make a full house');
  assert.equal(name('AH KH 9H 7H 5H 3H 2D'), 'Flush, Ace high');
  assert.ok(ties('AH KH 9H 7H 5H 3H', 'AH KH 9H 7H 5H 2H'), 'six of a suit: the top five count');
  const b = E.best5('AH KH 9H 7H 5H 3H 2D'.split(' '));
  assert.deepEqual([...b.cards].sort(), ['5H', '7H', '9H', 'AH', 'KH'].sort());
  const w = E.best5('AS 2D 3H 4C 5S KD KH'.split(' '));
  assert.deepEqual([...w.cards].sort(), ['2D', '3H', '4C', '5S', 'AS'].sort(), 'wheel cards');
});

test('blinds and order, 6 seats: SB and BB left of the button, UTG first before the flop, SB first after', () => {
  const t = table([100, 100, 100, 100, 100, 100]);
  deal(t, 0);
  const h = t.hand;
  assert.equal(h.sb, 1); assert.equal(h.bb, 2); assert.equal(h.toAct, 3);
  assert.deepEqual(stacks(t), [100, 99, 98, 100, 100, 100]);
  assert.equal(h.players[1].label, 'SB 1.00'); assert.equal(h.players[2].label, 'BB 2.00');
  for (const i of [3, 4, 5, 0]) { assert.equal(h.toAct, i); A(t, 'call'); }
  assert.equal(h.toAct, 1); A(t, 'call');
  assert.equal(h.toAct, 2, 'big blind gets the option');
  const L = E.legal(t);
  assert.ok(L.canCheck && L.canRaise);
  A(t, 'check');
  assert.equal(h.street, 'flop'); assert.equal(h.board.length, 3);
  assert.equal(h.toAct, 1, 'small blind acts first after the flop');
  assert.equal(E.potTotal(h), $(12));
});

test('heads-up: the button posts the small blind and acts first before the flop, last after', () => {
  const t = table([100, 100]);
  deal(t, 1);
  const h = t.hand;
  assert.equal(h.sb, 1); assert.equal(h.bb, 0); assert.equal(h.toAct, 1);
  A(t, 'call'); A(t, 'check');
  assert.equal(h.street, 'flop');
  assert.equal(h.toAct, 0, 'big blind first after the flop');
  deal(table([100, 100]), 0);
});

test('min-raise: at least the big blind, then at least the last raise; bad amounts are refused', () => {
  const t = table([100, 100, 100, 100]);
  deal(t, 0);                                   // SB 1, BB 2, UTG 3
  assert.equal(E.legal(t).minTo, $(4));
  assert.throws(() => A(t, 'raise', 3), RangeError);
  assert.throws(() => A(t, 'check'), /cannot check/);
  A(t, 'raise', 6);                             // raises by 4
  assert.equal(t.hand.players[3].label, 'Raise to 6.00');
  assert.equal(E.legal(t).minTo, $(10), 'next raise must be by 4 more');
  assert.throws(() => A(t, 'raise', 9), RangeError);
  A(t, 'raise', 15);                            // by 9
  assert.equal(E.legal(t).minTo, $(24));
  assert.throws(() => A(t, 'raise', 101), RangeError, 'not more than the stack');
  A(t, 'fold'); A(t, 'fold'); A(t, 'call');
  assert.equal(t.hand.street, 'flop');
  assert.equal(E.legal(t).minTo, $(2), 'a new street starts at a minimum bet of the big blind');
  assert.ok(E.legal(t).isBet);
  A(t, 'raise', 5);
  assert.equal(t.hand.players[3].label, 'Bet 5.00');
});

test('an all-in short of a full raise does not reopen the betting for players who already acted', () => {
  const t = table([100, 100, 7]);
  deal(t, 0);                                   // button 0 acts first three-handed; SB 1, BB 2 (7.00 stack)
  A(t, 'raise', 6);                             // by 4
  A(t, 'call');                                 // SB
  A(t, 'raise', 7);                             // BB all-in: only 1.00 more
  assert.equal(t.hand.players[2].label, 'All-in 7.00');
  let L = E.legal(t);
  assert.equal(L.seat, 0); assert.equal(L.toCall, $(1)); assert.equal(L.canRaise, false);
  A(t, 'call');
  L = E.legal(t); assert.equal(L.seat, 1); assert.equal(L.canRaise, false);
  A(t, 'call');
  assert.equal(t.hand.street, 'flop');
  assert.equal(E.potTotal(t.hand), $(21));
});

test('...but a player who has not acted yet may still raise over it', () => {
  const t = table([100, 100, 100, 100, 7]);
  deal(t, 0);                                   // SB 1, BB 2, then 3, 4 (7.00), 0
  A(t, 'raise', 6);                             // seat 3, by 4
  A(t, 'raise', 7);                             // seat 4 all-in, by 1
  A(t, 'fold');                                 // button
  let L = E.legal(t);
  assert.equal(L.seat, 1); assert.ok(L.canRaise); assert.equal(L.minTo, $(11), 'min stays a full raise of 4 over 7');
  A(t, 'fold');
  L = E.legal(t); assert.equal(L.seat, 2); assert.ok(L.canRaise, 'BB has not acted yet');
  A(t, 'call');
  L = E.legal(t); assert.equal(L.seat, 3); assert.equal(L.canRaise, false); assert.equal(L.toCall, $(1));
});

test('an uncalled bet goes back; a hand everyone folds to is won without a showdown', () => {
  const t = table([100, 100, 100]);
  deal(t, 0);
  A(t, 'raise', 10); A(t, 'fold'); A(t, 'fold');
  const h = t.hand;
  assert.equal(h.phase, 'done');
  assert.deepEqual(h.refunds, [{ seat: 0, amount: $(8), street: 'preflop' }]);
  assert.deepEqual(stacks(t), [103, 99, 98]);
  assert.equal(h.results[0].won, $(5)); assert.equal(h.results[0].net, $(3));
  assert.equal(h.results[0].shown, false, 'no cards shown when nobody called');

  const u = table([1000, 300]);
  deal(u, 0, { 0: ['AS', 'AD'], 1: ['KS', 'KD'] }, ['2C', '7D', '9H', '3S', '4C']);
  A(u, 'raise', 1000);                          // button (SB) shoves 1,000
  A(u, 'call');                                 // BB calls all-in for 300
  assert.equal(u.hand.phase, 'done');
  assert.equal(u.hand.board.length, 5, 'board runs out');
  assert.deepEqual(u.hand.refunds.map(r => [r.seat, r.amount]), [[0, $(700)]]);
  assert.equal(u.hand.pots.length, 1); assert.equal(u.hand.pots[0].amount, $(600));
  assert.deepEqual(stacks(u), [1300, 0]);
});

test('side pots across several all-ins: each player can win only what they matched', () => {
  const t = table([50, 100, 200, 400]);
  // button 3; SB 0, BB 1, UTG 2. Best hand to worst: seat 0, 1, 2, 3
  deal(t, 3, { 0: ['AS', 'AH'], 1: ['KS', 'KH'], 2: ['QS', 'QH'], 3: ['JS', 'JH'] }, ['2C', '7D', '9C', '3H', '8S']);
  A(t, 'raise', 200);                           // seat 2 all-in
  A(t, 'raise', 400);                           // seat 3 all-in, covers everyone
  A(t, 'call');                                 // seat 0 all-in for 50
  A(t, 'call');                                 // seat 1 all-in for 100
  const h = t.hand;
  assert.equal(h.phase, 'done');
  assert.deepEqual(h.refunds.map(r => [r.seat, r.amount]), [[3, $(200)]], '200 nobody could match goes back');
  assert.deepEqual(h.pots.map(p => [p.amount / 100, p.eligible, p.winners]), [
    [200, [0, 1, 2, 3], [0]],
    [150, [1, 2, 3], [1]],
    [200, [2, 3], [2]]
  ]);
  assert.deepEqual(stacks(t), [200, 150, 200, 200]);
  assert.equal(t.seats.reduce((a, s) => a + s.stack, 0), $(750), 'no chips made or lost');
  assert.equal(h.results[3].net, -$(200));
  assert.equal(h.pots[0].hand, 'Pair of Aces');
});

test('side pots: a folded player\u2019s chips stay in, and the short stack can win the main pot only', () => {
  const t = table([30, 200, 200, 200]);
  // button 0 (30.00), SB 1, BB 2, UTG 3
  deal(t, 0, { 0: ['AS', 'AH'], 1: ['7C', '2D'], 2: ['KS', 'KH'], 3: ['QS', 'QH'] }, ['2C', '8D', '9C', '3H', '4S']);
  A(t, 'raise', 10);                            // UTG
  A(t, 'raise', 30);                            // button all-in
  A(t, 'call');                                 // SB calls 30
  A(t, 'call');                                 // BB calls 30
  A(t, 'call');                                 // UTG calls 30
  assert.equal(t.hand.street, 'flop');
  A(t, 'raise', 50);                            // SB bets the flop
  A(t, 'call');                                 // BB
  A(t, 'call');                                 // UTG
  A(t, 'fold');                                 // turn: SB folds after putting in 80
  A(t, 'check'); A(t, 'check');
  A(t, 'check'); A(t, 'check');                 // river
  const h = t.hand;
  assert.equal(h.phase, 'done');
  assert.deepEqual(h.pots.map(p => [p.amount / 100, p.eligible, p.winners]), [
    [120, [0, 2, 3], [0]],
    [150, [2, 3], [2]]
  ]);
  assert.deepEqual(stacks(t), [120, 120, 270, 120]);
});

test('split pot: odd chip goes to the first winner left of the button', () => {
  const t = table([2.51, 100, 100, 100]);   // button 0 (2.51), SB 1, BB 2, UTG 3
  deal(t, 0, { 0: ['9S', '9D'], 1: ['5C', '6D'], 2: ['TH', '3C'], 3: ['TD', '4C'] }, ['AS', 'KS', 'QD', 'JC', '2H']);
  A(t, 'call');                                 // UTG 3
  A(t, 'raise', 2.51);                          // button all-in, 0.51 more
  A(t, 'fold');                                 // SB
  A(t, 'call'); A(t, 'call');                   // BB, UTG
  // flop onwards: BB and UTG check it down
  while (t.hand.phase === 'betting') A(t, 'check');
  const h = t.hand;
  assert.equal(h.pots.length, 1);
  assert.equal(h.pots[0].amount, 853);
  assert.deepEqual(h.pots[0].winners, [2, 3]);
  assert.deepEqual(h.pots[0].shares, { 2: 427, 3: 426 });
  assert.equal(h.pots[0].hand, 'Straight, Ace high');
  assert.equal(h.results[2].won + h.results[3].won, 853);
});

test('whole chips only (a tournament): the odd chips go one by one to the winners left of the button', () => {
  for (const [unit, want] of [[100, { 1: 3400, 2: 3300, 0: 3300 }], [0, { 1: 3334, 2: 3333, 0: 3333 }]]) {
    const t = table([100, 100, 100, 100]); if (unit) t.unit = unit;
    t.blinds = { sb: 1000, bb: 2500, ante: 0 };
    deal(t, 0, { 0: ['2S', '3D'], 1: ['2C', '4D'], 2: ['3C', '4H'], 3: ['5C', '5D'] }, ['AS', 'KD', 'QH', 'JC', 'TD']);
    A(t, 'call'); A(t, 'call'); A(t, 'call'); A(t, 'check');   // 100.00 in the middle
    A(t, 'check'); A(t, 'check'); A(t, 'fold');                // the fourth gives up: three share it
    while (t.hand.phase === 'betting') A(t, 'check');
    assert.equal(t.hand.pots[0].amount, 10000);
    assert.deepEqual(t.hand.pots[0].shares, want);
    assert.equal(stacks(t).reduce((a, b) => a + b, 0), 400);
  }
});

test('split pot three ways when the board plays', () => {
  const t = table([100, 100, 100]);
  deal(t, 0, { 0: ['2S', '3D'], 1: ['2C', '4D'], 2: ['3C', '4H'] }, ['AS', 'KD', 'QH', 'JC', 'TD']);
  A(t, 'call'); A(t, 'call'); A(t, 'check');
  while (t.hand.phase === 'betting') A(t, 'check');
  assert.deepEqual(t.hand.pots[0].winners, [1, 2, 0]);
  assert.deepEqual(stacks(t), [100, 100, 100]);
});

test('button moves to the next seat with chips; broke seats are skipped and dealt nothing', () => {
  const t = table([100, 0, 100, 100]);
  E.startHand(t, { seed: 1, button: 0 });
  let h = t.hand;
  assert.equal(h.players[1], null, 'broke seat has no hand');
  assert.equal(h.sb, 2); assert.equal(h.bb, 3);
  while (h.phase === 'betting') A(t, 'fold');
  E.startHand(t, { seed: 2 });
  h = t.hand;
  assert.equal(h.button, 2, 'button skips the broke seat');
  assert.equal(h.sb, 3); assert.equal(h.bb, 0);
  while (h.phase === 'betting') A(t, 'fold');
  E.startHand(t, { seed: 3 });
  assert.equal(t.hand.button, 3);
  assert.throws(() => E.startHand(t, { seed: 4 }), /already in play/);
});

test('a player who loses everything is out; one player left with chips means no more hands', () => {
  const t = table([100, 50]);
  deal(t, 0, { 0: ['AS', 'AH'], 1: ['KS', 'KH'] }, ['2C', '7D', '9C', '3H', '8S']);
  A(t, 'raise', 100); A(t, 'call');
  assert.deepEqual(stacks(t), [150, 0]);
  assert.equal(E.canPlay(t.seats[1]), false);
  assert.throws(() => E.startHand(t, { seed: 5 }), /need two players/);
});

test('short blinds: a big blind with less than 2.00 is all-in, and the others still call a full 2.00', () => {
  const t = table([100, 100, 0.5]);
  deal(t, 0);
  const h = t.hand;
  assert.equal(h.players[2].label, 'BB 0.50 all-in');
  assert.equal(E.legal(t).toCall, $(2));
  A(t, 'call'); A(t, 'call');
  assert.equal(h.street, 'flop');
});

test('bots are honest: their view holds no hidden cards, and other players\u2019 cards do not change a decision', () => {
  const t = table([100, 100, 100, 100]);
  deal(t, 0, { 0: ['AS', 'KS'] }, ['QS', '7D', '2S']);
  while (t.hand.street === 'preflop') A(t, E.legal(t).canCheck ? 'check' : 'call');
  const i = t.hand.toAct, v = E.view(t);
  const hidden = t.hand.players.flatMap((p, j) => j === i ? [] : p.cards).concat(t.hand.deck.slice(t.hand.pos));
  const text = JSON.stringify(v);
  for (const c of hidden) assert.ok(!text.includes('"' + c + '"'), `view leaks ${c}`);
  const a1 = E.botAction(t, E.rng32(42), { iters: 200 });
  // swap every hidden card and the rest of the deck around: same seed, same decision
  const u = JSON.parse(JSON.stringify(t));
  const pool = E.shuffle(7, hidden);
  u.hand.players.forEach((p, j) => { if (j !== i) p.cards = [pool.pop(), pool.pop()]; });
  u.hand.deck = [...u.hand.deck.slice(0, u.hand.pos), ...pool];
  const a2 = E.botAction(u, E.rng32(42), { iters: 200 });
  assert.deepEqual(a1, a2);
});

test('bots: sensible preflop ranges by style', () => {
  const v = (cards, style, extra = {}) => ({ style, cards, board: [], street: 'preflop', toCall: 200, canCheck: false, canRaise: true,
    minTo: 400, maxTo: 100000, currentBet: 200, myBet: 0, stack: 100000, pot: 300, bb: 200, raises: 0, opponents: 5, late: false, early: false, ...extra });
  const r = E.rng32(1);
  for (const s of ['tight', 'solid', 'loose', 'station']) {
    assert.equal(E.decide(v(['AS', 'AD'], s), r).type, s === 'station' ? 'raise' : 'raise', `${s} raises aces`);
    assert.equal(E.decide(v(['7C', '2D'], s), r).type, 'fold', `${s} folds 7-2 offsuit`);
  }
  assert.equal(E.decide(v(['9S', '8S'], 'tight', { early: true }), r).type, 'fold', 'tight folds 9-8 suited up front');
  assert.notEqual(E.decide(v(['9S', '8S'], 'loose'), r).type, 'fold', 'loose plays 9-8 suited');
  assert.equal(E.chen(['AS', 'AD']), 20); assert.equal(E.chen(['AS', 'KS']), 12); assert.equal(E.chen(['7C', '2D']), -1);
  // facing a big raise, a medium hand gives up
  assert.equal(E.decide(v(['JC', 'TD'], 'solid', { toCall: 2400, currentBet: 2600, raises: 2, pot: 5500 }), r).type, 'fold');
});

test('bots: post-flop, pot odds decide a call; strong hands bet', () => {
  const r = E.rng32(3);
  const v = extra => ({ style: 'solid', board: ['AS', '7D', '2C'], street: 'flop', canRaise: true, minTo: 200, maxTo: 100000, myBet: 0, stack: 100000,
    bb: 200, raises: 0, opponents: 1, late: false, early: false, ...extra });
  assert.equal(E.decide(v({ cards: ['AH', 'AD'], toCall: 0, canCheck: true, currentBet: 0, pot: 1000 }), r, { iters: 300 }).type, 'raise', 'set of aces bets');
  assert.equal(E.decide(v({ cards: ['4H', '3D'], toCall: 5000, canCheck: false, currentBet: 5000, pot: 6000 }), r, { iters: 300 }).type, 'fold', 'nothing vs a big bet folds');
  assert.equal(E.decide(v({ cards: ['KH', '7C'], toCall: 100, canCheck: false, currentBet: 100, pot: 2000 }), r, { iters: 300 }).type === 'fold' ? 'fold' : 'plays', 'plays', 'second pair, tiny bet: does not fold');
});

for (const size of [6, 9, 2]) test(`whole chips only: 1,500 bot-only hands at ${size} seats with rising blinds and antes, no stack is ever left with part of a chip`, () => {
  const rnd = E.rng32(77 + size), LV = [[10, 20, 0], [15, 30, 0], [25, 50, 0], [75, 150, 20], [100, 200, 25]], stack = () => (200 + Math.floor(rnd() * 3000)) * 100;
  const t = E.createTable(Array.from({ length: size }, (_, i) => ({ name: 'B' + i, stack: stack(), bot: true, style: ['tight', 'solid', 'loose', 'station'][i % 4] })));
  t.unit = 100; let odd = 0;
  for (let n = 0; n < 1500; n++) {
    const [sb, bb, ante] = LV[n % LV.length]; t.blinds = { sb: sb * 100, bb: bb * 100, ante: ante * 100 };
    t.seats.forEach(s => { if (s.stack === 0) s.stack = stack(); });
    E.startHand(t, { seed: Math.floor(rnd() * 2 ** 32) });
    while (t.hand.phase === 'betting') E.act(t, E.botAction(t, rnd, { iters: 8 }));
    if (t.hand.pots.some(p => p.winners.length > 1 && p.amount / 100 % p.winners.length)) odd++;
    assert.ok(t.seats.every(s => s.stack % 100 === 0), 'hand ' + n + ': ' + t.seats.map(s => s.stack / 100));
  }
  if (size > 2) assert.ok(odd > 0, 'some pots did not divide evenly');   // two players always put in the same console.log('  ' + size + ' seats: ' + odd + ' uneven splits');
});

for (const [size, count] of [[6, 2000], [9, 800], [2, 1500]]) test(`chip conservation: ${count} bot-only hands at ${size} seats never make or lose a chip (and the state survives JSON)`, () => {
  const styles = ['tight', 'solid', 'loose', 'station'];
  const rnd = E.rng32(2024 + size);
  // stacks from 20 to 500 big blinds, so all-ins and side pots come up often
  const buyIn = () => (20 + Math.floor(rnd() * 481)) * 200 + (rnd() < 0.3 ? Math.floor(rnd() * 100) : 0);
  let t = E.createTable(Array.from({ length: size }, (_, i) => ({ name: 'B' + i, stack: buyIn(), bot: true, style: styles[i % 4] })));
  let total = t.seats.reduce((a, s) => a + s.stack, 0), hands = 0, showdowns = 0, sidePots = 0, splits = 0, rebuys = 0, actions = 0;
  const sum = () => t.seats.reduce((a, s) => a + s.stack, 0) + (t.hand && t.hand.phase === 'betting' ? E.potTotal(t.hand) : 0);
  for (let n = 0; n < count; n++) {
    t.seats.forEach(s => { if (s.stack === 0) { s.stack = buyIn(); total += s.stack; rebuys++; } });
    E.startHand(t, { seed: Math.floor(rnd() * 2 ** 32) });
    hands++;
    while (t.hand.phase === 'betting') {
      const a = E.botAction(t, rnd, { iters: 24 });
      E.act(t, a); actions++;
      assert.equal(sum(), total, `hand ${hands}: chips changed after ${a.type}`);
      if (actions % 7 === 0) t = JSON.parse(JSON.stringify(t));   // as if the page reloaded
    }
    const h = t.hand;
    const potSum = h.pots.reduce((a, p) => a + p.amount, 0);
    assert.equal(h.results.reduce((a, r) => a + (r ? r.won : 0), 0), potSum, 'pots paid in full');
    assert.equal(h.results.reduce((a, r) => a + (r ? r.net : 0), 0), 0, 'every win is someone\u2019s loss');
    for (const p of h.pots) assert.equal(Object.values(p.shares).reduce((a, b) => a + b, 0), p.amount);
    if (h.street === 'showdown') showdowns++;
    if (h.pots.length > 1) sidePots++;
    if (h.pots.some(p => p.winners.length > 1)) splits++;
    assert.ok(t.seats.every(s => Number.isInteger(s.stack) && s.stack >= 0));
  }
  assert.equal(sum(), total);
  console.log(`  ${size} seats: ${hands} hands, ${actions} bot actions, ${showdowns} showdowns, ${sidePots} with side pots, ${splits} split, ${rebuys} rebuys`);
  assert.ok(showdowns > 50, 'the session reached showdowns');
  if (size > 2) assert.ok(sidePots >= 2, 'the session covered side pots');
});

test('antes: every player dealt in pays the ante into the pot before the blinds; it is not a bet', () => {
  const t = E.createTable([100, 100, 100, 0.25].map((st, i) => ({ name: 'P' + i, stack: $(st), bot: true, style: 'solid' })), { sb: $(5), bb: $(10), ante: $(1) });
  deal(t, 0);
  const h = t.hand;
  assert.deepEqual(h.log.filter(e => e.type === 'ante').map(e => [e.seat, e.amount]), [[1, $(1)], [2, $(1)], [3, $(0.25)], [0, $(1)]]);
  assert.equal(h.players[3].allIn, true, 'a stack smaller than the ante is all-in on the ante');
  assert.equal(h.sb, 1); assert.equal(h.bb, 2);
  assert.equal(h.players[1].bet, $(5)); assert.equal(h.players[2].bet, $(10));
  assert.equal(E.potTotal(h), $(3.25 + 15));
  assert.equal(E.legal(t).toCall, $(10), 'the ante does not count towards the call');
  assert.equal(h.minRaise, $(10));
  A(t, 'call'); A(t, 'call'); A(t, 'check');
  assert.equal(h.street, 'flop');
  // the all-in ante can win only the antes: a main pot of 4 x 0.25
  const p = E.pots(h);
  assert.equal(p[0].amount, $(1)); assert.ok(p[0].eligible.includes(3));
  assert.ok(!p[1].eligible.includes(3));
});

test('tournament sims: blinds and antes rise until one player has every chip; chips never change', () => {
  const levels = [[10, 20, 0], [15, 30, 0], [25, 50, 0], [50, 100, 0], [75, 150, 0], [100, 200, 25], [150, 300, 40], [200, 400, 50], [300, 600, 75], [500, 1000, 100]];
  const styles = ['tight', 'solid', 'loose', 'station'];
  let hands = 0, sidePots = 0, antesAllIn = 0, longest = 0;
  for (const size of [2, 6, 9]) for (let run = 0; run < 12; run++) {
    const rnd = E.rng32(7 * size + run);
    let t = E.createTable(Array.from({ length: size }, (_, i) => ({ name: 'B' + i, stack: $(1500), bot: true, style: styles[(i + run) % 4] })));
    const total = $(1500) * size;
    let n = 0;
    while (t.seats.filter(E.canPlay).length > 1) {
      const [sb, bb, ante] = levels[Math.min(levels.length - 1, Math.floor(n / 8))];
      t.blinds = { sb: $(sb), bb: $(bb), ante: $(ante) };
      E.startHand(t, { seed: Math.floor(rnd() * 2 ** 32) });
      n++;
      if (t.hand.log.some(e => e.type === 'ante') && t.hand.players.some(p => p && p.allIn && p.bet === 0)) antesAllIn++;
      while (t.hand.phase === 'betting') { E.act(t, E.botAction(t, rnd, { iters: 16 })); if (n % 5 === 0) t = JSON.parse(JSON.stringify(t)); }
      if (t.hand.pots.length > 1) sidePots++;
      assert.equal(t.seats.reduce((a, s) => a + s.stack, 0), total, `size ${size} run ${run} hand ${n}`);
      assert.ok(n < 400, 'the tournament ends');
    }
    hands += n; longest = Math.max(longest, n);
  }
  console.log(`  tournaments: 36 played to the end in ${hands} hands (longest ${longest}), ${sidePots} with side pots, ${antesAllIn} with an all-in on the ante`);
  assert.ok(sidePots > 10);
});

test('skill levels: every level is honest, and over many hands experts beat regulars and regulars beat beginners', () => {
  // honesty: same view, same seed, same decision, whatever the hidden cards are
  for (const skill of ['rookie', 'regular', 'expert']) {
    const t = E.createTable([0, 1, 2, 3].map(i => ({ name: 'P' + i, stack: $(100), bot: true, style: 'solid', skill })));
    deal(t, 0, {}, ['QS', '7D', '2S', '9H', 'KC']);
    for (let k = 0; k < 40 && t.hand.phase === 'betting'; k++) {
      const i = t.hand.toAct, u = JSON.parse(JSON.stringify(t));
      const hidden = u.hand.players.flatMap((p, j) => j === i || !p ? [] : p.cards).concat(u.hand.deck.slice(u.hand.pos));
      const pool = E.shuffle(k + 3, hidden);
      u.hand.players.forEach((p, j) => { if (p && j !== i) p.cards = [pool.pop(), pool.pop()]; });
      u.hand.deck = [...u.hand.deck.slice(0, u.hand.pos), ...pool];
      const a1 = E.botAction(t, E.rng32(k), { iters: 40 }), a2 = E.botAction(u, E.rng32(k), { iters: 40 });
      assert.deepEqual(a1, a2, `${skill}: hidden cards changed a decision`);
      E.act(t, a1);
    }
  }
  // strength: two of each level at 6 seats, rotated every hand, 100 big blinds each hand
  const skills = ['rookie', 'regular', 'expert'], styles = ['tight', 'solid', 'loose', 'station'];
  const net = { rookie: 0, regular: 0, expert: 0 }, rnd = E.rng32(5), N = 2400;
  for (let n = 0; n < N; n++) {
    const t = E.createTable(Array.from({ length: 6 }, (_, i) => ({ name: 'B' + i, stack: 20000, bot: true, style: styles[(i + Math.floor(n / 6)) % 4], skill: skills[(i + n) % 3] })));
    E.startHand(t, { button: n % 6, seed: Math.floor(rnd() * 2 ** 32) });
    while (t.hand.phase === 'betting') E.act(t, E.botAction(t, rnd, { iters: 40 }));
    t.seats.forEach(s => { net[s.skill] += s.stack - 20000; });
  }
  const bb100 = k => net[k] / 200 / (N * 2) * 100;
  console.log(`  skill, big blinds won per 100 hands over ${N} hands: beginner ${bb100('rookie').toFixed(1)}, regular ${bb100('regular').toFixed(1)}, expert ${bb100('expert').toFixed(1)}`);
  assert.ok(bb100('expert') > bb100('regular') && bb100('regular') > bb100('rookie'));
});

test('steps of 0.05 (the cash tables): an uneven split pays in 0.05, the odd ones go left of the button, and what is under 0.05 to the first winner', () => {
  const t = table([49.7733, 49.7733, 49.7733, 100].map(x => x * 100)); t.unit = 5;   // three stacks of 4,977.33
  t.blinds = { sb: 1000, bb: 2500, ante: 0 };
  deal(t, 0, { 0: ['2S', '3D'], 1: ['2C', '4D'], 2: ['3C', '4H'], 3: ['5C', '5D'] }, ['AS', 'KD', 'QH', 'JC', 'TD']);
  const all = stacks(t).reduce((a, b) => a + b, 0) * 100 + t.hand.players.reduce((a, p) => a + p.total, 0);
  const legal = E.legal(t); A(t, 'call'); E.act(t, { type: 'raise', to: E.legal(t).maxTo }); assert.ok(legal);
  while (t.hand.phase === 'betting') A(t, t.hand.toAct === 3 ? 'fold' : 'call');   // everybody in with an exact 4,977.33
  const pot = t.hand.pots[0]; assert.deepEqual([...pot.winners].sort(), [0, 1, 2]); assert.equal(t.hand.players[0].total, 497733, 'a call and an all-in are exact');
  const s = pot.shares; assert.equal(s[0] % 5, 0); assert.equal(s[2] % 5, 0); assert.ok(s[1] >= s[2] && s[2] >= s[0] && s[1] - s[0] < 10, JSON.stringify(s));
  assert.equal(s[0] + s[1] + s[2], pot.amount); assert.equal(Math.round(stacks(t).reduce((a, b) => a + b, 0) * 100), Math.round(all), 'nothing made or lost');
});

for (const size of [2, 6, 9]) test(`steps of 0.05: 1,200 bot-only hands at ${size} seats with odd old cents in the stacks; every bet is in steps unless it is a call, an all-in or the least allowed; nothing made or lost`, () => {
  const rnd = E.rng32(500 + size), BL = [[50, 100], [100, 200], [500, 1000], [2500, 5000]], stack = bb => Math.floor(bb * (2 + rnd() * 120)) + Math.floor(rnd() * 100);
  const t = E.createTable(Array.from({ length: size }, (_, i) => ({ name: 'B' + i, stack: stack(100), bot: true, style: ['tight', 'solid', 'loose', 'station'][i % 4] }))); t.unit = 5; let side = 0, odd = 0;
  for (let n = 0; n < 1200; n++) {
    const [sb, bb] = BL[n % 4]; t.blinds = { sb, bb, ante: 0 }; t.seats.forEach(s => { if (s.stack === 0) s.stack = stack(bb); });
    const all = t.seats.reduce((a, s) => a + s.stack, 0); E.startHand(t, { seed: Math.floor(rnd() * 2 ** 32) });
    while (t.hand.phase === 'betting') { const L = E.legal(t), a = E.botAction(t, rnd, { iters: 8 }); if (a.type === 'raise') assert.ok(a.to % 5 === 0 || a.to === L.maxTo || a.to === L.minTo, 'hand ' + n + ': ' + a.to); E.act(t, a); }
    assert.equal(t.seats.reduce((a, s) => a + s.stack, 0), all, 'hand ' + n); if (t.hand.pots.length > 1) side++; if (t.seats.some(s => s.stack % 5)) odd++;
    for (const p of t.hand.pots) if (p.winners.length > 1) { const v = Object.values(p.shares); assert.equal(v.reduce((a, b) => a + b, 0), p.amount); assert.ok(v.filter(x => x % 5).length <= 1, 'only one of them gets what is under 0.05'); assert.ok(Math.max(...v) - Math.min(...v) < 10); }
  }
  assert.ok(odd > 0, 'odd cents stay in play'); if (size > 2) assert.ok(side > 0, 'side pots too');   // (an uneven split: the test before this one)
});
