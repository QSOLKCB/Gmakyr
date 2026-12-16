// SPDX-License-Identifier: Apache-2.0
import {checkVoice,defaultVoice} from './voice.js';
import {admitScene,compileScene,surveyScene} from '../vendor/FPSJS/modules/sdk/index.js';
import {chunkGrid} from '../vendor/VANILLAJS/modules/chunk-grid/index.js';
import {checkMusic,defaultMusic} from './music.js';

export const FORMAT='gmakyr.project.v1',PATCH='gmakyr.patch.v1',MAX=5*1024*1024;
const encoder=new TextEncoder();
export function parse(text,max=MAX){
  if(typeof text!=='string'||text.length>max||encoder.encode(text).length>max)throw Error('File exceeds budget');
  return JSON.parse(text);
}
function keys(row,names){
  const fields=names.split(' ');
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==fields.length||
    !fields.every(k=>Object.hasOwn(row,k)))throw Error('Expected '+names);
}
export const triggers=['start','relay','all','exit'],actions=['message','points','speak'];
function event(row){
  keys(row,'when action value');
  const {when,action,value}=row;
  if(!triggers.includes(when)||!actions.includes(action))throw Error('Invalid event condition or action');
  if(action==='message'&&(typeof value!=='string'||!value.trim()||value.length>100||/[\x00-\x1f<>]/.test(value)))
    throw Error('Expected a short plain message');
  if(action==='points'&&(!Number.isInteger(value)||Math.abs(value)>10000))
    throw Error('Expected integer points within ±10000');
  return Object.freeze({when,action,value:action==='speak'?checkVoice(value):value});
}
export function fire(events,when,hud){
  const next={...hud,lines:[]};
  for(const e of events)if(e.when===when){
    if(e.action==='points')next.points+=e.value;
    else if(e.action==='speak')next.lines.push(e.value);
    else next.message=e.value;
  }
  return next;
}
export function project(raw){
  if(raw?.format==='fpsjs.scene.v1')raw={format:FORMAT,scene:raw,events:[],music:defaultMusic(),voice:defaultVoice()};
  keys(raw,'format scene events music voice');
  if(raw.format!==FORMAT||!Array.isArray(raw.events)||raw.events.length>32)throw Error('Invalid project or too many events');
  const scene=admitScene(raw.scene);
  if(encoder.encode(JSON.stringify(scene)).length>4*1024*1024)throw Error('Scene exceeds FPSJS byte budget');
  compileScene(scene);
  return Object.freeze({format:FORMAT,scene,events:Object.freeze(raw.events.map(event)),music:checkMusic(raw.music),voice:checkVoice(raw.voice)});
}
export async function hash(value){
  const bytes=typeof value==='string'?encoder.encode(value):value;
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export const identity=p=>hash(JSON.stringify(p));
export function analyse(input){
  const world=compileScene(input),s=world.scene,survey=surveyScene(s);
  let chunks=null;
  try{
    const grid=chunkGrid(world.boxes,8);
    chunks={occupied:grid.chunks,nearSpawn:grid.query([s.spawn[0],1.59,s.spawn[1]],0).length};
  }catch(error){chunks={warning:error.message};}
  return {name:s.name,...survey,boxes:world.boxes.length,chunks};
}
export function describe(p){
  const r=analyse(p.scene);
  return {...r,legs:r.legs.map(({path,...leg})=>leg)};
}
function index(rows,id){
  const i=rows.findIndex(r=>r.id===id);
  if(i<0)throw Error('Unknown instance '+id);
  return i;
}
// Both the UI and the command line pass inert JSON through the same reducer.
export function edit(p,ops){
  if(!Array.isArray(ops)||!ops.length||ops.length>128)throw Error('Expected 1–128 operations');
  // Changes replace rows, never mutate a nested asset or position in place.
  // Preserve FPSJS's compiled-world cache on sound and event-only edits.
  const draft={...p},s={...p.scene,instances:p.scene.instances.slice(),
    assets:p.scene.assets.slice(),materials:p.scene.materials.slice()};
  if(ops.some(op=>!['music','voice','events'].includes(op?.op)))draft.scene=s;
  for(const op of ops){
    switch(op?.op){
      case 'place':keys(op,'op instance');s.instances.push(op.instance);break;
      case 'transform':{
        keys(op,'op id at turn scale');
        const i=index(s.instances,op.id);
        s.instances[i]={...s.instances[i],at:op.at,turn:op.turn,scale:op.scale};break;
      }
      case 'remove':keys(op,'op id');s.instances.splice(index(s.instances,op.id),1);break;
      case 'asset':keys(op,'op asset');s.assets.push(op.asset);break;
      case 'material':keys(op,'op material');s.materials.push(op.material);break;
      case 'spawn':keys(op,'op at yaw');s.spawn=op.at;s.yaw=op.yaw;break;
      case 'exit':keys(op,'op at');s.exit=op.at;break;
      case 'relays':keys(op,'op points');s.relays=op.points;break;
      case 'events':keys(op,'op rows');draft.events=op.rows;break;
      case 'voice':keys(op,'op settings');draft.voice=op.settings;break;
      case 'music':keys(op,'op settings');draft.music=op.settings;break;
      case 'rename':keys(op,'op name');s.name=op.name;break;
      case 'grid':keys(op,'op grid');s.grid=op.grid;break;
      default:throw Error('Unsupported edit');
    }
  }
  return project(draft);
}
export async function propose(p,text){
  const patch=parse(text,256*1024);
  keys(patch,'format base ops');
  if(patch.format!==PATCH||patch.base!==await identity(p))throw Error('Stale proposal. Export the current project first.');
  const next=edit(p,patch.ops);
  return {next,ops:patch.ops,before:describe(p),after:describe(next)};
}
