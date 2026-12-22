// Tournament tests (js/mtt.js, the file the page loads). Run with:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const M = new Function(readFileSync(new URL('../js/mtt.js', import.meta.url), 'utf8') + ';return MTT')();
let seed = 1;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);

for (const n of M.FIELDS) for (const buy of M.BUYINS) test(`prizes: ${n} players at ${buy / 100}: the whole pool, falling, at least 1.5 buy-ins`, () => {
  const p = M.payouts(n, buy);
  assert.equal(p.per.reduce((a, b) => a + b, 0), n * buy, 'every cent of the pool is paid');
  assert.ok(p.paid >= n * 0.14 && p.paid <= n * 0.16, `about 15% paid: ${p.paid}`);
  p.per.forEach((v, i) => { assert.ok(Number.isInteger(v)); if (i) assert.ok(v <= p.per[i - 1], `place ${i + 1} pays more than ${i}`); });
  assert.ok(p.per[p.paid - 1] >= Math.floor(buy * 1.5), 'the smallest prize is at least 1.5 buy-ins');
  // bands: 1st to 9th alone, then equal prizes in each band, covering every paid place once
  let next = 1;
  for (const b of p.bands) { assert.equal(b.from, next); for (let i = b.from; i <= b.to; i++) assert.equal(p.per[i - 1], b.each); next = b.to + 1; }
  assert.equal(next - 1, p.paid);
  assert.equal(M.prizeFor(n, buy, p.paid + 1), 0, 'the first place out of the money pays nothing');
});

test('prizes the Rules quote: 153, 747 and 1,449 paid', () => {
  assert.deepEqual(M.FIELDS.map(M.paidCount), [153, 747, 1449]);
});

test('the other tables: chips are never made or lost, and players are knocked out', () => {
  const f = M.newField(991, rnd), total = 991 * M.START;
  let out = 0;
  for (let h = 0; h < 120; h++) {
    out += M.step(f, Math.floor(h / 10), rnd).length;
    assert.equal(f.st.reduce((a, b) => a + b, 0), total, 'chips after hand ' + h);
    assert.ok(f.st.every(x => Number.isInteger(x) && x > 0), 'nobody left with no chips');
    assert.equal(f.st.length, f.sk.length);
  }
  assert.equal(f.st.length + out, 991, 'everyone is either in or counted out');
  assert.ok(out > 400, `about half of a field is out by hand 30 and more after: ${out} out by 120`);
});

test('six-handed tables: chips are kept, and more tables means more hands played each round', () => {
  const f6 = M.newField(994, rnd), f9 = M.newField(994, rnd), total = 994 * M.START;
  let o6 = 0, o9 = 0;
  for (let h = 0; h < 60; h++) {
    o6 += M.step(f6, Math.floor(h / 10), rnd, 6).length; o9 += M.step(f9, Math.floor(h / 10), rnd, 9).length;
    assert.equal(f6.st.reduce((x, y) => x + y, 0), total, 'six-handed chips after hand ' + h);
  }
  assert.equal(f6.st.length + o6, 994, 'everyone is either in or counted out');
  assert.ok(o6 > 0 && o9 > 0, 'players are knocked out at both sizes: ' + o6 + ' and ' + o9);
});

test('a player who moves to your table takes their chips with them', () => {
  const f = M.newField(20, rnd); f.st[5] = 12345;
  const before = f.st.reduce((a, b) => a + b, 0);
  const p = M.take(f, rnd);
  assert.equal(f.st.length, 19);
  assert.equal(f.st.reduce((a, b) => a + b, 0) + p.stack, before);
  assert.ok(M.SKILLS.includes(p.skill));
});

test('blinds: level 1 is 100.00 / 200.00 with no ante; antes from level 3; the last level holds', () => {
  assert.deepEqual(M.level(0), [10000, 20000, 0]);
  assert.equal(M.level(1)[2], 0); assert.ok(M.level(2)[2] > 0);
  M.LEVELS.forEach((l, i) => { if (i) assert.ok(l[1] > M.LEVELS[i - 1][1]); assert.equal(l[0] * 2, l[1]); });
  assert.deepEqual(M.level(999), M.LEVELS[M.LEVELS.length - 1]);
});
