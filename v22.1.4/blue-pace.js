import {clamp,angle} from './track.js'
import {steeringLock} from './steering.js'

// Blue circuit, dry line. Knots every 6 m of reference travel (4 m at
// the seam). The first pair is a steering aim, NOT a position to drive
// through. The second pair and speed in m/s describe the resulting line
// under load. At low speed the kart needs much less turn-in compensation.
// Fitted offline from a driver lap and closed-loop simulation. No timing
// samples, player inputs or replay poses are needed at run time.
const knots=[
 [-4.97,0,-4.97,-0.03,27.94], [-4.48,5.99,-4.79,6.17,26.99], [-4.49,11.99,-4.56,12.06,25.43],
 [-4.38,17.99,-4.29,18.21,23.82], [-4.11,23.98,-3.89,23.94,22.18], [-2.87,29.85,-3,29.71,20.34],
 [-0.33,35.21,-1.13,35.69,18.53], [3.61,39.33,2.01,40.72,17.97], [8.35,42.27,6.54,44.78,16.61],
 [13.48,44.36,12.71,47.52,13.64], [18.86,45.18,19.49,47.38,12.98], [24.08,44.16,24.48,44.87,13.34],
 [27.81,40.68,28.09,40.69,13.28], [29.77,36.14,29.91,36.27,14.13], [31.85,30.32,32.18,30.57,13.64],
 [36.21,25.96,36.17,26.04,14.27], [41.69,23.77,41.73,23.35,15.02], [47.59,22.88,47.46,22.65,15.84],
 [53.55,23.59,53.54,23.33,16.86], [59.47,24.67,59.5,24.58,17.92], [65.35,25.67,65.37,25.74,18.93],
 [71.19,26.65,71.13,26.62,19.88], [77.09,26.87,77.22,26.99,20.79], [82.92,26.18,83.03,26.57,21.53],
 [88.47,24.69,88.7,25.31,20.33], [93.6,22.32,94.19,23.21,19.38], [97.99,19.03,99.01,20.02,19.24],
 [101.9,15.25,103.01,15.83,19.29], [104.84,10.64,105.77,11.34,18.86], [106.55,5.41,107.73,5.58,18.7],
 [107.12,-0.26,108.21,-0.5,18.93], [106.81,-6.16,107.47,-6.24,19.74], [105.55,-12.03,105.93,-12.12,20.79],
 [104.76,-17.82,104.69,-17.82,21.52], [105.63,-23.44,104.3,-23.24,21.88], [106.69,-29.03,104.84,-29.25,21.99],
 [107.92,-34.53,106.42,-35.13,22.28], [109.5,-39.82,108.59,-40.22,21.6], [111.82,-45.13,111.06,-45.32,19.68],
 [114.26,-50.64,113.76,-50.73,17.55], [116.36,-56.34,116.17,-56.34,15.04], [116.92,-62.02,117.27,-62.01,12.81],
 [115.04,-66.84,115.69,-67.38,12.38], [111.49,-70.48,111.68,-71.04,12.06], [106.67,-72,106.69,-72.17,12.32],
 [101.78,-70.64,101.56,-70.87,12.83], [97.55,-67.36,97.48,-67.6,13.46], [94.58,-62.3,94.46,-62.54,14.42],
 [92.44,-56.6,92.44,-56.53,15.47], [91.54,-50.55,91.43,-50.63,16.45], [91.3,-44.5,91.16,-44.7,17.46],
 [91.47,-38.46,91.44,-38.41,18.54], [91.96,-32.46,91.96,-32.23,19.61], [92.15,-26.5,92.19,-26.72,20.47],
 [91.38,-20.68,91.7,-20.47,21.28], [89.54,-15.24,90.28,-14.71,21.85], [86.96,-10.23,88.09,-9.66,22.12],
 [83.79,-5.61,84.77,-4.54,22.19], [79.97,-1.62,81.02,-0.46,22.08], [75.58,1.83,76.24,3.29,22.09],
 [70.75,4.82,71.37,5.96,22.34], [65.48,7.2,65.52,8.07,22.94], [59.7,8.45,59.82,9.23,23.52],
 [53.7,8.72,53.88,9.64,24.07], [47.71,8.39,47.79,9.37,24.61], [41.81,7.33,41.67,8.41,24.69],
 [36.22,5.26,35.9,6.81,23.11], [31.03,2.77,30.22,4.6,21.27], [25.55,0.6,24.8,1.5,20.72],
 [21.04,-3.39,20.19,-2.62,20.46], [18.26,-8.57,16.64,-7.57,20.13], [16.15,-13.91,14.29,-13.09,19.9],
 [14.49,-19.43,12.96,-19.45,20.11], [13.79,-25.24,12.8,-25.04,20.6], [14.43,-31.04,13.58,-31.22,20.51],
 [16.04,-36.4,15.11,-36.87,18.41], [18.67,-40.82,17.29,-41.55,16.21], [22.2,-44.19,20.95,-45.8,13.88],
 [26.62,-47.28,26.4,-48.42,13.5], [32.42,-48.36,32.58,-48.42,14.14], [37.81,-45.54,38.16,-45.94,14.79],
 [42.28,-41.53,42.44,-41.68,15.51], [44.56,-36.05,45.01,-36.36,16.05], [45.24,-30.04,46.04,-30.26,17.06],
 [47.34,-24.4,47.29,-24.38,16.69], [50.9,-19.82,49.95,-19.25,14.29], [55.33,-16.77,54.69,-15.36,13.46],
 [60.42,-15.42,60.49,-14.3,13.06], [65.74,-16.51,66.05,-16.07,13.24], [70,-20.1,70.25,-19.95,13.81],
 [72.06,-25.43,72.54,-25.41,14.25], [72.08,-31.41,72.59,-31.6,15.04], [70.78,-37.35,71.05,-37.62,16.08],
 [68.73,-43.14,68.84,-42.98,17.07], [65.71,-48.52,65.9,-48.38,18.08], [62.15,-53.48,62.15,-53.71,19.16],
 [58.41,-58.19,58.45,-58.3,20.15], [54.56,-62.85,54.34,-62.94,21.14], [49.93,-66.73,49.97,-66.94,21.86],
 [44.69,-69.34,45.39,-70.04,22.3], [39.18,-71,39.81,-72.58,22.22], [33.66,-71.61,33.92,-74.03,21.78],
 [28.39,-71.06,28,-74.3,21.28], [23.31,-69.77,22.28,-73.43,20.81], [18.22,-68.6,16.94,-71.47,20.51],
 [13.43,-67.22,12.52,-68.9,20.43], [9.19,-64.51,8.12,-65.33,20.75], [5.36,-60.91,4.54,-61.48,21.35],
 [1.7,-56.61,1.4,-57.05,22.07], [-0.76,-51.44,-1.45,-51.58,22.73], [-2.37,-45.75,-3.34,-46.14,23.31],
 [-3.6,-39.91,-4.54,-40.35,23.94], [-4.57,-33.93,-5.22,-33.69,24.69], [-4.89,-27.88,-5.4,-28.07,25.3],
 [-5.1,-21.85,-5.36,-21.66,25.99], [-5.25,-15.87,-5.26,-15.74,26.59], [-5.31,-9.87,-5.15,-9.69,27.17],
 [-4.74,-3.8,-5.04,-3.52,27.71],
]
const length=706
const wrap=i=>(i+length)%length
// Blue dry-line braking constraints. Stations are metres along the driven
// line, speeds are km/h in station order. Lookahead (s) trades early
// turn-in against cutting across the tight bends. Decel is in m/s².
// Reference scales the speed where the full steering aim is needed.
const stations=[35,56,68,83,147,168,202,245,258,347,404,413,463,511,521,531,618,628]
const rental={look:.185,reference:.99,decel:4.7,speeds:[56,40,39,43,58,57,66,36,36,62,61,63,41,40,41,42,63,60]}
const single={look:.31,reference:1,decel:6.15,speeds:[67,47,47,49,69,72,80,46,44,80,74,76,47,50,51,50,78,74]}
const sport={
 // 206-specific dry closed-loop aim and pedal gains, tested on the decoded
 // Blue wall/contact field in traffic. No vehicle or surface changes.
 206:{"look":0.22335384004050865,"reference":0.9567683490272612,"decel":4.4947638103738425,"speeds":[65,46,50,48,69,67,80,44,43,77,76,73,49,49,49,48,72,68],"offsets":[0.6968395362608135,0,0.060329534299671646,-0.4231776519678533,-1.0795709679834544,0,0.07031891969963908,-0.464582694042474,0.11381050832569599,0,0,0,0.4807823066599667,0.44275765120983124,0.5207332173362375,0,-0.10631765490397813,-0.4039151122793555,-0.28240630812942974,0],"steerGain":2.543004643544555,"yawGain":0.04648282560752705,"gasGain":2,"brakeGain":0.6636981109390035},
 225:{look:.195,reference:.99,decel:5.1,speeds:[64,45,44,46,68,66,76,44,46,76,70,71,46,45,48,48,74,70]},
 270:{look:.185,reference:1.03,decel:4.8,speeds:[64,45,43,45,71,69,79,44,45,76,70,70,48,45,45,47,74,70]}
}
const kz={look:.4,reference:.99,decel:7.8,speeds:[68,46,47,51,70,71,82,47,41,70,78,75,48,52,49,48,73,69]}
const chassis=[rental,single,null,kz]

