// SPDX-License-Identifier: Apache-2.0
import {GroundClock,HybridView,SignalMission,OrbitCamera,orientation,verifyRun} from '../vendor/FPSJS/modules/sdk/index.js';
import {inspectPaletteItem} from '../vendor/FOUNDRY/sdk/palette.js';
import {edit,project,parse,describe,identity,propose,fire,PATCH,MAX,triggers,actions} from './project.js';
import {starter} from './starter.js';
import {icon,drawPlan} from './plan.js';
import {patterns,soundtrack} from './music.js';
import {speech} from './voice.js';

const $=id=>document.getElementById(id);
function status(message,bad=false){$('status').textContent=message;$('status').classList.toggle('bad',bad);}
const safe=fn=>async(...args)=>{try{await fn(...args);}catch(e){status(e.message,true);}};
const click=(id,fn)=>$(id).onclick=safe(fn);
const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
const num=id=>$(id).valueAsNumber;
function button(container,text,fn){
  const b=el('button',text);b.type='button';b.onclick=safe(fn);container.append(b);return b;
}
function input(parent,id,label,value,type='number'){
  const wrap=el('label',label),n=el('input');n.id=id;n.type=type;n.value=value;
  n.required=true;n.step='any';wrap.append(n);parent.append(wrap);return n;
}
function save(name,content,type='application/json'){
  const a=el('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function read(file,limit=MAX){
  if(!file||file.size>limit)throw Error('Missing or oversized file');
  return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
}
let p=starter(),rev=0,selected='entry',tool='Select',assetId,hit,pending,view,orbiting=false,mission;
const undo=[],redo=[],orbit=new OrbitCamera(),keys=new Set(),clock=new GroundClock();
const selectedRow=()=>p.scene.instances.find(r=>r.id===selected);
function invalidate(){pending=null;$('accept').disabled=true;$('diff').textContent='Review the current patch before applying.';}
function commit(next,message='Changes applied',history=true){
  if(mission)throw Error('Stop playtesting before editing');
  if(history&&JSON.stringify(p)===JSON.stringify(next)){status('No changes');return;}
  if(history){
    const text=JSON.stringify(p);
    undo.push(text);
    while(undo.length>32||undo.reduce((sum,s)=>sum+s.length,0)>8*1024*1024)undo.shift();
    redo.length=0;
  }
  stopAudio();p=next;rev++;invalidate();refresh();status(message);
}
function change(...ops){commit(edit(p,ops));}
function travel(from,to){
  if(!from.length||mission)return;
  to.push(JSON.stringify(p));commit(project(parse(from.pop())),'History restored',false);
}
click('undo',()=>travel(undo,redo));click('redo',()=>travel(redo,undo));
click('new',()=>commit(starter(true),'New level · undo to restore previous project'));
click('open',()=>$('file').click());
$('file').onchange=safe(async()=>{
  const version=rev,file=$('file').files[0];$('file').value='';
  const next=project(parse(await read(file)));
  if(version!==rev)throw Error('Project changed while opening');
  commit(next,'Opened '+file.name);
});
click('save',()=>save('level.gmakyr.json',JSON.stringify(p)));
click('export',()=>save('level.fpsjs.json',JSON.stringify(p.scene)));
$('name').onchange=safe(()=>change({op:'rename',name:$('name').value}));
function tab(name){
  if(mission)return;
  for(const b of document.querySelectorAll('[data-tab]')){
    const active=b.dataset.tab===name;
    b.classList.toggle('active',active);$(b.dataset.tab).hidden=!active;
  }
  if(name==='scene')draw();
}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
function choose(name,id){
  tool=name;assetId=id;
  for(const b of document.querySelectorAll('#tools button,#palette button'))b.classList.toggle('active',b.dataset.asset?b.dataset.asset===id:b.textContent===name);
  $('hint').textContent=({Select:'Select an object · S start / E exit / numbers are relays',Place:'Place '+id+' · Esc to select',
    Move:'Click a destination for the selected object',Spawn:'Set the starting point',Exit:'Set the exit',Relay:'Add a relay',Erase:'Remove a relay or object'})[name];
}
for(const t of ['Select','Move','Spawn','Exit','Relay','Erase'])button($('tools'),t,()=>{mode(false);choose(t);});
for(const axis of ['X','Y','Z'])input($('position'),axis,axis,0);
function inspect(){
  const row=selectedRow();
  $('inspector').hidden=!row;
  if(row){
    $('selected').textContent=row.id+' / '+row.asset;
    ['X','Y','Z'].forEach((a,k)=>$(a).value=row.at[k]);
    $('turn').selectedIndex=row.turn;$('scale').value=row.scale;
  }
  for(const b of $('tree').children)b.classList.toggle('active',b.textContent===selected);
}
function pick(id){selected=id;choose('Select');inspect();draw();}
$('inspector').onsubmit=safe(e=>{
  e.preventDefault();change({op:'transform',id:selected,at:['X','Y','Z'].map(num),turn:$('turn').selectedIndex,scale:num('scale')});
});
click('delete',()=>change({op:'remove',id:selected}));
function freeId(rows,prefix){
  let n=1;while(rows.some(r=>r.id===prefix+n))n++;
  return prefix+n;
}
function point(e){return hit?.(e,Number($('snap').value));}
$('plan').onpointermove=e=>{$('coords').textContent=point(e)?.at.join(' , ')??'';};
$('plan').onclick=safe(e=>{
  const target=point(e);if(!target)return;
  const {at,id}=target,[x,z]=at,row=selectedRow(),s=p.scene;
  switch(tool){
    case 'Select':pick(id);break;
    case 'Place':{
      const name=freeId(s.instances,'object-');
      change({op:'place',instance:{id:name,asset:assetId,at:[x,0,z],turn:0,scale:1}});
      selected=name;inspect();draw();break;
    }
    case 'Move':
      if(!row)throw Error('Select an object first');
      change({op:'transform',id:selected,at:[x,row.at[1],z],scale:row.scale,turn:row.turn});break;
    case 'Spawn':change({op:'spawn',at,yaw:s.yaw});break;
    case 'Exit':change({op:'exit',at});break;
    case 'Relay':change({op:'relays',points:[...s.relays,at]});break;
    case 'Erase':{
      const k=s.relays.findIndex(([a,b])=>Math.hypot(a-x,b-z)<.75);
      if(k>=0)change({op:'relays',points:s.relays.filter((_,j)=>j!==k)});
      else if(id)change({op:'remove',id});break;
    }
  }
});
function draw(){
  if($('scene').hidden)return;
  if(!orbiting&&!mission){hit=drawPlan($('plan'),p.scene,selected);return;}
  const canvas=$('view');
  if(!view)view=new HybridView(canvas,p.scene);
  const w=Math.max(1,Math.round(canvas.clientWidth*devicePixelRatio)),h=Math.max(1,Math.round(canvas.clientHeight*devicePixelRatio));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  if(mission){
    const {position:[x,z],yaw,pitch,mask}=mission.state;
    view.setRelays(mask);view.draw([x,1.59,z],orientation(yaw,pitch));
  }else{
    const pose=orbit.pose();view.setRelays(0);view.draw(pose.position,pose.orientation);
  }
}
function mode(on){
  orbiting=on;orbit.detach();
  $('plan').hidden=on;$('view').hidden=!on;
  $('mode').textContent=on?'Orbit preview':'Floor plan';
  $('planMode').classList.toggle('active',!on);$('orbitMode').classList.toggle('active',on);
  if(on){orbit.attach($('view'),draw);$('hint').textContent='Drag to orbit · scroll to zoom';}
  else choose(tool,assetId);
  draw();
}
click('planMode',()=>mode(false));click('orbitMode',()=>mode(true));
new ResizeObserver(safe(draw)).observe($('workspace'));
$('view').onwebglcontextlost=e=>{e.preventDefault();view=null;if(mission)stopGame();mode(false);status('Graphics context lost. Continue in 2D.',true);};

function rule(row={when:'relay',action:'points',value:100}){
  const div=el('div');div.className='rule';
  function select(options,names,current){
    const s=el('select');options.forEach((key,i)=>s.add(new Option(names[i],key)));
    s.value=current;div.append(s);return s;
  }
  select(triggers,['On start','On each relay','On last relay','On extraction'],row.when);
  const action=select(actions,['Show message','Add points','Speak'],row.action);
  const val=el('input');div.append(val);div.voice=row.action==='speak'?row.value:p.voice;
  function reset(value){
    val.type=action.value==='points'?'number':'text';val.disabled=action.value==='speak';
    val.value=val.disabled?div.voice.text:value;
  }
  action.onchange=()=>{div.voice=p.voice;reset(action.value==='points'?100:'');};reset(row.value);
  button(div,'Remove',()=>div.remove());$('rules').append(div);
}
click('addRule',()=>{if($('rules').children.length<32)rule();});
click('applyRules',()=>change({op:'events',rows:[...$('rules').children].map(div=>{
  const [condition,action,val]=div.children;
  return {when:condition.value,action:action.value,value:val.disabled?div.voice:val.type==='number'?val.valueAsNumber:val.value};
})}));

let audio,epoch=0,voiceEnd=0;
const sources=new Set();
function stopAudio(){epoch++;for(const s of sources)s.stop();sources.clear();voiceEnd=0;}
function activate(){audio??=new AudioContext();return audio.resume();}
async function playAudio(bytes,loop=false){
  const token=epoch;
  const buffer=await audio.decodeAudioData(bytes.buffer.slice(0));
  if(token!==epoch)return;
  const source=audio.createBufferSource();source.buffer=buffer;source.loop=loop;
  const gain=audio.createGain();gain.gain.value=loop ? .48 : .88;
  source.connect(gain).connect(audio.destination);
  sources.add(source);source.onended=()=>sources.delete(source);
  const at=loop?audio.currentTime:Math.max(voiceEnd,audio.currentTime);
  if(!loop)voiceEnd=at+buffer.duration;
  source.start(at);
}
const music=()=>({style:$('style').value,bpm:num('bpm'),seed:num('seed'),adsr:[0,1,2,3].map(i=>[0,1,2,3].map(k=>num('env'+i+k)))});
const voice=()=>({text:$('line').value,pitch:num('pitch'),speed:num('speed'),seed:num('noise')});
function audioControls(){
  for(const key of ['seed','bpm','style'])$(key).value=p.music[key];
  $('envelopes').replaceChildren();
  const names=['Bass','Lead','Drums','Hats'];
  names.forEach((name,i)=>{
    const row=el('div');row.append(el('b',name));
    ['Attack','Decay','Sustain','Release'].forEach((label,k)=>{
      const n=input(row,'env'+i+k,label,p.music.adsr[i][k]);n.min=0;n.max=15;n.step=1;
    });$('envelopes').append(row);
  });
  for(const [key,id] of Object.entries({text:'line',pitch:'pitch',speed:'speed',seed:'noise'}))$(id).value=p.voice[key];
  const pattern=patterns(p.music)[0];$('tracker').replaceChildren();
  names.forEach((name,i)=>pattern.rows.forEach(row=>{
    const step=el('i');if(row[i]!==null)step.className='on';step.title=name+' · '+(row[i]??'rest');$('tracker').append(step);
  }));
}
function applySound(){change({op:'music',settings:music()},{op:'voice',settings:voice()});}
click('applyMusic',applySound);click('applyVoice',applySound);
click('listen',async()=>{applySound();stopAudio();await activate();await playAudio(soundtrack(p.music),true);});
click('speak',async()=>{applySound();stopAudio();await activate();await playAudio(speech(p.voice));});
click('silence',stopAudio);
click('wav',()=>{applySound();save('track.wav',soundtrack(p.music),'audio/wav');});
click('voiceWav',()=>{applySound();save('voice.wav',speech(p.voice),'audio/wav');});
$('patch').oninput=invalidate;
click('loadPatch',()=>$('patchFile').click());
$('patchFile').onchange=safe(async()=>{
  const file=$('patchFile').files[0];$('patchFile').value='';
  $('patch').value=await read(file,256*1024);invalidate();
});
click('example',async()=>{
  invalidate();
  $('patch').value=JSON.stringify({format:PATCH,base:await identity(p),ops:[
    {op:'rename',name:'Night Freight'},
    {op:'music',settings:{...p.music,style:'Rush',bpm:144,seed:808}}
  ]},null,2);
});
click('review',async()=>{
  invalidate();
  const text=$('patch').value,version=rev;
  const result=await propose(p,text);
  if(version!==rev||text!==$('patch').value)throw Error('Patch changed during review');
  pending={...result,text,version};
  const summary=r=>r.name+' · '+r.boxes+' boxes · '+(r.connected?r.distance.toFixed(1)+' m':'UNREACHABLE');
  $('diff').textContent=['CURRENT   '+summary(result.before),'PROPOSED  '+summary(result.after),'',
    ...result.ops.map(op=>JSON.stringify(op)), '',...result.after.legs.map(l=>l.to+' · '+(l.distance===null?'blocked':l.distance.toFixed(1)+' m'))].join('\n');
  $('accept').disabled=!result.after.connected;
  status(result.after.connected?'Ready to review · no changes applied':'Unreachable objectives. Revise the proposal.',!result.after.connected);
});
click('accept',()=>{
  if(!pending||pending.version!==rev||pending.text!==$('patch').value||!pending.after.connected)throw Error('Review again');
  commit(pending.next,'Proposal applied');tab('scene');
});

let item,inspection=0;
function resetPackage(){inspection++;item=null;$('proxy').hidden=true;$('item').textContent='';}
$('pin').oninput=resetPackage;$('package').onchange=resetPackage;
click('verify',async()=>{
  resetPackage();const ticket=inspection;
  const files=$('package').files;
  if(!files.length||files.length>21)throw Error('Select one local package');
  const manifests=[...files].filter(f=>f.name==='manifest.json');
  if(manifests.length!==1||manifests[0].size>1048576)throw Error('Select one bounded manifest.json');
  const info=await inspectPaletteItem(await manifests[0].arrayBuffer(),[...files].filter(f=>f!==manifests[0]).map(f=>[f.name,f]),$('pin').value);
  if(ticket!==inspection)return;
  item=info;
  $('item').textContent=info.assetId+' · '+info.size.map(n=>n.toFixed(2)).join(' × ')+' m · '+info.levels[0].triangles+' triangles · Local preview only · Rights '+info.provenance.rightsStatus;
  $('proxy').hidden=false;
});
click('proxy',()=>{
  if(!item||!p.scene.materials.length)throw Error('Inspect a package and provide a scene material first');
  const id=freeId(p.scene.assets,'proxy-'),size=item.size;
  change({op:'asset',asset:{id,boxes:[{center:[0,size[1]/2,0],size,material:p.scene.materials[0].id}],splats:[]}});
  mode(false);choose('Place',id);status('Plain measured box only · source model stays local');
});

let hud,last,frame,use=false,lookX=0,lookY=0;
let speechQueue=Promise.resolve();
function queueSpeech(lines){
  const token=epoch;
  for(const line of lines){
    speechQueue=speechQueue.then(async()=>{
      if(epoch!==token||voiceEnd>audio.currentTime+30)return;
      await playAudio(speech(line));
    }).catch(e=>status(e.message,true));
  }
}
function trigger(when){
  hud=fire(p.events,when,hud);
  if(audio)queueSpeech(hud.lines);
}
function clearKeys(){keys.clear();use=false;lookX=lookY=0;clock.reset();}
function stopGame(){
  cancelAnimationFrame(frame);clearKeys();stopAudio();
  if(document.pointerLockElement===$('view'))document.exitPointerLock();
  mission=null;document.body.classList.remove('playing');$('hud').hidden=true;$('play').textContent='▶ Playtest';
  mode(false);status('Back in editor');
}
function tick(){
  if(mission.phase!=='running')return;
  const key=n=>Number(keys.has(n)),clamp=v=>Math.max(-127,Math.min(127,Math.round(v)));
  const before=mission.state.mask;
  mission.step([key('KeyD')-key('KeyA'),key('KeyW')-key('KeyS'),clamp(lookX+10*(key('ArrowLeft')-key('ArrowRight'))),clamp(lookY),Number(use)]);
  use=false;lookX=lookY=0;
  if(before!==mission.state.mask){
    trigger('relay');
    if(mission.state.mask===(1<<p.scene.relays.length)-1)trigger('all');
  }
  if(mission.phase==='extracted')trigger('exit');
}
function loop(now){
  if(!mission)return;
  clock.advance(Math.max(0,now-last)/1000,tick);last=now;
  const active=mission.state.mask.toString(2).split('1').length-1;
  $('hud').textContent=mission.phase+' · '+active+'/'+p.scene.relays.length+' relays · '+hud.points+' pts · '+hud.message;
  draw();
  if(mission.phase==='running')frame=requestAnimationFrame(loop);
  else{
    verifyRun(mission.save());
    status('FPSJS replay verified · Esc to return');
    if(document.pointerLockElement)document.exitPointerLock();
  }
}
click('play',async()=>{
  if(mission){stopGame();return;}
  const next=new SignalMission(p.scene);
  tab('scene');mode(true);orbit.detach();stopAudio();mission=next;clearKeys();
  document.body.classList.add('playing');$('hud').hidden=false;$('play').textContent='■ Stop';
  $('hint').textContent='WASD move · arrows turn · click for mouse · E use · Esc stop';
  $('mode').textContent='Playtest';$('view').focus();
  let activation;
  try{activation=activate().catch(e=>status('Audio unavailable · '+e.message,true));}
  catch(e){status('Audio unavailable · '+e.message,true);}
  hud={points:0,message:''};trigger('start');
  last=performance.now();frame=requestAnimationFrame(loop);
  await activation;if(audio&&mission===next&&$('musicInGame').checked)await playAudio(soundtrack(p.music),true);
});
$('view').onclick=safe(async()=>{if(mission&&mission.phase==='running')await $('view').requestPointerLock?.();});
document.addEventListener('mousemove',e=>{
  if(mission&&document.pointerLockElement===$('view')){lookX-=e.movementX*.6;lookY-=e.movementY*.6;}
});
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'){if(mission)stopGame();else choose('Select');return;}
  if(!mission||!['KeyW','KeyA','KeyS','KeyD','KeyE','ArrowLeft','ArrowRight'].includes(e.code))return;
  e.preventDefault();if(e.repeat)return;
  keys.add(e.code);if(e.code==='KeyE')use=true;
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>{clearKeys();stopAudio();if(mission)stopGame();});
document.addEventListener('pointerlockchange',clearKeys);
window.addEventListener('pagehide',()=>{stopAudio();orbit.detach();view?.dispose();view=null;});
function refresh(){
  const s=p.scene;
  $('title').textContent=$('name').value=s.name;$('rev').textContent='REV '+rev;
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
  $('palette').replaceChildren();$('tree').replaceChildren();
  for(const a of s.assets){
    const b=button($('palette'),a.id,()=>{mode(false);choose('Place',a.id);});
    b.dataset.asset=a.id;b.prepend(icon(a,s.materials));
  }
  if(!s.assets.some(a=>a.id===assetId))choose('Select');else choose(tool,assetId);
  for(const row of s.instances)button($('tree'),row.id,()=>pick(row.id));
  if(!selectedRow())selected=s.instances[0]?.id;
  $('count').textContent=s.instances.length;inspect();
  const r=describe(p),report=$('report'),heading=el('b',r.connected?'✓ Connected · '+r.distance.toFixed(1)+' m':'Route interrupted');
  heading.classList.toggle('bad',!r.connected);report.replaceChildren(heading);
  report.append(el('div',r.boxes+' boxes · '+(r.chunks.occupied??'—')+' chunks'));
  for(const l of r.legs)report.append(el('div',l.to+' · '+(l.distance===null?'blocked':l.distance.toFixed(1)+' m')+' · '+(l.blocker?'view behind '+l.blocker:'clear view')));
  $('rules').replaceChildren();p.events.forEach(rule);audioControls();
  const {origin,size,cell}=s.grid;
  orbit.target=[origin[0]+size[0]*cell/2,0,origin[1]+size[1]*cell/2];
  orbit.distance=Math.max(...size)*cell*1.14;orbit.pitch=-.76;
  view?.setScene(s);draw();
}
refresh();
