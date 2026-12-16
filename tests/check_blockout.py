# SPDX-License-Identifier: Apache-2.0
"""Inspect the saved Cold Storage file in a second, clean Blender process."""
import hashlib
from pathlib import Path
import sys

import bpy
from mathutils import Vector

project, blockout = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=str(Path(blockout).resolve()), use_scripts=False)
scene = bpy.context.scene
assert scene.name == 'Cold Storage'
assert scene['gmakyr_sha256'] == hashlib.sha256(Path(project).read_bytes()).hexdigest()
assert scene.unit_settings.system == 'METRIC'
assert len(scene.objects) == 69
assert sum(obj.type == 'MESH' for obj in scene.objects) == 65
assert scene.objects['Floor'].type == 'MESH'
for name, position in {'Spawn': (0, -7, 0), 'Relay-1': (-8, -4, 0),
                       'Relay-2': (8, 4, 0), 'Exit': (0, 7, 0)}.items():
    marker = scene.objects[name]
    assert marker.type == 'EMPTY' and tuple(marker.location) == position, name

# The patch adds a quarter-turned crate at 1.25x scale. Blender is Z-up.
crate = scene.objects['cold-store']
assert crate.active_material.name == 'amber'
assert (crate.location - Vector((-8, 5, 0.85))).length < 1e-5
assert (crate.dimensions - Vector((1.75, 1.75, 1.7))).length < 1e-5
print('Verified', scene.name, scene['gmakyr_sha256'], len(scene.objects), 'objects')
