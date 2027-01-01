import {angle,mix,clamp} from './track.js'
const rounded=x=>Math.round(1000*x)/1000
export const point=(k,t=k.clock,s=k.trackDist)=>[rounded(t),rounded(k.x),rounded(k.z),rounded(k.h),rounded(s),k.i,rounded(Math.hypot(k.u,k.v)*3.6),
 ...[k.gas,k.brake,k.steer,k.ay/9.81,k.ax/9.81,k.rpm,k.w,k.u,k.v,k.spin,k.engine,k.slip,k.env?.time,k.env?.rain,k.env?.water,k.env?.roadTemp,k.env?.cloud,k.env?.wet,...(k.loads||[0,0,0,0]),+k.onKerb,+k.grass,+k.locked,k.impact,k.gear,k.floor,k.bank,k.pitch,k.frontSpin,
 // V20 channels append to the original replay format, starting at 38.
 k.brakeTemp,k.clutchSlip,k.frontScrub*100,k.rearScrub*100,k.tyres[2].gap*1000,k.tyres[3].gap*1000,
 k.brace,k.twist,k.shock,k.landing,...k.tyres.map(w=>w.travel),
 ...k.tyres.map(w=>w.film*100),...k.tyres.map(w=>w.temp),...k.tyres.map(w=>w.pressure),k.fade,k.rim,
 // V21 starts at 66. Older recordings retain their original column offsets.
 k.fuel,k.clutchTemp,k.tuck,k.bounce,k.bodyX,k.bodyY,k.shiftKick,k.flatPulse,k.bind,
 ...k.tyres.map(w=>w.airTemp),...k.tyres.map(w=>w.core),...k.tyres.map(w=>w.flat),...k.tyres.map(w=>w.area),k.debris].map(v=>rounded(v||0))]
// One record per layout and engine group. No telemetry leaves the device.
export class Runs{
 constructor(key,length,storage){
  this.key=key
  this.length=length
  this.storage=storage
  try{
   let pb=JSON.parse(storage?.getItem(key))
   if(pb?.points?.length>3&&pb.points.at(-1)[4]===rounded(length)&&pb.time>0)this.pb=pb
  }catch{}
  this.indexDistances()
  this.history=[]
  this.points=[]
  this.splits=[]
  this.stored=true
 }
 // Replay every sample in time order, but compare only first arrivals by distance.
 // A spin or short reversal can otherwise break the binary search for a time gap.
 indexDistances(){
  const samples=(this.reference||this.pb)?.points
  if(!samples){this.byDistance=null;return}
  const forward=[]
  for(const p of samples)if(!forward.length||p[4]>forward.at(-1)[4])forward.push(p)
  this.byDistance=forward
 }
 start(k){
  this.points=[point(k,0,0)]
  this.splits=[]
  this.cursor=0
  this.topSpeed=Math.hypot(k.u,k.v)*3.6
  this.cut=false
 }
 sample(k,action){
  if(!this.points.length)this.start(k)
  if(k.bad||action==='clean')this.cut=true
  if(action==='split')this.splits.push(k.split)
  if(action==='lap'||action==='clean'){
   let record=action==='lap'&&!this.cut
   let best=false
   if(record){
    this.points.push(point(k,k.last,this.length))
    const lap={assist:k.assist??1,time:k.last,segments:[this.splits[0],this.splits[1]-this.splits[0],k.last-this.splits[1]],speed:this.topSpeed,setup:{...k.spec.setup}}
    Object.assign(lap,{real:k.real,points:this.points,stamp:Date.now(),weather:k.env?.weather,light:k.env?.light})
    this.history.unshift(lap);this.history.length=Math.min(this.history.length,30)
    if(!this.pb||k.last<this.pb.time){
     this.pb={...lap,points:this.points}
     this.indexDistances()
     this.stored=true
     best=true
     try{this.storage.setItem(this.key,JSON.stringify(this.pb))}catch{this.stored=false}
    }
   }
   this.start(k)
   return best
  }
  if(!k.started||this.cut)return false
  this.topSpeed=Math.max(this.topSpeed,Math.hypot(k.u,k.v)*3.6)
  if(k.clock-this.points.at(-1)[0]>=.049){
   if(this.points.length>=15000)this.points=this.points.filter((_,i)=>!(i%2))
   this.points.push(point(k))
  }
  return false
 }
 ghost(k){
  let chosen=this.reference||this.pb,p=chosen?.points
  if(!p||k.clock>chosen.time||this.cut||!k.started)return null
  if(this.cursor>p.length-2||p[this.cursor][0]>k.clock)this.cursor=0
  while(this.cursor<p.length-2&&p[this.cursor+1][0]<k.clock)this.cursor++
  const a=p[this.cursor],b=p[this.cursor+1],f=clamp((k.clock-a[0])/(b[0]-a[0]||.05),0,1)
  return {x:mix(a[1],b[1],f),z:mix(a[2],b[2],f),h:a[3]+angle(b[3]-a[3])*f,i:f<.5?a[5]:b[5],dist:mix(a[4],b[4],f)}
 }
 delta(k){
  let p=this.byDistance
  if(!p||p.length<2||!k.started||k.bad||k.trackDist<2)return null
  let l=0,h=p.length-1
  while(h-l>1){const m=(l+h)>>1;if(p[m][4]<k.trackDist)l=m;else h=m}
  const a=p[l],b=p[h],f=clamp((k.trackDist-a[4])/(b[4]-a[4]||1),0,1)
  return k.clock-mix(a[0],b[0],f)
 }
}
