# maze-game-20261212

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/hzt1989/maze-game-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/hzt1989/maze-game-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Labyrinth** — carry a lantern through eight growing mazes in the dark. Your light only reaches a few steps, the map fills in as you explore, and every level hides a brass key: without it the golden gate stays chained. Embers hide in dead ends, hourglasses buy time, a compass points at the gate, and wisps and spikes each cost a heart — three hearts, one clock, and the maze gets bigger every time.

## Controls

- **WASD / arrow keys** — walk (smooth movement, not grid hops)
- **Click a cell** — the lantern-bearer walks the shortest route there
- **P** — pause · **M** — mute · **R** — restart the maze

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no network requests: the game is plain static files under `game/`, and all sound is synthesised with WebAudio.

## Files

- `game/` — the playable game: `index.html`, `style.css`, and `src/` (one file per job: `config`, `random`, `maze`, `world`, `input`, `audio`, `render`, `minimap`, `shots`, `main`)
- `screenshots/` — four real renders of the game's own code (`?shot=start|play|map|end&seed=7`)
- `main.ts` — the Node 22 program that hands the game in (`MAKEFUN_OUTPUT_DIR=out node main.ts`)
- `serve.ts` — the tiny static server for local play
- `vendor/makefun-game.ts` — the kit's library, unchanged
- `.makefun/owner.json` — the wallet that owns this entry

---

<sub>Entered on [make.fun](https://make.fun/?ref=z2bnx8gk&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
