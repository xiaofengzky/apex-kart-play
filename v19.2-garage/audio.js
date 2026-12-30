// A synthesized combustion pulse train, band-pass tyre noise and speed-dependent air.
export function makeSound(){
 const ctx=new (window.AudioContext||window.webkitAudioContext)(),master=ctx.createGain(),motor=ctx.createGain()
 const comp=ctx.createDynamicsCompressor()
 comp.threshold.value=-6;comp.knee.value=12;comp.ratio.value=8;comp.attack.value=.004;comp.release.value=.12
 master.gain.value=0;master.connect(comp).connect(ctx.destination)
 const tone=ctx.createBiquadFilter()
 tone.type='lowpass';tone.frequency.value=900;tone.Q.value=.32
 motor.connect(tone).connect(master)
 let gen=ctx.createOscillator(),over=ctx.createOscillator(),detail=ctx.createGain()
 let re=new Float32Array(49),im=new Float32Array(49)
 for(let i=1;i<49;i++){im[i]=Math.exp(-i/15)*(.7+.3*Math.sin(i*1.47));re[i]=im[i]*Math.sin(i*.32)}
 gen.setPeriodicWave(ctx.createPeriodicWave(re,im));gen.connect(motor);gen.start()
 over.type='triangle';over.connect(detail).connect(motor);detail.gain.value=.21;over.start()
 let noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),src=ctx.createBufferSource()
 let data=noise.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
 src.buffer=noise;src.loop=true;src.start()
 function band(freq,q){
  let f=ctx.createBiquadFilter(),gain=ctx.createGain();f.type='bandpass';f.frequency.value=freq;f.Q.value=q;gain.gain.value=0
  src.connect(f).connect(gain).connect(master);return {f,gain}
 }
 let spray=band(3440,.75),exhaust=band(160,3.8),wind=band(430,.9),skid=band(1860,13),bump=band(94,1.8),intake=band(620,2.4),chain=band(2300,6)
 let limiter=ctx.createGain(),axle=ctx.createOscillator();axle.type="triangle";axle.connect(limiter).connect(master);limiter.gain.value=0;axle.start()
 function set(p,v,t=.042){p.setTargetAtTime(v,ctx.currentTime,t)}
 let sleepTimer=0
 return {start(){clearTimeout(sleepTimer);ctx.resume().catch(()=>{})},mute(){set(master.gain,0);clearTimeout(sleepTimer);sleepTimer=setTimeout(()=>{if(ctx.state==='running')ctx.suspend().catch(()=>{})},180)},update(k,on){
  let freq=k.rpm/(k.spec.cycle===2?60:120)*(1+.009*Math.sin(ctx.currentTime*24))
  set(master.gain,on?.53:0);set(gen.frequency,freq,.022);set(over.frequency,freq*(k.spec.cycle===2?2.03:4.05))
  let load=k.gas*(k.rpm>k.spec.red*.994?.56:1),motion=Math.min(1,Math.abs(k.rim)/9)
  const e=k.env,cut=k.rpm>=k.spec.red*.987?.65+.34*Math.sin(ctx.currentTime*81):1
  load*=k.shiftCut>0?.08:cut
  set(spray.gain.gain,.08*e.rain+.08*motion*(e.wet+e.puddle))
  set(exhaust.f.frequency,79+freq*(k.spec.cycle===2?1.3:3))
  set(exhaust.gain.gain,(.02+.1*load)*(.44+motion)+.035*Math.abs(k.slide||0))
  set(motor.gain,.112+.247*load);set(tone.frequency,(k.spec.cycle===2?920:365)+freq*5.3+785*load)
  set(intake.f.frequency,235+freq*(k.spec.cycle===2?3.1:8.3));set(intake.gain.gain,.016+.14*load)
  set(chain.f.frequency,1100+Math.abs(k.u)*37);set(chain.gain.gain,motion*(.026+.057*k.brake))
  set(axle.frequency,Math.abs(k.rim)/(6.283*k.spec.rad)*k.spec.setup.sprocket)
  set(limiter.gain,motion*(k.spec.cycle===2?.014:.008))
  set(bump.f.frequency,k.impact>.08?145:k.onKerb?106:72)
  set(wind.gain.gain,Math.abs(k.u)*.009);set(skid.gain.gain,(k.locked?.84:k.slip*.53)*(1-.55*e.wet)*Math.min(1,Math.abs(k.u)/6))
  set(skid.f.frequency,1930-k.slip*419+Math.sin(ctx.currentTime*17)*125)
  set(bump.gain.gain,(k.onKerb||k.grass?.77:0)*Math.min(1,Math.abs(k.u)/8)+2*k.impact,.014)
 }}
}
