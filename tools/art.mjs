// Draws the pictures of the start screen and writes them into index.html: node tools/art.mjs
// Edges, marks and perspective are calculated, so they are right at any size. Light comes from the upper left everywhere.
// Every game has two drawings: a wide one for upright screens and a rounder one for sideways cards (css/fit.css picks).
// Moving parts carry a class (bob, dealt, cup, shine, spark, lit) and data-o, the point they turn around; js/app.js makes them layers.
import fs from 'node:fs';
const f = n => +n.toFixed(2), rad = d => d * Math.PI / 180;
const DEFS = `<defs>
<linearGradient id="aSide" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".38"/><stop offset=".22" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
<linearGradient id="aTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".32"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
<linearGradient id="aGold" x1="0" x2="1"><stop offset="0" stop-color="#a8691a"/><stop offset=".18" stop-color="#ffe9a8"/><stop offset=".36" stop-color="#fbc94e"/><stop offset=".68" stop-color="#d8932a"/><stop offset=".88" stop-color="#8f5512"/><stop offset="1" stop-color="#c98a2c"/></linearGradient>
<linearGradient id="aGoldV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0ba"/><stop offset=".45" stop-color="#f0b83e"/><stop offset="1" stop-color="#96590f"/></linearGradient>
<linearGradient id="aIn" x1="0" x2="1"><stop offset="0" stop-color="#5e370a"/><stop offset=".6" stop-color="#a96d1c"/><stop offset="1" stop-color="#e8b44a"/></linearGradient>
<linearGradient id="aRail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5236"/><stop offset=".3" stop-color="#5b2f1e"/><stop offset="1" stop-color="#34170f"/></linearGradient>
<radialGradient id="aFelt" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="#3fc78a"/><stop offset=".6" stop-color="#1f9160"/><stop offset="1" stop-color="#11603f"/></radialGradient>
<linearGradient id="aCard" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e6dfd2"/></linearGradient>
<linearGradient id="aBase" x1="0" x2="1"><stop offset="0" stop-color="#3a2030"/><stop offset=".25" stop-color="#76506a"/><stop offset="1" stop-color="#1d0d18"/></linearGradient>
<linearGradient id="aHead" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a76a8"/><stop offset=".5" stop-color="#574571"/><stop offset="1" stop-color="#2c2040"/></linearGradient>
<radialGradient id="aBehind"><stop offset=".72" stop-opacity=".5"/><stop offset="1" stop-opacity="0"/></radialGradient>
<radialGradient id="aShadow"><stop offset=".45" stop-color="#000" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>`;
const CH = { red: ['#d8304c', '#9d1730'], blue: ['#2f74e0', '#184a9e'], gold: ['#f0b02c', '#a96f0c'], purple: ['#8547dd', '#532299'], black: ['#33303c', '#16141c'], green: ['#23a468', '#0f6b40'] };
const SUIT = { s: 'M12 1.5C9 6 2.5 9.5 2.5 14.5a4.6 4.6 0 0 0 8 3c-.2 2-1 3.700-2.300 5h7.600c-1.300-1.300-2.100-3-2.300-5a4.600 4.600 0 0 0 8-3C21.500 9.500 15 6 12 1.500z', h: 'M12 22C6 16.500 2 12.700 2 8.200A5.300 5.300 0 0 1 12 5.800 5.300 5.300 0 0 1 22 8.200C22 12.700 18 16.500 12 22z', d: 'M12 1.500L20 12 12 22.500 4 12z', c: 'M12 1.800a4.700 4.700 0 0 1 3.900 7.300 4.800 4.800 0 1 1-2.500 8.300c.2 2 .9 3.700 2.200 5.100H8.400c1.300-1.400 2-3.100 2.200-5.100a4.800 4.800 0 1 1-2.500-8.300A4.700 4.700 0 0 1 12 1.800z' };
const suit = (s, x, y, w, fill, ky = 1) => `<path d="${SUIT[s]}" transform="translate(${f(x)} ${f(y)}) scale(${f(w / 24)} ${f(w / 24 * ky)}) translate(-12 -12)" fill="${fill}"/>`;
// a piece of a ring, seen at an angle: from angle a to b (degrees, 90 is nearest to you), between two radii
const ring = (cx, cy, R, k, r1, r2, a, b) => { const P = (r, t) => `${f(cx + R * r * Math.cos(rad(t)))} ${f(cy + R * k * r * Math.sin(rad(t)))}`; return `M${P(r2, a)}A${f(R * r2)} ${f(R * r2 * k)} 0 0 1 ${P(r2, b)}L${P(r1, b)}A${f(R * r1)} ${f(R * r1 * k)} 0 0 0 ${P(r1, a)}z`; };
function chip(cx, cy, R, k, t, color, turn = 0, { top = true, s = 's', face = true } = {}) {
  const [c, d] = CH[color], ry = R * k, N = 6, W = 24; let side = '', up = '';
  for (let i = 0; i < N; i++) { const m = turn + i * 360 / N, a0 = m - W / 2, b0 = m + W / 2;
    if (top) up += ring(cx, cy, R, k, .77, 1, a0, b0);
    // the same mark runs down the edge, as far as it is on the side you see
    const n = ((a0 % 360) + 360) % 360, a = Math.max(n, 0), b = Math.min(n + W, 180); for (const [p, q] of [[a, b], [Math.max(n - 360, 0), Math.min(n + W - 360, 180)]]) if (q > p) { const X = u => f(cx + R * Math.cos(rad(u))), Y = u => f(cy + ry * Math.sin(rad(u))); side += `M${X(p)} ${Y(p)}A${R} ${f(ry)} 0 0 1 ${X(q)} ${Y(q)}v${t}A${R} ${f(ry)} 0 0 0 ${X(p)} ${f(Y(p) + t)}z`; } }
  const edge = `M${f(cx - R)} ${f(cy)}v${t}a${R} ${f(ry)} 0 0 0 ${2 * R} 0v-${t}a${R} ${f(ry)} 0 0 1-${2 * R} 0z`;
  let o = `<path d="${edge}" fill="${c}"/><path d="${side}" fill="#fff6e6"/><path d="${edge}" fill="url(#aSide)"/><path d="M${f(cx - R)} ${f(cy + t)}a${R} ${f(ry)} 0 0 0 ${2 * R} 0" fill="none" stroke="#000" stroke-opacity=".5" stroke-width=".9"/>`;
  if (top) o += `<ellipse cx="${cx}" cy="${cy}" rx="${R}" ry="${f(ry)}" fill="${c}"/><path d="${up}" fill="#fff6e6"/><ellipse cx="${cx}" cy="${cy}" rx="${f(R * .77)}" ry="${f(ry * .77)}" fill="${d}"/><ellipse cx="${cx}" cy="${cy}" rx="${f(R * .69)}" ry="${f(ry * .69)}" fill="${c}"/><ellipse cx="${cx}" cy="${cy}" rx="${f(R * .5)}" ry="${f(ry * .5)}" fill="#fff6e6"/>${face ? suit(s, cx, cy, R * .62, d, k * 1.05) : ''}<ellipse cx="${cx}" cy="${cy}" rx="${R}" ry="${f(ry)}" fill="url(#aTop)"/><path d="M${f(cx - R + .6)} ${f(cy)}a${f(R - .6)} ${f(ry - .5)} 0 0 1 ${f(2 * R - 1.2)} 0" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".9"/>`;
  return o;
}
const stack = (cx, cy, R, k, t, colors, seed = 1, o = {}) => colors.map((c, i) => { const j = Math.sin(seed * 12.9 + i * 7.3) * R * .035; return chip(f(cx + j), f(cy - (i + 1) * t), R, k, t, c, 30 + ((seed * 53 + i * 37) % 60), { top: i === colors.length - 1, ...o }); }).join('');
// a chip standing up, its face to you, turned a little so its edge shows
function coin(cx, cy, R, color, s = 's', tilt = 12, th = 5) {
  const [c, d] = CH[color]; let m = '', e = ''; for (let i = 0; i < 6; i++) { m += ring(0, 0, R, 1, .78, 1, i * 60 - 12 + tilt, i * 60 + 12 + tilt); }
  for (let i = 0; i < 24; i++) e += `<circle cx="${f(R * .69 * Math.cos(rad(i * 15)))}" cy="${f(R * .69 * Math.sin(rad(i * 15)))}" r="${f(R * .022)}" fill="#fff6e6"/>`;
  return `<g transform="translate(${cx} ${cy})"><circle cx="${f(R * .12)}" cy="${f(R * .1)}" r="${f(R * 1.25)}" fill="url(#aBehind)"/><circle cx="${th}" cy="${f(th * .35)}" r="${R}" fill="${d}"/><path d="${m}" transform="translate(${th} ${f(th * .35)})" fill="#c9bda6"/><circle r="${R}" fill="${c}"/><path d="${m}" fill="#fff6e6"/><circle r="${f(R * .78)}" fill="${d}"/><circle r="${f(R * .74)}" fill="${c}"/>${e}<circle r="${f(R * .56)}" fill="#fff6e6"/><circle r="${f(R * .5)}" fill="none" stroke="${c}" stroke-width="${f(R * .03)}"/>${suit(s, 0, R * .02, R * .62, d)}<circle r="${R}" fill="url(#aTop)"/><path d="M${f(-R * .94)} ${f(-R * .3)}A${f(R * .985)} ${f(R * .985)} 0 0 1 ${f(R * .3)} ${f(-R * .94)}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="${f(R * .035)}" stroke-linecap="round"/></g>`;
}
// w wide, standing free
function card(cx, cy, w, rot, rank, s) {
  const h = w * 1.4, col = s === 'h' || s === 'd' ? '#cf2440' : '#1b1826', x = -w / 2, y = -h / 2;
  const box = (o, rest) => { const a = rad(-rot), dx = o * Math.cos(a) - o * .5 * Math.sin(a), dy = o * Math.sin(a) + o * .5 * Math.cos(a); return `<rect x="${f(x + dx)}" y="${f(y + dy)}" width="${w}" height="${f(h)}" rx="${f(w * .1)}" ${rest}/>`; };   // moved to the lower right of the picture, however the card is turned
  return `<g transform="translate(${cx} ${cy}) rotate(${rot})">${[1, 2, 3, 4, 5, 6].map(k => box(w * .035, `stroke="#000" stroke-width="${f(w * .024 * k)}" opacity=".06"`)).join('')}${box(w * .034, 'fill="#8b7f6b"')}${box(w * .02, 'fill="#bfb39d"')}<rect x="${f(x)}" y="${f(y)}" width="${w}" height="${f(h)}" rx="${f(w * .1)}" fill="url(#aCard)" stroke="#fff" stroke-width="${f(w * .012)}"/><text x="${f(x + w * .2)}" y="${f(y + w * .36)}" text-anchor="middle" font-family="Rubik,sans-serif" font-weight="800" font-size="${f(w * .36)}" fill="${col}">${rank}</text>${suit(s, x + w * .2, y + w * .52, w * .22, col)}${suit(s, w * .1, h * .12, w * .56, col)}</g>`;
}
// a soft shadow without a filter: the same outline a few times, each wider and fainter. It falls to the lower right, away from the light
const soft = (d, dx, dy, w, o = .08) => `<g class="soft" transform="translate(${f(dx)} ${f(dy)})" stroke="#000" stroke-linejoin="round">${[.1, .28, .46, .64, .82, 1].map(k => `<path d="${d}" opacity="${o}" stroke-width="${f(w * k)}"/>`).join('')}</g>`;
const disc = (x, y, rx, ry) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0-${f(2 * rx)} 0z`;
// a card lying on the table, seen at the table's own angle (K, as for the chips): narrower at the far end, with an edge you can see and a shadow around it
const K = .44;
function lying(cx, cy, w, rot, rank, s, th = 1.5, w2 = 6, o = .08) {
  const h = w * 1.4, r = w * .09, col = s === 'h' || s === 'd' ? '#cf2440' : '#1b1826', x = -w / 2, y = -h / 2, c = Math.cos(rad(rot)), n = Math.sin(rad(rot)), P = [];
  const at = (u, v) => { const X = u * c - v * n, Y = u * n + v * c; return `${(X * (1 + Y / h * .1)).toFixed(1)} ${(Y * K).toFixed(1)}`; };
  for (const [px, py, ux, uy] of [[-x, y, -1, 0], [-x, -y, 0, -1], [x, -y, 1, 0], [x, y, 0, 1]]) P.push(`${at(px + ux * r, py + uy * r)}Q${at(px, py)} ${at(px + (ux ? 0 : -Math.sign(px) * r), py + (uy ? 0 : -Math.sign(py) * r))}`);
  const d = `M${P.join('L')}z`, side = (dy, fill) => `<path d="${d}" transform="translate(0 ${f(dy)})" fill="${fill}"/>`;
  return `<g transform="translate(${cx} ${f(cy - th)})">${soft(d, th * .7, th * 1.5, w2, o)}${side(th, '#6f6350')}${side(th * .75, '#a99c85')}${side(th * .35, '#cfc4b0')}<path d="${d}" fill="url(#aCard)" stroke="#fff" stroke-width=".5"/><g transform="scale(1 ${K}) rotate(${rot})"><text x="${f(x + w * .2)}" y="${f(y + w * .4)}" text-anchor="middle" font-family="Rubik,sans-serif" font-weight="800" font-size="${f(w * .42)}" fill="${col}">${rank}</text>${suit(s, x + w * .2, y + w * .6, w * .25, col)}${suit(s, w * .12, h * .12, w * .56, col)}</g></g>`;
}
// a table from slightly above: a padded rail with a thick front, a gold line, felt and the betting line
function table(cx, cy, a, b, deep, small = false) {
  const r = small ? .8 : .86, E = (q, rest, dy = 0) => `<ellipse cx="${cx}" cy="${f(cy + dy)}" rx="${f(a * q)}" ry="${f(b * q - (q < 1 ? b * .02 : 0))}" ${rest}/>`;
  return `<path d="M${cx - a} ${cy}v${deep}a${a} ${b} 0 0 0 ${2 * a} 0v-${deep}z" fill="#22100b"/><path d="M${cx - a} ${cy}v${f(deep * .55)}a${a} ${b} 0 0 0 ${2 * a} 0v-${f(deep * .55)}z" fill="#4a2417"/>${E(1, 'fill="url(#aRail)"')}<path d="M${f(cx - a * .97)} ${f(cy - b * .08)}A${f(a * .97)} ${f(b * .95)} 0 0 1 ${f(cx + a * .75)} ${f(cy - b * .62)}" fill="none" stroke="#e9b48e" stroke-opacity=".6" stroke-width="${f(a * .022)}" stroke-linecap="round"/>${E(r + .02, 'fill="#e2ab42"')}${E(r, 'fill="#0b3d28"')}${E(r - .012, 'fill="url(#aFelt)"', small ? .3 : 1)}${small ? '' : E(r * .74, `fill="none" stroke="#d9ffe9" stroke-opacity=".6" stroke-width="${f(a * .012)}"`, .5)}`;
}
const dealer = (cx, cy, R) => `${soft(disc(cx, cy + R * .3, R, R * .44), R * .14, R * .1, R * .3)}<path d="M${cx - R} ${cy}v${f(R * .3)}a${R} ${f(R * .44)} 0 0 0 ${2 * R} 0v-${f(R * .3)}z" fill="#b9ae9b"/><ellipse cx="${cx}" cy="${cy}" rx="${R}" ry="${f(R * .44)}" fill="#fffaf0" stroke="#a89c86" stroke-width=".6"/><text transform="translate(${cx} ${f(cy + R * .24)}) scale(1 .5)" text-anchor="middle" font-family="Rubik,sans-serif" font-weight="800" font-size="${f(R * 1.35)}" fill="#1b1826">D</text>`;
// The robots are the ones at the table: head, screen, antenna and moods come from FACE in js/app.js, so the two can't drift apart
// (tests/ui.html compares them). This picture adds only light and small ears:
// a soft shine over the head, lighter than at the table so it stands out on the green.
const FACE = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').match(/const FACE = `([\s\S]*?)`;/)[1];
const HEAD = FACE.slice(FACE.indexOf('>') + 1, FACE.indexOf('<circle class="pip')), moodOf = m => [...FACE.matchAll(new RegExp(`<g class="m m-${m}">(.*?)</g>`, 'g'))].map(x => x[1]).join('');
// what css/app.css gives the classes of a face, written into the drawing
const dress = (s, hue) => s.replace(/<([a-z]+) ([^>]*?)\/>/g, (_, tag, at) => {
  const c = (at.match(/class="([^"]*)"/) || [, ''])[1].split(' '), w = (at.match(/stroke-width:([\d.]+)/) || [, 2.3])[1];
  const look = c.includes('fill') ? `fill="${hue}"` : c.includes('f') ? `fill="none" stroke="${hue}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : c.includes('scr') ? 'fill="#07121a"' : c.includes('glow') ? `fill="${hue}" opacity=".12"` : '';
  return `<${tag} ${at.replace(/\s*(class|style)="[^"]*"/g, '').trim()}${look ? ' ' + look : ''}/>`; }).replace(/>\s+</g, '><').trim();
