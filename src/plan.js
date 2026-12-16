// SPDX-License-Identifier: Apache-2.0
import {compileScene} from '../vendor/FPSJS/modules/sdk/index.js';

export function icon(asset,materials){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','-20 -18 40 36');svg.setAttribute('height',36);svg.setAttribute('width',42);
  const project=([x,y,z])=>[x-z,(x+z)*.46-y*1.25];
  const points=asset.boxes.slice(0,32).map(({center,size,material})=>{
    const corners=Array.from({length:8},(_,i)=>project(center.map((a,k)=>a+size[k]*((i>>k&1)-.5))));
    return {corners,rgb:materials.find(m=>m.id===material).rgb};
  });
  const all=points.flatMap(p=>p.corners),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
  if(!xs.length)return svg;
  const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
  const scale=32/Math.max(w,h),cx=Math.min(...xs)+w/2,cy=Math.min(...ys)+h/2;
  for(const {corners,rgb} of points){
    for(const [i,face] of [[4,5,7,6],[5,1,3,7],[2,3,7,6]].entries()){
      const polygon=document.createElementNS(svg.namespaceURI,'polygon');
      polygon.setAttribute('fill','rgb('+rgb.map(n=>Math.round(n*[218,160,320][i])).join(' ')+')');
      polygon.setAttribute('points',face.map(k=>[(corners[k][0]-cx)*scale,(corners[k][1]-cy)*scale].join(',')).join(' '));
      svg.append(polygon);
    }
  }
  return svg;
}
export function drawPlan(canvas,s,selected,legs){
  const ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight;
  const dpr=Math.min(2,devicePixelRatio);
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w+1,h+1);ctx.textAlign='left';ctx.lineWidth=1;
  const {origin,size,cell}=s.grid,[dx,dz]=size.map(n=>n*cell);
  const unit=Math.max(.1,Math.min((w-46)/dx,(h-68)/dz));
  const left=(w-dx*unit)/2,top=(h-dz*unit)/2;
  const x=n=>left+(n-origin[0])*unit,z=n=>top+(n-origin[1])*unit;
  ctx.fillStyle='#18242f';ctx.fillRect(left,top,dx*unit,dz*unit);
  for(const axis of [0,1])for(let i=0;i<=size[axis];i++){
    const offset=i*cell*unit;
    ctx.strokeStyle=i%4?'#273747':'#364858';ctx.beginPath();
    ctx.moveTo(left+(axis?0:offset),top+(axis?offset:0));
    ctx.lineTo(left+(axis?dx*unit:offset),top+(axis?offset:dz*unit));ctx.stroke();
  }
  ctx.font='11px monospace';ctx.fillStyle='#99adb9';
  ctx.fillText(dx+' × '+dz+' m',left,top-13);ctx.fillText('N ↑',left+dx*unit-22,top-13);
  const {boxes}=compileScene(s);
  for(const b of boxes){
    if(b.max[1]<=0)continue;
    const px=x(b.min[0]),pz=z(b.min[2]),bw=b.size[0]*unit,bh=b.size[2]*unit;
    ctx.globalAlpha=b.min[1]>1.8 ? .52 : 1;
    ctx.fillStyle='rgb('+b.color.map(n=>Math.round(n*255)).join(' ')+')';
    ctx.fillRect(px,pz,bw,bh);ctx.strokeStyle='#c1e2ed50';ctx.strokeRect(px,pz,bw,bh);
    if(b.instance===selected){ctx.strokeStyle='#afffc0';ctx.lineWidth=2;ctx.strokeRect(px-1,pz-1,bw+2,bh+2);ctx.lineWidth=1;}
  }
  ctx.globalAlpha=1;ctx.lineWidth=1.7;ctx.setLineDash([5,5]);ctx.strokeStyle='#91e4bb';
  for(const {path} of legs){
    ctx.beginPath();path.forEach(([a,b],i)=>i?ctx.lineTo(x(a),z(b)):ctx.moveTo(x(a),z(b)));ctx.stroke();
  }
  ctx.setLineDash([]);
  function marker([a,b],color,label){
    ctx.beginPath();ctx.arc(x(a),z(b),11,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    ctx.textAlign='center';ctx.fillStyle='#0e1b25';ctx.font='bold 12px monospace';ctx.fillText(label,x(a),z(b)+4);
  }
  marker(s.spawn,'#96cbff','S');marker(s.exit,'#9ff5ba','E');
  s.relays.forEach((p,i)=>marker(p,'#ffb264',i+1));
  return (e,snap)=>{
    const r=canvas.getBoundingClientRect();
    const raw=[(e.clientX-r.left-left)/unit+origin[0],(e.clientY-r.top-top)/unit+origin[1]];
    if(raw.some((n,i)=>n<origin[i]||n>=origin[i]+size[i]*cell))return null;
    const hit=boxes.findLast(b=>raw[0]>=b.min[0]&&raw[0]<=b.max[0]&&raw[1]>=b.min[2]&&raw[1]<=b.max[2]);
    const nearest=s.instances.find(t=>Math.hypot(t.at[0]-raw[0],t.at[2]-raw[1])<.45);
    return {at:raw.map(n=>Math.round(n/snap)*snap),id:hit?.instance??nearest?.id};
  };
}
