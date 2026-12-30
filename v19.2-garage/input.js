import {phoneDemand} from './driver.js'
import {LeanFilter,screenLean} from './steering.js'
import {clamp} from './track.js'
export function pedalValue(y,rect,legacy,start){
 return clamp(legacy?1-(y-start)/(.72*rect.height):(.92-(y-rect.top)/rect.height)/.84,0,1)
}
const $=id=>document.getElementById(id)
export function devices(opts,put,toast,actions){
 let previous=[],lastPulse=0,permission=false,listening=false,epoch=0
 const lean=new LeanFilter()
 let lastUI=-Infinity,lastActive=null,watchdog,deadline=Infinity
 const tiltAt=now=>opts.steering?phoneDemand(lean.read(now,opts),!!opts.precision):0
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
  $('sensorInfo').textContent=silent(now)?'暂未收到方向数据，可用左侧方向盘滑动转向。':
   lean.zero==null?'握稳手机，正在校正…':
   '倾角 '+lean.deg.toFixed(1)+'°　转向输入 '+(demand===0?'居中':(demand>0?'右 ':'左 ')+Math.abs(demand)+'%')
 }
 function orient(ev){
  if(!opts.steering||!Number.isFinite(ev.gamma)||!Number.isFinite(ev.beta))return
  const dir=screen.orientation?.angle??window.orientation??0,now=performance.now()
  // Events queued behind a slow frame may be dispatched together.
  // Reject epoch-based timestamps on older browsers.
  const time=ev.timeStamp>0&&ev.timeStamp<=now&&now-ev.timeStamp<3000?ev.timeStamp:now
  lean.push(screenLean(ev.beta,ev.gamma,dir),dir,time)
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
  lean.reset();waitForSensor();preview()
  if(actions.live())toast('请平稳握住手机片刻，重新校正中位',950)
 }
 $('zero').onclick=$('centerTilt').onclick=calibrate
 async function enable(){
  const info=$('sensorInfo')
  // Opening settings and then starting a session must keep a manually
  // calibrated neutral. A screen rotation still resets it in LeanFilter.
  if(opts.steering&&listening){preview();return}
  const id=++epoch
  listening=false;lean.reset();clearTimeout(watchdog)
  $('tiltMeter').style.setProperty('--turn','0%')
  removeEventListener('deviceorientation',orient)
  if(!opts.steering){info.textContent='';$('zero').hidden=true;lastActive=null;return}
  try{
   let sensor=window.DeviceOrientationEvent
   if(!sensor||!window.isSecureContext)throw Error()
   if(!permission&&sensor.requestPermission&&await sensor.requestPermission()!=='granted')throw Error()
   if(id!==epoch)return
   permission=true;listening=true
   addEventListener('deviceorientation',orient)
   info.textContent='将手机保持在习惯的驾驶角度。可点校正重新设为正中。'
   waitForSensor()
  }catch{
   if(id!==epoch)return
   opts.steering=0;$('steering').value=0;put('opts',JSON.stringify(opts));$('tiltTools').hidden=true
   info.textContent='无法读取方向传感器，已改用滑动转向。'
   if(actions.live())toast(info.textContent)
  }
 }
 function read(){
  let pads
  try{pads=navigator.getGamepads?.()}catch{}
  const pad=pads&&Array.from(pads).find(p=>p?.connected)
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
  if(!opts.vibrate||!navigator.vibrate||now-lastPulse<140)return
  let len=k.impact>.25?55:k.locked?24:k.onKerb&&Math.abs(k.u)>3?12:0
  if(len){lastPulse=now;try{navigator.vibrate(len)}catch{}}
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
