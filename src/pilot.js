// SPDX-License-Identifier: Apache-2.0
import {SignalMission,verifyRun,surveyScene} from '../vendor/FPSJS/modules/sdk/index.js';

// This pilot has the same tick inputs as a player. Path corners are hints.
// A stall is evidence about this pilot, not proof that a level is impossible.
export function playtest(scene){
  const mission=new SignalMission(scene);
  const step=command=>{
    if(mission.phase!=='running')throw Error('Pilot ended early: '+mission.phase);
    mission.step(command);
  };
  for(const leg of surveyScene(scene).legs){
    for(const target of leg.path.slice(1)){
      let best=Infinity,stalled=0;
      while(true){
        const {position:[x,z],yaw}=mission.state,dx=target[0]-x,dz=target[1]-z;
        const distance=Math.hypot(dx,dz);
        if(distance<.05)break;
        if(distance<best-.001){best=distance;stalled=0;}
        else if(++stalled>=120)throw Error('Pilot stalled towards '+leg.to+' at '+[x,z]);
        const a=Math.atan2(-dx,-dz)-yaw,d=Math.atan2(Math.sin(a),Math.cos(a));
        step([0,Math.abs(d)<.45?1:0,Math.max(-127,Math.min(127,Math.round(d/.004))),0,0]);
      }
    }
    step([0,0,0,0,1]);
  }
  const replay=mission.save(),result=verifyRun(replay);
  if(result.phase!=='extracted')throw Error('Pilot could not extract');
  return {replay,result};
}
