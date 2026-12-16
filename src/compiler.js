// SPDX-License-Identifier: Apache-2.0
import {compileScene,surveyScene} from '../vendor/FPSJS/modules/sdk/index.js';
import {BoxVertexStream} from '../vendor/FPSJS/vendor/vanillajs/modules/render-packing/index.js';
import {hash,identity,project} from './project.js';
import {buildPortals} from './portals.js';

export const WORLD='gmakyr.world.v1';
const little=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
export function meshBytes(vertices){
  if(little)return new Uint8Array(vertices.buffer,vertices.byteOffset,vertices.byteLength);
  const bytes=new Uint8Array(vertices.byteLength),view=new DataView(bytes.buffer);
  for(let i=0;i<vertices.length;i++)view.setFloat32(i*4,vertices[i],true);
  return bytes;
}
export function encodeMesh(vertices){
  return encodeBytes(meshBytes(vertices));
}
function encodeBytes(bytes){
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}
export function decodeBytes(encoded){
  const raw=atob(encoded),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}
export function decodeMesh(encoded){
  const bytes=decodeBytes(encoded),result=new Float32Array(bytes.buffer);
  if(!little){
    const view=new DataView(bytes.buffer);
    for(let i=0;i<result.length;i++)result[i]=view.getFloat32(i*4,true);
  }
  return result;
}

// Along a ray with direction (-1/2, 1, -1/4), x+y/2 and z+y/4
// are constant. Index the projected bounds once, with a conservative
// margin. Very large boxes share one list to bound index storage.
function shadowIndex(boxes){
  const buckets=new Map(),wide=[];
  const cell=n=>Math.floor(n/4);
  const key=(u,v)=>u*1024+v; // World coordinates are bounded to ±512 m.
  for(const b of boxes){
    const {min,max}=b;
    const left=cell(min[0]+min[1]/2-.00001),right=cell(max[0]+max[1]/2+.00001);
    const near=cell(min[2]+min[1]/4-.00001),far=cell(max[2]+max[1]/4+.00001);
    if((right-left+1)*(far-near+1)>64){wide.push(b);continue;}
    for(let u=left;u<=right;u++)for(let v=near;v<=far;v++){
      const k=key(u,v);
      if(!buckets.has(k))buckets.set(k,[]);
      buckets.get(k).push(b);
    }
  }
  return (x,y,z,owner)=>{
    const local=buckets.get(key(cell(x+y/2),cell(z+y/4)));
    return (local&&shadow(x,y,z,local,owner))||shadow(x,y,z,wide,owner);
  };
}

