import {clamp} from './track.js'
// Simulator parameters at 24 °C, with a driver in the kart. No real-world setup is prescribed.
export const ambient=24
export const fourStrokeCC=cc=>cc===225||cc===270?cc:206
export const rentalCC=cc=>Number(cc)===270?270:200
// Preserve existing setup and lap keys for the original four chassis.
export function kartKey(model,cc){
 const size=fourStrokeCC(cc)
 return model===0?'0-fx7-'+rentalCC(cc):model===2&&size!==206?'2-'+size:String(model)
}
export const baseSetup=model=>({front:model?.68:.88,rear:model?.65:.84,compound:1,sprocket:[60,77,68,27][model],braking:100,caster:100,axle:0,mass:75,fuel:model===0?4:5,bias:54})
export const compounds=['硬','中','软','雨']
export const RAIN=3
export const tyreLabels=compounds.map(name=>name+'胎')
export const fields=[
 ['compound','轮胎选择',0,RAIN,1,'','雨胎在湿地排水更好，在干地容易过热和磨损。'],
 ['front','前轮冷胎压',.45,1.35,.01,' bar','影响前轮响应和热胎抓地力。'],
 ['rear','后轮冷胎压',.45,1.35,.01,' bar','后轮同时传递驱动力与制动力。'],
 ['sprocket','后链轮',0,0,1,' 齿','齿数越多，加速越强，极速越低。'],
 ['braking','制动力',70,125,1,'%','过高时后轴容易抱死。标准辅助会限制制动力。'],
 ['caster','主销后倾强度',70,130,5,'%','调高会增强转向时内后轮的卸载。'],
 ['axle','后轮距调整',-40,40,5,' mm','加宽后轮距，减小弯中后轴的载荷转移。'],
 ['fuel','起跑油量',1,8,.5,' L','油量改变车重和前后配重。用完后需重新起跑。'],
 ['bias','前制动比例',48,62,1,'%','仅 KZ。前移可减轻后轴抱死，入弯时前轮更容易饱和。'],
 ['mass','车手体重',45,115,1,' kg','改变整车质量、重心高度和惯性。']
]
export function range(id,m){
 if(id==='sprocket')return [[54,68],[70,86],[60,76],[23,31]][m]
 return fields.find(f=>f[0]===id).slice(2,4)
}
export function cleanSetup(model,src){
 const obj=baseSetup(model)
 if(model===0)obj.engineCC=rentalCC(src?.engineCC)
 if(model===2)obj.engineCC=fourStrokeCC(src?.engineCC)
 for(const field of fields){
  const id=field[0],v=src?.[id],[a,b]=range(id,model)
  if(Number.isFinite(v))obj[id]=clamp(v,a,b)
 }
 obj.compound=Math.round(obj.compound)
 return obj
}
export function tune(a,m,src){
 let setup=cleanSetup(m,src),mass=setup.mass-75
 return {...a,m:a.m+mass,I:a.I+.113*mass,h:a.h+.00056*mass,ratio:a.ratio*setup.sprocket/baseSetup(m).sprocket,rearWidth:(a.rearTrack??a.track)+setup.axle/1000,
  brake:a.brake*setup.braking/100,classicBrake:a.classicBrake*setup.braking/100,jack:a.jack*setup.caster/100,setup}
}
export function tyres(spec,model){
 const cfg=spec.setup
 return Array.from({length:4},(_,i)=>{
  const rain=cfg.compound===RAIN
  const cold=i<2?cfg.front:cfg.rear,c=rain?0:cfg.compound-1
  const optimal=rain?(model?45:41):(model?69:56)-c*6
  let recommended=(i<2?(model?.68:.88):(model?.65:.84))
  return {cold,rain,rear:i>=2,width:model===0?.125:undefined,pressure:cold,target:(recommended+1.013)*(273.15+optimal)/(273.15+ambient)-1.013,
   optimal,core:ambient,airTemp:ambient,flat:0,area:0,deflection:0,temp:ambient,load:0,wear:0,grip:1,compound:c,stiff:1,sliding:0}
 })
}
// Heat balance per contact patch: hysteresis + dissipated slip work, conductive
// and airflow cooling. Pressure uses absolute units. Wear depends on work and heat.
export function heat(ty,dt,speed,load,slipPower,model,road,env,real=false){
 let d=ty.temp-ambient
 // A hard skid heats the road and sheds hot rubber. Do not put all of
 // that flash heating into the average tread temperature. Keep the full
 // contact work for wear and telemetry, including locked rear wheels.
 const scrub=slipPower/Math.max(1,load)
 const absorbed=slipPower/(1+.21*Math.max(0,scrub-(ty.rear?1.3:2.8)))
 let q=load*speed*(.012+.002*ty.compound)+absorbed*(.67+.055*ty.compound)
 const air=env?.wet||0
 // A grooved rain compound flexes and heats rapidly on dry pavement.
 // Blend by actual water film, including the drying phase of showers.
 const wet=ty.rain?clamp(air/.58,0,1):0
 const dry=ty.rain?1-wet:0
 if(ty.rain)q*=1.08+.38*dry
 ty.core+=(ty.temp-ty.core)*dt*.053
 let loss=(3.25+speed*.31+air*10)*d+3*(ty.temp-ty.core)+2*(ty.temp-(env?.roadTemp??24))*clamp(load/400,0,1)
 // Wider racing rears spread each braking / traction pulse over more rubber.
 const cap=(model?(ty.rear?720:450):660)*(ty.rain?.84:1-.15*ty.compound)
 ty.temp=clamp(ty.temp+(q-loss)*dt/cap,ambient,147)
 // Air lags the tread and is coupled more strongly to the casing.
 if(real)ty.airTemp+=(ty.core*.77+ty.temp*.23-ty.airTemp)*dt*.105
 else ty.airTemp=.67*ty.core+.33*ty.temp
 ty.pressure=(ty.cold+1.013)*(273.15+ty.airTemp)/(273.15+ambient)-1.013
 let hot=Math.max(0,ty.temp-ty.optimal-7)
 let effort=load*speed*.006+slipPower*(road?1:1.32)
 ty.wear=Math.min(1,ty.wear+effort*dt*(1+hot*.042)*(ty.rain?1.1+1.8*dry:1+.43*ty.compound)/(model?1080000:1890000))
 // Cold tyres also lose pressure. Reduce the double penalty while warming up.
 let diff=(ty.temp-ty.optimal)/(ty.temp>ty.optimal?38:real?88:59)
 let temp=1-Math.min(.31,.23*diff*diff)
 let press=ty.pressure-ty.target
 const compoundGrip=ty.rain?.83+.315*wet:1+.04*ty.compound
 ty.grip=compoundGrip*temp*(1-Math.min(.29,(real&&press<0?.5:.69)*press*press))*(1-.06*ty.wear-.32*ty.wear**3)
 if(real)ty.grip*=1-.055*ty.flat
 ty.stiff=clamp(1+.45*press,.72,1.15)*(ty.rain?.92:1)
 ty.load=load;ty.sliding=slipPower
}
export function tyreColor(t){
 let d=t.temp-t.optimal
 return t.wear>.87||d>22?'#ff685a':d>10?'#ffb644':d< -14?'#67b7ff':'#f2f7ff'
}
