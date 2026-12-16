# Authoring games with Gmakyr

For a new mission use `bun tools/gm.js new base.json` for Freight Exchange or `bun tools/gm.js blank base.json` for an empty level with six reusable props. For an existing game start with its saved project. Keep inputs intact.

1. Run `bun tools/gm.js inspect base.json`. Read the returned project, base digest, walk distances, eye-level obstructions and chunk counts. Plan an explicit layout in metres, with +Y up and −Z forward. Floor coordinates are [X,Z]. Place entry, objectives, paths, landmarks and exit deliberately.
2. Write a JSON array like [examples/edits.json](examples/edits.json). Operations are applied in order to one detached draft. The final draft must pass schema, geometry and route checks. No scripts, extra fields or remote assets.
3. Run `bun tools/gm.js patch base.json ops.json change.patch.json`. This binds the patch to the SHA-256 of the JSON-serialized admitted project. Order is fixed by admission. The saved project bytes match this digest. Do not use the hash of pretty-printed JSON. Apply separately with `bun tools/gm.js apply base.json change.patch.json candidate.json`.
4. Run `bun tools/gm.js check candidate.json` for reachability and `bun tools/gm.js playtest candidate.json candidate.run.json` for actual commands and re-simulation. Report both results and the replay SHA-256. If the pilot stalls, inspect the route, clearances and objective order. Check a manual playthrough separately.
5. Return the patch and editable candidate. For human review use AI edits → Open patch on the unchanged base. Include an FPSJS export or rendered WAVs if requested. Record outstanding limitations and owner review separately.

## Compile a playable build

Use `bun tools/gm.js compile candidate.json candidate.world.json` for the packed mesh and manifest. Use `bun tools/gm.js build candidate.json candidate.html` for the complete offline game. Both commands consume the editable project and require new output filenames. Keep the project, mesh, replay and HTML hashes distinct. A compiled, connected route still needs a separate playtest. Run `tests/offline.py` with Python Playwright for changes to the compiler or player.

## Operation fields

Every row includes `op` and exactly the listed additional keys. Coordinates are JSON arrays. IDs use a lowercase letter followed by up to 39 lowercase ASCII letters, digits or hyphens.

| op | Other keys and values |
| --- | --- |
| rename | name, a short scene title |
| grid | grid with origin [X,Z], size [width,depth] in cells, cell in metres |
| material | material with a new id and rgb [R,G,B], components 0–1 |
| asset | asset with a new id, boxes and splats. For blockouts use empty splats and boxes with local center [X,Y,Z], positive full size [X,Y,Z] and material ID |
| place | instance with unique id, asset ID, at [X,Y,Z], turn 0–3 and scale 0.01–16 |
| transform | id, at [X,Y,Z], turn, scale for an existing instance |
| remove | id of an existing instance |
| spawn | at [X,Z] and yaw in radians between −π and π |
| exit | at [X,Z] |
| relays | points, the complete ordered array of [X,Z] |
| events | rows, the complete ordered event sheet. Each has when (start, relay, all, exit), action (points, message, speak) and value (integer ±10000, plain text up to 100 characters or voice settings) |
| voice | settings with text, pitch, speed and seed |
| music | settings with seed, bpm, style and adsr. Four arrays in bass, lead, drums, hats order. Each contains four integers 0–15 |

Limits include 5 MiB per project, 4 MiB per exported scene, 256 KiB per patch, 1–128 operations, 32 rules, 64 × 64 cells, 16 relays, 64 materials, 64 assets, 256 instances, 1,600 expanded boxes and 8,192 splats. Read the current admitted project for concrete examples.

For implementation changes use native modules and Bun tests, verify the vendor lock, run the Playwright smoke and keep Blender optional. Do not alter dependency bytes manually. Never treat a passing bot route as approval of gameplay feel, asset rights or release readiness.
