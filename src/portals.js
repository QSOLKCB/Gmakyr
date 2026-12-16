// SPDX-License-Identifier: Apache-2.0
// An orthogonal cell complex for opaque FPSJS boxes. Each edge contains
// [left, right, bottom, top] rectangles in the separating plane.
const LIMIT=2048, CUTS=20, WINDOWS=6;
function cuts(boxes,a){
  const weights=new Map();
  for(const b of boxes){
    const area=b.size[2-a]*b.size[1],p=b.center[a];
    if(area>=1)weights.set(p,(weights.get(p)||0)+area);
  }
  return [...weights.keys()].sort((u,v)=>weights.get(v)-weights.get(u)||u-v)
    .slice(0,CUTS).sort((u,v)=>u-v);
}

function openings(solids,h,lo,hi){
  const full=[[lo,hi,-LIMIT,LIMIT]];
  let holes=full;
  for(const b of solids){
    const left=b.min[h],right=b.max[h],bottom=b.min[1],top=b.max[1];
    if(right<=lo||left>=hi)continue;
    const next=[];
    for(const rect of holes){
      const [l,r,y,t]=rect;
      if(right<=l||left>=r||top<=y||bottom>=t){next.push(rect);continue;}
      if(l<left)next.push([l,left,y,t]);
      if(right<r)next.push([right,r,y,t]);
      const x0=Math.max(l,left),x1=Math.min(r,right);
      if(y<bottom)next.push([x0,x1,y,bottom]);
      if(top<t)next.push([x0,x1,top,t]);
    }
    if(next.length>64)return full; // Overdraw instead of truncating openings.
    holes=next;
  }
  return holes;
}

export function buildPortals(boxes){
  const x=cuts(boxes,0),z=cuts(boxes,2);
  // Match the actual packed corners. Never seal a crack by rounding out.
  const solids=boxes.map(({center,size})=>({
    min:center.map((v,i)=>Math.fround(v-size[i]/2)),
    max:center.map((v,i)=>Math.fround(v+size[i]/2))
  }));
  function edges(axis,planes,other){
    const bounds=[-LIMIT,...other,LIMIT];
    return planes.map(p=>{
      const crossing=solids.filter(b=>b.min[axis]<p&&p<b.max[axis]);
      return bounds.slice(1).map((end,i)=>openings(crossing,2-axis,bounds[i],end));
    });
  }
  return {x,z,acrossX:edges(0,x,z),acrossZ:edges(2,z,x)};
}

function cell(planes,p){
  let i=0;
  while(i<planes.length&&planes[i]<p)i++;
  return i;
}

// Clip an NDC polygon against a*u + b*v + c >= 0. The small outward
// allowance covers the difference between GPU and CPU matrix arithmetic.
function clip(src,n,dst,a,b,c){
  if(!n)return 0;
  let x=src[n-2],y=src[n-1],d=a*x+b*y+c+.0005,k=0;
  for(let i=0;i<n;i+=2){
    const u=src[i],v=src[i+1],e=a*u+b*v+c+.0005;
    if((d<0)!==(e<0)){
      const f=d/(d-e);
      dst[k++]=x+f*(u-x);dst[k++]=y+f*(v-y);
    }
    if(e>=0){dst[k++]=u;dst[k++]=v;}
    x=u;y=v;d=e;
  }
  return k;
}

