# SPDX-License-Identifier: Apache-2.0
"""Internal Blender worker. Expects the private output of gm.js geometry."""
import bpy
import json
from pathlib import Path
import sys

plan,output=sys.argv[sys.argv.index('--')+1:]
data=json.loads(Path(plan).read_bytes())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.name=data['name']
scene['gmakyr_sha256']=data['base']
scene.unit_settings.system='METRIC'
materials={}
# FPSJS (X,Y,Z) -> Blender (X,-Z,Y). Box axes are already transformed.
def box(name,center,size,material,color):
    if material not in materials:
        m=bpy.data.materials.new(material)
        m.diffuse_color=(*color,1)
        materials[material]=m
    x,y,z=center
    a,b,c=[v/2 for v in size]
    verts=[(i*a,j*c,k*b) for k in (-1,1) for j in (-1,1) for i in (-1,1)]
    faces=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(materials[material])
    obj=bpy.data.objects.new(name,mesh)
    obj.location=(x,-z,y)
    scene.collection.objects.link(obj)

for row in data['boxes']:
    box(row['instance'],row['center'],row['size'],row['material'],row['color'])
grid=data['grid']
w,h=[v*grid['cell'] for v in grid['size']]
x,z=grid['origin']
box('Floor',[x+w/2,-.06,z+h/2],[w,.1,h],'Floor',[.14,.21,.24])
for name,(x,z) in [('Spawn',data['spawn']),('Exit',data['exit'])]+[
        (f'Relay-{i+1}',p) for i,p in enumerate(data['relays'])]:
    marker=bpy.data.objects.new(name,None)
    marker.location=(x,-z,0)
    marker.empty_display_type='ARROWS'
    if name=='Spawn':
        marker.rotation_euler.z=data['yaw']
    scene.collection.objects.link(marker)
for area in bpy.context.screen.areas if bpy.context.screen else []:
    if area.type=='VIEW_3D':
        area.spaces.active.shading.color_type='MATERIAL'
        area.spaces.active.region_3d.view_distance=max(w,h)*1.5
        area.spaces.active.region_3d.view_location=(grid['origin'][0]+w/2,-grid['origin'][1]-h/2,0)
bpy.ops.wm.save_as_mainfile(filepath=output,compress=False)
