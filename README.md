# Star Trek Asteroids — Flight Sim HUD

A first-person, 360° take on classic *Asteroids* (plus time trials, a wormhole run and a descent onto a planet), played
through a starship viewscreen HUD designed in Figma.
Single-file HTML + three.js — no install, no build step needed to play.

**Play:** open `index.html` in a browser (Chrome recommended), pick a mission on the map and click **LAUNCH**.

## Controls

| Action | Keys |
|---|---|
| Turn | Mouse (pointer lock) or ← / → |
| Dodge | W A S D (and ↑ / ↓) — in mission 7, W / S climb and dive |
| Thrust / Brake | Shift or E / Q |
| Fire phasers | Click or Space (hold to auto-fire) |
| Look back | Hold C |
| Pause | Esc |
| Sound / rock style / font weight | M / L / F |

## Campaign — Shuttlecraft Certification

The game opens on a **mission map**. Missions unlock in order; your progress, stars and pilot rank are saved in the
browser (`localStorage`, key `stta.campaign`). **RESET PROGRESS** (bottom right of the map, click twice) starts over.

| # | Mission | Game | Goal |
|---|---|---|---|
| 1 | Flight Check | Time Trial · course 1 | Fly all 20 gates before the clock runs out |
| 2 | Hostile Run | Time Trial · course 2 | Finish a new course with hostile saucers in pursuit |
| 3 | The Belt | Asteroids · round 1 | Clear every rock |
| 4 | Pincer | Asteroids · round 3 | Clear a pincer attack from three sides |
| 5 | Hostile Contact | Asteroids · rounds 4–5 | Clear two rounds with saucers in the field |
| 6 | Wormhole | Wormhole run | Reach the far end of the tube before the clock runs out |
| 7 | Planetfall (Colony Defense · Part 1) | Planet ring run | Descend to the surface and fly the valley gates to the colony |
| 8 | Colony Defense (Part 2) | First-person Defender | Stop the landers taking the colonists · two rounds |

- **Flow:** map → briefing (objective, tip, controls) → mission → debrief
  (1–3 stars, stats, promotions) → next mission. Failing offers TRY AGAIN or the map; Esc on the pause screen
  can abort to the map.
- **Stars:** finishing = 1. Two or three for few hits taken (and, in time trials, few missed gates): 3 stars = at most
  one hit and no missed gates.
- **Rank** comes from total stars: Cadet → Ensign (3) → Lieutenant JG (6) → Lieutenant (9) → Lt Commander (12) →
  Commander (15).
- **Keys on the map:** ←/→ select, Enter launch. Briefing: any key or click engages, Esc back to the map.
  Debrief: Enter = main button, Esc = map.
- Missions are defined in the `MISSIONS` list near the end of `src/v3/script.js` (game, course/level or start round,
  rounds, briefing text), so adding one is mostly a new entry.

### Time Trial rules (missions 1–2)

- Fly a fixed course of 20 gates through an asteroid field. Two rails of glowing arrows trace the line; the stretch
  up to the next gate is lit, with pulses chasing toward it.
- The clock starts at 15 s. Every clean gate adds time (about 3.8 s, capped at 40 s).
- Miss a gate: −3 s (also added to your lap time), and the **next gate turns amber: a must-pass**.
  Miss a must-pass (or the finish) and you have to turn back and fly through it. A clean pass clears the strike.
- Rocks don't hunt you here; they're a fixed field around the course. Hitting one still drains shields.
- Course 2 adds red hostile saucers that ride ahead of you, weave and fire back. Shoot one down for +2 s.
- Best times are kept per course.

### Planetfall rules (mission 7, Part 1 of Colony Defense)

- Same clock rules as the time trials, but 9 gates spread down a wireframe valley and canyon, and no arrow rails: the
  gate tag, edge pointer and radar show the way.
- W / S climb and dive freely. The ground, canyon walls, rock spurs, spires and arches all scrape your shields.
- After the last gate a short scene plays over the colony (click, Enter or Space skips it) — it sets up Part 2, the
  Defender-style colony mission (coming soon).

### Colony Defense rules (mission 8, Part 2)

- Classic *Defender*, first person, over the colony from Part 1. Turn with the mouse, thrust with E, W / S climb and dive.
- Landers drop out of the sky, hover over a colonist (the colonists are little wireframe aliens), beam them up and lift them away. Shoot a lander and its colonist
  falls: fly into them to catch them (+500), or they land safely if dropped low (+250). Dropped from too high, they're lost.
- A lander that gets its colonist to the top becomes a fast orange **mutant** that hunts you.
- Two rounds, each on the fixed clock. Clear every lander and mutant to clear the round. Lose every colonist and the
  colony is lost. Stars: 3 = at most one hit and no colonists lost; 2 = at most three hits and two colonists lost.
- The radar is your scanner: colonists (red while being taken), landers (red), mutants (orange), the colony's edge.

### Asteroids rules (missions 3–5)

- Each round has a fixed clock (01:14:03). Large rocks split twice (7 hits each); rocks hunt you from all sides.
- Shields only recharge (+60) when you clear a round. A hit at 0 shields ends the mission.

## Project layout

```
index.html                    v3 — the game (built, self-contained)
versions/v2-flythrough.html   v2 — earlier fly-through mission (kept as a fallback)
versions/v1-original.html     v1 — the original HUD prototype
src/v3/markup.html            v3 HUD markup + CSS (Figma "Gamescreen" coordinates, 1920×1080 stage)
src/v3/script.js              v3 game code (three.js r128 from cdnjs)
src/v2/template.html          v2 source
assets/                       Figma exports (bezels, reticle, tapes, shield meter, ship, compass)
build.py                      inlines assets/ as data URIs → index.html and versions/v2-flythrough.html
docs/PROJECT_NOTES.md         design decisions, tuning values and history
```

## Editing

Change `src/`, then rebuild:

```
python3 build.py
```

Source placeholders like `%%top.png%%` are replaced with the matching file from `assets/` as a data URI, so the
outputs stay single files you can open anywhere or host on GitHub Pages.

## Credits

- HUD design: Orlando (Figma file "Star-Trek", frames *Gamescreen* and *Gamescreen Overlay*).
- Fonts: Eurostile Extended via Adobe Fonts kit `gon5nqi` (needs the kit's allowed domains to include wherever you host
  it; otherwise falls back to Michroma), Orbitron (Google Fonts).
- Fan project; Star Trek is a trademark of CBS Studios / Paramount. Not affiliated or endorsed.
