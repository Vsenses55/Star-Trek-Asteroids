# Asteroid Field Nav HUD — Project Notes

## Files
- `asteroid_hud.html` — v1: original single-file three.js build with a hand-built CSS HUD.
- `claude/asteroid_hud_v2.html` — v2: "fly-through" version. HUD rebuilt from the Figma "Gamescreen" frame,
  phasers, thrust/brake and a timed field-crossing mission. Self-contained (Figma assets inlined as data URIs).
  Live link: https://claude.ai/artifact/Bd54gmVVLntFGjRjZ3aEhs
  (replaces …/3UXMD87hYXNQUCUF7kg2wK, deleted by accident on 2026-10-04).
- `claude/asteroid_hud_v3.html` — v3 (experiment, 2026-10-04): 360° first-person classic Asteroids.
  Same HUD/assets; new flight model, splitting rocks, rounds, radar, line-art rocks/planets, hostile saucers.
  Live link: https://claude.ai/artifact/WgxyztaBcZkDWY2wQPCgTH
  v2 is kept so we can revert if v3 doesn't work out.
- GitHub repo: https://github.com/Vsenses55/Star-Trek-Asteroids (local copy: ~/Visual Senses Projects/star-trek-asteroids).
  index.html = v3, versions/ = v2 + v1, src/, assets/, build.py, docs/. `python3 build.py` rebuilds index.html and
  versions/v2-flythrough.html from src/. Live on GitHub Pages (main, root): https://vsenses55.github.io/Star-Trek-Asteroids/
- Both standalone files load the Adobe Fonts kit for Eurostile Extended; the live links can't (CSP),
  so they show the Michroma fallback.

## Figma source
- File: Star-Trek — https://www.figma.com/design/OviBaaNalAz3uFG4ZAc4d7/Star-Trek?node-id=2005-2
- Frame: `Gamescreen` (node 2045:3125), 1920×1080. Background art in "Asteroids Screen" is FPO;
  only its `Top` and `Bottom` viewscreen bezel layers are used.
- Frame: `Gamescreen Overlay` (node 2275:11), 1920×1080 — the pause / fail screen design (used for all v3 overlay
  screens, 2026-10-08). See "Overlay screens" below.
- Tokens pulled: cyan #0BD5ED, ice #D1FAFF, dim segment #044760, warning red #FC4340, key-bar border #253B3D,
  key-bar fill rgba(4,71,96,0.1).

## Fonts
- Orbitron (Google; 400/500/700/800) for numbers and small HUD text.
- Eurostile Extended for labels, the alert slot and overlay titles. Figma uses Extended Bold, which the Adobe kit
  doesn't offer. Kit `gon5nqi` (`<link rel="stylesheet" href="https://use.typekit.net/gon5nqi.css">`) has
  Extended Medium (400) and Extended Black (900).
- Default is Black (closest to the Figma Bold look). Press F in the standalone file to toggle Medium/Black;
  a small tag bottom-right shows the active weight. Weight is the CSS token `--ext-w`.
- Fallback when the kit can't load: Michroma (Google) with a slight text stroke to fake the bold.
- Tracking: big numbers −5.5% (Figma −7%); overlay titles −6.5% (Figma −10%); alert slot (v3) −3% (Orlando 2026-10-09: SHIELDS CRITICAL too tight).
  SCORE (HUD + overlay) loosened to −2% (Orlando, 2026-10-09: "so tight"); timer −4%.
- Fixed-width digits (2026-10-09, fixes "numbers jumping around"): Orbitron/Eurostile digits are proportional and
  `tabular-nums` has no effect, so live numbers (timer, score, overlay score, velocity, phasers, shield) are drawn
  one span per character; every digit sits centred in a cell as wide as the widest digit in the current font
  (measured at runtime, re-measured when fonts load). In SCORE (HUD + overlay) a 1 keeps its own narrow width (Orlando: the 1s looked too far apart), so the score's
  width changes only when a 1 appears or disappears; the timer and other readouts keep full cells.

