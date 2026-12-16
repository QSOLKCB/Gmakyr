# Gmakyr

Build a first-person relay mission by hand or with an AI collaborator. Edit the floor plan, arrange event rules, audition an original chip score and test the level in the same browser tab.

[Open Gmakyr in your browser](https://qsolkcb.github.io/Gmakyr/) · [Check the deployed commit](https://qsolkcb.github.io/Gmakyr/revision.txt)

The Pages editor runs locally in your tab. Opening a project or inspecting an asset reads the files you select on your device. Save downloads your changes. For a fully offline session, use the local server below.

## Open the studio locally

```sh
uv run --no-project python tools/serve.py
```

Open [127.0.0.1:8080](http://127.0.0.1:8080). Plain `python3 tools/serve.py` also works. The read-only server checks the 33 pinned local dependency files, binds to loopback and serves only the editor. No account, network model, package install or build step is needed. WebGL 1 is required for 3D and Playtest. The editor uses Web Audio after a user action.

**Start with Freight Exchange.** The dotted line connects the blue start, two amber relays and green exit. Click a crate in Objects and click the map to place it. Select a placement in the scene tree to change XYZ, quarter turns and uniform scale. Use Move to reposition on the grid, Erase for a relay or prop, or Undo to recover an edit. The 3D tab supports drag and wheel. Level checks show route distances and which objects interrupt a straight eye-level view. A clear view can still have a blocked path.

**Playtest** with WASD, arrow keys or click for mouse look. Press E within 1.55 metres of each relay, then at the exit. Esc returns to the editor. A completed run is resimulated locally. The editor also permits disconnected drafts. Fix disconnected objectives before playtesting.

**Save project** downloads the editable scene, events, score and voice. Apply form edits before switching tools. History is session-only. Reopen via Open. **Export FPSJS** contains just the standard scene for FPSJS Foundry. Its reference mission owns gameplay. Sound and event actions live in Gmakyr and are omitted from that interchange file.

## GM-003 — The World Compiler

**Build → Compile world → Preview in 3D** bakes the current revision. Use **Playtest** to walk it. Return to **Build → Save game HTML** for a self-contained first-person game. **Save manifest** downloads the draw ranges, lighting counts and project and mesh SHA-256 hashes. Commit pending form edits before compiling. Editing or undoing invalidates a build, and a disconnected route blocks compilation.

Open the exported HTML file directly in a modern WebGL browser. No server or internet connection is required. Use **Start mission** to play with WASD, arrows or mouse look, E to interact, and Escape to pause. Touch controls support movement, dragging to look and Use. **Watch route** runs the pilot through the same simulation. A pilot can stall even when the route is connected. After extraction or timeout, **Save replay** downloads the verified FPSJS recording. The HTML contains the full project, including dialogue. Review its contents and rights before sharing.

The hosted editor already contains the player bundle. Local HTML export requires Bun on PATH. The Python server builds the player on first export and caches the code until restart. The editor and geometry compiler still work without Bun. The CLI works offline with Bun 1.4.5.

```sh
bun tools/gm.js new freight.json
bun tools/gm.js compile freight.json freight.world.json
bun tools/gm.js build freight.json freight.html
bun tools/gm.js playtest freight.json freight.run.json
```

## GM-004 — Portal occlusion and dynamic shadows

Compile any existing project, then choose **Preview in 3D**. Move **Sun** to sweep the light across the level. Toggle **Portals** to compare the same view and see how many additional triangles were skipped after sector testing. **Playtest** advances sunlight with the mission clock. Activating a relay raises its head and changes the shadow it casts.

Preview controls are local to the editor. Standalone games start with portals enabled and high shadows. Use the **Shadows** button on the title or pause screen to cycle through high (1024²), low (512²) and baked lighting. The player falls back to baked lighting if the device lacks high precision fragment shading or a usable shadow framebuffer. Project files and FPSJS replays are unchanged. Rebuild an existing game to include the new renderer.

### Try Lightwell

Two offset doors separate three halls. Look for the shadows of the overhead slats, then follow the relay indicators to the north exit. Run these commands with fresh output names. Open `lightwell.json` in the editor or `lightwell.html` directly in a browser.

```sh
bun tools/gm.js blank blank.json
bun tools/gm.js patch blank.json examples/lightwell.json lightwell.patch.json
bun tools/gm.js apply blank.json lightwell.patch.json lightwell.json
bun tools/gm.js check lightwell.json
bun tools/gm.js playtest lightwell.json lightwell.run.json
bun tools/gm.js build lightwell.json lightwell.html
```

### Compiled world format

- `gmakyr.world.v1` stores a manifest and base64 mesh. Each vertex has six little-endian float32 values for XYZ and RGB. Three consecutive vertices make a triangle. Each sector records the first vertex, vertex count and full 3D bounds. The mesh digest covers the raw vertex bytes. The project digest covers the admitted JSON including events and audio.
- The scene worker emits floor triangles and transformed boxes in up to 64 spatial batches. Each object belongs to one batch, even across boundaries. The renderer tests whole bounds against the camera frustum before submitting draw ranges from one GPU buffer. A sector starts with `floorCount` floor vertices, then 36 vertices per box.
- The compiler selects up to 20 X and 20 Z planes through large opaque surfaces. The `portals` graph records each boundary’s open rectangles after subtracting solid cross sections. A camera ray can only move in one direction on each axis. Traversal clips the view through successive openings, combining paths from both sides of a cell. It checks tiles and whole boxes against all cells they touch, then submits contiguous runs in mesh order.
- This is conservative visibility. Windows can pass above and below walls. Near-plane crossings, grazing faces and complex openings can draw extra geometry. Over 64 openings on an edge leave that edge open. Over six windows in a cell expand the last window. Markers and translucent splats use depth testing and never seal a portal.
- A fixed directional light casts rays against transformed boxes at floor grid points and box corners. The compiler adds warm relay and cool exit lighting to vertex colours. Baked shadows interpolate across faces. The extra base64 `daylight` buffer stores RGB8 per vertex with local lights and no fixed shadows. Its SHA-256 covers those raw bytes.
- The live WebGL 1 pass renders all boxes, floor and markers from the sun, including off-camera casters. Four filtered depth comparisons shade each fragment. The sun advances 0.2° every four simulation ticks. Camera movement reuses the map. Light, relay or resolution changes rebuild it. A single map covers the world, so very large scenes have coarser edges. Gaussian splats are a separate pass and do not cast or receive these shadows. Collision, objectives and replay still use the admitted FPSJS scene.
- The offline player embeds the static mesh, project, event rules, audio synthesis, runtime and notices. The bundled script is built from repository code alone. Audio runs in a local worker. Deterministic comparisons use identical project bytes, runtime sources and Bun version. Hardware rasterisation and device audio output can differ.

## Events and sound

- Events run from top to bottom on start, each newly activated relay, the last relay and extraction. Add integer points, show a message or speak the line captured when selecting Speak. Apply rules after editing. The last-relay condition requires at least one relay. Messages and score are presentation state and do not change FPSJS replay.
- Sound lab renders 16 bars in eight 32-step phrases. Choose a 32-bit seed, 80–180 BPM and Pulse, Drift or Rush. Each voice has linear attack, decay, sustain and release controls from 0 to 15. Sustain controls held amplitude. Attack uses 2, 8, 16, 24, 38, 56, 68, 80, 100, 250, 500, 800, 1000, 3000, 5000 or 8000 ms. Decay and release use three times those durations. Envelopes end at the step boundary. The pattern display shows the first phrase. Loop or export a 48 kHz stereo PCM16 WAV. Toggle music during playtest before starting.
- Robot voice renders short English-like lines and effects from phonetic approximations. Enter up to 96 letters, spaces and basic punctuation, pitch 65–260 Hz, speed 60–180% and an unsigned noise seed. Preview and try phonetic spellings. The small dictionary and crude pronunciation make this best suited to mechanical effects. No voice recordings, OS voices or cloud synthesis. Export is 22.05 kHz mono PCM16. Long queues drop new lines once more than 30 seconds are scheduled.
- Applying or auditioning sound commits both sound panels. Determinism refers to the generated WAV bytes. Device resampling and listening quality are separate questions.

## Work with an AI agent

Give the agent a saved project and [the command contract](AGENTS.md). For example, ask it to move the second relay into a new loading bay, keep the route under 60 metres and return a patch plus verified replay. The editor has no language model or automatic network calls. AI edits accepts data only. Open a patch, review every operation and the route change, then apply or undo it.

```sh
bun tools/gm.js new level.json
bun tools/gm.js patch level.json examples/edits.json cold.patch.json
bun tools/gm.js apply level.json cold.patch.json cold.json
bun tools/gm.js check cold.json
bun tools/gm.js playtest cold.json cold.run.json
bun tools/gm.js scene cold.json cold.fpsjs.json
bun tools/gm.js music cold.json cold.wav
bun tools/gm.js voice cold.json voice.wav
```

All CLI outputs require fresh filenames. Playtest drives ordinary FPSJS commands at 60 Hz and verifies the recording. The pilot can stall on tight corners. A stalled pilot does not establish that the scene is impossible.

## Local art handoff

**FOUNDRY** accepts one local package in Scene → Local asset. Supply the trusted SHA-256 from the package builder and select the manifest and all its resources together. Inspect verifies the bytes and reports size, triangles and rights status. Create box creates a new editable proxy from the measured dimensions using the first scene material. Place it explicitly like any other box. Its bottom sits at ground level. The source mesh, rig, pivot, identities and private metadata stay outside the project. Zero-thickness and oversized bounds cannot become an FPSJS box. A proxy affects collision only after placement. No rights or visual approval is inferred.

**Blender** is optional. With Bun and Blender on PATH, run the following from the checkout.

```sh
uv run --no-project python tools/blender.py cold.json cold.blend
```

The CLI compiles the exact scene before launching a factory-clean background Blender with automatic script execution disabled. It creates a fresh editable blockout with transformed boxes, material colours, floor and marker empties. World (X,Y,Z) maps to Blender (X,−Z,Y) metres. The project digest is stored on the scene. Splats are rejected. This is a one-way geometry handoff. It excludes rules and audio.

## Browser performance

On wide screens the footer shows the last operation and processing time for each worker. One handles route surveys, AI patch review, FOUNDRY inspection and replay verification. The other renders chip tracks and speech, transferring each finished WAV buffer to the editor. Local mode uses the same functions on the UI thread when module workers cannot start. Large renders can briefly block input in this mode.

- Each worker runs one task at a time and keeps only the most recent waiting request per task key. A new survey clears old route lines. An older result cannot paint over a newer edit. An idle worker exits after 30 seconds and a stuck worker times out after 60 seconds.
- Stop audio cancels previews and queued dialogue. An explicit WAV download keeps the settings from the click that requested it. Playback starts only if the current session still owns the result.
- Scene selections and resizes reuse the route. Music and event edits keep the compiled world. The editor reuses tracker cells, envelope controls and playtest inputs. It caps WebGL resolution at twice CSS density and approximately 4.2 million pixels.
- Project admission, final application of a reviewed patch, simulation ticks and drawing remain on the main thread. Timing is diagnostic. It cannot change the simulation or generated audio.

Run `uv run --offline --no-project --with playwright==1.62.0 python tests/bench.py` after provisioning Chromium. Run the same script from another checkout to measure that checkout. Five rounds each select 50 objects, rename the level 12 times and export the starter WAV. The report shows median synchronous handler times, added DOM nodes and total Chromium renderer main-thread MinorGC and MajorGC trace events. Export dispatch excludes rendering and download time. Worker collections, GPU performance and total memory consumption are outside those counts. CI checks the WAV hash on every round and sets no hardware-dependent speed threshold.

## Regression tests

[Gmakyr verification](https://github.com/QSOLKCB/Gmakyr/actions/workflows/verify.yml) runs on pull request heads, pushes to main and manual dispatch. Four jobs check the source and replay, the browser editor, the Blender handoff and static packaging. Only a verified main build can deploy the site. The package includes the editor, runtime modules, vendor lock, notices and revision. It omits tests, Python tools and local projects. Each runs on a GitHub-hosted Ubuntu runner without sibling checkouts. The source job keeps the Cold Storage project, patch, FPSJS scene, compiled world, HTML game, replay and SHA-256 checksums for 14 days. Run `sha256sum -c SHA256SUMS` inside the extracted artifact to verify it.

To reproduce the source and browser checks locally, use a fresh output directory and a provisioned browser.

```sh
python3 tools/vendor.py
bun test ./tests
bash tests/mission.sh /tmp/gmakyr-mission
FOUNDRY_FIXTURE=tests/fixtures/foundry bun run test:browser
```

The browser command uses Python Playwright and Chromium. For an isolated first-time setup with uv, provision them once using `uv run --no-project --with playwright==1.62.0 python -m playwright install chromium`. Then run `FOUNDRY_FIXTURE=tests/fixtures/foundry uv run --offline --no-project --with playwright==1.62.0 python tests/browser.py`. Alternatively set CHROMIUM to an installed browser executable. The test starts its own temporary localhost server, checks editing, undo, stale proposals, events, WebGL, exported audio hashes, a short extraction, replay verification and narrow layout. It fails on unexpected page errors or remote requests. The optional FOUNDRY_FIXTURE directory adds a local synthetic palette check using the original demoGLB package with assetId original, origin synthetic, author and licence null and rightsStatus NOT REVIEWED.

Run `uv run --offline --no-project --with playwright==1.62.0 python tests/offline.py` to compare WebGL pixels across 266 portal views, check off-camera shadows and baked fallback, compare downloaded and CLI builds, open a file with the network disabled, exercise movement, pause and restart, and compare the completed pilot replay byte for byte.

To repeat the optional Blender check after the mission test, run these commands from the repository root. The second process reopens the file and verifies the project digest, object counts, markers and crate transform.

```sh
out=/tmp/gmakyr-mission
python3 tools/blender.py "$out/cold.json" "$out/cold.blend"
blender --background --factory-startup --disable-autoexec --threads 2 \
  --python-exit-code 1 --python tests/check_blockout.py -- "$out/cold.json" "$out/cold.blend"
```

Tested with Bun 1.4.5, Python 3.12.16, Chromium 158.0.8127.0, Playwright 1.62.0 and Blender 4.3.2. Headless graphics checks do not measure native GPU performance.

## Implementation and provenance

See [NOTICE](NOTICE) and [the exact source lock](vendor/lock.json). The editor needs no sibling checkout. To restore its pinned source closure, prepare local siblings at the exact recorded revisions and run `python3 tools/vendor.py /path/to/parent` in a clean checkout, then review the diff.

This first version targets the FPSJS planar mission format. Rust, WebGPU, full mesh editing and arbitrary game logic are outside this implementation.


## Design references for browser work

These are design studies. No upstream source or art was imported in this phase.

- [qengine work dispatch](https://github.com/klaussilveira/qengine/blob/4bbbb604e5ce578541c8ed8c9f1f428d4fbf6c32/src/tools/common/threads.c) informed the separation of dispatch from task execution.
- [Cubyz thread pool](https://github.com/PixelGuys/Cubyz/blob/a65fb6cb1ca82196c65c2d5497cc1f50c746a6a9/src/utils.zig#L756) tracks work by task type. Gmakyr shows per-task timing and replaces obsolete queued surveys.
- [GDevelop object reuse](https://github.com/4ian/GDevelop/blob/18170452f518ef66e7fbc52c117bd5105139b79f/GDJS/Runtime/runtimeobject.ts#L451) informed persistent editor controls and selective updates.
- [GameDev-Resources audio tools](https://github.com/Kavex/GameDev-Resources/blob/f7c89aae1128fe1ab5f5acaec4c1ab76ee87c7c3/README.md#audio-tools) is a catalogue. Its tracker and sound-effect references are useful for a future pattern editor and instrument presets. They are not runtime dependencies.
