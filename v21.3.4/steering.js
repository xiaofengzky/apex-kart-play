import {clamp} from './track.js'
export const tiltDefaults={tiltDead:.75,tiltFull:34,sensitivity:100}
export function upgradeTilt(opts){
 // Replace V13's factory settings once. Keep independently adjusted values.
 if(opts.steeringVersion!==14){
  if(opts.tiltDead===3)opts.tiltDead=tiltDefaults.tiltDead
  if(opts.tiltFull===40)opts.tiltFull=tiltDefaults.tiltFull
  opts.steeringVersion=14
 }
 for(const [key,lo,hi] of [['tiltDead',0,7],['tiltFull',22,60],['sensitivity',40,150]]){
  opts[key]=Number.isFinite(opts[key])?clamp(opts[key],lo,hi):tiltDefaults[key]
 }
 return opts
}
// Resolve gravity in screen coordinates. The signal stays continuous through
// the Euler angle wrap, with opposite axes for left and right landscape.
export function screenLean(beta,gamma,dir){
 const r=Math.PI/180,b=beta*r,g=gamma*r,d=dir*r
 const x=Math.sin(g)*Math.cos(b)*Math.cos(d)+Math.sin(b)*Math.sin(d)
 return Math.asin(clamp(x,-1,1))/r
}
// At rest the normalized acceleration including gravity is
// (-sin(gamma) cos(beta), sin(beta), cos(gamma) cos(beta)).
export function motionLean(gravity,dir){
 if(!gravity)return NaN
 const {x,y,z}=gravity
 if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z))return NaN
 const g=Math.hypot(x,y,z)
 if(g<6||g>14)return NaN // Ignore free fall, zero-filled events and sharp jolts.
 const r=Math.PI/180,d=dir*r
 return Math.asin(clamp((y*Math.sin(d)-x*Math.cos(d))/g,-1,1))/r
}
export function axisGain(x,sensitivity=100){
 const gain=clamp(sensitivity/100,.4,1.5)
 return x*gain/(1+Math.abs(x)*(gain-1))
}
export function tiltDemand(degrees,sensitivity=100,dead=tiltDefaults.tiltDead,full=tiltDefaults.tiltFull){
 const x=clamp((Math.abs(degrees)-dead)/(full-dead),0,1)
 if(!x)return 0
 // Progressive centre response keeps small hand corrections gentle even
 // though the mechanical rack is now fully available at every speed.
 const u=axisGain(x,sensitivity)
 return Math.sign(degrees)*u*(.53+.47*u)
}
export class LeanFilter{
 constructor(){this.reset()}
 reset(){
  this.noise=0;this.zero=null;this.deg=0;this.angle=null;this.last=-Infinity
  this.samples=[];this.start=[];this.since=0;this.history=[]
 }
 push(value,angle,now,adaptive=false){
  if(!Number.isFinite(value)||!Number.isFinite(now)||now<this.last)return
  if(this.angle!==angle)this.reset()
  if(now-this.last>450){
   // A quiet sensor is not a new neutral position. Forget only its motion.
   this.deg=0;this.samples=[];this.start=[];this.history=[]
  }
  const dt=Math.max(0,Math.min(48,now-this.last))
  this.angle=angle;this.last=now
  this.samples.push(value);if(this.samples.length>3)this.samples.shift()
  const s=this.samples,med=s.length<3?value:s[0]+s[1]+s[2]-Math.min(...s)-Math.max(...s)
  if(this.zero==null){
   if(!this.start.length||Math.abs(med-this.start[0])>1.5){this.since=now;this.start=[]}
   this.start.push(med)
   if(now-this.since>=190&&this.start.length>=4)this.zero=this.start.reduce((n,v)=>n+v,0)/this.start.length
   return
  }
  const target=med-this.zero
  const unwinding=Math.abs(target)<Math.abs(this.deg)||target*this.deg<0
  let tau=unwinding?14:Math.abs(target)<1.3?32:22
  if(adaptive){
   const change=Math.abs(target-this.deg)
   if(change<1.6)this.noise+=.09*(Math.abs(value-med)-this.noise)
   const fast=clamp((change-1.6)/6,0,1)
   tau=(tau+clamp(this.noise*21,0,13))*(1-fast)+(unwinding?7:12)*fast
  }
  this.deg+=clamp((target-this.deg)*(1-Math.exp(-dt/tau)),-.44*dt,.44*dt)
  // Keep the actual event times. A slow video frame may contain several
  // lean changes, each of which belongs to a different physics step.
  this.history.push({time:now,deg:this.deg})
  if(this.history.length>96)this.history.shift()
 }
 read(now,opts){
  if(this.zero==null||now-this.last>=450)return 0
  let i=this.history.length-1
  while(i>=0&&this.history[i].time>now)i--
  if(i<0)return 0
  const sample=this.history[i]
  return tiltDemand(sample.deg,opts.sensitivity,opts.tiltDead,opts.tiltFull)*clamp((450-(now-sample.time))/200,0,1)
 }
}
// Fixed steering rack, independent of speed, weather, tyre temperature
// and assist mode. Inputs still use the configurable tilt calibration.
export function steeringLock(_speed,a,_pavement){
 return a.rackLock??.50
}
