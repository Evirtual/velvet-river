# Velvet River: the details

How the game works inside. The short version is in the [README](README.md).

## The game

- The app opens on the games screen: **Cash game**, **Sit & Go** and **Tournament**. Each opens its own settings
  and one button that sits you down (and pays the buy-in). The back arrow next to the Menu returns to the games between hands, or once you have folded; a Sit & Go or tournament in progress waits there.
- Cash game stakes: Micro 0.50 / 1.00, Low 1.00 / 2.00 (default), Mid 5.00 / 10.00, High 25.00 / 50.00;
  new opponents sit down with 500.00, 1,000.00, 2,500.00 or 5,000.00. No ante, **no rake**: nothing is taken from any pot, so there is no house edge.
- Table size (cash game and Sit & Go): heads-up (you + 1), 6-max (you + 5, the default) or 9-max (you + 8). Changing it is
  blocked during a hand; new opponents sit down and your credit comes with you.
- You play your whole credit as your stack. An opponent who runs out of chips leaves, and a new one sits down with the starting amount of your stakes before the next hand (the message says who).
- Sit & Go: a one-table tournament. Buy-in (20.00, 100.00, 500.00 or 1,000.00 of credit), freezeout or
  up to 2 rebuys per player during the first 3 levels (computer players always rebuy; you are asked); every player pays the same and all of it is the
  prize pool (heads-up 200.00; 6 players 390.00 / 210.00; 9 players 450.00 / 270.00 / 180.00). Everyone starts
  with 1,500.00 tournament chips; blinds rise every 5, 8 (the default) or 12 hands, as you pick, with an ante from
  level 6. Places are kept as players are knocked out; your prize goes to your credit once your place is known.
  It waits where you left it if you go back to the games.
- Tournament: 1,000, 5,000 or 10,000 players at six- or nine-handed tables (your choice); buy-in 10.00, 50.00, 100.00 or 500.00; blinds
  up every 6, 10 or 15 hands from 100.00 / 200.00, antes from level 3; 20,000.00 starting chips. About 15% are paid
  (at least 1.5 buy-ins; places 10 and below in bands), and the whole pool is paid out. Your table is played by the
  real computer players; the other tables by a light model of them (`js/mtt.js`), tuned against tournaments played
  by the full bots at every table. Players from broken tables fill empty seats; the last six or nine play a final table.
- Opponents have a style (Tight, Solid, Loose, Caller) and a random skill level: Beginner, Regular or Expert,
  shown as one to three dots after each robot's name and listed in the Menu. All of them decide only from what
  is on the table. In the engine test (2,400 bot-only hands) experts win most and beginners lose most.
- Each computer player has a robot face on a little screen. Its mood (thinking, bold, shocked, happy, sad, bored,
  switched off) follows only public events, so it never gives a hand away.
- Full rules: button and blinds (heads-up the button posts the small blind), minimum bet and raise, an all-in
  short of a full raise does not reopen the betting, uncalled bets are returned, side pots, split pots with
  the odd chip to the first winner left of the button. All of it is in the Menu under Rules.
- Amounts: cash tables show two decimals, and bets and split pots go in steps of 0.05 (`STEP` in `js/app.js`); a call and an
  all-in are always exact, and odd cents already in a stack stay. Sit & Go and tournament chips are whole numbers; buy-ins,
  prizes and your credit keep their cents.
- Opponents never see your cards or the deck. Before the flop they play a starting-hand range set by their
  style (Tight, Solid, Loose, Caller); after it they estimate their chance by dealing random hands for the
  cards they can't see and compare it with the pot odds. They act after a short pause, and their seat shows
  what they did ("Raise to 6.00", "Call 2.00", "Fold").
- Menu: four table themes (Velvet, Emerald, Midnight, Graphite), four card backs (Lattice, Stripes, Dots, River), five card colours (Purple, Green, Blue, Red, Grey), "Reset credit to 5,000.00" (asks first; blocked while a hand is in play), Rules and Keys.
- A hand in progress is saved after every action, so a reload carries on where it left off.

You can choose Check / Fold, Check, Call or Call any before your turn; a Check or Call is dropped if the bet goes up.

Keys: Esc back, Space or Enter deal, F fold, C check or call, R bet or raise the amount set, 1 min, 2 half pot, 3 pot,
4 all-in (these set the amount), Up/Down one big blind more or less, M sound.

## Files

- `js/engine.js`: the engine (seeded shuffle, hand ranking, blinds,
  betting rounds, side pots, showdown, the bots). It has no DOM code, keeps money in whole cents, and its
  state is plain JSON.
- `index.html` (page), `css/safe-zone.css` (the gap from the phone's bars, shared by every game: a copy from arcade-kit, change it there), `css/app.css`, `css/fit.css` (narrow, short, sideways and very big screens), `js/app.js` (screen and controls), `js/mtt.js` (the big tournament), `js/chips.js` (the chips). `tools/art.mjs` draws the start screen’s pictures.
- `app/`: an Android app made from these same files, offered in the Menu on the website as a test build (see `app/README.md`)
- `sw.js`, `precache.json`, `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png`: offline cache and install.
- `sounds/`: Kenney CC0 clips, copied from Nightcap with their licence files.
- `npm run serve`: local static server (from arcade-kit). `tools/icons.html` draws the icons (`?save` writes them); `tools/og.html` draws `og-image.jpg`, the picture shown when the link is shared.

## Tests

```
npm test
```

Engine tests with `node:test`: every hand category, kickers, the wheel, ties, blinds and order (6-max and
heads-up), min-raise and incomplete all-ins, uncalled bets, side pots across several all-ins, split pots and
the odd chip, button rotation past broke players, bot honesty and ranges, and bot-only sessions at 2, 6 and 9
seats that check no chip is made or lost after every action (with the state round-tripped through JSON). `tests/mtt.test.mjs`
checks the big tournament.

UI tests run in a browser: `npm run serve`, then open http://127.0.0.1:5191/tests/ui.html. They play the real
app in a frame through a `?test`-only hook with stacked decks and scripted opponents, and check layout at
355×640, 412×923 and 1280×800 for 2, 6 and 9 seats, and every page, table, dialog and Menu tab at 27 screen sizes from 280×653 to 3440×1440 (`tests/sizes.js`; only those: `/tests/ui.html?only=size`). Your saved game is put back afterwards. Opened as a file,
the page says "Not run" instead of reporting failures. The tests are shared by four windows, each with its own saved game (`h1.localhost` to `h4.localhost`);
where pop-ups are blocked, or with `?helpers=0`, they run one after another in the page itself, which takes about ten minutes.

Shared tooling comes from [arcade-kit](https://github.com/Evirtual/arcade-kit), a dev dependency pinned to a release tag (`npm install` fetches it). The local server, the offline file list and the UI test runner run from the package, and the test-and-deploy pipeline is its reusable workflow. `sw.js` and `js/version.js` are copied in by `npm run kit`; do not edit them here, CI fails if they differ from the pinned kit. To move to a newer kit: `npx arcade-kit bump vX.Y.Z` (see the kit's README).

Deploys: every push to main runs the engine tests and the UI tests in headless Chromium on GitHub Actions. Only if they all pass is the commit published to GitHub Pages. The deploy stamps the commit id into `sw.js` (so installed copies update) and writes `version.json`, shown at the bottom of the Menu. There is nothing to bump by hand. After adding or removing a sound, image, script or stylesheet, run `npm run precache` to refresh `precache.json`, the offline file list; CI fails if it is out of date.