export class PortalVisibility {
  constructor(graph){
    this.graph=graph;
    this.width=graph.x.length+1;
    this.height=graph.z.length+1;
    this.count=new Uint8Array(this.width*this.height);
    this.rects=new Float64Array(this.count.length*WINDOWS*4);
    this.a=new Float64Array(24);
    this.b=new Float64Array(24);
    this.rays=new Float64Array(9);
  }
  // Keep separate routes through doors, under lintels and over walls.
  // At capacity only expand visibility, never discard a possible route.
  add(id,l,r,b,t){
    const at=id*WINDOWS*4,w=this.rects;
    let i=at;
    for(let k=0;k<this.count[id];k++,i+=4){
      if(l>=w[i]&&r<=w[i+1]&&b>=w[i+2]&&t<=w[i+3])return;
    }
    if(this.count[id]<WINDOWS)this.count[id]++;
    else{
      i-=4;
      l=Math.min(l,w[i]);r=Math.max(r,w[i+1]);
      b=Math.min(b,w[i+2]);t=Math.max(t,w[i+3]);
    }
    w[i]=l;w[i+1]=r;w[i+2]=b;w[i+3]=t;
  }
  through(from,to,axis,plane,holes){
    if(!this.count[from])return;
    const d=plane-this.eye[axis],s=Math.sign(d),dist=Math.abs(d);
    const w=this.rects,A=this.a,B=this.b,q=this.rays,h=2-axis;
    const u=s*q[axis],v=s*q[axis+3],c=s*q[axis+6];
    for(let k=0;k<this.count[from];k++){
      const i=(from*WINDOWS+k)*4;
      if(dist<=this.near){
        this.add(to,w[i],w[i+1],w[i+2],w[i+3]);continue;
      }
      // A screen ray hits the plane at dist/(u*x+v*y+c). Multiply out
      // the denominator so even portals crossing the eye plane clip safely.
      for(let j=0;j<holes.length;j++){
        const hole=holes[j];
        A[0]=A[6]=w[i];A[2]=A[4]=w[i+1];
        A[1]=A[3]=w[i+2];A[5]=A[7]=w[i+3];
        let n=clip(A,8,B,u,v,c);
        for(let e=0;e<4&&n;e+=2){
          const a=e===0?h:1,lo=hole[e]-this.eye[a],hi=hole[e+1]-this.eye[a];
          const x=dist*q[a],y=dist*q[a+3],z=dist*q[a+6];
          n=clip(B,n,A,x-lo*u,y-lo*v,z-lo*c);
          n=clip(A,n,B,hi*u-x,hi*v-y,hi*c-z);
        }
        if(!n)continue;
        let l=1,r=-1,b=1,t=-1;
        for(let m=0;m<n;m+=2){
          l=Math.min(l,B[m]);r=Math.max(r,B[m]);
          b=Math.min(b,B[m+1]);t=Math.max(t,B[m+1]);
        }
        this.add(to,l,r,b,t);
      }
    }
  }
  update(eye,view,projection){
    const {x,z,acrossX,acrossZ}=this.graph;
    if((!x.length&&!z.length)||eye.some(v=>Math.abs(v)>=LIMIT))return false;
    const cx=cell(x,eye[0]),cz=cell(z,eye[2]);
    this.eye=eye;
    this.near=.1*Math.hypot(1,1/projection[0],1/projection[5])+.001;
    for(let i=0;i<3;i++){
      this.rays[i]=view[4*i]/projection[0];
      this.rays[i+3]=view[4*i+1]/projection[5];
      this.rays[i+6]=-view[4*i+2];
    }
    this.count.fill(0);
    this.add(cz*this.width+cx,-1,1,-1,1);
    // A straight ray moves monotonically on each axis. Both possible
    // predecessors are final before visiting a cell, even at a corner.
    for(let j=0;j<this.height;j++){
      const row=cz+j<this.height?cz+j:this.height-j-1;
      for(let i=0;i<this.width;i++){
        const col=cx+i<this.width?cx+i:this.width-i-1;
        const id=row*this.width+col;
        if(col!==cx){
          const dir=col>cx?1:-1,k=dir===1?col-1:col;
          this.through(id-dir,id,0,x[k],acrossX[k][row]);
        }
        if(row!==cz){
          const dir=row>cz?1:-1,k=dir===1?row-1:row;
          this.through(id-dir*this.width,id,2,z[k],acrossZ[k][col]);
        }
      }
    }
    return true;
  }
  bounds(min,max){
    const {x,z}=this.graph;
    return {min,max,x0:cell(x,min[0]-.001),x1:cell(x,max[0]+.001),
      z0:cell(z,min[2]-.001),z1:cell(z,max[2]+.001)};
  }
  sees({min,max,x0,x1,z0,z1,count},vp,pixel=0){
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity,depth=0;
    for(let i=0;i<8;i++){
      const x=i&1?max[0]:min[0],y=i&2?max[1]:min[1],z=i&4?max[2]:min[2];
      const w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];
      if(w<=.001)return true; // Straddles or is behind the eye plane.
      depth=Math.max(depth,w);
      const u=(vp[0]*x+vp[4]*y+vp[8]*z+vp[12])/w;
      const v=(vp[1]*x+vp[5]*y+vp[9]*z+vp[13])/w;
      l=Math.min(l,u);r=Math.max(r,u);b=Math.min(b,v);t=Math.max(t,v);
    }
    // On multisampled edges a nearly parallel face can cover a subsample
    // while its centre depth extrapolates outside the box. Keep boxes whose
    // face plane passes within a pixel footprint of the eye (two diagonals).
    if(count===36){
      const epsilon=3*pixel*depth;
      for(let a=0;a<3;a++){
        if(Math.min(Math.abs(this.eye[a]-min[a]),Math.abs(this.eye[a]-max[a]))<=epsilon)return true;
      }
    }
    const w=this.rects;
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const id=j*this.width+i;
      for(let k=0;k<this.count[id];k++){
        const n=(id*WINDOWS+k)*4;
        if(l<=w[n+1]+.002&&r>=w[n]-.002&&b<=w[n+3]+.002&&t>=w[n+2]-.002)return true;
      }
    }
    return false;
  }
}
