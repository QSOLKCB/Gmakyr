// SPDX-License-Identifier: Apache-2.0
// Static, embedded glTF 2.0 subset. Preview admission is not release admission.
export const PREVIEW=Object.freeze({bytes:48*1024*1024,json:2*1024*1024,bufferViewBytes:48*1024*1024,triangles:1000000,vertices:1000000,nodes:128,primitives:128,images:8,dimension:4096,pixels:16*1024*1024,texturePixels:16*1024*1024});
// Offline inspection can describe larger sources without decoding them.
const SOURCE_PIXELS=64*1024*1024;
export const BUDGETS=Object.freeze(Object.fromEntries(Object.entries({
 compact:[2000,512,2],standard:[15000,1024,4],detailed:[30000,2048,4],
 prop:[2000,512,2],machinery:[8000,1024,4],enemy:[15000,1024,4],elite:[30000,2048,4],landmark:[30000,2048,4]
}).map(([k,[triangles,dimension,images]])=>[k,Object.freeze({triangles,dimension,images,bytes:8*1024*1024})])));
const extensions=new Set(["KHR_materials_specular","KHR_materials_emissive_strength","EXT_texture_webp"]);
const fail=m=>{throw Error("GLB: "+m);};
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const array=(v,max,name)=>{if(!Array.isArray(v)||v.length>max)fail(name+" budget");return v;};
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const optional=(v,keys)=>{if(keys.some(k=>v[k]===null))fail("explicit null field");};
const named=v=>{if(v.name!==undefined&&typeof v.name!=="string")fail("object name");};
const index=(a,i,name)=>{if(!int(i,0,a.length-1))fail("invalid "+name);return a[i];};
function scan(v,depth=0){
 if(depth>48)fail("JSON depth");
 if(typeof v==="number"&&!Number.isFinite(v))fail("nonfinite JSON");
 if(v&&typeof v==="object")for(const [k,x] of Object.entries(v)){
  if(["uri","url","__proto__","constructor","prototype"].includes(k))fail("external reference or unsafe key");
  if(k==="extensions"){
   if(!x||Array.isArray(x)||typeof x!=="object")fail("extension object");
   for(const name of Object.keys(x))if(!extensions.has(name)&&name!=="PTC_onshape_metadata")fail("unsupported extension "+name);
  }
  scan(x,depth+1);
 }
}
export function imageSize(bytes,mime){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),s=(o,n)=>String.fromCharCode(...bytes.subarray(o,o+n));
 if(mime==="image/png"&&bytes.length>=33&&d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&s(12,4)==="IHDR")return [d.getUint32(16),d.getUint32(20)];
 if(mime==="image/jpeg"&&bytes[0]===255&&bytes[1]===216){
  let p=2;
  while(p+4<=bytes.length){
   if(bytes[p++]!==255)break;while(bytes[p]===255)p++;
   const marker=bytes[p++];if(marker===217||marker===218)break;
   if(p+2>bytes.length)break;const n=d.getUint16(p);
   if(n<2||p+n>bytes.length)break;
   if([192,193,194].includes(marker)&&n>=8)return [d.getUint16(p+5),d.getUint16(p+3)];
   p+=n;
  }
 }
 if(mime==="image/webp"&&bytes.length>=30&&s(0,4)==="RIFF"&&s(8,4)==="WEBP"){
  const u24=o=>bytes[o]+bytes[o+1]*256+bytes[o+2]*65536;
  if(s(12,4)==="VP8X"){if(bytes[20]&2)fail("animated WebP");return [1+u24(24),1+u24(27)];}
  if(s(12,4)==="VP8L"&&bytes[20]===47){const bits=d.getUint32(21,true);return [1+(bits&16383),1+((bits>>>14)&16383)];}
  if(s(12,4)==="VP8 "&&bytes[23]===157&&bytes[24]===1&&bytes[25]===42)return [d.getUint16(26,true)&16383,d.getUint16(28,true)&16383];
 }
 fail("unsupported or malformed image header");
}
export function inspectGLB(buffer,{sourceOnly=false,maxTextureSize=PREVIEW.dimension}={}){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<28||buffer.byteLength>PREVIEW.bytes)fail("file size");
 const d=new DataView(buffer),bytes=new Uint8Array(buffer),len=buffer.byteLength;
 if(d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==len)fail("header");
 const jlen=d.getUint32(12,true),bin=20+jlen;
 if(!int(jlen,4,PREVIEW.json)||jlen%4||bin+8>len||d.getUint32(16,true)!==0x4e4f534a)fail("JSON chunk");
 const blen=d.getUint32(bin,true),start=bin+8;
 if(blen%4||start+blen!==len||d.getUint32(bin+4,true)!==0x004e4942)fail("BIN chunk");
 let g;try{g=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(20,bin)));}catch{fail("invalid JSON");}
 scan(g);
 if(!g||typeof g!=="object"||Array.isArray(g))fail("JSON object");
 optional(g,["scene","extensionsRequired","extensionsUsed","images","textures","samplers","materials","animations","skins","cameras"]);
 if(g?.asset?.version!=="2.0"||["animations","skins","cameras"].some(k=>g[k]!==undefined&&(!Array.isArray(g[k])||g[k].length!==0)))fail("static meshes only");
 for(const ext of array(g.extensionsRequired??[],8,"required extensions"))if(!extensions.has(ext))fail("unsupported required extension "+ext);
 for(const ext of array(g.extensionsUsed??[],8,"used extensions"))if(!extensions.has(ext)&&ext!=="PTC_onshape_metadata")fail("unsupported extension "+ext);
 const buffers=array(g.buffers,1,"buffers");if(buffers.length!==1||!int(buffers[0].byteLength,1,blen)||blen-buffers[0].byteLength>3)fail("buffer size");
 const views=array(g.bufferViews,256,"views");
 // r180 copies every distinct bufferView with ArrayBuffer.slice. Count all
 // declarations, including unused and overlapping views, as a conservative
 // upper bound on those copies (not a total CPU/GPU memory estimate).
 let bufferViewBytes=0;
 for(const v of views){
  optional(v,["byteOffset","byteStride","target"]);
  const o=v.byteOffset??0;
  if(v.buffer!==0||!int(o,0,blen)||!int(v.byteLength,1,blen-o)||o+v.byteLength>buffers[0].byteLength||v.byteStride!==undefined&&(!int(v.byteStride,4,252)||v.byteStride%4!==0))fail("buffer view bounds");
  bufferViewBytes+=v.byteLength;
  if(bufferViewBytes>PREVIEW.bufferViewBytes)fail("aggregate buffer view byte budget");
 }
 const accessors=array(g.accessors,256,"accessors"),components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4},sizes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
 for(const a of accessors){
  optional(a,["byteOffset","normalized","sparse","min","max"]);
  if(a.normalized!==undefined&&(typeof a.normalized!=="boolean"||a.normalized&&![5120,5121,5122,5123].includes(a.componentType)))fail("accessor normalization");
  const v=index(views,a.bufferView,"accessor view"),width=components[a.type]*sizes[a.componentType],o=a.byteOffset??0,stride=v.byteStride??width;
  if(a.sparse!==undefined||!width||!int(a.count,1,PREVIEW.triangles*3)||!int(o,0,v.byteLength)||stride<width||o+(a.count-1)*stride+width>v.byteLength)fail("accessor bounds");
  const component=sizes[a.componentType];
  if(o%component||((v.byteOffset??0)+o)%component||stride%component||(v.byteStride!==undefined&&o%stride+width>stride))fail("accessor alignment");
  if(v.byteStride!==undefined&&stride!==width&&Math.floor(o/stride)*stride+a.count*stride>v.byteLength)fail("interleaved accessor bounds");
 }
 const meshes=array(g.meshes,128,"meshes"),nodes=array(g.nodes,PREVIEW.nodes,"nodes"),materials=array(g.materials??[],128,"materials");
 let sourcePrimitives=0,sourceVertices=0,sourceTriangles=0,scalarWork=0;
 const checkedAttributes=new Set();
 function checkAttribute(semantic,id,count){
  const a=index(accessors,id,"attribute");if(a.count!==count)fail("attribute count");
  if(semantic==="NORMAL"&&(a.type!=="VEC3"||a.componentType!==5126)||semantic==="TANGENT"&&(a.type!=="VEC4"||a.componentType!==5126))fail("attribute format");
  if(/^TEXCOORD_[0-3]$/.test(semantic)&&(a.type!=="VEC2"||!(a.componentType===5126||[5121,5123].includes(a.componentType)&&a.normalized===true)))fail("attribute format");
  if(semantic==="COLOR_0"&&(!["VEC3","VEC4"].includes(a.type)||!(a.componentType===5126||[5121,5123].includes(a.componentType)&&a.normalized===true)))fail("attribute format");
  if(semantic!=="POSITION"&&a.componentType===5126&&!checkedAttributes.has(id)){
   checkedAttributes.add(id);const w=components[a.type],v=views[a.bufferView],stride=v.byteStride??w*4,o=start+(v.byteOffset??0)+(a.byteOffset??0);
   scalarWork+=a.count*w;if(scalarWork>PREVIEW.bufferViewBytes/4)fail("attribute scan budget");
   for(let i=0;i<a.count;i++)for(let k=0;k<w;k++){const x=d.getFloat32(o+i*stride+k*4,true);if(!Number.isFinite(x)||Math.abs(x)>1e6)fail("attribute range");}
  }
 }
 const stats=meshes.map(m=>{
  named(m);optional(m,["weights"]);
  if(m.weights)fail("morph weights");let triangles=0,vertices=0,primitives=0;
  for(const p of array(m.primitives,PREVIEW.primitives,"primitives")){
   optional(p,["mode","targets"]);
   if((p.mode??4)!==4||p.targets)fail("triangle meshes only");
   if(++sourcePrimitives>PREVIEW.primitives)fail("source primitive budget");
   const pos=index(accessors,p.attributes?.POSITION,"POSITION");
   if(pos.type!=="VEC3"||pos.componentType!==5126||pos.count>PREVIEW.vertices)fail("POSITION format");
   if(!object(p.attributes))fail("attribute object");
   for(const [semantic,id] of Object.entries(p.attributes))checkAttribute(semantic,id,pos.count);
   if(p.material!==undefined)index(materials,p.material,"material");
   const ix=p.indices===undefined?null:index(accessors,p.indices,"indices");
   const count=ix?.count??pos.count;
   if(count%3)fail("triangle count");
   sourceVertices+=pos.count;sourceTriangles+=count/3;
   if(sourceVertices>PREVIEW.vertices||sourceTriangles>PREVIEW.triangles)fail("source mesh budget");
   if(ix){
    if(ix.normalized===true||ix.type!=="SCALAR"||![5121,5123,5125].includes(ix.componentType))fail("index type");
    const v=views[ix.bufferView];
    // Element buffers are packed: WebGL drawElements has no index stride.
    if(v.byteStride!==undefined)fail("strided index accessor");
    const offset=start+(v.byteOffset??0)+(ix.byteOffset??0),step=sizes[ix.componentType];
    // glTF reserves the maximum unsigned value of every index component
    // type; WebGL2 uses it as the fixed primitive-restart sentinel.
    const restart=step===1?0xff:step===2?0xffff:0xffffffff;
    for(let i=0;i<ix.count;i++){
     const o=offset+i*step,n=ix.componentType===5121?d.getUint8(o):ix.componentType===5123?d.getUint16(o,true):d.getUint32(o,true);
     if(n===restart)fail("primitive restart index");
     if(n>=pos.count)fail("index out of range");
    }
   }
   const v=views[pos.bufferView],offset=start+(v.byteOffset??0)+(pos.byteOffset??0),step=v.byteStride??12;
   const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
   for(let i=0;i<pos.count;i++)for(let k=0;k<3;k++){
    const n=d.getFloat32(offset+i*step+k*4,true);
    if(!Number.isFinite(n)||Math.abs(n)>1e6)fail("position range");
    if(n<lo[k])lo[k]=n;if(n>hi[k])hi[k]=n;
   }
   // GLTFLoader derives culling bounds from accessor metadata, not the
   // position buffer. glTF FLOAT bounds are interpreted at Float32 precision.
   for(const [declared,actual] of [[pos.min,lo],[pos.max,hi]]){
    if(!Array.isArray(declared)||declared.length!==3||
       declared.some((n,k)=>typeof n!=="number"||!Number.isFinite(n)||Math.fround(n)!==actual[k]))
     fail("POSITION bounds disagree with data");
   }
   if(pos.min.some((n,k)=>n>pos.max[k]))fail("POSITION bounds disagree with data");
   triangles+=count/3;vertices+=pos.count;primitives++;
  }
  return {triangles,vertices,primitives};
 });
 const scenes=array(g.scenes,1,"scenes");if(scenes.length!==1||(g.scene??0)!==0)fail("one scene required");
 named(scenes[0]);
 const visited=new Set();let triangles=0,vertices=0,primitives=0;
 const unit=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],WORLD=1e7;
 function matrix(n){
  if(n.matrix!==undefined)return n.matrix;
  const [x,y,z,w]=n.rotation??[0,0,0,1],[a,b,c]=n.scale??[1,1,1],[tx,ty,tz]=n.translation??[0,0,0];
  return [(1-2*(y*y+z*z))*a,2*(x*y+w*z)*a,2*(x*z-w*y)*a,0,
   2*(x*y-w*z)*b,(1-2*(x*x+z*z))*b,2*(y*z+w*x)*b,0,
   2*(x*z+w*y)*c,2*(y*z-w*x)*c,(1-2*(x*x+y*y))*c,0,tx,ty,tz,1];
 }
 function product(a,b){return Array.from({length:16},(_,i)=>{const row=i%4,col=i-row;return a[row]*b[col]+a[row+4]*b[col+1]+a[row+8]*b[col+2]+a[row+12]*b[col+3];});}
 function visit(i,depth,parent){
  if(depth>32||visited.has(i))fail("node cycle/shared node");
  const n=index(nodes,i,"node");visited.add(i);named(n);optional(n,["children","weights"]);
  if(n.skin!==undefined||n.camera!==undefined||n.weights)fail("static nodes only");
  for(const [k,size] of [["matrix",16],["translation",3],["rotation",4],["scale",3]])if(n[k]!==undefined&&(!Array.isArray(n[k])||n[k].length!==size||n[k].some(x=>typeof x!=="number"||Math.abs(x)>1e6)))fail("node transform");
  if(n.matrix!==undefined&&(n.translation!==undefined||n.rotation!==undefined||n.scale!==undefined||n.matrix[3]!==0||n.matrix[7]!==0||n.matrix[11]!==0||n.matrix[15]!==1))fail("non-affine or mixed node transform");
  if(n.rotation!==undefined&&Math.abs(Math.hypot(...n.rotation)-1)>2**-24+8*Number.EPSILON)fail("non-unit node rotation");
  const world=product(parent,matrix(n));
  if(world.some(x=>!Number.isFinite(x)||Math.abs(x)>WORLD))fail("world transform bound");
  if(n.mesh!==undefined){const m=index(stats,n.mesh,"mesh");triangles+=m.triangles;vertices+=m.vertices;primitives+=m.primitives;}
  for(const child of array(n.children??[],PREVIEW.nodes,"children"))visit(child,depth+1,world);
 }
 for(const i of array(scenes[0].nodes,PREVIEW.nodes,"roots"))visit(i,0,unit);
 if(visited.size!==nodes.length||!triangles||triangles>PREVIEW.triangles||vertices>PREVIEW.vertices||primitives>PREVIEW.primitives)fail("scene budget or unused nodes");
 const images=array(g.images??[],PREVIEW.images,"images").map(im=>{
  named(im);
  const v=index(views,im.bufferView,"image view"),o=start+(v.byteOffset??0);
  const [width,height]=imageSize(bytes.subarray(o,o+v.byteLength),im.mimeType);
  if(!int(width,1,PREVIEW.dimension)||!int(height,1,PREVIEW.dimension))fail("image dimension");
  return {width,height,mime:im.mimeType,bytes:v.byteLength,offset:o};
 });
 const pixels=images.reduce((n,i)=>n+i.width*i.height,0);
 if(pixels>SOURCE_PIXELS)fail("source pixel budget");
 const textures=array(g.textures??[],32,"textures"),samplers=array(g.samplers??[],32,"samplers");
 const sizesPerTexture=textures.map(t=>{
  named(t);
  if(t.sampler!==undefined)index(samplers,t.sampler,"texture sampler");
  const im=index(images,t.extensions?.EXT_texture_webp?.source??t.source,"texture source");
  return im.width*im.height;
 });
 // Count every texture definition, even shared images/samplers, plus separate
 // material map assignments (color space and texCoord may create variants).
 const uses=new Uint32Array(textures.length);
 const countUse=info=>{
  if(info===undefined)return;
  if(!info||!int(info.index,0,textures.length-1)||!int(info.texCoord??0,0,3))fail("material texture reference");
  uses[info.index]++;
 };
 for(const m of materials){
  named(m);optional(m,["pbrMetallicRoughness","doubleSided","alphaMode","alphaCutoff","emissiveFactor"]);
  const p=m.pbrMetallicRoughness??{},s=m.extensions?.KHR_materials_specular??{};
  if(!object(p))fail("PBR material");
  optional(p,["baseColorFactor","metallicFactor","roughnessFactor"]);
  const factor=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=1;
  const vector=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(factor);
  if(p.baseColorFactor!==undefined&&!vector(p.baseColorFactor,4)||p.metallicFactor!==undefined&&!factor(p.metallicFactor)||p.roughnessFactor!==undefined&&!factor(p.roughnessFactor)||
     m.doubleSided!==undefined&&typeof m.doubleSided!=="boolean"||m.alphaMode!==undefined&&!["OPAQUE","MASK","BLEND"].includes(m.alphaMode)||
     m.alphaCutoff!==undefined&&(!Number.isFinite(m.alphaCutoff)||m.alphaCutoff<0)||m.emissiveFactor!==undefined&&!vector(m.emissiveFactor,3))fail("PBR material factor");
  for(const info of [p.baseColorTexture,p.metallicRoughnessTexture,p.metallicRoughnessTexture,m.normalTexture,m.occlusionTexture,m.emissiveTexture,s.specularTexture,s.specularColorTexture])countUse(info);
 }
 const texturePixels=sizesPerTexture.reduce((n,p,i)=>n+p*Math.max(1,uses[i]),0);
 const report={bytes:len,bufferViewBytes,triangles,vertices,primitives,nodes:nodes.length,images,pixels,texturePixels,rgbaBytes:pixels*4,estimatedTextureBytes:Math.ceil(texturePixels*4*4/3),extensions:g.extensionsUsed??[],generator:typeof g.asset.generator==="string"?g.asset.generator.slice(0,128):null};
 const problems=previewIssues(report,maxTextureSize);
 if(!sourceOnly&&problems.length)fail(problems.join(", "));
 return report;
}
export function previewIssues(report,maxTextureSize=PREVIEW.dimension){
 if(!int(maxTextureSize,1,65536))throw RangeError("invalid device texture limit");
 const issues=[];
 if(report.pixels>PREVIEW.pixels)issues.push("decoded pixel budget");
 if(report.texturePixels>PREVIEW.texturePixels)issues.push("instantiated texture pixel budget");
 if(report.images.some(i=>Math.max(i.width,i.height)>maxTextureSize))issues.push("device texture dimension");
 return issues;
}
export const BUDGET_LIMITS=Object.freeze({triangles:30000,dimension:2048,images:4,bytes:8*1024*1024});
export function admitBudget(value){
 if(typeof value==="string"){
  if(!Object.hasOwn(BUDGETS,value))throw RangeError("unknown asset profile");
  return BUDGETS[value];
 }
 if(!value||Object.getPrototypeOf(value)!==Object.prototype)throw TypeError("budget must be a plain record");
 const keys=Object.keys(BUDGET_LIMITS),descriptors=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(descriptors[k]??{},"value")))throw TypeError("budget fields");
 const budget={};
 for(const k of keys){
  const v=descriptors[k].value;
  if(!int(v,k==="images"?0:1,BUDGET_LIMITS[k]))throw RangeError("budget "+k);
  budget[k]=v;
 }
 return Object.freeze(budget);
}
export function budgetIssues(report,category){
 const b=admitBudget(category),issues=[];
 if(report.bytes>b.bytes)issues.push("file bytes");
 if(report.triangles>b.triangles)issues.push("triangles");
 if(report.images.length>b.images)issues.push("image count");
 if(report.images.some(i=>i.width>b.dimension||i.height>b.dimension))issues.push("texture dimensions");
 return issues;
}
export function runtimeIssues(report,category,provenance){
 const issues=[...budgetIssues(report,category),...previewIssues(report)];
 // Evidence is a review record, not automatic legal clearance. No runtime loader
 // consumes this result yet. Unknown/non-redistributable assets stay local.
 if(!provenance||!["CC0-1.0","CC-BY-4.0","MIT","Apache-2.0","LicenseRef-Owner-Permission"].includes(provenance.licence)||!provenance.source||!provenance.author||!provenance.permissionEvidence||provenance.reviewed!==true)issues.push("redistribution review");
 if(!provenance||!/^[a-f0-9]{64}$/.test(provenance.sha256??"")||provenance.sha256!==report.sha256)issues.push("asset SHA-256 identity");
 return issues;
}
