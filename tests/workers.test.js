// SPDX-License-Identifier: Apache-2.0
import {test,expect} from 'bun:test';
import {Lane} from '../src/lane.js';
import {execute} from '../src/tasks.js';
import {starter} from '../src/starter.js';
import {edit,describe,hash} from '../src/project.js';
import {patterns} from '../src/music.js';

function harness(){
  const sent=[],workers=[];
  const lane=new Lane('test',undefined,()=>{
    const w={
      postMessage:m=>sent.push(m),
      terminate(){this.closed=true;},
      reply(data){this.onmessage({data});}
    };
    workers.push(w);return w;
  });
  return {sent,workers,lane};
}

test('a burst keeps one running survey and only the latest waiting revision',async()=>{
  const {sent,workers,lane}=harness();
  const requests=Array.from({length:1000},(_,i)=>lane.run('survey',i));
  expect(sent.length).toBe(1);
  expect(lane.waiting.size).toBe(1);
  workers[0].reply({id:sent[0].id,result:'first'});
  expect(sent[1].input).toBe(999);
  workers[0].reply({id:sent[1].id,result:'last'});
  expect((await Promise.all(requests)).filter(Boolean)).toEqual(['first','last']);
  expect(workers.length).toBe(1);
  lane.close();
  expect(workers[0].closed).toBe(true);
});

test('stop discards late preview replies but preserves an explicit export',async()=>{
  const {sent,workers,lane}=harness();
  const preview=lane.run('music',{},'preview'),download=lane.run('music',{},'wav');
  lane.cancel('preview');
  expect(await preview).toBeUndefined();
  expect(workers[0].closed).toBe(true);
  workers[0].reply({id:sent[0].id,result:'late'});
  workers[1].reply({id:sent[1].id,result:'saved'});
  expect(await download).toBe('saved');
  const bad=lane.run('voice',{}),queued=lane.run('music',{});
  workers[1].reply({id:sent[2].id,error:'Invalid voice'});
  await expect(bad).rejects.toThrow('Invalid voice');
  lane.close();
  expect(await queued).toBeUndefined();
});

test('worker startup failure uses the same local jobs and keeps validation',async()=>{
  const {workers,lane}=harness(),p=starter();
  const survey=lane.run('survey',p.scene);
  workers[0].onerror({preventDefault(){}});
  expect((await survey).distance).toBe(describe(p).distance);
  expect(lane.local).toBe(true);
  expect(await hash(await lane.run('voice',p.voice))).toBe('b7cbcda5187511ceaeff30adf701ed6867a176151296ad3323d5670545d3339b');
  await expect(lane.run('voice',{})).rejects.toThrow();
  await expect(execute('other',{})).rejects.toThrow('Unknown studio task');
  lane.close();
});

test('non-geometric edits reuse the scene and a preview generates one exact phrase',()=>{
  const p=starter(),next=edit(p,[{op:'music',settings:{...p.music,bpm:90}},{op:'events',rows:[]}]);
  expect(next.scene).toBe(p.scene);
  expect(p.events.length).toBe(7);
  expect(patterns(next.music,1)).toEqual(patterns(next.music).slice(0,1));
  expect(()=>patterns(p.music,99)).toThrow();
  expect(edit(p,[{op:'remove',id:'entry'}]).scene.instances.length).toBe(19);
  expect(p.scene.instances.length).toBe(20);
});
