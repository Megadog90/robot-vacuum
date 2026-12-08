# Bigger furniture, a sofa that looks like one, a single bed, and a visible turn — design

## Why
Conrad uses furniture partly to rebuild the real rooms and partly to make mazes for the robot. Today's
pieces are small next to the traced house (the sofa is about 4 ft), so rooms don't look like home. Real
sizes would clutter the rooms and spoil the mazes, so pieces grow part of the way. Turning a piece
already works (tap it) but nothing shows it, so he doesn't know he can.

## Goals
- New sizes, in map units (about 12.6 units to the foot on the traced map):
  - Table: 60 × 39 (50 % bigger each way; was 40 × 26).
  - Chair: 24 × 24 (50 % bigger; was 16 × 16).
  - Sofa: 62 × 26 (20 % bigger; was 52 × 22).
  - Single bed (new): 36 × 64 — about 3 × 5 ft, a little under real size *(Claude's call)*.
  - Toy box and plant unchanged.
- The sofa is drawn from above as a sofa: a backrest along one long side, an arm at each end, seat
  cushions. It turns with the piece.
- The bed is drawn from above: a pillow at one end, a blanket over the rest. It turns with the piece.
- 🛏️ joins the tray (six pieces) and works exactly like the others: drag on, drag off to remove,
  same placement rules.
- Turning stays "tap a piece on the floor" (a quarter turn; a wiggle if it won't fit). While the
  furniture tool is active, every piece on the floor shows a small ↻ in a corner so he can see it
  turns. Tapping anywhere on the piece still turns it.

## Non-goals
- Real-size furniture. Other new pieces. Any change to dragging, dropping, removing, or the rules for
  where a piece may go. Remembering furniture across reloads.

## Anti-goals
- A ↻ that is the only place a tap works (too small for a 4-year-old's finger).
- Pieces so big that ordinary rooms can't hold them.

## Approaches
One sensible way: change the sizes in the piece list, add the bed to it, and draw the sofa and bed
with their own shapes; the ↻ is drawn on each piece while the furniture tool is active. A separate ↻
button on a selected piece was considered and turned down by the parent (two taps and a new
"select" idea for a 4-year-old).

## Left to the builder
Colours, exact cushion/pillow shapes, the ↻ size and corner, tests that pin the sizes, updating
tests that depended on the old sizes, and bumping the offline cache version.
