// SPDX-License-Identifier: Apache-2.0
import {assert,sha256,canonical,admitManifest,describeAsset,validateBudget,checkBudget,DEFAULT_BUDGET,LIMITS,integer} from "./manifest.js";
const parse=b=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));
const cancelled=signal=>{if(signal?.aborted)throw Error("SDK: cancelled");};
// Only explicitly selected local Blob/File or ArrayBuffer objects are resolved.
// No URL resolution, fetch, path concatenation or implicit search.
export function localResolver(entries){
 const map=new Map();let total=0;
 for(const [path,value] of entries){
  assert(typeof path==="string"&&/^(?:level-[0-4]\.glb|receipt-[0-9]{1,2}\.json)$/.test(path)&&!map.has(path)&&(value instanceof ArrayBuffer||value instanceof Blob),"local resource entry");
  const size=value instanceof ArrayBuffer?value.byteLength:value.size;
  assert(integer(size,1,path.endsWith(".glb")?48*1024*1024:LIMITS.receipt)&&map.size<LIMITS.resources&&(total+=size)<=LIMITS.packageBytes,"local resource budget");
  map.set(path,value instanceof ArrayBuffer?value.slice(0):value);
 }
 return async path=>{assert(map.has(path),"missing resource "+path);return map.get(path);};
}
async function read(res,resolve,signal){
 cancelled(signal);const item=await resolve(res.path);cancelled(signal);
 const size=item instanceof ArrayBuffer?item.byteLength:item instanceof Blob?item.size:-1;
 assert(size===res.bytes,"resource size mismatch "+res.path);
 const bytes=item instanceof ArrayBuffer?item.slice(0):await item.arrayBuffer();cancelled(signal);
 assert(bytes instanceof ArrayBuffer&&bytes.byteLength===res.bytes&&await sha256(bytes)===res.sha256,"resource digest mismatch "+res.path);
 cancelled(signal);return bytes;
}
export function receiptSubject(r,role){
 switch(role){
  case "equivalence":return r.format==="foundry.equivalence.v1"?r.candidate?.sha256:null;
  case "promotion":return r.format==="foundry.promotion.v1"?r.candidateSha256:null;
  case "lod-assessment":return r.format==="foundry.lod-assessment.v1"?r.sourceSha256:null;
  case "rig-comparison":return r.format==="foundry.rig-comparison.v1"?r.candidate?.sha256:null;
  default:return null;
 }
}
export function validateReceipt(bytes,reference,manifest){
 const r=parse(bytes);
 assert(r&&typeof r==="object"&&r.format===reference.format&&receiptSubject(r,reference.role)===reference.subjectSha256,"receipt format/subject mismatch");
 if(reference.role==="lod-assessment"){
  assert(manifest.levels.length>1&&manifest.selection,"LOD receipt requires family");
  assert(Array.isArray(r.levels)&&r.levels.length===manifest.levels.length&&r.numericalDisposition==="PASS"&&Array.isArray(r.failedLevels)&&r.failedLevels.length===0,"LOD assessment blocked");
  const resources=new Map(manifest.resources.map(x=>[x.path,x]));
  for(const [i,l] of manifest.levels.entries()){
   const x=r.levels[i];assert(x?.index===i&&x.sha256===resources.get(l.path).sha256&&x.sampledErrorM===l.sampledErrorM&&x.adjacentSampledErrorM===l.adjacentSampledErrorM&&x.enterM===l.enterM&&x.exitM===l.exitM,"LOD assessment level mismatch");
   if(i)assert(x.eligible===true&&x.original?.equivalence?.numericalDisposition==="PASS"&&x.adjacent?.equivalence?.numericalDisposition==="PASS"&&x.original.equivalence.source?.sha256===manifest.sourceSha256&&x.adjacent.equivalence.source?.sha256===resources.get(manifest.levels[i-1].path).sha256&&[x.original,x.adjacent].every(y=>y.equivalence.candidate?.sha256===x.sha256),"LOD pair evidence mismatch");
  }
  assert(r.plan?.maxSurfaceErrorM===manifest.selection.maxSurfaceErrorM&&r.plan?.minDwellFrames===manifest.selection.minDwellFrames,"LOD selection evidence mismatch");
 }
 // Receipt references are integrity/identity evidence only, not trusted
 // signatures, fresh numerical qualification or consumer authorization.
 return r;
}
function scope(){
 const cleanups=[];let closed=false;
 return {defer(fn){assert(!closed&&typeof fn==="function","ownership registration");cleanups.push(fn);},
  async dispose(){if(closed)return;closed=true;let first;
   while(cleanups.length){try{await cleanups.pop()();}catch(e){first??=e;}}if(first)throw first;
  }};
}
export async function openPackage(manifestBytes,resolve,{expectedManifestSha256,budget=DEFAULT_BUDGET,maxTextureSize=4096,signal}={}){
 assert(typeof resolve==="function"&&integer(maxTextureSize,1,65536),"resolver/device");
 budget=validateBudget(budget);cancelled(signal);
 const {manifest,sha256:manifestSha256}=await admitManifest(manifestBytes,expectedManifestSha256);
 const resources=new Map(manifest.resources.map(r=>[r.path,r]));
 // Verify every referenced resource before opening a runtime session. Read
 // sequentially and discard bytes; do not retain a whole asset family.
 for(const l of manifest.levels){
  const bytes=await read(resources.get(l.path),resolve,signal);
  const descriptor=await describeAsset(bytes,l.descriptor.kind,maxTextureSize);
  assert(canonical(descriptor)===canonical(l.descriptor),"asset descriptor mismatch "+l.path);
 }
 for(const ref of manifest.receipts)validateReceipt(await read(resources.get(ref.path),resolve,signal),ref,manifest);
 cancelled(signal);
 let active=null,pending=null,closed=false,closing=null;
 async function load(index,adapter,{signal:loadSignal}={}){
  assert(!closed&&!active&&!pending,"session busy or closed");
  assert(integer(index,0,manifest.levels.length-1)&&adapter&&typeof adapter.load==="function","level/adapter");
  const level=manifest.levels[index];checkBudget(level.descriptor,budget);
  cancelled(loadSignal);
  const owned=scope();
  // Install the pending marker before any resolver or adapter code can run.
  const job=Promise.resolve().then(async()=>{
   try{
    const bytes=await read(resources.get(level.path),resolve,loadSignal);
    const descriptor=await describeAsset(bytes,level.descriptor.kind,maxTextureSize);
    assert(canonical(descriptor)===canonical(level.descriptor),"asset descriptor mismatch");
    assert(!closed,"session closed");cancelled(loadSignal);
    const value=await adapter.load({bytes,descriptor:level.descriptor,manifest,index,ownership:Object.freeze({defer:owned.defer}),signal:loadSignal,maxTextureSize});
    assert(value!==undefined&&value!==null,"adapter returned no asset");
    assert(!closed,"session closed");cancelled(loadSignal);
    let released=null;
    const handle=Object.freeze({value,index,descriptor:level.descriptor,sha256:resources.get(level.path).sha256,
     dispose(){if(!released)released=Promise.resolve().then(()=>owned.dispose()).catch(e=>{closed=true;throw e;}).finally(()=>{if(active===handle)active=null;});return released;}});
    active=handle;return handle;
   }catch(e){try{await owned.dispose();}catch(cleanup){closed=true;throw new AggregateError([e,cleanup],"SDK: load and cleanup failed");}throw e;}
  });
  pending=job;try{return await job;}finally{if(pending===job)pending=null;}
 }
 function close(){
  if(!closing){closed=true;closing=Promise.resolve().then(async()=>{if(pending)try{await pending;}catch{}if(active)await active.dispose();});}
  return closing;
 }
 return Object.freeze({manifest,manifestSha256,budget,load,close,get active(){return active?.index??null;}});
}
// Generic consumers can inspect the admitted bytes/metadata without Three.js.
export const dataAdapter=Object.freeze({async load({bytes,descriptor}){return {bytes,descriptor};}});
