// SPDX-License-Identifier: Apache-2.0
import {defaultVoice} from './voice.js';
import {project,FORMAT} from './project.js';
import {defaultMusic} from './music.js';

const box=(center,size,material)=>({center,size,material});
const asset=(id,...boxes)=>({id,boxes,splats:[]});
const place=(id,asset,x,z,turn=0)=>({id,asset,at:[x,0,z],turn,scale:1});
export function starter(blank=false){
  const scene={format:'fpsjs.scene.v1',name:blank?'New level':'Freight Exchange',
    grid:{origin:[-12,-9],size:[24,18],cell:1},spawn:[0,7],yaw:0,
    relays:blank?[]:[[-8,4],[8,-4]],exit:[0,-7],
    materials:Object.entries({hull:[.19,.28,.36],steel:[.35,.51,.58],amber:[1,.45,.12],mint:[.12,.92,.73],ice:[.64,.83,.91]})
      .map(([id,rgb])=>({id,rgb})),
    assets:[
      asset('wall',box([0,1.45,0],[4,2.9,.5],'steel'),box([0,2.92,0],[4,.08,.54],'ice')),
      asset('crate',box([0,.68,0],[1.4,1.36,1.4],'amber'),box([0,1.38,0],[1.12,.06,1.12],'hull'),
        ...[-.52,.52].map(x=>box([x,.71,0],[.1,1.43,1.43],'steel'))),
      asset('pillar',box([0,1.8,0],[1,3.6,1],'hull'),box([0,2.85,0],[1.03,.24,1.03],'mint'),
        box([0,.28,0],[1.3,.56,1.3],'steel')),
      asset('arch',...[-2.2,2.2].map(x=>box([x,1.65,0],[.5,3.3,.6],'steel')),
        box([0,3.4,0],[5,.4,.7],'hull'),box([0,3.17,0],[3.7,.12,.72],'mint')),
      asset('barrier',box([0,.52,0],[3,1.04,.65],'hull'),box([0,1.08,0],[3,.1,.69],'amber')),
      asset('beacon',box([0,.24,0],[.7,.48,.7],'hull'),box([0,1,0],[.26,1.5,.26],'mint'))
    ],instances:[]};
  if(!blank)scene.instances=[
    place('entry','arch',0,5),place('gate','arch',0,-6),
    place('bay-a','wall',-5,2,1),place('bay-b','wall',5,-2,1),
    place('west','wall',-7,-3),place('east','wall',7,3),
    place('island','barrier',0,0),place('cargo-a','crate',-3,-4),place('cargo-b','crate',-3,-2.5),
    place('cargo-c','crate',3,3),place('cargo-d','crate',8,6),place('cargo-e','crate',9.5,6),
    place('signal-w','beacon',-10,4),place('signal-e','beacon',10,-4),
    ...[[-9,-6],[9,-6],[-9,0],[9,0],[-3,6],[3,-6]].map(([x,z],i)=>place('post-'+i,'pillar',x,z))
  ];
  return project({format:FORMAT,scene,music:defaultMusic(),voice:defaultVoice(),events:blank?[]:[
    {when:'start',action:'message',value:'Restore the two amber relays'},
    {when:'relay',action:'points',value:250},{when:'relay',action:'message',value:'Relay online'},
    {when:'relay',action:'speak',value:defaultVoice()},
    {when:'all',action:'message',value:'Exit powered · head north'},
    {when:'exit',action:'points',value:500},{when:'exit',action:'message',value:'Freight secured'}
  ]});
}
