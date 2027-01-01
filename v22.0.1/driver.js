import {clamp} from './track.js'
import {axisGain,steeringLock} from './steering.js'

// A held key moves a virtual steering wheel. Time to lock depends on
// speed for digital input only. Full mechanical travel is always available.
export function keyWheel(position,key,speed,dt,race=false){
 const opposite=key*position<0
 if(race){
  // Small taps stay fine. Releasing the key unwinds progressively, while
  // deliberately reversing direction crosses centre without a dead tick.
  const a=Math.abs(position),fast=clamp((Math.abs(speed)-5)/20,0,1)
  if(!key)return Math.sign(position)*Math.max(0,a-dt*(3.6+4.6*a))
  if(opposite){
   const crossing=a/13
   if(crossing>=dt)return position+key*13*dt
   dt-=crossing;position=0
  }
  return clamp(position+key*dt*(1.86-.85*fast+1.85*Math.abs(position)),-1,1)
 }
 if(!key||opposite){
  const rate=opposite?10:6.8
  return Math.sign(position)*Math.max(0,Math.abs(position)-dt*rate)
 }
 const fast=clamp((Math.abs(speed)-6)/16,0,1)
 return clamp(position+dt*key*(2.30-fast*1.03+Math.abs(position)*.9),-1,1)
}
export function thumbWheel(x,anchor,width){
 const delta=(x-anchor)/Math.max(36,width*.42)
 return Math.sign(delta)*clamp((Math.abs(delta)-.014)/.986,0,1)
}
export function demand(x,sensitivity=100,precision=true){
 const u=axisGain(clamp(x,-1,1),sensitivity)
 if(precision===2)return u*(.27+.73*Math.abs(u)**1.4)
 return precision?u*(.30+.70*Math.abs(u)**1.55):u
}
// Phone values are already curved by tiltDemand.
export function phoneDemand(x,precision=true){
 if(precision===2)return x*(.62+.38*Math.abs(x))
 return precision?x*(.68+.32*Math.abs(x)):x
}
export function actuate(k,input,assist,dt){
 const desired=clamp(input.steer,-1,1)*steeringLock(k.u,k.spec,1)
 const returning=k.steer*(desired-k.steer)<0
 const slew=returning ? 5.8 : input.tilt ? 4.1 : 3.65
 const tau=returning ? .020 : input.tilt ? .029 : input.digital ? .027 : .038
 k.steer+=clamp((desired-k.steer)*(1-Math.exp(-dt/tau)),-slew*dt,slew*dt)
 if(!desired&&Math.abs(k.steer)<.0002)k.steer=0
 const brake=clamp(input.brake,0,1),throttle=clamp(input.gas,0,1)
 const rise=assist && input.digital ? .125 : k.spec.throttleTime||.08
 k.gas+=(throttle-k.gas)*(1-Math.exp(-dt/(throttle<k.gas ? .038 : rise)))
 const apply=assist&&input.digital ? .087 : k.real?.033:.051
 const release=k.real?.017:.029
 k.brake+=(brake-k.brake)*(1-Math.exp(-dt/(brake<k.brake?release:apply)))
 // Only request reverse on a fresh brake press at rest.
 if(brake<.12){k.revArmed=Math.abs(k.u)<.38;k.revTime=0}
 if(k.u>.45)k.revArmed=false
 k.revTime=k.revArmed&&brake>.68&&throttle<.05?k.revTime+dt:0
}
export function ratio(k){
 return k.spec.ratio*(k.spec.gears?.[k.gear-1]??1)
}
export function gearbox(k,input,dt){
 const a=k.spec
 if(!a.gears)return a.ratio
 k.shiftCut=Math.max(0,k.shiftCut-dt)
 k.shiftWait=Math.max(0,k.shiftWait-dt)
 const rpmAt=gear=>Math.abs(k.rim)/a.rad*a.ratio*a.gears[gear-1]*9.5493
 const now=rpmAt(k.gear)
 let request=Math.sign(input.shift||0)
 if(!request&&!input.manual){
  if(now>a.red*.948&&k.gas>.32&&k.brake<.1)request=1
  else if(now<(k.brake>.1?9050:8200)&&k.gear>1&&rpmAt(k.gear-1)<a.red*.92)request=-1
 }
 const next=k.gear+request
 const safe=next>0&&next<=a.gears.length&&rpmAt(next)<a.red*(k.real&&request<0?.992:1.015)
 if(k.real&&request<0&&!safe&&next>0)k.shiftBlocked=.55
 if(request&&k.shiftWait<=0&&safe){
  if(k.real)k.shiftKick=request*clamp(Math.abs(rpmAt(next)-k.rpm)/2400,0,1)
  k.gear=next;k.shiftCut=request>0 ? .065 : .052;k.shiftWait=.155
  if(request<0)k.rpm=Math.max(k.rpm,rpmAt(next)*.96)
 }
 return ratio(k)
}
