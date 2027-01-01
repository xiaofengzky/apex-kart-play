import {clutch} from './response.js'
import {clamp,mix} from './track.js'
import {filmAt} from './conditions.js'

// Empirical parameters per chassis. Inertias in kg m², speeds in rad/s.
// These are tuning baselines, not dyno or torsion bench measurements.
const settings=[
 {frequency:38,damping:.84,rotor:.016,capacity:30,heat:560},
 {frequency:54,damping:.65,rotor:.0028,capacity:22,heat:380},
 {frequency:48,damping:.72,rotor:.011,capacity:22,heat:410},
 {frequency:60,damping:.61,rotor:.004,capacity:39,heat:720}
]
export function initChassis(k){
 Object.assign(k,{tyreAx:0,twistRate:0,brace:0,braceRate:0,landing:0,shock:0,brakeTemp:28,
  fade:1,clutchSlip:0,coupling:0,frontScrub:0,rearScrub:0})
 for(const w of k.tyres)Object.assign(w,{gap:0,travel:0,film:0,waterDrag:0,grit:0,shock:0,scrub:0,release:0})
 return k
}
export function flex(k,jack,weight,dt){
 const {frequency:f,damping:d}=settings[k.model]
 k.twistRate+=dt*((jack-k.twist)*f*f-2*d*f*k.twistRate)
 k.twist+=dt*k.twistRate
 // Passive upper-body displacement under lateral acceleration.
 const desired=clamp(k.ay*.0045-k.bodyY*.54,-.105,.105)
 k.braceRate+=dt*((desired-k.brace)*169-19*k.braceRate)
 k.brace+=dt*k.braceRate
 k.shock*=.83;k.landing*=.91
 return k.transfer+weight*k.brace*(k.spec.setup.mass/k.spec.m)/k.spec.track
}
export function wheelTravel(k,rawRear,dt){
 const a=k.spec,ty=k.tyres
 for(let i=0;i<4;i++){
  const w=ty[i],sign=i%2?1:-1
  const excess=i<2?0:Math.max(0,sign*rawRear-(k.loads[2]+k.loads[3])*.5)
  const gap=k.loads[i]<1?Math.min(.046,excess/(k.model?3900:6200)):0
  const previous=w.gap
  w.gap=k.loads[i]>1?0:mix(previous,gap,dt/(gap>previous?.026:.014))
  if(previous>.001&&k.loads[i]>1)k.landing=Math.max(k.landing,Math.min(1,previous*43))
  if(w.gap<.0001)w.gap=0
  const x=(i<2?1-a.front:-a.front)*a.L,z=sign*(i<2?a.track:a.rearWidth)*.5
  const ground=w.ground==null?0:clamp(w.ground-k.floor-x*k.pitch-z*k.bank,-.026,.036)
  const deflection=(a.m*9.81*(i<2?a.front:1-a.front)*.5-k.loads[i])*.000009
  w.travel=ground+w.gap+deflection+clamp((.004-w.deflection)*.28,-.002,.001)
  if(i>=2)w.travel+=.005*k.bounce+.0018*w.flat*Math.cos(k.spin)
 }
}
export function driveTrain(k,shaftRPM,ratio,torque,dt,throttle){
 const a=k.spec,p=settings[k.model],rpm=k.rpm
 const norm=clamp((Math.max(rpm,shaftRPM)-a.clutch*.68)/(a.clutch*.45),0,1)
 const bite=norm*norm*(3-2*norm)
 const motor=torque*k.power*throttle
 const drag=(1-k.gas)*(a.cycle===2?.94+.32*rpm/a.red:2.12+.84*rpm/a.red)*clamp((rpm-a.idle)/a.clutch,0,1)
 // Integrate the free rotor first. Limit the equalising impulse by available
 // clutch torque and the reflected inertia of the rigid rear axle.
 const rotor=k.model===0?.025:p.rotor
 const free=Math.max(a.idle,rpm+(motor-drag)*dt*9.5493/rotor)
 const reflected=19*(a.rad/ratio)**2
 const required=(free-shaftRPM)/(9.5493*dt*(1/rotor+1/reflected))
 const fade=1-.25*clamp((k.clutchTemp-168)/105,0,1)
 // The 270 Sport's 23.4 Nm peak exceeds the shared 4T clutch rating.
 const capacity=(a.clutchCapacity??p.capacity)*bite*fade*(k.shiftCut>0?.14:1)
 const torqueOut=clamp(required,-capacity,capacity)
 k.rpm=clamp(free-torqueOut*dt*9.5493/rotor,a.idle,a.red*1.03)
 k.clutchSlip=k.rpm-shaftRPM;k.coupling=bite
 clutch(k,torqueOut,dt)
 return torqueOut*ratio*.924/a.rad
}
export function brakeHeat(k,power,speed,dt){
 const loss=(k.brakeTemp-24)*(3.2+.53*speed+12*k.env.rain)
 k.brakeTemp=clamp(k.brakeTemp+(power*.83-loss)*dt/settings[k.model].heat,24,820)
 k.fade=1-.33*clamp((k.brakeTemp-370)/220,0,1)
}
export function contactGrip(k,w,road,offset,curb,dirt,speed,dt){
 const e=k.env,width=Math.max(1,road.w),delta=offset-(road.line??0)
 const pool=clamp((e.water-.27)*2.2,0,1)*(road.pool||0)*clamp((Math.abs(offset)/width-.4)*2,0,1)
 w.film=clamp(filmAt(e,delta)-e.dryPass*.24*(1-e.rain)+pool*.35,0,1)
 const deep=pool*clamp(speed/22,0,1)
 // The film sensor records the road, not what remains under the tread.
 const standing=deep*(w.rain?.56:1)
 w.waterDrag=.012*w.film+.047*standing
 const edge=clamp((Math.abs(delta)-2.5)*.19,0,1)
 // Loose rubber away from the line and soil stay on the tyre for several metres.
 const pickup=dirt?1:Math.min(1,edge*.24+e.marbles*.85)*(1-e.water)
 if(w.load>0)w.grit+=dt*speed*(pickup-w.grit)*(pickup>w.grit?.33:.062)
 const pulse=curb?Math.sin(k.trackDist*18+(w===k.tyres[0]||w===k.tyres[1]?k.spec.L*18:0)):0
 w.shock=clamp(Math.abs(w.bump||0)*.78+Math.abs(pulse)*.62*clamp(speed/10,0,1),0,1)
 k.shock=Math.max(k.shock,w.shock)
 const extra=(e.wet-w.film)*.39+.16*e.puddle*clamp(speed/22,0,1)-.19*standing
 return clamp(1+extra-.21*w.grit-.062*w.shock,.45,1.2)
}
export function breakaway(w,combined,load,dt){
 const scrub=clamp((combined-.88)/1.25,0,1)*clamp(load/120,0,1)
 w.scrub=scrub
 // Brief recovery after exceeding the combined-slip peak.
 const target=clamp((combined-1.65)*.62,0,1)
 w.release+=(target-w.release)*dt/(target>w.release?.052:.129)
 // Blend into sliding friction gradually, with a longer recovery on a worn tyre.
 return 1-(.026+.024*w.wear)*w.release*(.65+.35*w.release)
}
