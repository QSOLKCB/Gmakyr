// SPDX-License-Identifier: Apache-2.0
// AF-005 explicit skeletal subset. The static inspector is never relaxed.
import {inspectGLB} from "./glb.js";
export const RIG_LIMITS=Object.freeze({bytes:16*1024*1024,vertices:50000,triangles:100000,joints:32,clips:8,channels:64,keys:8192,duration:60,coordinate:1000,frames:33});
export const fail=m=>{throw Error("Rig: "+m);};
export const requireRig=(ok,m)=>{if(!ok)fail(m);};
export const finite=(x,lo=-RIG_LIMITS.coordinate,hi=RIG_LIMITS.coordinate)=>typeof x==="number"&&Number.isFinite(x)&&x>=lo&&x<=hi;
export const integer=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
export const vector=(x,n,lo=-RIG_LIMITS.coordinate,hi=RIG_LIMITS.coordinate)=>Array.isArray(x)&&x.length===n&&x.every(v=>finite(v,lo,hi));
const fields=(o,allowed,needed=[])=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.includes(k))&&needed.every(k=>Object.hasOwn(o,k));
const list=(v,lo,hi,m)=>{requireRig(Array.isArray(v)&&integer(v.length,lo,hi),m);return v;};
const get=(a,i,m)=>{requireRig(integer(i,0,a.length-1),m);return a[i];};
const name=v=>typeof v==="string"&&/^[A-Za-z0-9_. -]{1,64}$/.test(v);
// Optional descriptive names are glTF strings, not joint identifiers.
const optionalString=v=>v===undefined||typeof v==="string";
export const identity=[0,0,0,1];
// JSON node transforms are stored as doubles and used directly by the loader.
// Only double rounding is admissible; accepting Float32-sized drift here
// would silently change the exported transform during numerical evaluation.
// Rotation accessor keys are Float32, so allow only their rounding envelope.
const JSON_QUATERNION_ROUNDING=8*Number.EPSILON;
const FLOAT32_QUATERNION_ROUNDING=2**-24+JSON_QUATERNION_ROUNDING;
function unitQuaternion(q,tolerance){
 requireRig(vector(q,4,-1,1),"unit quaternion");
 const n=Math.hypot(...q);
 requireRig(Math.abs(n-1)<=tolerance,"unit quaternion");
 return q.map(x=>x/n);
}
export function qnorm(q){return unitQuaternion(q,JSON_QUATERNION_ROUNDING);}
function keyQuaternion(q){return unitQuaternion(q,FLOAT32_QUATERNION_ROUNDING);}
export function qmul(a,b){
 const [x,y,z,w]=a,[u,v,s,t]=b;
 return [w*u+x*t+y*s-z*v,w*v-x*s+y*t+z*u,w*s+x*v-y*u+z*t,w*t-x*u-y*v-z*s];
}
export function rotate(q,p){
 const [x,y,z,w]=q,[a,b,c]=p,tx=2*(y*c-z*b),ty=2*(z*a-x*c),tz=2*(x*b-y*a);
 return [a+w*tx+y*tz-z*ty,b+w*ty+z*tx-x*tz,c+w*tz+x*ty-y*tx];
}
export const add=(a,b)=>a.map((v,i)=>v+b[i]);
export const sub=(a,b)=>a.map((v,i)=>v-b[i]);
export const inverse=q=>[-q[0],-q[1],-q[2],q[3]];
export function inverseBind(world){
 const q=inverse(world.q),t=rotate(q,world.t.map(x=>-x));
 return [...rotate(q,[1,0,0]),0,...rotate(q,[0,1,0]),0,...rotate(q,[0,0,1]),0,...t,1];
}
export function worlds(joints,locals=joints){
 const out=[];
 for(let i=0;i<joints.length;i++){
  const {parent}=joints[i],{t,q}=locals[i],p=parent<0?null:out[parent];
  const w=p?{t:add(p.t,rotate(p.q,t)),q:qmul(p.q,q)}:{t:[...t],q:[...q]};
  requireRig(vector(w.t,3,-32000,32000)&&w.q.every(Number.isFinite),"world transform range");
  out.push(w);
 }
 return out;
}
function safeJSON(v,depth=0){
 requireRig(depth<=32,"JSON depth");
 if(typeof v==="number")requireRig(Number.isFinite(v),"nonfinite JSON");
 if(v&&typeof v==="object")for(const [k,x] of Object.entries(v)){
  requireRig(!["uri","url","__proto__","constructor","prototype"].includes(k),"unsafe or external reference");
  safeJSON(x,depth+1);
 }
}
export function packGLB(g,bin){
 const json=new TextEncoder().encode(JSON.stringify(g)),n=(json.length+3)&~3,b=(bin.length+3)&~3;
 requireRig(n<=2*1024*1024&&28+n+b<=RIG_LIMITS.bytes,"GLB output budget");
 const buffer=new ArrayBuffer(28+n+b),d=new DataView(buffer),out=new Uint8Array(buffer);
 for(const [o,v] of [[0,0x46546c67],[4,2],[8,buffer.byteLength],[12,n],[16,0x4e4f534a],[20+n,b],[24+n,0x004e4942]])d.setUint32(o,v,true);
 out.fill(32,20,20+n);out.set(json,20);out.set(bin,28+n);return buffer;
}
function unpack(buffer){
 requireRig(buffer instanceof ArrayBuffer&&integer(buffer.byteLength,28,RIG_LIMITS.bytes),"file byte budget");
 const d=new DataView(buffer),n=d.getUint32(12,true);
 requireRig(d.getUint32(0,true)===0x46546c67&&d.getUint32(4,true)===2&&d.getUint32(8,true)===buffer.byteLength&&integer(n,4,2*1024*1024)&&n%4===0&&28+n<=buffer.byteLength&&d.getUint32(16,true)===0x4e4f534a,"GLB header");
 const start=28+n,b=d.getUint32(20+n,true);
 requireRig(b%4===0&&start+b===buffer.byteLength&&d.getUint32(24+n,true)===0x004e4942,"BIN chunk");
 let g;try{g=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(buffer,20,n)));}catch{fail("JSON");}
 safeJSON(g);return {g,d,start,bin:new Uint8Array(buffer,start,b)};
}
export function admitRig(buffer){
 const {g,d,start,bin}=unpack(buffer);
 requireRig(fields(g,["asset","scene","scenes","nodes","meshes","skins","animations","buffers","bufferViews","accessors","materials"],["asset","scenes","nodes","meshes","skins","animations","buffers","bufferViews","accessors","materials"]),"unsupported top-level feature");
 requireRig(fields(g.asset,["version","generator","copyright"],["version"])&&g.asset.version==="2.0","asset version");
 requireRig(optionalString(g.asset.generator)&&optionalString(g.asset.copyright),"asset metadata must be strings");
 requireRig(g.scene===undefined||g.scene===0,"scene index");
 const nodes=list(g.nodes,2,RIG_LIMITS.joints+1,"node count"),skin=list(g.skins,1,1,"skin count")[0],mesh=list(g.meshes,1,1,"mesh count")[0];
 requireRig(fields(skin,["name","joints","skeleton","inverseBindMatrices"],["joints","skeleton","inverseBindMatrices"]),"skin fields");
 requireRig(optionalString(skin.name),"skin name must be a string");
 const jointIds=list(skin.joints,1,RIG_LIMITS.joints,"joint count");
 requireRig(jointIds.length===nodes.length-1&&new Set(jointIds).size===jointIds.length&&jointIds.every(i=>integer(i,0,nodes.length-1))&&skin.skeleton===jointIds[0],"joint list / skeleton root");
 const meshId=nodes.findIndex((_,i)=>!jointIds.includes(i)),meshNode=nodes[meshId];
 requireRig(fields(meshNode,["name","mesh","skin"],["mesh","skin"])&&meshNode.mesh===0&&meshNode.skin===0,"identity mesh node required");
 requireRig(optionalString(meshNode.name),"mesh node name must be a string");
 const scene=list(g.scenes,1,1,"scene count")[0];
 requireRig(fields(scene,["name","nodes"],["nodes"])&&Array.isArray(scene.nodes)&&scene.nodes.length===2&&new Set(scene.nodes).size===2&&scene.nodes.includes(meshId)&&scene.nodes.includes(jointIds[0]),"scene roots");
 requireRig(optionalString(scene.name),"scene name must be a string");
 const parents=new Map(),jointNames=new Set(),joints=[];
 for(let i=0;i<jointIds.length;i++){
  const id=jointIds[i],n=nodes[id];
  requireRig(fields(n,["name","children","translation","rotation"],["name"])&&name(n.name)&&!jointNames.has(n.name),"joint name or non-rigid transform");
  jointNames.add(n.name);
  const t=n.translation===undefined?[0,0,0]:n.translation,q=n.rotation===undefined?identity:n.rotation;
  requireRig(vector(t,3)&&vector(q,4,-1,1),"joint transform");
  const parent=i===0?-1:parents.get(id);
  requireRig(i===0?!parents.has(id):integer(parent,0,i-1),"joint hierarchy must be connected and parent-first");
  joints.push({name:n.name,parent,t:[...t],q:qnorm(q),storedRotation:[...q]});
  for(const child of list(n.children===undefined?[]:n.children,0,RIG_LIMITS.joints,"children")){
   requireRig(jointIds.indexOf(child)>i&&!parents.has(child),"cyclic/shared/invalid joint");
   parents.set(child,i);
  }
 }
 requireRig(fields(mesh,["name","primitives"],["primitives"]),"mesh fields");
 requireRig(optionalString(mesh.name),"mesh name must be a string");
 const prim=list(mesh.primitives,1,1,"one primitive required")[0];
 requireRig(fields(prim,["attributes","indices","material","mode"],["attributes","material"])&&(prim.mode===undefined?4:prim.mode)===4&&prim.material===0&&fields(prim.attributes,["POSITION","NORMAL","JOINTS_0","WEIGHTS_0"],["POSITION","JOINTS_0","WEIGHTS_0"]),"primitive subset");
 const material=list(g.materials,1,1,"one material")[0];
 requireRig(fields(material,["name","pbrMetallicRoughness","doubleSided"],["pbrMetallicRoughness"])&&(material.doubleSided===undefined||typeof material.doubleSided==="boolean"),"solid material only");
 requireRig(optionalString(material.name),"material name must be a string");
 const pbr=material.pbrMetallicRoughness;
 requireRig(fields(pbr,["baseColorFactor","metallicFactor","roughnessFactor"]),"opaque PBR material");
 const appearance={
  baseColorFactor:pbr.baseColorFactor===undefined?[1,1,1,1]:pbr.baseColorFactor,
  metallicFactor:pbr.metallicFactor===undefined?1:pbr.metallicFactor,
  roughnessFactor:pbr.roughnessFactor===undefined?1:pbr.roughnessFactor,
  doubleSided:material.doubleSided===undefined?false:material.doubleSided
 };
 requireRig(vector(appearance.baseColorFactor,4,0,1)&&appearance.baseColorFactor[3]===1&&finite(appearance.metallicFactor,0,1)&&finite(appearance.roughnessFactor,0,1),"opaque PBR material");
 const buffers=list(g.buffers,1,1,"buffer count");
 requireRig(fields(buffers[0],["byteLength"],["byteLength"])&&integer(buffers[0].byteLength,1,bin.length)&&bin.length-buffers[0].byteLength<=3,"buffer length");
 const views=list(g.bufferViews,1,256,"view count"),accessors=list(g.accessors,1,256,"accessor count");
 let total=0;
 for(const v of views){
  requireRig(v&&v.byteOffset!==null,"packed buffer view");
  requireRig(fields(v,["buffer","byteOffset","byteLength","target"],["buffer","byteLength"])&&v.buffer===0&&integer(v.byteOffset??0,0,buffers[0].byteLength)&&integer(v.byteLength,1,buffers[0].byteLength-(v.byteOffset??0))&&((v.byteOffset??0)%4===0)&&(v.target===undefined||[34962,34963].includes(v.target)),"packed buffer view");
  total+=v.byteLength;requireRig(total<=RIG_LIMITS.bytes,"aggregate view budget");
 }
 const used=new Set(),widths={SCALAR:1,VEC3:3,VEC4:4,MAT4:16},sizes={5121:1,5123:2,5125:4,5126:4};
 function read(id,type,types,max,count){
  const a=get(accessors,id,"accessor index");
  requireRig(fields(a,["bufferView","byteOffset","componentType","count","type","min","max"],["bufferView","componentType","count","type"])&&a.type===type&&types.includes(a.componentType)&&integer(a.count,1,max)&&(count===undefined||a.count===count),"accessor format");
  requireRig(!used.has(id),"shared accessor unsupported");used.add(id);
  const v=get(views,a.bufferView,"accessor view"),w=widths[type],s=sizes[a.componentType],o=a.byteOffset===undefined?0:a.byteOffset;
  requireRig(integer(o,0,v.byteLength)&&o%s===0&&o+a.count*w*s<=v.byteLength,"accessor range/alignment");
  const startByte=start+(v.byteOffset??0)+o,values=new Array(a.count);
  for(let i=0;i<a.count;i++){
   const row=[];
   for(let k=0;k<w;k++){
    const off=startByte+(i*w+k)*s,x=a.componentType===5126?d.getFloat32(off,true):a.componentType===5121?d.getUint8(off):a.componentType===5123?d.getUint16(off,true):d.getUint32(off,true);
    requireRig(Number.isFinite(x),"nonfinite accessor data");row.push(x);
   }
   values[i]=row;
  }
  for(const [key,op] of [["min",Math.min],["max",Math.max]])if(a[key]!==undefined){
   requireRig(Array.isArray(a[key])&&a[key].length===w,"accessor extrema shape");
   const extrema=Array(w).fill(key==="min"?Infinity:-Infinity);
   for(const row of values)for(let k=0;k<w;k++)extrema[k]=op(extrema[k],row[k]);
   requireRig(a[key].every((v,k)=>typeof v==="number"&&Number.isFinite(v)&&(a.componentType===5126?Math.fround(v):v)===extrema[k]),"accessor extrema mismatch");
  }
  return values;
 }
 const attr=prim.attributes,positions=read(attr.POSITION,"VEC3",[5126],RIG_LIMITS.vertices);
 requireRig(positions.every(v=>vector(v,3)),"position range");
 const count=positions.length,indices=prim.indices===undefined?Array.from({length:count},(_,i)=>i):read(prim.indices,"SCALAR",[5121,5123,5125],RIG_LIMITS.triangles*3).map(x=>x[0]);
 requireRig(indices.length%3===0&&indices.length/3<=RIG_LIMITS.triangles&&indices.every(i=>integer(i,0,count-1)),"index range or triangle count");
 const normals=attr.NORMAL===undefined?null:read(attr.NORMAL,"VEC3",[5126],RIG_LIMITS.vertices,count);
 requireRig(!normals||normals.every(v=>Math.abs(Math.hypot(...v)-1)<=1e-5),"unit normal");
 const jointIndices=read(attr.JOINTS_0,"VEC4",[5121,5123],RIG_LIMITS.vertices,count),weights=read(attr.WEIGHTS_0,"VEC4",[5126],RIG_LIMITS.vertices,count);
 for(let i=0;i<count;i++){
  requireRig(jointIndices[i].every(j=>integer(j,0,joints.length-1)),"invalid joint index");
  requireRig(vector(weights[i],4,0,1)&&Math.abs(weights[i].reduce((a,b)=>a+b,0)-1)<=1e-5,"skin weight sum/range");
 }
 const binds=read(skin.inverseBindMatrices,"MAT4",[5126],RIG_LIMITS.joints,joints.length),rest=worlds(joints);
 for(let i=0;i<binds.length;i++){
  // The supported inverse binds are affine, not projective. Preserve all
  // admitted Float32 coefficients rather than reconstructing the ideal inverse.
  requireRig(binds[i][3]===0&&binds[i][7]===0&&binds[i][11]===0&&binds[i][15]===1,"inverse bind must be affine");
  const expected=inverseBind(rest[i]);
  requireRig(binds[i].every((x,k)=>Math.abs(x-expected[k])<=1e-5),"inverse bind does not match rigid rest pose");
 }
 const clipNames=new Set(),clips=[];let keys=0,channels=0;
 for(const a of list(g.animations,1,RIG_LIMITS.clips,"clip count")){
  requireRig(fields(a,["name","channels","samplers"],["name","channels","samplers"])&&name(a.name)&&!clipNames.has(a.name),"clip name");clipNames.add(a.name);
  const targets=new Set(),samplers=list(a.samplers,1,RIG_LIMITS.channels,"sampler count"),tracks=[];let duration=0;
  const rows=list(a.channels,1,RIG_LIMITS.channels,"channel count");
  requireRig(rows.length===samplers.length,"one sampler per channel");
  for(const ch of rows){
   requireRig(++channels<=RIG_LIMITS.channels&&fields(ch,["sampler","target"],["sampler","target"])&&fields(ch.target,["node","path"],["node","path"]),"channel budget/fields");
   const joint=jointIds.indexOf(ch.target.node),path=ch.target.path,key=joint+":"+path;
   requireRig(joint>=0&&["translation","rotation"].includes(path)&&!targets.has(key),"unsupported/duplicate animation target");targets.add(key);
   const s=get(samplers,ch.sampler,"sampler index");
   requireRig(fields(s,["input","output","interpolation"],["input","output"])&&(s.interpolation===undefined?"LINEAR":s.interpolation)==="LINEAR","LINEAR channels only");
   const times=read(s.input,"SCALAR",[5126],RIG_LIMITS.keys).map(v=>v[0]);
   requireRig(accessors[s.input].min!==undefined&&accessors[s.input].max!==undefined,"animation time extrema required");
   keys+=times.length;requireRig(keys<=RIG_LIMITS.keys&&times.length>=2&&times[0]===0&&times.every((v,i)=>finite(v,0,RIG_LIMITS.duration)&&(i===0||v>times[i-1])),"clip timing/key budget");
   const values=read(s.output,path==="translation"?"VEC3":"VEC4",[5126],RIG_LIMITS.keys,times.length);
   requireRig(values.every(v=>vector(v,path==="translation"?3:4,path==="translation"?-1000:-1,path==="translation"?1000:1)),"animation value range");
   duration=Math.max(duration,times.at(-1));
   const track={joint,path,times,values:path==="rotation"?values.map(keyQuaternion):values};
   if(path==="rotation")track.storedValues=values; // exact admitted Float32 coefficients
   tracks.push(track);
  }
  requireRig(tracks.every(t=>t.times.at(-1)===duration),"all channels must span clip");
  clips.push({name:a.name,duration,tracks});
 }
 requireRig(used.size===accessors.length,"unused accessor");
 // Reuse static structural admission on the exact geometry bytes, with only
 // skeletal metadata removed. All bufferView declarations remain accounted.
 const keep=[attr.POSITION,...(attr.NORMAL===undefined?[]:[attr.NORMAL]),...(prim.indices===undefined?[]:[prim.indices])];
 const staticPrimitive={attributes:{POSITION:0},material:0};
 if(attr.NORMAL!==undefined)staticPrimitive.attributes.NORMAL=1;
 if(prim.indices!==undefined)staticPrimitive.indices=keep.indexOf(prim.indices);
 const projection={asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[staticPrimitive]}],materials:g.materials,buffers:g.buffers,bufferViews:views,accessors:keep.map(i=>accessors[i])};
 const geometry=inspectGLB(packGLB(projection,bin));
 return {format:"foundry.rig.v1",joints,rest,inverseBinds:binds,clips,positions,normals,indices,jointIndices,weights,appearance,geometry:{...geometry,bytes:buffer.byteLength,nodes:nodes.length},sourceJSON:g,sourceBIN:bin};
}
export function repackRig(rig){return packGLB(rig.sourceJSON,rig.sourceBIN);}
