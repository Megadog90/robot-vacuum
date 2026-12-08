# Furniture Puzzles — Design

Date: 2026-12-08
Builds on: `2026-12-08-robot-vacuum-design.md` (the base game; read it first).

## Intent

Conrad wants to **build puzzles and obstacles for the robot**: put furniture on the floor and
watch the robot find its way around it. The fun is the robot coping with whatever he builds,
or clearly showing where it can't go.

## Goals

- A furniture tool: chunky pieces he drags onto the floor, moves, turns and takes away.
- Furniture can be moved only while the robot is **docked or paused** (parent's rule).
- The robot drives around furniture everywhere: travelling between rooms, during its edge
  lap and zigzag, and when going back for missed confetti.
- It still picks up every piece of confetti it can physically reach in the rooms it was sent to.
- **Spots it cannot reach are shaded** so it's obvious there's no route there (parent's rule).
  It does not try to clean them.
- **If the robot itself is trapped**, it cleans everything it can reach, then stops and
  says "No route to destination. Please help" (parent's wording).

## Non-goals

- Saving furniture layouts between visits (a reload starts with an empty house).
- Furniture with real-world sizes or a photo-real look.
- The robot pushing furniture, or going under it.

## Anti-goals (failure even if it works)

- The robot drives through furniture or a wall, ever.
- The robot leaves reachable confetti in a picked room.
- The robot freezes or wanders forever without explaining itself.
- Placing furniture is fiddly for small fingers.
- Confetti that sits on top of furniture where nothing can reach it.

## Constraints

- Same platform as the base game: plain ES modules + Canvas, no build, iPad Safari, offline.
- Must stay smooth on an iPad: route finding happens when something changes, not every frame.
- Existing behaviour stays: edge lap then zigzag, play/pause, Return to charge, room picking,
  celebration. All existing tests keep passing (some may need re-expressing for the grid).

## Approaches considered

- **A. Fine grid (chosen by the parent).** The house becomes a grid of ~3-unit squares. A
  square is open if the robot's body (radius `ROBOT_R` = 9) fits there without touching a wall
  or furniture. Flood fill from the robot finds what it can reach; A* finds routes, which are
  then straightened; coverage lanes are split around furniture. Handles any arrangement, and
  shading comes for free.
- B. Detour around corners: keeps straight-line driving, adds detours around inflated furniture
  corners. Cleaner lines, but touching pieces and narrow gaps get fragile and detecting sealed
  areas is hard. Rejected.
- C. Snap-to-tiles: furniture snaps to robot-sized tiles. Simplest, but blockier movement,
  tiles don't fit the real room sizes, and trail gaps. Rejected.

## What was decided

### The furniture tool
- A fifth toolbar button **🛋️ Furniture**, next to 🎉 and 👆. Toolbar: 🎉 👆 🛋️ — 🔌 ▶.
- Choosing it shows a **tray** of five pieces along the top of the toolbar area, as big buttons:

  | Piece | Icon | Size (map units) |
  |---|---|---|
  | Sofa | 🛋️ | 52 × 22 |
  | Table | 🍽️ (drawn as a wooden table) | 40 × 26 |
  | Chair | 🪑 | 16 × 16 |
  | Toy box | 🧸 | 26 × 18 |
  | Plant | 🪴 | 16 × 16 |

  For scale: the robot is 18 across and Conrad's room is 143 × 130.
- **Place:** drag a piece from the tray onto the floor. Any number of each.
- **Move:** drag a placed piece.
- **Turn:** tap a placed piece to turn it 90°.
- **Remove:** drag it back onto the toolbar or off the map.
- A drop is **refused** (the piece slides back to where it came from, with a soft "boop") if
  it would: stick outside the floor or into a wall, overlap another piece, overlap the robot,
  or cover the dock. Blocking doorways and sealing off areas is **allowed**: that is the puzzle.
- Pieces are drawn as rounded blocks in warm wood/fabric colours with their icon on top, and a
  slight shadow so they read as "on the floor".
- **While the robot is moving**, furniture can't be dragged. Touching a piece makes the ⏸
  button pulse once as a hint. The tray still opens; pieces can be placed only when docked or paused.

### Confetti and furniture
- Confetti never sits on furniture. Sprinkles that land on a piece, and confetti already on the
  floor when a piece is dropped on it, slide to the nearest open floor just outside the piece.

### Unreachable spots
- After any furniture change, and when the robot docks or pauses, the game works out which
  floor the robot can reach from where it is now.
- Floor the robot can't reach (where confetti couldn't be picked up) is **shaded with grey
  diagonal stripes**. Furniture itself is not shaded.
- The robot does not try to clean shaded floor. Confetti there stays until he opens a route.
- A picked room that is **entirely** unreachable is skipped (its badge shows a small ⛔).

### Trapped robot
- "Trapped" means: the robot cannot reach the dock from where it is.
- When it finds it's trapped it first finishes everything it can reach in its picked rooms, then
  stops in a **"needs help" state**: a speech bubble over it reading
  **"No route to destination. Please help"**, the sentence also spoken aloud (Web Speech API,
  iOS supports it after a touch), a gentle "uh-oh" sound, and the ▶ button showing ▶.
- He can then move furniture (it behaves like paused). Pressing ▶ re-plans: if the dock or
  rooms are now reachable it carries on; if not, it says the message again.
- 🔌 Return to charge while trapped: says the message straight away.

### Robot behaviour with furniture (all other behaviour unchanged)
- **Travel** between rooms: shortest route on the grid, straightened, through doorways.
- **Edge lap:** one lap round the edge of the open, reachable floor of the room, which follows
  walls and goes round furniture inside the room.
- **Zigzag:** lanes `LANE` (15) apart as today, over the reachable floor of the room; where
  furniture cuts a lane it is split, and the pieces are joined with short routes.
- **Tidying** (going back for missed confetti): drive a route to each reachable piece.
- **Resuming after a pause** in which furniture moved: re-plan from where it is. It remembers
  which floor it already cleaned in this room (the cleaned trail), so it doesn't redo it.
- The "only picks up confetti in the room it's in" rule stays.

## Settled after the builder check (my calls, overridable)

1. **Nowhere to go at all.** If ▶ is pressed (or the robot is mid-run) and *none* of the
   rooms it was sent to has any reachable floor, and it has nothing else to do, it goes into the
   same "needs help" state and says the message, even from the dock. It never silently ignores ▶.
   A picked room that is unreachable while other picked rooms are reachable is just skipped with ⛔.
2. **When trapped is detected.** Only when the robot plans: on ▶ (start or resume), when it
   finishes a room and plans the next leg, and on 🔌. Not when furniture moves (shading updates
   then; the bubble waits for the robot to try). If there is nothing reachable left to clean, it
   goes into the help state at once.
3. **Turning a piece into a bad spot** (wall, other piece, robot, dock, outside the floor):
   refused with the same "boop" and a little wiggle. No nudging.
4. **Cleaned floor is remembered.** The robot keeps a per-room record of grid cells its body
   has covered (cells within `ROBOT_R` of its path while cleaning). On resume, it re-plans only
   if furniture changed while paused; the re-plan skips the edge lap if it was already done in
   this room and covers only reachable floor not yet cleaned, then tidies as usual.
5. **Clean with nothing picked** picks only rooms that have confetti on *reachable* floor.
   If that is none but there is confetti somewhere, it is the "nowhere to go" case (1).
6. **Touching furniture** works only while 🛋️ is the active tool. With 🎉 or 👆, furniture is
   just part of the floor (sprinkles slide off it; a tap selects the room under it). In 🛋️
   mode while the robot is moving, touching a piece makes ⏸ pulse once.
7. **Confetti sliding off a piece** stays in the room it fell in (nearest open floor *in that
   room*), so it never jumps through a wall or doorway.

## Left to the builder (with my calls, overridable)

- Grid cell size ~3 units; exact value, 4- vs 8-connected moves, and the path straightening
  method (line-of-sight skipping is my suggestion). *My call:* never cut corners past furniture.
- How "reachable floor" for shading is computed (e.g. floor within `PICKUP_R` of a reachable
  robot position), and drawing the stripes efficiently (cached image, redrawn on change).
- Edge-lap contour tracing method.
- Where the tray sits exactly and how big its buttons are (≥ 64 pt touch targets).
- Speech voice and rate; fallback when speech isn't available (bubble + sound only).
- Grid representation of doorways (the door openings, with their `half` widths, are the only
  gaps between rooms).
- How existing tests are re-expressed; new tests should at least prove: no position ever inside
  furniture or crossing a wall; every reachable confetti piece in picked rooms collected;
  unreachable confetti untouched; trapped robot stops with the help state and recovers when a
  route opens; furniture refused in each refused case.
- Bump the offline cache version on release.
