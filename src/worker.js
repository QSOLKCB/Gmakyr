// SPDX-License-Identifier: Apache-2.0
import {execute} from './tasks.js';

self.onmessage=async({data:{id,kind,input}})=>{
  try{
    const result=await execute(kind,input);
    // Transfer mesh, standalone file or WAV ownership to the editor.
    self.postMessage({id,result},kind==='compile'?[result.vertices.buffer,result.daylight.buffer]:result instanceof Uint8Array?[result.buffer]:[]);
  }catch(error){self.postMessage({id,error:error.message||String(error)});}
};
