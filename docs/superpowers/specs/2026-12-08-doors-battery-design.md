# Doors, Reset and battery — design

## Why
Conrad (4, plays like a 7-year-old) likes setting up puzzles for the robot. Closing doors is a real-house
thing he already understands, and the furniture work already makes the robot react to things in its way.
A battery makes the robot behave like the real one at home: it goes back to charge when low, then
carries on where it left off. Reset gives him a fresh start without a grown-up refreshing the page.

## Goals
**Doors**
- A new 🚪 tool button on the toolbar, after 🛋️. While it is the active tool, tapping a doorway closes it;
  tapping a closed door opens it.
- Doors can only be closed or opened while the robot is docked, paused or asking for help — the same rule
  as moving furniture. A tap while it drives does nothing to the door and makes ⏸ bounce (the existing
  `pulsePlay`), plus the uh-oh sound.
- A door can't be closed while the robot's body is in the doorway (uh-oh sound, nothing changes).
- A closed door is a wall to the robot. Everything furniture already does follows from that:
  unreachable floor is shaded grey, picked rooms it can't reach get the ⛔ badge, and a robot shut in
  finishes what it can reach and says "No route to destination. Please help". Opening the door and
  pressing ▶ lets it carry on.
- Closing or opening a door while paused or in help is picked up when it resumes (same as furniture).
- A closed door is drawn as a solid wooden door filling the gap (brown slab, darker edge, a small knob),
  clearly different from both an open gap and a plain wall.
- Closed doors are remembered in the browser (localStorage) by the names of the two rooms, so they stay
  closed through cleaning and page reloads. A saved name that no longer matches a doorway is ignored.

**Reset**
- A ↺ button at the far left of the toolbar, before 🎉, away from ▶.
- One tap, no "are you sure?": forget the closed doors and reload the page. The result is exactly a fresh
  page — doors open, no furniture, no confetti, robot docked with a full battery.

**Battery**
- A battery bar at the top of the screen, big enough to read across the room: a battery shape whose fill
  shows the level, with the percentage beside it. Green above 50 %, yellow above 15 %, red at 15 % and
  below; a ⚡ shows while charging.
- It starts full (100 %). It drains only while the robot is driving (not docked, paused, or asking for
  help), at a rate that lasts **190 seconds of driving from 100 % to 0 %**.
  Measured: an average room takes about 28 s to clean plus about 4 s to get there, so five rooms take about
  160 s, i.e. 100 % → 15 % (85 % of 190 s ≈ 161 s). The longest drive home from any room is about 9 s;
  15 % is about 28 s, so it always has plenty left to get home.
- When the level reaches 15 % while it is out cleaning, it says "Low battery, returning to charge"
  (spoken, like the help message), keeps the room it was cleaning at the front of its list, keeps
  the floor it has already cleaned and the edge laps it has done, and drives home.
- Docked, it charges at a rate that takes **7 seconds from 15 % to 100 %** (≈ 12.1 % per second), whether
  it came home on its own or was sent with 🔌.
- After a low-battery trip home it sets off again by itself as soon as it is full, and carries on exactly
  where it left off: same room first, already-cleaned floor skipped, edge laps not repeated.
  Pressing ▶ while it waits to resume does nothing (it is already going to resume).
- Sent home with 🔌 (Return to charge) it charges too, but does not set off by itself — today's behaviour:
  the picked rooms are kept and ▶ carries on.
- Pressing ▶ with a part-charged battery is allowed; it will come home again at 15 %.
- If it hits 15 % while already heading home, nothing extra happens. It never "dies": if a long detour
  takes it below 0 it stays at 0 % and keeps driving home.
- If it can't get home (a door closed behind it), the existing help flow happens; the battery does not
  drain while it waits.

**Edge cases (Claude's calls, for the parent to check)**
- A plain page reload is the same as Reset except that closed doors stay closed: battery back to full,
  job, furniture and confetti gone.
- At 15 % it turns for home at once, whatever it is doing (lap, lanes, picking up a piece).
- ⏸ on the low-battery drive home pauses it as usual (the battery doesn't drain while paused); ▶ carries
  on home.
- Charging never pauses. While it charges before resuming: picking or un-picking rooms changes what it
  will do when it sets off; 🔌 cancels the automatic restart (it just charges, and ▶ carries on later);
  ▶ does nothing.
- On resuming it drives from the dock to the room it was in and cleans only the floor not yet done.
- If a door was closed while it charged and a picked room can't be reached any more, the usual ⛔ badge and
  "Please help" behaviour applies.
- Every doorway joins a different pair of rooms, so the pair of room names identifies a door.

## Non-goals
- Remembering furniture or confetti across reloads.
- Battery shown anywhere other than the bar (no low-battery badge on the robot).
- Doors in the map editor; adding/removing doorways.
- Changing how cleaning itself works.

## Anti-goals
- A closed door the robot can drive through, or a closed door it ignores when shading/badging.
- Reset that needs a grown-up, or that only half-resets.
- A battery that strands the robot away from the dock in normal play.
- Losing progress: after a recharge it must not re-clean finished floor or re-do edge laps.

## Approaches considered
- **Closed doors as walls in the robot's grid, with a door tool (chosen).** The grid already decides where
  the robot may be; skipping closed doorways there makes every existing behaviour (routes, shading, ⛔, help)
  work unchanged.
- Closed door as an invisible piece of furniture in the gap — reuses blocking, but furniture rules
  (drag, turn, slide-off, placement checks) fight it and it wouldn't look like a door.
- Tapping doors in any tool — clashes with confetti and room-picking taps.
- Battery: one sensible way — a level on the robot drained per second of driving, a low-battery trip that
  keeps the job (as "Return to charge" already does) plus a resume flag. Draining per distance would be the
  same thing at constant speed.

## How it works (decided)
- `js/grid.js`: the world also carries the set of closed doors; `isFree` skips the doorway corridor of a
  closed door. A change of closed doors rebuilds the grid and bumps `world.version`, exactly like a
  furniture change, so paused/help robots replan and the grey shading refreshes.
- `js/robot.js`: the robot gets `battery` (0–100), `charging` and `resumeAfterCharge`. Draining and
  charging happen in `stepRobot`. Low battery uses the existing return-home path but keeps
  `cleaned`/`edgeDone`; resuming uses `startCleaning` without resetting them. A new event `lowBattery`
  (for the voice) and the existing `docked` event.
- `js/main.js`/`index.html`: 🚪 tool, ↺ button, battery bar (DOM, not canvas), door taps hit-tested with a
  generous finger-sized target around each doorway, localStorage save/load of closed doors, uh-oh and a
  door "thunk" sound.
- `js/render.js`: closed doors drawn as wooden doors.
- `sw.js`: bump the cache version.

## Left to the builder
Exact battery bar size and position at the top, door colours, the thunk sound, tap radius (at least
22 map units), the localStorage key name, test names.
