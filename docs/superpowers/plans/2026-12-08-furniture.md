# Furniture Puzzles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Conrad place, move, turn and remove furniture that the robot drives around. Unreachable floor is shaded, and a trapped robot asks for help.

**Architecture:** A new `grid.js` turns the house plus furniture into a 3-unit grid of "robot centre fits here" cells. It explores that grid from the robot (Dijkstra) and gives routes (A*, then line-of-sight straightening). `path.js` is rewritten to plan the edge lap (contour of the reachable room floor) and the zigzag (lanes split around obstacles) on that grid. `robot.js` plans every leg through a `world` object (`{furniture, grid, version}`) and gains the blocked-room and help states. The pure placement rules and confetti slide-off go in `furniture.js`. `main.js` and `render.js` add the tray, dragging, stripes, bubble and speech.

**Tech Stack:** Plain ES modules, Canvas 2D, Web Audio, Web Speech API, `node --test` (Node 24).

**Spec:** `docs/superpowers/specs/2026-12-08-furniture-design.md` (builds on `2026-12-08-robot-vacuum-design.md`)

## Global Constraints

- No build step, no dependencies. Plain ES modules served as static files; must run in iPad Safari (iOS 15+) offline.
- Never call `ctx.roundRect` (Safari 16+). The browser-safety test enforces this in `render.js`.
- Furniture pieces (map units): Sofa 🛋️ 52×22, Table 🍽️ 40×26, Chair 🪑 16×16, Toy box 🧸 26×18, Plant 🪴 16×16.
- Exact help copy: **"No route to destination. Please help"** (bubble and speech).
- Furniture can be changed only when the robot is docked, paused or in the help state, and only with the 🛋️ tool active.
- Blocking doorways and sealing areas is allowed. Refused drops are: outside the floor or into a wall, overlapping a piece, overlapping the robot, or covering the dock.
- Routing runs only when something changes or the robot plans a leg, never every frame.
- `LANE` stays 15, `ROBOT_R` 9, `PICKUP_R` 12, `SPEED` 60.
- Tray buttons are touch targets of at least 64 pt.
- Bump `CACHE` in `sw.js` to `'vacuum-v5'`. List every new js file in `FILES`.
- All existing behaviour stays the same: edge lap then zigzag, play/pause, Return to charge, room picking, celebration. Existing tests are re-expressed only where they named functions this plan removes.

## Builder calls made in this plan (from "Left to the builder")

- `CELL = 3`, 8-connected moves. A diagonal move is allowed only when both orthogonal neighbours are open, so it never cuts a corner. Paths are straightened by greedy line-of-sight, and line of sight is checked against the exact free-space test every 0.5 units.
- Free space for the robot's centre is:
  - every room rect inset by `ROBOT_R`,
  - plus a corridor per door: `|along| ≤ half − ROBOT_R` and `|across| ≤ ROBOT_R`,
  - minus every point closer than `ROBOT_R` to a furniture rect.
  - Doors are the only gaps between rooms.
- A piece of confetti is reachable if a reachable cell **in its room** has its centre within `PICKUP_R − 0.5` of it. Tidying drives to that cell, so "reachable" and "gets collected" are the same test.
- **Confetti `EDGE` goes from 2 to 4.** With 3-unit cells, a piece 2 units from a room corner can be 12.7 units from the nearest open cell centre, which is past `PICKUP_R`. At 4 it is at most 11.3, so with no furniture every piece is reachable. The base spec's "2 units inside" becomes 4.
- The edge lap follows the **outer** contour of the reachable floor in the room. That includes going round pieces that touch walls. Free-standing pieces inside the room are covered by the split zigzag lanes.
- Unreachable picked rooms stay in the queue, marked `robot.blocked` (⛔ badge). After the reachable rooms are done, the robot docks with them still picked, so ▶ tries them again once a route is open.
- Refused drops from the tray shrink away with a boop. Refused moves glide back to where the piece was over 0.2 s. A refused turn gives a boop and a 0.3 s wiggle.
- A dragged piece is centred on the finger. Dropping it with its centre off the floor (`roomAt` is null) or with the finger over the toolbar removes it.
- Speech uses `speechSynthesis` at rate 0.95, primed by a silent utterance on the first touch. Without speech it is bubble plus sound only.

