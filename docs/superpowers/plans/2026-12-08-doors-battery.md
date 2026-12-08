# Doors, Reset and Battery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Conrad close and open doors (the robot treats a closed door as a wall), reset the game with one tap, and see a battery that sends the robot home at 15 % and lets it carry on after a 7-second charge.

**Architecture:** A new `js/doors.js` names doors, hit-tests taps and saves closed doors in localStorage. `js/grid.js` takes a set of closed door keys and leaves their corridors closed, so routes, shading, ⛔ and help follow unchanged. A new `js/battery.js` holds the battery numbers; `js/robot.js` drains, charges, turns home at 15 % and resumes. `js/main.js`, `index.html`, `js/render.js` and `js/sound.js` add the 🚪 tool, ↺, the battery bar, wooden doors and the voice.

**Tech Stack:** Plain ES modules, Canvas 2D, `node --test`. No build step. iPad Safari (iOS 15+: no `roundRect`).

**Spec:** `docs/superpowers/specs/2026-12-08-doors-battery-design.md`

## Global Constraints

- Battery: 190 seconds of driving from 100 % to 0 %; low at 15 %; 7 seconds from 15 % to 100 % (85/7 ≈ 12.1 % per second).
- Drains only while driving: not docked, not paused, not in help. Never below 0 %.
- Spoken line, exactly: `Battery low. Returning to charge`.
- Battery colours: green above 50 %, yellow above 15 %, red at 15 % and below; ⚡ while charging.
- Doors toggle only when `canEditFurniture(robot)` (docked, paused or help); otherwise `pulsePlay()` + `playUhOh()`.
- A door can't be closed while the robot's body is in the doorway (uh-oh, no change).
- Door tap target: at least 22 map units.
- Closed doors saved in localStorage by the pair of room ids; unknown pairs ignored.
- ↺ at the far left of the toolbar, before 🎉; one tap, no confirm: forget closed doors and reload the page.
- Every `js/*.js` file must be listed in `sw.js` (tests/sw.test.js). Bump `CACHE` to `'vacuum-v8'`.
- Never use `ctx.roundRect`.

## Review Focus

1. Closing a door while the robot is paused on the far side, then ▶: it must replan, finish what it can reach, and ask for help rather than drive through the door. (Task 2 test: paused robot, door closed, resume → help, path legal.)
2. Low battery while it can't get home (door shut behind it): help, no drain while waiting; after the door opens and ▶ it must head home, not go on cleaning at low battery. (Task 3 test.)
3. 🔌 pressed while it charges after a low-battery trip: no automatic restart. (Task 3 test.)
4. Un-picking every room while it charges for a resume: it stays docked and nothing breaks. (Task 3 test.)
5. Corrupt or stale localStorage (bad JSON, a door pair that no longer exists, storage that throws on iPad private mode): the game still starts with those doors open. (Task 1 test.)

---

### Task 1: Door names, taps and saving (`js/doors.js`)

**Files:**
- Create: `js/doors.js`
- Modify: `sw.js` (add `'js/doors.js'` to FILES)
- Test: `tests/doors.test.js`

**Interfaces:**
- Produces:
  - `doorKey(d) -> string`: the two room ids sorted and joined with `'|'`, e.g. `'dining|living'`.
  - `DOOR_TAP = 24` (map units).
  - `doorAt(x, y) -> door | null`: the door whose opening (the segment along its wall, length `2*half`) is nearest to (x, y) within `DOOR_TAP`, else null.
  - `robotInDoor(d, robot) -> boolean`: true when the robot's body touches the opening: `|across| < ROBOT_R + 2` and `|along| < d.half + ROBOT_R`.
  - `STORAGE_KEY = 'vacuum-closed-doors'`.
  - `loadClosed(storage) -> Set<string>`: keys from storage that name a real door. Bad JSON, a non-array, or a throwing storage give an empty set.
  - `saveClosed(storage, set)`: writes a JSON array; swallows errors.
  - `clearClosed(storage)`: removes the key; swallows errors.