function point(i){
 const j=Math.floor(i/6),u=(i-6*j)/(j===knots.length-1?4:6)
 const interpolate=axis=>{
  const a=knots.at(j-1)[axis],b=knots[j][axis],c=knots[(j+1)%knots.length][axis],d=knots[(j+2)%knots.length][axis]
  return b+.5*u*((c-a)+u*((2*a-5*b+4*c-d)+u*(3*(b-c)+d-a)))
 }
 return {x:interpolate(0),z:interpolate(1),lineX:interpolate(2),lineZ:interpolate(3),speed:interpolate(4)}
}

// The surveyed centreline is a poor measure of space in the wide aprons.
// Probe the actual bumper field on either side before planning any passes.
export function dryGuide(track){
 const line=Array.from({length},(_,i)=>point(i))
 for(const [i,p] of line.entries()){
  const a=line[wrap(i-2)],b=line[wrap(i+2)]
  const h=Math.atan2(b.lineZ-a.lineZ,b.lineX-a.lineX)
  p.c=Math.cos(h);p.d=Math.sin(h)
  for(const side of [-1,1]){
   let free=0
   for(let j=1;j<=10;j++){
    const m=side*j*.32
    const probe={x:p.lineX-p.d*m,z:p.lineZ+p.c*m,u:0,v:0,w:0,rim:0}
    if(track.field?.collide(probe,p.c,p.d))break
    free=j*.32
   }
   if(side<0)p.left=-Math.max(0,free-.55)
   else p.right=Math.max(0,free-.55)
  }
 }
 return line
}