// Parallel sun rays. Test each unique box corner once and each floor grid
// point once. Ignore hits behind the sample and the surface being shaded.
function shadow(x,y,z,boxes,owner){
  for(let i=0;i<boxes.length;i++){
    const b=boxes[i];
    if(b===owner||b.max[1]<=y||b.min[0]>=x||b.min[2]>=z)continue;
    const enter=Math.max(.0001,b.min[1]-y,(x-b.max[0])*2,(z-b.max[2])*4);
    const leave=Math.min(b.max[1]-y,(x-b.min[0])*2,(z-b.min[2])*4);
    if(enter<leave)return true;
  }
  return false;
}
function bake(scene,boxes){
  const lights=[...scene.relays,scene.exit];
  const inShadow=shadowIndex(boxes);
  let samples=0,shaded=0;
  function light(x,y,z,b){
    const blocked=inShadow(x,y,z,b);
    samples++;if(blocked)shaded++;
    const sky=blocked ? .47 : 1.04;
    let warm=0,cool=0;
    for(let n=0;n<lights.length;n++){
      const dx=x-lights[n][0],dz=z-lights[n][1],dy=y-1;
      const k=1/(1+.48*(dx*dx+dz*dz+dy*dy));
      if(n===lights.length-1)cool=k;else warm=Math.max(k,warm);
    }
    return [sky+.75*warm,sky+.14*warm+.8*cool,sky+.11+.6*cool,blocked ? .57 : 0];
  }
  const {origin:[ox,oz],size:[w,d],cell}=scene.grid;
  // At most 8 x 8 batches. The centre picks a unique owner, never the
  // visibility bound. Large objects expand their owner's full 3D AABB.
  const nx=Math.min(8,Math.ceil(w*cell/6)),nz=Math.min(8,Math.ceil(d*cell/6));
  const bins=Array.from({length:nx*nz},()=>({tiles:[],boxes:[]}));
  const bin=(v,size,n)=>Math.max(0,Math.min(n-1,Math.floor(v*n/size)));
  for(const b of boxes){
    const ix=bin(b.center[0]-ox,w*cell,nx),iz=bin(b.center[2]-oz,d*cell,nz);
    bins[iz*nx+ix].boxes.push(b);
  }
  const floor=[];
  for(let j=0;j<=d;j++)for(let i=0;i<=w;i++){
    const x=ox+i*cell,z=oz+j*cell;
    floor.push([x,z,light(x,0,z,null)]);
    if(i<w&&j<d)bins[bin(j+.5,d,nz)*nx+bin(i+.5,w,nx)].tiles.push(j*(w+1)+i);
  }
  const vertices=new Float32Array(6*(w*d*6+boxes.length*36));
  // RGB8 with local lights but without fixed sunlight occlusion.
  const daylight=new Uint8Array(vertices.length/2);
  const sectors=[],stream=new BoxVertexStream(1);
  const order=[0,w+1,w+2,0,w+2,1];
  let offset=0,colorOffset=0;
  for(const {tiles,boxes:group} of bins){
    const first=offset/6;
    for(const k of tiles){
      const stripe=(k% (w+1)+Math.floor(k/(w+1)))%2;
      const tint=stripe?[.135,.2,.255]:[.157,.23,.282];
      for(const index of order){
        const [x,z,l]=floor[k+index];
        vertices[offset++]=x;vertices[offset++]=-.01;vertices[offset++]=z;
        for(let c=0;c<3;c++){
          daylight[colorOffset++]=Math.round(255*tint[c]*(l[c]+l[3]));
          vertices[offset++]=tint[c]*l[c];
        }
      }
    }
    for(const b of group){
      const data=stream.reset().append(b.center,b.size,b.color).view(),corners=[];
      for(let i=0;i<data.length;i+=6){
        const x=data[i],y=data[i+1],z=data[i+2];
        const id=Number(x>b.center[0])+2*Number(y>b.center[1])+4*Number(z>b.center[2]);
        const l=corners[id]??=light(x,y,z,b);
        for(let c=0;c<3;c++){
          daylight[colorOffset++]=Math.round(255*Math.min(1,data[i+c+3]*(l[c]+l[3])));
          data[i+c+3]=Math.min(1,data[i+c+3]*l[c]);
        }
      }
      vertices.set(data,offset);offset+=data.length;
    }
    if(offset===first*6)continue;
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=first*6;i<offset;i+=6)for(let c=0;c<3;c++){
      min[c]=Math.min(min[c],vertices[i+c]);max[c]=Math.max(max[c],vertices[i+c]);
    }
    sectors.push({first,floorCount:tiles.length*6,count:offset/6-first,min,max});
  }
  return {vertices,daylight,sectors,samples,shaded};
}

export async function compileWorld(input){
  const p=project(input),{scene,boxes,splats}=compileScene(p.scene);
  if(!surveyScene(scene).connected)throw Error('Unreachable mission landmark. Reconnect the route before building.');
  const {vertices,daylight,sectors,samples,shaded}=bake(scene,boxes);
  const manifest={format:WORLD,projectSha256:await identity(p),meshSha256:await hash(meshBytes(vertices)),
    daylightSha256:await hash(daylight),encoding:'xyz-rgb-f32le',boxes:boxes.length,splats:splats.length,triangles:vertices.length/18,
    lighting:{samples,shaded},sectors,portals:buildPortals(boxes)};
  return {manifest,vertices,daylight};
}
export function packWorld(world){
  return {manifest:world.manifest,mesh:encodeMesh(world.vertices),daylight:encodeBytes(world.daylight)};
}
