// SPDX-License-Identifier: Apache-2.0
// This entry is bundled into the standalone file. The same bytes also run
// inside its private audio worker. No module fetches or editor are needed.
import {SignalMission,GroundClock,orientation,verifyRun} from '../vendor/FPSJS/modules/sdk/index.js';
import {project,identity,hash,fire} from './project.js';
import {decodeBytes,decodeMesh,meshBytes,WORLD} from './compiler.js';
import {WorldView} from './world-view.js';
import {playtest} from './pilot.js';
import {soundtrack} from './music.js';
import {speech} from './voice.js';

const render=({music,line})=>music?soundtrack(music):speech(line);
if(typeof document==='undefined'){
  self.onmessage=({data})=>{
    const wav=render(data);self.postMessage({wav,loop:!!data.music},[wav.buffer]);
  };
}else{
  const $=id=>document.getElementById(id);
  const code=document.currentScript.textContent;
  launch($,code).catch(e=>{$('title').textContent='Cannot open mission';$('brief').textContent=e.message;});
}

async function launch($,code){
  const data=JSON.parse($('payload').textContent);
  const {manifest:m,mesh}=data.world,p=project(data.project),s=p.scene;
  const vertices=decodeMesh(mesh),daylight=decodeBytes(data.world.daylight);
  if(m.format!==WORLD||await identity(p)!==m.projectSha256||await hash(meshBytes(vertices))!==m.meshSha256||
      daylight.length!==vertices.length/2||await hash(daylight)!==m.daylightSha256)
    throw Error('The project or baked mesh does not match the build.');
  const canvas=$('world'),view=new WorldView(canvas,s,{manifest:m,vertices,daylight});
  const clock=new GroundClock(),keys=new Set(),total=s.relays.length,all=(1<<total)-1;
  const [ox,oz]=s.grid.origin,[w,d]=s.grid.size.map(v=>v*s.grid.cell),span=Math.max(w,d);
  let mission,state,hud,mode='title',last=0,frame,recording,commands,dx=0,dy=0,use=false;
  let sound=true,audio,worker,session=0,voiceEnd=0,chain=Promise.resolve();
  const sources=new Set();
  let musicSource,releaseTimer;
  document.title=s.name+' · Gmakyr';
  $('title').textContent=s.name;
  if(s.name.length>26)$('title').style.fontSize='clamp(24px,5vw,60px)';
  $('stamp').textContent='Build / '+m.projectSha256.slice(0,10);
  $('brief').textContent=(total?'Activate '+total+' amber relay'+(total===1?'':'s')+', then reach the exit. ':'Reach the exit. ')+'Press E within reach. Click the view for mouse look, or drag on touchscreens.';
  function silence(){
    clearTimeout(releaseTimer);musicSource=null;session++;worker?.terminate();worker=null;voiceEnd=0;
    for(const src of sources)src.stop();
    sources.clear();chain=Promise.resolve();
  }
  function play(wav,loop){
    const id=session;
    chain=chain.then(async()=>{
      if(id!==session||(!loop&&voiceEnd>audio.currentTime+30))return;
      const buf=await audio.decodeAudioData(wav.buffer);
      if(id!==session||(loop&&mode!=='play'))return;
      const src=audio.createBufferSource(),gain=audio.createGain();
      if(loop)musicSource=src;
      src.buffer=buf;src.loop=loop;gain.gain.value=loop ? .33 : .9;
      src.connect(gain).connect(audio.destination);sources.add(src);
      src.onended=()=>{src.disconnect();gain.disconnect();sources.delete(src);};
      const when=loop?audio.currentTime:Math.max(voiceEnd,audio.currentTime);
      if(!loop)voiceEnd=when+buf.duration;
      src.start(when);
    }).catch(()=>{if(id===session)mute();});
  }
  function mute(){
    silence();sound=false;$('sound').textContent='Sound off';$('sound').setAttribute('aria-pressed','false');
  }
  function startAudio(){
    if(!sound)return;
    try{
      audio??=new AudioContext();audio.resume().catch(mute);
      const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
      worker.onmessage=({data,target})=>{if(worker===target)play(data.wav,data.loop);};
      worker.onerror=e=>{if(e.target===worker)mute();};
      worker.postMessage({music:p.music});
    }catch{mute();}
  }
  $('sound').onclick=()=>{
    if(sound){mute();return;}
    sound=true;$('sound').textContent=sound?'Sound on':'Sound off';
    $('sound').setAttribute('aria-pressed',String(sound));
  };
  function event(name){
    hud=fire(p.events,name,hud);
    for(const line of hud.lines)worker?.postMessage({line});
    $('message').textContent=hud.message;
    let active=0;
    for(let n=state.mask;n;n&=n-1)active++;
    $('score').textContent=(commands?'Demo  /  ':'')+active+' / '+total+' relays  ·  '+hud.points+' pts';
  }
  $('quality').onclick=()=>{
    view.shadowSize=view.shadowSize===1024?512:view.shadowSize?0:1024;
    $('quality').textContent='Shadows '+(view.shadowSize===1024?'high':view.shadowSize?'low':'baked');
    draw();
  };
  function draw(){
    renderView();
    if(view.shadowError){
      $('quality').textContent='Shadows baked';
      $('quality').disabled=true;
    }
  }
  function renderView(){
    if(!state){
      view.draw([ox+w*.5+span*.28,span*.64,oz+d*.5+span*.77],orientation(.59,-.64));
      return;
    }
    const {mask,position:[x,z],yaw,pitch}=state;
    view.setRelays(mask);view.draw([x,1.59,z],orientation(yaw,pitch),state.ticks);
    const batches=view.visible+' / '+m.sectors.length+' sectors';
    if($('batches').textContent!==batches)$('batches').textContent=batches;
    const index=s.relays.findIndex((_,i)=>!(mask&(1<<i)));
    const [tx,tz]=index<0?s.exit:s.relays[index],dist=Math.hypot(tx-x,tz-z);
    const angle=Math.atan2(x-tx,z-tz)-yaw;
    const arrow=['↑','↖','←','↙','↓','↘','→','↗'][(Math.round(angle*4/Math.PI)+8)%8];
    const target=arrow+' '+(index<0?'Exit':'Relay '+(index+1))+' · '+dist.toFixed(1)+' m';
    if($('target').textContent!==target)$('target').textContent=target;
    const close=t=>Math.hypot(t[0]-x,t[1]-z)<=1.55&&mission.world.floor.clear(state.position,t);
    $('prompt').hidden=commands!==null||!(index<0?close(s.exit):s.relays.some((r,i)=>!(mask&(1<<i))&&close(r)));
  }
  function clear(){keys.clear();use=false;dx=dy=0;clock.reset();}
  function overlay(label,text){
    cancelAnimationFrame(frame);clear();
    if(mode==='done'){
      // Let extraction dialogue finish after the score panel opens.
      musicSource?.stop();releaseTimer=setTimeout(silence,60000);
    }else silence();
    if(document.pointerLockElement)document.exitPointerLock();
    $('label').textContent=label;$('brief').textContent=text;
    $('cover').hidden=false;$('hud').hidden=true;
    $('start').textContent=mode==='paused'?'Resume ▶':'Play again ▶';
    $('restart').hidden=mode!=='paused';$('save').hidden=!recording;
  }
  function pause(){
    if(mode!=='play')return;
    mode='paused';overlay('Paused','Resume the mission or start again from the entry point.');
  }
  const held=k=>Number(keys.has(k)),turn=v=>Math.max(-127,Math.min(127,Math.round(v)));
  function step(){
    if(state.phase!=='running')return;
    const before=state.mask;
    mission.step(commands?commands[state.ticks]:[held('KeyD')-held('KeyA'),held('KeyW')-held('KeyS'),
      turn(dx+10*(held('ArrowLeft')-held('ArrowRight'))),turn(dy+10*(held('ArrowUp')-held('ArrowDown'))),Number(use)]);
    state=mission.state;dx=dy=0;use=false;
    if(before!==state.mask){event('relay');if(state.mask===all)event('all');}
    if(state.phase==='extracted')event('exit');
  }
  function loop(now){
    if(mode!=='play')return;
    clock.advance(Math.max(0,now-last)/1000,step);last=now;
    draw();
    if(state.phase==='running'){frame=requestAnimationFrame(loop);return;}
    mode='done';recording=mission.save();verifyRun(recording);
    overlay(state.phase==='extracted'?'Extraction complete':'Time expired',
      hud.message+' · '+hud.points+' pts · '+state.ticks+' ticks · Replay verified');
  }
  function begin(demo,resume=false){
    if(mode==='play')return;
    if(!resume){
      let route=null;
      if(demo){
        try{route=JSON.parse(playtest(s).replay).commands;}
        catch(e){$('brief').textContent='Pilot unavailable · '+e.message;return;}
      }
      commands=route;recording=null;mission=new SignalMission(s);state=mission.state;
      hud={points:0,message:''};
    }
    mode='play';clear();silence();startAudio();
    if(!resume)event('start');
    $('cover').hidden=true;$('hud').hidden=false;
    last=performance.now();frame=requestAnimationFrame(loop);
  }
  $('start').onclick=()=>begin(false,mode==='paused');
  $('restart').onclick=()=>begin(false);
  $('demo').onclick=()=>begin(true);
  $('pause').onclick=pause;
  $('save').onclick=()=>{
    const a=document.createElement('a'),url=URL.createObjectURL(new Blob([recording],{type:'application/json'}));
    a.href=url;a.download='mission.run.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  window.addEventListener('keydown',e=>{
    if(mode!=='play')return;
    if(e.code==='Escape'){pause();return;}
    if(commands||!/^Key[WASDE]$|^Arrow/.test(e.code))return;
    e.preventDefault();keys.add(e.code);if(!e.repeat&&e.code==='KeyE')use=true;
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);if(b.dataset.key==='KeyE')use=true;};
    b.onlostpointercapture=()=>keys.delete(b.dataset.key);
  }
  let drag;
  canvas.onpointerdown=e=>{
    if(mode!=='play'||commands)return;
    if(e.pointerType==='touch'){drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);}
    else canvas.requestPointerLock?.()?.catch(()=>{});
  };
  canvas.onpointermove=e=>{
    if(mode!=='play'||commands)return;
    if(document.pointerLockElement===canvas){dx-=e.movementX*.6;dy-=e.movementY*.6;}
    else if(drag&&canvas.hasPointerCapture(e.pointerId)){
      dx-=e.clientX-drag[0];dy-=e.clientY-drag[1];drag[0]=e.clientX;drag[1]=e.clientY;
    }
  };
  document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)pause();});
  window.addEventListener('blur',pause);
  window.addEventListener('pagehide',()=>{pause();silence();});
  window.addEventListener('resize',draw);
  draw();$('start').disabled=false;$('demo').disabled=false;
}