export function prepareDriver(car,difficulty){
 const {k,id}=car
 car.station=wrap(Math.round(car.progress))
 car.pass=0;car.until=0;car.gridX=k.x
 const pace=(difficulty===2?[1,.968,.99,.95,.932]:[.895,.86,.88,.84,.82])[id]
 const profile=chassis[k.model]??sport[k.spec.engineCC]
 // At standard pace the KZ needs less anticipation through the S.
 car.profile=k.model===3&&difficulty===1?{...profile,look:.37}:profile
 const decel=profile.decel*Math.min(1,k.spec.setup.braking/95)
 car.targets=Float32Array.from({length},(_,i)=>{
  let v2=Infinity
  for(let j=0;j<stations.length;j++){
   v2=Math.min(v2,(profile.speeds[j]*pace/3.6)**2+2*decel*wrap(stations[j]-i))
  }
  return Math.sqrt(v2)
 })
 // Rental 270 race profile: retain the existing line and modestly reserve
 // tyre grip when the pack converges before the tight bend. Player physics
 // and other cars/difficulties are unchanged.
 if(k.model===0&&k.spec.engineCC===270&&difficulty===2)car.targets=car.targets.map(v=>v*.985)
}

function locate(line,car){
 const {k,station}=car
 let near=station,best=Infinity
 const search=span=>{
  for(let n=-span;n<=span;n++){
   const i=wrap(station+n),p=line[i],dist=(p.x-k.x)**2+(p.z-k.z)**2
   if(dist<best){best=dist;near=i}
  }
 }
 search(5)
 if(best>100)search(length/2)
 car.station=near
 const a=line[wrap(near-1)],b=line[wrap(near+1)],p=line[near]
 const dx=b.x-a.x,dz=b.z-a.z
 return clamp(2*((k.x-p.x)*dx+(k.z-p.z)*dz)/(dx*dx+dz*dz),-.5,.5)
}

