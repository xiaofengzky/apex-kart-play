import {prepare} from './contact.js'
import {circuit} from './circuits.js'
// Demonstrations use exactly the live solver. The local driver tracks the
// centreline, limiting entry speed from the curvature in its lookahead window.
import {buildTrack,clamp,angle} from './track.js'
import {steeringLock} from './steering.js'
import {advance,step} from './physics.js'
import {Runs} from './runs.js'
import {grid} from './session.js'
export function driveLine(t,k,factor=1,assist=true,early=0,offset=0,cap=33){
 const U=k.u,a=k.spec
 let l=3+.35*U,aim=t.at(k.i+Math.round(l/t.ds))
 let err=angle(Math.atan2(aim.z+offset*aim.c-k.z,aim.x-offset*aim.d-k.x)-k.h)
 let limit=steeringLock(U,a,1-.40*k.env.wet)
 let steer=clamp((2.4*err*a.L/l+.042*err+.035*k.w)/limit,-1,1)
 let target=cap,margin=2+early
 for(let j=0;j<153;j+=3){
  let q=t.at(k.i+j),speed2=.62*factor*a.mu*9.81/(.00001+Math.abs(q.k))
  target=Math.min(target,Math.sqrt(speed2+Math.max(0,j*t.ds-margin)*5.9*factor))
 }
 return {gas:clamp((target-U)*1.7,0,1),brake:clamp((U-target)*.52,0,1),steer}
}
export function* reference(layout,model,t=circuit(layout),simulation=1,engineCC){
 const k=grid(t,{mode:1,simulation,model,light:0,weather:0},{engineCC})
 const run=new Runs('sim',t.length,{setItem(){},getItem(){}})
 run.start(k);t.marks=new Float32Array(t.n*5)
 for(let tick=0;tick<300/step;tick++){
  const early=k.laps===1&&k.s>t.length*.4&&k.s<t.length*.59?4:0
  const action=advance(t,k,driveLine(t,k,1,true,early))
  run.sample(k,action)
  if(k.laps===2)break
  if(tick%600===0)yield
 }
 return run.history.map((v,i)=>({...v,demo:true,stamp:-i-1}))
}
export async function makeSamples(layout,model,simulation=1,engineCC){
 const t=circuit(layout)
 await prepare(t)
 const gen=reference(layout,model,t,simulation,engineCC)
 let r
 do{r=gen.next();if(!r.done)await new Promise(done=>setTimeout(done,0))}while(!r.done)
 return r.value
}
