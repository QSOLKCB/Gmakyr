// SPDX-License-Identifier: Apache-2.0
import {identity,hash} from './project.js';
import {packWorld,meshBytes} from './compiler.js';

export async function gameHTML(p,world,runtime){
  if(await identity(p)!==world.manifest.projectSha256||await hash(meshBytes(world.vertices))!==world.manifest.meshSha256||
      world.daylight.length!==world.vertices.length/2||await hash(world.daylight)!==world.manifest.daylightSha256)
    throw Error('The build changed. Recompile the world.');
  // Embed only inert JSON. Keep project names and event strings out of the
  // script, HTML attributes and replacement patterns, including literal $&.
  const payload=JSON.stringify({project:p,world:packWorld(world),notices:runtime.notices}).replaceAll('<','\\u003c');
  const scripts='<script type="application/json" id="payload">'+payload+'</script>\n<script>'+runtime.script+'</script>\n';
  return runtime.template.replace('</body>',()=>scripts+'</body>');
}