- [ ] **Step 1: Write the failing tests** in `tests/doors.test.js`:
  - `every door has its own key`: `new Set(DOORS.map(doorKey)).size === DOORS.length`; `doorKey(doorBetween('living','dining')) === 'dining|living'`.
  - `a tap on a doorway finds that door, a tap in the middle of a room finds none`: `doorAt(388, 706)` is the laundry–hallway door; `doorAt(388 + 20, 706)` (20 units across) still it; `doorAt` at the master room centre is null.
  - `a tap between two nearby doors picks the nearer one`: halfway-ish point nearer `guest|hallway` (435,580) than others returns it.
  - `the robot in the doorway blocks closing it`: robot at door centre → true; robot at a room centre → false.
  - `closed doors survive a save and load`: a fake storage `{ getItem, setItem, removeItem }` backed by a Map; save `{'dining|living'}` then load equals it.
  - `a saved pair that is not a door, or broken JSON, is ignored`: stored `'["dining|living","moon|sun"]'` → `{'dining|living'}`; stored `'{oops'` → empty; storage whose `getItem` throws → empty; `saveClosed` with a throwing `setItem` doesn't throw.
  - `clearClosed forgets the closed doors`.

- [ ] **Step 2: Run** `node --test tests/doors.test.js` — Expected: FAIL (module `js/doors.js` not found).

- [ ] **Step 3: Implement `js/doors.js`** with the interfaces above (import `DOORS`, `ROBOT_R` from `./map.js`). Distance to an opening: clamp the along-wall offset to `±half`, then `hypot`. Add `'js/doors.js'` to `sw.js` FILES.

- [ ] **Step 4: Run** `node --test` — Expected: all pass (121 + the new ones), including `tests/sw.test.js`.

- [ ] **Step 5: Commit** — `git add js/doors.js tests/doors.test.js sw.js && git commit -m "feat: name, find and remember doors"`

---

### Task 2: Closed doors are walls (`js/grid.js`)

**Files:**
- Modify: `js/grid.js` (`isFree`, `buildGrid`, `createWorld`, `setFurniture`, `lineOfSight`; new `setClosedDoors`)
- Test: `tests/grid.test.js`, `tests/robot.test.js`

**Interfaces:**
- Consumes: `doorKey` from Task 1.
- Produces:
  - `isFree(x, y, furniture = [], closed = NONE)` — `closed` is a `Set` of door keys; a door in it gives no corridor. `NONE` is a shared empty Set.
  - `grid.closed` — the set the grid was built with; `lineOfSight` passes `grid.closed` to `isFree`.
  - `createWorld(furniture = [], closed = new Set()) -> { furniture, closed, grid, version: 0 }`.
  - `setFurniture(world, furniture)` keeps `world.closed`.
  - `setClosedDoors(world, closed: Set<string>)` — stores a copy, rebuilds the grid, `version++`.

- [ ] **Step 1: Write the failing tests.**
  - grid.test.js `a closed door is a wall`: with `closed = new Set(['dining|living'])`, `isFree(187.5, 910, [], closed)` is false and `isFree(187.5, 910)` is true.
  - grid.test.js `closing the living room's only door cuts it off, and opening it lets it back in`: `createWorld([], new Set(['dining|living']))`; from DOCK, no cell of living is reachable; `setClosedDoors(world, new Set())` bumps `version` by 1 and living is reachable again.
  - grid.test.js `setFurniture keeps the closed doors`: after `setFurniture(world, [chair])`, `world.closed` still has the key and living is still unreachable.
  - grid.test.js `closing the hallway's door into dining cuts off the whole bedroom wing`: close `dining|hallway`; from DOCK no cell of hallway, master, office, bathroom, laundry, guest or conrad is reachable; playroom, kitchen, living and entry still are.
  - robot.test.js `a robot paused on the far side of a door that is then closed finishes what it can reach and asks for help`: pick `living` and `kitchen`; run until robot is in living cleaning; `togglePause`; `setClosedDoors(world, new Set(['dining|living']))`; `pressPlay`; run until `help`; assert a `help` event, robot still inside living, every visited position `isFree(..., [], world.closed)`.

- [ ] **Step 2: Run** `node --test tests/grid.test.js tests/robot.test.js` — Expected: FAIL (`setClosedDoors` is not exported / closed ignored).

- [ ] **Step 3: Implement** the interfaces above in `js/grid.js`. `shadeMask` needs no change (it reads the grid).