const EARS = '<rect x="-2.200" y="14" width="5" height="11" rx="2" fill="#66527f" stroke="#120a1a" stroke-width=".8"/><rect x="41.200" y="14" width="5" height="11" rx="2" fill="#34264a" stroke="#120a1a" stroke-width=".8"/>';
const SHINE = '<path d="M4.500 8.500Q6 6.200 9.500 6.200H20" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.200" stroke-linecap="round"/>', TILE = 'fill="#241c30" stroke="#00000080"/>';
if (HEAD.split(TILE).length !== 2) throw new Error('the head in FACE has another colour: change TILE');
function robot(cx, bottom, w, hue, mood, faceOnly = false) {
  const u = w / 42, at = `translate(${f(cx - 22 * u)} ${f(bottom - 37.5 * u)}) scale(${f(u)})`, face = dress(moodOf(mood), hue);
  if (faceOnly) return `<g class="lit" data-o="${cx} ${f(bottom - 19 * u)}"><g transform="${at}">${face}</g></g>`;
  return `<g transform="${at}">${EARS}${dress(HEAD, hue).replace(TILE, 'fill="url(#aHead)" stroke="#120a1a"/>' + SHINE)}${face}</g>`;
}
// the cup: H high including its base; its foot stands at cy
function cup(cx, cy, H) {
  const u = H / 150, star = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 6 : 14, a = rad(-90 + i * 36); return `${f(r * Math.cos(a))} ${f(r * Math.sin(a))}`; }).join('L');
  const hd = 'C-58 14 -66 24 -62 42C-58 60 -42 68 -26 70', H1 = m => `<g transform="scale(${m} 1)"><path d="M-37 16${hd}" fill="none" stroke="#7a470d" stroke-width="11.500" stroke-linecap="round"/><path d="M-37 16${hd}" fill="none" stroke="${m > 0 ? '#f6c653' : '#d08f2b'}" stroke-width="8.500" stroke-linecap="round"/><path d="M-40 14.500C-57 13 -64.500 24 -60.500 41" fill="none" stroke="#fff3c4" stroke-opacity="${m > 0 ? .9 : .45}" stroke-width="2.200" stroke-linecap="round"/></g>`;
  return `<g class="cup" data-o="${cx} ${cy}"><g transform="translate(${cx} ${f(cy - H)}) scale(${f(u)})">${H1(1)}${H1(-1)}
<path d="M-42 8C-42 50 -34 74 -9 84H9C34 74 42 50 42 8z" fill="url(#aGold)" stroke="#7a470d" stroke-width="1.200"/>
<path d="M-34 22C-33 48 -27 64 -14 74" fill="none" stroke="#fffbe6" stroke-opacity=".85" stroke-width="4.500" stroke-linecap="round"/><path d="M33 20C32 46 27 60 17 71" fill="none" stroke="#5e370a" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="0" cy="8" rx="44" ry="8.500" fill="url(#aGoldV)" stroke="#7a470d" stroke-width="1.200"/><ellipse cx="0" cy="8.300" rx="38.500" ry="6" fill="url(#aIn)"/><path d="M-40.800 6.800A41.500 7.200 0 0 1 8 1.200" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.300" stroke-linecap="round"/>
<path d="M${star}z" transform="translate(1 42)" fill="#fff4c9" stroke="#a8691a" stroke-width="1.400" stroke-linejoin="round"/>
<path d="M-9 83H9C6 92 6 97 10 105H-10C-6 97 -6 92 -9 83z" fill="url(#aGold)" stroke="#7a470d" stroke-width="1.200"/><ellipse cx="0" cy="92" rx="10.500" ry="4" fill="url(#aGoldV)" stroke="#7a470d" stroke-width="1"/>
<path d="M-24 112C-22 106 -14 104 -10 103.500H10C14 104 22 106 24 112z" fill="url(#aGold)" stroke="#7a470d" stroke-width="1.200"/>
<path d="M-28 112H28L33 142H-33z" fill="url(#aBase)" stroke="#12070e" stroke-width="1.200"/><path d="M-28 112H28L28.800 116H-28.800z" fill="#fff" opacity=".18"/><rect x="-15" y="120" width="30" height="14" rx="2.500" fill="url(#aGoldV)" stroke="#7a470d" stroke-width=".8"/><text x="0" y="131.500" text-anchor="middle" font-family="Rubik,sans-serif" font-weight="800" font-size="12.500" fill="#5e370a">1</text>
<path d="M-39 142H39V147Q39 150 36 150H-36Q-39 150 -39 147z" fill="url(#aBase)" stroke="#12070e" stroke-width="1.200"/></g><g class="shine" data-o="${cx} ${f(cy - H / 2)}"><g transform="translate(${cx} ${f(cy - H)}) scale(${f(u)})"><path d="M-23 24C-22 46 -17 60 -6 71" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="9" stroke-linecap="round"/></g></g></g>`;
}
// one of many tables: rail, felt, six little chairs, cards and a chip
function mini(cx, cy, a) {
  const b = a * .5, C = (x, y, w) => `<rect x="${f(cx + x * a - w * a / 2)}" y="${f(cy + y * b - a * .17)}" width="${f(w * a)}" height="${f(a * .3)}" rx="${f(a * .1)}" fill="#c23c58" stroke="#e2ab42" stroke-width="${f(a * .035)}"/>`;
  return C(-.45, -1, .36) + C(.45, -1, .36) + C(-1.14, -.1, .26) + C(1.14, -.1, .26) + table(cx, cy, a, b, a * .16, true) + [-.22, .03].map(k => [['#000" opacity=".35', .018, .035], ['#b3a68f', 0, .013], ['#fff', 0, 0]].map(([c, dx, dy]) => `<rect x="${f(cx + a * (k + dx))}" y="${f(cy - b * .26 + a * dy)}" width="${f(a * .19)}" height="${f(b * .4)}" rx="${f(a * .03)}" fill="${c}"/>`).join('')).join('') + C(-.45, 1.12, .36) + C(.45, 1.12, .36);
}
const shadow = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#aShadow)"/>`;
const tables = list => list.map(([x, y, a, o = 1]) => `<use href="#aTable" transform="translate(${x} ${y}) scale(${f(a / 20)})"${o < 1 ? ` opacity="${o}"` : ''}/>`).join('');
const both = (mid, list) => tables(list.flatMap(([x, y, a, o]) => [[mid - x, y, a, o], [mid + x, y, a, o]]));
const part = (name, x, y, body) => `<g class="${name}" data-o="${x} ${y}">${body}</g>`;
const spark = (x, y, r, name = '') => `<g class="spark${name}" data-o="${x} ${y}"><path d="M${x} ${f(y - r)}Q${x} ${y} ${f(x + r)} ${y}Q${x} ${y} ${x} ${f(y + r)}Q${x} ${y} ${f(x - r)} ${y}Q${x} ${y} ${x} ${f(y - r)}z" fill="#fffbe6"/></g>`;
const S = (kind, w, h, body) => `<svg class="art ${kind}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;
const under = (x, y, R, k = .4) => soft(disc(x, y, R, R * k), R * .14, R * .12, R * .34);
const pot = (x, y, R) => under(x - R * 2.3, y - 4, R) + stack(x - R * 2.3, y - 4, R, .4, R * .32, ['red', 'red', 'gold'], 3, { face: false }) + under(x + R * 2.3, y - 4, R) + stack(x + R * 2.3, y - 4, R, .4, R * .32, ['gold', 'red', 'red', 'blue'], 6, { face: false }) + under(x, y, R) + stack(x, y, R, .4, R * .32, ['blue', 'purple'], 2, { face: false });
const players = list => [list.map(r => robot(...r)).join(''), list.map(r => robot(...r, true)).join('')];
// five of them behind the table (its middle, half width and half height): each head's lower edge is just behind the rail, as it is behind the name plate in the game
const five = (mid, [ty, ta, tb], s) => [[-s[0][0], s[0][1], '#5ee6ff', 'idle'], [s[0][0], s[0][1], '#ff7ab8', 'idle'], [-s[1][0], s[1][1], '#ffc94d', 'think'], [s[1][0], s[1][1], '#8dff7a', 'happy'], [0, s[2][1], '#c79bff', 'idle']].map(([x, w, c, m]) => [mid + x, f(ty - tb * Math.sqrt(1 - (x / ta) ** 2) + w * .08), w, c, m]);
const [wideHeads, wideFaces] = players(five(200, [84, 172, 35], [[130, 41], [67, 44], [0, 46]])), [tallHeads, tallFaces] = players(five(120, [100, 116, 38], [[90, 34], [47, 38], [0, 41]]));
const ART = {
  cash: S('low', 400, 130, shadow(200, 116, 176, 13) + stack(58, 116, 28, .36, 9, ['blue', 'blue', 'blue'], 4) + stack(112, 118, 31, .36, 10, ['purple', 'blue', 'purple', 'purple', 'purple'], 1) + stack(342, 116, 28, .36, 9, ['gold', 'gold', 'gold'], 5, { s: 'd' }) + stack(288, 118, 31, .36, 10, ['red', 'red', 'gold', 'red', 'red'], 2, { s: 'h' }) + part('dealt', 200, 62, card(168, 62, 64, -13, 'A', 's') + card(230, 62, 64, 13, 'A', 'h')) + part('bob', 200, 100, coin(200, 100, 27, 'gold', 'd', 14, 4)) + spark(262, 22, 9)) +
    S('high', 240, 150, shadow(120, 137, 116, 13) + stack(36, 138, 33, .36, 10.5, ['purple', 'blue', 'purple', 'blue', 'blue', 'purple'], 1) + stack(204, 138, 33, .36, 10.5, ['red', 'red', 'gold', 'red', 'gold', 'red'], 2, { s: 'h' }) + part('dealt', 120, 68, card(85, 68, 74, -13, 'A', 's') + card(155, 68, 74, 13, 'A', 'h')) + part('bob', 120, 116, coin(120, 116, 31, 'gold', 'd', 14, 5)) + spark(191, 22, 10)),
  sng: S('low', 400, 130, shadow(200, 114, 184, 14) + wideHeads + table(200, 84, 172, 35, 9) + pot(200, 75, 12) + dealer(276, 92, 10) + part('dealt', 200, 97, lying(181, 97, 43, -9, 'A', 's') + lying(217, 97.5, 43, 9, 'K', 'h', 1.5, 7, .1)) + wideFaces) +
    S('high', 240, 150, shadow(120, 134, 118, 15) + tallHeads + table(120, 100, 116, 38, 10) + pot(120, 87, 12) + dealer(182, 107, 9.5) + part('dealt', 120, 113, lying(100, 113, 46, -9, 'A', 's', 1.7) + lying(139, 113.5, 46, 9, 'K', 'h', 1.7, 7.5, .1)) + tallFaces),
  mtt: S('low', 400, 130, shadow(200, 122, 190, 9) + both(200, [[84, 36, 14, .6], [124, 36, 14, .6], [164, 36, 14, .6], [88, 66, 19, .85], [142, 66, 19, .85], [86, 107, 27], [160, 107, 27]]) + cup(200, 128, 126) + spark(163, 9, 9) + spark(238, 48, 7, ' s2')) +
    S('high', 240, 150, shadow(120, 142, 114, 9) + both(120, [[84, 58, 15, .6], [88, 88, 19, .85], [88, 126, 24]]) + cup(120, 148, 143) + spark(78, 12, 10) + spark(163, 54, 8, ' s2'))
};
const page = new URL('../index.html', import.meta.url), html = fs.readFileSync(page, 'utf8'), clean = s => s.replace(/(\.\d*?)0+(?=[^\d.])/g, (_, d) => d === '.' ? '' : d);
let out = html.replace(/(<svg id="artDefs"[^>]*>)[\s\S]*?(<\/svg>)/, (_, a, b) => a + '<filter id="artShade" x="-10%" y="-20%" width="120%" height="150%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="4"/><feOffset dy="3"/><feComponentTransfer><feFuncA type="linear" slope=".467"/></feComponentTransfer></filter>' + DEFS.replace('</defs>', '<g id="aTable">' + mini(0, 0, 20) + '</g></defs>').replace(/\n/g, '') + b);
for (const [k, v] of Object.entries(ART)) { const was = out; out = out.replace(new RegExp(`(data-go="${k}">)[\\s\\S]*?(<b>)`), (_, a, b) => a + clean(v).replace(/\n/g, '') + b); if (was === out && !html.includes(clean(v).replace(/\n/g, ''))) throw new Error('no place for ' + k); }
fs.writeFileSync(page, out); console.log('index.html', Math.round(out.length / 1024) + ' kB, was', Math.round(html.length / 1024) + ' kB');
