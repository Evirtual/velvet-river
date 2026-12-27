// Only in the Android app: room for the phone's bars, and its back button. Everything else is the web game as it is.
// Loaded in the head, so the sizes are known before the game lays itself out.
(() => {
  const cap = window.Capacitor, root = document.documentElement;
  if (!cap?.isNativePlatform?.()) return;
  root.classList.add('native');
  // MainActivity calls this again whenever the bars change, for example when the phone is turned
  window.appBars = () => {
    const [top, right, bottom, left] = (window.AndroidBars?.sizes() || '0,0,0,0').split(',');
    for (const [side, v] of Object.entries({ top, right, bottom, left })) root.style.setProperty('--safe-area-inset-' + side, v + 'px');
    dispatchEvent(new Event('resize'));
  };
  window.appBars();
  // Back closes the Menu, then the finish screen, the way a tap does: while the prize counts up it only hurries it, and it stays up a
  // moment after that, so pressing twice skips nothing. Then it presses the header's arrow for as long as that shows: from the settings
  // and the table to the games, and mid-hand it says what the arrow says. Only from the games it leaves the app (all is already saved).
  // The app catches the press itself, so the page's own step for a browser's back (js/app.js) never counts it a second time
  window.appBack = () => {
    const dlg = document.querySelector('dialog[open]');
    if (dlg) { if (dlg.dispatchEvent(new Event('cancel', { cancelable: true }))) dlg.close(); return 'closed'; }
    const fin = document.getElementById('finale');
    if (fin && !fin.hidden) { fin.click(); return 'finish'; }
    const arrow = document.getElementById('back');
    if (arrow && arrow.getClientRects().length) { arrow.click(); return 'back'; }
    cap.nativePromise('App', 'minimizeApp', {}); return 'left';
  };
  cap.addListener('App', 'backButton', () => window.appBack());
})();
