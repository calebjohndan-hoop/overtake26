<div align="center">

# OVERTAKE 26 — Grand Prix Simulator

**A full 2026-regulation race weekend — 22 cars, 25 circuits, live race control and a 19-person pit crew — with a broadcast-style picture that adjusts itself to run at about 60 FPS on integrated graphics, shipped as one self-contained HTML file.**

[**▶ Play it in your browser**](https://calebjohndan-hoop.github.io/overtake26/) &nbsp;·&nbsp; [Architecture](#system-architecture) &nbsp;·&nbsp; [Engineering under constraints](#engineering-under-hardware-constraints) &nbsp;·&nbsp; [Verification](#verification--test-results) &nbsp;·&nbsp; [Controls](#controls)

![three.js](https://img.shields.io/badge/three.js-r170-000000?logo=three.js&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-f7df1e?logo=javascript&logoColor=000)
![Physics](https://img.shields.io/badge/physics-240%20Hz%20fixed%20step-22e3bd)
![Frame rate](https://img.shields.io/badge/frame%20rate-auto%20~60%20FPS-2ea44f)
![Circuits](https://img.shields.io/badge/circuits-24%2F24%20pass-2ea44f)
![Multiplayer](https://img.shields.io/badge/multiplayer-WebRTC-2a7fff)
![Install](https://img.shields.io/badge/install-none-lightgrey)

<img src="docs/wet-night.jpg" width="100%" alt="A car on a wet street circuit at night, floodlights mirrored in the road and spray hanging in the air">

<table><tr>
<td><img src="docs/cockpit.jpg" alt="Cockpit camera: gloved hands on the steering wheel with its display, glowing brakes and cars in the mirrors"></td>
<td><img src="docs/tv.jpg" alt="Chase camera on a wooded straight, with advertising boards along the barriers"></td>
</tr><tr>
<td align="center"><sub>Cockpit · working wheel display and mirrors</sub></td>
<td align="center"><sub>ACTION camera</sub></td>
</tr><tr>
<td><img src="docs/rain-tv.jpg" alt="A car in heavy rain: spray, its rain light mirrored in the wet road"></td>
<td><img src="docs/pitstop.jpg" alt="Pit stop at night: the crew in helmets and team overalls changes four tyres in front of the garage"></td>
</tr><tr>
<td align="center"><sub>Racing in heavy rain</sub></td>
<td align="center"><sub>19-person pit crew</sub></td>
</tr></table>

<img src="docs/city.jpg" width="100%" alt="Street circuits: cream houses and palms in Monaco, Las Vegas in heavy rain at night, brick houses with balconies in Madrid, and towers and a video screen in Singapore">
<p align="center"><sub>Street circuits: Monaco · Las Vegas · Madrid · Singapore</sub></p>

<img src="docs/landmarks.jpg" width="100%" alt="Circuit landmarks: the Las Vegas sphere, Singapore's skypark hotel, Jeddah's sea fountain, Montreal's biosphere, Spielberg's steel bull and Austin's observation tower">
<p align="center"><sub>A landmark on every circuit: Las Vegas · Singapore · Jeddah · Montreal · Spielberg · Austin</sub></p>

</div>

---

## Overview

OVERTAKE 26 is a physics-first Formula-style racing simulator that runs entirely in the browser. It models the 2026 technical rules — active aerodynamics, a ~50/50 combustion/electric power split and an Overtake mode in place of DRS. Around that sits a full race weekend: tyre and fuel strategy, changeable weather, flags, Virtual and full Safety Cars, penalties, damage and real pit stops.

The project is an exercise in **solving a complex real-time engineering problem under hard resource limits.** It has to share one browser thread and an integrated GPU, fit a 16.7 ms frame budget, and need nothing beyond a URL. Every system below was designed, profiled and verified with those constraints in mind.

> Teams, drivers and liveries are fictional. Circuit layouts are rebuilt from public telemetry. Not affiliated with Formula 1, the FIA or any team.

## Feature highlights

| Area | What it does |
|---|---|
| **Picture** | High and Ultra draw in HDR and finish the image like a TV feed: contact shading, reflections in wet tarmac, distance haze, glow, motion blur, lens blur on the long TV lenses and a film tone curve. Scanned tarmac with a rubbered line and tyre marks laid live by lock-ups, floodlit night races, city blocks, rain on the lens, spray that hangs in the air and tyre smoke. The cars, cockpit, pit crew, garages, spectators, marshals, podium and Safety Car are 3D models built in code. TV cameras are placed so that no metre of any circuit is unseen. Low and Medium skip the finishing steps |
| **Car physics** | Two-track vehicle model with combined-slip tyre forces, load transfer, aero map with active-aero (Straight / Corner mode), banking, kerbs, grass and wet-surface friction. 400 kW ICE + 350 kW MGU-K with speed taper, 4 MJ energy store, three ERS modes and Overtake mode. |
| **Tyres & fuel** | Five compounds (Soft, Medium, Hard, Intermediate, Wet) with per-corner temperature and wear, compound crossover in changing conditions, and a fuel-burn target. In a dry race every car must use two different dry compounds, as in the real rules: the AI teams plan their stop in a window that depends on the starting tyre, a lapped car counts the laps the leader has left, the radio reminds you 10 laps from the end, and taking the flag on one compound is a disqualification. |
| **Car setup** | Wing level in the pause menu: low downforce, standard or high downforce. Each step trades 10% of the downforce for 13% of the drag, in both aero modes. Auto picks the level with the fastest ideal lap at the circuit, which is what every AI team runs: low at Monza, Spa, Baku, Las Vegas, Jeddah, Bahrain and Silverstone, high at Monaco, Hungary, Singapore, Zandvoort, Mexico City and Madrid. Your choice is saved per circuit and locked for the race (parc fermé). Changing it in practice or qualifying deletes the lap in progress. Brake bias is set with `[` and `]`. |
| **Driving styles** | Every AI driver has their own style, the same every race: early or late on the brakes (a late braker brakes up to 3 m later but carries less speed through the corner), tight or wide lines (up to about 1.3 m off the racing line in the corners, depending on the car's downforce as well as the driver), aggressive or easy on the tyres (more corner speed, more tyre wear and more mistakes), and a bold or patient racer (how early they go for a pass and how early they defend). Their line and braking points also change a little every lap. The styles trade against each other, so none is faster overall. Each driver's style is shown on the race results. |
| **Race procedures** | Run like a real Grand Prix. **Formation lap** (on by default, can be switched off): the field leaves the grid in its two columns, falls into single file, weaves to warm the tyres, keeps its order and stops in its own grid slot. The last stretch guides you into your box. Then the grid panels flash blue for 5 s, as in 2026, before the five red lights. **Red flag** for a huge accident or a multi-car pile-up: the race is suspended, cars slow down, then line up in race order with lapped cars back on the lead lap. Tyres can be changed and damage repaired, then a standing restart while the race clock keeps running from the original start. **Black & orange flag** for a hanging front wing: box for repairs; miss the pit entry twice and you're shown the black flag and disqualified (DSQ in the results). **Give the place back:** gain a place off the track or pass under yellow and you are told to hand it back within 10 s, or take 5 s. **VSC delta** on the wheel display: stay positive; running too fast for over 3 s earns 5 s. |
| **Race control** | Track limits (three warnings, then a 5 s penalty), time penalties served in the pit box before the crew may touch the car, yellow and blue flags (hold up the same faster car for more than about 20 s and it's 5 s; letting a train of leaders through one by one is fine. AI-drive moves off the line and eases off on flat-out stretches for them, and a leader finishes its move on a lapped car instead of backing out), VSC, light panels on every marshal post, and a full Safety Car with a "give the place back" window. Mechanical failures happen at about the real-world rate (roughly one retirement per Grand Prix) and bring out a VSC or the Safety Car. Stewards look at every contact: race control notes the incident at once, and about 7 s later decides who caused it from which car drove into the other — the car behind running into the one ahead, or the car that moved across. That driver gets 5 s, or 10 s for a big hit or one that damaged or stopped the other car. If both cars moved in, it's a racing incident with no further action. AI drivers are penalised exactly like you, and they make the odd mistake a real driver makes: a lock-up or a run wide, one or two a race for the lower-rated drivers and often none for the best. |
| **Pit stops** | A ~19-person animated crew per stop: tyre gunners, tyre carriers, front and rear jacks, stabilisers, a release controller with overhead release lights, and a two-person nose change. Timings follow the stop's real plan, including occasional sticky wheel nuts. The player picks the tyre and front-wing repair on an in-race pit board, and a broadcast-style pit camera shows the work. The pit board also estimates the place you would come out in. AI teams answer a close rival's stop by bringing their own forward. |
| **Pit lane** | You drive it yourself, with the same car physics as on the track: steer in, stop on the marks of your own box, back up if you overshoot, and drive out again. Nothing steers for you, so you can go anywhere between the pit wall and the garages, and the stewards punish what a real steward would: crossing the solid entry or exit line (5 s), blocking the fast lane (5 s), an unsafe release (5 s), causing a collision (5 or 10 s) and driving the wrong way (10 s). Outside a race these are warnings. Stopping off your marks costs time while the crew moves. A pit limiter (`I`) holds 80 km/h, or an optional driver aid switches it on for you; speeding costs 5 s, plus 10 s more at 20 km/h or more over. Open, floodlit garages with team-branded walls, tyre racks, overhead monitors, engineers at their desks and mechanics waiting at the entrance. Each team has a pit-wall stand where engineers sit on headsets in front of their screens. Painted boxes, fast and working lanes, speed-limit lines with signs for the limit (80 km/h at every circuit), and a pit-exit light. Each circuit can set its own entry ramp length. A circuit can also give the real length of its 80 km/h zone: Monza's runs 418 m from Pit IN to Pit OUT. It can also give where its Pit IN line is, so the entry road (leaving the track to Pit IN) and the exit road (Pit OUT to rejoining) can be different lengths, as they are on most real pit lanes. Spa's pit lane follows the real one at the 2026 Belgian GP: it leaves the track after the Bus Stop chicane, its 80 km/h zone runs 388 m, and the exit road cuts inside La Source and rejoins after the hairpin. Cars brake gently for the pit entry, at about 1.5 g from the track itself, and are on the limiter about 25 m before the speed line, as the real cars are in the OpenF1 data (0.8–2 g, not the 4 g of a corner), and never cross it above the limit; past the exit line it is full power, about 1.3 g, but never faster than the car can still brake from for the next corner. In the box a car stops from the limiter in about 3.1 s and launches back to it in about 3.2 s, as the cars did at Spa in 2026. Through a tight bend on the pit road the speed comes from the car's own path, not the track's centre-line: on the inside of a hairpin that path is short, so a car keeps a real pace along the track while pulling about 1.1 g sideways. Grandstands, landmarks, boards, gantries, trees and buildings are kept off every pit entry, lane and exit on all 24 circuits. |
| **Damage** | Every contact now damages the parts that touched. A nose hit breaks the front wing on that side (left and right separately): first it bends, then the endplate hangs and drags sparks, then it breaks off and scatters carbon debris. A hit on a car's rear or side can cut a tyre (a centred nose-to-gearbox tap hits the crash structure, not a tyre); the flat tyre throws rim sparks, loses grip and slows the car, and the tyre panel shows FLAT. Hard wheel-to-wheel or wall hits bend the suspension: the car pulls to one side, or it breaks and the race is over. Sidepod and floor damage costs downforce. A broken front wing costs downforce and corner grip until it's replaced, for you and the AI: damaged AI cars drop back, box for a new nose, and after a huge hit pull off and retire, bringing out the VSC or Safety Car. Every contact and wall hit throws a burst of sparks and black carbon-fibre fragments from the impact point, more the harder the hit. Tap an AI car's rear corner or side at 25 km/h or more faster than it and it spins: it slides on rotating in a cloud of tyre smoke, stops, turns round at walking pace and rejoins, with yellow flags waved behind it. The timing tower marks damaged cars (DMG) and penalties (+5). Heavy impacts end your race too, and AI cars suffer random failures. |
| **25 circuits** | The 23 rounds of the 2026 season as raced, Melbourne to Yas Marina, with the Bahrain GP at Sepang, plus Jeddah and Sakhir outside the championship. Rebuilt from lap telemetry with elevation, banking, run-off, gravel, pit lanes and garages. Widened to realistic racing widths (12.5–17 m; street circuits 10–12 m) so a 22-car field can race side by side. |
| **Modes** | Grand Prix weekend: knockout qualifying (Q1, Q2 and Q3, six cars out in each of the first two, rivals posting times live), then the race. At the six 2026 sprint weekends (China, Miami, Canada, Britain, the Netherlands, Singapore) Sprint Qualifying on Mediums then Softs and a 100 km Sprint (8-7-6-5-4-3-2-1 points) come first. 23-round Season with drivers' and constructors' standings and Grand Prix countback, and an announcement as soon as a title is decided, Time Trial with a ghost car, online multiplayer (WebRTC) and local split-screen. Practice and qualifying runs come in to refuel in the garage. |
| **Teams** | Eleven fictional teams, each mirroring a real 2026 team: colours, power-unit supplier, strengths and weaknesses, and pace in the order of the final standings, from a silver benchmark car to a black-and-white newcomer about 1.7% slower over a lap. Driver pace follows the real pairings, and teams on newer power units break down more often. |
| **Race results** | Driver of the Day, the fastest pit stop, a lap chart of every car's position with its tyre changes, and your own lap times with place and tyre. A car that stops after 90 % of the winner's laps is still classified and can score, as in the real rules. |
| **Tools for the driver** | Flashback rewind, instant replay with TV cameras, eleven cameras including a low ACTION camera and a cockpit with adjustable field of view and optional halo pillar, rear-view mirror, braking guide (BRAKE / LIFT / FLAT OUT with the corner speed in km/h; it advises only and never limits your throttle or brakes), gamepad rumble, steering-wheel and touch support. A **WRONG WAY** warning appears after a spin, and AI-drive stops, turns round on full lock and rejoins the right way. |
| **Telemetry** | Your car is recorded 20 times a second in every session: speed, throttle, brake, steering, gear, revs, longitudinal and lateral g, battery energy, fuel, the temperature and wear of each tyre, position and off-track or pit-lane state. The pause menu draws a speed trace of your last lap against your best, with throttle and brake below it. **Telemetry CSV** (in the pause menu and on the results screens) downloads it all, one row per sample, each tagged with its lap's final time and whether the lap counted. A flashback drops the samples it rewinds. |
| **Broadcast** | Live race commentary, spoken through the browser's speech engine with on-screen captions. It calls the start, overtakes, pit stops, fastest laps, the Safety Car and VSC, failures, penalties, the final lap and the result. Switch it on or off with **K**, in the pause menu or in Settings. An optional voice spotter calls "car left / car right / clear", and a proximity radar shows cars within 30 m. Both are inspired by the open-source LibreCorsa sim. |
| **Engine sound** | A modelled V8 instead of a recording or a plain tone. Each of the eight cylinders fires an exhaust pulse into its bank's pipe, flat-plane style like the 2006–13 F1 cars, revving to about 15,700 rpm for a deeper note than their 18,000 rpm scream. The pipes and airbox have fixed resonances, so the note changes character as the revs sweep through them. Underneath sits a low rumble from the uneven pulses of the eight cylinders and the flat-plane V8's shake at twice crank speed. Upshifts cut the ignition, downshifts blip the throttle, the rev limiter stutters, and lifting off at high revs pops and crackles. The three nearest cars run their own engines: panned left or right, quieter and duller with distance, muffled in the cockpit, and pitch-shifted (Doppler) as they close or pull away. Engines dip a little while the commentator speaks, and a limiter stops the mix clipping on High volume. It runs on the audio thread in an AudioWorklet. |
| **Sound effects** | Synthesised in the browser, with no audio files to download. Crashes have a low body thud, the crunch of carbon and debris pinging away, louder the harder the hit. Kerbs drum faster the quicker you cross them. The tyres scrub higher in pitch as they slide, and a locked wheel screeches. Each upshift clacks, and pit stops have four wheel guns rattling the nuts off and four tightening them before the release. |
| **Venues & atmosphere** | A landmark you can recognise on every one of the 25 circuits. Examples include Monza's old banked oval, the Ferris wheels at Suzuka and Singapore, Singapore's skypark hotel, the Las Vegas LED sphere, Yas Marina's lit grid-shell hotel, Austin's red-fan tower, Monaco's harbour yachts and Baku's flame towers. Mexico City and Miami have their stadiums, Montreal its geodesic biosphere, Spielberg its steel bull and Spa its forested Ardennes hills. Zandvoort has its dunes, Jeddah its sea fountain, Shanghai its leaf-roof grandstand and Silverstone its wave-roofed Wing. São Paulo's hillside houses, Lusail's floodlight masts and the packed hillside terraces of Barcelona and Budapest round out the set. Buildings and trees are kept out of each landmark's line of sight from the track. Sun glare (lens flare) by day and an optional speed motion blur. |

## System architecture

The game is ten source modules, assembled by a small Python build script into a single HTML file with inlined data. There's no bundler, framework or runtime dependency apart from Three.js from a CDN.

```mermaid
flowchart LR
    D[("Circuit & team data<br/>25 tracks · telemetry-derived")] --> TC["Track compiler<br/>centre-line, widths, run-off,<br/>pit lane, racing line"]
    TC --> PH["Vehicle physics<br/>two-track model · 240 Hz"]
    TC --> AI["AI & strategy<br/>speed-profile agents, pit calls"]
    PH --> S["Session & race control<br/>fixed 120 Hz world step"]
    AI --> S
    S --> R["Renderer<br/>Three.js · LOD · instancing"]
    S --> H["HUD · input · audio"]
    S <--> N["Netcode<br/>WebRTC · 20 Hz snapshots"]
    H --> M["Menus · season · replay"]
```

| Module | Responsibility |
|---|---|
| `p1_core` | 2026 regulation constants, tyre compounds, weather, maths utilities |
| `p1a_guard` | Checks everything from outside: other players, circuit files, saved data |
| `p2_track` | Circuit compiler: arc-length resampling, curvature, elevation, kerbs, run-off, crossings, pit-lane geometry, neighbour-aware terrain, racing line |
| `p3_physics` | Player vehicle dynamics, tyre model, traction control/ABS, AI-drive autopilot |
| `p4_ai` | Opponent agents, overtaking and defending, collisions, damage, AI pit stops and strategy |
| `p4a_pitdrive` | The pit lane driven by hand: walls, solid lines, box, crew service and pit-lane penalties |
| `p5_session` | World step, timing and scoring, flags, VSC/SC, penalties, weather, Flashback and replay recording |
| `p6_render` | Scene building, materials, photo assets, car models and LOD, pit crew, cameras, particles, dynamic resolution |
| `p6a_look` … `p6g_tv` | The picture: HDR finishing passes, detailed car, ground, trackside, weather, city and night lighting, TV cameras |
| `p6h_body` … `p6o_buildings` | Models built in code: car body, cockpit and driver, pit crew, garages, spectators and podium, Safety Car, trees, city buildings |
| `make_walls.py` | Draws and cuts the wall pictures in `assets/city` (only needed to change them) |
| `p7_ui` | HUD, pit board, keyboard/gamepad/wheel/touch input, V8 engine synthesis and audio mix |
| `p8_net` | Host-authoritative multiplayer over WebRTC data channels (BroadcastChannel for same-device play) |
| `p9_menu` | Menus, race weekend, season, replay, results, main loop |

**Main loop: simulation decoupled from rendering**

```
requestAnimationFrame(now)
 ├─ read input ─ keyboard · 2 gamepads · wheel · touch
 ├─ fixed-step simulation: while (acc ≥ 1/120 s) worldStep()      ← deterministic, frame-rate independent
 │     └─ player car: 2 physics sub-steps per tick (240 Hz) · 21 AI agents · race control
 ├─ interpolate render poses with α = acc / Δt                     ← smooth motion at 30, 60 or 144 Hz
 ├─ pit crew · LOD selection · cameras · particles
 ├─ HUD (DOM writes skipped when nothing changed)
 └─ render (mirror at ⅓ rate) → dynamic-resolution controller
```

## Engineering under hardware constraints

The target is a mid-range laptop with integrated graphics, which means:
- A **16.7 ms frame budget** at 60 Hz.
- One JavaScript thread shared by physics, AI and the UI.
- A GPU where **draw calls and fill rate run out long before triangle throughput.**

### Optimized physics and rendering pipelines

- **Fixed-timestep, interpolated simulation.** The world advances in exact 1/120 s ticks and the player's car in 1/240 s sub-steps, whatever the display does. Rendering interpolates between the last two physics states, so the car handles the same at 30 FPS as at 144 FPS and never stutters on uneven frames.
- **Cheap opponents, accurate player.** The 21 AI cars are point-mass agents that follow a racing-line speed profile, precomputed per circuit with a forward/backward grip-limited pass. Only the human-driven car pays for the full tyre model.
- **Three-level car LOD.** Full model within 55 m; within 300 m, a low-poly body plus a merged wheel set (one draw call); beyond that, the body alone.
- **Detailed car model, few draw calls.** The car is built in code from cross-sections when the game starts, merged into a handful of meshes, and each team paints its own livery on it.
- **Batching and instancing.**
  - Trackside meshes that share a material are merged into single draw calls at load.
  - Crowds, trees and every pit crew are instanced, so all crews on screen cost one draw call per pose.
- **No shader-compile hitches.** Every material is compiled asynchronously behind the loading screen (`compileAsync`) before the lights go out. That removed a 6-second freeze that used to hit mid-race when photo textures arrived.
- **Expensive effects are rationed.**
  - The picture finishing runs on High and Ultra only. Contact shading and wet reflections are computed at half resolution in small texture formats.
  - The rear-view mirror renders at ⅓ of the frame rate and reuses the frame's shadow map.
  - Rain is thousands of streaks moved entirely by the graphics card.
- **Self-checking dynamic resolution.** When frame time rises, the controller lowers render scale, then *measures whether that helped.* If it didn't, the bottleneck is the CPU, so it restores full resolution instead of blurring the image for nothing. It ignores background-tab timing and never drops below 0.75×.
- **No GPU memory creep between sessions.** Changing circuits now frees everything the old one uploaded. That covers geometry, instance buffers, materials and every per-circuit texture: the clones of the shared asphalt, grass and photo textures, signs, windows and foliage. The sky dome, star field and lighting-capture scenes are freed too. Shared originals stay cached.
  - Before the fix, every track change left about 26 textures behind on the GPU. On an 8 GB laptop that slowed track loads from about 6 s to over 50 s within one sitting.
  - Texture count now stays flat across repeated track changes.
- **A HUD that doesn't fight the GPU.** The HUD is 268 DOM elements refreshed up to 144 times a second.
  - Writes that wouldn't change anything are skipped, the minimap redraws at 20 Hz, and panels use CSS layout containment.
  - The HUD's cost fell from ~20 FPS to ~3 FPS.

### Engineered low-latency collision detection

- **Bounded detection latency.**
  - Barrier contacts are tested inside every 240 Hz physics sub-step (≤ 4.2 ms).
  - Car-to-car contacts are tested on every 120 Hz world tick (≤ 8.3 ms).
  - Even at a 330 km/h closing speed a car moves under 0.8 m per tick, less than half the 1.96 m contact distance, so contacts can't tunnel through.
- **Two-phase detection.**
  - A squared-distance broad phase (8 m) rejects almost every pair before any real maths.
  - AI-vs-AI checks run in 1-D track space (arc length *s*, lateral offset *d*).
- **Capsule narrow phase.** Each car is a chain of three circles (nose, centre, rear; r = 0.98 m). That makes 9 circle tests per pair, which resolves nose-to-sidepod and wheel-to-wheel contact without mesh intersection.
- **Predictive avoidance before detection.** Detection is the last line of defence, so every driver also looks ahead:
  - Every car ahead in, or about to enter, a driver's lane limits its speed, not just the nearest one. The nearest car is often the one alongside, which used to hide a car braking hard directly ahead.
  - A last-moment guard runs inside each AI car's motion step. It works out the deceleration needed to stop short of the car ahead (closing speed² / 2·gap, plus that car's measured braking), lifts for mild closing and brakes only when it must. It also refuses any sideways move into a car alongside, and gives way when one comes across.
  - AI-drive holds its side of a car it will draw alongside within ~1.3 s instead of letting the racing line sweep across it.
  - Each change was A/B-tested on the same seeded race starts. Opening-lap contacts went from 9 in 96 starts to 0 in 96, then held at 0 on 96 fresh seeds.
- **Physical response.** Contacts produce an impulse with restitution e = 0.25, plus a yaw torque from the contact point. Damage only counts above ~45 km/h of closing speed, and one crash scores as one damage event.
- **O(1) barrier collision.** The track compiler precomputes barrier offsets for every 2 m of track, so a wall check is one array lookup at the car's track index instead of a ray-cast against geometry.
- **Geometry that can't collide with itself.** A rasterised road-occupancy grid (Int16, 1.5 m cells) finds where another part of the circuit runs nearby. Run-off and terrain stop halfway, so one section's grass can never cover another's tarmac. It runs in ~45 ms per circuit.

### Utilized specific debugging tools to ensure frame-rate stability

| Tool | What it found |
|---|---|
| **In-engine section profiler** (`STATE.prof`) — per-frame time for simulation, cars, cameras, particles, HUD, audio and render | The cockpit-view slowdown wasn't in JavaScript at all: total JS was ~13 ms in a 22 ms frame |
| **`renderer.info` counters per camera** — draw calls and triangles for the main view vs the mirror | The mirror cost 4 ms of CPU every third frame → ⅓-rate refresh, shadow-map reuse |
| **A/B layer isolation** — hiding HUD panels one at a time and measuring FPS | Compositor and paint cost of DOM updates: ~20 FPS from the HUD, ~7 FPS from the minimap |
| **Automated FPS benchmark** — 5 scenarios × 2 phases, recording median, p95 and % of frames over 33 ms | Proves every fix, catches regressions |
| **Chrome DevTools Performance** — main-thread flame charts and GPU tasks | Shader recompiles behind the mid-race freeze |
| **Headless Node.js harness** — the real simulation code, no browser | Full-race, feature and geometry tests in CI-style runs |

**Measured result** (High preset, AMD integrated GPU, viewed from the back of the full 22-car grid; time to draw one frame, where 16.7 ms is 60 FPS):

| Scenario | 2000 × 1125 | 1600 × 900 |
|---|---|---|
| Monza, day | 18.2 ms | **15.4 ms** |
| Silverstone, heavy rain | 19.6 ms | **15.3 ms** |
| Las Vegas, night | 18.4 ms | **13.4 ms** |
| Singapore, night + rain | 23.1 ms | **15.6 ms** |
| Spielberg, cockpit camera | 19.2 ms | **14.0 ms** |

Dynamic resolution moves between these sizes by itself. The simulation adds about 1–2 ms a frame. Medium and Low draw a frame in about 7 ms.

## Verification & test results

| Test | Scope | Result |
|---|---|---|
| Full-race regression | Every circuit, 22 cars, complete race distance, headless | **24 / 24** finish with all cars, 0 NaN or errors |
| Feature suite | Flashback determinism, blue flags, wet/dry tyre strategy, track-limit penalties, penalties served in the pit box | **13 / 13** pass |
| Terrain integrity | Samples every 1.5 m across every road on every circuit, looking for run-off or terrain above the tarmac | **0** buried stretches (was 16 on 8 circuits) |
| Pit-lane geometry | Lane clearance to other track sections and garages on every circuit | Pass |
| AI-drive endurance | 10-lap runs on all 24 circuits on the shipped build, including a called-in refuelling stop | **0** wall hits, 0 off-tracks |
| AI-drive pace | AI-drive now uses 98% of the grip it estimates in clear air (95% as before when racing close to another car) and is less cautious in tight corners; 3-lap runs alone on all 24 circuits, then 144 seeded race starts from P12 (6 per circuit) | **0** wall hits, 0 off-tracks; 1–2.5 s a lap faster (Monaco −2.5 s, Silverstone −2.1 s, Monza −1.1 s); 0 contacts in the 144 starts |
| Opening-lap traffic | 528 race starts on the shipped build, all 24 circuits, 22 cars, player on AI-drive from P12. Of these, 288 are seeded and reproducible and 240 random. Every contact is logged with closing speed and lateral motion | **0 hard contacts, 0 damage**; 1 light touch in 528 starts (none in any of the 288 reproducible starts). Was 50 hard contacts per 48 starts before the AI braking, spacing and look-ahead rework |
| Pit-lane motion | Car heading vs. direction of travel sampled every tick through entry, box and exit on all 24 circuits | Worst slip **3.9°** (was 10°+), mean ≤ 0.25°; every car stops exactly in its box |
| Pit-lane timing | A 5-lap race on every circuit with every AI car stopping once: speed at the pit-entry speed line, time from Pit IN to Pit OUT (the 80 km/h zone, stop included), the whole pit road, the time a stop costs against staying out, and the time it loses from 300 m before the pit road to 300 m after it (pit lap minus the same car's next lap, the way the real stops are measured below). Speed at the line is checked against the circuit's own limit. Contact damage is off, so a puncture or a crash can't end the run in the middle of a stop. Run it with `node src/tests/pit_timing.js all` | Before: cars crossed the speed line at about 103 km/h on 20 circuits (157 km/h at Baku). After: **80.0 km/h or less on all 24**. Monza's 80 km/h zone is now its real 418 m (was 357 m): Pit IN to Pit OUT 24.5 s (was 20.3 s; real 2026 Italian GP clean stops 24.2–25.0 s), and a stop costs 22.0 s against staying out (was 18.6 s). Spa's pit lane rebuilt from OpenF1 telemetry of five clean stops at the 2026 Belgian GP (integrating their speed puts Pit IN to Pit OUT at 386–389 m; ours was 611 m): Pit IN to Pit OUT 23.0 s (was 35.2 s; real clean stops 22.6–23.3 s), and from 800 m before La Source to 500 m after it a stop costs 19.0 s (was 21.4 s; real 18.9–19.8 s) |
| Pit box timing | The game's stops at Spa and Monza against OpenF1 speed traces of five clean stops at the 2026 Belgian GP: from the limiter to a standstill, and from a standstill back to the limiter | Real: 3.1–3.4 s over 35–41 m to stop, 2.5–3.8 s (median 3.4 s) back to the limiter. Before: 2.7 s over 30 m, and 2.9 s. After: **3.1 s over 34 m, and 3.2 s**. A full 44-lap Spa race: pit lane median 23.1 s with 2.4 s stationary (real clean stops 22.6–23.3 s, 2.3–2.8 s stationary) |
| Pit-road bends | The speed limit through tight bends on the pit road, on all 24 circuits | Before, it used the centre-line's radius scaled the wrong way: cars crawled on the inside of a bend and pulled more than 1.1 g on the outside. Now it uses the car's own path. Austin's pit-entry bend no longer holds cars to 56 km/h at the speed line (now 79.8 km/h), and Spa's old lane round La Source took 2.5 s less; on the outside of bends Monaco's lane takes 0.4 s longer and Yas Marina's 0.8 s. Pit IN to Pit OUT on the other 20 circuits changes by 0.3 s or less |
| Landmarks | Every circuit loaded in the real renderer, each landmark photographed from the track | **24 / 24** circuits, 0 runtime errors |
| Qualifying board | Position sampled every 0.25 s through a qualifying session | Stable: no position until a lap is set, then moves only when a rival beats it |
| HUD layout | Every visible panel's on-screen box checked for overlaps at 1024×768, 1280×720 and 1366×768 | No overlapping panels |
| In-browser run (live site) | Each of the 24 circuits loaded from the published page and raced from the lights on AI-drive in the real WebGL renderer | **24 / 24**: 0 runtime errors, 0 contacts, landmark present, 7–12 ms median frame cost (GPU-synced) |
| Full races in the renderer (live site) | Complete race distance on AI-drive at Monaco, Monza, Singapore (night), Spa, Silverstone and Las Vegas, 11,000–15,000 rendered frames each | All finished: 0 errors, 0 contacts, 0 retirements; 6–7 ms per frame median throughput, worst 18-s chunk 10.8 ms |
| Car performance vs real F1 | Lateral g reached by speed band, peak braking, 0–100/0–200 km/h from a real race start (Monza, Silverstone, Suzuka, Monaco) | Lateral 2.4–3.0 g at 100 km/h, 4.1–4.9 g at 200, 4.8–5.7 g at 300; launch 0–100 in 2.4–2.5 s and 0–200 in 4.3–4.5 s on a flat grid, matching the AI field and real-world figures |
| Session memory | GPU textures counted after each of 10 back-to-back track changes (day and night circuits) | Flat at 39–54 (was +26 per change before the fix) |
| Spin recovery | Player car on AI-drive kicked into a full spin (yaw rate up to 6 rad/s) at high and low speed at Monza, Yas Marina and Monaco | Never travels backwards along the track (was up to 55 m before the fix); human drivers get a **WRONG WAY** warning |
| Yas Marina pit entry | Entry moved off the final right-hander, 150 m entry ramp, lane 597 m (was 502 m); car traced frame by frame through entry, box and exit | Smooth entry with no position jumps; slip 0.4° (was 1.6°); stops exactly in its box; full race 22/22 finishers |
| Yas Marina pit exit tunnel | The real cars' path from three stops mapped onto the game's track; one AI stop traced through it; time from Pit OUT to 300 m after the rejoin compared with the real cars' speed trace; the tunnel and both open cuts rendered in the browser | The pit lane is now on the right, as at the real circuit (it was on the left). Past Pit OUT the exit road dives, crosses under Turn 1 and comes up on the left, then merges where the real one does (0.145 of the lap, was 0.069). The car holds about 63 km/h in the tunnel as the real cars do; Pit OUT to 300 m past the rejoin takes 16.4 s (real 16.2 s); pit loss 22.6 s (real 21.7 s). No NaN, no cars in the ground |
| Driving styles | Every driver laps Monza and Suzuka alone with the same skill, so only the style differs (`tests/test_styles.js`) | **8 / 8** pass. Tight-line drivers sit further inside at the apexes (correlation with the style 0.91 Monza, 0.95 Suzuka), late brakers start braking 3–4 m later (0.87, 0.82), every driver's line and braking points move from lap to lap (0.16 m, 0.6–1.1 m), and lap times from style alone spread 0.44% at Monza and 0.58% at Suzuka. |
| TV cameras | Headless: every 2 m of all 25 circuits must be in clear view of a camera, shots must average over 90 m, and no camera may stand lower than a nearby fence. Run it with `node src/tests/test_tvcams.js` | **25 / 25** circuits, 0 m unseen |
| Wing level | AI-drive laps Monza and Monaco in the full physics on each wing level, then a race checks the AI field runs Auto. Run it with `node src/tests/test_wing.js` | **8 / 8** pass. Monza: low 88.64 s, standard 89.17 s, high 89.99 s. Monaco: low 80.13 s, standard 79.96 s, high 79.39 s. Auto picks low at Monza and high at Monaco |
| City buildings | Every wall style has its picture and its window grid, each city uses only known styles, and the ground under the houses is sound along the whole lap. Run it with `node src/tests/test_city.js` | **7 of 7 street circuits** |
| Pit lane by hand | A simple driver steers the player's car in from the track, stops on the marks and drives out, on every circuit; then walls, solid lines, wrong way, blocking, a stop off the marks, an unsafe release, a collision and an AI takeover are checked at Monza. Run it with `node src/tests/test_pitdrive.js` | **25 / 25** circuits with no penalty for a clean stop, all penalty checks pass |
| Telemetry and driver code | A 20-line line-following controller drives practice laps at Monza through `window.ot26Driver`; the 20 Hz recording, lap table, lap trace and CSV are checked, then a flashback, a driver that throws and out-of-range output. Run it with `node src/tests/test_telemetry.js` | **13 / 13** pass: two laps of 90.2 s (AI-drive 88.6 s, both on Monza's low-downforce wing), 3.3% of the time off the track, 20.00 Hz, every CSV row complete |
| Broadcast HUD | Commentary captions and proximity radar boxes checked against every other HUD panel at 1024×768, 1280×720, 1366×768 and 1920×1080, with and without the start lights | No overlaps |
| Engine sound | 34 s of the game's own audio output recorded at Monza with AI-drive: launch, all eight gears to 298 km/h, braking into the chicane. Pitch checked against the car's revs in every steady on-throttle moment, plus a scan for dropouts and clicks | Pitch matched the revs within 3% in 106 of 108 checks (median error 0.3%); no dropouts, no clicks, no clipping; 0.05 ms of main-thread time per frame |
| Engine loudness | The same 10 s drive (full throttle, lift-off, part throttle) rendered through the game's real audio chain in the browser, previous version against this one | +7.5 dB louder on average (about twice as loud) at Medium volume; no clipped samples even on High; over half the sound's energy now sits below 600 Hz (it was about 5%) |
| Pit lanes clear of scenery | Every circuit's world built in the browser, every scenery triangle (stands, landmarks, boards, gantries, trees, buildings) sampled against the pit surface cars drive on, from the entry ramp to the exit | 0 hits on all 24 circuits. Before the fix 20 circuits had something on the pit lane, including grandstands at Yas Marina, Monaco and Montreal |
| HUD colour stability | AI-drive laps at Monza, Monaco, Silverstone and Spa with every colour-coded HUD readout sampled 60 times a second, counting flashes (a colour that changes and changes back within 1/6 s) | Before: energy-flow arrow 2,675 flashes, braking coach 130, live delta 128, aero tag 14. After: 0, 1, 0 and 1. The live delta now interpolates between its 10 m reference points instead of jumping up to 0.3 s at each one |
| Racing-line colours | Colour patches on the racing-line assist on all 24 circuits | 108 flecks shorter than 8 m (brief red or yellow flashes at speed) merged away; 0 left |
| Active-aero flutter | The wing opening and closing again within 1/6 s on a brief lift, on four circuits | Gone: braking still closes it at once, but a lift or steering input must last 0.15 s and it waits 0.3 s before reopening. AI-drive lap times unchanged (all within ±0.06 s) |
| Every mode, every menu | The real menus and sessions driven in the browser: all 7 menu pages, all 42 settings options, the garage, time trial with all 10 cameras, every keyboard shortcut, flashback, the pause menu and replay, a qualifying-then-race weekend, retiring, split-screen, season mode, a wet race at Spa, a full race to the flag and podium, and a restart | 0 errors |
| Stewards and contact damage | Fault rules on staged contacts (rear-end, a car moving across, both moving in), then full races at Monza, Monaco, Silverstone and Budapest with a careless player who ignores traffic, plus a staged 50 km/h rear-end in the live game | Rear-ender and the car that moved across are blamed; both moving in is a racing incident; a long contact counts once. 10 incidents and 8 penalties across the four races, 5 AI cars damaged (up to 33 %), a damaged AI car boxing for a new nose, every incident decided before the result, every race finished with no NaN. In the live game: wing damage on both cars (22 % and 13 %), the investigation call, then a 10 s penalty |
| Scenery off the racing surface | Every circuit's world built in the browser; every triangle of every stand, barrier, fence, board, gantry, building and tree sampled against the tarmac between the white lines of every section of the lap, including the banking | **0 hits on all 24 circuits** (before: grandstands, barriers or boards on the road at 9 circuits, e.g. Monza, Mexico City, Shanghai, Austin) |
| Race vs the real thing | A full 53-lap Monza race (22 cars, player on AI-drive) measured the way the real 2026 Italian GP was reported: lap times, gaps at the flag, lapped cars, stops, retirements, Safety Car. Run it with `node src/tests/race_vs_real.js monza` (add `ALLCARS=1` for every car's pace) | Before the fixes: P3 +44.6 s and 18 cars lapped (real: +14.7 s and 4); the AI braked late and ran wide almost every lap and collected track-limit penalties; AI-drive got at least 5 blue-flag penalties; 2 cars finished on one compound; no retirements, no Safety Car. After (re-run with the pit-lane fix): fastest lap 1:23.3 (real 1:23.5), leader's typical lap 1:24.5, P2 +1.4, P5 +18.3, P10 +32.7, P15 +66.7 s (real +3.9, +19.3, +58.2, +79); **0 penalties**; every car on two compounds; 2 retirements with a Safety Car and a VSC (real: 3 with a red flag and a VSC); pit lane timed from Pit IN to Pit OUT 23.8 s with 2.4 s stationary (real clean stops 24.2–25.0 s). Still off: the midfield finishes closer together than in the real race, and no car was lapped (real: 4) |
| Race procedures | Headless: formation laps at Monza, Monaco, Silverstone, Spa and Baku from different grid slots, a player who never moves off the grid, a red flag and standing restart at Barcelona run to the flag, a black & orange flag obeyed and ignored, a pass off the track, the two-compound rule, and blue flags with AI-drive. Also played through in the browser | Field lines up in exact qualifying order with every car in its slot and none damaged (closest approach 2 m), the start follows the blue panels. The red-flag restart grid matches the running order, damage is repaired and the race clock carries on. The wing is replaced when obeyed and the driver disqualified when ignored. The place is handed back. AI and player stop for a second compound in time, one compound at the flag is a DSQ; AI-drive moves aside, a leader gets by it within 20 s from anywhere on the Monza lap (5–10 s), and a train let through draws no penalty. All **94 / 94** checks pass |
| AI spins | Staged hits on an AI car's rear corner at Monza, Silverstone and Spa, followed through to the rejoin, plus frames rendered in the browser | A 36–60 km/h speed difference spins the car; it stops within the run-off, turns round and rejoins at racing speed after 7–9 s, and the field gets past without contact. A 22 km/h tap doesn't spin it. Spinning another car always earns 10 s |

### Circuits against the real 2026 races

Every circuit checked against [OpenF1](https://openf1.org) data from its 2026 race weekend (2025 for Bahrain and Jeddah): the shape of the lap, its length, the number of laps, which side the pit lane is on, pole position and speed-trap speeds. A real race lap is fitted onto the game's track: 20 of the 24 match within 4–17 m on average. What was found and changed:

- **Length and laps:** every circuit is its official length, and the race distance matches the real one. Montreal's 2026 race stopped after 68 of its 70 laps; the game runs the full 70.
- **Pit lane side:** Monaco's pit lane was on the wrong side of the straight (now on the harbour side, with the swimming-pool section behind the garages) and so was Shanghai's (now on the left). Zandvoort's real pit lane is on the right too, but the game's 17 m main straight (about 12 m for real) leaves no room for it before the Hugenholtz banking, so it stays on the left.
- **Altitude:** air density now depends on the circuit. Mexico City (2,240 m) has 80% of the air at sea level, São Paulo 92%, Spielberg 93%: less drag and less downforce. Mexico City's top speed went from 344 to 357 km/h before the drag change below (real speed trap 361 km/h in the race).
- **Top speed:** cars were 20–40 km/h too fast at Monza, Las Vegas, Baku and Spa. Straight-mode drag is up 30% (CdA 0.60 to 0.78). Against the qualifying speed traps the game's top speed is now a median 21 km/h above them, from 36. Some gap is expected: the trap is one point on the lap and the game figure is the lap's highest speed.
- **Lap times:** each circuit's surface grip is set from its real pole, kept within ±7% (about the spread between real surfaces). The game's pole (the fastest team's car and driver, simulated flying lap) is now within 0.5% of the real pole on 15 circuits. It is still 1–2.3% off where the grip reached its ±7% limit: Barcelona, Austin, Shanghai, Silverstone and Yas Marina are slow, Monaco fast. Bahrain and Jeddah are compared with 2025 cars, and São Paulo's 2026 qualifying was wet.

| Circuit | Real: pole · quali speed trap (km/h) | Game before: pole · top speed | Game now: pole · top speed | Grip · auto wing |
|---|---|---|---|---|
| Melbourne | 1:18.518 · 294 | 1:17.704 (-1.0%) · 353 | 1:18.558 (+0.1%) · 341 | 1.003 · standard |
| Shanghai | 1:32.064 · 308 | 1:34.080 (+2.2%) · 352 | 1:33.721 (+1.8%) · 311 | 1.07 · high |
| Suzuka | 1:28.778 · 282 | 1:27.214 (-1.8%) · 351 | 1:28.817 (+0.0%) · 340 | 0.982 · high |
| Sakhir | 1:29.841 (2025) · 318 | 1:30.332 (+0.5%) · 360 | 1:31.479 (+1.8%) · 344 | 1 · low |
| Jeddah | 1:27.294 (2025) · 333 | 1:29.680 (+2.7%) · 358 | 1:30.814 (+4.0%) · 344 | 1 · low |
| Miami | 1:27.798 · 323 | 1:26.266 (-1.7%) · 344 | 1:27.885 (+0.1%) · 333 | 0.955 · high |
| Montreal | 1:12.578 · 318 | 1:12.534 (-0.1%) · 343 | 1:12.690 (+0.2%) · 336 | 1.034 · standard |
| Monaco | 1:12.051 · 281 | 1:09.866 (-3.0%) · 322 | 1:10.771 (-1.8%) · 318 | 0.93 · high |
| Barcelona | 1:14.679 · 332 | 1:17.228 (+3.4%) · 352 | 1:16.394 (+2.3%) · 343 | 1.07 · standard |
| Spielberg | 1:06.113 · 316 | 1:06.745 (+1.0%) · 345 | 1:06.396 (+0.4%) · 340 | 1.07 · standard |
| Silverstone | 1:28.111 · 300 | 1:30.541 (+2.8%) · 337 | 1:29.200 (+1.2%) · 335 | 1.07 · low |
| Spa-Francorchamps | 1:44.361 · 309 | 1:41.808 (-2.4%) · 353 | 1:44.406 (+0.0%) · 330 | 0.981 · low |
| Budapest | 1:17.207 · 329 | 1:17.166 (-0.1%) · 344 | 1:17.256 (+0.1%) · 337 | 1.014 · high |
| Zandvoort | 1:11.163 · 308 | 1:12.878 (+2.4%) · 344 | 1:11.479 (+0.4%) · 338 | 1.07 · high |
| Monza | 1:21.786 · 330 | 1:18.798 (-3.7%) · 364 | 1:21.707 (-0.1%) · 344 | 0.944 · low |
| Madrid | 1:31.824 · 297 | 1:32.838 (+1.1%) · 316 | 1:31.766 (-0.1%) · 306 | 1.053 · high |
| Baku | 1:42.526 · 324 | 1:40.060 (-2.4%) · 360 | 1:42.492 (-0.0%) · 345 | 0.932 · low |
| Sepang (Bahrain GP) | 1:35.130 · not used | new circuit | 1:35.222 (+0.1%) · 337 | 1.05 · high |
| Marina Bay | 1:31.373 · 302 | 1:29.185 (-2.4%) · 338 | 1:30.752 (-0.7%) · 330 | 0.93 · high |
| Austin | 1:34.035 · 326 | 1:37.009 (+3.2%) · 328 | 1:35.838 (+1.9%) · 317 | 1.07 · high |
| Mexico City | 1:16.514 · 350 | 1:16.790 (+0.4%) · 344 | 1:16.627 (+0.1%) · 344 | 1.034 · high |
| Sao Paulo | 1:26.745 (wet) · 247 | 1:08.676 (-20.8%) · 353 | 1:10.142 (-19.1%) · 341 | 1 · high |
| Las Vegas | 1:33.893 · 303 | 1:30.174 (-4.0%) · 362 | 1:33.031 (-0.9%) · 341 | 0.93 · low |
| Lusail | 1:21.695 · 320 | 1:23.228 (+1.9%) · 360 | 1:21.790 (+0.1%) · 338 | 1.07 · high |
| Yas Marina | 1:23.956 · 307 | 1:23.608 (-0.4%) · 341 | 1:25.080 (+1.3%) · 323 | 1.027 · high |

### Pit lanes against the real races

Each circuit's pit lane is rebuilt from [OpenF1](https://openf1.org) data for its 2026 race (2025 for Bahrain and Jeddah, which have no 2026 race data there). For each circuit the numbers come from the clean stops (2.0–3.4 s stationary): the time from Pit IN to Pit OUT; the speed limit and the length of the limited zone, found by integrating the speed of three of those cars over the stop; where the pit road leaves and rejoins the racing line, from the cars' positions, carried onto the game's track by matching corners; and the time a stop loses from 300 m before the pit road leaves the track to 300 m after it rejoins, pit lap minus the lap before. The game is measured the same way by `node src/tests/pit_timing.js <circuit>`.

| Circuit | Real: Pit IN to Pit OUT · time lost | Game before | Game now |
|---|---|---|---|
| Melbourne | 18.5 s · 24.2 s | 18.3 s · 17.4 s | 18.2 s · 19.1 s |
| Shanghai | 23.2 s · 24.5 s | 18.6 s · 16.9 s | 22.9 s · 20.3 s |
| Suzuka | 23.6 s · 22.6 s | 19.5 s · 18.8 s | 23.5 s · 22.3 s |
| Sakhir | 24.7 s · 22.9 s | 18.4 s · 18.0 s | 24.6 s · 23.3 s |
| Jeddah | 20.5 s · 18.9 s | 20.4 s · 19.8 s | 20.9 s · 21.4 s |
| Miami | 23.0 s · 20.2 s | 18.5 s · 17.4 s | 22.5 s · 22.4 s |
| Montreal | 24.7 s · 20.8 s | 16.0 s · 15.6 s | 23.9 s · 22.5 s |
| Monaco | 24.9 s · 19.8 s | 17.6 s · 16.2 s | 24.3 s · 21.4 s |
| Barcelona | 22.5 s · 23.3 s | 16.7 s · 16.0 s | 22.2 s · 22.4 s |
| Spielberg | 21.5 s · 21.0 s | 15.9 s · 15.2 s | 21.5 s · 19.8 s |
| Silverstone | 29.0 s · 20.5 s | 19.7 s · 17.1 s | 29.9 s · 23.3 s |
| Budapest | 21.9 s · — (car data unusable) | 16.0 s · 14.9 s | 21.6 s · 19.6 s |
| Zandvoort | 18.0 s · 19.2 s | 16.0 s · 16.0 s | 17.7 s · 19.5 s |
| Madrid | 31.5 s · 25.2 s | 18.8 s · 16.4 s | 32.1 s · 26.1 s |
| Baku | 20.7 s · 24.1 s | 19.9 s · 21.1 s | 20.4 s · 19.3 s |
| Singapore | 24.2 s · 22.8 s | 17.4 s · 16.2 s | 23.9 s · 22.3 s |
| Austin | 24.2 s · 20.9 s | 18.8 s · 14.0 s | 24.4 s · 18.5 s |
| Mexico City | 22.6 s · 22.0 s | 15.9 s · 15.5 s | 22.8 s · 20.1 s |
| São Paulo | 24.5 s · 25.0 s | 16.0 s · 15.7 s | 24.4 s · 24.8 s |
| Las Vegas | 22.1 s · 21.2 s | 20.5 s · 20.3 s | 21.4 s · 20.5 s |
| Lusail | 28.5 s · 27.0 s | 18.6 s · 18.1 s | 28.3 s · 24.9 s |
| Yas Marina | 21.6 s · 21.7 s | 19.9 s · 16.4 s | 21.8 s · 22.6 s |

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle / brake / steer | W / S / A, D | RT / LT / left stick |
| Gear up / down | E / Q | RB / LB |
| Overtake mode | Space | A |
| ERS mode | R | B |
| Straight mode (manual aero) | X | X |
| Camera | C | Y |
| Pit plan: next tyre | P | Back |
| Pit limiter (80 km/h) | I | L-stick press |
| Pit plan: front wing replace / keep | O | — |
| Brake bias − / + | [ / ] | D-pad right |
| Flashback | F | D-pad left |
| Reset car to track | Backspace | D-pad down |
| Racing line · HUD · mute | L · H · M | D-pad up (line) |
| AI drive on / off | F8 | — |
| Commentary on / off | K | — |
| Pause · back to results after the cool-down | Esc | Start |
| Menus | Tab / Enter | D-pad / A |

A second local player drives with the arrow keys or a second gamepad.

## Run it

- **Online:** open <https://calebjohndan-hoop.github.io/overtake26/>. Chrome or Edge is recommended, and a gamepad or wheel is optional.
- **Locally:** download `index.html` and open it. You need an internet connection the first time, for Three.js and the optional photo skies and ground. If the photos fail to load, the game falls back to its own textures.
- **From source:** the game's code is in [`src/`](src/): the ten modules (`p0_style.html` to `p9_menu.js`), the team and circuit data and the build script. `python src/assemble2.py index.html` rebuilds the single-file game. The headless tests are in [`src/tests/`](src/tests/) and run with Node, for example `node src/tests/test_stewards.js`.

## Security

- **Only the game's own code runs.** A content security policy, written by the build with fingerprints of the game's two scripts, blocks any other script in the page.
- **Libraries are checked.** Three.js and PeerJS must match a known fingerprint, or the browser refuses them.
- **Nothing from outside is trusted.** Names, chat, race data, circuit files and saved settings are reduced to plain text and sane numbers before use (`node src/tests/test_netsafe.js`).
- **Lobbies limit abuse.** Random room codes, at most 90 messages a second per guest, no connections beyond a full lobby.
- **What stays visible:** online play connects players directly, so they can see each other's IP address.

## Drive it with your own code

Set `window.ot26Driver` in the browser console to a function, and it drives player 1's car instead of the keyboard or pad, 120 times a second. It gets the car's state in track coordinates and returns the pedals and steering. The pause menu's driver aids still apply. Set it back to `null` to take over again. A driver that throws is switched off.

```js
window.ot26Driver = o => {   // o.s, o.d (m left of the centre line), o.v (m/s), o.heading (rad, + = left), o.lineD, o.ahead[k] = { dist, curvature, lineD } every 10 m
  const look = o.ahead[Math.min(19, Math.round(o.v * 0.025))];
  const steer = 0.15 * (look.lineD - o.d) - 4 * o.heading + o.v * o.v * look.curvature / 32;
  let vMax = 95;
  for (const a of o.ahead) vMax = Math.min(vMax, Math.sqrt(2.6 * 9.81 / Math.max(Math.abs(a.curvature), 1e-4) + 40 * a.dist));
  return o.v < vMax - 2 ? { thr: 1, brk: 0, steer } : o.v > vMax + 2 ? { thr: 0, brk: 1, steer } : { thr: 0.4, brk: 0, steer };
};
```

This one laps Monza in about 90 s. With the Telemetry CSV it is a test bench for your own controllers (pure pursuit, MPC, a trained policy).

## Built with

Vanilla JavaScript ES modules · Three.js r170 (WebGL 2, PBR, shadow maps, InstancedMesh) · Web Audio API (AudioWorklet) · Gamepad API (with rumble) · WebRTC data channels via PeerJS · BroadcastChannel · Node.js test harness · Python build script.

## Credits & data

- **Circuit centre-lines:** [OpenF1](https://openf1.org) lap telemetry and the [TUMFTM racetrack database](https://github.com/TUMFTM/racetrack-database).
- **HDRI skies and ground textures:** [Poly Haven](https://polyhaven.com) (CC0).
- **City walls and shopfronts:** our own AI-generated pictures, made with [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) (MIT) and [Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) (Apache 2.0). They show no real building.
- **Libraries:** [Three.js](https://threejs.org) (MIT) and [PeerJS](https://peerjs.com) (MIT).

<div align="center"><sub>An engineering portfolio project — real-time simulation, rendering and networking under real hardware limits.</sub></div>
