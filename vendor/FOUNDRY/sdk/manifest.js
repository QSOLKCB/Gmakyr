// SPDX-License-Identifier: Apache-2.0
// Portable local contract. No renderer, filesystem, network or editor.
import {inspectGLB,PREVIEW} from "../foundry/glb.js";
import {admitRig} from "../foundry/rig-format.js";
export const SDK_VERSION="1.0.0";
export const MANIFEST_FORMAT="foundry.asset-package.v1";
export const LIMITS=Object.freeze({manifest:1024*1024,receipt:2*1024*1024,packageBytes:128*1024*1024,resources:20});
export const assert=(ok,message)=>{if(!ok)throw Error("SDK: "+message);};
export const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
export const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
export const finite=(v,a,b)=>typeof v==="number"&&Number.isFinite(v)&&v>=a&&v<=b;
const record=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=256)=>typeof x==="string"&&x.length>0&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
const vec=(x,n=3,lo=-1e7,hi=1e7)=>Array.isArray(x)&&x.length===n&&x.every(v=>finite(v,lo,hi));
const allowed=(x,keys)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
export const utf8=new TextEncoder();
export async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");}
export function canonical(x){
 if(x===null||typeof x==="boolean"||typeof x==="string")return JSON.stringify(x);
 if(typeof x==="number"){assert(Number.isFinite(x),"nonfinite JSON");return JSON.stringify(x);}
 if(Array.isArray(x))return "["+x.map(canonical).join(",")+"]";
 assert(x&&typeof x==="object","JSON type");
 return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonical(x[k])).join(",")+"}";
}
function freeze(x){if(x&&typeof x==="object"){for(const v of Object.values(x))freeze(v);Object.freeze(x);}return x;}
const parse=bytes=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
const resourcePath=(path,kind)=>typeof path==="string"&&(kind==="glb"?/^level-[0-4]\.glb$/:/^receipt-[0-9]{1,2}\.json$/).test(path);
const metricCaps=Object.freeze({bytes:PREVIEW.bytes,triangles:PREVIEW.triangles,vertices:PREVIEW.vertices,primitives:PREVIEW.primitives,nodes:PREVIEW.nodes,bufferViewBytes:PREVIEW.bufferViewBytes,pixels:PREVIEW.pixels,texturePixels:PREVIEW.texturePixels});
const metrics=Object.keys(metricCaps);
function validateDescriptor(d){
 assert(record(d,["kind","metrics","bounds","pivot","materials","textures","rig"])&&["static","rigged"].includes(d.kind),"descriptor");
 assert(record(d.metrics,metrics)&&metrics.every(k=>integer(d.metrics[k],["pixels","texturePixels"].includes(k)?0:1,metricCaps[k])),"resource metrics");
 assert(record(d.bounds,["min","max"])&&vec(d.bounds.min)&&vec(d.bounds.max)&&d.bounds.min.every((v,i)=>v<=d.bounds.max[i])&&vec(d.pivot),"bounds/pivot");
 assert(Array.isArray(d.materials)&&d.materials.length<=128&&Array.isArray(d.textures)&&d.textures.length<=32,"material/texture inventory");
 for(const [i,t] of d.textures.entries())assert(record(t,["index","image","sha256","width","height","mime","sampler"])&&t.index===i&&integer(t.image,0,7)&&hash(t.sha256)&&integer(t.width,1,4096)&&integer(t.height,1,4096)&&["image/png","image/jpeg","image/webp"].includes(t.mime)&&(t.sampler===null||integer(t.sampler,0,31)),"embedded texture reference");
 for(const [i,m] of d.materials.entries())assert(record(m,["index","baseColor","metallic","roughness","doubleSided","baseColorTexture"])&&m.index===i&&vec(m.baseColor,4,0,1)&&m.baseColor[3]===1&&finite(m.metallic,0,1)&&finite(m.roughness,0,1)&&typeof m.doubleSided==="boolean"&&(m.baseColorTexture===null||integer(m.baseColorTexture,0,d.textures.length-1)),"material reference");
 if(d.kind==="static")assert(d.rig===null,"static rig metadata");
 else{
  const r=d.rig;assert(record(r,["joints","clips"])&&Array.isArray(r.joints)&&r.joints.length>=1&&r.joints.length<=32&&Array.isArray(r.clips)&&r.clips.length>=1&&r.clips.length<=8,"rig metadata");
  const names=new Set();for(const [i,j] of r.joints.entries()){assert(record(j,["name","parent"])&&text(j.name,64)&&!names.has(j.name)&&(i===0?j.parent===-1:integer(j.parent,0,i-1)),"joint metadata");names.add(j.name);}
  names.clear();for(const c of r.clips){assert(record(c,["name","duration","channels"])&&text(c.name,64)&&!names.has(c.name)&&finite(c.duration,Number.MIN_VALUE,60)&&integer(c.channels,1,64),"clip metadata");names.add(c.name);}
 }
}
export function validateManifest(m){
 assert(record(m,["format","sdkMajor","assetId","sourceSha256","units","axes","provenance","resources","levels","selection","receipts","disposition"])&&m.format===MANIFEST_FORMAT&&m.sdkMajor===0,"unsupported manifest version");
 assert(typeof m.assetId==="string"&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(m.assetId)&&hash(m.sourceSha256)&&m.units==="metres"&&m.axes==="glTF right-handed Y-up"&&m.disposition==="local-preview-only","identity/coordinate/scope");
 const p=m.provenance;assert(record(p,["origin","author","licence","rightsStatus"])&&text(p.origin,512)&&(p.author===null||text(p.author))&&(p.licence===null||text(p.licence))&&p.rightsStatus==="NOT REVIEWED","provenance");
 assert(Array.isArray(m.resources)&&m.resources.length>=1&&m.resources.length<=LIMITS.resources,"resource count");
 const resources=new Map();let total=0;
 for(const r of m.resources){
  assert(record(r,["path","kind","bytes","sha256"])&&["glb","receipt"].includes(r.kind)&&resourcePath(r.path,r.kind)&&!resources.has(r.path)&&hash(r.sha256)&&integer(r.bytes,1,r.kind==="glb"?PREVIEW.bytes:LIMITS.receipt),"resource record");
  total+=r.bytes;assert(total<=LIMITS.packageBytes,"package byte budget");resources.set(r.path,r);
 }
 assert(Array.isArray(m.levels)&&m.levels.length>=1&&m.levels.length<=5,"levels");
 const used=new Set(),identities=new Set();
 for(const [i,l] of m.levels.entries()){
  assert(record(l,["index","path","descriptor","enterM","exitM","sampledErrorM","adjacentSampledErrorM"])&&l.index===i&&l.path==="level-"+i+".glb"&&resources.get(l.path)?.kind==="glb","level path/order");
  const res=resources.get(l.path);assert(!identities.has(res.sha256),"duplicate level identity");identities.add(res.sha256);used.add(l.path);
  validateDescriptor(l.descriptor);assert(l.descriptor.metrics.bytes===res.bytes,"level byte count");
  if(i===0){assert(res.sha256===m.sourceSha256&&l.enterM===null&&l.exitM===null&&l.sampledErrorM===0&&l.adjacentSampledErrorM===0,"source identity");}
  else{
   const prev=m.levels[i-1];assert(l.descriptor.kind==="static"&&prev.descriptor.kind==="static"&&finite(l.exitM,.001,1e6)&&finite(l.enterM,.001,1e6)&&l.exitM<l.enterM&&(i===1||l.exitM>prev.enterM),"static LOD bands");
   assert(l.descriptor.metrics.triangles<prev.descriptor.metrics.triangles&&metrics.every(k=>l.descriptor.metrics[k]<=prev.descriptor.metrics[k]),"LOD resource order");
  }
 }
 if(m.levels.length===1)assert(m.selection===null,"single level selection");
 else{
  assert(record(m.selection,["maxSurfaceErrorM","minDwellFrames"])&&finite(m.selection.maxSurfaceErrorM,0,100)&&integer(m.selection.minDwellFrames,1,120),"LOD selection");
  assert(m.levels.every(l=>finite(l.sampledErrorM,0,m.selection.maxSurfaceErrorM)&&finite(l.adjacentSampledErrorM,0,m.selection.maxSurfaceErrorM)),"LOD error");
 }
 assert(Array.isArray(m.receipts)&&m.receipts.length<=15,"receipt references");
 for(const r of m.receipts){
  assert(record(r,["path","role","format","subjectSha256"])&&resources.get(r.path)?.kind==="receipt"&&!used.has(r.path)&&["equivalence","promotion","lod-assessment","rig-comparison"].includes(r.role)&&text(r.format,128)&&identities.has(r.subjectSha256),"receipt reference");used.add(r.path);
 }
 assert(used.size===resources.size,"unreferenced resources");
 const lodReceipts=m.receipts.filter(r=>r.role==="lod-assessment");
 assert(m.levels.length>1?lodReceipts.length===1&&lodReceipts[0].subjectSha256===m.sourceSha256:lodReceipts.length===0,"LOD assessment reference required only for family");
 return freeze(m);
}
export async function admitManifest(bytes,expectedSha256){
 assert(bytes instanceof ArrayBuffer&&integer(bytes.byteLength,1,LIMITS.manifest),"manifest bytes");
 const snapshot=bytes.slice(0),actual=await sha256(snapshot);
 assert(hash(expectedSha256)&&actual===expectedSha256,"manifest digest/pin mismatch");
 const m=parse(snapshot);assert(canonical(m)===new TextDecoder().decode(snapshot),"noncanonical manifest");
 return Object.freeze({manifest:validateManifest(m),sha256:actual});
}
function getJSON(bytes){const d=new DataView(bytes),n=d.getUint32(12,true);return {g:parse(new Uint8Array(bytes,20,n)),start:28+n,d};}
function boundsOf(points){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const p of points)for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
 assert(vec(min)&&vec(max),"native bounds range");return {min,max};
}
// Narrow runtime subset: a single static mesh node with optional translation,
// indexed triangles, opaque base-colour PBR and embedded image references.
// Validate the original JSON fields before using any loader.
function staticDescriptor(bytes){
 const {g,start,d}=getJSON(bytes);
 assert(['materials','textures','images','samplers'].every(k=>g[k]===undefined||Array.isArray(g[k]))&&(g.scene===undefined||g.scene===0),"SDK static collections");
 assert(allowed(g,["asset","scene","scenes","nodes","meshes","materials","textures","images","samplers","buffers","bufferViews","accessors"])&&g.nodes.length===1&&g.meshes.length===1,"SDK static subset");
 const n=g.nodes[0];assert(allowed(n,["mesh","name","translation"])&&n.mesh===0&&(n.name===undefined||typeof n.name==="string"),"SDK mesh node");
 const pivot=n.translation===undefined?[0,0,0]:n.translation;assert(vec(pivot),"SDK translation");
 assert(g.scenes.length===1&&allowed(g.scenes[0],["name","nodes"])&&g.scenes[0].nodes.length===1&&g.scenes[0].nodes[0]===0&&(g.scenes[0].name===undefined||typeof g.scenes[0].name==="string"),"SDK scene");
 assert(allowed(g.meshes[0],["name","primitives"])&&(g.meshes[0].name===undefined||typeof g.meshes[0].name==="string"),"SDK mesh");
 assert(allowed(g.asset,["version","generator","copyright"])&&[g.asset.generator,g.asset.copyright].every(x=>x===undefined||typeof x==="string"),"SDK asset metadata");
 const views=g.bufferViews,acc=g.accessors;
 assert(g.buffers.every(b=>allowed(b,["byteLength"]))&&views.every(v=>allowed(v,["buffer","byteOffset","byteLength","byteStride","target"])&&v.byteOffset!==null&&v.byteStride!==null&&(v.target===undefined||[34962,34963].includes(v.target))),"SDK buffer layout");
 assert(acc.every(a=>allowed(a,["bufferView","byteOffset","componentType","count","type","min","max"])&&a.byteOffset!==null&&['min','max'].every(k=>a[k]===undefined||vec(a[k],{SCALAR:1,VEC2:2,VEC3:3}[a.type],-1e9,1e9))),"SDK accessor layout");
 const seen=new Set(),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 function read(id,type,types,count){
  assert(integer(id,0,acc.length-1),"SDK accessor reference");const a=acc[id],v=views[a.bufferView];
  assert(a.type===type&&types.includes(a.componentType)&&(count===undefined||a.count===count),"SDK accessor format");
  const w={SCALAR:1,VEC2:2,VEC3:3}[type],s={5121:1,5123:2,5125:4,5126:4}[a.componentType],stride=v.byteStride??w*s,o=start+(v.byteOffset??0)+(a.byteOffset??0);seen.add(id);
  return {count:a.count,get(i,k=0){const at=o+i*stride+k*s;return a.componentType===5126?d.getFloat32(at,true):s===1?d.getUint8(at):s===2?d.getUint16(at,true):d.getUint32(at,true);}};
 }
 for(const p of g.meshes[0].primitives){
  assert(allowed(p,["attributes","indices","material","mode"])&&allowed(p.attributes,["POSITION","NORMAL","TEXCOORD_0"])&&(p.mode===undefined||p.mode===4),"SDK triangle primitive");
  assert(p.material===undefined||integer(p.material,0,(g.materials??[]).length-1),"SDK material index");
  const pos=read(p.attributes.POSITION,"VEC3",[5126]),ix=p.indices===undefined?null:read(p.indices,"SCALAR",[5121,5123,5125]);
  for(const [semantic,w] of [["NORMAL",3],["TEXCOORD_0",2]])if(p.attributes[semantic]!==undefined){
   const a=read(p.attributes[semantic],w===3?"VEC3":"VEC2",[5126],pos.count);
   for(let i=0;i<a.count;i++)for(let k=0;k<w;k++)assert(finite(a.get(i,k),-1e6,1e6),"SDK nonfinite attribute");
  }
  if(p.material!==undefined&&(g.materials[p.material]?.pbrMetallicRoughness??{}).baseColorTexture!==undefined)assert(p.attributes.TEXCOORD_0!==undefined,"SDK texture requires UV");
  const count=ix?.count??pos.count;assert(count>=3,"SDK empty primitive");for(let i=0;i<count;i++){const v=ix?ix.get(i):i;for(let k=0;k<3;k++){const x=pos.get(v,k)+pivot[k];min[k]=Math.min(min[k],x);max[k]=Math.max(max[k],x);}}
 }
 assert(seen.size===acc.length,"SDK unused accessor");
 const materials=(g.materials??[]).map((m,index)=>{
  assert(allowed(m,["name","pbrMetallicRoughness","doubleSided"])&&(m.name===undefined||typeof m.name==="string"),"SDK material subset");
  const p=m.pbrMetallicRoughness===undefined?{}:m.pbrMetallicRoughness;assert(allowed(p,["baseColorFactor","metallicFactor","roughnessFactor","baseColorTexture"]),"SDK PBR subset");
  const t=p.baseColorTexture;
  assert(t===undefined||allowed(t,["index","texCoord"])&&integer(t.index,0,(g.textures??[]).length-1)&&(t.texCoord===undefined||t.texCoord===0),"SDK base colour texture");
  return {index,baseColor:p.baseColorFactor===undefined?[1,1,1,1]:p.baseColorFactor,metallic:p.metallicFactor===undefined?1:p.metallicFactor,roughness:p.roughnessFactor===undefined?1:p.roughnessFactor,doubleSided:m.doubleSided===undefined?false:m.doubleSided,baseColorTexture:t===undefined?null:t.index};
 });
 for(const s of g.samplers??[])assert(allowed(s,["magFilter","minFilter","wrapS","wrapT"])&&(s.magFilter===undefined||[9728,9729].includes(s.magFilter))&&(s.minFilter===undefined||[9728,9729,9984,9985,9986,9987].includes(s.minFilter))&&["wrapS","wrapT"].every(k=>s[k]===undefined||[33071,33648,10497].includes(s[k])),"SDK texture sampler");
 for(const im of g.images??[])assert(allowed(im,["bufferView","mimeType","name"])&&(im.name===undefined||typeof im.name==="string"),"SDK embedded image");
 assert(vec(min)&&vec(max),"native bounds range");return {g,materials,bounds:{min,max},pivot:[...pivot]};
}
export async function describeAsset(bytes,kind="static",maxTextureSize=PREVIEW.dimension){
 assert(bytes instanceof ArrayBuffer&&["static","rigged"].includes(kind),"asset kind");
 let report,materials,textures=[],bounds,pivot,rig=null;
 if(kind==="rigged"){
  const a=admitRig(bytes);report=a.geometry;bounds=boundsOf(a.indices.map(i=>a.positions[i]));pivot=[0,0,0];
  materials=[{index:0,baseColor:a.appearance.baseColorFactor,metallic:a.appearance.metallicFactor,roughness:a.appearance.roughnessFactor,doubleSided:a.appearance.doubleSided,baseColorTexture:null}];
  rig={joints:a.joints.map(j=>({name:j.name,parent:j.parent})),clips:a.clips.map(c=>({name:c.name,duration:c.duration,channels:c.tracks.length}))};
 }else{
  report=inspectGLB(bytes,{maxTextureSize});const x=staticDescriptor(bytes);({materials,bounds,pivot}=x);
  for(const [index,t] of (x.g.textures??[]).entries()){
   assert(allowed(t,["source","sampler","name"])&&integer(t.source,0,report.images.length-1)&&(t.name===undefined||typeof t.name==="string")&&(t.sampler===undefined||integer(t.sampler,0,(x.g.samplers??[]).length-1)),"SDK texture reference");
   const im=report.images[t.source];textures.push({index,image:t.source,sha256:await sha256(new Uint8Array(bytes,im.offset,im.bytes)),width:im.width,height:im.height,mime:im.mime,sampler:t.sampler===undefined?null:t.sampler});
  }
 }
 const descriptor={kind,metrics:Object.fromEntries(metrics.map(k=>[k,report[k]])),bounds,pivot,materials,textures,rig};validateDescriptor(descriptor);return descriptor;
}
export function validateBudget(b){
 assert(record(b,metrics)&&metrics.every(k=>integer(b[k],0,metricCaps[k])),"consumer budget");return freeze({...b});
}
export const DEFAULT_BUDGET=Object.freeze({...metricCaps,bytes:8*1024*1024,triangles:30000,vertices:150000,pixels:4*1024*1024,texturePixels:4*1024*1024});
export function checkBudget(descriptor,budget){assert(metrics.every(k=>descriptor.metrics[k]<=budget[k]),"consumer resource budget");}
