import {dryGuide,prepareDriver,driveDry} from './blue-pace.js'
import {advance,recover,reset,step} from './physics.js'
import {conditions} from './conditions.js'
import {clamp,mod,angle} from './track.js'
import {steeringLock} from './steering.js'
import {RAIN} from './dynamics.js'

// Centres of the rear edges of the white stop bars in blue.glb (hk_white).
// Both slots in a row share one line, which is slightly skewed from track.at().
const rows=[[2.164,-2.306,-2.466],[2.1525,-2.3175,-6.466],[2.1421,-2.3279,-10.482]]
const gridHeading=Math.atan2(8.016,.0219)

const grid=[
 ['林锐',17,'#fc4c31'],['周扬',28,'#269aff'],['石川',63,'#ffba15'],
 ['陈枫',45,'#9964f4'],['高桥',86,'#24bdbe'],['你',7,'#ffffff']
]
const gap=(t,a,b)=>mod(b.s-a.s+t.length/2,t.length)-t.length/2
const idle={steer:0,gas:0,brake:0}

// Two bumper discs per kart. Resolve the deepest contact once per pair in
// world space, then project back into the two independent body frames.
export function contact(a,b){
 const dx=b.x-a.x,dz=b.z-a.z
 if(dx*dx+dz*dz>4.5)return false
 const ca=Math.cos(a.h),sa=Math.sin(a.h),cb=Math.cos(b.h),sb=Math.sin(b.h)
 let depth=0,nx=0,nz=0,left=0,right=0
 for(const i of [-.39,.39])for(const j of [-.39,.39]){
  const x=dx+j*cb-i*ca,z=dz+j*sb-i*sa,d=Math.hypot(x,z)
  if(1.30-d>depth){
   depth=1.30-d;nx=d?x/d:ca;nz=d?z/d:sa;left=i;right=j
  }
 }
 if(!depth)return false
 const ax=nx*ca+nz*sa,az=nz*ca-nx*sa,bx=nx*cb+nz*sb,bz=nz*cb-nx*sb
 const closing=a.u*ax+(a.v+a.w*left)*az-b.u*bx-(b.v+b.w*right)*bz
 const impulse=clamp(closing*.53,0,6)
 function push(k,sign,x,z,arm){
  k.x+=sign*nx*depth*.5;k.z+=sign*nz*depth*.5
  k.u+=sign*x*impulse;k.v+=sign*z*impulse
  k.w+=sign*clamp(arm*z*impulse*.55,-.55,.55)
  k.impact=Math.max(k.impact,impulse*.10)
 }
 push(a,-1,ax,az,left);push(b,1,bx,bz,right)
 return true
}

// Blue circuit: distance along the lap and lateral offset in metres.
// Turn in from the outside, clip the apex and leave room on corner exit.
const blueLine=[
 [0,1.5],[22,1.8],[41,-1.35],[52,-.55],[63,-1.4],[76,-1.55],[96,1.8],[108,1.25],[127,-.9],
 [139,.1],[156,-1.8],[177,1.3],[193,-1.8],[211,1],[221,.6],[233,1.65],[249,-1.05],
 [259,.15],[273,-1.65],[290,.4],[305,-1.4],[330,.3],
 [345,-1.65],[362,1.05],[374,1.35],[385,1.45],[401,-.25],[413,-1.5],
 [431,1.65],[446,-.8],[470,-1.8],[488,1.3],[501,1.55],[522,-.3],[540,1.55],[555,-1.55],[564,-1.4],
 [581,1.5],[601,1.6],[619,-1.6],[640,1.4],[651,1.55],[671,-1.75],[680,-1.4],[704,1.5],[744,1.5]
]
// Braking targets in m/s² for FUN, 2T, 4T and KZ, not changes to the solver.
const deceleration=[3.9,5.45,4.95,7.0]
function raceGuide(t){
 const path=new Float32Array(t.n),radius=new Float32Array(t.n)
 let j=1
 for(const p of t.pts){
  while(j<blueLine.length-1&&blueLine[j][0]<p.s)j++
  const [start,a]=blueLine[j-1],[end,b]=blueLine[j]
  const u=clamp((p.s-start)/(end-start),0,1)
  path[p.i]=a+(b-a)*u*u*(3-2*u)
  // Ignore short survey kinks that used to cause a full brake application.
  let curve=0
  for(let q=-7;q<=7;q++)curve+=(8-Math.abs(q))*t.at(p.i+q).k
  radius[p.i]=1/(Math.abs(curve)/64+.0001)
 }
 return {path,radius}
}

