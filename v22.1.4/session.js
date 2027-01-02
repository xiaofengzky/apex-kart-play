import {kartKey} from './dynamics.js'
import {ratio} from './driver.js'
import {clamp,angle,mix,mod} from './track.js'
import {reset,step} from './physics.js'
import {conditions} from './conditions.js'
import {point} from './runs.js'
export const labels=['静止发车','飞行圈','单弯练习']
export function grid(track,opts,cfg){
 const mode=opts.mode,corner=track.turns[opts.corner]??0
 const offset=mode===2?Math.min(42,track.length*.21):Math.min(62,track.length*.25)
 const bay=track.id==='hanjiang'
 // Line up on the marked grid. The first beam crossing starts the clock.
 let i=mode===0?(bay?mod(-Math.round(12/track.ds),track.n):0):mod((mode===2?corner:0)-Math.round(offset/track.ds),track.n)
 if(opts.model===0&&opts.rentalCC!=null)cfg={...cfg,engineCC:opts.rentalCC}
 if(opts.model===2&&opts.engineCC!=null)cfg={...cfg,engineCC:opts.engineCC}
 const k=reset(track,opts.model,i,cfg,opts.simulation!==0)
 k.env=conditions(opts.weather,opts.light)
 if(bay){
  k.floor=track.at(i).y;k.pitch=track.at(i).grade
  if(!mode)k.bad=false
 }
 if(mode){
  let vmax=k.model?19:14
  for(let j=0;j<75;j++){
   let p=track.at(i+j)
   vmax=Math.min(vmax,Math.sqrt((opts.weather>=2?4.7:7.1)/(.00001+Math.abs(p.k))+Math.max(0,j*track.ds-6)*4.5))
  }
  k.rim=k.u=vmax
  while(k.spec.gears&&k.gear<6&&k.u/k.spec.rad*ratio(k)*9.5493>k.spec.red*.86)k.gear++
  k.rpm=Math.max(k.spec.idle,k.u/k.spec.rad*ratio(k)*9.5493)
  k.engine=68
  for(let t of k.tyres)t.airTemp=t.core=t.temp=t.optimal-9
  k.started=true
 }
 if(mode===2){
  k.bad=false
  k.drill={total:Math.round(offset/track.ds)*track.ds+Math.min(36,track.length*.19),corner,elapsed:0,distance:0,invalid:false}
 }
 k.outlap=mode===1||(bay&&mode===0)
 return k
}
export function drillTick(k,d,old,action){
 if(!d)return false
 // Use a separate stopwatch even if the chosen corner straddles the finish.
 d.elapsed+=step
 // Projected station can be slightly negative at index zero. Use the
 // signed wrap here so the first split through the gate cannot add a lap.
 const dx=action==='clean'||action==='lap'
  ?mod(k.s-old.s+old.length/2,old.length)-old.length/2
  :k.trackDist-old.dist
 d.distance+=dx
 if(k.bad||action==='wall'||action==='out')d.invalid=true
 if(d.distance<d.total)return false
 d.elapsed-=step*clamp((d.distance-d.total)/(dx||1),0,1)
 return true
}
export function boxCopy(k){
 return {...k,spec:{...k.spec},loads:k.loads.slice(),tyres:k.tyres.map(z=>({...z})),env:{...k.env},drill:k.drill?{...k.drill}:null}
}
// 10 Hz ring, bounded independently of the session duration.
export class Drive{
 constructor(k,t,opts){
  this.key=[t.code??opts.layout,kartKey(k.model,k.spec.engineCC)].join('.')
  this.track=t
  this.tape=[point(k,0,0)]
  this.ring=[];this.stamp=Date.now();this.meta={real:k.real,setup:k.spec.setup,weather:opts.weather,light:opts.light,mode:opts.mode,corner:opts.corner}
  this.saveState(k)
 }
 saveState(k){
  this.ring.push({k:boxCopy(k),length:this.tape.length,marks:this.track.marks?.slice()})
  if(this.ring.length>51)this.ring.shift()
 }
 record(k,action){
  const t=k.env.time
  if(t-this.tape.at(-1)[0]>=.049||action==='lap'||action==='clean'){
   this.tape.push(point(k,t,k.s))
   if(t-this.ring.at(-1).k.env.time>=.099)this.saveState(k)
  }
 }
 rewind(k){
  if(!this.ring.length||k.env.time<.25)return null
  const first=this.ring[0]
  const result=boxCopy(first.k)
  this.tape.length=first.length
  if(first.marks)this.track.marks.set(first.marks)
  result.bad=true
  if(result.drill)result.drill.invalid=true
  result.laps=k.laps;result.last=k.last
  result.outlap=false
  this.ring=[];this.saveState(result)
  return result
 }
 snapshot(k){
  let pts=this.tape.slice()
  if(k.env.time>pts.at(-1)[0]+.001)pts.push(point(k,k.env.time,k.s))
  return {...this.meta,time:pts.at(-1)[0],points:pts,session:true,stamp:this.stamp,laps:k.laps,key:this.key}
 }
}
// Race recordings never enter Runs or the practice PB/ghost archive.
export const raceArchive='g21-race-review.blue'
export class RaceCapture{
 constructor(race,t,opts){
  const k=race.player.k
  this.t=t;this.stamp=Date.now();this.raceId=globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2);this.tape=[point(k,0,k.s)]
  this.meta={race:true,raceId:this.raceId,raceModel:k.model,raceName:k.spec.name,raceDriver:opts.driver,
   real:k.real,setup:{...k.spec.setup},weather:opts.weather,light:opts.light,assist:opts.assist,session:true}
  this.lap=0;this.gate=null;this.points=[];this.validLaps=[];this.rows=[];this.lastValid=k.laps
 }
 sample(race){
  const car=race.player,k=car.k,now=Math.max(0,race.time)
  if(race.time<=0)return
  const crossing=car.lastGate!==this.gate
  if(now-this.tape.at(-1)[0]>=.049||crossing)this.tape.push(point(k,now,k.s))
  if(crossing&&car.lastGate!==null){
   if(this.gate!==null&&car.lap>this.lap){
    const time=car.lastGate-this.gate,valid=k.laps>this.lastValid
    this.rows.push({lap:car.lap,time,valid})
    if(valid&&this.points.length>3){
     this.points.push(point(k,time,this.t.length))
     this.validLaps.push({...this.meta,session:false,raceLap:car.lap,stamp:this.stamp+car.lap,time,
       segments:[],points:this.points,speed:Math.max(...this.points.map(p=>p[6]))})
    }
   }
   this.gate=car.lastGate;this.lap=car.lap;this.lastValid=k.laps;this.points=[point(k,0,0)]
  }
  if(this.gate!==null&&!car.finish&&k.clock-this.points.at(-1)[0]>=.049)this.points.push(point(k,k.clock,k.trackDist))
 }
 snapshot(race){
  const car=race.player,k=car.k,time=race.time,points=this.tape.slice()
  if(time>points.at(-1)[0]+.001)points.push(point(k,time,k.s))
  return {...this.meta,stamp:this.stamp,time:points.at(-1)[0],points,completed:!!car.finish,
   laps:car.lap,position:race.position,best:car.best,validLaps:this.validLaps.slice(),rows:this.rows.slice()}
 }
}
export function replayPose(t,model,record){
 const k=reset(t,model,0,record.setup,record.real===true),p=record.points
 k.env=conditions(record.weather,record.light)
 return time=>{
  let l=0,h=p.length-1
  while(h-l>1){let m=(l+h)>>1;if(p[m][0]<=time)l=m;else h=m}
  let a=p[l],b=p[h],f=clamp((time-a[0])/(b[0]-a[0]||1),0,1)
  if(time>=record.time)f=1
  if(Math.hypot(b[1]-a[1],b[2]-a[2])>5)f=f<1?0:1
  const v=(n,def=0)=>mix(a[n]??def,b[n]??def,f)
  k.i=f<.5?a[5]:b[5];k.x=v(1);k.z=v(2);k.h=a[3]+angle(b[3]-a[3])*f
  k.clock=time;k.s=t.locate(k.x,k.z,k.i).s;k.trackDist=k.s
  k.u=v(14,v(6)/3.6);k.v=v(15);k.gas=v(7);k.brake=v(8);k.steer=v(9);k.ay=v(10)*9.81;k.ax=v(11)*9.81
  k.rpm=v(12,k.spec.idle);k.w=v(13);k.spin=v(16,time*40);k.frontSpin=v(37,k.spin);k.rim=k.u;k.engine=v(17,58);k.slip=v(18)
  Object.assign(k.env,{time:v(19,time),rain:v(20),water:v(21),roadTemp:v(22,30),cloud:v(23),wet:v(24)})
  for(let i=0;i<4;i++){
   const w=k.tyres[i]
   k.loads[i]=w.load=v(25+i,250)
   w.travel=v(48+i);w.film=v(52+i)/100;w.temp=v(56+i,24);w.pressure=v(60+i,w.cold)
   if(i>=2)w.gap=v(40+i)/1000
  }
  k.brakeTemp=v(38,28);k.clutchSlip=v(39);k.frontScrub=v(40)/100;k.rearScrub=v(41)/100
  k.brace=v(44);k.twist=v(45);k.shock=v(46);k.landing=v(47);k.fade=v(64,1);k.rim=v(65,k.u)
  k.fuel=v(66,k.spec.setup.fuel);k.clutchTemp=v(67,28);k.tuck=v(68);k.bounce=v(69)
  k.bodyX=v(70);k.bodyY=v(71);k.shiftKick=v(72);k.flatPulse=v(73);k.bind=v(74);k.debris=v(91)
  for(let i=0;i<4;i++){
   const w=k.tyres[i]
   w.airTemp=v(75+i,w.temp);w.core=v(79+i,w.temp);w.flat=v(83+i);w.area=v(87+i)
  }
  k.onKerb=!!a[29];k.grass=!!a[30];k.locked=!!a[31];k.impact=v(32);k.gear=(f<.5?a:b)[33]||1
  if(t.field){k.floor=v(34,t.at(k.i).y);k.bank=v(35);k.pitch=v(36)}
  return k
 }
}
// No network. A transaction updates the session atomically. Keep 30 laps
// and five complete saved runs per vehicle/layout; cap the global archive.
let promise
function db(){
 return promise??=new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){promise=null;reject(Error('no indexedDB'));return}
  const req=indexedDB.open('apex12-local',1)
  req.onupgradeneeded=()=>{let store=req.result.createObjectStore('sessions',{keyPath:'id'});store.createIndex('group','group')}
  req.onerror=()=>{promise=null;reject(req.error)};req.onsuccess=()=>resolve(req.result)
 })
}
export async function remember(group,item){
 const d=await db()
 return new Promise((resolve,reject)=>{
  const tx=d.transaction('sessions','readwrite'),s=tx.objectStore('sessions')
  tx.oncomplete=()=>resolve(true);tx.onabort=()=>reject(tx.error)
  const id=group+'|'+(item.session?'S':'L')+'|'+item.stamp+(item.raceId&&item.session?'-'+item.raceId:'')
  s.put({id,group,item})
  let req=s.getAllKeys()
  req.onsuccess=()=>{
   let keys=req.result.filter(x=>x.startsWith(id.slice(0,id.lastIndexOf('|')+1)))
   const cap=item.session?5:30
   keys.slice(0,Math.max(0,keys.length-cap)).forEach(x=>s.delete(x))
   let all=req.result.sort((a,b)=>parseFloat(b.split('|').at(-1))-parseFloat(a.split('|').at(-1)))
   all.slice(130).forEach(x=>s.delete(x))
  }
 })
}
export async function recall(group){
 const d=await db()
 return new Promise((resolve,reject)=>{
  const req=d.transaction('sessions').objectStore('sessions').index('group').getAll(group)
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result.map(e=>e.item).sort((a,b)=>b.stamp-a.stamp))
 })
}
