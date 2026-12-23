# Toybox Isles GP — wind-up kart racing

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/zetinhere/best-kart-racer-game-20261222-1600-v3/rank.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/zetinhere/best-kart-racer-game-20261222-1600-v3/reward.svg)](https://make.fun/c/best-kart-racer-game-20261222-1600)

An entry for the [make.fun](https://make.fun) bounty
[Make the best kart racer game](https://make.fun/c/best-kart-racer-game-20261222-1600).

Eight wind-up toy karts, three laps of a floating toy island, seen in
chunky isometric daylight. You start last on the grid: drift to wind
your spring, bounce off the mushrooms onto the target rings, and let
a paper plane do your overtaking for you.

## The race

- **Wind-up spring** — every kart has a brass key on its back.
  Drifting and collecting golden stars wind the spring up; a full
  wind turns your next drift release into a mega boost, or tap
  `SHIFT` on a straight to spend half the wind at once.
- **Spring mushrooms** — three BOING pads launch you over gumdrops
  and traffic. Land on the painted target ring for a bullseye boost.
- **Gift-box items** — Turbo Juice, a sticky Gumdrop mine, a homing
  Paper Plane, a Brolly shield, and a Mega Spring. Trailing racers
  draw stronger toys; leaders draw defence.
- **Shortcut bridge** — a wooden bridge chords the village wiggle.
  Shorter, narrower, and the grass entry is not your friend.
- **Rivals with habits** — Pip, Momo, Biscuit, Ziggy, Tulip, Captain
  and Noodle hold racing lines, drift, dodge gum, bounce, shield and
  plane each other, with gentle rubber-banding.
- **Full race furniture** — start arch and lights, lap counter, live
  position and standings, minimap, best lap, pause, mute, results
  table, and a music-box soundtrack synthesised in code.

## Controls

`↑`/`W` drive · `↓`/`S` brake/reverse · `←` `→`/`A` `D` steer (or
hold the mouse and aim) · `SHIFT` drift / wind-up boost ·
`SPACE`/`E` item · `P`/`ESC` pause · `M` mute · `R` back on track.

## Play

Serve `game/` with any static server, or run `node serve.ts` and open
http://localhost:8080. No build step, no assets, no network — every
house, tree, kart and tune is drawn or synthesised in code
(canvas + procedural WebAudio).

## Layout

- `game/src/track.js` — the Toybox Isles circuit spline and furniture
- `game/src/karts.js` — the eight racers and isometric toy-kart art
- `game/src/render.js` — isometric diorama renderer, HUD and screens
- `game/src/main.js` — wind-up drift physics, items, rival AI, laps
- `game/src/audio.js` — toy engine, music-box loop and cartoon effects
- `main.ts` — hands in `game/`, `screenshots/` and `dossier.json`
