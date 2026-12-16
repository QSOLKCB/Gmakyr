// SPDX-License-Identifier: Apache-2.0
// Original miniature formant voice. Fixed-point triangle oscillators restart
// with each glottal pulse. Fricatives mix seeded noise with the formants.
export const defaultVoice=()=>({text:'Relay online.',pitch:118,speed:100,seed:42});
export function checkVoice(v){
  const bounded=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
  if(!v||Object.keys(v).sort().join()!=='pitch,seed,speed,text'||!bounded(v.pitch,65,260)||
    !bounded(v.speed,60,180)||!bounded(v.seed,0,4294967295)||typeof v.text!=='string'||
    !/^[a-z .,!?'-]{1,96}$/i.test(v.text)||!/[a-z]/i.test(v.text))throw Error('Voice needs 1–96 English letters or punctuation, pitch 65–260 Hz, speed 60–180%, unsigned seed');
  return Object.freeze({text:v.text,pitch:v.pitch,speed:v.speed,seed:v.seed});
}
const words={relay:'riilEy',online:'onlAyn',exit:'eksit',ready:'redi',go:'gO',power:'pauwer',
  open:'Open',door:'door',the:'Duh',you:'yU',level:'level',one:'wun',two:'tU',three:'Trii',
  four:'for',five:'fAyv',warning:'worNing',access:'akses',granted:'grantid',secured:'sikUrd',
  complete:'kumpliit',base:'bEs',move:'mUv',hello:'helO',world:'wurld',activated:'aktivEtid'};
function phones(text){
  return text.toLowerCase().replace(/[a-z]+/g,w=>Object.hasOwn(words,w)?words[w]:
    w.replace(/sh/g,'S').replace(/ch/g,'tS').replace(/th/g,'T').replace(/ng/g,'N')
      .replace(/ee|ea/g,'ii').replace(/oo/g,'U').replace(/ow|ou/g,'au').replace(/ay|ai/g,'E')
      .replace(/c(?=[eiy])/g,'s').replace(/c/g,'k').replace(/qu?/g,'kw').replace(/x/g,'ks')
      .replace(/j/g,'dS').replace(/e$/,''));
}
// F1, F2, F3, duration in ms, noise fraction out of 16
const sounds={
 a:[760,1600,2500,118,0],A:[815,1250,2400,118,0],e:[565,1860,2530,102,0],E:[460,2130,2720,136,0],
 i:[300,2260,3000,89,0],o:[555,880,2400,116,0],O:[440,765,2300,144,0],u:[615,1210,2460,96,0],
 U:[310,860,2200,142,0],w:[320,690,2100,76,0],y:[295,2300,2990,64,0],r:[395,1190,1530,79,0],
 l:[360,1230,2690,75,0],m:[255,975,2180,79,1],n:[260,1720,2420,80,1],N:[275,1820,2200,86,1],
 s:[400,3950,6100,94,16],S:[360,2300,3390,106,16],z:[340,3800,5700,82,9],h:[650,1340,2640,55,16],
 f:[330,1580,3600,75,16],v:[310,1200,2630,76,7],T:[350,1420,3090,70,15],D:[320,1500,2600,53,6],
 b:[330,1030,2360,44,6],d:[350,1750,2650,45,7],g:[365,1910,2240,48,6],
 p:[420,1130,2450,34,16],t:[440,2200,4600,32,16],k:[430,1920,2690,45,16]
};
const rate=22050;
const osc=(age,f,next,mix,n)=>triangle(Math.floor(65536*age*(f*n+(next-f)*mix)/(n*rate)));
const triangle=p=>Math.abs((p&65535)-32768)-16384;
export function speech(input){
  const {text,pitch,speed,seed}=checkVoice(input);
  const sequence=phones(text).split('').map(c=>[c,sounds[c],Math.round(rate*(sounds[c]?.[3]??(c===' '?72:164))/(10*speed))]);
  const frames=sequence.reduce((sum,[c,,n])=>sum+n+('bdgptk'.includes(c)?700:0),0);
  const wav=new Uint8Array(44+2*frames),dv=new DataView(wav.buffer);
  for(const [i,t] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])wav.set(new TextEncoder().encode(t),i);
  for(const [i,n] of [[4,wav.length-8],[16,16],[20,65537],[24,rate],[28,2*rate],[32,1048578],[40,frames*2]])dv.setUint32(i,n,true);
  let pos=44,rng=seed,age=0,prev=0;
  for(const [j,[c,sound,n]] of sequence.entries()){
    if(!sound){pos+=n*2;age=0;continue;}
    if('bdgptk'.includes(c))pos+=1400;
    const [a,b,d,,noise]=sound,period=Math.round(rate/(pitch+(j%5)*2));
    const next=sequence[j+1]?.[1]??sound;
    for(let i=0;i<n;i++){
      if(age>=period)age=0;
      const mix=Math.max(0,4*i-3*n);
      const vowel=(osc(age,a,next[0],mix,n)*5+osc(age,b,next[1],mix,n)*3+osc(age,d,next[2],mix,n)*2)*(period-age)/(period*7);
      rng=(Math.imul(rng,1664525)+1013904223)>>>0;
      const white=(rng>>>16)-32768;
      const hiss=(c==='s'||c==='t' ? white-prev : white+prev)*.19;
      const env=Math.min(1,i/100,(n-1-i)/120);
      dv.setInt16(pos,Math.trunc(env*((16-noise)*vowel+noise*hiss)/16),true);
      age++;pos+=2;prev=white;
    }
  }
  return wav;
}
