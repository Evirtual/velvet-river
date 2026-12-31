<div align="center">

<img src="icon-192.png" width="112" alt="">

# Velvet River

Texas Hold’em against robots

[![Tests](https://github.com/Evirtual/velvet-river/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/Evirtual/velvet-river/actions/workflows/deploy.yml) [![Version](https://img.shields.io/badge/dynamic/regex?url=https%3A%2F%2Fraw.githubusercontent.com%2FEvirtual%2Fvelvet-river%2Fmain%2Fapp%2Fandroid%2Fapp%2Fbuild.gradle&search=versionName%20%22(%5B%5E%22%5D%2B)%22&replace=%241&label=version&color=7b3fb5)](https://github.com/Evirtual/velvet-river/commits/main) [![Play](https://img.shields.io/badge/play-in%20your%20browser-e0b450)](https://velvetriver.edgarasneverdauskas.com/) [![Android](https://img.shields.io/badge/android-test%20app-3a9a5b)](https://github.com/Evirtual/velvet-river/releases/latest)

[**Play**](https://velvetriver.edgarasneverdauskas.com/) · [How it was made](https://articles.edgarasneverdauskas.com/arcade-velvet-river/) · [More games](https://arcade.edgarasneverdauskas.com/)

</div>

Sit down at a table of robots, each with its own style and skill. They never see your cards.

Play credit only: no real money, nothing to buy and nothing to cash out. No ads. It works offline, and your progress stays on your device.

## Games

<table>
<tr><th width="200">Game</th><th width="640">What it is</th></tr>
<tr><td>Cash game</td><td>Pick the blinds, play as long as you like, leave between hands</td></tr>
<tr><td>Sit &amp; Go</td><td>One table, rising blinds, the top places win</td></tr>
<tr><td>Tournament</td><td>1,000 to 10,000 players, down to one final table</td></tr>
</table>

Tables for two, six or nine in the cash game and Sit & Go; six or nine in the tournament.

## How to play

- You start with 5,000.00 in credit. The Menu can set it back to that at any time between hands.
- **Fold**, **Check**, **Call** or **Raise**. You can choose some moves before your turn.
- The full rules are in the Menu.

## For developers

Plain HTML, CSS and JavaScript, with no build step.

```
npm install
npm run serve    # play it here
npm test         # rules, robots
npm run test:ui  # in a browser
```

How it works inside, and how the tests and releases run: [DETAILS.md](DETAILS.md)
