import {initResponse,fuelMass,posture,frontShift,axle,footprint,flatSpot,combustion} from './response.js'
import {initChassis,flex,wheelTravel,driveTrain,brakeHeat,contactGrip,breakaway} from './chassis.js'
import {contacts,crossGate} from './contact.js'
import {actuate,gearbox} from './driver.js'
import {conditions,surface} from './conditions.js'
import {tune,tyres,heat,fourStrokeCC,rentalCC} from './dynamics.js'
import {angle,clamp,mod,mix} from './track.js'
export const step=.005
// Estimates for an adult and fuel. Engine maps are illustrative, not measured dyno runs.
// Brake ratings are newtons at the tread before setup and heat fade.
// Only the geared kart has front brakes. Keep classic calibration for V19.5.
export const specs=[
 {name:'200cc',engineCC:200,label:'娱乐车',cycle:4,throttleTime:.112,m:211,I:51,L:1.135,front:.46,track:.88,rearTrack:1.05,h:.300,mu:1.09,B:7.9,gr:.246,red:3600,idle:1400,clutch:2100,clutchCapacity:24,ratio:3,rad:.127,brake:1280,classicBrake:1370,cd:.65,jack:1.03,rackLock:.50,
 // Loncin/Honda 196cc net: 4.1 kW at 3600, 12.4 Nm at 2500. Intermediate points estimated.
 map:[[0,0],[1000,7.9],[1400,10.1],[1800,11.5],[2200,12.2],[2500,12.4],[2800,12.25],[3200,11.7],[3600,10.876],[3750,9.8]]},
 {name:'125 2T',label:'单速竞技',cycle:2,throttleTime:.063,m:165,I:34,L:1.045,front:.439,track:1.26,h:.265,mu:1.54,B:10.4,gr:.29,red:14200,idle:2450,clutch:5900,ratio:77/13,rad:.139,brake:1350,classicBrake:1690,cd:.487,jack:1.42,rackLock:.50,
 map:[[0,4],[4000,8.4],[6000,14.5],[7700,18.2],[9000,21],[10500,19.7],[11500,18.25],[12500,15.9],[13500,12.4],[14400,8.4]]},
 {name:'206 4T',engineCC:206,label:'四冲竞技',cycle:4,throttleTime:.089,m:155,I:34,L:1.035,front:.435,track:1.22,h:.265,mu:1.32,B:9.6,red:6100,idle:1450,clutch:2600,ratio:68/17,rad:.137,brake:1140,classicBrake:1500,cd:.505,jack:1.24,rackLock:.50,
 map:[[0,0],[500,6],[1000,10],[1300,11],[2000,12.1],[3200,13.5],[4300,13.55],[4900,12.78],[5400,11.35],[5800,10.1],[6150,8.9]]},
 {name:'125 KZ',label:'六挡竞技',cycle:2,throttleTime:.055,m:173,I:37,L:1.05,front:.447,track:1.28,h:.268,mu:1.62,B:10.8,red:15000,idle:2700,clutch:6600,ratio:2.7,rad:.139,brake:2470,frontBias:.54,classicBrake:2340,classicFrontBias:.35,cd:.495,jack:1.36,rackLock:.50,
 gears:[4.149,3.36,2.82,2.415,2.07,1.82],
 map:[[0,0],[1000,5],[6000,11],[8500,15],[10500,18.7],[12000,22.6],[13200,24],[13800,23.35],[14400,21.5],[15100,16.5]]}
]
// Keep four chassis slots. The racing four-strokes share the chassis and
// 68-tooth rear sprocket, with different drive sprockets, masses and torque maps.
const sportEngines={
 206:specs[2],
 225:{...specs[2],engineCC:225,name:'225 4T',m:157,I:34.2,red:6500,clutch:3200,ratio:68/20,throttleTime:.073,
  map:[[0,0],[1400,10],[2500,14],[3600,18],[4600,19.6],[5500,19.8],[6100,17.8],[6500,15.6]]},
 270:{...specs[2],engineCC:270,name:'270 4T Sport',m:165,I:35.1,red:5450,clutch:3000,clutchCapacity:26,ratio:68/23,throttleTime:.084,
  map:[[0,0],[1400,14],[2300,19],[3200,22.6],[3900,23.4],[4600,22.1],[5100,19.6],[5500,16.8]]}
}
// FX7 visual shared; 270 uses an estimated domestic rental race chassis at 75 kg driver ballast.
// GX270 net: 6.3 kW/3600, 19.1 Nm/2500; 200 configuration remains independent.
const rentalEngines={
 200:specs[0],
 270:{...specs[0],name:'270cc',engineCC:270,m:203,I:48,red:4000,clutch:2205,clutchCapacity:35,ratio:2.49,brake:1227,classicBrake:1320,cd:.54,rolling:.010,
  // Video-calibrated gearing and road load; 4000 RPM ceiling and GX270 rated points unchanged.
  map:[[0,0],[1000,12.1],[1400,15.5],[1800,17.7],[2200,18.8],[2500,19.1],[2800,18.9],[3200,18.0],[3600,16.711],[3800,15.8],[4000,14.9],[4100,13.6]]}
}
export function specFor(model,config,real=true){
 if(model===0)return rentalEngines[rentalCC(config?.engineCC)]
 if(model===2)return sportEngines[fourStrokeCC(config?.engineCC)]
 return specs[model]
}
function brakePressure(x){
 // Preserve mid-pedal bite. Leave pressure in reserve beyond the
 // usual threshold-braking range for a genuine overshoot at full travel.
 return x+x*(1-x)*(.55+1.15*x-.79*x*x)+.21*x**8
}
function torque(map,x){
 for(let i=1;i<map.length;i++)if(x<map[i][0]){
  let [x1,y1]=map[i-1],[x2,y2]=map[i]
  return mix(y1,y2,(x-x1)/(x2-x1))
 }
 return map.at(-1)[1]
}
export function reset(t,model=0,index=0,config,real=true){
 const spec=tune(specFor(model,config,real),model,config)
 const r=t.at(index)
 return initResponse(initChassis({real,gear:1,shiftWait:0,shiftCut:0,revArmed:true,revTime:0,floor:undefined,pitch:0,bank:0,env:conditions(),engine:38,power:1,slide:0,transfer:0,model,spec,tyres:tyres(spec,model),twist:0,locked:0,x:r.x,z:r.z,h:r.h,u:0,v:0,w:0,rim:0,rpm:spec.idle,ax:0,ay:0,steer:0,gas:0,brake:0,slip:0,
 i:r.i,off:0,s:r.s,trackDist:0,onKerb:false,grass:false,impact:0,loads:[0,0,0,0],spin:0,frontSpin:0,clock:0,started:false,bad:index!==0,split:0,last:null,laps:0,segment:0}))
}
export function recover(t,k){
 const {i,model,laps,clock,last,tyres,spec,engine,env,real,brakeTemp,fade,fuel,clutchTemp,debris}=k
 Object.assign(k,reset(t,model,i,spec.setup,real),{engine,env,tyres,laps,clock,last,real,brakeTemp,fade,fuel,clutchTemp,debris,bad:true,started:true})
 if(real)fuelMass(k)
}
// Use the throttle actually firing after brake override, shift cut and limiter.
// Warm coolant rejects more heat as air flows through the radiator. Four-strokes
// also have forced airflow tied to engine speed. Coefficients are game tuning.
function engineHeat(k,speed,throttle,dt){
 const a=k.spec,e=k.env,rpm=k.rpm/a.red
 const input=.18+(k.model?1.62:1.32)*rpm*(.33+.67*throttle)
 const air=e.roadTemp*.48+9
 const loss=(.009+.00025*speed+.004*e.rain)*(k.engine-air)
 const flow=a.cycle===2?.00155*speed:.0011*speed+.006*rpm
 // Residual convection from a hot block continues even at standstill.
 const extra=flow*Math.max(0,k.engine-56)+.004*Math.max(0,k.engine-80)
 k.engine=clamp(k.engine+dt*(input-loss-extra)*.76,14,150)
 k.power=1-.07*clamp((54-k.engine)/30,0,1)-.21*clamp((k.engine-(k.model?93:101))/35,0,1)
}
export function advance(t,k,input,assist=true){
 const a=k.spec,dt=step,g=9.81,U=k.u,V=k.v,W=k.w,sp=Math.abs(U),road=t.at(k.i)
 let signal=null
 const pavement=surface(t,k,road,dt),e=k.env
 if(t.field)contacts(t,k,dt)
 const oldX=k.x,oldZ=k.z
 const rearSlip=Math.atan2(V-a.L*a.front*W,Math.max(2,sp))
 k.slide+=dt*(rearSlip-k.slide)/.055
 k.impact*=.95
 const speed=Math.hypot(U,V)
 const gripFront=(k.tyres[0].grip+k.tyres[1].grip)*.5
 const gripRear=(k.tyres[2].grip+k.tyres[3].grip)*.5
 const mu=a.mu*pavement*(gripFront+gripRear)*.5
 actuate(k,input,assist,dt)
 if(k.real){
  fuelMass(k)
  posture(k,input,sp,dt)
 }
 const m=a.m,weight=m*g,front=clamp(weight*a.front+(k.real?frontShift(k):0)-m*a.h*(k.real?k.tyreAx:k.ax)/a.L,weight*.16,weight*.79)
 // Lightly loaded fronts produce more lateral force per newton of load.
 // Fade the extra bite as braking shifts weight onto the front axle.
 const frontSupport=k.real?clamp(1-(front/weight-a.front)/.17,0,1.35):0
 const frontScale=k.real?1.04+.039*frontSupport:1
 const frontStiffness=1.018+.018*frontSupport
 k.transfer+=dt*(m*a.h*k.ay/a.track-k.transfer)/(k.model?.043:.072)
 let transfer=k.transfer
 // Front caster jacking loads inside-front and unloads inside-rear. Capped by zero wheel load.
 const lift=a.jack*Math.sin(k.steer)*(.32+.27*clamp(Math.abs(k.ay)/10,0,1))
 // With a light front end there is less weight available to jack the
 // chassis. The reverse happens as braking loads the front.
 const jack=weight*.112*Math.tanh(lift/.112)*clamp((front/(weight*a.front))**1.5,.74,1.55)
 const unloading=Math.abs(jack)<Math.abs(k.twist)
 if(k.real)transfer=flex(k,jack,weight,dt)
 else k.twist+=dt*(jack-k.twist)/(unloading?.084:k.model?.041:.064)
 const rearShare=k.real?(k.model===3?.483:.514):.53
 const rawRear=(rearShare*transfer+k.twist)*a.track/a.rearWidth
 let liftForce=rawRear
 let dr=clamp(rawRear,-(weight-front)*.5,(weight-front)*.5)
 let df=clamp(transfer-dr,-front*.5,front*.5)
 const F=k.loads
 F[0]=front*.5+df; F[1]=front*.5-df; F[2]=(weight-front)*.5+dr; F[3]=(weight-front)*.5-dr
 if(t.field){
  // Diagonal twist is opposed by the frame. Preserve total axle loads.
  const ty=k.tyres
  const request=(ty[0].ground-ty[1].ground-ty[2].ground+ty[3].ground)*2600+
    (ty[0].bump-ty[1].bump-ty[2].bump+ty[3].bump)*48
  const twist=clamp(request,
    -Math.min(F[0],F[3],weight*.085),Math.min(F[1],F[2],weight*.085))
  // The force lost at the zero-load constraint produces wheel clearance.
  liftForce=rawRear-clamp(request,-weight*.085,weight*.085)
  F[0]+=twist;F[1]-=twist;F[2]-=twist;F[3]+=twist
 }
 if(k.real)wheelTravel(k,liftForce,dt)
 // Weight the rolling reference for traction control by actual vertical
 // loads. A lifted inside wheel no longer mimics wheelspin under power.
 const rearLoad=F[2]+F[3]
 const bias=(F[2]-F[3])/rearLoad
 if(k.real)axle(k,bias,sp,mu,dt)
 const rolling=U+W*a.rearWidth*.5*bias
 const totalRatio=gearbox(k,input,dt)
 const engineRPM=Math.abs(k.rim)/a.rad*totalRatio*9.5493
 const cut=k.shiftCut>0?0:1-clamp(k.brake*1.18,0,1)
 const limitRPM=k.real?k.rpm:engineRPM
 let throttle=k.gas*cut*clamp((a.red*(k.real?1.014:1.013)-limitRPM)/(a.red*.042),0,1)
 const torqueNow=torque(a.map,k.rpm)
 if(k.real)throttle=combustion(k,throttle,torqueNow,dt)
 engineHeat(k,sp,throttle,dt)
 let drive
 if(k.real)drive=driveTrain(k,engineRPM,totalRatio,torqueNow,dt,throttle)
 else{
  let target=Math.max(a.idle+(a.clutch-a.idle)*k.gas,engineRPM)
  k.rpm=mix(k.rpm,Math.min(a.red*1.03,target),dt*18)
  drive=k.power*torque(a.map,k.rpm)*totalRatio*.924/a.rad*throttle
  if(engineRPM>a.clutch*.9)drive-=(1-k.gas)*(a.cycle===2?40:68)*clamp(engineRPM/a.red+.44,.66,1.32)
 }
 const demand=(k.real?a.brake*brakePressure(k.brake):a.classicBrake*k.brake)*k.fade
 let frontBrake=demand*((k.real&&a.frontBias?a.setup.bias/100:a.classicFrontBias)||0)
 let braking=demand-frontBrake
 if(assist){
  // Both pedals compete with cornering at the rear contact patches. Leave
  // a lateral reserve before the axle spins up, including on a wet track.
  const lat=clamp(Math.abs(k.ay)/(g*mu),0,1)
  const reserve=Math.sqrt(Math.max(.052,1-lat*lat))
  // A wheel touching the verge should cost only its share of traction.
  const patchCapacity=i=>F[i]*k.tyres[i].grip*(t.field?k.tyres[i].factor:1)*a.mu*pavement
  const capacity=patchCapacity(2)+patchCapacity(3)
  frontBrake=Math.min(frontBrake,(patchCapacity(0)+patchCapacity(1))*reserve*.92)
  const traction=clamp((k.rim-rolling)/Math.max(5,sp),-.5,.5)
  if(drive>0){
   drive=Math.min(drive,capacity*.89*reserve)
   drive*=1-clamp((traction-.075)*6,0,1)
   drive*=1-.81*clamp((Math.abs(k.slide)-.065)/.09,0,1)*clamp(sp/6,0,1)
  }
  braking=Math.min(braking,capacity*(k.real?1.42:.94)*reserve)*(1-.76*clamp((-traction-.134)/.18,0,1))
 }
 const reversing=k.revTime>.62
 if(reversing)frontBrake=0
 if(reversing){drive=U>-3.5?-390:0;braking=0}
 const inertia=k.model?19:23
 if(k.real)brakeHeat(k,Math.abs(k.rim)*braking+sp*frontBrake,sp,dt)
 k.flatPulse=0
 let fx=0,fz=0,mz=0,reaction=0,slip=0,kerb=false,grass=false
 const yawDiff=angle(k.h-road.h),sinD=Math.sin(yawDiff),cosD=Math.cos(yawDiff)
 for(let n=0;n<4;n++){
  let rear=n>1,side=n%2?1:-1,xx=(rear?-a.front:1-a.front)*a.L,zz=side*(rear?a.rearWidth:a.track)*.5
  let offset=k.off+sinD*xx+cosD*zz
  let margin=Math.abs(offset)-road.w
  let patch=k.tyres[n]
  let curb=t.field?patch.surface>=14:margin>-.04&&margin<.76&&road.kerb*offset>0
  let dirt=t.field?patch.surface<=1:margin>0&&!curb
  kerb=kerb||curb;grass=grass||dirt
  let steer=rear?0:Math.atan2(Math.sin(k.steer),Math.cos(k.steer)-.76*zz/a.L*Math.sin(k.steer))
  let c=Math.cos(steer),s=Math.sin(steer)
  let fwd=U-W*zz,lateral=V+W*xx,vu=fwd*c+lateral*s,vv=lateral*c-fwd*s
  let alpha=Math.atan2(vv,Math.max(2.5,Math.abs(vu)))
  let tyre=k.tyres[n],load=F[n]
  // Relaxation length stabilizes the first moments of turn-in / unloading.
  const patchScale=k.real?footprint(tyre,load,weight*.25):1
  tyre.alpha=(tyre.alpha||0)+(alpha-(tyre.alpha||0))*clamp(dt*Math.max(sp,4)/((rear?.24:.18)*patchScale),0,1)
  // The loaded outside rear must still carry the axle when the inside lifts.
  const sensitivity=rear?(k.real?.035:.074):.098
  const loadFactor=clamp(1+sensitivity*(1-load/(weight*.25)),.78,1.16)
  let peak=pavement*tyre.grip*a.mu*(rear?1.135:1)*load*loadFactor*(t.field?patch.factor:dirt?.39:curb?.81-.28*e.wet:1)
  if(k.real)peak*=contactGrip(k,tyre,road,offset,curb,dirt,sp,dt)
  // Single rigid rear axle. Slip ratio shared via rim speed, not per-wheel speed.
  let ratio=rear?(k.rim-vu)/Math.max(Math.abs(vu),5.2):0
  if(k.real&&rear){
   flatSpot(tyre,load,ratio,sp,dt)
   k.flatPulse=Math.max(k.flatPulse,tyre.flat*clamp(sp/13,0,1))
   peak*=1-.076*Math.max(0,k.bounce)
  }
  const slipX=ratio*(5.25+1.85*clamp(Math.abs(ratio)/.17,0,1))
  let sx=slipX,forceX=slipX
  // Move the braking peak towards 16% slip. Blend out near walking
  // speed where the axle integrator has less wheel travel per step.
  let brakingSlip=0
  if(k.real&&ratio<-.032){
   brakingSlip=clamp((-ratio-.032)/.10,0,1)
   const skid=clamp((-ratio-.17)/.83,0,1)
   sx*=1+brakingSlip*clamp((sp-6)/8,0,1)*(1-skid)
   // Separate the force direction from the stiffness used for magnitude.
   // Retain side force past peak slip while the axle rolls, then progressively
   // align with the skid as the last 40% of wheel speed disappears.
   const slide=clamp((-ratio-.6)/.4,0,1)
   forceX=mix(Math.max(-1.3,slipX),slipX,slide*slide)
  }
  // Tune the peak separately from the initial cornering stiffness.
  const lateralScale=rear?(k.real?1.075:1):frontScale
  const sideSlip=tyre.alpha*a.B*tyre.stiff*(1+.17*(patchScale-1))
  const stiffness=rear?(k.real?1.144:1.13)-(k.model?.105:.065)/(1+1.6*sideSlip*sideSlip):frontStiffness
  const sy=-sideSlip*stiffness/lateralScale
  let q=Math.sqrt(sx*sx+sy*sy)+1e-7
  const direction=sx===forceX?q:Math.sqrt(forceX*forceX+sy*sy)+1e-7
  let gain=peak*Math.sin(1.37*Math.atan(q))/direction
  // Keep the rear force shoulder progressive as combined slip grows.
  // At excessive front slip the tyres scrub rather than generating
  // unlimited cornering force. Smooth shoulder, with no artificial rack limit.
  const falloff=rear?clamp((q-2.35)/4.7,0,1):clamp((q-1.85)/3.9,0,1)
  gain*=1-(rear?.085*(1-.7*brakingSlip):.24)*falloff*falloff*(3-2*falloff)
  // V20 already accounts for sliding friction above. Avoid a second
  // pedal-dependent penalty that would keep a stopped axle pinned.
  if(!k.real&&rear&&ratio<-.3)gain*=1-.095*clamp((-ratio-.3)*1.7,0,1)*clamp(k.brake/.15,0,1)*clamp(sp-1,0,1)
  if(k.real)gain*=breakaway(tyre,q,load,dt)
  let tireX=forceX*gain*(1+.34*brakingSlip),tireY=sy*gain*lateralScale
  if(!rear&&frontBrake>0){
   // KZ hydraulics supply equal torque left/right. The unloaded front
   // can saturate without transferring its unused torque to the outside.
   const brakingForce=Math.min(frontBrake*(k.real?.5:load/front),peak*.99)*Math.tanh(vu*1.6)
   tireX-=brakingForce
   tireY*=Math.sqrt(Math.max(0,1-(brakingForce/Math.max(.01,peak))**2))
  }
  // Relaxation can briefly return elastic energy during a direction change.
  const work=Math.max(0,-tireY*vv)+(rear?Math.max(0,tireX*(k.rim-vu)):0)
  heat(tyre,dt,sp,load,work,k.model,!dirt,e,k.real)
  if(rear)reaction+=tireX
  tireX-=load*(dirt?.136:(a.rolling??.016)+(k.real?tyre.waterDrag:.012*e.wet+.038*e.puddle))*Math.tanh(vu*2)
  let x=tireX*c-tireY*s,y=tireX*s+tireY*c
  fx+=x;fz+=y;mz+=(xx-(rear?0:.012/(1+.45*q*q)))*y-zz*x
  slip=Math.max(slip,Math.min(1.1,Math.max(0,(q-.74)*.86))*clamp(load/(m*2.2),0,1))
 }
 if(k.real){
  k.frontScrub=Math.max(k.tyres[0].scrub,k.tyres[1].scrub)
  k.rearScrub=Math.max(k.tyres[2].scrub,k.tyres[3].scrub)
 }
 k.locked=sp>2&&k.brake>.12&&Math.abs(k.rim)<sp*(k.real?.08:.3)
 k.spin+=dt*k.rim/a.rad
 k.frontSpin+=dt*U/.133
 let nextRim=k.rim+(drive-reaction)*dt/inertia
 k.rim=Math.sign(nextRim)*Math.max(0,Math.abs(nextRim)-dt*braking/inertia)
 // Only forces applied at the contact patches pitch the chassis here.
 // Gravity acts through the CG and we approximate drag at CG height.
 if(k.real){
  // Load the nose promptly under braking and settle back over the rear
  // more slowly on release, independently of the HUD acceleration filter.
  const tyreAx=fx/m
  k.tyreAx=mix(k.tyreAx,tyreAx,dt/(tyreAx<k.tyreAx?.028:.044))
 }
 if(k.real){
  // Scrub loss in addition to the opposing tyre moments on the live axle.
  fx-=Math.sign(U)*k.bind*(4+6*k.bind)
  k.shock=Math.max(k.shock,Math.abs(k.bounce)*.68,k.flatPulse*.65)
 }
 fx-=.61*a.cd*(1-.095*k.tuck)*U*sp+m*g*(t.field?k.pitch:road.grade*cosD)
 if(t.field)fz-=m*g*k.bank
 k.slip=mix(k.slip,slip,.1)
 k.onKerb=kerb;k.grass=grass
 k.ax=mix(k.ax,fx/m,.077);k.ay=mix(k.ay,fz/m,.079)
 k.u+=dt*(fx/m+W*V)
 k.v+=dt*(fz/m-W*U)
 // Differential tyre forces already resist yaw. Fade the residual
 // scrub as the inside rear goes light. Keep the catch for big slides.
 const gripYaw=mu*g/Math.max(4,speed)
 const excess=Math.sign(W)*Math.max(0,Math.abs(W)-gripYaw*.93)
 const slideDamping=clamp((Math.abs(k.slide)-.064)/.09,0,1)*clamp(sp/6,0,1)
 const scrub=1.41+.017*speed+(1-bias*bias)*2.42/(1+(speed/10)**4)
 const damping=assist?scrub+slideDamping*6.3:scrub
 k.w+=dt*(mz/a.I-W*damping-(assist?excess*8:0))
 if(sp<1.6){k.w*=.97;k.v*=.97}
 if(Math.abs(k.u)<.085&&k.gas<.02&&!reversing&&Math.abs(k.v)<.1){
  k.u=k.v=k.rim=k.w=0
  k.tyreAx=k.ax=k.ay=0
 }
 k.h=angle(k.h+dt*k.w)
 let ch=Math.cos(k.h),sh=Math.sin(k.h)
 k.x+=(k.u*ch-k.v*sh)*dt;k.z+=(k.u*sh+k.v*ch)*dt
 if(t.field?.collide(k,ch,sh)){
  if(!k.bad)signal='wall'
  k.bad=true
 }
 const {r,off,s}=t.locate(k.x,k.z,k.i)
 let prev=mod(k.s,t.length),progress=mod(s,t.length)
 let delta=mod(progress-prev+t.length/2,t.length)-t.length/2
 k.off=off;k.i=r.i;k.s=s;k.trackDist+=delta
 const limit=r.w+r.run-.69
 if(!t.field&&Math.abs(off)>limit){
  const sign=Math.sign(off),nx=-r.d*sign,nz=r.c*sign
  k.x-=nx*(Math.abs(off)-limit+.018);k.z-=nz*(Math.abs(off)-limit+.018)
  let along=nx*ch+nz*sh,across=nz*ch-nx*sh
  let vn=k.u*along+k.v*across
  if(vn>0){
   k.u-=1.19*vn*along;k.v-=1.19*vn*across
   k.u*=.95;k.v*=.83;k.w*=.57;k.rim*=.88;k.impact=Math.min(1,.11*vn)
  }
  if(!k.bad)signal='wall'
  k.bad=true
 }
 const outMargin=t.id==='blue'||t.id==='full'?7.5:2.5
 if((t.field?k.offRoad||Math.abs(off)>r.w+outMargin:Math.abs(off)>r.w+.95)&&!k.bad){k.bad=true;signal='out'}
 if(!k.started&&(k.gas>.05||sp>.11||reversing))k.started=true
 if(k.started)k.clock+=dt
 const forward=delta>0&&Math.cos(k.h-r.h)>0
 const gate=n=>forward?crossGate(t.gates[n],oldX,oldZ,k):-1
 if(k.segment<2){
  const at=t.length*(k.segment+1)/3
  const split=t.gates?gate(k.segment+1):k.trackDist>at?clamp((k.trackDist-at)/(delta||1),0,1):-1
  if(split>=0){k.segment++;k.split=k.clock-dt*split;signal='split'}
 }
 const finish=t.gates?gate(0):prev>t.length-.85&&progress<.85&&delta>0?clamp(progress/delta,0,1):-1
 if(finish>=0&&(k.trackDist>1||k.outlap||k.bad)){
  let remainder=finish*dt
  if(k.trackDist>.94*t.length&&k.segment===2&&!k.bad&&k.clock>Math.min(18,t.length/50)){
   k.last=k.clock-remainder;k.laps++;signal='lap'
  }else signal='clean'
  k.clock=remainder;k.bad=false;k.trackDist=delta*finish;k.split=0;k.segment=0
 }
 return signal
}
