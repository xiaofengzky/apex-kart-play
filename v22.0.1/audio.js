// Single-cylinder simulation. No samples, network requests or per-frame
// node allocation. Each profile describes pulse, port and intake resonances.
// decay, reflection phase, pipe Hz, intake Hz, low-pass, chain, uneven firing
const profiles=[
 [10,1.21,118,430,1700,.013,.17], // enclosed rental
 [8,2.08,422,1080,4800,.016,.075], // single-speed two-stroke
 [17,1.65,181,714,2900,.021,.13], // 206
 [11,2.51,549,1470,5900,.028,.055], // KZ
 [19,1.86,227,885,3740,.023,.115], // 225
 [15,1.37,154,615,3180,.022,.155]  // 270 Sport
]
const profile=k=>k.model!==2?k.model:k.spec.engineCC===225?4:k.spec.engineCC===270?5:2
const sat=x=>Math.min(1,Math.max(0,x))
function pressureWave(ctx,[decay,phase,,,,,uneven]){
 // Two combustion events per period, a smaller reflected pressure front
 // and slightly unequal impulses to avoid a perfectly repeating buzz.
 const re=new Float32Array(129),im=new Float32Array(129)
 for(let i=1;i<129;i++){
  const n=i*.5,a=Math.exp(-n/decay)*(i%2?uneven:1)*(.64+.36*Math.min(1,n/2))
  const delay=phase*n
  re[i]=a*(1-.6*Math.cos(delay)+.18*Math.cos(2.4*delay))
  im[i]=a*(.6*Math.sin(delay)-.18*Math.sin(2.4*delay))
 }
 return ctx.createPeriodicWave(re,im)
}
export function makeSound(ctx=new (window.AudioContext||window.webkitAudioContext)()){
 const master=ctx.createGain(),comp=ctx.createDynamicsCompressor()
 comp.threshold.value=-11;comp.knee.value=8;comp.ratio.value=5
 comp.attack.value=.003;comp.release.value=.13
 master.gain.value=0;master.connect(comp).connect(ctx.destination)
 function gain(output){
  const node=ctx.createGain();node.gain.value=0;node.connect(output);return node
 }
 function filter(kind,freq,q,output){
  const f=ctx.createBiquadFilter()
  f.type=kind;f.frequency.value=freq;f.Q.value=q;f.connect(output)
  return f
 }
 function pan(value,target){
  if(!ctx.createStereoPanner)return target
  const node=ctx.createStereoPanner();node.pan.value=value;node.connect(target);return node
 }
 const cabin=filter('lowpass',12000,.52,master)
 const power=gain(cabin),road=gain(cabin)
 const exhaust=pan(.16,power),drive=pan(.27,power)
 const combustion=gain(exhaust),tone=filter('lowpass',850,.56,combustion)
 const body=filter('peaking',130,1.4,tone)
 const engine=ctx.createOscillator(),waves=profiles.map(p=>pressureWave(ctx,p))
 engine.connect(body);engine.start()
 // Short, filtered exhaust reflection. No feedback loop.
 const echo=gain(exhaust),delay=ctx.createDelay(.05)
 delay.delayTime.value=.011
 combustion.connect(delay).connect(filter('lowpass',1700,.6,echo))
 const axle=ctx.createOscillator(),chain=gain(drive)
 axle.type='triangle';axle.connect(chain);axle.start()
 const noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
 const data=noise.getChannelData(0)
 let seed=1437
 for(let i=0;i<data.length;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;data[i]=seed/2147483648-1}
 const src=ctx.createBufferSource()
 src.buffer=noise;src.loop=true;src.start()
 function band(freq,q,output){
  const level=gain(output),f=filter('bandpass',freq,q,level)
  src.connect(f)
  return {frequency:f.frequency,level:level.gain}
 }
 const spray=band(3450,.9,road),wind=band(430,.75,pan(-.15,road))
 const front=band(2100,7,pan(-.18,road)),rear=band(1290,6,pan(.15,road))
 const bump=band(94,1.8,road),rolling=band(300,1.3,road),grit=band(4400,2,road)
 const intake=band(620,2.1,power),mechanical=band(2300,4,drive)
 const pop=band(240,1.65,exhaust),clack=band(1220,2.2,drive)
 const pulses=gain(intake.level)
 pulses.gain.value=.085;engine.connect(pulses)
 let id=-1,gear=1,lastGas=0,lastTime=-1,sleepTimer=0
 function burst(level,amount,time,tail){
  level.cancelScheduledValues(time)
  level.setValueAtTime(amount,time)
  level.exponentialRampToValueAtTime(.0001,time+tail)
 }
 return {
  start(){clearTimeout(sleepTimer);ctx.resume().catch(()=>{})},
  mute(){
   master.gain.setTargetAtTime(0,ctx.currentTime,.022)
   lastTime=-1
   clearTimeout(sleepTimer)
   sleepTimer=setTimeout(()=>{if(ctx.state==='running')ctx.suspend().catch(()=>{})},180)
  },
  update(k,on,time=ctx.currentTime,opts,view=opts?.perspective??0){
   const set=(p,v,t=.032)=>p.setTargetAtTime(v,time,t)
   if(!on){set(master.gain,0);lastTime=-1;return}
   const next=profile(k),changed=id!==next
   if(changed){id=next;engine.setPeriodicWave(waves[id])}
   const [,,pipe,air,cutoff,whine]=profiles[id]
   const e=k.env,r=sat(k.rpm/k.spec.red),two=k.spec.cycle===2
   const speed=Math.abs(k.u),moving=sat(speed/9),external=view===1,helmet=view===2
   const firing=k.rpm/(two?60:120)
   const rough=(.0017+.022*(1-r)**3)*(Math.sin(time*37)+.47*Math.sin(time*59)+.23*Math.sin(time*139))
   const shift=k.shiftCut>0||(!changed&&gear!==k.gear)
   const cut=shift?.035:r>.985?.62+.36*Math.sin(time*94):1
   const running=k.real&&k.fuel<=0?0:1
   const load=k.gas*cut*running*(1-sat(k.brake*1.18))
   const resonance=two?sat((r-.43)/.26)*load:0
   if(!changed&&lastTime>=0&&time-lastTime<.16){
    if(k.gear!==gear)burst(clack.level,k.gear>gear?.42:.31,time,.078)
    if(lastGas>.57&&k.gas<=.57&&r>.51)burst(pop.level,two?.32:.52,time,.135)
   }
   gear=k.gear;lastTime=time;lastGas=k.gas
   set(master.gain,.65)
   set(cabin.frequency,helmet?4300:external?14000:10600,.075)
   set(power.gain,sat((opts?.engineVol??85)/100))
   set(road.gain,sat((opts?.roadVol??75)/100))
   set(engine.frequency,.5*firing*(1+rough),shift?.01:.017)
   set(body.frequency,pipe*(.76+.43*r+.09*resonance))
   set(body.gain,4+2*load+2.2*resonance)
   set(echo.gain,(external?.22:.13)*(.5+.5*load))
   set(combustion.gain,running*(.27+.17*r+.46*load+.09*resonance)*(.35+.65*cut)*(external?1.13:1),.012)
   set(tone.frequency,cutoff*(.28+.38*r+.44*load),.02)
   set(intake.frequency,air*(.59+.63*r))
   set(intake.level,running*(.012+.22*load+.052*r)*(external?.62:1))
   set(mechanical.frequency,900+1900*r)
   set(mechanical.level,moving*(.019+.028*k.brake+.055*sat(Math.abs(k.clutchSlip)/3600)))
   set(axle.frequency,Math.abs(k.rim)/(2*Math.PI*k.spec.rad)*k.spec.setup.sprocket)
   set(chain.gain,moving*whine*(.68+.54*load))
   set(spray.level,.073*e.rain+moving*(.13*e.wet+.19*e.puddle))
   set(wind.frequency,235+speed*9)
   set(wind.level,Math.min(.33,speed*speed*.00036)*(1-.28*k.tuck)*(external?.47:1))
   const dry=moving*(1-.63*e.wet)
   set(front.level,dry*(k.real?k.frontScrub:k.slip)*.4)
   set(rear.level,dry*(k.locked?.82:(k.real?k.rearScrub:k.slip)*.5),.014)
   set(front.frequency,2180-490*k.frontScrub+110*Math.sin(time*16))
   set(rear.frequency,1590-330*k.rearScrub+91*Math.cos(time*21))
   set(rolling.frequency,180+speed*11)
   set(rolling.level,moving*(.037+.038*r+.11*k.flatPulse*(.5+.5*Math.cos(k.spin))))
   set(grit.level,moving*(k.grass?.13:.075*k.tyres[0].grit+.035*e.dirty))
   set(bump.frequency,k.impact>.08?145:k.onKerb?106:72)
   set(bump.level,moving*((k.onKerb?.49:k.grass?.33:0)+.34*k.shock+.21*k.landing)+1.7*k.impact,.014)
  }
 }
}
