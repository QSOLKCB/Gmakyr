// SPDX-License-Identifier: Apache-2.0
import {test,expect} from 'bun:test';
import {buildPortals,PortalVisibility} from '../src/portals.js';
import {perspective,viewMatrix,multiplyMatrices} from '../vendor/FPSJS/vendor/vanillajs/modules/math/index.js';
import {orientation} from '../vendor/FPSJS/modules/sdk/index.js';
import {starter} from '../src/starter.js';
import {edit,hash} from '../src/project.js';
import {compileWorld,packWorld,decodeBytes} from '../src/compiler.js';
import {gameHTML} from '../src/export.js';
import {playtest} from '../src/pilot.js';
import ops from '../examples/lightwell.json';

const slab=(x,z,w,y=1.5,h=3)=>({center:[x,y,z],size:[w,h,.2]});
const door=(x,z)=>[slab(x-5,z,8),slab(x+5,z,8),slab(x,z,2,2.75,.5)];
function camera(boxes,eye=[0,1.5,0],yaw=0,pitch=0){
  const portals=new PortalVisibility(buildPortals(boxes));
  const proj=perspective(1.12,1.7),view=viewMatrix(eye,orientation(yaw,pitch));
  const vp=multiplyMatrices(proj,view);
  expect(portals.update(eye,view,proj)).toBe(true);
  return (x,y,z,size=.05)=>portals.sees(portals.bounds([x-size,y-size,z-size],[x+size,y+size,z+size]),vp);
}

test('in-frustum targets need a continuous view through every door',()=>{
  const open=camera([...door(0,-2),...door(0,-5)]);
  expect(open(0,1.5,-8)).toBe(true);
  expect(open(3,1.5,-8)).toBe(false);
  const offset=camera([...door(0,-2),...door(3,-5)]);
  expect(offset(0,1.5,-8)).toBe(false);
  expect(offset(0,1.5,-3)).toBe(true);
  expect(offset(0,1.5,-5)).toBe(true); // The wall itself remains visible.
  expect(camera([slab(0,-2,18)])(0,1.5,-8)).toBe(false);
});

test('elevated apertures, reverse traversal, near plane and spanning objects',()=>{
  const boxes=[slab(0,-3,20,1.5,1)];
  const sees=camera(boxes);
  expect(sees(0,1.5,-6)).toBe(false);
  expect(sees(0,3,-6)).toBe(true);
  expect(sees(0,0,-6)).toBe(true);
  expect(sees(0,1.5,-4,1.2)).toBe(true);
  expect(camera(boxes,[0,1.5,-7],Math.PI)(0,1.5,-1)).toBe(false);
  expect(camera(boxes,[0,1.5,-2.99])(0,1.5,-6)).toBe(true);
  const side=[{center:[3,1.5,0],size:[.5,3,12]}];
  expect(camera(side,[0,1.5,0],-Math.PI/2)(6,1.5,0)).toBe(false);
});

test('multiple paths and the grid budget fail open',()=>{
  const screens=Array.from({length:30},(_,i)=>slab(i*2-29,-18,1));
  const graph=buildPortals(screens);
  expect(graph.x.length).toBeLessThanOrEqual(20);
  const sees=camera(screens);
  for(let x=-14;x<=14;x+=2)expect(sees(x*2,1.5,-36)).toBe(true);
});

test('Lightwell is playable and its separate daylight stream is bound to the build',async()=>{
  const p=edit(starter(true),ops),world=await compileWorld(p);
  const {result,replay}=playtest(p.scene);
  expect(result.phase).toBe('extracted');
  expect(await hash(replay)).toBe('e431459d344f47c2d52d25e56019182ceefce3eb2a29dbb95b1cb6a087236db7');
  expect(world.daylight.length).toBe(world.vertices.length/2);
  expect(await hash(decodeBytes(packWorld(world).daylight))).toBe(world.manifest.daylightSha256);
  world.daylight[0]^=1;
  await expect(gameHTML(p,world,{})).rejects.toThrow('changed');
});