// Compare positions in the frame of the driven line. In the switchbacks a
// nearby kart may be on the next leg and physically behind a wall.
function traffic(line,car,entries,now,here){
 const k=car.k,i=car.station
 let cap=Infinity,front=null,near=30,left=-2.6,right=2.6,alongside=false
 const lateral=(p,b)=>(b.z-p.lineZ)*p.c-(b.x-p.lineX)*p.d
 const own=lateral(here,k)
 let wanted=car.until>now?car.goal:0
 for(const other of entries){
  if(other===car)continue
  const b=other.k,dx=b.x-k.x,dz=b.z-k.z
  if(dx*dx+dz*dz>900)continue
  const delta=other.progress-car.progress
  if(Math.abs(delta-Math.round(delta/car.length)*car.length)>35)continue
  const forward=dx*here.c+dz*here.d
  if(forward< -3)continue
  const rel=dz*here.c-dx*here.d
  if(Math.abs(forward)<2.9&&Math.abs(rel)<3.3&&Math.abs(rel)>.55){
   alongside=true
   if(rel<0)left=Math.max(left,own+rel+1.84)
   else right=Math.min(right,own+rel-1.84)
  }
  if(forward<1.35||forward>near)continue
  const lane=lateral(line[wrap(i+Math.round(forward))],b)
  if(Math.abs(lane-own)>1.8&&Math.abs(lane-wanted)>1.8)continue
  if(Math.abs(rel)>5||Math.abs(lane)>4)continue
  front=b;near=forward
 }
 if(!front&&!alongside&&!wanted&&!car.pass)return cap
 // Reserve enough space to finish the pass without crossing a barrier.
 let lo=-2.5,hi=2.5
 for(let j=3;j<=28;j+=2){
  const p=line[wrap(i+j)]
  lo=Math.max(lo,p.left);hi=Math.min(hi,p.right)
 }
 if(front){
  const lane=lateral(line[wrap(i+Math.round(near))],front)
  const closing=k.u-front.u
  // Follow through loaded corners instead of initiating a late dive.
  const canPass=front.u<5||Math.abs(k.ay)<k.spec.mu*4.5&&
   (k.model!==3||car.targets[wrap(i+30)]>k.u-1)
  if(canPass&&!alongside&&now>=car.until&&near<Math.min(29,6+Math.max(0,closing)*1.25)&&closing>.9){
   const a=lane-2.15,b=lane+2.15
   if(a>=lo||b<=hi){
    wanted=a>=lo&&(b>hi||Math.abs(a-own)<Math.abs(b-own))?a:b
    car.goal=wanted;car.until=now+1.05
   }
  }
  if(Math.abs(lane-own)<1.58){
   const passing=Math.abs(wanted-lane)>1.8&&near>5
   if(!passing)cap=Math.max(0,front.u+1.4*(near-3.35))
  }
 }
 if(alongside)wanted=clamp(car.pass,left,right)
 wanted=clamp(wanted,lo,hi)
 car.pass+=clamp(wanted-car.pass,-.095,.095)
 return cap
}

