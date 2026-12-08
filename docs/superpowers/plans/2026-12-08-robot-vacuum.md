# Robot Vacuum Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An iPad Home Screen web toy where a robot vacuum zigzag-cleans picked rooms of the family's real floor plan, picks up every piece of confetti, and returns to charge.

**Architecture:** A static page with no build step: `index.html` loads plain ES modules from `js/`. Game logic (map, paths, confetti, robot) is pure functions on plain objects, unit-tested with Node's built-in test runner. Rendering, sound and input are thin browser layers on top. A manifest + service worker make it an offline Home Screen app, served from GitHub Pages.

**Tech Stack:** HTML5 Canvas 2D, plain JavaScript ES modules, Web Audio API, `node --test` (Node 24), git + `gh` for GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-08-robot-vacuum-design.md`

**Deviation from spec, noted:** the spec says "everything in `index.html`". This plan splits logic into `js/*.js` modules so it can be tested without a browser. It still has no build step and still caches fully offline, which is what the single file was for.

## Global Constraints

- iPad Safari, touch only; portrait and landscape; map scales to fit.
- No reading required: toolbar buttons are big icons — 🎉 Confetti, 👆 Pick rooms, ▶ Clean, 🔌 Return to charge (the last one is labeled "Return to charge" in its accessible name/tooltip, never "Home").
- No scores, timers, levels or failure states. No saving between visits.
- A room the robot was sent to is never left with confetti in it.
- The robot never drives through walls: it changes rooms only through doorways.
- Sounds are generated with Web Audio (no audio files), unlocked on the first touch.
- No page zoom, scroll bounce, pull-to-refresh or text selection while playing.
- Robot speed ≈ 15–30 s for a medium room (Conrad's room).
- Coordinates are "map units" = pixels of the 669×1500 phone screenshot; map bounds x 60–590, y 355–1070.

## Review Focus

1. Confetti sprinkled in the room being cleaned, on a lane the robot already passed → still picked up before it leaves (Task 4 test).
2. ▶ Clean with no rooms picked and no confetti anywhere → robot stays docked, nothing breaks (Task 4 test).
3. 🔌 Return to charge mid-room, then ▶ Clean again from wherever it stopped → it still reaches and finishes the rooms (Task 4 test).
4. Un-picking rooms during a run: the current room is finished anyway; a waiting room is dropped (Task 4 test).
5. Rotating the iPad → the map refits and a tap still lands in the room under the finger (Task 5 test of `fitTransform`/`screenToMap` round trip).

---

## File Structure

```
robot-vacuum/
  index.html              page shell, toolbar, meta tags, loads js/main.js
  manifest.webmanifest    Home Screen app manifest           (Task 6)
  sw.js                   offline cache service worker       (Task 6)
  icon-180.png, icon-512.png  app icons                      (Task 6)
  package.json            {"type":"module", "scripts":{"test":"node --test"}}
  js/map.js               rooms, doors, dock, roomAt, doorBetween
  js/path.js              zigzag coverage + room-to-room travel paths
  js/confetti.js          sprinkle, collect, count by room
  js/robot.js             robot state machine (pure)
  js/view.js              fitTransform, screenToMap (pure)
  js/render.js            canvas drawing
  js/sound.js             Web Audio blips and chime
  js/main.js              wiring: canvas, input, toolbar, game loop
  tools/make-icon.mjs     writes the PNG icons (Node, zlib only)
  tests/*.test.js         node --test unit tests
```

---

### Task 1: Project scaffold and the house map

**Files:**
- Create: `package.json`, `.gitignore` (`node_modules/`), `js/map.js`
- Test: `tests/map.test.js`

**Interfaces:**
- Produces:
  - `ROOMS: Room[]` where `Room = {id: string, name: string, color: string, icon: string, rect: {x,y,w,h}}`
  - `DOORS: Door[]` where `Door = {a: roomId, b: roomId, x: number, y: number, wall: 'h'|'v'}` (`'h'` = door in a horizontal wall, robot crosses vertically)
  - `DOCK: {x, y, roomId: 'dining'}`
  - `MAP_BOUNDS: {x: 60, y: 355, w: 530, h: 715}`
  - `ROBOT_R = 9`, `DOOR_HALF = 15`
  - `roomAt(x, y) -> Room | null` (point inside rect, edges inclusive; first match)
  - `getRoom(id) -> Room`
  - `doorBetween(aId, bId) -> Door | null` (either order)

Room data (exact; non-overlapping):

| id | name | color | icon | x, y, w, h |
|---|---|---|---|---|
| master | Master | `#f2a9a9` | 🛏️ | 268, 365, 164, 140 |
| office | Office | `#9ccfee` | 📚 | 432, 365, 105, 140 |
| bathroom | Bathroom | `#9ccfee` | 🛁 | 283, 505, 105, 160 |
| laundry | Laundry | `#f7d68a` | 🧺 | 283, 665, 105, 83 |
| hallway | Hallway | `#9edcbf` | 🚪 | 388, 505, 47, 243 |
| conrad | Conrad | `#f2a9a9` | 🧒 | 435, 505, 143, 135 |
| guest | Guest | `#f7d68a` | 🛏️ | 435, 640, 143, 130 |
| playroom | Playroom | `#9edcbf` | 🧸 | 435, 770, 143, 145 |
| kitchen | Kitchen | `#9ccfee` | 🍳 | 98, 748, 72, 162 |
| dining | Dining | `#f2a9a9` | 🍽️ | 170, 748, 265, 162 |
| living | Living | `#9edcbf` | 🛋️ | 70, 910, 135, 150 |
| entry | Entry | `#f7d68a` | 🚪 | 205, 910, 103, 150 |

Doors (exact): office–master (432, 470, v); master–hallway (411, 505, h); bathroom–hallway (388, 600, v); laundry–dining (340, 748, h); hallway–dining (411, 748, h); conrad–hallway (435, 580, v); guest–hallway (435, 700, v); playroom–dining (435, 840, v); kitchen–dining (170, 830, v); living–dining (188, 910, h); entry–dining (256, 910, h); living–entry (205, 990, v).

Dock: (300, 762) in dining.

- [ ] **Step 1: `git init` in `D:\ClaudeProjects\robot-vacuum`, add `package.json` and `.gitignore`**

- [ ] **Step 2: Write the failing tests** in `tests/map.test.js`:
  - `roomAt(500, 570).id === 'conrad'`; `roomAt(300, 762).id === 'dining'`; `roomAt(20, 20) === null`
  - no two room rects overlap in area (pairwise check)
  - every door point lies on the shared edge of its two rooms: for `'v'` doors `x` equals one room's right edge and the other's left edge and `y` is within both rooms' y-range minus `DOOR_HALF`; likewise for `'h'`
  - every room is reachable from `dining` through `DOORS` (BFS)
  - `DOCK` is inside `dining` at least `ROBOT_R` from every wall
  - `doorBetween('hallway','conrad')` equals `doorBetween('conrad','hallway')` and is not null

- [ ] **Step 3: Run** `npm test` — Expected: FAIL (module not found)

- [ ] **Step 4: Implement `js/map.js`** with the data and functions above.

- [ ] **Step 5: Run** `npm test` — Expected: all pass. (If the door-edge test fails, fix the data, not the test.)

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: house map data"` (spec and plan included)

---

### Task 2: Paths — zigzag coverage and travel through doors

**Files:**
- Create: `js/path.js`
- Test: `tests/path.test.js`

**Interfaces:**
- Consumes: `ROOMS`, `DOORS`, `getRoom`, `doorBetween`, `ROBOT_R`, `DOCK` from Task 1
- Produces:
  - `LANE = 15` (lane spacing; less than `2*ROBOT_R` so lanes overlap)
  - `zigzag(room, from = null) -> Point[]` — `Point = {x, y}`. Boustrophedon over `room.rect` inset by `ROBOT_R`: lanes run along the room's longer side, spaced `LANE`, last lane exactly at the far inset edge, alternating direction. Starts at the inset corner nearest `from` (top-left when `from` is null).
  - `roomRoute(fromId, toId) -> roomId[]` — shortest room sequence by BFS over `DOORS`, inclusive of both ends.
  - `travelPath(from: Point, fromId, toId) -> Point[]` — for each consecutive room pair on the route: a point 12 units before the door inside the current room, the door point, a point 12 units past it inside the next room (offset along x for `'v'` doors, y for `'h'`). Empty when `fromId === toId`. Every point carries `roomId` (the room it is in; the door point carries the next room).

- [ ] **Step 1: Write the failing tests:**
  - `zigzag(getRoom('conrad'))`: every point inside the inset rect; consecutive lanes ≤ `LANE` apart; the union of lanes ± `ROBOT_R` covers the whole rect — sample a 2-unit grid over `conrad.rect` and assert each sample is within `ROBOT_R + 3` of some path segment
  - `zigzag` coverage holds for the narrow `hallway` (47 wide) and for `kitchen`
  - `roomRoute('living','conrad')` deep-equals `['living','dining','hallway','conrad']`
  - `travelPath(DOCK, 'dining', 'conrad')`: each segment between consecutive points (and from `DOCK` to the first point) stays within `roomAt` of one room, or crosses a room edge only within `DOOR_HALF` of a door between those rooms (helper `segmentIsLegal(p, q)` in the test, sampling every 1 unit)
  - `travelPath(p, 'dining', 'dining')` is `[]`

- [ ] **Step 2: Run** `npm test` — Expected: FAIL

- [ ] **Step 3: Implement `js/path.js`.**

- [ ] **Step 4: Run** `npm test` — Expected: PASS

- [ ] **Step 5: Commit** — `feat: zigzag and travel paths`

---

### Task 3: Confetti

**Files:**
- Create: `js/confetti.js`
- Test: `tests/confetti.test.js`

**Interfaces:**
- Consumes: `roomAt`, `getRoom` from Task 1
- Produces:
  - `MAX_CONFETTI = 3000`, `PICKUP_R = 12` (= `ROBOT_R + 3`)
  - `Piece = {x, y, roomId, color, angle}`
  - `sprinkle(pieces: Piece[], x, y, rand = Math.random) -> number` — adds 6 pieces scattered within 14 units of (x, y); each kept only if `roomAt` finds a room, then clamped to at least 2 units inside that room's rect; stops at `MAX_CONFETTI`; returns the number added. Colors from a fixed bright palette.
  - `collect(pieces, x, y, r = PICKUP_R) -> number` — removes in place every piece within `r`; returns count.
  - `countIn(pieces, roomId) -> number`
  - `nearestIn(pieces, roomId, x, y) -> Piece | null`

- [ ] **Step 1: Write the failing tests** (seeded `rand` for determinism):
  - sprinkling on the wall gap outside any room (e.g. (40, 400)) adds 0
  - sprinkling in conrad adds ≤ 6 pieces, all with `roomId === 'conrad'`, all ≥ 2 inside the rect
  - with 2998 pieces, `sprinkle` adds at most 2 and length never exceeds `MAX_CONFETTI`
  - `collect` removes exactly the pieces within `r` and returns that count
  - `nearestIn` returns null for an empty room, else the closest piece

- [ ] **Step 2: Run** `npm test` — Expected: FAIL
- [ ] **Step 3: Implement `js/confetti.js`.**
- [ ] **Step 4: Run** `npm test` — Expected: PASS
- [ ] **Step 5: Commit** — `feat: confetti`

---

### Task 4: Robot state machine

**Files:**
- Create: `js/robot.js`
- Test: `tests/robot.test.js`

**Interfaces:**
- Consumes: everything above
- Produces:
  - `SPEED = 50` (map units/s; Conrad's zigzag is ≈1245 units ≈ 25 s)
  - `createRobot() -> Robot` — `{x, y, heading, state: 'docked', roomId: 'dining', current: null, queue: [], waypoints: [], collected: 0}`; `state ∈ 'docked'|'traveling'|'cleaning'|'tidying'|'returning'`
  - `toggleRoom(robot, roomId) -> void`
    - if `roomId === robot.current`: no change (it finishes that room)
    - else if in `queue`: remove it
    - else: append to `queue`
  - `pickedOrder(robot) -> roomId[]` — `[current, ...queue]` without nulls (for the number badges)
  - `startCleaning(robot, pieces) -> void` — no-op unless state is `'docked'` or `'returning'`. If `queue` is empty, fill it with every room where `countIn > 0`, in `ROOMS` order. If still empty, stay as is. Otherwise reset `collected = 0` and go to the next room.
  - `returnToCharge(robot) -> void` — clear `queue` and `current`, plan `travelPath` to dining then a final waypoint at `DOCK`, state `'returning'`.
  - `stepRobot(robot, pieces, dt) -> Event[]` — moves up to `SPEED*dt` along `waypoints` (may pass several waypoints in one step), updates `heading` and `roomId` (from waypoint `roomId`), calls `collect` at the new position and adds to `collected`. Events: `{type:'pickup', count}`, `{type:'roomDone', roomId}`, `{type:'docked', collected}`.
- State transitions when `waypoints` runs out:
  - `'traveling'` → `'cleaning'` with `waypoints = zigzag(room, here)`
  - `'cleaning'` or `'tidying'` → if `nearestIn(pieces, current, x, y)` exists: `'tidying'` with one waypoint at that piece (clamped to the room inset by `ROBOT_R`); else emit `roomDone`, then next queued room (`'traveling'`, `travelPath`) or `returnToCharge`
  - `'returning'` → `'docked'`, emit `docked`

- [ ] **Step 1: Write the failing tests.** Helper `runUntil(robot, pieces, pred, maxSeconds = 600)` steps with `dt = 0.05`, collects events, and records every position; helper `assertNoWallCrossing(positions)` reuses the segment rule from Task 2.
  - picks conrad + guest, 300 confetti sprinkled in each → runs until `docked`; `countIn` is 0 for both; robot at `DOCK`; `roomDone` events in order conrad, guest; no wall crossing
  - conrad alone with confetti finishes in 15–30 simulated seconds of cleaning (time from first entering conrad to its `roomDone`)
  - **Review Focus 1:** start conrad; once the robot has been `'cleaning'` for 8 s, sprinkle 30 pieces at the first zigzag point; run to `docked`; `countIn('conrad') === 0`
  - confetti in playroom (not picked) while cleaning conrad → still there after `docked`
  - **Review Focus 2:** empty house, `startCleaning` → state stays `'docked'`, `stepRobot` returns no events
  - `startCleaning` with nothing picked but confetti in kitchen and living → cleans exactly those two, in `ROOMS` order
  - **Review Focus 3:** start master; after 10 s `returnToCharge`; after 3 more s `toggleRoom('master')`, `startCleaning`; run to `docked`; master is empty; no wall crossing
  - **Review Focus 4:** pick conrad, guest, playroom; start; while in conrad call `toggleRoom('conrad')` and `toggleRoom('guest')` → `pickedOrder` is `['conrad','playroom']`; `roomDone` events end up conrad, playroom
  - `toggleRoom` during a run appends: start conrad, then `toggleRoom('office')` → office gets cleaned after conrad

- [ ] **Step 2: Run** `npm test` — Expected: FAIL
- [ ] **Step 3: Implement `js/robot.js`.**
- [ ] **Step 4: Run** `npm test` — Expected: PASS
- [ ] **Step 5: Commit** — `feat: robot state machine`

---

### Task 5: The playable page

**Files:**
- Create: `index.html`, `js/view.js`, `js/render.js`, `js/sound.js`, `js/main.js`, `.claude/launch.json` (static server: `npx http-server -p 8080 -c-1` or `python -m http.server 8080`)
- Test: `tests/view.test.js`

**Interfaces:**
- Consumes: all of Tasks 1–4
- Produces:
  - `fitTransform(bounds, viewW, viewH, pad = 12) -> {scale, ox, oy}` — uniform scale fitting `bounds` into the view, centered
  - `screenToMap(t, sx, sy) -> {x, y}` and `mapToScreen(t, x, y) -> {x, y}`
  - `render.js`: `drawFrame(ctx, t, state)` where `state = {robot, pieces, trail, celebrate}`; `trail` is an offscreen canvas in map units that `main.js` stamps with a translucent white disc of radius `ROBOT_R` at each robot position while `cleaning`/`tidying` (cleared on each ▶ Clean)
  - `sound.js`: `unlockAudio()`, `playPickup()` (short soft blip, throttled to one per 70 ms), `playTap()`, `playChime()` (rising three-note arpeggio)

**Behavior pinned here:**
- Layout: full-screen canvas above a bottom toolbar of four ≥ 72 pt round buttons: 🎉, 👆, then a gap, 🔌, ▶. The active tool (🎉 or 👆) is highlighted; 🎉 is active at start.
- Drawing order: page background `#eef3fb`; rooms filled with their color and a `#a8b8e0` 2-unit wall outline; door openings drawn as gaps in the wall; room icon + name centered (name small, under the icon); trail; confetti (small rotated rectangles, 4×2 units); picked-order badges (white circle with blue number) at the room's top-left; dock (green rounded square with ⚡); robot (dark grey disc, `ROBOT_R`, lighter rim, a small direction bump and two "eyes" facing `heading`).
- Input via Pointer Events on the canvas: in 🎉 mode `pointerdown` and `pointermove` (while down) call `sprinkle` at the mapped point (throttled to once per 40 ms); in 👆 mode a tap calls `toggleRoom` on `roomAt`, plus `playTap()`.
- `docked` event → `playChime()` and a 2.5 s celebration: sparkles bursting from the dock and a large "✨ {collected} ✨" above it. Tick-free otherwise.
- Game loop: `requestAnimationFrame`, `dt` clamped to ≤ 0.05.
- Refit on `resize` and `orientationchange`; canvas backing store scaled by `devicePixelRatio`.
- `index.html` meta/CSS: `viewport` with `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`; `html, body { overflow: hidden; overscroll-behavior: none; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }`; toolbar respects `env(safe-area-inset-bottom)`.
- First `pointerdown` anywhere calls `unlockAudio()`.

- [ ] **Step 1: Write the failing test** `tests/view.test.js`: for view sizes 1024×768, 768×1024 and 1366×1024, `screenToMap(t, ...mapToScreen(t, 500, 570))` returns (500, 570) within 1e-9, `roomAt` of it is conrad, and the scaled map fits inside the view minus padding. (**Review Focus 5**)
- [ ] **Step 2: Run** `npm test` — Expected: FAIL
- [ ] **Step 3: Implement `js/view.js`**; run `npm test` — Expected: PASS
- [ ] **Step 4: Implement `index.html`, `render.js`, `sound.js`, `main.js`.**
- [ ] **Step 5: Verify in the browser preview** at 1024×768 and 768×1024 with touch emulation: no console errors; sprinkle in three rooms; pick two rooms (badges 1, 2); ▶ Clean; watch it zigzag both, leave a trail, return and celebrate; sprinkle in the current room mid-clean and confirm it goes back for it; 🔌 mid-run returns it to the dock. Screenshot each orientation.
- [ ] **Step 6: Commit** — `feat: playable page`

---

### Task 6: Home Screen app and offline

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `tools/make-icon.mjs`, `icon-180.png`, `icon-512.png`
- Modify: `index.html` (head links + service worker registration)

**Behavior pinned here:**
- Manifest: `name` "Robot Vacuum", `short_name` "Vacuum", `display` "standalone", `orientation` "any", `background_color` and `theme_color` `#eef3fb`, `start_url` "./", `scope` "./", icons 180 and 512.
- `index.html` head: `<link rel="manifest">`, `<link rel="apple-touch-icon" href="icon-180.png">`, `apple-mobile-web-app-capable` = yes, `apple-mobile-web-app-status-bar-style` = black-translucent, `apple-mobile-web-app-title` = Vacuum. All paths relative (the Pages site lives under `/robot-vacuum/`).
- `sw.js`: cache name `vacuum-v1`; on install pre-cache `./`, `index.html`, every `js/*.js`, manifest and icons; serve cache-first, fall back to network. Bump the cache name on each release.
- `make-icon.mjs`: writes both PNGs (pale blue background, grey robot disc with a green ⚡-colored dot) using only `node:zlib` and `node:fs`; run with `node tools/make-icon.mjs`.

- [ ] **Step 1: Write `tools/make-icon.mjs`, run it** — Expected: two PNGs that open as images (view them with the Read tool).
- [ ] **Step 2: Add the manifest, `sw.js` and head tags.**
- [ ] **Step 3: Verify in the browser preview:** the manifest loads with no errors (read network requests), the service worker registers, and after a reload with the server stopped the page still loads.
- [ ] **Step 4: Run** `npm test` — Expected: PASS (nothing regressed)
- [ ] **Step 5: Commit** — `feat: home screen app and offline`

---

### Task 7: Publish on GitHub Pages

- [ ] **Step 1: Ask the user before publishing** — creating a public repo publishes the floor plan and room names. Confirm the repo name (`robot-vacuum`).
- [ ] **Step 2:** `gh repo create robot-vacuum --public --source . --push`
- [ ] **Step 3:** enable Pages from `main`, root: `gh api -X POST repos/{owner}/robot-vacuum/pages -f "source[branch]=main" -f "source[path]=/"`
- [ ] **Step 4: Verify:** `gh api repos/{owner}/robot-vacuum/pages` shows `status: built`; open the URL in the browser preview and confirm the game loads with no console errors.
- [ ] **Step 5:** give the user the URL and the iPad steps: open in Safari → Share → Add to Home Screen → open from the new icon.
