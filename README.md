# Gmakyr

Build a first-person relay mission by hand or with an AI collaborator. Edit the floor plan, arrange event rules, audition an original chip score and test the level in the same browser tab.

## Open the studio

```sh
uv run --no-project python tools/serve.py
```

Open [127.0.0.1:8080](http://127.0.0.1:8080). Plain `python3 tools/serve.py` also works. The read-only server checks the 33 pinned local dependency files, binds to loopback and serves only the editor. No account, network model, package install or build step is needed. WebGL 1 is required for 3D and Playtest. The editor uses Web Audio after a user action.

**Start with Freight Exchange.** The dotted line connects the blue start, two amber relays and green exit. Click a crate in Objects and click the map to place it. Select a placement in the scene tree to change XYZ, quarter turns and uniform scale. Use Move to reposition on the grid, Erase for a relay or prop, or Undo to recover an edit. The 3D tab supports drag and wheel. Level checks show route distances and which objects interrupt a straight eye-level view. A clear view can still have a blocked path.

**Playtest** with WASD, arrow keys or click for mouse look. Press E within 1.55 metres of each relay, then at the exit. Esc returns to the editor. A completed run is resimulated locally. The editor also permits disconnected drafts. Fix disconnected objectives before playtesting.

**Save project** downloads the editable scene, events, score and voice. Apply form edits before switching tools. History is session-only. Reopen via Open. **Export FPSJS** contains just the standard scene for FPSJS Foundry. Its reference mission owns gameplay. Sound and event actions live in Gmakyr and are omitted from that interchange file.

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

## Regression tests

[Gmakyr verification](https://github.com/QSOLKCB/Gmakyr/actions/workflows/verify.yml) runs on pull request heads, pushes to main and manual dispatch. Three jobs check the source and replay, the browser editor and the Blender handoff. Each runs on a GitHub-hosted Ubuntu runner without sibling checkouts. The source job keeps the Cold Storage project, patch, FPSJS scene, replay and SHA-256 checksums for 14 days. Run `sha256sum -c SHA256SUMS` inside the extracted artifact to verify it.

To reproduce the source and browser checks locally, use a fresh output directory and a provisioned browser.

```sh
python3 tools/vendor.py
bun test ./tests
bash tests/mission.sh /tmp/gmakyr-mission
FOUNDRY_FIXTURE=tests/fixtures/foundry bun run test:browser
```

The browser command uses Python Playwright and Chromium. For an isolated first-time setup with uv, provision them once using `uv run --no-project --with playwright==1.62.0 python -m playwright install chromium`. Then run `FOUNDRY_FIXTURE=tests/fixtures/foundry uv run --offline --no-project --with playwright==1.62.0 python tests/browser.py`. Alternatively set CHROMIUM to an installed browser executable. The test starts its own temporary localhost server, checks editing, undo, stale proposals, events, WebGL, exported audio hashes, a short extraction, replay verification and narrow layout. It fails on unexpected page errors or remote requests. The optional FOUNDRY_FIXTURE directory adds a local synthetic palette check using the original demoGLB package with assetId original, origin synthetic, author and licence null and rightsStatus NOT REVIEWED.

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

This first version targets the FPSJS planar mission format. Rust, WebGPU, full mesh editing, arbitrary game logic and standalone game publishing are outside this implementation.