## Review Focus

1. **Confetti right next to furniture or in a corner.** Every piece reported reachable must actually be collected, and nothing unreachable gets chased forever. Pinned in Task 1 and Task 5.
2. **Robot paused inside a doorway or right against a piece, then furniture placed nearby.** `explore` must find a start cell from a position that is not a cell centre. A boxed-in robot goes straight to help without moving or crashing. Pinned in Task 2 and Task 6.
3. **Resume after a pause with no furniture change** must not re-plan: the path stays identical. **Resume after a change** must not redo the edge lap. Pinned in Task 6.
4. **Removing the blocking piece after help.** ▶ must recover and finish: clean the room, then dock. Pinned in Task 6.
5. **Cost on an iPad.** `createWorld` plus `explore` plus `shadeMask` must stay well under a frame budget after each change. Pinned in Task 2: under 150 ms in node.

---

### Task 1: Free-space grid and reachable confetti

**Files:**
- Create: `js/grid.js`
- Modify: `js/confetti.js` (`EDGE` 2 → 4)
- Test: `tests/grid.test.js`, `tests/confetti.test.js` (the two "2 units inside" assertions become 4)

**Interfaces:**
- Produces:
  - `CELL = 3`
  - `rectDistance(x, y, rect) → number` (0 inside the rect)
  - `isFree(x, y, furniture = []) → boolean`
  - `createWorld(furniture = []) → { furniture, grid, version }`, with `version` starting at 0
  - `setFurniture(world, furniture) → void`: replaces the list, rebuilds the grid, `version++`
  - `grid = { cols, rows, open: Uint8Array, room: Int8Array /* ROOMS index of roomAt(centre), -1 none */, furniture }`
    - Grid origin is `MAP_BOUNDS.x/y`, `cols = ceil(w / CELL)`, centre of cell `(c, r)` is `origin + (c + 0.5) * CELL`.
  - `cellOf(grid, x, y) → index | -1`
  - `cellCenter(grid, i) → {x, y}`
  - `explore(grid, x, y) → { start, dist: Float64Array, prev: Int32Array }`
    - Dijkstra over open cells, 8-connected, costs 1 and √2, no corner cutting.
    - `start` is the open cell nearest (x, y) within 2 cells that has a clear line to (x, y) (Task 2's `lineOfSight`; use a private version here if Task 2's isn't there yet).
    - With no start cell, every `dist` is `Infinity`.
  - `reachable(ex, i) → boolean`
  - `pickupCell(grid, ex, piece) → index | -1`: the reachable cell with `grid.room` equal to the piece's room and centre within `PICKUP_R − 0.5` of the piece, choosing the smallest `ex.dist`

- [ ] **Step 1: Write failing tests** in `tests/grid.test.js`:
  - `isFree is true at a room's inset corner and false closer to the wall`: `isFree(r.x+9, r.y+9)` is true and `isFree(r.x+8, r.y+9)` is false for conrad.
  - `isFree lets the centre through a door only inside its corridor`: conrad–hallway door (435, 700): `isFree(435, 700)` is true, `isFree(435, 700 + 15 − 9 + 1)` is false, and `isFree(435, 600)` (wall, no door) is false.
  - `furniture blocks the robot's centre within ROBOT_R of it`: with `{x:490,y:690,w:16,h:16}` (pass rects for this test), `isFree(490−9.5, 698, f)` is false, `isFree(490−9, 698, f)` is true, `isFree(498, 698, f)` is false.
  - `with no furniture every room is reachable from the dock`: `explore(createWorld().grid, DOCK.x, DOCK.y)` reaches at least one cell in every room.
  - `with no furniture every sprinkled piece has a pickup cell`: 400 seeded sprinkles at random points in random rooms (and 40 aimed at room corners); `pickupCell(...) >= 0` for every piece.
  - `a chair in a doorway cuts the room off`: a world whose furniture is a rect covering the conrad–hallway door corridor (427–443 × 692–708). Exploring from the dock reaches no conrad cell; guest is still reached.
  - `setFurniture bumps the version and rebuilds the grid`.
- Furniture objects in the grid are whatever `furniture.js` makes. For Tasks 1–2, `isFree` reads each item through `pieceRect` if it has `kind`, or uses it directly as a rect if it has `w`. Task 3 makes all furniture go through `pieceRect`.
- Update the two confetti tests' `+ 2`/`- 2` bounds and the test name to 4.

- [ ] **Step 2: Run** `node --test tests/grid.test.js tests/confetti.test.js`. Expected: the grid tests fail with "Cannot find module", and the confetti tests fail on the bounds.

- [ ] **Step 3: Implement** `js/grid.js` (everything listed under Produces above, except Task 2's functions) and set `EDGE = 4` in `js/confetti.js`. Use a binary heap for Dijkstra; the grid is about 177 × 239 cells.

- [ ] **Step 4: Run** `node --test`. Expected: everything passes.

- [ ] **Step 5: Commit**: `git add js/grid.js js/confetti.js tests/grid.test.js tests/confetti.test.js` and `git commit -m "feat: free-space grid for the robot, reachable confetti"`

### Task 2: Routes, joins and shading

**Files:**
- Modify: `js/grid.js`
- Modify: `tests/helpers.js`: `pathIsLegal(points, furniture = [])` also fails when any 1-unit sample is closer than `ROBOT_R − 1` to a furniture rect. It computes the distance itself; it must not import `grid.js`.
- Test: `tests/grid.test.js`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `lineOfSight(grid, a, b) → boolean`: `isFree` on every 0.5-unit sample, with `grid.furniture`.
  - `findPath(grid, fromCell, toCell) → number[] | null`: A* with the octile heuristic and the same move rules as `explore`.
  - `connect(grid, points) → points`: for every consecutive pair without line of sight, inserts the straightened `findPath` between their cells. Points keep their extra fields.
  - `routeTo(grid, ex, from, goalCell) → waypoint[] | null`
    - Backtracks `ex.prev` from `goalCell` and straightens greedily from `from`: from the anchor, jump to the farthest later point in line of sight.
    - Ends exactly at the goal cell centre.
    - Every waypoint carries `roomId` (from `grid.room`).
    - `null` if the goal is unreachable; `[]` if `from` is already at the goal centre.
  - `shadeMask(grid, ex) → Uint8Array`, where 1 means the cell centre is:
    - in a room (`grid.room >= 0`), at least `EDGE` (4) inside it,
    - not inside furniture,
    - and not within `PICKUP_R − 0.5` of any reachable cell of the same room.

- [ ] **Step 1: Write failing tests**:
  - `routeTo from the dock to every room never crosses a wall`: for each room, goal = nearest reachable cell in that room. `pathIsLegal([DOCK, ...route])` is null, and the last `roomId` is the room.
  - `routes go round furniture`: a sofa-sized rect in the middle of dining between the dock and the kitchen door. Route dock → kitchen: `pathIsLegal([DOCK, ...route], [rect])` is null.
  - `lineOfSight is false through a wall and true across open floor`.
  - `connect leaves visible pairs alone and detours round a blocked pair`: two points either side of a rect in conrad. The result starts and ends at them and passes `pathIsLegal(..., [rect])`.
  - `explore from inside a doorway finds a start cell`: `explore(grid, 435, 700)` has `start >= 0`.
  - `a robot boxed in by furniture reaches nothing`: four rects surrounding a free point with gaps narrower than the robot. `explore` from that point reaches only cells within 6 units of it, and no other room.
  - `shadeMask is empty with no furniture`.
  - `shadeMask covers a sealed room and nothing else`: with the conrad door blocked, mask cells are all conrad cells and cover at least 90% of conrad's cells that are ≥ 4 inside the walls.
  - `building the world, exploring and shading takes under 150 ms`: with 6 pieces placed.

- [ ] **Step 2: Run** `node --test tests/grid.test.js`. Expected: the new tests fail (functions not exported).

- [ ] **Step 3: Implement** the Produces list in `js/grid.js` and extend `pathIsLegal` in `tests/helpers.js`.

- [ ] **Step 4: Run** `node --test`. Expected: all pass.

- [ ] **Step 5: Commit**: `git commit -m "feat: grid routes, line-of-sight joins and unreachable-floor mask"`

### Task 3: Furniture pieces and placement rules

**Files:**
- Create: `js/furniture.js`
- Modify: `js/grid.js`: furniture is always read through `pieceRect`, and the Task 1 rect fallback is removed.
- Test: `tests/furniture.test.js`, plus existing grid tests updated to build real pieces with `createPiece`

**Interfaces:**
- Consumes: `rectDistance` (grid.js), `roomAt`, `doorBetween`, `DOCK`, `ROBOT_R`, `ROOMS` (map.js).
- Produces:
  - `PIECES = { sofa:{w:52,h:22,icon:'🛋️',color}, table:{w:40,h:26,icon:'🍽️',color}, chair:{w:16,h:16,icon:'🪑',color}, toybox:{w:26,h:18,icon:'🧸',color}, plant:{w:16,h:16,icon:'🪴',color} }`, with warm wood/fabric colours.
  - `createPiece(kind, x, y) → { id, kind, x, y, turned: false }`, where `id` comes from a module counter.
  - `pieceRect(p) → {x, y, w, h}`: centred on (p.x, p.y), with w and h swapped when `turned`.
  - `turned(p) → piece`: a copy with `turned` flipped.
  - `canPlace(piece, furniture, robot) → null | 'floor' | 'overlap' | 'robot' | 'dock'`, checked in that order, ignoring the item with the same `id` in `furniture`:
    - `'floor'`:
      - Rect samples every 2 units, edges inset by 0.01, are not all in some room.
      - Or two neighbouring samples are in different rooms without being inside a door between them. Both samples must be within `half − 1` of the door centre along the wall.
    - `'overlap'`: positive-area intersection with another piece. Touching is fine.
    - `'robot'`: `rectDistance(robot) < ROBOT_R`.
    - `'dock'`: `rectDistance(DOCK) < ROBOT_R + 2`.
  - `slideOff(pieces, furniture, from = 0) → void`, for confetti `pieces[from..]`:
    - Applies to any piece inside a furniture rect inflated by 1.
    - Moves it to the nearest candidate point 2 units outside that rect, checking the 4 side projections and then the 4 corners by distance.
    - A candidate must be: in the piece's own room (`roomAt(...).id === p.roomId`), at least 4 inside that room, and not inside any furniture inflated by 1.
    - If none qualifies, spiral-search in 2-unit steps up to 60 units under the same rules, and delete the piece if that also fails.

- [ ] **Step 1: Write failing tests**:
  - `pieces have the sizes from the design`.
  - `turning swaps width and height`.
  - `a piece on open floor is allowed`: a chair in the middle of guest, with the robot at the dock, gives null.
  - `a piece sticking outside the floor is refused`: a chair centred at (275, 400) has its left half outside master, so 'floor'.
  - `a piece across a wall is refused`: a sofa centred at (432, 420) across the master/office wall away from the door gives 'floor'.
  - `a piece across a doorway is allowed`: a chair at (435, 700) gives null.
  - `overlapping another piece is refused; touching is fine`.
  - `a piece on the robot is refused`: robot at (500, 700) and a chair at (505, 700) gives 'robot'.
  - `a piece covering the dock is refused`: robot elsewhere and a chair at (DOCK.x, DOCK.y + 6) gives 'dock'.
  - `turning into a wall is refused`: a sofa along conrad's top wall, then `canPlace(turned(sofa))` gives 'floor'.
  - `confetti under a dropped piece slides off, stays in its room, and stays reachable`: fill conrad, place a table in conrad's middle, `slideOff`. No piece is inside the rect, every roomId is unchanged, and every piece has a `pickupCell` in a world with that table.
  - `confetti between a piece and the wall stays in its own room` (the piece pushed against a shared wall).

- [ ] **Step 2: Run** `node --test tests/furniture.test.js`. Expected: fails, module not found.

- [ ] **Step 3: Implement** `js/furniture.js`. Switch `grid.js` to `pieceRect`, and change the grid tests to use `createPiece`, choosing kinds and turns that reproduce the same rects. The doorway blocker becomes a chair at (435, 700).

- [ ] **Step 4: Run** `node --test`. Expected: all pass.

- [ ] **Step 5: Commit**: `git commit -m "feat: furniture pieces, placement rules and confetti slide-off"`

### Task 4: Edge lap and zigzag on the grid

**Files:**
- Modify: `js/path.js`: **add** `edgeLap` and `coverLanes`. Keep the old exports until Task 5.
- Test: `tests/path.test.js`

**Interfaces:**
- Consumes: Task 1–3 grid functions.
- Produces:
  - `edgeLap(grid, ex, roomId, from) → {x, y}[]`
    - Region: the reachable cells with `grid.room` equal to the room, in the connected part nearest `from` by straight distance.
    - Trace its outer boundary with Moore-neighbour tracing (Jacob's stopping criterion).
    - Rotate the result so it starts at the boundary cell nearest `from`, and repeat that cell at the end.
    - Drop the middle points of straight runs, then pass the result through `connect`.
    - Returns `[]` when the room has no reachable cell.
  - `coverLanes(grid, ex, roomId, from, cleaned = null) → {x, y}[]`
    - Lanes run along the room's longer side, with lane coordinates `lanePositions(inset start, inset end)` as today.
    - Each lane uses the grid row (or column) nearest that coordinate.
    - A run is a maximal stretch of consecutive reachable cells of the room in that row. Keep only runs containing at least one cell that `cleaned` does not mark (Uint8Array by cell; null means none cleaned).
    - Lane order starts at the inset corner nearest `from`. Directions alternate per lane, and the runs within a lane follow the travel direction.
    - Each run contributes its two end-cell centres. The whole list goes through `connect`.

- [ ] **Step 1: Re-express tests**, keeping `assertCovers`, `assertInsideInset` and `distToSegment`:
  - In `assertCovers`, the sample area becomes `x + 4 … x + w − 4`, because of EDGE 4.
  - `edge lap goes round all four inset corners of every empty room, starting and ending nearest the robot`:
    - Each inset corner is within 3 units of some lap point.
    - `pts[0]` equals `pts.at(-1)`.
    - `pts[0]` is within 3 of the corner nearest `from` (conrad, `from` = the bottom-right outside corner).
  - `edge lap and lanes stay inside the room, away from the walls`: `assertInsideInset` with a 1.5 tolerance.
  - `lanes are no more than LANE + CELL apart` (conrad).
  - `lanes cover every empty room`: `assertCovers` over `[...edgeLap, ...coverLanes]` for every room.
  - `lanes start at the corner nearest the robot`.
  - `lanes split round a piece in the middle of the room and never touch it`:
    - Table in conrad's middle.
    - `pathIsLegal(lanes, [rect])` is null.
    - Coverage holds for every sample point at least `ROBOT_R + 4` from the table.
  - `the edge lap goes round a piece pushed against a wall`: sofa against conrad's top wall. The lap passes within 3 units of the point `ROBOT_R` below the sofa's bottom-centre, and `pathIsLegal(lap, [rect])` is null.
  - `lanes skip floor already cleaned`: mark every conrad cell with centre y < room middle as cleaned. No lane end-point lies more than `LANE` above the middle.
  - `a sealed room has no lap and no lanes`.
  - Keep the old `zigzag`, `edgeLoop` and `travelPath` tests for now (Task 5 removes them).

- [ ] **Step 2: Run** `node --test tests/path.test.js`. Expected: the new tests fail (not exported).

- [ ] **Step 3: Implement** `edgeLap` and `coverLanes` in `js/path.js`.

- [ ] **Step 4: Run** `node --test`. Expected: all pass.

- [ ] **Step 5: Commit**: `git commit -m "feat: grid edge lap and lanes that split round furniture"`

### Task 5: Robot drives on the grid (no-furniture behaviour unchanged)

**Files:**
- Modify: `js/robot.js`, `js/path.js` (delete `zigzag`, `edgeLoop`, `roomRoute`, `travelPath`, `DOOR_STEP`)
- Test: `tests/robot.test.js`, `tests/path.test.js` (delete the old-function tests)

**Interfaces:**
- Consumes: `createWorld`, `explore`, `routeTo`, `pickupCell`, `cellOf`, `CELL` (grid.js); `edgeLap`, `coverLanes` (path.js).
- Produces:
  - `world` parameter, last and optional, on `startCleaning(robot, pieces, world)`, `returnToCharge(robot, world)`, `togglePause(robot, pieces, world)` and `stepRobot(robot, pieces, dt, world)`.
    - Default: one lazily created module-level `createWorld()`.
  - `startCleaning` and `returnToCharge` now return an events array.
  - New robot fields:
    - `cleaned: Uint8Array | null`: by grid cell. It is reset when a run starts from the dock.
    - `edgeDone: Set<roomId>`
    - `planWorld`, `planVersion`: the world and version the current waypoints were planned on.
  - Planning:
    - Each leg calls `explore` once from the robot.
    - Travel goes to the room's reachable cell with the smallest `dist`, through `routeTo`.
    - On arrival the waypoints are the route to the first lap point, then the lap, then `coverLanes(..., cleaned)`, all through `connect`. The lap's last waypoint carries `mark: 'edge'`; when `stepRobot` passes it, it adds the room to `edgeDone`.
    - Tidying goes to the `pickupCell` of the nearest reachable piece in the room (straight-line nearest). Unreachable pieces are ignored.
    - Returning routes to `cellOf(DOCK)`, then the exact dock point.
  - While cleaning or tidying, every step marks in `cleaned` the cells of `robot.current` within `ROBOT_R` of the robot.

- [ ] **Step 1: Re-express the robot tests that used removed functions; add the cleaned-floor test**:
  - `in each room it goes round the edges first, then zigzags`: record positions while `state === 'cleaning'` in conrad. Each of the 4 inset corners is visited (within 3 units) before the robot first comes within 3 units of the room centre.
  - `confetti dropped where the robot already cleaned is still picked up`: sprinkle at conrad's inset corner nearest the conrad–hallway door, `{x: r.x + r.w − ... }` computed from the room rect, instead of `zigzag(...)[0]`.
  - `the robot remembers the floor it cleaned`: after conrad is done, at least 90% of conrad's reachable cells are marked in `robot.cleaned`.
  - Every `assertNoWallCrossing` stays. All the other robot tests stay unchanged and must pass, including "15 to 30 seconds".
  - Delete the path tests for `zigzag`, `edgeLoop`, `roomRoute` and `travelPath`.

- [ ] **Step 2: Run** `node --test`. Expected: the re-expressed tests fail (the robot still uses the old planner, so `cleaned` is undefined).

- [ ] **Step 3: Implement** the grid planning in `js/robot.js` and delete the old path functions.

- [ ] **Step 4: Run** `node --test`. Expected: all pass. If "15 to 30 seconds" drifts out of range, find out why before touching the bounds. Ledger any change.

- [ ] **Step 5: Commit**: `git commit -m "feat: robot plans its routes, edge lap and lanes on the grid"`

### Task 6: Blocked rooms, help state and re-planning

**Files:**
- Modify: `js/robot.js`
- Test: `tests/robot.test.js`

**Interfaces:**
- Consumes: Task 5.
- Produces:
  - New robot fields: `help: boolean`, `blocked: Set<roomId>`.
  - `canEditFurniture(robot) → state === 'docked' || paused || help`.
  - `pressPlay(robot, pieces, world) → events`:
    - In help: clear help and plan the next leg.
    - Busy and not paused: pause.
    - Paused: resume.
    - Docked: `startCleaning`.
  - `togglePause` resume re-plans the current leg only if `world !== robot.planWorld || world.version !== robot.planVersion`. Otherwise it keeps the waypoints untouched.
    - Re-planning a room skips the lap if the room is in `edgeDone`, and passes `cleaned` to `coverLanes`.
  - Next-leg rule, used on start, room done, resume from help and re-plan of a travel leg:
    - The next room is the first queue room that has a reachable cell. Unreachable queue rooms stay in the queue and go into `blocked`, which is recomputed at each plan.
    - If no such room: if the dock is reachable, return to charge; otherwise enter help.
  - `startCleaning` with nothing picked queues only rooms that have at least one piece with a `pickupCell`.
    - If none, but there is confetti somewhere: enter help.
    - If no confetti at all: do nothing (existing test).
    - If something is picked but none of it is reachable: enter help.
  - `returnToCharge` with the dock unreachable: enter help immediately.
  - Entering help:
    - sets `help = true` and `paused = false`, and clears the waypoints;
    - the current room goes back to the head of the queue;
    - emits `{type: 'help'}`;
    - `state` keeps its value (`'docked'` when at the dock).
    - `stepRobot` does nothing while `help`.

- [ ] **Step 1: Write failing tests**, using `createWorld` and `setFurniture` with `createPiece`; the doorway blocker is a chair at (435, 700):
  - `a picked room behind a blocked door is skipped and badged, the rest is cleaned`:
    - conrad and guest are picked and filled, and the conrad door is blocked.
    - Guest is emptied and conrad confetti is untouched.
    - `robot.blocked.has('conrad')`, and `pickedOrder` is `['conrad']` after docking.
    - Positions are legal against the furniture.
  - `pressing play with only unreachable rooms picked asks for help from the dock`: the events contain help, `robot.help` is true, and 100 steps don't move it.
  - `a trapped robot cleans what it can reach, then asks for help`:
    - Pause in conrad, add the chair, resume.
    - Conrad is emptied, then the help event fires, with the robot still in conrad.
  - `removing the blocker after help lets play carry on home`: then `pressPlay` again with an empty world leads to docked.
  - `return to charge while trapped asks for help straight away`.
  - `confetti the robot cannot reach is left alone and it still docks`:
    - Two sofas and a toy box box off conrad's bottom-right corner, then confetti is sprinkled there.
    - After a run of conrad, those pieces remain, the rest of conrad is empty, and the robot is docked (no help).
  - `clean with nothing picked goes only to rooms whose confetti it can reach`: confetti in sealed conrad and in guest gives only guest roomDone.
  - `clean with nothing picked and only unreachable confetti asks for help`.
  - `resuming with no furniture change keeps the same route`: the waypoints after resume deep-equal those before pause.
  - `resuming after a change re-plans without redoing the edge lap`:
    - Pause in conrad after `edgeDone.has('conrad')`.
    - Place a plant in master (any change bumps the version), then resume.
    - Time from resume to roomDone is less than the time a fresh conrad run spent cleaning, and conrad ends empty.
  - `a robot boxed in where it stands asks for help without moving`: four pieces around a paused robot in dining, then resume.
  - `furniture can be edited only when docked, paused or asking for help`.

- [ ] **Step 2: Run** `node --test tests/robot.test.js`. Expected: the new tests fail.

- [ ] **Step 3: Implement** in `js/robot.js`.

- [ ] **Step 4: Run** `node --test`. Expected: all pass.

- [ ] **Step 5: Commit**: `git commit -m "feat: skip blocked rooms, ask for help when trapped, re-plan after furniture moves"`

### Task 7: Drawing furniture, stripes, badge and help bubble; new sounds

**Files:**
- Modify: `js/render.js`, `js/sound.js`
- Test: `tests/browser-safety.test.js` (the existing roundRect check covers the new code)

**Interfaces:**
- Consumes: `PIECES`, `pieceRect` (furniture.js); `CELL`, `cellCenter` (grid.js).
- Produces:
  - `render.js`:
    - `createShade(doc = document) → canvas`, the same size as the trail.
    - `paintShade(shade, grid, mask)`:
      - clears;
      - fills mask cells (CELL × TRAIL_RES squares);
      - then, with `destination-in`, keeps grey (`rgba(90,100,120,.35)`) 45° stripes, 3 units wide every 8 units.
    - `drawFrame` state gains:
      - `furniture`;
      - `held: { piece, ok } | null`: the dragged piece at 0.8 alpha, red outline when `ok` is false;
      - `shade`: drawn after the trail, before the labels;
      - `wiggle: { id, t } | null`: ±3° rotation for 0.3 s;
      - `blocked` (Set).
    - The robot's `help` flag draws the bubble.
  - Furniture look:
    - a rounded block built with `arcTo` (radius 4), in its kind's colour;
    - a 2-unit darker shadow offset down-right;
    - its icon centred at 13 px.
    - Draw it after the confetti and before the badges.
  - Badges: rooms in `blocked` draw a small ⛔ (10 px) at badge x + 12.
  - Help bubble:
    - white rounded box above the robot with a tail, bold 10 px, text **"No route to destination. Please help"** on two lines (split after "destination.");
    - clamped inside `MAP_BOUNDS`.
  - `sound.js`:
    - `playBoop()`: low two-note down.
    - `playUhOh()`: two notes, the second lower.
    - `speakHelp()`: `speechSynthesis` with the exact copy, rate 0.95, and `cancel()` before speaking. A no-op if speech is missing.
    - `unlockAudio` also primes speech once with an empty utterance.

- [ ] **Step 1: Write a failing test** in `tests/browser-safety.test.js`: `speaking for help is safe where speech is missing`. With `globalThis.window = {}` and no `speechSynthesis`, the imported `speakHelp()` does not throw.

- [ ] **Step 2: Run** `node --test tests/browser-safety.test.js`. Expected: fails, `speakHelp` is not exported.

- [ ] **Step 3: Implement** the render and sound changes.

- [ ] **Step 4: Run** `node --test`. Expected: all pass, and the roundRect test is still green.

- [ ] **Step 5: Commit**: `git commit -m "feat: draw furniture, unreachable stripes, blocked badge and help bubble"`

### Task 8: Furniture tool, tray, dragging and wiring; release

**Files:**
- Modify: `index.html` (🛋️ button `#tool-furniture` between 👆 and the gap; tray `#tray` above `#bar`, hidden unless 🛋️ is active, five 72 px buttons `data-kind`; `.pulse` keyframe animation on `#clean`), `js/main.js`, `sw.js` (`'vacuum-v5'`, add `js/grid.js`, `js/furniture.js`)
- Test: `tests/sw.test.js` (already enforces the file list), browser check

**Interfaces:**
- Consumes: everything above. `pressPlay` replaces the ▶ handler's own branching. The ▶ icon shows ▶️ when `robot.help`.
- `main.js` behaviour:
  - Holds `world = createWorld()`. Every furniture change goes through `setFurniture(world, list)`, then `slideOff(pieces, list)`, then `refreshShade()`.
  - `refreshShade()` runs `paintShade(shade, world.grid, shadeMask(world.grid, explore(world.grid, robot.x, robot.y)))`. It is called on:
    - furniture change;
    - the `docked` event;
    - pause;
    - the `help` event;
    - each ▶ press.
  - Sprinkles: `slideOff(pieces, world.furniture, before)` after each `sprinkle`.
  - In 🛋️ mode a canvas pointerdown on a piece (topmost hit):
    - If `!canEditFurniture(robot)`: add `.pulse` to ▶ (removed on `animationend`) and stop.
    - Otherwise grab it. Under 6 px of movement before pointerup means a tap, which turns the piece:
      - `canPlace(turned(p), ...)`: apply, or boop and wiggle.
    - A drag drops at the finger: removed if off the floor or over the toolbar; placed if `canPlace` is null; otherwise boop and glide back.
  - Tray pointerdown on a `data-kind` button (only when `canEditFurniture`, otherwise pulse):
    - creates a held piece following the finger;
    - pointer capture on the button;
    - the drop rule is the same as a drag, except a refusal shrinks the piece away.
  - With 🎉 or 👆 active, furniture is ignored for touches: a sprinkle slides off it, and a tap picks the room under it.
  - Events: `help` triggers `playUhOh()` and `speakHelp()`; a `pressPlay` that returns help does the same.
- [ ] **Step 1: Write the failing check**: bump nothing yet and run `node --test tests/sw.test.js`. Expected: FAIL, "sw.js does not cache js/furniture.js" (and grid.js).
- [ ] **Step 2: Implement** `index.html`, `main.js` and `sw.js` as above.
- [ ] **Step 3: Run** `node --test`. Expected: all pass.
- [ ] **Step 4: Browser check** (preview "robot-vacuum", 768×1024; unregister the service worker and clear caches first), checking that:
  1. The 🛋️ tray opens, and a sofa can be dragged into dining.
  2. A tap turns it, and turning into a wall boops.
  3. Dragging a piece onto the toolbar removes it.
  4. A chair in conrad's door shades conrad with stripes. Picking conrad and guest leaves ⛔ on conrad and the robot cleans guest and docks.
  5. Pausing the robot in conrad and blocking the door shows the bubble and help after conrad is cleaned. Removing the chair and pressing ▶ takes it home.
  6. Furniture can't be dragged while the robot moves, and ⏸ pulses.
  7. The console shows no errors.
  8. Take a screenshot as proof.
- [ ] **Step 5: Commit**: `git commit -m "feat: furniture tool with tray, drag, turn and remove; cache v5"`
