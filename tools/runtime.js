// SPDX-License-Identifier: Apache-2.0
// Only bundle trusted runtime code. No project text is evaluated by Bun.
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
export async function runtime(){
  const build=await Bun.build({root,entrypoints:[root+'src/player.js'],target:'browser',
    format:'iife',minify:true,sourcemap:'none',packages:'bundle'});
  if(!build.success||build.outputs.length!==1)throw Error('Player bundle failed: '+build.logs.join('\n'));
  const script=await build.outputs[0].text();
  if(/<\/script/i.test(script))throw Error('Unsafe player script delimiter');
  const notices=new Set();
  for(const dir of ['','vendor/FPSJS/','vendor/FPSJS/vendor/vanillajs/','vendor/VANILLAJS/']){
    for(const name of ['NOTICE','LICENSE'])notices.add(await Bun.file(root+dir+name).text());
  }
  return {script,template:await Bun.file(root+'tools/player.html').text(),notices:[...notices].join('\n')};
}
if(import.meta.main)process.stdout.write('export default '+JSON.stringify(await runtime())+';\n');
