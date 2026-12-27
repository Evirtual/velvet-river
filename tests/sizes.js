/* Every screen, table, dialog and Menu tab at 27 screen sizes. A state is set up once and shown at every size in turn (the app lays itself
   out again on resize, as it does when a phone is turned), and all faults of a size are reported together.
   Uses the helpers of ui.html. Run only these with ui.html?only=size */
const SIZES = [
  [280, 653], [320, 568], [344, 882], [355, 640], [360, 560], [360, 800], [393, 852], [412, 883], [430, 932], [480, 1040],   // phones upright (folded; with browser bars)
  [568, 320], [640, 360], [844, 390], [932, 430],                                                                           // phones on their side
  [600, 960], [717, 512], [768, 1024], [841, 701], [1024, 768], [1024, 1366], [1366, 1024],                                 // tablets, open folding phones
  [1024, 600], [1280, 800], [1366, 657], [1920, 1080], [2560, 1440], [3440, 1440]];                                         // laptops, monitors
function size(w, h) {
  frame.style.width = w + 'px'; frame.style.height = h + 'px'; frame.style.transform = `scale(${Math.min(1, 320 / w, 460 / h)})`;
  void W.document.documentElement.offsetHeight;
  W.dispatchEvent(new W.Event('resize'));   // a hidden tab would send it late
}
const shown = el => !!el.getClientRects().length && W.getComputedStyle(el).visibility !== 'hidden';
const nameOf = el => el.id ? '#' + el.id : `"${el.textContent.trim().slice(0, 24)}"`;
// the last line of a wrapped text holds one word (letters in a drawing are no text)
function lone(el) {
  const rows = new Map(), tw = W.document.createTreeWalker(el, 4), rg = W.document.createRange();
  for (let n; (n = tw.nextNode());) if (!n.parentElement.closest('svg')) for (const m of n.data.matchAll(/\S+/g)) {
    rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length);
    const r = rg.getClientRects()[0]; if (!r) continue;
    const k = Math.round(r.bottom / 5); const key = [...rows.keys()].find(x => Math.abs(x - k) <= 1) ?? k; rows.set(key, (rows.get(key) || 0) + 1);
  }
  const v = [...rows.values()]; return v.length > 1 && v[v.length - 1] === 1;
}
const TEXTS = 'p,li,.ask,h2,h3,.mode span,.mode small,#msg span,.theme small';
function checkTexts(root, label) { for (const e of root.querySelectorAll(TEXTS + ',dt,dd,.who b,.who small')) if (shown(e) && e.textContent.trim() && !e.querySelector('p,li,.who')) ok(!lone(e), `${label}: ${nameOf(e)} ends in a line of one word`); }
function checkButtons(root, label, box) {
  for (const b of root.querySelectorAll('button,summary,input[type=range]')) {
    if (!shown(b) || b.closest('.off')) continue; const r = rect(b);
    ok(r.width >= 30 && r.height >= (b.type === 'range' ? 28 : 30), `${label}: ${nameOf(b)} is only ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    ok(r.left >= box.left - .5 && r.right <= box.right + .5, `${label}: ${nameOf(b)} sticks out sideways`);
    // the raise sizing buttons' touch area (a ::before) reaches 3.5px past their padding box, which counts as overflow
    ok(b.scrollWidth <= b.clientWidth + 1 + (b.matches('.pre,.step') ? 3.5 : 0), `${label}: ${nameOf(b)} is cut off`);
  }
}
const screenBox = () => ({ left: 0, top: 0, right: W.innerWidth, bottom: W.innerHeight });
function checkPage(label) { const d = W.document.documentElement; ok(d.scrollHeight <= W.innerHeight && d.scrollWidth <= W.innerWidth, `${label}: the page scrolls`); }
function checkHome(label) {
  checkPage(label); const v = screenBox(), cards = qa('.mode').map(rect), home = $('home');
  ok(home.scrollHeight <= home.clientHeight + 1, `${label}: the games scroll by ${home.scrollHeight - home.clientHeight}px`);
  for (const r of [...cards, rect($('homebar')), rect(q('.top'))]) ok(inside(r, v), `${label}: a part leaves the screen`);
  for (let i = 0; i < 3; i++) { ok(cards[i].bottom <= rect($('homebar')).top + .5, `${label}: game ${i + 1} runs under the credit bar`); for (let j = i + 1; j < 3; j++) ok(!overlap(cards[i], cards[j]), `${label}: games overlap`); }
  for (const m of qa('.mode')) { const c = rect(m), ks = [...m.children].filter(shown).map(rect);
    for (const r of ks) ok(inside(r, c, 1), `${label}: something sticks out of the ${m.dataset.go} card`);
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) ok(!overlap(ks[i], ks[j]), `${label}: parts of the ${m.dataset.go} card overlap`);
    for (const e of m.querySelectorAll('b,span,small')) ok(e.scrollWidth <= e.clientWidth + 1, `${label}: ${nameOf(e)} is cut off`); }
  const l = Math.min(...cards.map(r => r.left)), r = Math.max(...cards.map(r => r.right)); ok(Math.abs((l + r) / 2 - W.innerWidth / 2) <= 1.5, `${label}: the games are off centre`);
  checkButtons($('app'), label, v); checkTexts($('home'), label);
}
function checkSetup(label) {
  checkPage(label); const v = screenBox(), b = rect(q('.sbody')), s = rect($('start'));
  ok(inside(s, v) && (s.top >= b.bottom - 1 || s.left >= b.right), `${label}: the start button is neither under nor beside the settings`);
  ok(b.height >= 150, `${label}: only ${b.height.toFixed(0)}px of the settings show`);
  ok(q('.sbody').scrollWidth <= q('.sbody').clientWidth + 1, `${label}: settings scroll sideways`);
  ok(Math.abs(mid(s) - W.innerWidth / 2) <= 1.5 || Math.abs(mid(rect(q('.srow'))) - mid(rect(q('.sfoot')))) <= 1.5, `${label}: the start button is off centre`);
  checkButtons($('app'), label, v); checkTexts($('setup'), label);
}
function checkDialog(id, label, noScroll) {
  const r = rect($(id)), sh = $(id).querySelector('.sheet');
  ok(inside(r, screenBox()), `${label}: leaves the screen`); ok(Math.abs(mid(r) - W.innerWidth / 2) <= 1.5, `${label}: off centre`);
  ok(sh.scrollWidth <= sh.clientWidth + 1, `${label}: scrolls sideways`);
  for (const c of sh.querySelectorAll('code')) if (shown(c)) { c.style.fontSize = '1.25em'; ok(sh.scrollWidth <= sh.clientWidth + 1, `${label}: scrolls sideways with a device's wider code font`); c.style.fontSize = ''; }
  if (noScroll) ok(sh.scrollHeight <= sh.clientHeight + 1, `${label}: scrolls by ${sh.scrollHeight - sh.clientHeight}px`);
  checkButtons($(id), label, rect(sh)); checkTexts($(id), label);
}
function checkFinale(label) {
  const v = screenBox(), ks = ['.fart', '#finTitle', '#finPlace', '#finPrize', '#finSub', '.hint'].map(s => [s, q('#finale ' + s)]);
  for (const [s, e] of ks) { const r = rect(e); ok(inside(r, v), `${label}: ${s} leaves the screen (${r.top.toFixed(0)} to ${r.bottom.toFixed(0)})`); ok(e.scrollWidth <= e.clientWidth + 1, `${label}: ${s} is cut off`); ok(Math.abs(mid(r) - W.innerWidth / 2) <= 1.5, `${label}: ${s} is off centre`); }
  for (let i = 1; i < ks.length; i++) ok(rect(ks[i][1]).top >= rect(ks[i - 1][1]).bottom - 1, `${label}: ${ks[i][0]} overlaps ${ks[i - 1][0]}`);
  for (const s of ['#finTitle', '#finPrize']) ok(rect(q(s)).height < 2 * parseFloat(W.getComputedStyle(q(s)).fontSize), `${label}: ${s} wraps`);
  for (const s of ['#finPlace', ...qa('#finSub span')]) ok(!lone(s.nodeType ? s : q(s)), `${label}: a line of one word`);
}
async function sizeTests() {
  const faults = new Map(SIZES.map(s => [s, []]));
  const all = async f => { for (const s of SIZES) { size(...s); const list = faults.get(s); softly(list, () => f(s)); } await sleep(0); };
  let broke = '';
  try {
    await open(412, 883, fresh(), false, false);
    await all(() => checkHome('games'));
    for (const g of ['cash', 'sng', 'mtt']) { await setup(g); await all(() => checkSetup(g + ' settings')); }
    for (const n of [2, 6, 9]) {
      await open(412, 883, fresh({ size: n }));
      const at = s => `${n} seats, ${s}`;
      await all(() => checkLayout(at('waiting')));
      W.__vr.stacks([null, 4321]); await idle();
      await dealWith(ACES(n), n > 2 ? ['raise:all'] : []);
      await all(() => checkLayout(at('your turn')));
      await all(() => checkButtons($('app'), at('your turn'), screenBox()));
      await key('4'); await all(() => checkLayout(at('all-in set')));
      await checkDown(); await all(() => checkLayout(at('showdown')));
    }
    $('menuBtn').click(); await sleep(30);
    for (const m of qa('.mtab')) { m.click(); await sleep(20); await all(() => checkDialog('menu', 'Menu ' + m.textContent)); }
    $('menuClose').click(); await sleep(30);
    await open(412, 883, fresh({ size: 9 })); await mode('mtt'); await dealWith(ACES(9));
    await all(() => checkLayout('tournament'));
    while (hand().phase === 'betting') await key('f');
    await idle(); await setup('mtt'); $('quit').click(); await sleep(50);
    await all(() => checkDialog('quitDlg', 'Quit box', true)); $('quitDlg').close(); await sleep(30);
    for (const [k, o] of Object.entries({ 'won 1,712,402.00': { k: 'mtt', place: 1, of: 10000, prize: 171240200, spent: 100000, paid: 1449 }, 'knocked out': { k: 'sng', place: 9, of: 9, prize: 0, spent: 300000, paid: 3 } })) {
      W.__vr.finish(o); await sleep(30); await all(() => checkFinale('finish, ' + k)); $('finale').click(); await sleep(30);
    }
  } catch (e) { broke = 'the check stopped: ' + e.message; }
  for (const [s, list] of faults) await t(`size ${s[0]}\u00d7${s[1]}: every page, table, dialog and Menu tab fits, nothing overlaps`, async () => ok(!broke && !list.length, [broke, ...new Set(list)].filter(Boolean).join(' | ')));
}
