#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Exercise the public CLI just as a game author would. Use a fresh directory.
set -euo pipefail
out="${1:?supply a new output directory}"
mkdir "$out"
bun tools/gm.js new "$out/base.json"
bun tools/gm.js patch "$out/base.json" examples/edits.json "$out/cold.patch.json"
bun tools/gm.js apply "$out/base.json" "$out/cold.patch.json" "$out/cold.json"
bun tools/gm.js check "$out/cold.json"
bun tools/gm.js scene "$out/cold.json" "$out/cold.fpsjs.json"
bun tools/gm.js compile "$out/cold.json" "$out/cold.world.json"
bun tools/gm.js build "$out/cold.json" "$out/cold.html"
bun tools/gm.js playtest "$out/cold.json" "$out/cold.run.json"
bun --eval '
  import {verifyRun} from "./vendor/FPSJS/modules/sdk/index.js";
  import assert from "node:assert/strict";
  const dir = process.argv[1];
  const read = name => Bun.file(dir + "/" + name);
  const project = await read("cold.json").json();
  const scene = await read("cold.fpsjs.json").json();
  const replay = await read("cold.run.json").text();
  assert.equal(scene.name, "Cold Storage");
  assert.deepEqual(scene, project.scene);
  assert.deepEqual(JSON.parse(replay).scene, scene);
  const result = verifyRun(replay);
  assert.equal(result.phase, "extracted");
  assert.equal(result.mask, 3);
  console.log("Verified Cold Storage replay in", result.ticks, "ticks");
' "$out"
(cd "$out" && sha256sum *.json *.html | tee SHA256SUMS)
