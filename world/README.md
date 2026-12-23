# world/ — the 3D island (v5)

Open `world/index.html` through a local server, for example `python -m http.server 8766` in `flight-portfolio`,
then go to http://localhost:8766/world/. Add `?debug=1` to get `window.game`.

## What it is
You start on foot. Walk to the yellow truck and press **E** to drive. At the airstrip, walk to the jet and press **E**
to fly. One road loops the island past ten stops; pull onto a stop's pad and press **E** to go in. Five people on the
stops hold the five parts of the résumé (`site.js` → `home.sections`); press **E**
next to one to read it. Coins are for fun. R respawns, Esc or E closes a panel.

## Engine: Bruno Simon's folio-2025 (MIT)
`decoders/draco/` (Google Draco decoder) and `decoders/basis/` (Binomial Basis Universal transcoder): copied unchanged from folio-2025's `static/`, Apache-2.0, licence and notice files beside them.
`engine/` holds files from https://github.com/brunosimon/folio-2025 (`sources/Game/`), licence in
`engine/LICENSE-folio-2025.md`. They run without a build: `index.html` has an import map that points every package
they import at jsDelivr:
- three 0.187: `three/webgpu`, `three/tsl` and the addons
- gsap, camera-controls, seedrandom, normalize-wheel
- Rapier 0.19.3 compat

