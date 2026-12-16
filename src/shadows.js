// SPDX-License-Identifier: Apache-2.0
import {link} from '../vendor/FPSJS/modules/materials/program.js';

// WebGL 1 colour attachment, no depth-texture extension required.
const castVertex=`attribute vec3 position;
uniform mat4 sun;
void main(){gl_Position=sun*vec4(position,1.0);}`;
const castFragment=`precision highp float;
void main(){
  float z=gl_FragCoord.z*255.0;
  gl_FragColor=vec4(floor(z)/255.0,fract(z),0.0,1.0);
}`;
const receiveVertex=`attribute vec3 position,color;
uniform mat4 vp,sun;
varying vec3 tint,light;
varying float distanceToCamera;
void main(){
  gl_Position=vp*vec4(position,1.0);
  distanceToCamera=gl_Position.w;
  tint=color;
  light=(sun*vec4(position,1.0)).xyz*0.5+0.5;
}`;
const receiveFragment=`precision highp float;
varying vec3 tint,light;
varying float distanceToCamera;
uniform sampler2D depths;
uniform float size;
float lit(vec2 p){
  vec2 rg=texture2D(depths,p/size).rg;
  return step(light.z-0.00018,rg.r+rg.g/255.0);
}
void main(){
  vec2 uv=light.xy*size-0.5;
  vec2 p=floor(uv)+0.5,f=fract(uv);
  float a=mix(lit(p),lit(p+vec2(1,0)),f.x);
  float b=mix(lit(p+vec2(0,1)),lit(p+vec2(1,1)),f.x);
  vec3 illumination=mix(vec3(.36,.44,.56),vec3(1.13,1.08,1.0),mix(a,b,f.y));
  float fog=exp(-max(0.0,distanceToCamera)*.011);
  gl_FragColor=vec4(mix(vec3(.018,.03,.05),tint*illumination,fog),1.);
}`;

export class SunShadows {
  constructor(renderer,sectors,daylight){
    const gl=this.gl=renderer.gl;
    this.renderer=renderer;
    this.updates=0;
    const min=[Infinity,0,Infinity],max=[-Infinity,2.3,-Infinity];
    for(const sector of sectors)for(let i=0;i<3;i++){
      min[i]=Math.min(min[i],sector.min[i]);max[i]=Math.max(max[i],sector.max[i]);
    }
    this.center=min.map((v,i)=>(v+max[i])/2);
    this.radius=2+Math.hypot(...max.map((v,i)=>v-this.center[i]));
    this.matrix=new Float32Array(16);
    try{
      if(!gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision)
        throw Error('High precision fragment shading unavailable');
      this.cast=link(renderer,castVertex,castFragment);
      this.receive=link(renderer,receiveVertex,receiveFragment);
      this.light=gl.getUniformLocation(this.cast,'sun');
      this.transform=gl.getUniformLocation(this.receive,'sun');
      this.camera=gl.getUniformLocation(this.receive,'vp');
      this.resolution=gl.getUniformLocation(this.receive,'size');
      this.texture=gl.createTexture();
      this.depth=gl.createRenderbuffer();
      this.fbo=gl.createFramebuffer();
      this.colors=gl.createBuffer();
      if(!this.colors||!this.depth||!this.fbo||!this.texture)throw Error('Shadow allocation failed');
      gl.bindBuffer(gl.ARRAY_BUFFER,this.colors);
      gl.bufferData(gl.ARRAY_BUFFER,daylight,gl.STATIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D,this.texture);
      for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D,key,gl.NEAREST);
      for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
      gl.bindTexture(gl.TEXTURE_2D,null);
    }catch(error){this.dispose();throw error;}
  }
  resize(size){
    const gl=this.gl;
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.bindRenderbuffer(gl.RENDERBUFFER,this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
    gl.bindRenderbuffer(gl.RENDERBUFFER,null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.texture,0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
      throw Error('Shadow framebuffer unavailable');
    this.size=size;
  }
  aim(angle){
    // A rotation-invariant bounding sphere keeps the texel scale fixed.
    const m=this.matrix,x=Math.sin(angle),z=Math.cos(angle),r=this.radius;
    m[0]=z/r;m[4]=0;m[8]=-x/r;
    m[1]=-.6*x/r;m[5]=.8/r;m[9]=-.6*z/r;
    m[2]=-.8*x/r;m[6]=-.6/r;m[10]=-.8*z/r;
    const [a,b,c]=this.center;
    for(let i=0;i<3;i++)m[12+i]=-(a*m[i]+b*m[4+i]+c*m[8+i]);
    m[15]=1;
  }
  update(size,angle,mask,mesh,markers){
    if(this.size===size&&angle===this.angle&&mask===this.mask)return;
    const gl=this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbo);
    try{
      if(this.size!==size)this.resize(size);
      this.aim(angle);
      gl.viewport(0,0,size,size);
      gl.disable(gl.DITHER);
      gl.clearColor(1,1,1,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.5,2);
      gl.useProgram(this.cast);
      gl.uniformMatrix4fv(this.light,false,this.matrix);
      // Camera visibility cannot decide which surfaces cast into a room.
      this.renderer.draw(mesh);this.renderer.draw(markers);
      this.angle=angle;this.mask=mask;this.updates++;
    }finally{
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.disable(gl.POLYGON_OFFSET_FILL);gl.enable(gl.DITHER);
      gl.clearColor(.018,.03,.05,1);
    }
  }
  bind(vp){
    const gl=this.gl;
    gl.useProgram(this.receive);
    gl.uniformMatrix4fv(this.transform,false,this.matrix);
    gl.uniformMatrix4fv(this.camera,false,vp);
    gl.uniform1f(this.resolution,this.size);
    gl.bindTexture(gl.TEXTURE_2D,this.texture);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.colors);
    gl.vertexAttribPointer(this.renderer.color,3,gl.UNSIGNED_BYTE,true,0,0);
  }
  dispose(){
    const gl=this.gl;
    if(this.colors)gl.deleteBuffer(this.colors);
    if(this.fbo)gl.deleteFramebuffer(this.fbo);
    if(this.depth)gl.deleteRenderbuffer(this.depth);
    if(this.texture)gl.deleteTexture(this.texture);
    if(this.cast)gl.deleteProgram(this.cast);
    if(this.receive)gl.deleteProgram(this.receive);
  }
}
