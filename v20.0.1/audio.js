// Synthesized single-cylinder exhaust, induction, transmission and tyre noise.
// Profiles use the game's firing order and RPM. Timbres are estimates.
const profiles=[
 // decay, exhaust resonance, induction resonance, high cutoff, chain gain
 [12,112,510,1450,.009],  // 270: enclosed four stroke
 [7,410,1170,4800,.014],  // direct drive two stroke
 [18,184,770,2560,.012],  // 206: open four stroke
 [10,545,1620,5600,.021]  // KZ: two stroke with gearbox
]
export function makeSound(ctx=new (window.AudioContext||window.webkitAudioContext)()){
 const master=ctx.createGain(),comp=ctx.createDynamicsCompressor()
 comp.threshold.value=-10;comp.knee.value=10;comp.ratio.value=5
 comp.attack.value=.003;comp.release.value=.11
 master.gain.value=0;master.connect(comp).connect(ctx.destination)
 const gain=(output=master)=>{
  const node=ctx.createGain()
  node.gain.value=0;node.connect(output)
  return node
 }
 function filter(kind,freq,q,output){
  const f=ctx.createBiquadFilter()
  f.type=kind;f.frequency.value=freq;f.Q.value=q;f.connect(output)
  return f
 }
 const combustion=gain()
 const tone=filter('lowpass',850,.54,combustion)
 const body=filter('peaking',130,1.4,tone)
 body.gain.value=6
 // A narrow positive pressure pulse followed by a weaker reflected wave.
 const waves=profiles.map(([decay],model)=>{
  const re=new Float32Array(65),im=new Float32Array(65)
  for(let i=1;i<65;i++){
   const weight=Math.exp(-i/decay)*(1-Math.exp(-i/(model===0?2:1)))
   const delay=i*[1.27,2.21,1.64,1.86][model]
   re[i]=weight*(1-.53*Math.cos(delay))
   im[i]=weight*.53*Math.sin(delay)
  }
  return ctx.createPeriodicWave(re,im)
 })
 const engine=ctx.createOscillator()
 engine.connect(body);engine.start()
 const axle=ctx.createOscillator(),chain=gain()
 axle.type='triangle';axle.connect(chain);axle.start()
 const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
 const data=noise.getChannelData(0)
 let seed=1437
 for(let i=0;i<data.length;i++){seed=(Math.imul(1664525,seed)+1013904223)>>>0;data[i]=seed/2147483648-1}
 const src=ctx.createBufferSource()
 src.buffer=noise;src.loop=true;src.start()
 function band(freq,q){
  const level=gain(),f=filter('bandpass',freq,q,level)
  src.connect(f)
  return {frequency:f.frequency,level:level.gain}
 }
 const spray=band(3440,.75),wind=band(430,.9),skid=band(1760,9)
 const bump=band(94,1.8),intake=band(620,2.2),mechanical=band(2300,5)
 const pop=band(225,1.7),clack=band(1300,2.4)
 // Modulate the induction hiss at the firing rate, in phase with the exhaust.
 const pulses=gain(intake.level)
 pulses.gain.value=.075;engine.connect(pulses)
 let model=-1,gear=1,lastGas=0,lastTime=-1,sleepTimer=0
 function burst(level,amount,time,tail){
  level.cancelScheduledValues(time)
  level.setValueAtTime(amount,time)
  level.exponentialRampToValueAtTime(.0001,time+tail)
 }
 return {
  start(){clearTimeout(sleepTimer);ctx.resume().catch(()=>{})},
  mute(){
   master.gain.setTargetAtTime(0,ctx.currentTime,.024)
   lastTime=-1
   clearTimeout(sleepTimer)
   sleepTimer=setTimeout(()=>{if(ctx.state==='running')ctx.suspend().catch(()=>{})},180)
  },
  update(k,on,time=ctx.currentTime){
   const set=(p,v,t=.035)=>p.setTargetAtTime(v,time,t)
   const changed=model!==k.model
   if(changed){
    model=k.model;engine.setPeriodicWave(waves[model])
   }
   const [,pipe,air,cutoff,whine]=profiles[model]
   const e=k.env,r=k.rpm/k.spec.red,two=k.spec.cycle===2
   const speed=Math.abs(k.u),moving=Math.min(1,speed/9)
   const firing=k.rpm/(two?60:120)
   const rough=(.002+.009*(1-r)**2)*(Math.sin(time*39)+.47*Math.sin(time*61))
   const cut=k.shiftCut>0?.06:r>.987?.59+.39*Math.sin(time*95):1
   const load=k.gas*cut
   if(!changed&&lastTime>=0&&time-lastTime<.15){
    if(k.gear!==gear)burst(clack.level,.46,time,.065)
    if(lastGas>.55&&k.gas<=.55&&r>.51)burst(pop.level,two?.34:.49,time,.15)
   }
   gear=k.gear;lastTime=time;lastGas=k.gas
   set(master.gain,on?.54:0)
   set(engine.frequency,firing*(1+rough),k.shiftCut>0?.011:.018)
   set(body.frequency,pipe*(.83+.37*r))
   set(combustion.gain,(.21+.18*r+.42*load)*(.42+.58*cut),.012)
   set(tone.frequency,cutoff*(.27+.42*r+.4*load),.018)
   set(intake.frequency,air*(.65+.54*r))
   set(intake.level,.012+.21*load+.055*r)
   set(mechanical.frequency,1050+speed*38)
   set(mechanical.level,moving*(.024+.052*k.brake+(model===3?.02:0)))
   set(axle.frequency,Math.abs(k.rim)/(2*Math.PI*k.spec.rad)*k.spec.setup.sprocket)
   set(chain.gain,moving*whine*(.75+.45*load))
   set(spray.level,.065*e.rain+.095*moving*(e.wet+e.puddle))
   set(wind.level,Math.min(.28,speed*.007))
   set(skid.level,(k.locked?.74:k.slip*.46)*(1-.55*e.wet)*Math.min(1,speed/6))
   set(skid.frequency,1910-k.slip*430+Math.sin(time*17)*107)
   set(bump.frequency,k.impact>.08?145:k.onKerb?106:72)
   set(bump.level,(k.onKerb||k.grass?.7:0)*moving+2*k.impact,.014)
  }
 }
}
