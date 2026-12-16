// SPDX-License-Identifier: Apache-2.0
// The worker and the compatibility path run exactly the same code.
import {inspectPaletteItem} from '../vendor/FOUNDRY/sdk/palette.js';
import {verifyRun} from '../vendor/FPSJS/modules/sdk/index.js';
import {analyse,propose,project,parse} from './project.js';
import {soundtrack} from './music.js';
import {speech} from './voice.js';

export async function execute(kind,input){
  switch(kind){
    case 'compile':{
      const {compileWorld}=await import('./compiler.js');
      return compileWorld(parse(input));
    }
    case 'build':{
      const {gameHTML}=await import('./export.js');
      const {default:runtime}=await import('./player-bundle.js');
      return new TextEncoder().encode(await gameHTML(parse(input.snapshot),input.world,runtime));
    }
    case 'music':return soundtrack(input);
    case 'voice':return speech(input);
    case 'survey':return analyse(input);
    case 'replay':return verifyRun(input);
    case 'review':{
      const {before,after,ops}=await propose(project(parse(input.base)),input.patch);
      return {before,after,ops};
    }
    case 'palette':return inspectPaletteItem(await input.manifest.arrayBuffer(),input.files,input.pin);
    default:throw Error('Unknown studio task');
  }
}