// Downshift for corner exit using the lower gear's predicted rpm.
// Leave headroom for slip and skip short upshifts just before braking.
function shiftKZ(k,delta){
 const {gear,spec}=k
 if(k.shiftWait>0)return 0
 const rpm=Math.abs(k.rim)/spec.rad*spec.ratio*9.5493
 if(gear>1&&rpm*spec.gears[gear-2]<11200)return -1
 if(gear<spec.gears.length&&delta>.65&&rpm*spec.gears[gear-1]>14300)return 1
 return 0
}

export function driveDry(line,car,entries,now){
 const {k}=car
 const offset=locate(line,car),i=car.station,here=line[i]
 // Shorten KZ aim progressively for the second apex of the fast S.
 let preview=car.profile.look
 if(k.model===3)preview-=.065*clamp((25-Math.abs(i-205))/10,0,1)
 const look=3+preview*Math.max(0,k.u),j=i+look+offset,index=Math.floor(j),f=j-index
 const p=line[wrap(index)],q=line[wrap(index+1)]
 const grip=k.tyres.reduce((sum,t)=>sum+t.grip,0)*.25
 const reference=car.profile.reference
 let ease=clamp((reference-k.u/(here.speed*Math.sqrt(grip)))*7,0,.9)
 // Keep the KZ off the inside barrier on the first apex.
 if(k.model===3)ease=Math.max(ease,.45*clamp(1-Math.abs(j-174)/18,0,1))
 let x=p.x+(q.x-p.x)*f,z=p.z+(q.z-p.z)*f
 x+=ease*(p.lineX+(q.lineX-p.lineX)*f-x)
 z+=ease*(p.lineZ+(q.lineZ-p.lineZ)*f-z)
 if(car.profile.offsets){
  // Smooth lateral aim correction in metres, periodic across the 706 m seam.
  // Steering aim is not the driven line; the latter is audited in the physics test.
  const u=wrap(j),n=Math.floor(u/36),f=(u-n*36)/(n===19?22:36),m=car.profile.offsets.length
  const a=car.profile.offsets[n%m],b=car.profile.offsets[(n+1)%m],shift=a+(b-a)*f*f*(3-2*f)
  x-=shift*p.d;z+=shift*p.c
 }
 let target=car.targets[wrap(i+2)]*Math.sqrt(Math.min(1,grip+.035))
 if(k.model===3){
  if(i<72&&grip<.96)target*=.96
  // Leave rear grip for the second direction change on worn tyres.
  if(i>420&&i<550)target*=1-clamp((.97-grip)*1.5,0,.12)
 }
 const launch=clamp((car.progress+2)/32,0,1)
 if(launch<1)x=car.gridX+(x-car.gridX)*launch*launch*(3-2*launch)
 if(car.progress>8){
  const cap=traffic(line,car,entries,now,here)
  x-=car.pass*p.d;z+=car.pass*p.c
  target=Math.min(cap,target*(1-.033*Math.abs(car.pass)))
  if(target<.3&&k.u<.35)return {gas:0,brake:0,steer:0}
 }
 const err=angle(Math.atan2(z-k.z,x-k.x)-k.h)
 const steer=((car.profile.steerGain??2.4)*err*k.spec.L/look+.042*err+(car.profile.yawGain??.035)*k.w)/steeringLock(k.u,k.spec,1)
 const delta=target-k.u
 const input={steer:clamp(steer,-1,1),gas:clamp((car.profile.gasGain??2)*delta,0,1),brake:clamp(-(car.profile.brakeGain??.65)*delta,0,1),autoBody:true}
 if(k.spec.gears){
  input.manual=true
  input.shift=shiftKZ(k,delta)
 }
 return input
}
