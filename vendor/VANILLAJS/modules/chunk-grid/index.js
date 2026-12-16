// SPDX-License-Identifier: Apache-2.0
// Sparse static box index. Positive-volume boxes occupy half-open cells.
// Results use input indices, so callers keep ownership of all scene data.
function vec(v) {
  if (!Array.isArray(v) || v.length !== 3) throw TypeError('Expected XYZ');
  return [0,1,2].map(i => {
    const n = Object.getOwnPropertyDescriptor(v,i)?.value;
    if (!Number.isFinite(n) || Math.abs(n)>1e6) throw RangeError('Invalid coordinate');
    return n;
  });
}
export function chunkGrid(boxes, cell = 8) {
  if (!Array.isArray(boxes) || boxes.length>8192 || !Number.isInteger(cell) ||
      cell<1 || cell>1024 || (cell & (cell-1))) throw RangeError('Invalid grid budget or cell');
  const bins = new Map();
  let refs=0;
  for(let i=0; i<boxes.length; i++){
    const box = Object.getOwnPropertyDescriptor(boxes,i)?.value;
    const lo=vec(Object.getOwnPropertyDescriptor(box??{},'min')?.value);
    const hi=vec(Object.getOwnPropertyDescriptor(box??{},'max')?.value);
    const a=lo.map(x=>Math.floor(x/cell));
    const b=hi.map(x=>Math.ceil(x/cell));
    if(hi.some((x,k)=>x<=lo[k] || b[k]<=a[k])) throw RangeError('Empty or unrepresentable box');
    refs+=(b[0]-a[0])*(b[1]-a[1])*(b[2]-a[2]);
    if(refs>65536) throw RangeError('Chunk reference budget');
    for(let x=a[0];x<b[0];x++) for(let y=a[1];y<b[1];y++) for(let z=a[2];z<b[2];z++){
      const key=[x,y,z].join(',');
      if(!bins.has(key)) bins.set(key,[]);
      bins.get(key).push(i);
    }
  }
  function query(point, radius=1){
    if(!Number.isInteger(radius)||radius<0||radius>8) throw RangeError('Chunk radius');
    const [a,b,c]=vec(point).map(x=>Math.floor(x/cell));
    const found=new Map();
    for(let x=a-radius;x<=a+radius;x++) for(let y=b-radius;y<=b+radius;y++)
      for(let z=c-radius;z<=c+radius;z++){
        const entries=bins.get([x,y,z].join(','));
        if(!entries) continue;
        const ring=Math.max(Math.abs(x-a),Math.abs(y-b),Math.abs(z-c));
        for(const i of entries) if(!found.has(i)||found.get(i)>ring) found.set(i,ring);
      }
    return [...found].sort(([i],[j])=>i-j).map(([index,ring])=>({index,ring}));
  }
  return Object.freeze({cell,chunks:bins.size,references:refs,query});
}