// Propagate corner speeds backwards around the start line as well. The
// straight-line braking budget depends on the chassis and setup. Both this
// and the lateral budget scale with grip, so cache the dry squared speeds.
function brakingProfile(t,k,radius,pace){
 const speed2=radius.map(r=>r*pace*k.spec.mu*9.81)
 const brake=deceleration[k.model]*Math.min(1,k.spec.setup.braking/95)*Math.sqrt(pace)
 for(let i=2*t.n-1;i>=0;i--){
  const j=i%t.n
  speed2[j]=Math.min(speed2[j],speed2[(j+1)%t.n]+2*brake*t.ds)
 }
 return speed2
}
function gripEstimate(k){
 const tyres=k.tyres
 const grip=(tyres[0].grip+tyres[1].grip+tyres[2].grip+tyres[3].grip)*.25
 const water=k.env.water
 // A rain compound on a dry track loses grip quickly as it overheats.
 const hotRain=tyres[0].rain?clamp(1-2*water,0,1):0
 return Math.min(1.01,grip)*(1-(tyres[0].rain ? .31 : .455)*water)*(1-.24*hotRain)
}

// Decide at 40 Hz. A committed move keeps its side until the overlap clears.
// Only throttle, steering and braking are passed to the ordinary 200 Hz solver.
function plan(t,car,field,now,path){
 const k=car.k
 const look=3+.48*Math.max(0,k.u),aim=t.at(k.i+Math.round(look/t.ds)),bend=aim.k
 let width=now<2.1?2.45:2.1,front=null,near=16,rear=10,side=0
 for(let j=0;j<=20;j+=4)width=Math.min(width,t.at(k.i+j).w-1.48)
 width=Math.max(.65,width)
 let low=-width,high=width,obstacle=null
 for(const other of field){
  if(other===car)continue
  const b=other.k,d=gap(t,k,b)
  if(d>1.5&&d<29&&b.u<4&&k.u>b.u+3&&now>4)obstacle=b
  if(Math.abs(d)>16)continue
  if(d>1.6&&d<near&&Math.abs(b.off-k.off)<1.65){front=b;near=d}
  if(d<0)rear=Math.min(rear,-d)
  if(Math.abs(d)<2.85&&Math.abs(b.off-k.off)>.48&&Math.abs(b.off-k.off)<3.5){
   if(b.off>k.off)high=Math.min(high,b.off-1.78)
   else low=Math.max(low,b.off+1.78)
   side++
  }
 }
 let target=path[aim.i],cap=Infinity
 if(obstacle){
  // Move only far enough to clear the slow car. A kart parked at the
  // edge of the start straight shouldn't cost the field a braking zone.
  const sign=obstacle.off>0?-1:1
  target=sign*Math.max(.55,2.35-Math.abs(obstacle.off))
  car.goal=target;car.hold=now+.35
  if(Math.abs(obstacle.off-k.off)<1.65&&Math.abs(obstacle.off)<1.9)cap=Math.sqrt(Math.max(0,gap(t,k,obstacle)-3)*12)
 }else if(side)target=car.lane
 else if(now<car.hold)target=car.goal
 else if(front&&near<9&&k.u>front.u-.2){
  const clear=x=>x>=low&&x<=high&&field.every(o=>o===car||Math.abs(gap(t,k,o.k))>8||Math.abs(x-o.k.off)>1.59)
  const sign=Math.abs(front.off)>.27?-Math.sign(front.off):Math.sign(bend)||1
  for(const dir of [sign,-sign]){
   const x=clamp(front.off+dir*2.05,-width,width)
   if(Math.abs(x-front.off)>1.65&&clear(x)){
    target=x;car.goal=x;car.hold=now+1.25;break
   }
  }
 }else if(rear<5&&Math.abs(bend)>.025){
  // Cover the inside once before turn-in, never squeeze alongside.
  target=Math.sign(bend)*Math.max(1.05,Math.abs(target));car.goal=target;car.hold=now+.45
 }
 // Side clearance can exceed the available road in three-wide traffic.
 target=clamp(clamp(target,low,high),-width,width)
 const slew=(side||now<car.hold) ? .064 : .14
 car.lane+=clamp(target-car.lane,-slew,slew)
 if(front&&Math.abs(front.off-k.off)<1.57&&!(front===obstacle&&near>9&&Math.abs(front.off)>1.9)){
  cap=Math.min(cap,Math.max(0,front.u+(near-3.1)*1.5))
  if(front.u<1&&near<4.8&&Math.abs(car.lane-front.off)>1.6&&near>2.6)cap=1
 }
 if(cap<.3&&k.u<.4)return idle
 const err=angle(Math.atan2(aim.z+car.lane*aim.c-k.z,aim.x-car.lane*aim.d-k.x)-k.h)
 const steer=(2.4*err*k.spec.L/look+.042*err+.035*k.w)/steeringLock(k.u,k.spec,1)
 const preview=t.at(k.i+2).i
 const speed=Math.sqrt(car.speed2[preview]*gripEstimate(k))
 const margin=Math.abs(k.off)>2.65 ? .8 : side ? .91 : Math.abs(car.lane-path[aim.i])>1.3 ? .95 : 1
 const delta=Math.min(cap,speed*margin)-k.u
 return {gas:clamp(delta*2,0,1),brake:clamp(-delta*.62,0,1),steer:clamp(steer,-1,1),autoBody:true}
}

