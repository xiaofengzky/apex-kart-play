import {clamp,mix} from './track.js'
export const skies=['晴朗','阴天','持续降雨','阵雨转晴'],lights=['白昼','黄昏','夜场']
export function conditions(weather=0,light=0){
 const rain=weather>=2
 return {weather,light,time:0,rain:rain?.88:0,water:rain?.56:0,cloud:rain?1:weather?.78:0,
  wash:0,marbles:0,dryPass:0,roadTemp:(rain?22:weather?27:36)-light*4,wet:0,rubber:0,dirty:0,puddle:0}
}
export function evolve(e,dt){
 e.time+=dt
 let storm=e.weather===3?clamp((48-e.time)/16,0,1):e.weather===2?1:0
 e.rain=storm*(.76+.15*Math.cos(.12*e.time))
 e.wash+=dt*e.rain
 e.cloud=e.weather===1?.78:Math.max(storm,e.weather===3?clamp((95-e.time)/52,0,1):0)
 e.roadTemp+=(36-4*e.light-14*e.cloud-2*e.water-e.roadTemp)*dt*.026
 e.water=clamp(e.water+dt*(e.rain*.036*(1-e.water)-(.0038+e.roadTemp*.00011)*(1-.78*e.rain)),0,1)
}
export const lineAt=(t,i)=>{let p=t.at(i);return clamp(48*(p.k*.8-t.at(i+21).k*.5-t.at(i-20).k*.5),-p.w*.63,p.w*.63)}
export function filmAt(e,dist){
 const channel=Math.exp(-dist*dist*.52)
 return clamp(e.water-(1-e.rain)*channel*Math.min(.36,e.water*.84),0,1)
}
export function surface(t,k,road,dt){
 let e=k.env
 evolve(e,dt)
 const line=road.line??0,delta=k.off-line,frac=Math.abs(k.off)/road.w
 const m=t.marks,idx=road.i
 let deposited=0
 e.marbles=e.dryPass=0
 if(m){
  // Extra channels after the original two are debris, water displaced
  // by passing tyres and cumulative rain at last contact. Lazy wash-off
  // avoids sweeping the track at 200 Hz and keeps rewind snapshots exact.
  const n=t.n,live=m.length>=5*n&&n>0
  if(live){
   const rain=Math.max(0,e.wash-m[4*n+idx])
   m[2*idx]*=Math.exp(-rain*.009)
   m[2*n+idx]*=Math.exp(-rain*.024)
   m[3*n+idx]*=Math.exp(-rain*.32)
   m[4*n+idx]=e.wash
  }
  if(Math.abs(k.u)>1&&frac<.99){
   const gain=dt*Math.min(30,Math.abs(k.u))*(.022+.13*k.slip)*(1-e.water)/t.ds
   const old=m[idx*2],total=old+gain
   m[idx*2+1]=mix(m[idx*2+1],k.off,gain/(total||1))
   m[idx*2]=Math.min(1,total)
   if(live){
    const passage=dt*Math.min(30,Math.abs(k.u))/t.ds
    const corner=clamp(Math.abs(road.k||0)*18,0,1)
    m[2*n+idx]=Math.min(1,m[2*n+idx]+gain*corner*(.52+1.4*k.slip))
    m[3*n+idx]=Math.min(1,m[3*n+idx]+passage*.18*clamp(e.water*8,0,1))
   }
  }
  const lineWeight=Math.exp(-((k.off-m[idx*2+1])**2)*.67)
  deposited=m[idx*2]*lineWeight
  if(live){
   const outside=-Math.sign(road.k)*road.w*.82
   e.marbles=m[2*n+idx]*Math.exp(-((k.off-outside)**2)*.95)
   e.dryPass=m[3*n+idx]*lineWeight
  }
 }
 e.rubber=clamp(.28*Math.exp(-delta*delta*.34)+deposited,0,1)
 e.dirty=clamp(e.marbles*.72+(Math.abs(delta)-2.1)*.20+Math.max(0,frac-.78)*1.6,0,1)
 e.puddle=clamp((e.water-.27)*2.2,0,1)*road.pool*clamp((frac-.40)*2,0,1)
 e.wet=clamp(filmAt(e,delta)-(deposited*.09+e.dryPass*.24)*(1-e.rain)+e.puddle*.35,0,1)
 return 1+.042*e.rubber-.077*e.dirty-.395*e.wet-.09*e.rubber*e.wet-.16*e.puddle*clamp(k.u/22,0,1)
}