- [ ] **Step 4: Run** `node --test` — Expected: all pass.

- [ ] **Step 5: Commit** — `git commit -am "feat: the robot treats a closed door as a wall"`

---

### Task 3: Battery (`js/battery.js`, `js/robot.js`)

**Files:**
- Create: `js/battery.js`
- Modify: `js/robot.js`, `sw.js` (add `'js/battery.js'`)
- Test: `tests/battery.test.js`

**Interfaces:**
- Produces (`js/battery.js`):
  - `BATTERY_LOW = 15`, `DRIVE_SECONDS = 190`, `CHARGE_SECONDS = 7`.
  - `DRAIN_RATE = 100 / DRIVE_SECONDS`, `CHARGE_RATE = (100 - BATTERY_LOW) / CHARGE_SECONDS` (% per second).
  - `batteryColor(level) -> 'green' | 'yellow' | 'red'` (green > 50, yellow > 15, else red).
- Produces (`js/robot.js`):
  - `createRobot()` adds `battery: 100`, `charging: false`, `resumeAfterCharge: false`.
  - `stepRobot`: docked → charge by `CHARGE_RATE*dt` up to 100, `charging = battery < 100`; when full and `resumeAfterCharge`, clear the flag and resume (`startCleaning(robot, pieces, world, { resume: true })`), returning its events. Driving (not docked, paused or help) → drain by `DRAIN_RATE*dt`, clamp at 0, `charging = false`. Then, if `battery <= BATTERY_LOW` and state is `traveling`, `cleaning` or `tidying`: push `{ type: 'lowBattery' }`, set `resumeAfterCharge = true`, put `current` back at the front of `queue`, `current = null`, `planReturn` (help if it can't get home). Checked every step, so after help → ▶ it turns home again.
  - `startCleaning(robot, pieces, world, { resume = false } = {})` — with `resume` and an existing `cleaned`, keeps `cleaned`, `edgeDone` and `collected`.
  - `returnToCharge` clears `resumeAfterCharge` (docked or out).
  - `pressPlay` does nothing while docked with `resumeAfterCharge`.
  - The `docked` event gains `charging: robot.resumeAfterCharge` so main can skip the celebration on a low-battery stop.

- [ ] **Step 1: Write the failing tests** in `tests/battery.test.js` (reuse the `runUntil` pattern from robot.test.js, DT 0.05):
  - `battery colours`: `batteryColor(100)==='green'`, `(51)` green, `(50)` yellow, `(16)` yellow, `(15)` red, `(0)` red.
  - `a new robot is full and the battery does not drain while docked, paused or asking for help`.
  - `driving 19 seconds uses 10 %`: pick master, `startCleaning`, step 19 s → `battery` ≈ 90 (±0.3).
  - `with every room picked in house order it cleans five rooms, then says battery low and goes home`: exactly 5 `roomDone` events before the first `lowBattery`; after it, state is `returning`; the room it was in is `queue[0]`; it docks with no `help` event and battery > 0.
  - `it charges from 15 % to full in 7 seconds and carries on where it left off`: continue that run; the time from the `docked` event until it leaves the dock is 7 s (±0.15); `cleaned` count of the interrupted room before leaving ≥ the count when it turned home; `edgeDone` still has every room it had; the first room it drives to is that room.
  - `all twelve rooms get cleaned in the end, going home to charge on the way`: run until docked with `resumeAfterCharge` false and queue empty; every room appears in `roomDone`; `lowBattery` appears twice; no `help`.
  - `pressing ▶ while it waits to resume does nothing`: during the charge, `pressPlay` returns `[]` and state stays `docked`.
  - `🔌 while it charges cancels the automatic restart`: `returnToCharge` during the charge; after 10 s it is still docked at 100 % with the picked rooms kept.
  - `un-picking every room while it charges leaves it docked`: toggle every queued room off during the charge; after 10 s docked, no throw.
  - `low battery with the way home shut asks for help, does not drain while waiting, and heads home after the door opens`: set battery to 16 while cleaning `living` (pick living only, run until cleaning), close `dining|living` with `setClosedDoors`, run until `help`; battery unchanged over 5 more seconds; open the door, `pressPlay`; it reaches `returning` (not `traveling`/`cleaning`) and docks.
  - `the battery never goes below 0`: set battery to 1 while returning from master; it docks with battery 0.

- [ ] **Step 2: Run** `node --test tests/battery.test.js` — Expected: FAIL (`js/battery.js` not found).

- [ ] **Step 3: Implement** `js/battery.js` and the robot changes above. Add `'js/battery.js'` to `sw.js`.

- [ ] **Step 4: Run** `node --test` — Expected: all pass (existing robot tests unchanged: a full battery lasts their runs; if one now meets low battery, rule on it, never loosen battery numbers).

- [ ] **Step 5: Commit** — `git add js/battery.js tests/battery.test.js && git commit -am "feat: battery that goes home at 15 % and carries on after charging"`

---

### Task 4: On screen — 🚪 tool, ↺, battery bar, wooden doors, voice

**Files:**
- Modify: `index.html`, `js/main.js`, `js/render.js`, `js/sound.js`, `sw.js` (`CACHE = 'vacuum-v8'`)
- Test: `tests/browser-safety.test.js`, `tests/sw.test.js` (existing); browser check

**Interfaces:**
- Consumes: Task 1 (`doorAt`, `doorKey`, `robotInDoor`, `loadClosed`, `saveClosed`, `clearClosed`), Task 2 (`createWorld(furniture, closed)`, `setClosedDoors`), Task 3 (`battery`, `charging`, `lowBattery` event, `docked.charging`, `batteryColor`).
- Produces:
  - `sound.js`: `LOW_BATTERY_TEXT = 'Battery low. Returning to charge'`; `speakLowBattery()`; `playThunk()` (a short low knock for a door). `speakHelp` and `speakLowBattery` share one `say(text)`.
  - `render.js`: `drawFrame` state gains `closed` (Set of door keys); closed doors drawn after the walls as a wooden slab filling the opening (`2*half` long, about 7 units thick, fill `#a8713f`, edge `#6b4423`, a small knob `#f2c14e` near one end).

- [ ] **Step 1: Write the failing test** in `tests/browser-safety.test.js`: `the low-battery voice says the agreed words` — `LOW_BATTERY_TEXT === 'Battery low. Returning to charge'`; and in `tests/sw.test.js` (or browser-safety) `the cache version is v8`.

- [ ] **Step 2: Run** `node --test` — Expected: FAIL on those two.

- [ ] **Step 3: Implement.**
  - `index.html`: ↺ button `id="reset"` (aria-label/title "Start again") first in `#bar`, then 🎉 👆 🛋️, then 🚪 `id="tool-door"` (label "Doors"), gap, 🔌 ▶. Battery bar `#battery` above the canvas: a battery-shaped outline (about 120×44 px, with a nub) whose inner `.fill` width is the level, colour classes `green #06d6a0`, `yellow #ffb703`, `red #ff4d6d`; the percentage in 30 px bold beside it; `⚡` shown only while charging. Toolbar must still fit an iPad in portrait (8 buttons); shrink `.btn` gap if needed.
  - `main.js`: `closed = loadClosed(localStorage)`; `createWorld([], closed)`; `refreshShade()` at start; `setTool('door')`; door tap per Global Constraints, then `setClosedDoors`, `saveClosed`, `playThunk`, `refreshShade`; ↺ → `clearClosed(localStorage); location.reload()`; `lowBattery` event → `speakLowBattery()`; `docked` with `charging` → no chime/celebration, just `refreshShade`; battery bar updated each frame only when the rounded level or charging changes; `drawFrame(..., closed: world.closed)`.
  - `sw.js`: `CACHE = 'vacuum-v8'`.

- [ ] **Step 4: Run** `node --test` — Expected: all pass.

- [ ] **Step 5: Check in the browser** (a separate tab; do not touch the user's editor tab): close the living-room door → wooden door drawn, living shaded grey; pick living → ▶ → ⛔ / help; tap again → open; reload → door still closed; ↺ → door open, fresh page. Battery: pick every room and let it run (about 3 minutes) — bar goes green → yellow → red, it says the low-battery line, docks with ⚡, fills in about 7 s and sets off into the same room. No console errors. Screenshot.

- [ ] **Step 6: Commit** — `git commit -am "feat: door tool, start-again button, battery bar; cache v8"`
