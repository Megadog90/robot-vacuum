# Map Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A grown-up-only `editor.html` page for moving walls, doorways and the dock over a traced floor-plan picture, then copying the result as `js/map.js` lines.

**Architecture:** Pure, DOM-free logic in `editor/model.js`, tested with `node --test`. The canvas and mouse handling are in `editor/editor.js`, loaded by the root `editor.html`. The editor imports its starting map from `js/map.js`. The game and `sw.js` are untouched.

**Tech Stack:** plain ES modules, Canvas 2D, `node --test`. No build step and no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-08-map-editor-design.md`

## Global Constraints
- **Not part of the game:** nothing in `index.html`, `js/` or `sw.js` changes, and the game never links to the editor.
- **Why `editor/` and not `js/editor-model.js` as the spec says:** `tests/sw.test.js` requires every `js/*.js` file to be in the offline cache, and the editor must not be cached.
- **Snapping:**
  - Wall coordinates are whole map units.
  - Door ends are whole units, so a door centre may be a .5 value.
- **Minimums:**
  - Each room stays at least 30 units wide and tall (`MIN_ROOM = 30`).
  - Each door keeps `half >= 12` (`MIN_HALF = 12`; the robot radius is 9).
- **Colours:** the export uses the constant names `PINK '#f2a9a9'`, `BLUE '#9ccfee'`, `YELLOW '#f7d68a'` and `GREEN '#9edcbf'`.
- **Doors in the export:** a door with `half === 15` (DOOR_HALF) is written without its last argument.
- **Desktop only:** mouse input on a PC, so no touch handling is needed.
- **The floor plan picture:** `floorplan.*` is git-ignored and is never committed.

## Review Focus
1. **Linked walls:** dragging one wall of a long straight line (x=435 runs through hallway, guest, conrad, playroom and dining) moves the whole line and stops where any room on it would drop below 30. *Test in Task 1.*
2. **Doors carried with a wall:** a door on a moved wall moves with it and stays on the shared wall. *Test in Task 1.*
3. **Shift-drag moves only one room's edge:** this can create overlaps or a door off its wall. `problems()` must report both. *Test in Task 2.*
4. **Stale saved edits:** after `map.js` is updated, old edits saved in the browser must not load over the new map. Saved state carries `base = exportText(original)` and is dropped if it doesn't match. *Checked in the browser in Task 3.*
5. **Copying to the clipboard can fail.** The export text is always shown in a read-only textarea, so the parent can select it and copy by hand. *Checked in the browser in Task 3.*

---

### Task 1: Wall model (linked edges, edge moves, carried doors)

**Files:**
- Create: `editor/model.js`
- Test: `tests/editor-model.test.js`

**Interfaces:**
- Shared shapes:
  - Rooms are `{id, name, color, icon, rect:{x,y,w,h}}`, the same as `ROOMS`.
  - Doors are `{a, b, x, y, wall:'v'|'h', half}`, the same as `DOORS`.
  - `side` is one of `'left'|'right'|'top'|'bottom'`.
- Produces:
  - `MIN_ROOM = 30`, `MIN_HALF = 12`
  - `cloneMap(rooms, doors, dock) -> {rooms, doors, dock}`: a deep copy.
  - `edgeOf(room, side) -> {axis:'v'|'h', at:number, from:number, to:number}`
    - A left or right side gives `axis 'v'`, `at = x` or `x+w`, and the span runs from y to y+h.
    - A top or bottom side gives `axis 'h'`.
  - `linkedEdges(rooms, roomId, side) -> Array<{roomId, side}>`
    - Starting from the grabbed edge, repeatedly add any edge of any room with the same axis, |at difference| < 0.5, and a span that overlaps some edge already in the group by more than 0.
    - Touching only at an end point does not count.
  - `moveEdge(map, roomId, side, newAt, {single=false}={}) -> void`
    - Mutates `map`.
    - Rounds `newAt`, then clamps it so every room in the group (only the grabbed room when `single` is set) stays at least `MIN_ROOM` wide or tall.
    - Moves every edge in the group:
      - a left or top edge changes x/y and w/h so the opposite side stays fixed;
      - a right or bottom edge changes only w/h.
    - Every door with the same axis as the group (wall 'v' for 'v') that sits on the old line (|coordinate − old at| < 0.5) and has room `a` or `b` in the group gets that coordinate set to the new `at`.

- [ ] **Step 1: Write the failing tests**
  - Build every test map from a fresh `cloneMap(ROOMS, DOORS, DOCK)`.

```js
test('the x=435 line links hallway, guest, conrad, playroom and dining', () => {
  const ids = linkedEdges(m.rooms, 'guest', 'left').map(e => `${e.roomId}:${e.side}`).sort();
  assert.deepEqual(ids, ['conrad:left','dining:right','guest:left','hallway:right','playroom:left']);
});
test('edges that only touch at a corner are not linked', () => {
  // y=748 line: laundry bottom 283..388, hallway bottom 388..435, dining top 170..435 overlap;
  // kitchen top 98..170 meets dining top only at x=170
  const ids = linkedEdges(m.rooms, 'laundry', 'bottom').map(e => e.roomId).sort();
  assert.deepEqual(ids, ['dining', 'hallway', 'laundry']);
});
test('moving a linked wall moves every room on it and keeps far sides fixed', () => {
  moveEdge(m, 'guest', 'left', 440.4);
  assert.equal(getR(m,'guest').rect.x, 440); assert.equal(getR(m,'guest').rect.x + getR(m,'guest').rect.w, 578);
  assert.equal(getR(m,'hallway').rect.w, 52); assert.equal(getR(m,'dining').rect.w, 270);
});
test('a wall stops where a room on it would go under 30', () => {
  moveEdge(m, 'hallway', 'right', 300);           // hallway x=388 → right edge can go no lower than 418
  assert.equal(getR(m,'hallway').rect.w, 30);
});
test('doors on a moved wall move with it, others stay', () => {
  moveEdge(m, 'guest', 'left', 445);
  assert.equal(doorOf(m,'guest','hallway').x, 445); assert.equal(doorOf(m,'playroom','dining').x, 445);
  assert.equal(doorOf(m,'office','master').x, 432);
});
test('single moves only the grabbed room', () => {
  moveEdge(m, 'guest', 'left', 445, { single: true });
  assert.equal(getR(m,'guest').rect.x, 445); assert.equal(getR(m,'conrad').rect.x, 435);
});
test('cloneMap does not share objects with map.js', () => {
  moveEdge(m, 'guest', 'left', 445); assert.equal(ROOMS.find(r => r.id==='guest').rect.x, 435);
});
```
  - **Test helpers:** `getR` and `doorOf` are small helpers in the test file.

- [ ] **Step 2: Run** `node --test tests/editor-model.test.js`. Expected: FAIL (cannot find `editor/model.js`).
- [ ] **Step 3: Implement** the Task 1 interfaces in `editor/model.js`.
- [ ] **Step 4: Run** `node --test`. Expected: all pass (100 existing plus the new tests).
- [ ] **Step 5: Commit** with the message `feat: map editor wall model`.

### Task 2: Doors, dock, problems and export

**Files:**
- Modify: `editor/model.js`
- Test: `tests/editor-model.test.js`

**Interfaces:**
- Consumes: from Task 1, `cloneMap`, `edgeOf` and `MIN_HALF`.
- Produces:
  - `sharedSpan(rooms, door) -> {from, to} | null`
    - The overlap of the two rooms' edges on the door's line.
    - Null if room `a` and room `b` have no edges on the same line (|at difference| < 0.5) with an overlap greater than 0.
    - The door's "along" coordinate is y for wall 'v' and x for wall 'h'.
  - `moveDoor(map, index, along) -> void`
    - Sets the door centre, clamped to `[from+half, to-half]`.
    - Does nothing if `sharedSpan` is null.
    - The result is rounded to the nearest 0.5.
  - `resizeDoor(map, index, end, along) -> void`
    - `end` is -1 for the low end and +1 for the high end; the other end stays fixed.
    - The dragged end is rounded, clamped to the shared span, and kept so `half >= MIN_HALF`.
    - Then `half = |dragged − fixed| / 2` and the centre is their midpoint.
  - `moveDock(map, x, y) -> void`: rounds x and y. `roomId` stays `'dining'`.
  - `problems(map) -> string[]`, plain words for a parent:
    - `"Dining and Hallway overlap"`, for any two rooms whose rects intersect with area greater than 0;
    - `"Doorway Office–Master is not on a wall they share"`, when `sharedSpan` is null or the door's ends stick outside it;
    - `"The charger is not inside Dining"`, when the dock is not at least 9 inside the Dining rect;
    - `"Living goes outside the map area"`, for a rect not inside `MAP_BOUNDS`.
  - `exportText(map) -> string`
    - Exactly these three blocks, ready to paste over the ones in `map.js`:

```
export const ROOMS = [
  room('master', 'Master', PINK, '🛏️', 268, 365, 164, 140),
  ...
];

export const DOORS = [
  door('office', 'master', 432, 470, 'v'),
  ...
  door('entry', 'dining', 256.5, 910, 'h', 51.5),
];

export const DOCK = { x: 300, y: 762, roomId: 'dining' };
```

- [ ] **Step 1: Write the failing tests**
  - `moveDoor` slides the guest–hallway door to y=600 and clamps a drag to y=999 at `505+135-15 = 625`.
    - The guest–hallway shared span is y 505..640: guest is 505..640 and the hallway is 505..748.
  - On a fresh map, `resizeDoor` on the same door (ends 565..595) with end +1 and along 610 gives a door from 565 to 610: `half` 22.5, `y` 587.5.
  - `resizeDoor` can't make `half` smaller than 12.
  - `problems(cloneMap(ROOMS, DOORS, DOCK))` is `[]`. This proves the current map is clean.
  - After `moveEdge(m,'guest','left',445,{single:true})`, `problems` includes `'Doorway Guest–Hallway is not on a wall they share'`.
  - After `moveEdge(m,'hallway','right',460,{single:true})`, `problems` includes `'Hallway and Guest overlap'` (sorted in `ROOMS` order).
  - After `moveDock(m, 600, 600)`, `problems` includes `'The charger is not inside Dining'`.
  - `exportText` of the unchanged map includes these three lines:
    - `"  room('master', 'Master', PINK, '🛏️', 268, 365, 164, 140),"`
    - `"  door('office', 'master', 432, 470, 'v'),"`
    - `"  door('entry', 'dining', 256.5, 910, 'h', 51.5),"`
  - `exportText` of the unchanged map ends with `"export const DOCK = { x: 300, y: 762, roomId: 'dining' };\n"`.
  - **Round trip:**
    1. Replace the ROOMS/DOORS/DOCK blocks of `js/map.js`'s source with the export text, keeping everything else.
    2. Write the result to a temp file next to `js/map.js`, for example `js/.map-roundtrip.tmp.mjs`, so its imports resolve.
    3. Import it and `deepEqual` its ROOMS, DOORS and DOCK with the originals.
    4. Delete the temp file in a `finally`.
- [ ] **Step 2: Run** `node --test tests/editor-model.test.js`. Expected: the new tests FAIL (the functions aren't exported yet).
- [ ] **Step 3: Implement** the Task 2 interfaces.
- [ ] **Step 4: Run** `node --test`. Expected: all pass.
- [ ] **Step 5: Commit** with the message `feat: map editor doors, warnings and export`.

### Task 3: Editor page

**Files:**
- Create: `editor.html`, `editor/editor.js`
- Modify: `.claude/launch.json`, only if no existing config serves the project root

**Interfaces:**
- Consumes:
  - from Task 1: `cloneMap`, `linkedEdges`, `moveEdge`, `edgeOf`;
  - from Task 2: `moveDoor`, `resizeDoor`, `moveDock`, `problems`, `exportText`;
  - from `js/map.js`: `ROOMS`, `DOORS`, `DOCK`, `MAP_BOUNDS`.

**Page:**
- **Left:** a canvas filling the window height. The view fits `MAP_BOUNDS` with 40 units of padding, and the view transform is a scale plus an offset.
- **Right panel, 300 px wide:**
  - a **Load picture** file input;
  - a **Move picture** checkbox;
  - a **See-through** slider from 0 to 100, default 50;
  - **Copy map**, which shows "Copied!" or "Select the text below and copy it";
  - **Reset**, which asks for confirmation first;
  - the **Warnings** list, or "No problems ✓";
  - a read-only textarea that always holds `exportText`;
  - one help line: "Drag walls, doorways and the charger. Hold Shift to move just one room's wall."

**Drawing order:**
1. the picture;
2. the room fills, in the room colour at 0.45 alpha, with the icon and name in the middle;
3. the walls: each room outline at 2 px, `#5a6b8c`;
4. the doorways: a 4 px white line along the gap, with a dark round handle at each end;
5. the dock: a green circle of radius 9 marked "⚡";
6. the hover highlight: the linked group of edges in orange, or the hovered door or dock.

**Hit-testing:**
- Hits are measured in screen pixels.
- The first match wins, in this order:
  1. a door end handle within 8;
  2. a door body within 6 of its line, between its ends;
  3. the dock within 12;
  4. a room edge within 6 of its line, inside its span.
- Cursors:
  - `ew-resize` on 'v' edges and `ns-resize` on 'h' edges;
  - `move` on a door body or the dock;
  - `col-resize` or `row-resize` on door ends.

**Dragging:**
- Mouse events go on the canvas, with `mousemove` and `mouseup` on `window`.
- Each move calls the model with the map-space coordinate, then redraws and refreshes the warnings and textarea.
- **Move picture** mode replaces the map drags:
  - dragging moves the picture;
  - the mouse wheel scales it by 1.05 per step, around the cursor.
- With no picture loaded, the wheel does nothing.

**Saving:**
- After each drag ends, and after any picture change, save to localStorage key `vacuum-map-editor` as `{base, map, pic:{dataUrl, x, y, scale, opacity}}`, where `base = exportText(cloneMap(ROOMS, DOORS, DOCK))`.
- On load, use the saved state only if `saved.base === base`.
- If localStorage refuses because the picture is too big, save without `dataUrl`.

**Loading a picture:**
- The picture starts drawn to fit `MAP_BOUNDS` (keeping its proportions), at `x = MAP_BOUNDS.x` and `y = MAP_BOUNDS.y`.

- [ ] **Step 1: Run** `node --test` before starting. Expected: all pass.
  - The page has no node tests of its own. The model is covered by Tasks 1–2, and `tests/sw.test.js` must stay green to prove `editor/` didn't enter the game's cache.
- [ ] **Step 2: Build** `editor.html` and `editor/editor.js` as described above.
- [ ] **Step 3: Check in the browser.**
  - Use `preview_start` with the project's static server and open `/editor.html`.
  - Load `floorplan.jpg` through the file input. If the file chooser can't be driven, load it through `javascript_tool` by fetching `/floorplan.jpg` into the same code path.
  - Check each of these:
    - the map matches the game's layout;
    - dragging guest-left moves the x=435 line, and the guest door goes with it;
    - Shift-drag shows a warning;
    - sliding and resizing a door works;
    - dragging the dock out of dining warns;
    - after a reload, the edits come back;
    - after Reset, the map is back to the original;
    - the textarea text matches `exportText`;
    - `read_console_messages` shows no errors.
  - Take a screenshot as proof.
- [ ] **Step 4: Run** `node --test`. Expected: all pass, including `sw.test.js`.
- [ ] **Step 5: Commit** `editor.html` and `editor/editor.js`, without `floorplan.jpg`, with the message `feat: grown-up map editor page`.
