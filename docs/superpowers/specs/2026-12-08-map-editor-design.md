# Map editor — design

## Why
Claude keeps placing walls and doorways slightly wrong when reading the floor plan from a screenshot.
A one-off editor lets the parent fix the walls by eye, tracing over the real floor plan, and hand
the result back to Claude, who updates `js/map.js` so every device gets the corrected map.

## Goals
- A grown-up-only page, `editor.html`, opened on the PC (mouse). Not linked from the game, not in `sw.js`.
- Shows the current map (rooms in their colours, doorway gaps, the dock) at the same scale as the game.
- Drag a room edge to move that wall. Every room edge lying on the same line and touching it moves
  with it, so shared walls stay joined (no gaps, no overlaps).
- Drag a doorway's middle to slide it along its wall; drag either end to widen or narrow it.
- Drag the dock.
- Load a floor-plan picture behind the map: picture mode drags it, the mouse wheel scales it, and a slider sets how see-through it is.
- **Copy map** puts the new `ROOMS`, `DOORS` and `DOCK` on the clipboard as `js/map.js` lines; the parent pastes them into chat.
- Edits survive a page refresh (saved in the browser); **Reset** goes back to the game's map.

## Non-goals
- Adding, deleting or renaming rooms; L-shaped or slanted walls; adding or deleting doorways.
- Saving into the game directly, or editing on the iPad.
- Any change to the game's behaviour. After the paste, Claude updates `map.js` and runs the tests.

## Anti-goals
- Never ships to Conrad's game or the offline cache.
- Never produces a map the game can't use without warning about it.

## Approaches considered
- **A — separate editor page on the PC (chosen).** Mouse precision, tracing over the real picture, and the editor code stays out of the game.
- B — hidden editor inside the game on the iPad. Fiddly on touch, awkward to get the result back, and it ships editor code to the child.
- C — typing numbers. Cheapest, but it's the same guesswork as now.

## How it works
- `js/editor-model.js` holds plain logic with no DOM, so it can be tested with `node --test`:
  - `linkedEdges(rooms, roomId, side)` finds the edges that move together.
  - `moveEdge` snaps to whole units, keeps each room at least 30 wide and tall, and carries along doorways sitting on that wall.
  - `moveDoor` / `resizeDoor` keep a door inside the stretch of wall its two rooms share, with `half` ≥ 12 so the robot (radius 9) still fits.
  - `problems(rooms, doors, dock)` lists warnings shown on the page:
    - rooms overlapping;
    - a doorway no longer on a wall shared by its two rooms;
    - the dock not inside dining.
  - `exportText(rooms, doors, dock)` writes lines in `map.js`'s own `room(...)` / `door(...)` format.
- `editor.html` + `js/editor.js` handle drawing on a canvas and mouse handling.
  - The pointer changes over draggable things (↔ / ↕ on walls, a move cursor on doors and the dock).
  - A warnings list sits beside the map.
- The editor reads its starting map from `js/map.js`, so it always starts from what the game has.

## Left to the builder
Hit-test distances, colours of handles, page layout, the localStorage key.
