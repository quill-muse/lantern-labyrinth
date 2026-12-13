# lantern-labyrinth
[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/quill-muse/lantern-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/quill-muse/lantern-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Labyrinth** — a 2D canvas maze game. You are a lantern-bearer lost
in a stone labyrinth: find brass keys to unlock the barred doors on the
route, keep the lantern fed with oil flasks (more oil, wider light; dead
ends and dawdling burn it), chart the fog-of-war minimap as you explore,
hunt down a hidden compass that points to the exit, and reach the glowing
portal before the dark closes in. Levels grow larger, with more locked
doors and thirstier lanterns. Score rewards speed, few steps, and oil left
in the tank.

## Play

Serve the `game/` folder with any static file server and open it in a
browser — no build step, no network, no external assets:

```sh
python3 -m http.server --directory game 8080
# or: npx serve game
```

Then visit `http://localhost:8080`.

Controls: arrow keys / WASD to walk, or click a cell to pathfind there.
`R` restarts the level, `P` pauses, `M` mutes the generated sound effects.

## Layout

- `game/index.html` — page shell; loads `game/src/main.js` as a module.
- `game/src/maze-gen.js` — seeded maze generation, doors, keys, pickups.
- `game/src/render.js` — all canvas drawing (maze, HUD, minimap, screens).
- `game/src/input.js` — keyboard + mouse input.
- `game/src/audio.js` — WebAudio bleeps generated in code.
- `game/src/main.js` — game state and rules.
- `screenshots/` — start, mid-game, and level-clear shots.
- `main.ts` — make.fun hand-in program (see below).
- `vendor/makefun-game.ts` — vendored make.fun library, copied unchanged.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

This copies `game/` and `screenshots/` into `out/` and writes
`out/dossier.json`. (`MAKEFUN_OUTPUT_DIR` stands in for `/output` outside
the grader's container.)
