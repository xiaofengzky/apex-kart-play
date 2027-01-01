import {clamp,mix} from './track.js'

// V21. All time constants are in seconds. Tune for a seated adult.
// State belongs to the kart so rewind, replays and multiple cars stay independent.
export function initResponse(k){
 const a=k.spec
 Object.assign(k,{fuel:a.setup.fuel,tuck:0,bodyX:0,bodyY:0,hop:0,hopPhase:0,
  bounce:0,bind:0,debris:0,clutchTemp:28,pipe:0,shiftKick:0,shiftBlocked:0,flatPulse:0})
 a.baseMass=a.m;a.baseInertia=a.I
 if(k.real)fuelMass(k)
 return k
}
export function fuelMass(k){
 // Reference spec includes 5 litres. Tank just ahead of the seat.
 const delta=(k.fuel-(k.model===0?4:5))*.745,a=k.spec
 a.m=a.baseMass+delta;a.I=a.baseInertia+.0625*delta
}
export function posture(k,input,speed,dt){
 const lateral=clamp(input.lean||0,-1,1)
 const fore=clamp(input.reach||0,-1,1)
 const auto=input.autoBody!==false
 // Driver braces on corner entry and tucks on open straights. Keyboard
 // commands override the automatic posture on the corresponding axis.
 const tuck=fore>0?1:fore<0||!auto?0:clamp((speed-17)/9,0,1)*
  clamp((k.gas-.74)*4,0,1)*clamp(1-Math.abs(k.ay)/4,0,1)*(1-k.brake)
 k.tuck+=dt*(tuck-k.tuck)/.24
 k.bodyX+=dt*((fore<0?-.052:.037*k.tuck)+(auto?.013*k.brake:0)-k.bodyX)/.16
 k.bodyY+=dt*((lateral?.075*lateral:auto?clamp(k.ay*.0017,-.024,.024):0)-k.bodyY)/.19
 k.debris=clamp(k.debris+dt*(speed*(.000042+.0018*(k.tyres[0].grit+k.tyres[1].grit)+.00065*k.frontScrub)-.042*k.env.rain),0,1)
 k.shiftKick*=.925;k.shiftBlocked=Math.max(0,k.shiftBlocked-dt)
}
// Change in front axle normal load from moving the driver's upper body
// and the fuel tank. Both loads are balanced against the rear in physics.
export function frontShift(k){
 const a=k.spec
 return 9.81*(a.setup.mass*.54*k.bodyX+.25*(k.fuel-5)*.745)/a.L
}
// A bound live axle scrubs when both rear tyres are carrying weight.
// Stored energy can excite a short, damped rear hop on a high-grip surface.
export function axle(k,bias,speed,grip,dt){
 const engaged=clamp(1-bias*bias,0,1)
 const mismatch=Math.abs(k.w)*k.spec.rearWidth
 k.bind=engaged*clamp(mismatch/1.75,0,1)*clamp(speed/6,0,1)
 const hard=clamp((Math.abs(k.ay)-9)/5,0,1)
 const excitation=hard*clamp((grip-1.19)*2.4,0,1)*clamp((k.bind-.10)*2.2,0,1)
 k.hop+=dt*(excitation-k.hop)/(excitation>k.hop?.105:.16)
 k.hopPhase=(k.hopPhase+dt*(54+speed*.58))%(2*Math.PI)
 k.bounce=k.hop*Math.sin(k.hopPhase)
}
// The tyre carcass carries some vertical load. Contact length changes
// the relaxation distance even at equal slip angles.
export function footprint(w,load,nominal){
 const pressure=Math.max(.35,w.pressure)+.36
 const width=w.width??(w.rear?.185:.123)
 w.area=load/(10*pressure) // cm²
 w.deflection=clamp(load/(pressure*77000),0,.015)
 const length=w.area*.0001/width
 return clamp(1+(length-(w.rear?.022:.029))*2.1+.04*(load/nominal-1),.86,1.16)
}
export function flatSpot(w,load,slip,speed,dt){
 if(!w.rear)return
 const lock=clamp((-slip-.78)/.22,0,1)
 w.flat=Math.min(1,w.flat+dt*lock*clamp(speed/23,0,1)*load/520*.052)
}
export function combustion(k,throttle,torque,dt){
 const a=k.spec,rev=k.rpm/a.red
 // Exhaust filling follows the throttle with a lag. Keep the baseline
 // torque curve as the reference at steady full load.
 const band=a.cycle===2?clamp((rev-.42)/.22,0,1):0
 const fill=band*throttle
 k.pipe+=(fill-k.pipe)*dt/(fill>k.pipe?.108:.24)
 const charge=a.cycle===2?1-.055*band*(1-k.pipe):1
 const kw=torque*k.rpm/9549.3*throttle*k.power*charge
 const litres=(a.cycle===2?.50:.35)*kw+(a.cycle===2?.44:.23)
 k.fuel=Math.max(0,k.fuel-dt*litres/3600)
 return k.fuel>0?throttle*charge:0
}
export function clutch(k,transmitted,dt){
 const dissipated=Math.abs(k.clutchSlip*transmitted)*.10472
 const loss=(k.clutchTemp-24)*(2.4+.35*Math.abs(k.u))
 k.clutchTemp=clamp(k.clutchTemp+dt*(.64*dissipated-loss)/(k.model===3?560:390),24,500)
}
