// SPDX-License-Identifier: Apache-2.0
import {createChipAudio,makeChipWave} from '../vendor/VANILLAJS/modules/chip-audio/index.js';

export const defaultMusic=()=>({seed:1977,bpm:128,style:'Pulse',adsr:[[0,3,10,2],[0,2,6,1],[0,2,3,1],[0,1,2,0]]});
export function checkMusic(m){
  if(!m||Object.keys(m).sort().join()!=='adsr,bpm,seed,style'||!Array.isArray(m.adsr)||m.adsr.length!==4||
     m.adsr.some(row=>!Array.isArray(row)||row.length!==4||row.some(v=>!Number.isInteger(v)||v<0||v>15))||!Number.isInteger(m.seed)||
     m.seed<0||m.seed>4294967295||!Number.isInteger(m.bpm)||m.bpm<80||m.bpm>180||
     !['Pulse','Drift','Rush'].includes(m.style))throw Error('Expected seed 0–4294967295, BPM 80–180 and Pulse, Drift or Rush');
  return Object.freeze({seed:m.seed,bpm:m.bpm,style:m.style,adsr:Object.freeze(m.adsr.map(row=>Object.freeze([...row])))});
}
// 32 steps per phrase, 8 phrases. Periods are fixed integers, C2 through A#4.
const periods=[1695,1600,1510,1425,1345,1270,1199,1132,1068,1008,951,898,848,800,755,713,673,635,599,566,534,504,476,449,424,400,378,356,336,317,300,283,267,252,238,224];
export function patterns(settings,count=8){
  if(!Number.isInteger(count)||count<1||count>8)throw Error('Expected 1–8 phrases');
  const {seed,bpm,style}=checkMusic(settings);
  let state=seed;
  const pick=n=>((state=(Math.imul(state,1664525)+1013904223)>>>0)>>>8)%n;
  const motif=Array.from({length:8},()=>[0,3,7,10,12][pick(5)]);
  const frames=Math.round(48000*480/bpm),soft=style==='Drift',fast=style==='Rush';
  return Array.from({length:count},(_,section)=>{
    const root=[0,8,3,10,0,8,5,7][section],rows=[];
    for(let s=0;s<32;s++){
      const beat=s%4===0,fill=section%2===1&&s>=28;
      const bass=s%4===0||(!soft&&s%8===6)?root+(s%8?7:0):null;
      const note=motif[(Math.floor(s/2)+(section%4===3?2:0))%8];
      const lead=(s%(soft?4:2)===0||(fast&&fill))?root+12+note:null;
      const drum=beat?(s%8?'snare':'kick'):fill&&s%2===0?'snare':null;
      const hat=(s%4===2||(fast&&s%2)||fill)?'hat':null;
      rows.push([bass,lead,drum,hat]);
    }
    return {frames,rows};
  });
}
export function soundtrack(settings){
  const phrases=patterns(settings),soft=settings.style==='Drift';
  const bass=makeChipWave({wave:'triangle'}),lead=makeChipWave({wave:soft?'triangle':'square',duty:88});
  const noise=makeChipWave({wave:'noise',frames:1024,seed:settings.seed});
  const kick=makeChipWave({wave:'triangle',frames:64});
  const wav=new Uint8Array(44+4*phrases[0].frames*phrases.length);
  const littleEndian=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
  let offset=44;
  for(const {rows,frames} of phrases){
    const events=[];
    rows.forEach((row,s)=>row.forEach((note,channel)=>{
      if(note===null)return;
      const start=Math.floor(s*frames/32);
      const duration=Math.floor((s+1)*frames/32)-start;
      const drum=note==='kick',hat=note==='hat';
      const sample=[bass,lead,drum?kick:noise,noise][channel];
      const period=typeof note==='number'?periods[note]:drum?934:hat?130:282;
      const [attack,decay,sustain,release]=settings.adsr[channel];
      events.push({id:events.length+1,channel,start,duration,period,sample,loop:true,
        gate:Math.floor(duration*(hat ? .12 : channel===2 ? .36 : .68)),
        volume:[48,soft?28:19,drum?48:18,10][channel],attack,decay,sustain,release});
    }));
    const audio=createChipAudio({frames,events,filter:soft?'led-approx':'off'});
    // Keep the first RIFF header. Copy the remaining PCM directly where possible.
    if(offset===44)wav.set(audio.wav());
    else if(littleEndian)wav.set(new Uint8Array(audio.renderAll().buffer),offset);
    else wav.set(audio.wav().subarray(44),offset);
    offset+=frames*4;
  }
  const header=new DataView(wav.buffer);
  header.setUint32(4,wav.length-8,true);header.setUint32(40,wav.length-44,true);
  return wav;
}
