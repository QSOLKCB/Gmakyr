// SPDX-License-Identifier: Apache-2.0
import {openPackage,localResolver} from './runtime.js';
import {checkBudget} from './manifest.js';

// Project only measured data from the SDK. Never accept a claimed review,
// a caller-supplied descriptor or a path to a file outside the selection.
export async function inspectPaletteItem(manifestBytes,entries,expectedManifestSha256){
  const session=await openPackage(manifestBytes,localResolver(entries),{expectedManifestSha256});
  try{
    const {manifest:m,manifestSha256}=session;
    const levels=m.levels.map(({descriptor:d,enterM,exitM})=>{
      checkBudget(d,session.budget);
      return Object.freeze({triangles:d.metrics.triangles,bytes:d.metrics.bytes,enterM,exitM});
    });
    const d=m.levels[0].descriptor;
    const size=d.bounds.max.map((v,i)=>v-d.bounds.min[i]);
    const center=size.map((v,i)=>d.bounds.min[i]+v/2);
    return Object.freeze({assetId:m.assetId,manifestSha256,sourceSha256:m.sourceSha256,
      disposition:m.disposition,provenance:m.provenance,kind:d.kind,units:m.units,
      center:Object.freeze(center),size:Object.freeze(size),levels:Object.freeze(levels)});
  }finally{await session.close();}
}
