# Robot Vacuum — Design

Date: 2026-12-08

## Intent

A small toy game for a 4-year-old (design for the maturity of a 7-year-old) who loves
watching the family's robot vacuum clean. He sprinkles confetti around a map of **his own
house**, picks rooms, and watches the robot drive out, zigzag each room clean and return to
charge. The joy is watching it **do a good job**: every piece gets picked up, and the cleaned
floor visibly shows it.

It runs on an iPad without the App Store: a web page opened in Safari and added to the
Home Screen.

## Goals

- His real floor plan, recognizably like the vacuum app he already uses.
- Picking rooms works like the real app: tap rooms, they get order numbers, press Clean.
- Confetti can be added at any time, including while the robot is cleaning.
- The robot visibly does a thorough job: neat zigzag, a cleaned trail, no piece left
  behind in the rooms it was sent to, a satisfying finish.
- Instant load, works offline once added to the Home Screen, full screen.

## Non-goals

- Scores, timers, levels, failure states, or anything to "win".
- Editing the map, multiple maps, saving progress between visits.
- Realistic vacuum details he doesn't care about (bumping, mopping, battery drain, edge passes).

## Anti-goals (failure even if it works)

- The robot misses confetti in a room it was sent to, or leaves a room still messy.
- Controls that need reading, or anything that can get "stuck" and needs a grown-up.
- iPad gestures fighting the game (page zoom, scroll bounce, pull-to-refresh, text selection).

## Constraints

- iPad Safari (touch only). Works in both portrait and landscape; the map scales to fit.
- Hosted on **GitHub Pages** (chosen by the parent). The page is public to anyone with
  the link and shows the floor plan and the room labels as in the app, including his name on
  his room. The parent was told this and chose GitHub.

## Approaches considered

- **A. One self-contained web page (chosen).** HTML + Canvas + plain JavaScript in one file,
  plus the tiny files a Home Screen app needs (manifest, icon, offline service worker).
  No build step. Chosen because it loads instantly, works offline, and is easy to change.
- B. TypeScript + Vite project (like the parent's Base Defense game): neater to grow, but a
  build step for every change is more machinery than this toy needs.
- C. Godot web export: large, slow to start on iPad, fussy with Safari audio and touch. Rejected.

## What was decided

### The map
A clean, simplified redraw of the family's vacuum-app map: same rooms, places, colors and
icons, without the scan noise outside the walls. Rooms (approximate rectangles, in pixels of
the 669×1500 phone screenshot; the builder may tidy them and give Master/Dining their
L-shapes):

| Room | Color | Approx. box (x1–x2, y1–y2) |
|---|---|---|
| Master (bed icon) | pink | 268–432, 365–505 |
| Office (books) | blue | 432–537, 365–505 |
| Bathroom (tub) | blue | 283–385, 508–665 |
| Laundry (washer) | yellow | 283–385, 665–748 |
| Hallway (door) | green | 390–432, 505–750 |
| Guest (bed) | yellow | 435–578, 505–640 |
| Conrad (kid face) | pink | 435–578, 640–770 |
| Playroom (box) | green | 435–578, 770–915 |
| Kitchen (stove) | blue | 98–175, 750–910 |
| Dining (fork & knife) | pink | 165–432, 748–945 |
| Living (sofa) | green | 70–205, 910–1060 |
| Entry (door) | yellow | 205–308, 945–1060 |

*Guest and Conrad swapped places 2026-12-08 at the parent's request. Also at the parent's request: the kitchen opens to dining at its bottom right; the living room's only door is top left, into the kitchen; the entry is fully open to dining along its top; walls drawn thicker and darker.*

**Dock:** at the green marker, top edge of Dining just below Laundry (≈ 282, 742).

The source screenshot is saved by the parent; the builder works from this table.

### Controls (bottom bar, big icon buttons, no reading needed)
- **🎉 Confetti tool:** touch or drag on any floor to sprinkle colorful confetti.
- **👆 Pick rooms tool:** tap a room to select it. Selected rooms show a big order number
  (1, 2, 3…) in tap order. Tap again to unselect.
- **▶ Clean:** robot leaves the dock and cleans the picked rooms in order. While the robot
  is out this button becomes **⏸ Pause**; paused, it shows ▶ again and resumes. *(Added
  2026-12-08 at the parent's request.)*
- **🔌 Return to charge:** robot stops what it is doing and drives back to the dock.

### Robot behavior
- Drives from room to room through doorways (never through walls).
- In each room: first one lap around the edges along the walls, like a real robot vacuum
  *(added 2026-12-08 at the parent's request)*, then a neat back-and-forth zigzag covering the whole floor, lanes about one robot
  width apart. A soft "cleaned" trail is drawn where it has been, like the real app.
- Picks up any confetti it passes over, anywhere, at any time (with a small sound).
- **Doing a good job:** before leaving a room, if any confetti is left in it (e.g. sprinkled
  after that lane was already cleaned), it goes back for each piece. A room is only "done"
  when it is empty.
- Confetti dropped in a room that isn't picked stays there until that room is cleaned.
- After the last room it returns to the dock, docks, and plays a happy chime with a small
  celebration (e.g. sparkles and a count of pieces picked up).

## Left to the builder (with my calls, which the parent can override)

- **Doorway positions** between rooms: placed where the plan suggests. *My call.*
- **Clean with nothing picked:** cleans every room that has confetti. *My call:* nothing ever
  "doesn't work".
- **Picking rooms during a run:** allowed; new rooms join the end of the list. *My call.*
- **Unselecting the room being cleaned right now:** the robot finishes that room anyway. *My call.*
- Robot speed: slow and steady enough to watch, about 15–30 s for a medium room.
- Sounds made in code (Web Audio), no audio files; unlocked on first touch, as iOS requires.
- Visual style, robot look, confetti colors, exact sprinkle density.
- How to test: core logic (paths, coverage, pickup) as plain functions checkable without a
  browser; the whole thing checked in a browser preview at iPad size.
- Files: `index.html` (everything), `manifest.webmanifest`, `sw.js`, an icon. Repo in
  `D:\ClaudeProjects\robot-vacuum`, published with GitHub Pages.
