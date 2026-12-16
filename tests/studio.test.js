// SPDX-License-Identifier: Apache-2.0
import {test,expect} from 'bun:test';
import {starter} from '../src/starter.js';
import {parse,edit,project,identity,describe,propose,fire,PATCH,hash} from '../src/project.js';
import {soundtrack,patterns} from '../src/music.js';
import {speech} from '../src/voice.js';
import {playtest} from '../src/pilot.js';
import {SignalMission,verifyRun} from '../vendor/FPSJS/modules/sdk/index.js';
test('project round trip and FPSJS-only handoff',async()=>{
  const p=starter();
  expect(project(parse(JSON.stringify(p)))).toEqual(p);
  expect(project(p.scene).scene).toEqual(p.scene);
  expect(describe(p).boxes).toBe(60);
  expect(describe(p).connected).toBe(true);
  expect(describe(p).chunks.occupied).toBe(11);
  expect(await identity(p)).toBe('6544720619b733eea19d98a27359d0a2500051186e118d34f8dcbfca515517ba');
});
test('ops are bounded and atomic, stale edits and unknown fields refused',async()=>{
  const p=starter(),base=await identity(p);
  const ops=await Bun.file(new URL('../examples/edits.json',import.meta.url)).json();
  const text=JSON.stringify({format:PATCH,base,ops});
  const {next,after}=await propose(p,text);
  expect(after.connected).toBe(true);expect(after.boxes).toBe(64);
  await expect(propose(next,text)).rejects.toThrow('Stale');
  for(const bad of [{op:'run'},{op:'place',instance:p.scene.instances[0]},{op:'rename',name:'OK',other:0},
    {op:'events',rows:[{when:'relay',action:'execute',value:1}]},{op:'music',settings:{...p.music,adsr:[]}},
    {op:'transform',id:'gate',at:[9,0,0],turn:-1,scale:1}]){
    expect(()=>edit(p,[...ops,bad])).toThrow();
  }
  expect(()=>parse('ø'.repeat(100),180)).toThrow();
  expect(()=>edit(p,Array(129).fill(ops[0]))).toThrow();
  expect(await identity(p)).toBe(base);
});
test('unreachable drafts have no playable admission',()=>{
  const blocked=edit(starter(),[{op:'spawn',at:[-5,2],yaw:0}]);
  expect(describe(blocked).connected).toBe(false);
  expect(()=>new SignalMission(blocked.scene)).toThrow('Unreachable');
});
test('follow the actual starter path, use each relay, extract and verify the run',()=>{
  const {result,replay}=playtest(starter().scene);
  expect(result.phase).toBe('extracted');expect(verifyRun(replay)).toEqual(result);
  const corrupt=JSON.parse(replay);
  corrupt.result.mask=0;
  expect(()=>verifyRun(JSON.stringify(corrupt))).toThrow();
});
test('event conditions award points once per call and keep speech separate',()=>{
  const {events}=starter();
  let hud={points:0};
  for(const when of ['start','relay','relay','all','exit']){
    hud=fire(events,when,hud);
    expect(hud.lines.length).toBe(when==='relay'?1:0);
  }
  expect(hud.points).toBe(1000);expect(hud.message).toBe('Freight secured');
});
test('chip song and voice have pinned PCM WAV results, editable envelopes and bounded inputs',async()=>{
  const {music,voice}=starter(),track=soundtrack(music),line=speech(voice);
  expect(await hash(track)).toBe('c2e3738108d4be7e9ca6203c6e7d7019215a43527611e6259049743cdff6315f');
  expect(await hash(line)).toBe('b7cbcda5187511ceaeff30adf701ed6867a176151296ad3323d5670545d3339b');
  for(const wav of [track,line])expect(new DataView(wav.buffer).getUint32(40,true)).toBe(wav.length-44);
  const m=structuredClone(music);m.adsr[0][0]=9;
  expect(await hash(soundtrack(m))).not.toBe(await hash(track));
  expect(await hash(speech({...voice,pitch:200}))).not.toBe(await hash(line));
  expect(()=>speech({...voice,text:'?'.repeat(99)})).toThrow();
  expect(()=>patterns({...music,bpm:0})).toThrow();
  for(const style of ['Drift','Pulse','Rush'])expect(patterns({...music,style,bpm:80})).toHaveLength(8);
});

test('CLI replay is re-readable and existing outputs stay intact',async()=>{
  const {mkdtempSync,rmSync,readFileSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const dir=mkdtempSync(tmpdir()+'/gm-test-');
  try{
    const call=(...args)=>Bun.spawnSync([process.execPath,'tools/gm.js',...args]);
    const input=dir+'/project.json',out=dir+'/replay.json';
    expect(call('new',input).exitCode).toBe(0);
    expect(call('playtest',input,out).exitCode).toBe(0);
    const replay=readFileSync(out,'utf8');
    expect(verifyRun(replay).phase).toBe('extracted');
    expect(call('new',out).exitCode).toBe(1);
    expect(readFileSync(out,'utf8')).toBe(replay);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