export function createRace(t,{model=1,setup,weather=0,light=0,laps=3,difficulty=1}={}){
 const dry=difficulty>0&&weather<2&&setup?.compound!==RAIN&&t.id==='blue'?dryGuide(t):null
 const {path,radius}=dry?{}:raceGuide(t)
 const entries=grid.map(([name,number,color],id)=>{
  const row=rows[id>>1],clearance=model===0?1.16:1.23
  const x=row[id%2]-Math.cos(gridHeading)*clearance,z=row[2]-Math.sin(gridHeading)*clearance
  const {r,off:lane,s}=t.locate(x,z)
  const k=reset(t,model,r.i,setup??{compound:weather>=2?RAIN:1})
  Object.assign(k,{x,z,h:gridHeading,s,off:lane,env:conditions(weather,light),racing:true})
  const pace=[.755,.92,1.04][difficulty]+[.018,-.014,.03,0,-.03,0][id]
  return {id,name,number,color,k,length:t.length,lane,goal:lane,hold:1.4,stuck:0,control:idle,
   speed2:dry||id===5?null:brakingProfile(t,k,radius,pace),
   reaction:[.13,.17,.11,.21,.16,0][id],progress:s-t.length,
   lap:0,lastGate:null,best:null,finish:null}
 })
 const player=entries[5],order=entries.slice()
 if(dry)for(const car of entries)if(car!==player)prepareDriver(car,difficulty)
 let waiting=true,ticks=-Math.round(3/step)
 function rejoin(car=player){
  const k=car.k
  if(ticks<0||car.finish||entries.some(o=>o!==car&&Math.abs(gap(t,k,o.k))<4))return false
  const {segment,trackDist,s}=k
  recover(t,k)
  car.progress+=gap(t,{s},k);k.segment=segment;k.trackDist=trackDist
  car.pass=car.until=car.stuck=car.lane=car.goal=car.hold=0
  return true
 }
 function tick(input,assist=1){
  if(player.finish)return
  if(waiting){
   if(!(input.gas>.05))return
   waiting=false
  }
  if(ticks<0){ticks++;return}
  const now=ticks*step
  for(const car of entries){
   if(car===player)car.control=input
   else if((ticks+car.id)%5===0){
    if(now<car.reaction)car.control=idle
    else car.control=dry?driveDry(dry,car,entries,now):plan(t,car,entries,now,path)
   }
  }
  ticks++
  for(const car of entries){
   const k=car.k,s=k.s,segment=k.segment
   k.assist=car===player?assist:1
   const signal=advance(t,k,car.control,k.assist)
   car.progress+=gap(t,{s},k)
   if((signal==='lap'||signal==='clean')&&!car.finish){
    const stamp=ticks*step-k.clock
    if(car.lastGate===null&&Math.abs(car.progress)<3)car.lastGate=stamp
    else if(car.lastGate!==null&&segment===2&&car.progress>(car.lap+.94)*t.length){
     if(signal==='lap')car.best=Math.min(car.best??Infinity,stamp-car.lastGate)
     car.lastGate=stamp
     if(++car.lap===laps)car.finish=stamp
    }
   }
   if(car!==player){
    car.stuck=k.u<.6||Math.abs(angle(k.h-t.at(k.i).h))>1.55?car.stuck+step:0
    if(car.stuck>3)rejoin(car)
   }
  }
  for(let i=0;i<entries.length;i++)for(let j=0;j<i;j++)contact(entries[i].k,entries[j].k)
  if(now>.15)order.sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.progress-a.progress)
 }
 return {entries,order,player,laps,tick,rejoin,get waiting(){return waiting},get time(){return ticks*step},get position(){return order.indexOf(player)+1}}
}