## Copy / naming rules (Orlando)
- Use plain words players already know: "ROUND", not "wave" (renamed 2026-10-06) or "sector".
- Don't phrase a failure like an achievement: only mention rounds cleared when at least one was cleared
  (the Figma mock's "0 SECTORS CLEARED" is intentionally not shown).
- Round numbers are spelled out on overlay screens (ROUND ONE … TWENTY, then digits), matching the Figma mock.

## Game design principles (Orlando, 2026-10-08)
- No adding time. Each round has a fixed clock; you accomplish what you accomplish in that round, pass or fail.
  If you pass, the next round is harder. (The earlier "+1.5 s per hit" made rounds feel endless — removed.)
- The shield meter has to matter and be readable: damage sticks for the rest of the round (no auto-recharge),
  and the meter visibly drains.
- The game must feel threatening, not boring: asteroids come at you (Orlando, 2026-10-08: "currently, the game is
  kinda boring" — rocks used to just drift randomly and you had to hunt them).

## Overlay screens (v3, from Figma "Gamescreen Overlay", 2026-10-08)
- One shared layout for every screen; the HUD fades out behind it, top/bottom bezels and the 3D scene stay
  (scene dimmed by a rgba(0,4,8,.74) scrim).
- Positions/styles from Figma: SCORE label (Eurostile 24px cyan, y108) + score (Orbitron Bold 64px gradient, y139);
  big title (Eurostile 115px, y305); two-line subtitle (Orbitron Medium 24px, white then cyan, y475);
  pill button (692,584, 537.52×120.96, radius 63.36, 8.64px white→ice→cyan gradient ring, rgba(0,0,0,.6) fill,
  Orbitron ExtraBold 36px white); key bar (230,785, 1460×172; 1px #253B3D border, radius 8, 4px cyan inset
  edges left/right; label Orbitron Medium 16px cyan over key Orbitron ExtraBold 30px white; 1×74px #044760
  dividers; gap 80): DODGE WASD · TURN L / R · THRUST E · BRAKE Q · FIRE SPACE · PAUSE ESC.
- States:
  - Start: no score · "ROUND ONE" (cyan) · "THE ASTEROIDS ARE COMING FOR YOU" /
    "CLEAR THEM BEFORE THE CLOCK RUNS OUT • EACH ROUND GETS HARDER" · CLICK TO ENGAGE.
  - Pause (Esc, focus lost): score · "PAUSED" (cyan) · "ROUND TWO • 01:02:33 LEFT" / "18 HITS TO CLEAR" ·
    CLICK TO RESUME.
  - Fail: score · "MISSION FAILED" (red) · reason (OUT OF TIME / HULL BREACH) / "ROUND ONE" (+ "• 2 ROUNDS CLEARED"
    only if >0) · CLICK TO TRY AGAIN (the mock says RESUME, but there's nothing to resume after a failure).
- Start screen shows SCORE 0 too (2026-10-17, Orlando).
- Button (Figma Meter 2276:979, re-checked 2026-10-17): 532.24×120.96 at 694.64,584, r63.36, 6px ring pale ice→cyan,
  rgba(0,0,0,.6) fill, inner glow inset 0 0 20px 10px rgba(137,230,241,.6). Motion: idle = breathing outer glow (3.2 s),
  a white glint circling the ring (6 s, conic gradient on an @property angle), a light sweep across the face (4.8 s);
  hover = brighter ring, wider glow, chevrons slide in and pulse, glint 1.6 s, text glow, +4% tracking; press = scale .975.
  Detail pass (2026-12-15, Orlando's reference): dark teal glass fill with a fine 135° line pattern (1px ice at 5.5%
  every 6px); 1px hairline outline (glint still travels round it); bright 4px cyan crescents on both rounded ends
  ("corner highlights", brighter on hover); softer inner glow. Idle/hover motion unchanged. Applies to every overlay button.
- Live backdrop behind overlays (2026-10-17): the scene keeps moving while paused — planets spin, distant stars wheel
  slowly, rocks keep tumbling (in place), camera keeps its sway plus a slow look-around that eases in/out over ~1 s.
  Gameplay time stays frozen. Overlay and HUD cross-fade (.45 s) on pause/resume.
- Not in the key bar (Figma has 6 slots): mouse turning, Shift for thrust, C look back, M sound, L rock style.

## v3 — 360° classic Asteroids, first person
- Idea (Orlando): classic Asteroids, but first person instead of top-down, with a small top-down map.
- Controls (mouse + keyboard; Orlando wanted to keep dodging):
  mouse turns (pointer lock; Esc releases & pauses) or ←/→ keys turn · WASD (and ↑/↓) dodge sideways/up-down ·
  Shift/E thrust · Q brake · click/Space fire · hold C to look back · L rock style · M sound · F font weight.
  A quick tap of Space/click always fires (queued for the next frame), in v2 too.
- Flight: flat-ish world (wide, thin layer). Classic inertia — thrust along your facing, you keep drifting
  (light drag 0.16/s, max speed 75). Dodge = v2-style quick sideways/vertical slides (±40 altitude).
- Sector wraps (±210 around the ship), so there's no edge and rocks always surround you.
- Rocks split on a phaser hit: large (20 pts) → 2 medium (50) → 2 small (100) → gone. One large rock = 7 hits.
  Kills count double while thrusting. Ramming a rock splits it too, costs shield and shoves you away.
- Homing rocks (2026-10-08): every rock steers its drift toward the ship each frame (velocity lerps toward a
  "seek" vector), each with its own approach angle offset (±0.3 rad) and height offset (±8), so they come from
  different lines and from all sides — including behind, which makes the radar, edge arrows and rear view matter.
  - Top speed: large 12 / medium 14 / small 18, +2.2 / +2.6 / +3 per round after the first.
  - Turn rate: large 0.22 / medium 0.38 / small 0.55 per second, ×(1 + 0.18 per round) — small pieces are the
    fast, sharp-turning threats.
  - Missed rocks turn around and come back. Pieces split off by a phaser hit scatter for 0.6 s before homing;
    pieces split off by ramming scatter for 1.6 s (so one ram doesn't chain into several hits).
  - Attack lanes (2026-10-09, Orlando: rocks came in noticeable clusters): every rock has its own attack side
    (a world bearing from the ship). If it isn't on that side yet it arcs around you at range until it is, then
    comes straight in. Split pieces fan out to opposite flanks (lane ±0.7–1.2 rad, ±1.1–1.6 from round 3) instead
    of following each other in.
  - Start spread: rounds 1–2 spread rocks evenly around you, 95–170 out. From round 3 they come as a pincer:
    3 fronts (4 from round 5, 5 from round 7), evenly spaced, all starting ~150–165 out so they arrive at about the
    same time; extra rocks on a front sit ~23° to one side and ~22 further out (a spread, not a queue).
  - Each rock starts with a gentle 6–10 inward drift; homing takes over from there.
- Shields (2026-10-08): 257 max. No recharge during a round (was: refilled 14/s after 2.5 s — made the meter feel
  useless). Damage: saucer bolt −45, saucer ram −70, rock ram −60 / −42 / −28 (large/medium/small), each ±10.
  Any hit at 0 = HULL BREACH (mission failed). Clearing a round gives +60.
  - Meter: 17 segments per side, lit count = ceil(shield/257 × 17), draining from the outer ends inward; spent
    segments drop to #044760 at 35% opacity. Lit segments are cyan; at ≤ 1/3 shield the lit segments and the
    number's glow turn red.
  - Status: PRIMARY SYSTEM ACTIVE (> 2/3) → SECONDARY SYSTEM ACTIVE (> 1/3) → CRITICAL (≤ 1/3, red) →
    CRITICAL, REROUTING POWER at 0; IMPACT DETECTED for ~1 s after each hit.
  - Alert slot adds "SHIELDS CRITICAL" (pulsing) at ≤ 1/3 and "SHIELDS DOWN" (steady) at 0.
  - On every hit the whole shield block flashes red and shakes.
- Rounds (fixed clock + difficulty ramp):
  - Every round: 01:14:03 (1 min 14.03 s), nothing adds time.
  - Round n starts with 3+n large rocks: round 1 = 4 (28 hits), round 2 = 5 (35), +1 per round. (Back up from 3
    because rocks now come to you, so less of the clock goes to hunting.)
  - Saucers: round 1 gets a single large saucer ~40 s in; from round 2 the first arrives after
    max(8, 22 − 3n) + 0–6 s and repeats every max(9, 30 − 4n) + 0–10 s; small sharp-shooting saucers from round 3
    (chance 25% rising 15% per round, max 75%).
  - Under the clock: "ROUND 1 · 28 HITS TO CLEAR" (counts the splits still to come), "ROUND 2 INCOMING" in the break.
  - Clear every rock → ROUND CLEARED banner, leftover time → points (hundredths left), +60 shield,
    next round after 3 s (verified round 1 → 2 transition works). Fail: OUT OF TIME or HULL BREACH.
  - History: originally 7 rocks/49 hits, "impossible"; then 4 rocks + 1.5 s per hit (felt endless); then 3 rocks
    with a fixed clock and random drift (Orlando failed round 2, and found it boring); now homing rocks, 4 to start.
  - (Code still calls these "waves" internally — wave, startWave, wavesCleared.)
- Line-art look (Orlando loves it, 2026-10-05) — the art direction for v3:
  - Rocks: chunky 20-face rocks, every edge drawn in ice #D1FAFF over a near-black fill; debris shards wireframe
    (ice, orange for phaser kills, red for saucers); lines fade with distance via fog. L flips back to shaded rocks.
  - Planets (backdrop, travel with the camera): main globe (r150, 10 lat × 12 long, cyan, ahead-left of start;
    rings removed per Orlando), small moon (r26, ice), second world (r95, cyan) behind the start heading.
    Near-black fill, camera-facing silhouette ring, slow spin; dimmer than the rocks.
- Hostile saucers (classic saucer, Orlando's pick):
  - Red #FC4340 line art (dome/rim/belly profile → rings + 8 meridians), dark fill, slow spin + wobble.
  - One at a time (schedule above). Spawns ~230 out, crosses near you, zig-zags, leaves after 26 s.
  - Large (r4.4, speed 16, 200 pts): fires every 1.7–2.6 s, aimed at you ± spread.
    Small (r2.4, speed 26, 1,000 pts): fires every 1.1–1.7 s, leads its shots.
  - Bolts: red sprites at 70 u/s, dodgeable, −45 shield; they split rocks they hit. Ramming: −70 shield.
  - One phaser hit kills. HUD: "VESSEL DETECTED", "HOSTILE BEHIND", HOSTILE lock label (saucers win the lock),
    red radar diamond (pinned to the rim when out of range), edge arrows. Classic warble + zap sounds.
  - Saucers don't count toward clearing a round.
- Radar: Figma "Radar" frame in Gamescreen (node 2381:151, 2026-10-09) at 1748,58, 132px: outer ring 1px cyan,
  rgba(0,0,0,.05) fill, 10px cyan glow; inner ring 124px with a 6px white stroke, rgba(0,0,0,.09) fill and an inset
  34px #2AAEBE glow drawn over the stroke too (that's what tints it ice-cyan, as in Figma). The live scope is a 112px
  canvas inside the inner ring. No label. Range 210; heading up; dots sized by rock size, red = on a collision course,
  faded = far above/below; saucers = red diamonds pinned near the rim when out of range; view cone flips in rear view.
- GRAVITY readout removed in v3 (decorative).
- Advice line (2026-10-09, Orlando's idea): the old decorative "GRAVITATION OUTPUT" label under the alert slot is now
  a live hint line (Orbitron Medium 13px, +12% tracking, centred at x960 y325). One hint at a time, most urgent wins,
  each held ≥2 s (tips 4 s); cyan = guidance, white = positive, soft red = danger. Order:
  round cleared "+60 SHIELD · TIME BONUS +N" (white) → rock <35 "DODGE WITH WASD · OR FIRE" → saucer behind
  "TURN AROUND · ONE HIT DESTROYS IT" → rock behind "HOLD C TO LOOK BACK · CHECK YOUR RADAR" → shield 0 "ONE MORE HIT
  ENDS THE MISSION" → shield ≤1/3 "AVOID CONTACT · CLEAR THE ROUND FOR +60 SHIELD" → phasers <15 "PHASERS RECHARGING ·
  EASE OFF THE TRIGGER" → <15 s left "TIME RUNNING OUT · N HITS LEFT" → saucer "HOSTILE SAUCER · DODGE ITS FIRE" →
  first 5 s of a round (round 1 "ROCKS ARE CLOSING IN…", round 2 "MORE ROCKS · FASTER THIS TIME", 3+ "INCOMING FROM
  MULTIPLE SIDES…") → ≤3 hits left "FINAL ROCKS · CHECK YOUR RADAR" → after 4 s calm, one-time tips (thrust kills
  double, shields only recharge on clear, small rocks fastest, C looks back, leftover time = bonus).
- HUD remaps: VELOCITY = real drift speed; W/E pointer = turning + sideways dodge; left tape = altitude;
  right tape = sideways drift.
- Rendering: directional lights only, distant stars + planets ride with the camera, near-star volume wraps
  around the ship; fog 0.0042. WebGL lines are always 1px.

## v2 — fly-through mission (kept as the fallback)
- Goal: cross 3,000m of asteroid field before the clock runs out (01:14:03 read as MM:SS:hundredths).
  Cruise covers ~2,200m in that time, so you need to thrust ~a third of the run.
- "FIELD EXIT 2,431M" under TIME REMAINING. Last 450m: rocks stop respawning.
- Win → FIELD CLEARED (rocks + time bonus + shield × 2). Lose → OUT OF TIME or HULL BREACH.
- Thrust: Shift/E; brake: Q (Ctrl avoided — Ctrl+W closes the tab). Speed 12/30/60 → VELOCITY ≈18/45/90.
  FOV widens, star streaks, slight shake, engine rumble. No thrust meter, per Orlando.
- Steering ±40 (WASD/arrows), camera nose turns into the steer; field re-forms around the ship,
  ~25% of rocks spawn on your path.
- GRAVITY MCH readout: rises as you drift left toward the planet (decorative).
- 32 low-poly rocks (scale 0.9–4.0, >3 takes 2 hits), flat-shaded Phong (Lambert can't flat-shade in r128).
- Shields still auto-recharge in v2 with the older meter. Overlay screens still use the older simple layout.

## Shared HUD decisions (v2 and v3)
- Fixed 1920×1080 stage, scaled uniformly to fit the window (letterboxed). No responsive layout.
- Every HUD element sits at its Figma coordinates; numbers are live text with the Figma white→ice gradient + cyan glow.
- Opens on an ENGAGE screen; RESUME screen when focus leaves. (The game runs in a frame and only hears keys
  once focused — the original "arrows do nothing" bug.)
- Alert slot (DEBRIS AHEAD position), most urgent wins: EVASIVE ACTION → [v3: HOSTILE BEHIND → DEBRIS BEHIND →
  VESSEL DETECTED] → DEBRIS AHEAD → [v3: ROUND CLEARED, white — positive messages are white, Orlando 2026-10-09] → SHIELDS DOWN / SHIELDS CRITICAL.
- W/E compass: arc static, pointer rides the arc (±22°).
- Reticle + range to locked target; red LOCK (or HOSTILE) brackets track it.
- Tapes ±200M, labels 200/100/0/100/200 (Figma had all 200 placeholders).
- Ship outline stationary (Orlando's call); flashes red on impact.
  v3 hull damage (2026-10-10): the outline is split into 4 sections — aft (left third), bridge (middle), nose (right
  28%), lower pod (bottom 32%). A hit lights the section facing it (front → nose, behind → aft, below → pod,
  sides/above → bridge) and leaves it damaged: 1 amber, 2 orange flicker, 3 red glitch (max). Clearing a round repairs
  one level everywhere; a new mission repairs all.
- Full-window space (2026-10-25, Orlando): top/bottom bezels removed. The three.js canvas fills the whole browser
  window (camera aspect = window aspect, pixel count capped ~3.7M); the HUD keeps the fixed 1920×1080 stage, scaled
  with the margin below and centred on top. Scrim, vignette, hit and phaser flashes are full-window. 3D→HUD mapping
  uses the window size in stage pixels (VW/VH: ndcX/ndcY/inView). Clicks anywhere in the window engage/fire.
- Presentation margin (2026-10-10): the 1920×1080 stage is fitted inside a 16–48px margin (≈2.5% of window width),
  so it never runs edge to edge. 2× PNG export (vector was 3.5MB).
- Shield 257 + 17-segment-per-side meter in the Figma lit/unlit colors (v3 behaviour above).
- Figma's hidden "Thrust" slot reused as SCORE; mirrored bottom-right as PHASERS charge.
- 3D starfield of ~1,400–1,500 round points + fixed-pixel distant layers. Since 2026-12-14 the near-star volume is
  crisp fixed 2px points (Orlando disliked the big blurred glow balls the old distance-scaled soft sprites made up close).
- Phasers: hold to auto-fire, twin alternating orange beams, impact flare, synthesized Web Audio sfx.
  Rapid fire (2026-12-14, Orlando: firing felt too limited against Mission 5's swarm): holding the trigger spins the
  phasers up over 0.7 s from ~4 shots/s (0.24 s gap, 10% charge) to ~11/s (0.09 s gap, 5% charge); tap or release drops
  back to the steady rate. Charge refills 30/s after a 0.25 s pause (was 22/s after 0.5 s). Holding for 10 s fires 36
  shots (was 18); a full charge is ~17 shots in the first 2 s (was 9). Shots get shorter and quieter as the stream speeds up.
  Tuning constants FIRE_GAP_*, FIRE_COST_*, FIRE_RAMP, RECHARGE_* sit next to `let score = …` in src/v3/script.js.

## Campaign — Shuttlecraft Certification (2026-11-28, Orlando)
- Idea (Orlando): build continuity between the two games and make them mission-oriented: the Time Trial (2 courses,
  built in another session on 2026-11-11/12 inside the v3 engine) teaches flying and shooting, then Asteroids, then
  future games in turn. Voice briefings were tried (browser speech) and removed the same day at Orlando's request — no audio narration.
- The game opens on a mission map (replaces the ASTEROIDS / TIME TRIAL picker). Missions unlock in order:
  1 Flight Check (time trial course 1) · 2 Hostile Run (course 2, saucers) · 3 The Belt (asteroids round 1) ·
  4 Pincer (round 3) · 5 Hostile Contact (rounds 4–5, two rounds) · 6 Wormhole (added 2026-12-14, see below).
- Flow: map → briefing (MISSION 0N OF 05 label, mission name as the title, objective + tip, key bar, MISSION MAP
  link) → play → debrief (stars, stats, promotion or
  "NEXT: …", NEXT MISSION / MISSION MAP) or MISSION FAILED (TRY AGAIN restarts at once, or MISSION MAP).
  Pause screen has ABORT · MISSION MAP.
- Ratings ("stars"): since 2026-12-14 a sci-fi ring marker from Orlando's reference instead of a star shape — a ring
  split into 4 arcs (ice → cyan gradient); earned = lit ring + solid cyan core, ring turns slowly; not earned = the
  ring alone at 40%. Debrief ring stroke 2, core r5.5 (of 40). Mission cards use a mini version: thin solid ring (no
  dashes) on every marker, solid core when earned, in one row centred with the COMPLETE / READY word (2026-12-14).
  Each marker SVG has its own gradient id (a shared id left rings unstroked when the first copy was hidden).
  (Before: solid star, no outline, 2026-11-29.)
- Mission panel (2026-12-14, Orlando's reference): briefing, debrief and failed screens open with a framed bar in the
  key-bar style at the top (centre, y96): "MISSION N:" (Orbitron 500 16px cyan) over the mission name (Orbitron 800
  30px white), a divider, then three detailed 52px markers — dark well with a faint cyan inner edge, ring split into
  4 arcs (ice → cyan) with a soft glow, glowing cyan core when earned; same ring for earned and not. Shown only on the
  mission-complete debrief (markers pop in one by one with a chime); briefing keeps "MISSION 0N OF 05" and the failed
  screen "MISSION 0N · NAME" as plain labels (Orlando, 2026-12-14). 1 for finishing; 2 = ≤3 hits taken (and ≤2 missed gates in time trials); 3 = ≤1 hit and no missed gates.
- Rank from total stars (max 15): Cadet 0 · Ensign 3 · Lieutenant JG 6 · Lieutenant 9 · Lt Commander 12 · Commander 15.
- Progress in localStorage `stta.campaign` ({unlocked, stars[]}); RESET PROGRESS on the map (two clicks).
- Map design is a placeholder in the overlay style (cards in a row, selected card pulses; the progress line behind
  the cards was removed 2026-12-14 at Orlando's request); no Figma
  frame for it yet. Mission list = `MISSIONS` near the end of src/v3/script.js.
- Live link (v3, same URL as before): https://claude.ai/artifact/WgxyztaBcZkDWY2wQPCgTH (updated 2026-12-15: button detail + Mission 6).

## Open ideas / next steps
- Campaign: Figma design for the mission map / briefing / debrief; the next game for
  mission 6 (ring run / race); tune mission 5 (two rounds of 49 + 56 hits may be steep).
- Playtest the homing rocks: too much / too little pressure? Levers: top speeds, turn rates, approach-angle spread,
  rocks per round, ram damage, shield top-up between rounds.
- Playtest v3 vs v2 and pick a direction; confirm line art and drop the L toggle.
- v3: decide what the freed bottom-left space should do; hyperspace jump as a panic button; decide whether the key bar should show mouse / Shift / C (look back).
- Port the Figma overlay screens and the v3 shield behaviour to v2 if v2 stays in play.
- Pick final Eurostile weight (Medium vs Black) and drop the F toggle.
- Touch controls (tap-to-fire works; no on-screen steering).
- Vite + npm three.js migration and module split (scene / hud / controls / phasers / main).

## Mission 6 — Wormhole (2026-12-14, prototype)
- Idea (Orlando): an added mission after Bobby Roe's fly-through wireframe wormhole
  (https://github.com/bobbyroe/flythru-wireframe-wormhole), using our look, rocks and saucers. Replaces the COMING SOON card.
- Tube: a long winding path (46 points, gentle climbs) as a cyan wire tube, radius 22: rings every 8 (every 5th brighter)
  + 16 lines along it, warming to ice over the last 900. Frames use world up, so the view never rolls on its own.
  Light pulses race ahead down the tube; the exit portal (rings + glow, no fog) is a beacon at 4,700. Fog 0.0062 in the tube; planets hidden.
- Flight: the ship rides the tube. Cruise 55, E boosts to 100, Q brakes to 28. WASD / arrows / mouse slide you across
  the tube (same dodge feel). Walls: bounce; a hard hit (> 9) = HULL SCRAPE, −22 shield. Camera looks 26 ahead and banks into slides.
- Clock: 01:14:03, nothing adds time. Cruise alone falls short (needs ~63 average), so boosting is required. Every hit
  cuts speed to 60%. Advice line shows pace: BEHIND PACE · NEED VELOCITY N / ON PACE · EXIT IN N M.
- Hazards (fixed layout, seed 6006, denser further in): drifting rocks, rocks orbiting the tube, oncoming rocks; plugs at
  1,650/3,150 (a big rock in the centre). Phaser hits break rocks (no splitting).
- Saucer squadrons at 900 (2 ships), 2,400 (3) and 3,900 (3), replacing the rock rings (Orlando 2026-12-14: rings felt weird).
  They arrive spread round the tube, ride 55–95 ahead, take turns firing, stay ~20 s; HOSTILE SQUADRON alert. The stretch round
  each is clear of rocks. Strays in between from ~24 s, every 20–28 s; small ones after 3,000. Pool is 4 saucers (other modes still cap at 2).
- Gates as scenery (Orlando 2026-12-16: "purely aesthetics"): 7 of the new time-trial gates inside the tube at 480, 1,250, 2,000,
  2,780, 3,520, 4,300 and just before the exit (that one ice), scaled 0.8, facing down the tube. Each draws on as it comes into view
  (620 out), turns like the trial gate and flashes ice and swells out as you pass. No scoring, no pass check. The gate build is now one
  function (makeGateVisual) shared by the trial and the wormhole.
- Faster + panel fills (2026-12-16, Orlando: "speed up the default state" / "randomly fill the polygons… subtle… where you shoot"):
  cruise 78 (VELOCITY ≈94), boost 135, brake 40; the tube is now 6,400 long (62 path points) so cruise still falls short
  (needs ~86 average). Squadrons, plugs, gates and the small-saucer threshold scale with it (WH_K = 6400/4700); rock spacing ×1.2.
  Cells between the rings (every 8) and the 16 lines along light softly and fade (additive, fogged, pool of 240):
  sparkle (single cells 30–500 ahead, 16/s), runners (10–19 cells lighting in sequence at ~190/s, stepping a sector round now
  and then — they lead you down the tube), bursts on kills (ripple on the wall nearest: ice for rocks, red for saucers) and a small
  amber one on a wall scrape.
- Panel fills "pop" pass (2026-12-16, Orlando: faint teal felt underwhelming; try the gates' white): lit cells now flare white
  hairline borders; the fill is a glass panel (bright edges, clear centre); colour runs white-hot → ice → teal as a cell fades.
  Runners: each cell flashes hot as it lights, so the head is white and the tail cools to teal. Kills: the ripple is white-hot at the
  centre and cools outward, plus a soft glow sprite on the wall (ice / red). Sparkles stay quiet (low heat, half-strength edges).
- Reticle hidden in the tube (Orlando: the round dial fights the tube's rings); lock brackets still show.
- Radar = a scope looking down the tube: ring = wall (amber when close), rocks in the next 240 by where they sit across the
  tube (near = bigger/brighter, red = on your line), saucers as diamonds, you as the chevron. Tapes = your offset across the tube.
- Win: reach the exit → leftover time ×100 to score, debrief (stars by hits; scrapes count). Fail: OUT OF TIME / HULL BREACH.
- Test link: ?mission=6 opens the map with mission 6 selected and unlocked (any mission number works).
- Pilots who had finished mission 5 when it was last get mission 6 unlocked automatically.

## Mission 7 — Colony Defense, Part 1: Planetfall (2026-12-15)
- Idea (Orlando): a ring run on a planet as the lead-in to a first-person Defender-style colony mission. Not exciting
  enough standalone, so it's Part 1 of one combined mission, "COLONY DEFENSE" (briefing title PLANETFALL, label
  "MISSION 07 OF 07 · PART 1 OF 2"); Part 2 is the Defender game (to build). Prototype page:
  https://claude.ai/artifact/Wr5Jcfaq96Umypzc7NZB9x (opens straight on mission 7; otherwise the same as this build).
- Built on the time-trial engine as level 3 (`TRIAL_LEVELS`, `planet:true`, `scale:1`, `gates:9`, cruise 62): same gates,
  boost, clock rules, debrief and ratings. Code block "PLANETFALL" sits just above `TRIAL_LEVELS` in src/v3/script.js.
  GATE_N is now a `let` set per level by setLevel (GATE_MAX = 20 gate objects); Planetfall uses 9, spread ~380 apart.
- No leading arrow rails on this mission (Orlando); hints say HEAD FOR GATE N · CHECK YOUR RADAR.
- Terrain: a 7-unit grid with jittered inner points and checkerboard diagonals (Orlando: the first grid's triangles looked
  stretched), drawn as a near-black fill plus every edge, dim teal on the floor → cyan slopes → ice peaks, fog-faded.
  The valley meanders (pfCx), narrows to a canyon at 1,900–2,950 (pfCanyon, floor half-width 80 → 30) and opens into a basin
  at the colony. A dark ground disc follows the camera so no stars show below the horizon.
- Terrain in the path (Orlando: "more terrain in the pathway"): spurs reaching ~60% across the valley from alternating walls
  at 1,000 / 1,250 / 1,500 / 1,750 (the line swings to the open side), a full-width ridge at 1,890 (climb over), 5 spires on
  the line + 34 scenery spires, canyon arches at 2,300 (fly under) / 2,500 (low, fly over) / 2,700 (under). The course is
  generated from the valley (pfCoursePts: 135 up at the start, descends over the first 800) and checked clear of all of it.
- Flight: W/S climb and dive freely (ceiling 190, no ±40 band); the nose pitches with the climb. Ground, wall, spire or arch
  contact = TERRAIN IMPACT, −30 shield (±10), bounce off, speed cut. PULL UP below 9 m, TERRAIN AHEAD when something is in your
  path. Left tape = height above the ground. Radar adds the valley walls, spires, arches and the colony.
- Sky: the open-space planets are hidden; a big plexus world and a moon sit over the mountains.
- Ending (story bridge into Part 2): after the last gate the camera glides in over the colony, 4 red saucers drop out of the
  sky and beam people up from the domes (alert: COLONY IN SIGHT → VESSELS DETECTED → COLONY UNDER ATTACK), and an
  "INCOMING TRANSMISSION · KEPLER COLONY" panel types four lines. Click / Enter / Space skips. The lower HUD fades out for the
  scene. Debrief: PART 1 COMPLETE · NEXT: PART 2 · DEFEND THE COLONY · COMING SOON.
- Key bar: TURN MOUSE · DODGE A/D · CLIMB · DIVE W/S · BOOST E · BRAKE Q · PAUSE ESC.
- Mission map is a horizontal carousel (mouse wheel / ← → scroll it, the selected card stays in view, faded edges).
  Cards widened 244 → 280px (Orlando: WORMHOLE looked tight).
- Open: rank thresholds still top out at 15 stars (21 possible now); the clock is tight with 9 gates — first lever if it
  feels unfair (TRIAL_START, PACE_SLACK, or the level's cruise).

## Mission 8 — Colony Defense, Part 2 (2026-12-15)
- First-person Defender over Kepler Colony, straight after Planetfall (mission 7 card is now "PLANETFALL", type
  COLONY DEFENSE · PART 1; mission 8 "COLONY DEFENSE", PART 2 OF 2). Part 1's debrief: NEXT: PART 2 · COLONY DEFENSE.
- New gameMode 'defender' (code block "COLONY DEFENSE" just above the main loop in src/v3/script.js). Uses Part 1's
  planet (terrain, sky, ground/spire collisions via pfWorld()), the open-space flight model with free altitude (ceiling
  230), phasers + reticle lock (LANDER / MUTANT label), saucer bolts, shields, hull damage and the fixed clock.
- 12 colonists (ice stick figures with a glowing head) in a ring 54–70 out from the domes.
- Landers (red saucers, 8-slot pool) spawn 200–250 out, 120–160 up, pick a free colonist, hover 22 above them, beam for
  2.2 s, then lift (5–6/s). Shot while lifting → the colonist falls (gravity 9, max 16/s): fly within 8 to catch (+500,
  back home), lands safely if dropped from ≤ 40 (+250), otherwise lost. Lifted to 95 above ground → colonist lost and the
  lander becomes a mutant (orange, smaller, homes at 30/36, fires every ~1.4 s, leads shots). No free colonist → it roams
  and fires. Landers fire every 4.2 s (round 2: 3.2), ram = −60 (mutant −70). Kill = 150 (double while thrusting).
- Rounds: 1 = 8 landers in pairs every 7 s (speed 21); 2 = 12 in threes every 5.5 s (speed 25). Fixed clock 01:14:03 each.
  Cleared = every lander and mutant down → leftover time + 100 per colonist alive, +60 shield, repair. Fail: OUT OF TIME,
  HULL BREACH, COLONY LOST (no colonists left). Stars: 3 = ≤1 hit and none lost; 2 = ≤3 hits and ≤2 lost.
- Soft edge 320 from the colony (pushed back; LEAVING THE COLONY alert, radar ring turns amber).
- HUD: under the clock MISSION 8 · ROUND n/2 · N LANDERS · N COLONISTS; alerts COLONIST LOST / COLONIST FALLING /
  ABDUCTION IN PROGRESS (+ a two-tone alarm) / MUTANT INBOUND / COLONIST RESCUED / ROUND CLEARED / LEAVING THE COLONY /
  LANDERS INBOUND; advice line gives a bearing (DEAD AHEAD / TO YOUR LEFT / RIGHT / BEHIND YOU). Radar = scanner (range 330).
- The colony's beacon (light column + glow) is hidden in Part 2.
- Debrief title COLONY SAVED. Open: ranks still top out at 15 stars (24 possible now); smart bomb / hyperspace not done.
- Colonists are now little wireframe aliens (2026-12-15, Orlando's reference; "making things look human is tough"):
  tall domed head tapering to a narrow chin, glowing slanted almond eyes (+ a soft glow sprite so they read from far off),
  thin neck, ribcage tapering to a thin waist, long arms, thin legs — low-poly parts drawn as ice wireframe over a dark
  fill (makeAlien / dfAlienParts). Lines and eyes turn red while one is being taken, white while falling.

## Polish — soft horizon + gate motion (2026-12-23)
- Planet horizon (Orlando: hard-edged, "looks lazy"): the flat ground disc ended in a crisp skyline against the new nebula.
  On the planet the fog is now a dark teal haze (PF_HAZE #071d26) instead of near-black, and an inside-out dome (pfHaze,
  r950, follows the camera) carries it across the horizon: solid below, a faint glow right at it, fading out by ~17° up.
  Terrain lines and the ground fade into the same colour, so the ground melts into the sky. Applies to missions 7 and 8.
- Gates (Orlando: "make each line independent… elevate the animation… looks amateur"): every stroke now has its own
  turner — the six bracket strokes (top/bottom arcs, outer and inner brackets), both dials and the four radial lines. Each
  holds (≈0.8–3 s, drifting slowly), then turns to a new angle on a quintic ease-in-out (0.5–1.2 s), in its own direction
  and step size (GATE_TURN / DIAL_TURN / LINE_TURN), so nothing moves in step. Radial lines flare while turning and now run
  out through the ring to the outer arcs (as in the Gates Reference), fading in from the centre. Reveal: each stroke flies
  in from its own angle (±45–120°) and 1.16× scale, staggered by its draw-on delay. Lock-on: from 150 out to 70 out
  (gateLock) every stroke eases to its home angle (nearest half-turn) and the gate brightens. Passed / missed gates fade out
  locked. Same code drives the wormhole gates. The radar sweep wedges slowed to ≈20°/s.
- Horizon v2 (same night, Orlando: "still hard-edged"): the old haze was brighter at the horizon than the fogged ground,
  leaving a line where the ground ended. Now the dome below the horizon is exactly the fog colour (PF_HAZE #061a22), the
  haze above thins out exponentially with a soft glow only above the line, and the output is dithered (no banding).
  Added two rings of far mountain ranges out in the haze (pfRidges, r690 / r860, follow the camera): pale silhouettes a
  shade off the haze (nearer a touch darker, farther a touch lighter) that fade to exactly the haze colour at the ground
  line, with faint teal ridge lines — layered depth with no base edge.
- RULE (Orlando, 2026-12-23): no hard edges anywhere in the game. Planet cores were opaque discs that cut a hard dark
  circle out of the nebula; they now fade to clear toward the limb (shader core, renderOrder −1, still writes depth).
- Gates cut off at the start of Planetfall (Orlando, 2026-12-23): a valley spur between you and the first gate hid part of
  it, and with the mountain faded into the haze you only saw the bite. Gates are holographic markers, so they now draw over
  everything (depthTest off, renderOrder 20): never clipped by terrain, haze or far ranges. Same for the wormhole gates.
- Planetfall hard lines, round 3 (Orlando, 2026-12-23): two real causes found by rendering 12 views (high start, sideways,
  valley, canyon, from above): the height cap (min(h, 170…)) sliced the tallest peaks into flat, ruler-straight tops, and
  the mountains ran right up to the edge of the 800-wide terrain mesh and ended in a cut wall. pfBase now raises mountains
  beside the valley, peaks them ~150 out and lets them fall away (exp) into low ground with no cap, and fades everything to
  ground level before the mesh edges (x ±318→400, both ends); the ground disc sits at 0.3 so the edge meets it level.
  Course still clears the ground everywhere (min 11 at s≈2,675).
- Final for the night (Orlando: "just fade it out into the dark… no hard edge lines anywhere, period"): the far mountain
  rings and the teal haze band are gone. The planet's fog is near-black (PF_HAZE #020609) and the dome is solid dark at and
  below the horizon, thinning slowly up the sky (exp(-4·elevation)), so the distance simply fades into darkness. Mountains
  have no height cap and fall away before the terrain's edge (no flat tops, no cut walls). Checked from 12 Planetfall
  views + Colony Defense, brightened 2.5×: no lines.
