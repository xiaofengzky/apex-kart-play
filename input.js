import {clamp} from './track.js'
export function pedalValue(y,rect,legacy,start){
 return clamp(legacy?1-(y-start)/(.72*rect.height):(.92-(y-rect.top)/rect.height)/.84,0,1)
}
const $=id=>document.getElementById(id)
export function devices(opts,put,toast,actions){
 let neutral=null,reading=null,tilt=0,last=0,orientation=0,previous=[],lastPulse=0,permission=false
 function orient(ev){
  if(ev.gamma==null||ev.beta==null)return
  const dir=screen.orientation?.angle??window.orientation??0
  if(orientation!==dir){neutral=null;orientation=dir}
  const r=Math.PI/180,b=ev.beta*r,g=ev.gamma*r,d=dir*r
  // Project gravity onto the current screen's horizontal axis.
  const x=Math.sin(g)*Math.cos(b)*Math.cos(d)+Math.sin(b)*Math.sin(d)
  reading=Math.asin(clamp(x,-1,1))/r
  neutral??=reading;last=performance.now()
  let a=reading-neutral
  tilt=Math.sign(a)*clamp((Math.abs(a)-1.2)/28,0,1)
 }
 function calibrate(){neutral=reading;tilt=0;toast('已校正方向',1100)}
 $('zero').onclick=calibrate
 async function enable(){
  const info=$('sensorInfo')
  if(!opts.steering){removeEventListener('deviceorientation',orient);neutral=null;return}
  try{
   let sensor=window.DeviceOrientationEvent
   if(!sensor||!window.isSecureContext)throw Error()
   if(!permission&&sensor.requestPermission&&await sensor.requestPermission()!=='granted')throw Error()
   permission=true;neutral=null;last=0
   addEventListener('deviceorientation',orient)
   info.textContent='将手机保持在习惯的驾驶角度。可点校正重新设为正中。'
   setTimeout(()=>{if(opts.steering&&!last){info.textContent='没有收到方向数据，已回退到滑动转向。';if(actions.live())toast(info.textContent)}},2200)
  }catch{
   opts.steering=0;$('steering').value=0
   info.textContent='无法读取方向传感器，已改用滑动转向。'
   if(actions.live())toast(info.textContent)
  }
 }
 function read(){
  let pads
  try{pads=navigator.getGamepads?.()}catch{}
  const pad=pads&&Array.from(pads).find(p=>p?.connected)
  const b=i=>pad?.buttons[i]?.value??0
  for(let [i,fn] of [[9,actions.pause],[3,actions.view],[2,actions.rewind]]){
   let down=b(i)>.55
   if(down&&!previous[i]&&actions.live())queueMicrotask(fn)
   previous[i]=down
  }
  let v=pad?.axes[0]||0,axis=Math.sign(v)*clamp((Math.abs(v)-.07)/.93,0,1)
  const active=!!opts.steering&&last>0&&performance.now()-last<1400
  $('zero').hidden=!active
  return {steer:axis||(active?tilt:0),gas:Math.max(b(7),b(0)),brake:Math.max(b(6),b(1))}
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
 return {enable,read,haptics,resize}
}
