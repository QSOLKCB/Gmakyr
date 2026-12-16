// SPDX-License-Identifier: Apache-2.0
import {execute} from './tasks.js';

self.onmessage=async({data:{id,kind,input}})=>{
  try{
    const result=await execute(kind,input);
    // Give the editor sole ownership of the PCM. No second song-sized copy.
    self.postMessage({id,result},result instanceof Uint8Array?[result.buffer]:[]);
  }catch(error){self.postMessage({id,error:error.message||String(error)});}
};
