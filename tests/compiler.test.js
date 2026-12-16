// SPDX-License-Identifier: Apache-2.0
import {test,expect} from 'bun:test';
import {starter} from '../src/starter.js';
import {edit,identity,hash} from '../src/project.js';
import {compileWorld,meshBytes,decodeMesh,packWorld} from '../src/compiler.js';
import {visible} from '../src/world-view.js';
import {gameHTML} from '../src/export.js';
import {perspective} from '../vendor/FPSJS/vendor/vanillajs/modules/math/index.js';

test('stable bake, little endian mesh and complete, non-overlapping draw ranges',async()=>{
  const p=starter(),a=await compileWorld(p),b=await compileWorld(JSON.parse(JSON.stringify(p)));
  expect(a.manifest).toEqual(b.manifest);
  const m=a.manifest;
  expect(m.projectSha256).toBe(await identity(p));
  expect(m.meshSha256).toBe('ddce8a7050637bd4d5f7a1eef7e8c6a8961f00eafbcc8826ed184dcdcae51bbe');
  expect(m.lighting).toEqual({samples:955,shaded:266});
  expect(m.sectors.length).toBe(12);
  expect(m.triangles).toBe(1584);
  const v=decodeMesh(packWorld(a).mesh);
  expect(await hash(meshBytes(v))).toBe(m.meshSha256);
  let end=0;
  for(const {first,count,min,max} of m.sectors){
    expect(first).toBe(end);
    expect(count%3).toBe(0);
    for(let i=first;i<first+count;i++)for(let c=0;c<3;c++){
      const value=v[6*i+c];
      if(!(value>=min[c]&&value<=max[c]))throw Error('vertex outside sector');
    }
    end+=count;
  }
  expect(end*6).toBe(v.length);
});

test('unreachable input fails, while an empty level still has a floor',async()=>{
  const p=starter(true),a=await compileWorld(p);
  expect(a.manifest.boxes).toBe(0);
  expect(a.manifest.lighting.shaded).toBe(0);
  expect(a.manifest.triangles).toBe(24*18*2);
  const blocked=edit(starter(),[{op:'spawn',at:[-5,2],yaw:0}]);
  await expect(compileWorld(blocked)).rejects.toThrow('Unreachable');
});

test('clip test retains crossing sectors and rejects those wholly out of view',()=>{
  const matrix=perspective(1.12,1);
  const sees=(min,max)=>visible({min,max},matrix);
  expect(sees([-2,-2,-5],[2,2,-3])).toBe(true);
  expect(sees([-20,-1,-2],[.1,1,-1])).toBe(true);
  expect(sees([-1,-1,-1],[1,1,1])).toBe(true);
  expect(sees([-1,-1,2],[1,1,3])).toBe(false);
  expect(sees([10,1,-2],[11,2,-1])).toBe(false);
  expect(sees([-1,5,-2],[1,6,-1])).toBe(false);
  expect(sees([-1,0,-1500],[1,1,-1400])).toBe(false);
});

test('large boundary-spanning boxes have one owner with expanded bounds',async()=>{
  const p=edit(starter(true),[{op:'place',instance:{id:'bridge',asset:'wall',at:[7,4,0],turn:0,scale:8}}]);
  const {manifest:m}=await compileWorld(p);
  expect(m.triangles).toBe(24*18*2+24);
  expect(m.sectors.filter(s=>s.min[0]<=-9&&s.max[0]>=23)).toHaveLength(1);
});

test('a stale project or changed mesh cannot be packaged and project text remains data',async()=>{
  const p=starter(),world=await compileWorld(p),runtime={template:'<body></body>',script:'void 0',notices:'</script>'};
  const renamed=edit(p,[{op:'rename',name:'Dock $& ☀'}]);
  await expect(gameHTML(renamed,world,runtime)).rejects.toThrow('changed');
  const html=await gameHTML(renamed,await compileWorld(renamed),runtime);
  expect(html).toContain('Dock $& ☀');
  expect(html.match(/<\/script>/g)).toHaveLength(2);
  world.vertices[0]+=1;
  await expect(gameHTML(p,world,runtime)).rejects.toThrow('changed');
});

test('64×64 grid and 1,600 boxes match the exhaustive lighting reference',async()=>{
  const stack={id:'stack',splats:[],boxes:Array.from({length:8},(_,i)=>({
    material:'ice',size:[.5,.5,.5],center:[0,3+i*.7,0]
  }))};
  const rows=Array.from({length:200},(_,i)=>({op:'place',instance:{
    asset:'stack',id:'stack-'+i,at:[i%20*3-30,0,Math.floor(i/20)*5-22],turn:i%4,scale:1
  }}));
  const first=edit(starter(true),[{op:'asset',asset:stack},
    {op:'grid',grid:{origin:[-32,-32],size:[64,64],cell:1}},...rows.slice(0,100)]);
  const {manifest:m}=await compileWorld(edit(first,rows.slice(100)));
  expect(m.sectors.length).toBe(64);
  expect(m.boxes).toBe(1600);
  expect(m.triangles).toBe(27392);
  expect(m.meshSha256).toBe('a3449d3f6a8854d6449abf7399c36dc205f5d5a7c77ebc377a8f7b7c02f8742b');
});

test('a roof larger than the index bucket budget still shades the entire floor',async()=>{
  const roof={id:'roof',splats:[],boxes:[{center:[0,4,0],size:[80,1,80],material:'steel'}]};
  const p=edit(starter(true),[{op:'asset',asset:roof},
    {op:'place',instance:{asset:'roof',id:'ceiling',at:[0,0,0],turn:0,scale:1}}]);
  expect((await compileWorld(p)).manifest.lighting.shaded).toBe(25*19);
});
