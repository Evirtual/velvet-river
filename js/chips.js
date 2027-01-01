// Chip stacks: which chips an amount is made of, and the picture of a stack. The game itself has no chip values: the chips show an amount
// roughly, the text beside them says it exactly. Same chips as on the main page (tools/art.mjs): light from the upper left, seen from slightly above.
const CHIPS = (() => {
  const INK = { white: ['#e8e2d6', '#b9b09e'], red: ['#d8304c', '#9d1730'], green: ['#23a468', '#0f6b40'], black: ['#33303c', '#16141c'],
    purple: ['#8547dd', '#532299'], gold: ['#f0b02c', '#a96f0c'], blue: ['#2f74e0', '#184a9e'] };
  // what a chip stands for, in cents
  const KINDS = [[1e9, 'gold'], [25e7, 'purple'], [5e7, 'black'], [1e7, 'green'], [25e5, 'red'], [5e5, 'blue'], [1e5, 'gold'], [5e4, 'purple'],
    [1e4, 'black'], [2500, 'green'], [500, 'red'], [100, 'white'], [50, 'blue']];
  const R = 28, RY = 10, T = 9, HIGH = 6, f = n => +n.toFixed(2), rad = d => d * Math.PI / 180, seen = new Map();
  // the stacks of an amount, the most valuable chips first: [{ color, n }], at most `most` stacks of at most `high` chips
  function stacks(amount, most = 3, high = HIGH) {
    const out = []; let left = amount;
    for (const [worth, color] of KINDS) {
      const n = Math.min(high, Math.floor(left / worth));
      if (n) { out.push({ color, n }); left -= n * worth; }
      if (out.length === most) break;
    }
    return out.length || amount <= 0 ? out : [{ color: 'blue', n: 1 }];
  }
  function chip(cy, color, turn, top) {
    const [c, d] = INK[color], mark = color === 'white' ? '#7d6f9c' : '#fff6e6', edge = `M2 ${f(cy)}v${T}a${R} ${RY} 0 0 0 ${2 * R} 0v-${T}a${R} ${RY} 0 0 1-${2 * R} 0z`;
    let side = '';
    for (let k = 0; k < 6; k++) {   // the marks on the edge you see (0 to 180 degrees; 90 is nearest)
      const a = Math.max(0, (turn + k * 60) % 360 - 12), b = Math.min(180, (turn + k * 60) % 360 + 12); if (b <= a) continue;
      const P = u => `${f(2 + R + R * Math.cos(rad(u)))} ${f(cy + RY * Math.sin(rad(u)))}`; side += `M${P(a)}A${R} ${RY} 0 0 1 ${P(b)}v${T}A${R} ${RY} 0 0 0 ${P(a).split(' ')[0]} ${f(+P(a).split(' ')[1] + T)}z`;
    }
    let s = `<path d="${edge}" fill="${c}"/><path d="${side}" fill="${mark}"/><path d="${edge}" fill="url(#s)"/><path d="M2 ${f(cy + T)}a${R} ${RY} 0 0 0 ${2 * R} 0" fill="none" stroke="#000" stroke-opacity=".55"/>`;
    if (!top) return s;
    const x = 2 + R, ring = 2 * Math.PI * R * .885;
    s += `<ellipse cx="${x}" cy="${f(cy)}" rx="${R}" ry="${RY}" fill="${c}"/><g transform="translate(${x} ${f(cy)}) scale(1 ${RY / R}) rotate(${turn - 12})"><circle r="${R * .885}" fill="none" stroke="${mark}" stroke-width="${R * .23}" stroke-dasharray="${f(ring / 15)} ${f(ring / 10)}"/></g>`
      + `<ellipse cx="${x}" cy="${f(cy)}" rx="${f(R * .77)}" ry="${f(RY * .77)}" fill="${d}"/><ellipse cx="${x}" cy="${f(cy)}" rx="${f(R * .5)}" ry="${f(RY * .5)}" fill="${c}"/><ellipse cx="${x}" cy="${f(cy)}" rx="${R}" ry="${RY}" fill="url(#t)"/>`;
    return s;
  }
  // a stack as a picture; each kind and height is drawn once
  function url(color, n) {
    const key = color + n; if (seen.has(key)) return seen.get(key);
    let s = ''; for (let k = 0; k < n; k++) s += chip(RY + 1 + (n - 1 - k) * T, color, (17 + k * 37) % 60, k === n - 1);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${2 * R + 4} ${2 * RY + n * T + 2}"><linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-opacity=".38"/><stop offset=".22" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-opacity=".04"/><stop offset="1" stop-opacity=".55"/></linearGradient>`
      + `<linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-opacity=".22"/></linearGradient>${s}</svg>`;
    const u = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`; seen.set(key, u); return u;
  }
  // how high a stack of n is, for a chip 1 wide
  const height = n => (2 * RY + n * T + 2) / (2 * R + 4);
  // writes the stacks of an amount into el, one element each; nothing is touched when they are the same
  // pair: one stack alone is split in two, for the two sides of something
  function draw(el, amount, most = 3, high = HIGH, pair = false) {
    const list = stacks(amount, most, high); if (pair && list.length === 1 && list[0].n > 1) { const { color, n } = list[0]; list.splice(0, 1, { color, n: Math.ceil(n / 2) }, { color, n: n >> 1 }); }
    const key = list.map(x => x.color + x.n).join();
    if (el.dataset.chips === key) return;
    el.dataset.chips = key;
    while (el.children.length > list.length) el.lastChild.remove();
    list.forEach((x, k) => { const i = el.children[k] || el.appendChild(document.createElement('i')); i.style.backgroundImage = url(x.color, x.n); i.style.setProperty('--h', f(height(x.n))); });
  }
  return { stacks, url, height, draw, HIGH };
})();
if (typeof module !== 'undefined') module.exports = CHIPS;
