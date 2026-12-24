// the card and the chip of the app icons and the sharing picture
// a playing card with its centre at (0,0), width w: corner rank and suit, and a big suit in the middle
function face(g, w, rank, suit, red, big = true) {
  const h = w * 1.4, r = w * .1, ink = red ? '#c8283c' : '#14213d';
  g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, r);
  g.shadowColor = '#000a'; g.shadowBlur = w * .14; g.shadowOffsetY = w * .05;
  const gr = g.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, '#fffdf6'); gr.addColorStop(1, '#efe3c8');
  g.fillStyle = gr; g.fill(); g.shadowColor = 'transparent';
  g.lineWidth = w * .012; g.strokeStyle = '#00000022'; g.stroke();
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  const corner = () => { g.font = `${w * .26}px Bungee`; g.fillText(rank, -w * .3, -h * .35); g.font = `700 ${w * .24}px system-ui`; g.fillText(suit, -w * .3, -h * .17); };
  corner(); g.save(); g.rotate(Math.PI); corner(); g.restore();
  if (big) { g.font = `700 ${w * .62}px system-ui`; g.fillText(suit, 0, h * .03); }
}
// a casino chip with a number on it
function chip(g, x, y, r, face, ring, text, ink) {
  g.save(); g.translate(x, y);
  g.shadowColor = '#000a'; g.shadowBlur = r * .35; g.shadowOffsetY = r * .12;
  g.fillStyle = ring; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.shadowColor = 'transparent';
  g.fillStyle = '#fff6e0'; for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * Math.PI / 4); g.fillRect(-r * .12, -r, r * .24, r * .22); g.restore(); }
  g.fillStyle = face; g.beginPath(); g.arc(0, 0, r * .66, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fff6e099'; g.lineWidth = r * .05; g.setLineDash([r * .12, r * .1]); g.beginPath(); g.arc(0, 0, r * .58, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  g.fillStyle = ink; g.font = `${r * (text.length > 1 ? .62 : .78)}px Bungee`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, r * .05);
  g.restore();
}
