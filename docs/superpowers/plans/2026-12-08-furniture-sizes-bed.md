# Bigger Furniture, Sofa Look, Single Bed, Visible Turn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Grow the table, chair and sofa, add a single bed, draw the sofa and bed as what they are, and show a ↻ on floor pieces while the furniture tool is active.

**Architecture:** Sizes and the new `bed` kind live in `PIECES` (`js/furniture.js`); every rule (placement, turning, blocking, shading) already reads from there. `js/render.js` gets per-kind drawing for sofa and bed and an optional ↻ badge; `js/main.js` passes `showTurn` while the furniture tool is active; `index.html` gets the 🛏️ tray button.

**Tech Stack:** Plain ES modules, Canvas 2D (no `roundRect`), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-furniture-sizes-bed-design.md`

## Global Constraints

- Sizes (w × h, map units): table 60 × 39, chair 24 × 24, sofa 62 × 26, bed 36 × 64; toybox 26 × 18 and plant 16 × 16 unchanged.
- Turning stays a tap anywhere on the piece; the ↻ is a hint only.
- No change to drag/drop/remove or placement rules.
- Never `ctx.roundRect`. Bump `sw.js` CACHE to `'vacuum-v11'`.

## Review Focus

1. A bigger chair in the middle of a doorway must still block it (tests that seal Conrad's room rely on it) — covered by the existing door-chair tests running on the new size.
2. Tests whose hand-placed pieces now overlap walls, each other, or the dock with the new sizes must be moved, not have their assertions weakened.
3. A bed dragged into a small room (laundry 105 × 58) is refused rather than placed across a wall — existing `canPlace` covers it; add a test.
4. Every tray `data-kind` exists in `PIECES` (a typo would make a tray button do nothing).
5. The ↻ shows only with the furniture tool, and not on the piece being dragged.

---

### Task 1: New sizes and the bed (`js/furniture.js`)

**Files:** Modify `js/furniture.js`; Test `tests/furniture.test.js` (+ any test broken by the sizes)

**Interfaces:**
- Produces: `PIECES.bed = { w: 36, h: 64, icon: '🛏️', color: <builder's> }`; new sizes for table, chair, sofa.

- [ ] **Step 1: Update the failing tests** in `tests/furniture.test.js`:
  - `pieces have the sizes from the design`: sofa [62, 26], table [60, 39], chair [24, 24], bed [36, 64], toybox [26, 18], plant [16, 16].
  - `turning swaps width and height`: sofa at (300, 800) → `{ x: 269, y: 787, w: 62, h: 26 }`; turned → `{ x: 287, y: 769, w: 26, h: 62 }`.
  - New `a bed fits in Conrad's room, and in the laundry only turned`: bed at Conrad's room centre → `null`; bed at the laundry centre (58 tall) → `'floor'`; the same bed turned (64 × 36) → `null`.
  - New `every tray button is a piece`: every `data-kind="…"` in `index.html` is a key of `PIECES`, and `bed` is among them.
- [ ] **Step 2: Run** `node --test tests/furniture.test.js` — Expected: FAIL on sizes, bed and tray.
- [ ] **Step 3: Implement** the sizes and `bed` in `PIECES`; add `<button class="piece" data-kind="bed" aria-label="Bed" title="Bed">🛏️</button>` to the tray after the sofa.
- [ ] **Step 4: Run** `node --test` — Expected: furniture tests pass. Any other test now failing because a hand-placed piece no longer fits (overlap, wall, dock) or a gap closed: move the piece so the test's situation is the same as before (same blocked/unblocked outcome), and ledger each move.
- [ ] **Step 5: Commit** — `feat: bigger table, chairs and sofa; a single bed`

---

### Task 2: How pieces look, and the ↻ (`js/render.js`, `js/main.js`)

**Files:** Modify `js/render.js`, `js/main.js`, `sw.js`; Test `tests/browser-safety.test.js`; browser check

**Interfaces:**
- Consumes: `PIECES` from Task 1.
- Produces: `drawFrame` state gains `showTurn: boolean`; `drawFurniture` draws a ↻ badge (small white circle with ↻, in the piece's top-right corner) on each floor piece when `showTurn`, never on the held piece.

- [ ] **Step 1: Write the failing test** in `tests/browser-safety.test.js`: cache is `'vacuum-v11'`; and `the turn hint is drawn only with the furniture tool`: main.js passes `showTurn: tool === 'furniture'` to `drawFrame`.
- [ ] **Step 2: Run** `node --test` — Expected: FAIL on those two.
- [ ] **Step 3: Implement.**
  - `drawPiece`: keep the shadow and outline; then by kind —
    - `sofa`: seat in the piece colour; a darker backrest band along one long side (about 30 % of the short side); a darker arm at each end of the long side (about 15 % of the long side); a thin line splitting the seat into 2–3 cushions. Uses the turned rect, so it turns with the piece. No emoji.
    - `bed`: frame in the piece colour; a white pillow across one short end; a blanket (lighter colour) over the remaining ~70 %, with a fold line. No emoji.
    - other kinds: as today (colour + emoji).
  - `drawFurniture(ctx, furniture, held, wiggle, time, showTurn)` adds the ↻ badge.
  - `main.js`: pass `showTurn: tool === 'furniture'`.
  - `sw.js`: `CACHE = 'vacuum-v11'`.
- [ ] **Step 4: Run** `node --test` — Expected: all pass.
- [ ] **Step 5: Browser check** (its own tab): place each piece, turn sofa and bed by tapping, see ↻ only with 🛋️, sizes look right in rooms, no console errors. Screenshot.
- [ ] **Step 6: Commit** — `feat: sofa and bed look like themselves, ↻ shows pieces turn; cache v11`
