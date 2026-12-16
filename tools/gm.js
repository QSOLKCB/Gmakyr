// SPDX-License-Identifier: Apache-2.0
import {openSync,writeFileSync,closeSync} from 'node:fs';
import {project,parse,describe,identity,propose,hash,PATCH,MAX} from '../src/project.js';
import {playtest} from '../src/pilot.js';
import {starter} from '../src/starter.js';
import {soundtrack} from '../src/music.js';
import {speech} from '../src/voice.js';
import {compileWorld,packWorld} from '../src/compiler.js';
import {gameHTML} from '../src/export.js';
import {runtime} from './runtime.js';
import {compileScene} from '../vendor/FPSJS/modules/sdk/index.js';

async function read(path,max=MAX){
  const file=Bun.file(path);
  if(!await file.exists()||file.size>max)throw Error('Missing or oversized input');
  return new TextDecoder('utf-8',{fatal:true}).decode(await file.slice(0,max+1).arrayBuffer());
}
const print=value=>console.log(JSON.stringify(value,null,2));
async function write(path,value){
  const data=(typeof value==='string'||value instanceof Uint8Array)?value:JSON.stringify(value);
  const fd=openSync(path,'wx');
  try{writeFileSync(fd,data);}finally{closeSync(fd);}
  print({output:path,sha256:await hash(data)});
}
async function run([command,input,other,out]){
  if(command==='new'||command==='blank')return write(input,starter(command==='blank'));
  const p=project(parse(await read(input))),base=await identity(p);
  switch(command){
    case 'inspect':print({base,report:describe(p),project:p});break;
    case 'check':{
      const report=describe(p);print({base,...report});
      if(!report.connected)process.exitCode=2;
      break;
    }
    case 'patch':{
      const ops=parse(await read(other,250*1024),250*1024);
      const patch={format:PATCH,base,ops};
      const result=await propose(p,JSON.stringify(patch));
      print({before:result.before,after:result.after});
      if(!result.after.connected)throw Error('Patch disconnects objectives');
      return write(out,patch);
    }
    case 'apply':{
      const {next,after}=await propose(p,await read(other,256*1024));
      if(!after.connected)throw Error('Patch disconnects objectives');
      return write(out,next);
    }
    case 'scene':return write(other,p.scene);
    case 'music':return write(other,soundtrack(p.music));
    case 'voice':return write(other,speech(p.voice));
    case 'playtest':{
      const {result,replay}=playtest(p.scene);
      print({base,result,replaySha256:await hash(replay)});
      if(other)await write(other,replay);
      break;
    }
    case 'compile':
    case 'build':{
      const world=await compileWorld(p),m=world.manifest;
      print({base,meshSha256:m.meshSha256,daylightSha256:m.daylightSha256,triangles:m.triangles,
        sectors:m.sectors.length,cells:(m.portals.x.length+1)*(m.portals.z.length+1),lighting:m.lighting});
      if(command==='compile')return write(other,packWorld(world));
      return write(other,await gameHTML(p,world,await runtime()));
    }
    case 'geometry':{
      const {boxes,splats,scene}=compileScene(p.scene);
      if(splats.length)throw Error('Blender handoff only supports box geometry');
      const {name,spawn,yaw,relays,exit,grid}=scene;
      return write(other,{base,name,grid,spawn,yaw,relays,exit,boxes});
    }
    default:throw Error('Use new, blank, inspect, check, playtest, patch, apply, scene, music, voice, compile or build');
  }
}
run(Bun.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
