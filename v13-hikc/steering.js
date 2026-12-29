import {clamp} from './track.js'
// The gravity vector is continuous through the device orientation Euler wrap.
export function screenLean(beta,gamma,dir){
 const r=Math.PI/180,b=beta*r,g=gamma*r,d=dir*r
 const x=Math.sin(g)*Math.cos(b)*Math.cos(d)+Math.sin(b)*Math.sin(d)
 return Math.asin(clamp(x,-1,1))/r
}
export function tiltDemand(degrees,sensitivity=100,dead=3,full=40){
 const x=clamp((Math.abs(degrees)-dead)/(full-dead),0,1)
 if(!x)return 0
 // Sensitivity changes the centre response. Keep end travel available.
 const gain=clamp(sensitivity/100,.4,1.5)
 const v=x*(.36+.64*x)
 return Math.sign(degrees)*v*gain/(1+v*(gain-1))
}
export class LeanFilter{
 constructor(){this.reset()}
 reset(){
  this.zero=null;this.deg=0;this.angle=null;this.last=-Infinity
  this.samples=[];this.start=[];this.since=0
 }
 push(value,angle,now){
  if(!Number.isFinite(value)||!Number.isFinite(now))return
  if(this.angle!==angle||now-this.last>1200)this.reset()
  const dt=Math.max(0,Math.min(65,now-this.last))
  this.angle=angle;this.last=now
  this.samples.push(value);if(this.samples.length>3)this.samples.shift()
  const s=this.samples,med=s.length<3?value:s[0]+s[1]+s[2]-Math.min(...s)-Math.max(...s)
  if(this.zero==null){
   if(!this.start.length||Math.abs(med-this.start[0])>2.1){this.since=now;this.start=[]}
   this.start.push(med)
   if(now-this.since>=210&&this.start.length>=4)this.zero=this.start.reduce((n,v)=>n+v,0)/this.start.length
   return
  }
  const target=med-this.zero
  const tau=Math.abs(target)<Math.abs(this.deg)||target*this.deg<0?19:Math.abs(target-this.deg)>6?27:42
  this.deg+=clamp((target-this.deg)*(1-Math.exp(-dt/tau)),-.52*dt,.52*dt)
 }
 read(now,opts){
  if(this.zero==null||now-this.last>450)return 0
  return tiltDemand(this.deg,opts.sensitivity,opts.tiltDead,opts.tiltFull)*clamp((450-(now-this.last))/200,0,1)
 }
}
// Screen angle is a control axis, not a mechanical wheel angle. In pro mode
// keep all of the chassis physics unassisted. Only rescale the phone's throw.
export function tiltLock(speed,a,pavement){
 const grip=clamp(pavement,.55,1.05)
 return clamp(.012+1.38*a.mu*9.81*a.L*grip/(8+speed*speed),.032,.5)
}