Copied as-is: Events, Time, View, Player,
Physics/PhysicsVehicle, Inputs/* (keyboard, gamepad, pointer, wheel, touch nipple, interactive buttons),
utilities, threejs-override.

Changed (each marked `[world patch]` in the code):
- `Game.js` is ours. It has the same name so his imports resolve. It boots the engine in his order and stubs the
  systems we did not port: audio, achievements, tracks, weather, water and the rest.
- `Player.js`: drives only when `game.mode === 'drive'`, and only then moves the camera and touch joystick. The
  suspensions (Space, the touch tap) also act only while driving, so the parked truck no longer hops when the walker jumps.
- `View.js`: the focus point follows height too, and `game.cameraOverride` lets the jet's chase camera take over.
  `zoom.modeOffset` is added to the zoom ratio (Modes.js sets 0.35 on foot, easing to 0.2 at a run: about 25–27 m).
  The radius cap is his 30 m again (it was 42 m from 25 Nov to 28 Nov).
  The radius cap is 42 m, not his 30, because our jet and runway are about four times his car.
- `Viewport.js`: the pixel-ratio cap is 1.5 (his 2) and is set once, so `game/Perf.js` can lower it.
- `Rendering.js`: keeps `scenePass` and `scenePassColor`, so Perf.js can drop the multisampling, the edge blur or the
  bloom on slow GPUs. No `powerPreference` on Windows (Chrome ignores it there and warns). The bloom has 2
  mips at every quality (his 5 on desktop): each mip is two more full-screen passes, ~10 ms of CPU a frame for 5 here. The three
  Inspector is imported only with `#inspector`. `drawing` is true while a frame renders: Game.js skips the water's
  screen copy outside a frame (the shader compile), which three reported as a bgra8/half-float format error.
- `Physics/Physics.js`: fixed and sleeping bodies are skipped, and a body's damping is set only when it goes in or out
  of the water (it was three WASM calls for each of ~900 bodies a frame). Below 30 fps the step is split so no step is
  longer than his longest (2/30 s scaled).
- `Objects.js`: a sleeping body is skipped (no position read); a body more than 2.5 m under the terrain is reset like one that fell below the water depth.
- `Passes/cheapDOF.js`: 10 blur taps per pixel, not his 25, and none in the middle band where the blur is 0 (three's
  hashBlur inlined; the taps read level 0, as a branch needs).
- `Ticker.js`: delta is never negative, and a zero-length frame is skipped. Either one panics Rapier. `maxDelta` is
  1/10 s (his 1/30), so the game keeps real time down to 10 fps instead of running in slow motion under 30 fps;
  Physics.js substeps and Juice's springs step in 1/30 s pieces.
- `Materials/MeshDefaultMaterial.js`: his shading model, copied. Patches: the water band is off by default,
  `flipBackNormals` lets grass keep an up normal on both sides, and emissive is added for the hover glow. The reveal
  is on, as in his (it was off until 2026-11-25).
- `Materials/MeshGridMaterial.js`: his grid material, copied unchanged (the dark grid around the opening disc).

Not used from his repo: his world (`World/`, all `Areas`), his server and multiplayer, BlackFriday, and anything in
`static/` that is not listed under Art below. The full download of his sources is
kept read-only in `../vendor/folio-2025/` for reference.

## Ours (`game/`)
- `Perf.js`: eight quality tiers (`LEVELS`), each a whole state, so `apply(i)` goes either way: pixel ratio 1.5 → 1.25
  → 1; the moving shadow map every other frame at 1024; no edge blur; no multisampling (`Rendering.scenePass`); pixel
  ratio 0.75; no bloom. A discrete GPU (adapter info: NVIDIA, Intel Arc) starts at tier 0, anything else at tier 4
  (pixel ratio 1, half-rate moving shadows, no edge blur), which holds about 60 fps on an AMD 780M (measured
  2026-12-01; the full look ran 25–35 ms there). From 1.5 s after the reveal it times 1 s windows of real frames, with
  the GPU's own time where timestamp queries exist: a median over 20 ms steps down one tier (two over 40 ms), but not
  into the pixel-only tiers (6, 7) unless the GPU takes over 45% of the frame (two slow windows in a row; without
  timestamp queries the frame time decides). In the first 15 s a window with
  headroom (p75 under 17.5 ms) tries one tier up; a slow window after that steps back and ends the trial. After that it
  checks every 3 s: it steps down when it must, and a tier lost in a busy moment comes back after three calm windows
  in a row (GPU p75 under 8 ms with frames holding 60 fps), at most twice and never above where it started, and never again once a way back fails,
  so it cannot oscillate. `?tier=N` pins a tier.
- `Shadows.js`: the sun's drop shadows in two maps. Still casters (buildings minus their `LIVE_PARTS`, the hangar minus
  its doors, the course minus its flags, the desk, signposts, trees, bushes, flowers, lamp posts) sit on layer 3 and are
  drawn into the sun's own map (2560², ±50 m) only when the view has moved 10 m, the sun has turned 0.005 rad, or
  `Shadows.dirty(frames, x, z)` is called inside its box (a house's Juice squash while it is over 0.004, the hangar's
  fades), then every other frame; about once a second on foot or driving. A tree's sway is not followed (the truck brushes
  trees all the time, and redrawing the still map for it cost the truck ~10 ms a frame): its shadow keeps the rest pose. Everything else stays on
  layer 0 and is drawn every frame into a second light's map (2048², ±40 m, intensity 0: only its shadow is read).
  MeshDefaultMaterial multiplies both. Both boxes snap to their texels. The view camera shows layer 3 whenever it shows
  layer 0, and Juice's raycaster tests every layer.
- `Batch.js`: merges static meshes that share a material into one draw call (the course's rock and dark posts).
  `mergeStatic(root, live)` does it for a whole placed model: Game.js runs it on every building (Room doors and
  Stage houses), the truck's body and the jet's airframe before Modes.start, leaving the parts that move, glow or are
  looked up by name (`LIVE_PARTS` in Game.js; the truck's wheels). About 340 fewer objects and draw calls.
  Parts whose material is a plain colour (Look tags it `userData.bake`) get that colour written into their vertices and
  share one material per model (`Look.bakedMaterial`), so a building is one or two draws. Also merged this way: each truck
  wheel, the jet's gear, the desk (not its `Screen`), the mailbox (not its `flag`), the chest (not its `Lid`), the blimp
  and every signpost (its boards' text shares one canvas, a row each, so post, planks and faces are two draws). `instance(scene, meshes)` draws copies of one part that move on their own (the explosive crates) as one
  InstancedMesh, copying each hidden copy's world matrix in before every frame (sent only when one moved).
  Every instance matrix uses StaticDrawUsage and is flagged when it changes: three's WebGPU backend resends a
  DynamicDrawUsage buffer on every draw (`Attributes.update`), which sent every tree's matrices (~0.5 MB) each frame. The coins are one InstancedMesh
  (`Stage.syncCoins`) and the runway markings one mesh.
  `mergeSkinned(root, bones, skip)` does the same for a model whose parts turn on hinges: one SkinnedMesh per
  material, each vertex bound to the nearest hinge node above it (a bone; `root` for still parts), so the nodes keep
  turning as before and the GPU moves the vertices. Game.js runs it on the jet (37 hinges: ~110 draws with the shadow
  pass down to ~25; the ladder, the pilot and its face stay apart) and on his car's four wheels (32 draws to 4).
  `CarVisual.parkedCopy` clones the wheels with SkeletonUtils so the copy gets its own bones.
- `Reveal.js`: the hand-off from loading to play, with no opening animation (the ring, disc, grid and "Click to start"
  label were removed 2026-12-01; the front page's wipe is the intro). When the world is ready it seats the person beside
  the jet, puts the camera on them at zoom 0, sets the `wandering` input filter and runs `game.reveal.then()` callbacks
  (HUD, quests, rooms, tokens, sound). `?skip=1`, `?go=`, `#skip` and `#from-<door>` skip the seating. The page loader
  (`#10131f`, the colour the wipe ends on) fades out over the scene; a thin bar shows only after 1.5 s of loading.
- `Places.js` (28 Nov): every place, door and the name shows far out as a 16 px round marker in its colour, which
  opens into its one-word label as you close in (ranges by mode: foot 60/30/14 m, truck 120/55/22, glide 220/110/60,
  jet 320/160/80). Hidden places show only a '?' (45/70/100/120 m); found, the '?' shrinks and the label pops with
  his InteractivePoints timing. In the truck and the glider a marker ahead but off screen waits at the screen's edge
  on the line toward it. Markers hide while a panel, the map, the desk, the room or a door transition is up.
  `places.addPlace({ id, name, color, lift, at(out), spot(), find })` registers more. `places.here()` is the glider
  while gliding (so is `Modes.activePosition()`). Tick 10.
- Older notes on `Places.js`: wayfinding. A floating label (the stations' sprite style) over the computer, the jet, the truck, the
  race start and the blimp, hidden during the opening. An arrow at the screen's edge points to what the current quest
  needs (`site.js` → `world.quests[i].at`; "people" means the nearest one not met yet).
- `Map.js` (class `IslandMap`): M or the Map button. The island is drawn once on a canvas from our own `height()`,
  roads, runway, houses and the lap's gates, turned 45° so up on the map is up on screen. The road's ten stops come
  first, as husam.world's "The road" (`.a-road`: a row per stop, `.a-stop` with `.a-stop-tab`, `.a-stop-name`,
  `.a-stop-line` from `site.js` → `world.stops.lines`, and `.a-stop-go` "Drive there"; pins `.a-pin-stop`); Drive there
  puts you in the truck on the road just before it (`Stops.travel`). The others are `.a-more` / `.a-place` / `.a-pin-place`.
  The drawing shows the road dark with its dashed centre line and the plazas pale. Then the jet, the truck, the computer, the race and the name;
  their Go puts you beside them (a wipe); in flight the pins are off. After his `Map.js` (a painted
  map there). Sound moved from M to N.
- `Layout.js` (1 Dec, after husam.world, measured in `.claude/shots/husam/SPEC.md`): the island's plan as plain data with
  no imports (node can load it; `Stage.js` re-exports all of it). One closed Catmull-Rom road, 8 m wide and 742 m round
  (`ROAD`, `roadAt(s)`, `nearestRoad(x, z)`): out of the start hangar's roll-up door, east along the airfield with a gentle
  wave, then 35-45 m in from the shore up the east side and along the far shore, swinging in round the foot of the high
  ground, and back down the west side. `Stage.setRoads` lays it as husam.world's road on Bruno's ground: dark asphalt
  (Look's runway grain and tyre tracks) over a slab shoulder, and one vertex-coloured mesh of paint (red and white kerbs
  on bends tighter than 48 m, a cream edge line on the straights, a yellow dashed centre line), with no paint across a
  stop's mouth, the start's apron or a painted name. Each plaza is a rounded slab rectangle (Ground.js `rects`). Ten stops in a set order (`STOPS`), each a plaza
  beside the road (his: `edge = 4.8 m`, pad at edge + 3.4, the place at edge + 0.66 × depth, facing the road) with a
  spawn 9 m before its pad facing along the loop: Hangar (s 38), Garage (102, Research's person), RF lab (166),
  Mission control (236), CS-37 site (304, Leadership), Falcon Bullets with the matcher beside it (372, Building),
  Studio (440), the Square with the fountain at the hill's foot (508, Honors), My room, the cabin (578, Outside the
  classroom), the Mailbox (650, last). `HIDDEN_SPOTS`, `STATION_SPOTS`, `PLAZA`, `MAILBOX_SPOT` and `OLD_HANGAR` all come from the stops.
  The terrain: rolling ground with a soft floor at 1.2 m (no sea inland), a high ground inside the loop (`HILL`, 13 m),
  a pond (`POND`), headlands out by the shore, the airfield levelled to 52–68 m north of the runway. The road's height
  is the ground under it smoothed along it (max grade about 7 %); `RF` is a 3 m field of distance-to-road and road
  height that `height()` blends the ground into within 17 m, and each plaza (`PADS`) is levelled at the road's height.
  `SIDE` names the land between, where the tokens, the chest, crates and bricks are.
- `Stops.js` (1 Dec, after husam.world's stops, his `index.html` 3318–3393, 3933–3948, 4140–4190): one merged draw of
  the painted pads (a rounded box line and a diamond that breathe, `sin(t × 2.4)`) and one fill that grows under you;
  one draw of the names painted on the road 14 m before each pad with an arrow to its side (Barlow Condensed, cream at
  85 %). Within 3.2 m of a pad below 12 m/s (kept to 5 m, and 2.2 s after you roll off within 10 m), on foot or in the
  truck, his exit sign springs up (`world/stops.css`: "Exit N", the name, "Go in" with its key; the mailbox reads
  "Last stop"). Enter, E or F goes in: his 1.2 s power2.inOut camera move toward the place, at 480 ms a circle of the
  place's colour from it over the screen with its name, at 1.25 s the room (`Room.enter`; the wipe holds up to 15 s for a
  room still loading, then fades). Esc or Back in that room: a sky-coloured circle, then you (and the truck) on the road
  9 m before the stop facing along the loop (it wraps `room.close`). The Square opens Honors, the Mailbox its letter.
  `travel(stop, fade)` is the map's Go; `next()` the next stop ahead not visited (the quest arrow's fallback). Visiting
  every stop unlocks Explorer. It wraps `modes.action` (the sign is the prompt). Words: `site.js` → `world.stops`.
- `Stage.js`: the island built in code:
  - terrain mesh plus a Rapier heightfield on the same grid
  - sea, roads, runway and trees
  - houses that fade when they hide you from the camera
  - knock-over bricks, coins and clouds
  - respawns
- `Walker.js`: the person: a Rapier kinematic character controller with walk, run and jump animations.
  - Its face is a screen (`Face.js`): a canvas on a framed, unlit plane on the torso. It blinks and glances, and
    `Walker.react(kind)` changes it for a moment (wince, dizzy, wet, happy, grin, shock) and may put a line from
    `site.js` → `world.robot[kind]` in its own dark bubble (`Hud.me`). One line per 6 s at most (hits and crashes
    1.5 s), each kind on its own cooldown, never the same line twice in a row.
  - Reactions: explosions (`Explosions.explode`), jet crash and splash (`Jet.crash`), bail-out (`Modes.leave`),
    glider landing (`Glider.land`), coins, hard landings, a fast truck run, going in at a door, a lap (`Course.lapDone`).
  - The five people remember a crash or explosion within 80 m for a minute and mention it next time
    (`home.sections[i].heard`), and greet you once when you arrive in the truck.
  - After 1.2 s standing still, the robot turns to face the camera.
- `CarVisual.js` (V7, 1 Dec): Bruno's own car (`static/vehicle/default-compressed.glb`, MIT, copied to
  `world/bruno/vehicle/vehicle.glb`) on his `PhysicsVehicle` chassis, a port of his `World/VisualVehicle.js`. Chosen over
  husam.world's code-built wagon and our old Blender pickup by screenshots in the world (`.claude/shots/car-v7/`): it is made
  in his palette and gradients, so it sits in his art. It starts in the start hangar (`Stage.js` → `START_TRUCK`).
  - His four wheel containers ride the physics wheels with his easing; his struts stretch with the suspension; the
    wheels lock while braking. His paint (`redGradient`) and his emissive radial gradients for the lamps.
  - His blinkers (0.8 s on and off while you steer), stop lights and orange back lights on the brake, white back lights
    in reverse. Boost: his energy cells drop in, the core turns purple, and two trails leave the back corners.
  - Ours: night beams and a pool of light on the ground (Look's `nightUniform`, not drawn by day), running tail lights
    by night. Handling is his tuning (steering 0.5, as husam.world keeps it).
  - Game.js merges `carVisual.model` (the body); the cells and the wheels hang beside it, since they move.
- `hangar.html`: a redirect to `index.html?go=hangar` (the front of the runway hangar). The hangar is no longer a page
  or a room: see `HangarDoors.js`.
- `HangarDoors.js` (3 Dec): the runway hangar at the road's first stop (`garage.glb`, `OLD_HANGAR`) is walked or
  driven through, in the world: sliding leaves at both ends open as you come up to that end and stay open while you
  are inside; no portal, no fade, no room. Its `world.doors` entry stays in `room.doors` marked `walkIn` (map, stop
  name, place label), but has no sign, E or Juice target, and its stop's pad shows no exit sign. Inside, the side work
  (`site.js` → `world.hangar.things`: the NASA SUITS lectern and the VIBRNET easel (past work; VIBRNET stands on the model's `ncrc` easel, copied at load through `SPARE`; a stand with no words in site.js is removed), the NCUR and WRHC poster easels, `Thing_<key>`
  with `Screen_<key>` in the model, the picture drawn from the words on a canvas; at night a copy of the picture laid
  over it, `ScreenGlow_<key>`, adds `NIGHT_GLOW` × Look's night level so it reads in the dark) opens its card with E or a click, on
  foot or from the truck (`Hud.panel`). Colliders: the arch as ten slabs, the gables, the leaves, the things, the
  crates and the annex. While you are inside, or the camera is under the arch, `Chase.js` keeps the camera under it.
  Every door now leaves `#from-<id>` on the world's address before it navigates, so Back (or that link) skips the
  opening and puts you at that door with "Back on the island" (`Room.arrive`, as husam.world's `#from-` return).
- `Mailbox.js`: the letter, after husam.world's mailbox (measured: 2.5 s rate limit, 260 ms before it opens, a
  `rgba(35,38,46,.45)` backdrop, a `min(470px,100%)` card with an ink outline, a 7 px offset shadow and a 10 px airmail
  stripe, a .55 s spring in from `translateY(40px) rotate(-4deg)`, "Copied" for 1.6 s). Our own mailbox from
  primitives at (−88, −95); the truck bumps it open, or E on foot. Words: `site.js` → `world.mail`.
- `Minimap.js`: the round map in the top right (after Fortnite), drawn from Map.js's picture. Found places carry a diamond and
  their name; a hidden one is a faint dashed circle near it. Close to a hidden place (70 m) or the next lap gate (140 m)
  a ring pulses out with a ping, from 1.6 s down to 0.35 s. `Places.js` finds the cabin and the doorways within
  16–34 m (by mode) and keeps them in localStorage `oscar-world-found`. The M map shows the same circles and travels
  only to found places, with husam.world's fade (sky colour, .35 s in, move at 380 ms, .35 s out). CSS: `explore.css`.
- `Glider.js`: a bail-out leaves you under a hang glider (mode `glide`). A/D turn,
  W dives, S flares, about 5:1. On land you are on foot where you touch down and the truck is parked beside you; on
  the sea or a rock you are put on the nearest beach. After a bail-out the empty jet noses over and crashes, then
  is parked at the airstrip again with no wipe. A crash with you aboard has no glider: after the fireball you are back on
  foot by the jet in the start hangar (`Jet.crash`, toast `world.jet.crash[reason]` + `world.jet.back`).
- `JetVisual.js` (made by `JetLights.js`): the jet's moving parts, after his `World/VisualVehicle.js`. The model
  (`bake_models.py` `jet()`) keeps each moving part as its own node pivoted on its hinge, with glTF extras `hinge` (axis
  in the model's space), `swing`, `slide` and `radius`; they are read from the loaded GLB because his
  `Object3D.copy` (`engine/threejs-override.js`) drops userData from clones. Rest pose: gear down, doors open, canopy
  shut. Ailerons, stabilators (also as tailerons) and rudders follow the stick (or the bank and pitch while `JetTaxi`
  flies); the doors open and the legs swing down over 1.6 s when Jet.js sets `gearDown`, legs first going up; struts
  hang out in the air and squash on touchdown; wheels spin and the nose wheel steers; flaps with the gear, the spine
  airbrake on the brake and the roll-out, nozzle petals with the throttle, an afterburner core from orange to his
  boost pink. The canopy opens while the jet stands empty, the ladder hangs on the right sill, and the robot pilot
  wears the walker's own Face.js screen. Paint is his gradient (warm white, his redGradient) times the baked AO.
  Moving meshes get their own `onBeforeRender`, so `Batch.mergeStatic` leaves them unmerged. Rebuild: the Blender
  command above with `-- tools/models-src jet`, then gltfpack `-cc -kn -km -ke -kv -noq` into `world/models/`
  (`-ke` keeps the extras).
- `JetLights.js`: his vehicle graphics fitted to the jet, on the model's lamp nodes (`nav*`, `strobe*`, `beacon*`,
  `lampTail`, `formation*`, `lampLanding` on the nose leg) with his radial glow. Red and green wingtip lights, a
  double-flash strobe on the fin tips, red beacons on the spine and the belly, formation strips that brighten at night;
  a landing light with a beam and a pool on the ground while the gear is down (night only).
  White vapour trails from the wingtips when you pull hard above 45 m/s (his `Trails`). The main gear leaves tyre
  tracks (his `Tracks`), touchdown puffs smoke, and flying low and fast kicks up dust, or spray over the sea.
- `Explosions.js`: his `Explosions.js`, `World/Fireballs.js` and `World/ExplosiveCrates.js`. Twenty crates in seven
  spots (`SPOTS`), light sleeping Rapier boxes; a hit sets one off (a click, then the boom 0.4 s later). The fireball
  throws every dynamic body in range, kicks the camera roll and bends the trees; his noise texture is replaced by
  three's `mx_noise_float`. The jet and the robot set crates off by distance, and a jet crash is a fireball too. A
  crate comes back 30 s later once you are 25 m away.
- `Tracks.js`: his `Tracks.js` and `Trails.js`. Every wheel leaves a track in a 40 m render target that follows you; the
  grass shortens and the ground darkens there. Ours follows the player's height, since the island has hills. Its
  square snaps to a 4 m grid round the focus and is drawn again when it moves, or when a track changed but at most 20
  times a second (the trails step at 30); driving, that halves its draws. It no longer sets the pixel ratio to 1 for
  that draw: three draws a render target at its own size anyway, and the flip resized the canvas twice per redraw
  (the truck ran at 80 ms a frame with 176 ms stalls at pixel ratio 1.5; 23 ms after).
- `Jet.js`: the F-35/F-47 from `../planes.js` with arcade flight: takeoff, landing, crash, bail out, and a chase
  camera.
  - its FOV opens from 46° to 56° with speed and kicks to about 68° on the afterburner, then goes back to his 25°
    when you land
  - 70 speed lines fixed in the world ahead of the camera, so they stream past
  - a two-cone afterburner flame
  - a thump, shake and roll kick when the afterburner lights
  - a crash on rock, and a whoosh with a little shake on a close pass
- `Course.js`: the flight course, our take on his `CircuitArea` (checkpoints in order, a timer, a best time):
  - about 45 rock peaks in the sea around the island, plus three sea arches (half-tori) and a ridge with a lit
    tunnel bore (an extruded profile with a hole), all built in code with noise and painted moss, rock and snow
  - nine gates make a lap that starts and ends over the runway: the next gate is yellow, the one after half white
  - an on-screen marker, or an edge arrow, points to the next gate
  - the lap time and the best time (kept in localStorage on this device)
  - the rock is collision-checked with distance functions (cone, torus, slab with a bore), not Rapier
  - Look leans the rock's normals halfway toward up (`userData.softUp`), so whole mountainsides don't fall into
    core shadow
  - the start area, after his circuit:
    - a light gantry over the start gate: its three lamps turn red one by one as you close in (beeps), and all
      green as the lap starts
    - a podium, and a board of the three fastest laps on this device (canvas texture)
    - 20 fluttering chequered and yellow banners down the runway
    - the gantry posts are solid for the jet (capsules) and for the truck (Rapier)
    - the podium ceremony: land and stop after a lap
      - a wipe, then the pilot stands on the top step
      - the camera swings on the grass side for 4.8 s, with confetti and the fastest lap
      - another wipe leaves you on foot beside the podium
- `Circuit.js` (2 Dec): the truck race, Bruno's CircuitArea from `bruno/areas/areas.glb` at half size (`Layout.js` TRACK: west meadow, one
  level pad in PADS that cuts the high ground's west flank, nine no-grass circles in AREAS). His nodes go through the engine's Objects with
  colliders scaled by S; his road (collider boxes) is drawn as asphalt; his podium moved to the kerb. Eight checkpoints in order and in their
  direction, then the start line; lamps count down on the approach and the lap starts through the line (like the jet's); R, or leaving the
  box, returns to the last checkpoint; his rails stand only for a lap; his bars swing a third less (the truck is not scaled). Only in the truck.
  Times: `world-car-best`, `world-car-top`; shared board rows are `c.` + name in the jet's table (`Leaderboard.top(n, 'car')`), posted only from
  a finished lap's card.
- `Achievements.js`: 32 small goals (three hidden until found), after his achievements, kept in localStorage. Jet laps: under
  30, 20 and 17 s; a lap under 17 s shows a prefilled email to Oscar on the result card (`site.js` `world.record`).
  - flight: take off, a full lap, a lap under 25 s, the tunnel, all three arches, a close call, a landing, a
    splashdown
  - the world: the desk, all five people, every coin, knocking over a letter
  - the podium ceremony, the blimp, the secret ring
  - truck flips and the horn, reported by his `Player` through the same `setProgress` and `addProgress` API
  - the HUD shows a ★ count, a list, and a slide-in when one unlocks
- `Sky.js`: flight versions of two of his jokes.
  - Social: a blimp circles the island at 58 m towing a banner with the first contact link. Flying within 26 m
    of it, or clicking it from the ground, pops the `site.js` contact links up in the HUD.
  - Easter egg: a small gold ring spins over the tallest peak; flying through it throws confetti.
  - His Cookie and Toilet areas have no flight version that makes sense, so they are left out.
- `Quests.js`: seven steps told as messages from Oscar in a Messenger-style thread at the top left.
  - It shows the robot's face, a typing indicator, then each message.
  - A tick marks a done step, and the next message follows.
  - The words are in `site.js` → `world`. Each step ends when its achievement unlocks, and steps already done are
    skipped.
- `Letters.js` (28 Nov): the name is orange, OSCAR stacked on BASAULA, across the runway at `WALL.x = −92`, 20 m out
  of the hangar, where the jet is still on its wheels at about 25 m/s. The hit test is the jet's body box; every pass
  above 6 m/s calls `Explosions.blast()` (a big fireball, four along the wall, letters thrown at 0.8 of the jet's
  speed, shake, a roll kick, sparks, a boom and 0.9 s of bullet time). While the jet waits in the hangar the name
  stands again 5 s after a hit. `fireball()` takes an optional fourth argument (ground height, strength, silent).
  `Explosions.explode` now pushes every dynamic body (it looped over the Map's entries, not its values, before).
- `Letters.js` (1 Dec): the letters are `models/letters.glb` (A-Z, one node each), from `bake_models.py letters()`.
  They follow Bruno's BRUNO SIMON as measured in his `areas.glb`: a heavy grotesque, extruded flat with no bevel,
  0.32 of the cap deep, 0.1 of the cap apart and one cuboid collider each. Ours is Arial Bold (`C:/Windows/Fonts`),
  thickened 0.028 of the cap per side to his weight, with a 2.9 m cap and 0.93 m depth. Each letter has a mass of 1.2.
  The block font is kept only as a fallback. Rebuild: `blender -b --factory-startup -P
  tools/blender-scripts/bake_models.py -- tools/models-src letters`, then run gltfpack (`-cc -kn -km -ke -noq`) into
  `world/models/`.
- `Application.js` (1 Dec; 3 Dec: 6 min, once per visit): after 6 minutes of active play, once per visit (`sessionStorage` `world-application`).
  The frame holds, the ticker skips, the sound is suspended, a `backdrop-filter` turns the screen grey, and a paper
  job application comes up. Submit stamps it "Hired" and closes after 2.4 s; Return or Esc closes it straight away.
  Showing it unlocks `hired`. Its words are in `site.js` → `world.application`. Preview with `?debug=1&apply=1`.
- Older notes on `Letters.js`: the name from `site.js` in 3 m block letters by the airstrip, after his LandingArea letters. It uses
  our own 5×7 block font. Each letter is a sleeping Rapier body with one cuboid per run of blocks, lighter than the
  truck (about 1.2 against 2.5), so the truck or the walker can knock it over. The jet is not a Rapier body: within
  5 m it wakes a letter and throws it along its velocity, and the truck does the same within 2.8 m on top of the
  contact itself.
- `Desk.js`: the computer inside the computer, by the airstrip. A desk and monitor built from boxes, with a
  canvas picture of the résumé on the screen. E or a click glides the camera into the screen over 1.3 s (ease
  in-out, solved so the screen fills the view). Then the real page, `../index.html?plain=1`, fades in. It sits
  in an iframe that three's `CSS3DRenderer` lays exactly on the screen plane. Esc or the HUD button glides back.
  Viewports narrower than 700 px open the page instead. The technique follows Henry Heffernan's
  portfolio-website (github.com/henryjeff/portfolio-website, MIT, © Henry Heffernan): a CSS3D iframe on a
  monitor plane and a camera move into it. No code or assets were copied.
- `Room.js`: the cabin out in the hills (found by exploring), the room under the island, and the doors to the other sites.
  - Walk up to a door and a sign slides up from the bottom: a tab ("Door 1"), the name and a "Go in" button, E or
    Enter. Its structure follows husam.world's exit sign, measured from his CSS (a tab over a framed panel, a
    key-capped button, a spring in from below); the colours and type are ours. Going in is `Portal.js` (below).
  - The cabin's door leads to the room, `room.glb` 400 m under the start disc, so it never shows from the island. A
    fixed orbit camera looks in over the open corner; drag nudges it, the wheel zooms a little. Look keeps one
    daylight and a dark background there; the shadows follow the room.
  - The computer, board, shelf and phone glow under the pointer with a one-word label. A click dives the camera in
    and opens a panel: Projects (`home.projects`), Papers (the `home` items listed in `world.room.papers`) and
    Contact (`contact`). On wide screens the panel docks right and the thing sits in the left half. The computer
    reuses `Desk.js` (`use({ screen, scale, back })`), so the live CV lies on the room's screen.
  - One door per `site.js` → `world.doors` entry, any number. The one without `href` is the cabin. `hangar` is the
    runway hangar you walk through (`HangarDoors.js`). Every other door stands at its own spot, by id, in
    `Stage.HIDDEN_SPOTS.doors` (`[x, z, yaw]`): the cadet tools (bullets, cs37, matcher, studio) on the ring's four inner
    corners facing the fountain, the flight work (garage, lab, mission) on the airfield apron facing the apron road, the
    cabin on the town's north-west corner. Each project gets a building of its own (`place-*.glb`): its
    `Panel` is tinted the door's colour, its `Inside` is renamed `dark`, and its `Glow*` parts are drawn unlit. The
    leaf, knob and `dark` are moved under a `Doorway` anchor on the door axis, which is what Portal.js aims at.
  - Going through a door is `Portal.js` (below); the circle wipe and its big name are gone. Doors open only on foot.
    `quests.mark('door')` fires once a project door's page is actually showing.
  - The room also has: the laptop (Building), the trophy (Honors), the model jet (the `world.hangar.projects`), the
    poster (a crop of `assets/world-hero.webp`, opens `world.room.poster`), the radio (a synthesized tune; the radio
    bobs) and a clock whose hands show the visitor's time. These are carved out of `room.glb` at load. The room
    camera starts at zoom 0.78 and settles out while the white fades. Words: `site.js` → `world.doors`, `world.room`.
  - The four project doors (`interior` in `world.doors`) lead into rooms of their own: `interior-lab|garage|mission|
    studio.glb`, stacked 80, 160, 240 and 320 m straight under the cabin's room, each visible only while you are in it
    (the orbit camera never looks above the horizon nor steeper than about 64° down, so none shows in another's view).
    Drawn like the room: baked vertex colours, unlit, no fog, no shadows; `Glow*` meshes are boosted for the bloom.
    The orbit centres on the `Focus` empty and its distance scales with the room's size. Each `Thing_<key>` node is a
    thing (`world.interiors[id].things[key]`: one-word `label`, then `project` = a `home.projects` title, its panel
    with tag, text, chips and the CV items listed in `record`; or `page`, opened in the portal's frame through
    `Portal.frame`). `Exit` (label `world.room.labels.exit`), Esc or Back leave through the door you came in. The
    dive direction comes from each thing's box (face-on for flat things on a wall); Blender custom properties
    `normal` and `fit` override it. The studio's `Face_screen` shows `assets/world-hero.webp`. A door whose interior
    model failed to load opens its `href` page as before.
  - The door sign is one small pill (a mono tab, the name, a small "Go in" with its E key): the owner said the entry
    "shouldnt have the big text".
- `Portal.js` + `portal.css`: through a door. The robot walks to the door's front and faces it; the camera blends over
  1.1 s from play to just behind and above its head, the lens opening 25° → 50°; the door swings 100° in round a hinge
  found from the model (the side away from `knob`); a light card fills the doorway (the `dark` backing hidden) and a
  white glow grows from the doorway's place on screen until the screen is white. At full white: `inside()` (the
  room), a full-screen frame (`?framed=1`, one back button, waits for `portal-ready` up to 3 s), or `navigate()`
  (github.com refuses frames). The white then fades over 0.7 s, and framed pages are sent `portal-shown` so their
  cards come in as it fades. Out: Esc, the back button, `portal-close` from the page, or browser Back: a 0.28 s
  white flash, you stand at the door facing out, the camera eases back and the door shuts. No text at any point.
  `busy` and `open` are public; markers and the minimap hide while either is true. Reduced motion: no camera move.
  `frame(url, title, back)` opens a page over a room you are in (white in, the page, white out); Esc, its back button
  (reading `back` meanwhile), `portal-close` or browser Back close only that page, and it resolves once closed.
  The back button sits bottom left over pages from other sites (portal.css), so it never covers their logo.
  Tick order 5. While a frame is open the island renders 1 frame in 30 and its sound is suspended.
- `place.html?id=<id>`: the places behind doors 6–9 (RF lab, garage, mission control, studio). One template; palette
  and content from `site.js` → `world.destinations` (project titles, record leads, bench titles, the ADS-B pipeline,
  outside links). `?framed=1`: no back link, the header clears the world's back button, Esc posts `portal-close`,
  outside links open in a new tab, cards wait for `portal-shown`.
- `Hangar.js`: the two-storey start hangar (`starthangar.glb`) at the runway's west end, `HANGAR` in Stage.js
  (y 0.64, so the floor never flickers against the ground). You start in the office upstairs; E opens its door
  (hinge at the `OfficeDoor` origin); stairs go down past the truck bay to the jet on the lead-in line; the computer
  is on a platform a few steps up at the back. Roof, near wall and truck door fade (a whole-part dither) whenever you
  are inside; the office front when upstairs or under the mezzanine; the mezzanine when under it. `Modes.start` calls
  `hangar.prepare()` before the shader compile. The roll-up `TruckDoor` (origin at its top edge, rolls by y scale)
  opens in 1.3 s while the truck is driven within 9 m, and its collider is off while it is up; a paved driveway runs
  from it onto the airfield. Tick order 8.
- `Lanterns.js`: his `Lanterns.js` with our own lantern: about 29 standing lanterns either side of every ground-level
  door, beside each person and round the plaza. Sleeping dynamic cuboids (mass 0.1) you knock over, a metal clink
  (his hitMetal curve), glass that glows at night; each returns to its spot 40 s after it last moved once you are
  30 m away. Two InstancedMeshes. Tick 4.5.
- `TabTitle.js`: his `Title.js`: the tab title scrolls as you move, the player by mode and a tree every 18 slots.
  Words and emoji: `site.js` → `world.title` (remove it to keep the page's own title). Tick 14.
- `Stations.js`: the five résumé people, each on a stop's plaza facing the road (`STATION_SPOTS`).
- `Modes.js`: on foot, driving or flying. What E does, getting in and out, locking input while a panel is open.
- `Hud.js`: "Just the CV" (top right, opens `../index.html`), sound toggle, controls, the E prompt, the speech bubble, résumé panels, toasts, flight
  readout, the lap readout, the back-from-the-desk button, diagonal wipe. All with springy CSS (overshoot easing) and respecting reduced motion.
- `Sound.js`: every sound is synthesized with WebAudio, so there are no files to license. One-shots: steps, jump,
  land, coin with a rising streak, talk blips with one voice per person, pops, hits, brick clonks, honk (H), chime,
  boom, gate notes rising through the lap, afterburner, start-light beeps. Loops: truck engine, jet engine, wind. M or the button mutes; the choice stays in localStorage.
- `Juice.js`:
  - a damped `Spring` for squash and stretch
  - pooled particles: dust, landing rings, leaves, glowing sparkles, confetti
  - camera shake (trauma²), applied right after View places the camera
  - wobblers: trees sway and drop leaves, houses squash when bumped by the truck or the walker
  - hover glow on people, the truck and the jet; a click walks you there and does the E action
- `Look.js`: a port of his `Ligthing.js`, `Fog.js`, `Cycles/DayCycles.js` and the terrain colour node, with our
  own presets (day, night, dawn; dusk is his DayCycles dusk; an 8-minute day, `?time=0..1` pins it). It swaps every material in the
  scene for MeshDefaultMaterial:
  - lit colour × light colour
  - core shadow plus drop shadows blended toward a tinted shadow colour
  - light bounced up from the ground colour
  - a screen-gradient fog that is also the sky

  A house that hides you opens a dithered hole around you on screen. The ground colours live in
  `Stage.js` → `PALETTE`. Also in Look:
  - ground meshes (terrain, roads, plaza, runway) shade with an up normal, like his floor: drop shadows only, no
    core shadow
  - as in his `Floor.js`, the terrain under the grass sits in the shadow colour (`shadowNode` = the grass amount, made
    crisper with smoothstep 0.25–0.75 like his painted map's island edges); the blades carry the light
  - roads and the plaza are procedural stone slabs
  - every converted material has his white waterline where it crosses the sea (`hasWater`, not on the ground)
  - tree crowns thin out around the player on screen, as in his foliage
- `Water.js`: his `Water.js` and `World/WaterSurface.js`. His details mask (the shore edge, and ripple rings rolling in
  toward the beach) decides where the surface shows; everywhere else you look through it at a hash-blurred copy of the
  seabed (`viewportSharedTexture`, quality 0 only). The depth comes from the terrain height in the grass map, his
  noise textures are `mx_noise_float`, and the seabed is coloured by depth in `Stage.setTerrain`. Ours: the surf is a
  pale sea colour, what you see through the water is tinted toward the sea, and past the terrain's edge the surface
  is the deep sea's colour. His ice and rain splashes need his weather, which we don't have.
- `Foliage.js`: a port of his `World/Foliage.js`. Tree crowns are three blobs of leaf cards with normals bent to
  the blob's sphere, a canvas-drawn leaf-cluster alpha, wind-turned cut-outs, and a lit/shadow side mix.
- `Weather.js` and the Menu's Weather page (words: `site.js` → `world.weather`): City (any place worldwide,
  matches listed while typing from Open-Meteo's geocoder; "City, State" narrows them), Time of day (Auto, Day, Dusk,
  Night) and Weather (Auto, Clear, Cloud, Fog, Rain, Storm, Snow) as two dropdowns. Auto time follows the visitor's clock (dawn at sunrise, dusk at sunset,
  both worked out on the page; no request), or a typed city's clock and day. Auto weather is that city's current
  conditions from Open-Meteo (keyless), and clear without a city. Cloud greys and dims the light, fog pulls the fog in,
  rain and snow fall as his RainLines, snow lies in levels by the city's snow depth (a dusting in patches from 1 cm, the whole ground by about 6 cm, roads and paths later, roofs, rocks and tree crowns from about 7 cm, white all over by about 25 cm) and clears within seconds when there is less, rain wets the ground and dries as fast, a storm adds lightning.
  Time and Weather are kept in localStorage (`world-sky`); the city is not kept. Requests go only to Open-Meteo, and
  only while a city is typed or set. Testing: `?sky=off`, `?sky=gps`, `?weather=clear|cloud|fog|drizzle|rain|storm|snow|live`,
  `?clock=HH:MM`, `?sunrise=HH:MM&sunset=HH:MM`.
- `Ambience.js` (ideas from his WindLines, Leaves, Flowers and PoleLights; the code is ours):
  - six white wind streaks that sweep past near the camera and sometimes curl, all ribbons of one mesh (one draw; a
    hidden one is collapsed to a point)
  - a leaf drifting down from a tree near you every half second or so
  - 900 flower clusters in meadow patches
  - 29 lamp posts along the paths and by each station; their heads glow at night (`look.nightUniform`, bright
    enough for bloom)
- `Foliage.js` → `GroundLeaves`: his `World/Leaves.js` on the CPU with his numbers: 512 fallen leaves (256 on touch)
  pushed by the truck, the walker and a low jet, lifted, damped and wrapped round the camera; every explosion blows
  them. Hidden on the sea, wet sand, the start hangar's floor, and when the camera is 30 m or more off the ground.
- Sound by surface: `Walker.surface()` gives grass, paved, floor or sand, and `Sound.step` changes with it. His truck
  `wheelsOnFloor` loops (pebbles, brake/slide rub), his spring squeaks on landing, a metal clink for lanterns.
- `CarVisual.js` landing: on a real drop the body pitches and rolls on a `tilt` group (the wheels hang off the chassis,
  so they stay on the ground), with his camera roll kick and a leaf blast.
- `Jet.js` (28 Nov): waits in the hangar at HANGAR + (−1, −3) on the runway centreline, rolls on the hangar floor
  height, stays in its bay on the ground (hz −7..−1), and its chase camera is held inside the hangar until past the
  mezzanine. Its words come from `site.js` → `world.jet`; crash reasons are lowercase ids. The runway respawn is at
  x −70, past the name.
- `Grass.js`: about 42k blades (14k on low quality) wrapped around the camera focus in a TSL vertex shader. They
  sway in the wind and bend away from the walker or the truck. Terrain height and a grass mask (roads, plaza,
  runway, sand, water and house floors are bare) are baked at load into a 384² half-float texture, in about 90 ms.
  The idea follows folio-2025's grass; the code is ours. A blade is the grass colour wherever it grows (on an island's
  soft edge the ground is half sand, and blades that took it read as orange grass), and as in his, the blade's shade
  runs from the shadow colour at the root to lit at the tip.
- People (`Stations.js`) are one draw past 40 m from the camera (a merged copy in the idle pose; the animation pauses), and
  their parts share one tinted material. Near, they turn to face you inside 9 m, hop, and type their lines from `site.js` (`home.sections[i].say`)
  in a speech bubble. The first read throws confetti. Coins pop up, spin and shrink, with sparkles.

## Art
- `bruno/`: folio-2025 art we run (palette, terrain, floor, foliage, trees, bushes, flowers, fences, benches, lanterns,
  interactive-point icons and more), from his repo under its MIT licence (`engine/LICENSE-folio-2025.md`).
- `models/token-glyphs.png` (the tokens' face symbols) is his achievement glyphs from folio-2025, same MIT licence;
  `img/token-icon.png` and `img/token-final-icon.png` (the HUD counter) are renders of our token cube with those glyphs.
- `rooms/`: baked room scenes with their textures and sounds. `rooms/cv/` (the hangar computer's desk room) is from
  henryjeff/portfolio-website, MIT, licence in `rooms/cv/LICENSE-henry-portfolio.md`. `rooms/myroom/` is the My Room
  in 3D scene that Oscar's room uses. Its repo declares `"license": "UNLICENSED"` and ships no licence file. It is used
  by the owner's decision (2026-11-30). The other
  folders (`lab`, `garage`, `mission`, `studio`, `bullets`, `matcher`, `cs37`, `hangar`) are Oscar's own project rooms.

Kenney's Starter-Kit-3D-Platformer (CC0, github.com/KenneyNL/Starter-Kit-3D-Platformer at commit `3fa8a04`) is the only kit still loaded at runtime, through jsDelivr: the character model (`Stage.js`). The Racing and City Builder kits and KayKit City Builder Bits are no longer loaded.

Ground textures in `textures/` (grass, sand, rock, asphalt) are Poly Haven photographs, CC0 (see `game/Detail.js`).

The front page and the world's UI follow the layout of husam.world (Husam Sokar); no files from it are used.

The leaf-card bushes (`Foliage.js` → `bushGeometry`) are ours.

Our own models, in `world/models/`, were built in Blender 4.5 LTS by `tools/blender-scripts/bake_models.py`, all
from primitives in code. Ambient occlusion is baked by Cycles into each model's vertex colours, and `Look.js`
multiplies it in.
- `desk.glb` (1.0 MB): the desk, a drawer unit, the monitor with a `Screen` plane (1.6 × 0.9), a keyboard with
  keys, a mouse, a mug, a lamp, a plant and a chair
- `fountain.glb` (0.4 MB): a stone basin with two tiers of bowls
- `crate.glb` (0.2 MB): the explosive crate for `Explosions.js`, one mesh named `Crate`
- `truck` (in `bake_models.py`, no longer exported): the old lifted pickup; Bruno's car replaced it (V7)
- `jet.glb` (0.2 MB): our jet, built in the jet's own metres on the `planes.js` airframe's envelope. It loads at
  scale 1, so flight and the collider are unchanged; `planes.js` is the fallback. V7 livery: warm white with the car's
  red on the spine and fins, his palette's yellow fin tips.
- `garage.glb` (1.3 MB): a ribbed Quonset hangar with half-open doors, hazard stripes, an office annex, crates and a
  workbench. It sits at 1:1, its doors at the runway's edge.
- `room.glb` (2.1 MB, rebuilt 28 Nov from the measured room portfolios, notes `room-art.md` in the side-session folder):
  a 4.8 x 4.2 m cutaway on a slab with a cut edge, two plum walls, the light baked in Cycles into the vertex colours
  (a warm window sun, a cool fill, and glow pools from the monitor #0082ff, the desk lamp #ff6700 and a neon #ff115e).
  Room.js draws it unlit (`MeshBasicMaterial`, vertex colours, no tone mapping, no shadows). Nodes: `Room` (all static
  props), `Computer`, `Screen` (0.8 x 0.45 m, so `Desk.use` scale 0.5), `Board`, `BoardFace`, `Shelf` (40+ things,
  a model jet among them), `Phone`, `Chair` (sways), `Lamp`, `Steam` (an empty; Room.js puffs steam there).
- `cabin.glb` (1.0 MB): a log cabin with a gable roof, a chimney, lit windows and a `Door`
- `doorway.glb` (0.1 MB): a free-standing door frame on a step, the door ajar; Room.js tints `Panel` per site
- `starthangar.glb` (2.3 MB): the two-storey start hangar. Every part's colour is baked into the vertex colours with
  one white material, 11 draw calls. Nodes: Floor, Shell, WallNear, TruckDoor (origin at its top edge), Roof (with
  `Lamps`), Mezzanine, OfficeFront, OfficeDoor (origin at the hinge), Stairs, Platform. Rebuild:
  `blender -b --factory-startup -P tools/blender-scripts/bake_models.py -- world/models starthangar`
  (`SH_PREVIEW=<dir>` also writes two renders).
- `place-{lab,garage,mission,studio,bullets,matcher,cs37}.glb`: the project buildings (an RF lab with a tracking dish
  and an ADS-B mast, a drone garage with a landing pad and a quadcopter, mission control with screens and a radome, a
  studio with a sawtooth roof, a brick records office with a board of pinned cards, two cottages joined by a glass
  link, a two-storey squadron building with a canopy and a flag), each with `Panel`, `knob`, `Inside` and `Glow*` parts, by
  `tools/blender-scripts/bake_places.py`:
  `tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/bake_places.py -- tools/models-src [names]`,
  then `node tools/compress_models.mjs place-<name>`
- `interior-lab.glb` (2.1 MB) and `interior-mission.glb` (2.5 MB), by `tools/blender-scripts/interior_lab_mission.py`;
  `interior-garage.glb` (1.6 MB) and `interior-studio.glb` (2.2 MB), by `tools/blender-scripts/interior_garage_studio.py`.
  About 8 x 6 m round the origin, floor top at y 0, walls at the back (−z) and left (−x), open toward +x/+z; Cycles
  light baked into COLOR_0, one white material, no normals. Nodes: `Thing_<key>` (lab monitor, rack, board · garage
  drone, bench, board · mission console, wall, board · studio desk, screen, board), `Exit`, `Focus`. Rebuild:
  `blender -b --factory-startup -P tools/blender-scripts/interior_lab_mission.py -- world/models [lab mission]`
  (env `INT_SAMPLES`, `INT_PREVIEW=<dir>`, `INT_EXPO_LAB|MISSION`) and
  `blender -b --factory-startup -P tools/blender-scripts/interior_garage_studio.py -- world/models [garage studio]`
  (env `INTERIOR_SAMPLES`, `INTERIOR_PREVIEW=<dir>`, `GARAGE_|STUDIO_EXPOSURE`, `_FILL`). About 10 min per room.
- `arch.glb` (1.3 MB): a unit sea arch (radius 1, tube 0.2, legs thickened like `Course.js`'s collision shape),
  painted rock and moss, scaled to each arch

They replace Kenney's fountain, truck and garage, and the `planes.js` jet. The desk and the arches fall back to the code-built versions if a
file is missing.

Folio-2025's art is copied into `bruno/` and the Draco and Basis decoders into `engine/decoders/`; the character model above is fetched at runtime. Trees, roads, terrain, the jets, the course rock and the desk are built in code.
