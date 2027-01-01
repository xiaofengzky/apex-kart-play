import {phoneDemand} from './driver.js'
import {LeanFilter,screenLean,motionLean} from './steering.js'
import {clamp} from './track.js'
export function pedalValue(y,rect,legacy,start){
 if(legacy===2){
  const x=clamp((.96-(y-rect.top)/rect.height)/.9,0,1)
  return x*(.46+.54*x)
 }
 return clamp(legacy?1-(y-start)/(.72*rect.height):(.92-(y-rect.top)/rect.height)/.84,0,1)
}
const $=id=>document.getElementById(id)
export function devices(opts,put,toast,actions){
 let previous=[],lastPulse=0,listening=0,epoch=0,source='',motionAfter=0
 let actuator
 const lean=new LeanFilter()
 let lastUI=-Infinity,lastActive=null,watchdog,deadline=Infinity
 function tiltAt(now){
  const value=opts.steering?phoneDemand(lean.read(now,opts),opts.precision??false):0
  return value&&opts.invertTilt?-value:value
 }
 const silent=now=>lean.last===-Infinity?now>=deadline:now-lean.last>=450
 function waitForSensor(){
  deadline=performance.now()+2200
  clearTimeout(watchdog)
  watchdog=setTimeout(()=>{
   if(!opts.steering||!silent(performance.now()))return
   preview()
   if(actions.live())toast($('sensorInfo').textContent)
  },2200)
 }
 function preview(now=performance.now()){
  const demand=Math.round(100*tiltAt(now))
  $('tiltMeter').style.setProperty('--turn',demand*.5+'%')
  if(!opts.steering)return
  $('sensorInfo').textContent=silent(now)?'未收到方向数据。请检查浏览器的设备方向权限，或用左侧方向盘滑动转向。':
   lean.zero==null?'握稳手机，等显示「居中」后再左右倾斜。':
   source+' · 倾角 '+(Math.abs(lean.deg)<.05?0:lean.deg).toFixed(1)+'°　转向输入 '+(demand===0?'居中':(demand>0?'右 ':'左 ')+Math.abs(demand)+'%')
 }
 function sample(ev){
  if(!opts.steering||!listening)return
  const dir=screen.orientation?.angle??window.orientation??0,now=performance.now()
  const motion=ev.type==='devicemotion'
  if(motion&&now<motionAfter)return
  const name=motion?'加速度计':'方向传感器'
  // Never interleave two input streams. Prefer orientation at startup,
  // then stick to the selected stream until it stops delivering samples.
  if(source&&source!==name&&!silent(now))return
  if(!motion&&(!Number.isFinite(ev.gamma)||!Number.isFinite(ev.beta)))return
  const angle=motion?motionLean(ev.accelerationIncludingGravity,dir):screenLean(ev.beta,ev.gamma,dir)
  if(!Number.isFinite(angle))return
  source=name
  // Events queued behind a slow frame may be dispatched together.
  // Reject epoch-based timestamps on older browsers.
  const time=ev.timeStamp>0&&ev.timeStamp<=now&&now-ev.timeStamp<3000?ev.timeStamp:now
  lean.push(angle,dir,time,opts.precision===2)
  if(now-lastUI>70&&!$('options').hidden&&!$('overlay').hidden){
   preview(now)
   lastUI=now
   clearTimeout(watchdog)
   watchdog=setTimeout(()=>{
    if(opts.steering&&performance.now()-lean.last>=450&&!$('options').hidden&&!$('overlay').hidden)preview()
   },560)
  }
 }
 function calibrate(){
  if(!listening)return enable()
  source='';lean.reset();waitForSensor();preview()
  if(actions.live())toast('请平稳握住手机片刻，重新校正中位',950)
 }
 $('zero').onclick=$('centerTilt').onclick=calibrate
 async function enable(){
  const info=$('sensorInfo')
  // Opening settings and then starting a session must keep a manually
  // calibrated neutral. A screen rotation still resets it in LeanFilter.
  if(opts.steering&&listening===opts.steering){preview();return}
  const id=++epoch
  listening=0;source='';lean.reset();clearTimeout(watchdog)
  $('tiltMeter').style.setProperty('--turn','0%')
  removeEventListener('deviceorientation',sample)
  removeEventListener('devicemotion',sample)
  if(!opts.steering){info.textContent='';$('zero').hidden=true;lastActive=null;return}
  function fallback(reason){
   opts.steering=0;$('steering').value=0;put('opts',JSON.stringify(opts));$('tiltTools').hidden=true
   info.textContent=reason+'已改用滑动转向。'
   if(actions.live())toast(info.textContent)
  }
  if(!window.isSecureContext)return fallback('重力感应需要用 HTTPS 链接打开游戏。')
  const orientation=opts.steering===1&&(window.DeviceOrientationEvent||'ondeviceorientation' in window)
  const motion=window.DeviceMotionEvent||'ondevicemotion' in window
  if(!orientation&&!motion)return fallback(opts.steering===2?'浏览器未提供加速度计接口。':'浏览器未提供方向或运动接口。')
  async function permit(sensor){
   if(!sensor)return false
   if(typeof sensor.requestPermission!=='function')return true
   try{return await sensor.requestPermission()==='granted'}
   catch{return null}
  }
  // Start both requests in the original user gesture, before any await.
  const [orientOK,motionOK]=await Promise.all([permit(orientation),permit(motion)])
  if(id!==epoch)return
  if(!orientOK&&!motionOK){
   if(orientOK===null||motionOK===null){
    info.textContent='未完成授权，请点「校正」重试，或检查浏览器的设备方向权限。'
    if(actions.live())toast(info.textContent)
    return
   }
   return fallback('传感器权限未获允许，请检查浏览器的设备方向权限。')
  }
  listening=opts.steering
  motionAfter=performance.now()+(orientOK?450:0)
  if(orientOK)addEventListener('deviceorientation',sample)
  if(motionOK)addEventListener('devicemotion',sample)
  waitForSensor();preview()
 }
 function read(){
  let pads
  try{pads=navigator.getGamepads?.()}catch{}
  const pad=pads&&Array.from(pads).find(p=>p?.connected)
  actuator=pad?.vibrationActuator
  const b=i=>pad?.buttons[i]?.value??0
  for(let [i,fn] of [[4,()=>actions.shift?.(-1)],[5,()=>actions.shift?.(1)],[9,actions.pause],[3,actions.view],[2,actions.rewind]]){
   let down=b(i)>.55
   if(down&&!previous[i]&&actions.live())queueMicrotask(fn)
   previous[i]=down
  }
  let v=pad?.axes[0]||0,axis=Math.sign(v)*clamp((Math.abs(v)-.045)/.955,0,1)
  const now=performance.now(),active=!!opts.steering&&now-lean.last<450
  if(active&&now-lastUI>80){
   const amount=tiltAt(now)
   $('zero').textContent=lean.zero==null?'握稳校正中…':'校正 · '+(amount>0?'右 ':amount<0?'左 ':'')+Math.abs(lean.deg).toFixed(1)+'°'
   $('zero').style.setProperty('--turn',amount*50+'%')
   lastUI=now
  }
  if(active!==lastActive){
   $('zero').hidden=!active
   $('steer').querySelector('span').textContent=active?'倾斜转向':'左右滑动'
   lastActive=active
  }
  return {steer:axis,tilt:active?tiltAt(now):0,gas:Math.max(b(7),b(0)),brake:Math.max(b(6),b(1))}
 }
 function haptics(k){
  let now=performance.now()
  if(!opts.vibrate||now-lastPulse<115)return
  const speed=Math.abs(k.u)
  const len=k.impact>.25?55:k.locked?24:k.shiftCut>.024?18:k.landing>.22?20:
   speed<3?0:k.onKerb||k.shock>.58?12:k.rearScrub>.68?16:k.frontScrub>.75?7:0
  if(!len)return
  lastPulse=now
  try{
   if(actuator?.playEffect){
    actuator.playEffect('dual-rumble',{duration:len*2,startDelay:0,weakMagnitude:Math.min(1,len/22),strongMagnitude:Math.min(1,(len/40)**2)})?.catch(()=>{})
   }else navigator.vibrate?.(len)
  }catch{}
 }
 let editor=$('miniPad'),sel='steer',pad=opts.pad??={}
 function resize(){
  const portrait=innerWidth<innerHeight
  const W=editor.clientWidth||320,H=editor.clientHeight||140
  for(let b of editor.children){
   const id=b.dataset.pad,el=$(id)
   const p=pad[id]||{size:100}
   let scale=p.size/100,offX=p.x!=null?p.x*innerWidth:0,offY=p.y!=null?p.y*innerHeight:0
   el.style.transform=''
   const r=el.getBoundingClientRect()
   if(r.width){
    let w=r.width*scale,h=r.height*scale
    let x=clamp(offX||r.left+r.width/2,w/2+4,innerWidth-w/2-4)
    let y=clamp(offY||r.top+r.height/2,h/2+56,innerHeight-h/2-4)
    el.style.transform='translate('+(x-r.left-r.width/2)+'px,'+(y-r.top-r.height/2)+'px) scale('+scale+')'
   }
   let d=portrait?[.19,.85,.69,.88,.88,.86]:[.115,.77,.80,.81,.928,.79],j=['steer','brake','gas'].indexOf(id)*2
   b.style.left=(p.x??d[j])*100+'%';b.style.top=(p.y??d[j+1])*100+'%'
   b.style.transform='translate(-50%,-50%) scale('+scale+')';b.classList.toggle('selected',id===sel)
  }
  $('padSize').value=pad[sel]?.size||100;$('padPct').textContent=$('padSize').value+'%'
 }
 for(let b of editor.children){
  b.onpointerdown=e=>{sel=b.dataset.pad;b.setPointerCapture(e.pointerId);resize()}
  b.onpointermove=e=>{
   if(!b.hasPointerCapture(e.pointerId))return
   const r=editor.getBoundingClientRect(),p=pad[sel]??={size:100}
   p.x=clamp((e.clientX-r.x)/r.width,.07,.93);p.y=clamp((e.clientY-r.y)/r.height,.22,.86)
   resize()
  }
 }
 $('padSize').oninput=e=>{(pad[sel]??={}).size=+e.target.value;resize()}
 $('resetPad').onclick=()=>{pad=opts.pad={};resize()}
 addEventListener('resize',resize)
 return {enable,read,haptics,resize,calibrate,preview,tiltAt}
}
