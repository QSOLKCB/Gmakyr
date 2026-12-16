// SPDX-License-Identifier: Apache-2.0
import {PortalVisibility} from './portals.js';
import {SunShadows} from './shadows.js';
import {Renderer} from '../vendor/FPSJS/vendor/vanillajs/modules/render-webgl/index.js';
import {BoxVertexStream} from '../vendor/FPSJS/vendor/vanillajs/modules/render-packing/index.js';
import {viewMatrix,perspective,multiplyMatrices} from '../vendor/FPSJS/vendor/vanillajs/modules/math/index.js';
import {GaussianPass} from '../vendor/FPSJS/modules/radiance/pass.js';
import {compileScene} from '../vendor/FPSJS/modules/sdk/index.js';

// Reject only if the positive support point lies outside a whole clip plane.
export function visible({min,max},vp){
  for(let axis=0;axis<3;axis++)for(let sign=-1;sign<=1;sign+=2){
    let support=vp[15]+sign*vp[12+axis];
    for(let c=0;c<3;c++){
      const k=vp[c*4+3]+sign*vp[c*4+axis];
      support+=k*(k<0?min[c]:max[c]);
    }
    if(support<-.001)return false;
  }
  return true;
}

// Split the immutable buffer into tiles and boxes once. Never assign an
// object solely by its centre: a wall may touch several visible cells.
function ranges(sector,vertices,portals){
  const result=[],end=sector.first+sector.count;
  for(let first=sector.first;first<end;){
    const count=first<sector.first+sector.floorCount?6:36;
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let i=first*6;i<(first+count)*6;i+=6)for(let c=0;c<3;c++){
      min[c]=Math.min(min[c],vertices[i+c]);max[c]=Math.max(max[c],vertices[i+c]);
    }
    result.push({first,count,...portals.bounds(min,max)});
    first+=count;
  }
  return result;
}

export class WorldView {
  constructor(canvas,scene,compiled){
    this.world=compileScene(scene);
    this.sectors=compiled.manifest.sectors;
    this.culling=true;
    this.sun=-55;
    this.shadowSize=1024;
    const graph=compiled.manifest.portals;
    if(graph){
      this.portals=new PortalVisibility(graph);
      this.ranges=this.sectors.map(s=>ranges(s,compiled.vertices,this.portals));
    }
    this.daylight=compiled.daylight;
    this.renderer=new Renderer(canvas);
    const r=this.renderer;
    try{
      this.mesh=r.mesh([]);r.update(this.mesh,compiled.vertices);
      this.markers=r.mesh([]);
      this.mask=-1;this.setRelays(0);
      if(this.world.splats.length){
        this.pass=new GaussianPass(r);
        this.pass.setCloud(this.world.splats);
      }
    }catch(e){this.dispose();throw e;}
  }
  setRelays(mask){
    if(mask===this.mask)return;
    this.mask=mask;
    const {relays,exit}=this.world.scene;
    const stream=new BoxVertexStream(6*(relays.length+1));
    const mint=[.25,1,.74],gold=[1,.6,.1];
    relays.forEach(([x,z],i)=>{
      const active=mask&(1<<i),color=active?mint:gold;
      const rise=active ? .45 : 0;
      stream.append([x,.09,z],[.64,.18,.64],[.2,.26,.34]);
      stream.append([x,.68+rise/2,z],[.28,1+rise,.28],[.09,.18,.23]);
      for(const y of [.26,1.14+rise,1.48+rise])stream.append([x,y,z],[.36,.08,.36],color);
      stream.append([x,1.31+rise,z],[.23,.32,.23],color);
    });
    const [x,z]=exit,color=mask===(1<<relays.length)-1?mint:[.35,.52,.68];
    for(const side of [-1,1])stream.append([x+side*.75,1.1,z],[.07,2.2,.07],color);
    stream.append([x,2.2,z],[1.56,.09,.08],color);
    stream.append([x,.01,z],[1.55,.035,1.55],color);
    this.renderer.update(this.markers,stream.view());
  }
  draw(position,rotation,ticks=0){
    const r=this.renderer,{gl,canvas}=r,fov=1.12;
    // Simulation time only. Orbit, pause and identical replay ticks reuse
    // the map. Update the sun at 15 Hz, independently of camera motion.
    if(this.shadowSize&&this.daylight&&!this.shadowError){
      try{
        this.shadows??=new SunShadows(r,this.sectors,this.daylight);
        const angle=(this.sun+Math.floor(ticks/4)*.2)*Math.PI/180;
        this.shadows.update(this.shadowSize===512?512:1024,angle,this.mask,this.mesh,this.markers);
      }catch(error){
        this.shadows?.dispose();this.shadows=null;this.shadowError=error.message;
      }
    }
    const resolution=Math.min(1,2048/Math.sqrt(Math.max(1,canvas.clientWidth*canvas.clientHeight))/Math.min(2,devicePixelRatio));
    r.begin(position,rotation,{fov,fog:.011,resolution});
    const view=viewMatrix(position,rotation),proj=perspective(fov,canvas.width/canvas.height);
    const vp=multiplyMatrices(proj,view);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.mesh.buffer);
    gl.enableVertexAttribArray(r.position);gl.enableVertexAttribArray(r.color);
    gl.vertexAttribPointer(r.position,3,gl.FLOAT,false,24,0);
    if(this.shadowSize&&this.shadows)this.shadows.bind(vp);
    else gl.vertexAttribPointer(r.color,3,gl.FLOAT,false,24,12);
    const clip=this.culling&&this.portals?.update(position,view,proj);
    // Width of a pixel in world units at unit camera depth.
    const margin=2/(canvas.height*proj[5]);
    this.rejected=0;
    this.visible=0;
    for(let i=0;i<this.sectors.length;i++){
      const batch=this.sectors[i];
      if(!visible(batch,vp))continue;
      let start=batch.first,drawn=0;
      if(clip){
        const parts=this.ranges[i];
        for(let j=0;j<parts.length;j++){
          const part=parts[j];
          if(this.portals.sees(part,vp,margin))continue;
          if(part.first>start){
            gl.drawArrays(gl.TRIANGLES,start,part.first-start);
            drawn+=part.first-start;
          }
          this.rejected+=part.count/3;
          start=part.first+part.count;
        }
      }
      const remaining=batch.first+batch.count-start;
      if(remaining)gl.drawArrays(gl.TRIANGLES,start,remaining);
      if(drawn||remaining)this.visible++;
    }
    r.draw(this.markers);
    gl.bindTexture(gl.TEXTURE_2D,null);
    this.pass?.draw(view,proj,canvas.width,canvas.height);
  }
  dispose(){this.shadows?.dispose();this.pass?.dispose();this.renderer.dispose();}
}
