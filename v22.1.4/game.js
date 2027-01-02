import {createRace} from './race.js'
import {pages} from './display.js'
import {skinId,skinVehicle,bindSkins} from './liveries.js'
import {cleanSeat,seatEditor} from './seat.js'
import {prepare} from './contact.js'
import {conditions,skies,lights} from './conditions.js'
import {keyWheel,demand,thumbWheel} from './driver.js'
import {tiltDefaults,upgradeTilt} from './steering.js'
import {devices,pedalValue} from './input.js'
import {Drive,grid,drillTick,labels,recall,remember,replayPose,RaceCapture,raceArchive} from './session.js'
import {review} from './telemetry.js'
import {garage} from './garage.js'
import {kartKey,fourStrokeCC,rentalCC,cleanSetup,tyreColor,tyreLabels,RAIN} from './dynamics.js'
import {Runs} from './runs.js'
import {clamp,angle} from './track.js'
import {reset,advance,recover,specs,step,specFor} from './physics.js'
import {makeSound} from './audio.js'
import {availableDrivers,setDriverKey} from './drivers.js'
import {frameGate,performanceMeter} from './performance.js'
const $=id=>document.getElementById(id)
import {circuit,layoutCount,stageTrack,cancelTrack} from './circuits.js'
const tracks=Array.from({length:layoutCount},(_,i)=>circuit(i)),local=tracks.length
let drive,hardware,external={gas:0,brake:0,steer:0},playing,returnTo,group,reviewToken=0,failStore=false
let opts={weather:0,light:0,mode:0,corner:0,fov:65,invertTilt:false,steering:0,pedal:0,vibrate:true,motion:true,ghost:true,precision:2,manual:0,model:0,layout:2,driver:'driver',...tiltDefaults,assist:1,quality:1,perspective:0,soundOn:true}
let race=null,raceConfig=null,practice=null,raceCapture=null,lastRace=null,raceReviewStamp=null,replayContext=null,replayReturn=null
function get(key){try{return localStorage.getItem('apex25.'+key)}catch{}}
function put(key,value){
 if(key==='opts'&&practice)value=JSON.stringify({...opts,...practice})
 try{localStorage.setItem('apex25.'+key,value)}catch{}}
Object.assign(opts,{simulation:1,lens:0,lookAhead:true,bodyMode:1,motionGain:matchMedia('(pointer:coarse)').matches?45:75,hudMode:0,dashPage:0,engineVol:85,roadVol:75,fpsLimit:0,showPerf:false,preload:true,garage3D:!window.apexAppleTouch})
try{Object.assign(opts,JSON.parse(get('opts')))}catch{}
// V21.3.3 auto-saved garage3D=false on Apple touch devices. Keep that
// legacy preference intact for old links and remember new explicit choices.
const garageKey=window.apexAppleTouch?'appleGarage3D':'garage3D'
const query=new URL(location.href).searchParams
const requested=query.get('course')
if(requested==='hanjiang'||requested==='hanjiang-reverse'){
 opts.layout=requested==='hanjiang'?0:tracks[0].opposite
}
let skipShowroom=query.get('lite')==='1'
function garageEnabled(){return opts[garageKey]!==false&&!skipShowroom}
function garageFallback(){
 if(!garageEnabled())return
 skipShowroom=true
 $('menu').setAttribute('data-static','')
 tiltUI()
 if(!$('menu').hidden)screenNotice('已切换到静态车库，可直接开跑。')
}
window.addEventListener('apex:garage-fallback',garageFallback)
function syncGarage(){
 const show=garageEnabled()
 $('menu').toggleAttribute('data-static',!show)
 if(show)import('./showroom.js').catch(garageFallback)
}
if(![0,30,60,90,120].includes(opts.fpsLimit))opts.fpsLimit=0
const meter=performanceMeter($('world'),$('play'))
const drawFrame=frameGate()
upgradeTilt(opts)
opts.seats=specs.map((_,model)=>cleanSeat(opts.seats?.[model]))
let storage
try{storage=window.localStorage}catch{}
let run,historyKey,modCar=null,modelRev=0
opts.engineCC=fourStrokeCC(opts.engineCC)
opts.rentalCC=rentalCC(opts.rentalCC)
const currentCC=(model=opts.model)=>model===0?opts.rentalCC:opts.engineCC
const vehicleKey=()=>kartKey(opts.model,currentCC())
function loadSetup(m,cc){
 let cfg
 try{cfg=JSON.parse(get('tune.'+kartKey(m,cc)))}catch{}
 return cleanSetup(m,{...cfg,engineCC:cc})
}
const sportSetups=new Map([206,225,270].map(cc=>[cc,loadSetup(2,cc)]))
const rentalSetups=new Map([200,270].map(cc=>[cc,loadSetup(0,cc)]))
const setups=specs.map((_,m)=>m===0?rentalSetups.get(opts.rentalCC):m===2?sportSetups.get(opts.engineCC):loadSetup(m))
if(!Number.isInteger(opts.model)||!specs[opts.model])opts.model=0
// Keep laps from the prior physics versions available for comparison.
const physicsVersion=()=>opts.simulation===0?'g193':'g210'
const lapKey=(version=physicsVersion())=>['apex25',version,track?.code||opts.layout,vehicleKey(),opts.weather,opts.light,opts.assist,opts.model===3?opts.manual:0].join('.')
if(!Number.isInteger(opts.layout)||!tracks[opts.layout])opts.layout=2
let best=0,track,k,scene,sound,status='menu',last=0,remainder=0,rendered='',toastTimer,frameId=0
function fmt(time){
 if(!time)return '–:––.–––'
 let m=Math.round(time*1000)
 return Math.floor(m/60000)+':'+String(Math.floor(m/1000)%60).padStart(2,'0')+'.'+String(m%1000).padStart(3,'0')
}
bindSkins()
document.addEventListener('apex:skin-import',()=>{modelRev++})
let preloadTimer
function preloadSelected(){
 clearTimeout(preloadTimer)
 const menu=$('menu')
 if(status!=='menu'||menu.hidden)return
 if(!menu.classList.contains('showroom-ready')||
   (window.apexAppleTouch&&!menu.hasAttribute('data-garage-complete'))){
  if(menu.hasAttribute('data-static'))stageTrack(null)
  return
 }
 const network=navigator.connection
 if(!opts.preload||network?.saveData||['slow-2g','2g'].includes(network?.effectiveType)){
  stageTrack(null)
  return
 }
 preloadTimer=setTimeout(()=>{
  if(status==='menu'&&!document.hidden)stageTrack(track).catch(()=>{}) // retry on Start
 },350)
}
new MutationObserver(preloadSelected).observe($('menu'),{attributes:true,attributeFilter:['class','data-garage-complete','data-static']})
function refresh(){
 const previous=track
 track=tracks[opts.layout]||tracks[0]
 if(track!==previous)preloadSelected()
 if(track.turns[opts.corner]==null)opts.corner=0
 if(!track.turns.length&&opts.mode===2)opts.mode=0
 $('modeLabel').textContent=opts.mode===2?'单弯 · T'+(opts.corner+1):labels[opts.mode]
 $('envLabel').textContent=lights[opts.light]+' · '+skies[opts.weather]+(setups[opts.model].compound===RAIN?' · 雨胎':'')
 $('conditions').querySelector('use').setAttribute('href',opts.weather>=2?'#rain':'#sun')
 group=[physicsVersion(),track.code??opts.layout,vehicleKey(),opts.model===3?opts.manual:0].join('.')
 if(lapKey()!==historyKey){historyKey=lapKey();run=new Runs(historyKey,track.length,storage)}
 best=run.pb?.time||0
 $('courseName').textContent=track.label||'汉江湾卡丁车场'
 $('ghostBtn').textContent='幽灵车 · '+(opts.ghost?'开':'关')
 $('summary').textContent=(track.version||'自定义')+' · '+Math.round(track.length)+' m'
 document.querySelectorAll('[data-model]').forEach(el=>el.setAttribute('aria-pressed',opts.model===Number(el.dataset.model)))
 skinVehicle(opts.model,vehicleKey(),modCar)
 $('displacement').textContent=opts.engineCC
 $('rentalDisplacement').textContent=opts.rentalCC
 for(const b of $('rentalEngines').children)b.setAttribute('aria-pressed',Number(b.dataset.rentalCc)===opts.rentalCC)
 for(const b of $('engines').children)b.setAttribute('aria-pressed',Number(b.dataset.cc)===opts.engineCC)
 $('raceName').textContent=modCar?.rigged?'HIKC 125':'单速竞技'
 $('record').textContent=opts.mode===2?'单弯循环练习':best?'个人最佳　'+fmt(best):''
 $('best').textContent=fmt(best)
 $('snd').querySelector('use').setAttribute('href',opts.soundOn?'#sound':'#muted')
 $('snd').setAttribute('aria-label',opts.soundOn?'关闭音效':'打开音效')
 $('snd').querySelector('span').textContent=opts.soundOn?'开':'关'
 put('opts',JSON.stringify(opts))
}
refresh()
let mapCache=[]
function mapImage(course){
 let c=document.createElement('canvas');c.width=480;c.height=215
 let ctx=c.getContext('2d'),x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
 for(let p of course.pts){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);z0=Math.min(z0,p.z);z1=Math.max(z1,p.z)}
 let s=Math.min(445/(x1-x0),179/(z1-z0))
 let xy=(x,z)=>[240+(x-(x0+x1)*.5)*s,107+(z-(z0+z1)*.5)*s]
 ctx.beginPath();for(let p of course.pts)ctx.lineTo(...xy(p.x,p.z))
 ctx.closePath();ctx.lineJoin='round';ctx.lineWidth=17;ctx.strokeStyle='#0b141bb0';ctx.stroke();ctx.lineWidth=9;ctx.strokeStyle='#fff';ctx.stroke()
 let p=course.pts[0];ctx.save();ctx.translate(...xy(p.x,p.z));ctx.rotate(p.h);ctx.fillStyle='#84c5ff';ctx.fillRect(-4,-13,8,26);ctx.restore()
 if(course.id==='hanjiang'){
  for(const fraction of [.135,.317,.582,.794,.955]){
   const p=course.at(Math.round(fraction*course.n))
   ctx.save();ctx.translate(...xy(p.x,p.z));ctx.rotate(p.h)
   ctx.beginPath();ctx.moveTo(12,0);ctx.lineTo(-8,-9);ctx.lineTo(-4,0);ctx.lineTo(-8,9);ctx.closePath()
   ctx.strokeStyle='#092f54';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#60b9ff';ctx.fill();ctx.restore()
  }
 }
 return {c,xy}
}
mapCache=tracks.map(mapImage)
function drawMap(ghost){
 const data=mapCache[opts.layout],c=$('map').getContext('2d')
 c.clearRect(0,0,480,215);c.drawImage(data.c,0,0)
 if(race)for(const car of race.entries){
  if(car===race.player)continue
  c.fillStyle=car.color;c.beginPath();c.arc(...data.xy(car.k.x,car.k.z),9,0,2*Math.PI);c.fill();c.strokeStyle='#121c28';c.lineWidth=3;c.stroke()
 }
 if(ghost){c.fillStyle='#66edff';c.beginPath();c.arc(...data.xy(ghost.x,ghost.z),11,0,2*Math.PI);c.fill();c.strokeStyle='#151f25';c.lineWidth=3;c.stroke()}
 c.save();c.translate(...data.xy(k.x,k.z));c.rotate(k.h)
 c.beginPath();c.moveTo(19,0);c.lineTo(-12,-13);c.lineTo(-7,0);c.lineTo(-12,13);c.closePath();c.fillStyle='#8acbff';c.lineWidth=5;c.strokeStyle='#071729';c.stroke();c.fill();c.restore()
}
function open(id,title){
 $('overlay').hidden=false;$('heading').textContent=title
 document.querySelector('section').classList.toggle('large',['garagePanel','modPanel','stage','lab'].includes(id))
 for(let panel of ['raceGrid','raceResult','options','routes','paused','garagePanel','modPanel','stage','lab'])$(panel).hidden=id!==panel
 document.querySelector('section').scrollTop=0
}
function close(){
 if(status==='results'){if(!$('lab').hidden){reviewToken++;showRaceResults()}else leave();return}
 reviewToken++
 if(!$('lab').hidden){$('lab').replaceChildren();$('lab').hidden=true}
 put('opts',JSON.stringify(opts))
 if(status==='pause'&&$('paused').hidden){pause();return}
 $('overlay').hidden=true
 if(!$('modPanel').hidden)$('modPanel').replaceChildren()
 if(status==='pause')resume()
}
const controls=['simulation','motionGain','bodyMode','lookAhead','lens','manual','precision','quality','fpsLimit','hudMode','dashPage','engineVol','roadVol','showPerf','garage3D','preload','assist','perspective','sensitivity','soundOn','fov','motion','steering','invertTilt','pedal','vibrate','tiltFull','tiltDead']
function tiltUI(){
 $('engineVal').textContent=opts.engineVol+'%'
 $('roadVal').textContent=opts.roadVol+'%'
 $('engineVol').disabled=$('roadVol').disabled=!opts.soundOn
 $('bodyMode').parentElement.hidden=opts.simulation===0
 $('motionGain').parentElement.hidden=!opts.motion||opts.simulation===0
 $('lens').parentElement.hidden=opts.perspective!==2
 $('garage3D').checked=garageEnabled()
 $('preload').disabled=!$('garage3D').checked
 $('tiltTools').hidden=!opts.steering
 $('tiltLockText').textContent=opts.tiltFull+'°'
 $('tiltDeadText').textContent=opts.tiltDead+'°'
}
$('resetTilt').onclick=()=>{
 Object.assign(opts,tiltDefaults,{invertTilt:false})
 $('invertTilt').checked=false
 for(const key of Object.keys(tiltDefaults))$(key).value=opts[key]
 $('pct').textContent=opts.sensitivity+'%'
 tiltUI();hardware.preview();refresh()
}
const driverList=availableDrivers()
if(driverList.length){
 if(!driverList.some(d=>d.id===opts.driver))opts.driver=driverList[0].id
 $('driverRow').hidden=false
 const sel=$('driverSkin')
 for(const d of driverList){
  const o=document.createElement('option');o.value=d.id;o.textContent=d.label;sel.append(o)
 }
 sel.value=opts.driver
 sel.oninput=()=>{
  opts.driver=sel.value
  setDriverKey(opts.driver)
  refresh()
 }
 addEventListener('apex:driver',e=>{
  if(typeof e.detail==='string'&&driverList.some(d=>d.id===e.detail)){
   opts.driver=e.detail
   sel.value=e.detail
   put('opts',JSON.stringify(opts))
  }
 })
}
function prefs(){
 $('simulation').disabled=status!=='menu'
 $('simulation').parentElement.firstChild.textContent=status==='menu'?'车辆物理':'车辆物理 · 回车库切换'
 $('simulation').title=status==='menu'?'两版分开计时':'请回到车库切换物理版本'
 for(let key of controls){
  if($(key).type==='checkbox')$(key).checked=opts[key]
  else $(key).value=opts[key]
 }
 tiltUI()
 if(driverList.length)$('driverSkin').value=opts.driver
 $('pct').textContent=opts.sensitivity+'%';$('deg').textContent=opts.fov+'°'
 $('sensorInfo').textContent=navigator.vibrate?'':'当前浏览器无法提供震动反馈。'
 open('options','驾驶设置');hardware.resize()
 if(opts.steering)hardware.enable()
}
for(let key of controls)$(key).oninput=()=>{
 const prior=opts[key]
 if(key==='garage3D'){opts[garageKey]=$(key).checked;skipShowroom=false;syncGarage()}
 else opts[key]=$(key).type==='checkbox'?$(key).checked:Number($(key).value)
 tiltUI()
 if(key==='steering')hardware.enable()
 else if(key==='preload')preloadSelected()
 else if(opts.steering&&(key==='invertTilt'||key in tiltDefaults))hardware.preview()
 if((key==='assist'||key==='manual'&&opts.model===3)&&status==='pause'&&prior!==opts[key]){k.bad=true;if(k.drill)k.drill.invalid=true}
 $('pct').textContent=opts.sensitivity+'%';$('deg').textContent=opts.fov+'°';refresh()
 if((key==='assist'||key==='manual'&&opts.model===3)&&status==='pause'){if(race)return;run.start(k);run.cut=true;$('sensorInfo').textContent='已更改驾驶模式，本圈不计成绩。'}
}
$('course').onclick=()=>{
 open('routes','赛道布局')
 const panel=$('routes')
 panel.replaceChildren()
 function choice(i){
  const el=document.createElement('button')
  el.dataset.layout=i;el.setAttribute('aria-pressed',opts.layout===i)
  el.setAttribute('aria-label',tracks[i].label)
  el.onclick=()=>{opts.layout=i;refresh();close()}
  return el
 }
 tracks.forEach((t,i)=>{
  if(t.reverse)return
  const bay=t.id==='hanjiang',selected=bay&&opts.layout===t.opposite
  const card=bay?document.createElement('div'):choice(i)
  card.className='route'
  const label=document.createElement('span'),name=document.createElement('b'),info=document.createElement('small')
  name.textContent=bay?'汉江湾 · '+({l:'实跑长线',s:'娱乐短线',i:'北端绕岛'})[t.variant]:t.label
  info.textContent=Math.round(t.length)+' m'+(t.turns.length?' · '+t.turns.length+' 个练习段':'')
  label.append(name,info)
  const preview=mapCache[selected?t.opposite:i].c
  card.append(preview,label)
  if(bay){
   card.classList.add('bay-route')
   card.setAttribute('role','group');card.setAttribute('aria-label',name.textContent)
   const bar=document.createElement('div')
   for(const j of [i,t.opposite]){
    const btn=choice(j)
    btn.textContent=tracks[j].reverse?'反跑':'正跑'
    bar.append(btn)
   }
   card.append(bar)
   preview.onclick=label.onclick=()=>bar.children[Number(selected)].click()
  }
  panel.append(card)
 })
 const note=document.createElement('p')
 note.textContent='汉江湾长线按实跑数据重建，高差约 2.1 米。各路线、方向和车型独立计时。'
 panel.append(note)
}
$('prefs').onclick=$('tune').onclick=prefs;$('close').onclick=$('saveOpts').onclick=close
$('overlay').onclick=e=>{if(e.target===$('overlay'))close()}
const engines=$('engines'),fourStroke=$('fourStroke'),rentalEngines=$('rentalEngines'),rentalKart=$('rentalKart')
function placeEngines(){
 const garage=$('garage').getBoundingClientRect()
 for(const [panel,button] of [[engines,fourStroke],[rentalEngines,rentalKart]]){
  if(panel.hidden)continue
  const card=button.getBoundingClientRect(),x=card.left-garage.left+(card.width-panel.offsetWidth)/2
  panel.style.left=clamp(x,0,garage.width-panel.offsetWidth)+'px'
 }
}
function showEngines(show,rental=false){
 engines.hidden=!show||rental;rentalEngines.hidden=!show||!rental
 fourStroke.setAttribute('aria-expanded',!engines.hidden);rentalKart.setAttribute('aria-expanded',!rentalEngines.hidden)
 placeEngines()
}
window.addEventListener('resize',placeEngines)
for(const [button,panel] of [[fourStroke,engines],[rentalKart,rentalEngines]]){button.addEventListener('keydown',e=>{
 if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return
 e.preventDefault()
 if(panel.hidden)button.click()
 panel.querySelector('[aria-pressed="true"]').focus()
})
panel.addEventListener('keydown',e=>{
 const dir=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
 if(!dir)return
 e.preventDefault()
 const list=Array.from(panel.children)
 list[(list.indexOf(e.target)+list.length+dir)%list.length].focus()
})}
document.querySelectorAll('[data-model]').forEach(el=>el.onclick=()=>{
 opts.model=Number(el.dataset.model)
 refresh()
 showEngines(el===fourStroke&&engines.hidden||el===rentalKart&&rentalEngines.hidden,el===rentalKart)
})
for(const b of engines.children)b.onclick=()=>{
 opts.engineCC=Number(b.dataset.cc)
 setups[2]=sportSetups.get(opts.engineCC)
 window.dispatchEvent(new CustomEvent('apex:tyres',{detail:{model:2,rain:setups[2].compound===RAIN}}))
 refresh();showEngines(false);fourStroke.focus({preventScroll:true})
}
for(const b of rentalEngines.children)b.onclick=()=>{
 opts.rentalCC=rentalCC(b.dataset.rentalCc);setups[0]=rentalSetups.get(opts.rentalCC)
 window.dispatchEvent(new CustomEvent('apex:tyres',{detail:{model:0,rain:setups[0].compound===RAIN}}))
 refresh();showEngines(false);rentalKart.focus({preventScroll:true})
}
$('snd').onclick=()=>{opts.soundOn=!opts.soundOn;refresh()}
const nav=$('garageNav')
function closeTools(except){
 for(const panel of nav.querySelectorAll('details[open]'))if(panel!==except)panel.open=false
}
// Capture selection before showroom handlers stop propagation.
document.addEventListener('click',e=>{
 if($('menu').hidden)return
 if(!engines.hidden&&!e.target.closest('#engines,#fourStroke')||!rentalEngines.hidden&&!e.target.closest('#rentalEngines,#rentalKart'))showEngines(false)
 const panel=e.target.closest('#garageNav details')
 if(panel&&panel.id!=='skinPicker'&&e.target.closest('button:not(#snd)')){
  panel.querySelector('summary').focus({preventScroll:true})
  closeTools()
 }else closeTools(panel)
},true)
document.addEventListener('focusin',e=>closeTools(e.target.closest('#garageNav details')))
nav.addEventListener('keydown',e=>{
 const panel=e.target.closest('details')
 if(!panel)return
 if(e.key==='Escape'&&panel.open){
  e.preventDefault();panel.open=false;panel.querySelector('summary').focus()
 }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();panel.open=true
  const items=[...panel.querySelectorAll('button:not([hidden])')]
  const i=items.indexOf(e.target),n=items.length
  const next=e.key==='ArrowDown'?i+1:(i<0?n:i)-1
  items[next%n]?.focus()
 }
})

const screenButtons=document.querySelectorAll('.fullscreen')
const inFull=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)
let noticeTimer
function screenNotice(message){
 clearTimeout(noticeTimer)
 const notice=$('screenNotice')
 notice.textContent=message;notice.hidden=false
 noticeTimer=setTimeout(()=>notice.hidden=true,3600)
}
function syncFullscreen(){
 const full=inFull(),label=full?'退出全屏':'全屏'
 $('screenNotice').hidden=true
 for(const btn of screenButtons){
  const icon=btn.querySelector('use')
  if(icon){
   btn.title=label;btn.setAttribute('aria-label',label)
   icon.setAttribute('href',full?'#shrink':'#full')
  }else btn.textContent=full?label:'进入全屏'
 }
}
function fullscreenFailed(){
 screenNotice(inFull()?'退出全屏失败，请使用系统返回键或 Esc。':'浏览器未允许全屏，请在独立浏览器中打开游戏后重试。')
}
async function toggleFullscreen(){
 const root=document.documentElement
 const request=root.requestFullscreen||root.webkitRequestFullscreen
 const exit=document.exitFullscreen||document.webkitExitFullscreen
 try{
  if(inFull()){await exit.call(document);return}
  if(!request){screenNotice('此浏览器不支持网页全屏，请使用浏览器菜单或横屏游玩。');return}
  await request.call(root)
  try{await screen.orientation.lock('landscape')}catch{}
 }catch{fullscreenFailed()}
}
for(const btn of screenButtons)btn.onclick=toggleFullscreen
for(const type of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(type,syncFullscreen)
for(const type of ['fullscreenerror','webkitfullscreenerror'])document.addEventListener(type,fullscreenFailed)
syncFullscreen()
function toast(msg,duration=2200){
 clearTimeout(toastTimer);$('toast').textContent=msg;$('toast').hidden=!msg
 toastTimer=setTimeout(()=>$('toast').hidden=true,duration)
}
let keys=new Set(),control={gas:0,brake:0,steer:0},keyboardSteer=0,pendingShift=0
function shift(n){
 if(status!=='play'||opts.model!==3)return
 pendingShift=n
}
for(const [id,dir] of [['upshift',1],['downshift',-1]]){
 $(id).onpointerdown=e=>{e.preventDefault();advanceClock(performance.now());shift(dir)}
 $(id).onclick=e=>{if(e.detail===0)shift(dir)}
}
const pad=$('weightPad')
let lean=0,reach=0
function resetPad(){
 pad.ptr=null
 lean=reach=0
 pad.firstElementChild.style.transform=''
}
function readPad(e){
 if(pad.ptr!==e.pointerId)return
 advanceClock(performance.now())
 const r=pad.getBoundingClientRect()
 lean=clamp((e.clientX-r.left)/r.width*2-1,-1,1)
 reach=clamp(1-(e.clientY-r.top)/r.height*2,-1,1)
 pad.firstElementChild.style.transform='translate('+lean*r.width*.34+'px,'+(-reach*r.height*.34)+'px)'
}
pad.onpointerdown=e=>{
 if(status!=='play'||pad.ptr!=null)return
 e.preventDefault();pad.setPointerCapture(e.pointerId);pad.ptr=e.pointerId;readPad(e)
}
pad.onpointermove=readPad
pad.onlostpointercapture=pad.onpointercancel=pad.onpointerup=e=>{
 if(pad.ptr===e.pointerId){advanceClock(performance.now());resetPad()}
}
function clearInputs(){
 resetPad()
 keys.clear();keyboardSteer=0;pendingShift=0
 for(let id of ['gas','brake','steer']){control[id]=0;$(id).classList.remove('down');$(id).ptr=null}
}
for(let id of ['gas','brake','steer']){
 const el=$(id)
 const read=e=>{
  if(el.ptr!==e.pointerId)return
  advanceClock(performance.now())
  let rect=el.getBoundingClientRect()
  if(id==='steer'){
   control.steer=thumbWheel(e.clientX,el.startX,rect.width)
  }else control[id]=pedalValue(e.clientY,rect,opts.pedal,el.startY)
 }
 el.onpointerdown=e=>{
  if(status!=='play'||el.ptr!=null)return
  e.preventDefault();el.setPointerCapture(e.pointerId);el.ptr=e.pointerId;el.startX=e.clientX;el.startY=e.clientY;el.classList.add('down');read(e)
 }
 el.onpointermove=read
 el.onlostpointercapture=el.onpointercancel=el.onpointerup=e=>{
  if(el.ptr===e.pointerId){advanceClock(performance.now());el.ptr=null;control[id]=0;el.classList.remove('down')}
 }
}
document.oncontextmenu=e=>{if(status==='play')e.preventDefault()}
function view(){if(status!=='play')return;opts.perspective=(opts.perspective+1)%3;refresh();toast(['第一人称','车尾跟随','头盔视角'][opts.perspective],900)}
function recoverNow(){if(status!=='play')return;
 if(race){clearInputs();toast(race.rejoin()?'已回到赛道':race.time<0?'等待发车':'附近有车，稍后再复位');return}
 if(k.drill){newSession(true);toast("重新练习 T"+(opts.corner+1));return}recover(track,k);clearInputs();toast('已回到赛道 · 下圈恢复计时')}
$('view').onclick=view;$('recover').onclick=recoverNow
addEventListener('keydown',e=>{
 if(seatUI.active)return
 if((!engines.hidden||!rentalEngines.hidden)&&e.code==='Escape'){const button=engines.hidden?rentalKart:fourStroke;showEngines(false);button.focus();return}
 if(status==='replay'){if(e.code==='Escape')finishReplay();if(e.code==='Space'&&!e.repeat){e.preventDefault();$('toggleReplay').click()}return}
 if(e.code==='Escape'&&!e.repeat){if(!$('overlay').hidden)close();else if(status==='play')pause();return}
 if(status!=='play')return
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault()
 if(e.repeat)return;advanceClock(performance.now());keys.add(e.code)
 if(e.code==='KeyC')view()
 if(e.code==='KeyV')openSeat()
 if(e.code==='KeyH'){document.activeElement?.blur();toggleTelemetry(true)}
 if(e.code==='KeyM')cycleDisplay()
 if(e.code==='KeyE')shift(1)
 if(e.code==='KeyQ')shift(-1)
 if(e.code==='KeyR')recoverNow()
 if(e.code==='KeyP')pause()
 if(e.code==='KeyZ')rewind()
})
addEventListener('keyup',e=>{advanceClock(performance.now());keys.delete(e.code)})
function input(now){
 const key=(a,b)=>keys.has(a)||keys.has(b)
 let x=Number(key('ArrowRight','KeyD'))-Number(key('ArrowLeft','KeyA'))
 keyboardSteer=keyWheel(keyboardSteer,x,k.u,step,opts.precision===2)
 const raw=keyboardSteer||($('steer').ptr!=null?control.steer:external.steer)
 const tilt=!!opts.steering&&!raw&&!x&&$('steer').ptr==null
 const steer=tilt?hardware.tiltAt(now):demand(raw,opts.sensitivity,opts.precision)
 const gas=key('ArrowUp','KeyW'),brake=key('ArrowDown','KeyS')||keys.has('Space')
 const shift=pendingShift;pendingShift=0
 return {gas:gas?1:Math.max(control.gas,external.gas),brake:brake?1:Math.max(control.brake,external.brake),
  autoBody:opts.bodyMode===1,lean:opts.bodyMode===2?lean||(+keys.has('KeyL')-keys.has('KeyJ')):0,
  reach:opts.bodyMode===2?reach||(+keys.has('KeyI')-keys.has('KeyK')):0,
  tilt,steer,digital:!!(x||keyboardSteer||gas||brake),shift,manual:opts.manual}
}
function updateInstruments(){
 $('weightPad').hidden=opts.bodyMode!==2||!opts.simulation
 $('hud').dataset.mode=opts.hudMode
 $('telemetryToggle').setAttribute('aria-expanded',String(opts.hudMode===1))
}
function cycleDisplay(){
 if(status!=='play')return
 opts.dashPage=(opts.dashPage+1)%pages.length
 put('opts',JSON.stringify(opts))
 toast('方向盘仪表 · '+pages[opts.dashPage],1000)
}
$('dashCycle').onclick=cycleDisplay
$('dashCycle').onkeydown=e=>{
 if(e.code==='Enter'||e.code==='Space'){e.preventDefault();e.stopPropagation();if(!e.repeat)cycleDisplay()}
}
function toggleTelemetry(all=false){
 opts.hudMode=all?(opts.hudMode+1)%3:opts.hudMode===1?0:1
 put('opts',JSON.stringify(opts))
 updateInstruments()
 thermoLast=-1000
}
$('telemetryToggle').onclick=()=>toggleTelemetry()
let thermoLast=-1000,mapLast=-1000
function updateHUD(ghost){
 const now=performance.now()
 if(now-thermoLast>160){
  thermoLast=now
  if(!$('tyreHUD').children.length)for(let i=0;i<4;i++)$('tyreHUD').append(document.createElement('span'))
  k.tyres.forEach((t,i)=>{
   const label=$('tyreHUD').children[i],val=Math.round(t.temp)+'°'
   if(opts.hudMode!==1)return
   if(label.textContent!==val)label.textContent=val
   label.dataset.pressure=t.pressure.toFixed(2)
   label.style.setProperty('--load',Math.min(100,100*t.load/(k.spec.m*5)).toFixed(0)+'%')
   label.style.color=tyreColor(t)
  })
  const e=k.env
  $('trackHUD').textContent=(e.rain>.03?'雨':lights[e.light])+' · 路温 '+Math.round(e.roadTemp)+'° · 水膜 '+Math.round(e.water*100)+'%'+
   '\n引擎 '+Math.round(k.engine)+'°  '+(k.engine>90&&k.power<.99?'限功率 '+Math.round(k.power*100)+'%':k.locked?'后轴抱死':k.onKerb?'压路肩':(k.ay/9.81).toFixed(2)+' G')+
   (k.real?'\n燃油 '+k.fuel.toFixed(2)+' L · '+(k.tuck>.55?'趴车':k.hop>.35?'后轴跳动':'离合 '+Math.round(k.clutchTemp)+'°'):'')
  const delta=race||k.drill||k.outlap?null:run.delta(k)
  if(opts.hudMode===1){
   $('gMeter').textContent=(k.ay/9.81).toFixed(2)+' G  /  '+(k.ax/9.81).toFixed(2)+' G'
  }
  $('gap').hidden=delta==null
  if(delta!=null){$('gap').textContent=(delta>0?'+':'')+delta.toFixed(2)+' s';$('gap').style.color=delta>0?'#ff9176':'#75bcff'}
 }
 if(opts.hudMode===1){
  $('brakeMeter').style.setProperty('--level',Math.round(k.brake*100)+'%')
  $('gasMeter').style.setProperty('--level',Math.round(k.gas*100)+'%')
 }
 $('hud').classList.toggle("cockpit",opts.perspective!==1)
 $('timer').textContent=k.bad?'本圈无效':k.started?fmt(k.clock):'0:00.000'
 $('timer').style.color=k.bad?'#ff9b86':'white'
 $('laps').textContent=k.drill?'T'+(1+opts.corner):String(k.laps+1).padStart(2,'0')
 if(k.outlap)$('timer').textContent=opts.mode===0?'过线计时':'暖胎出场'
 if(k.drill){
  $('best').textContent=fmt(+get(drillKey()))
  $('timer').textContent=k.drill.invalid?'本段无效':fmt(k.drill.elapsed)
 }
 if(race)raceHUD()
 for(let id of ['gas','brake']){
  const pedal=$(id),amount=Math.round(k[id]*100)+'%'
  if(pedal.dataset.amount!==amount){pedal.dataset.amount=amount;pedal.style.setProperty('--amount',amount)}
 }
 $('speed').textContent=Math.round(Math.hypot(k.u,k.v)*3.6)
 $('drive').textContent=k.u<-.25?'R':k.spec.gears?(opts.manual?'M':'A')+k.gear:'D'
 $('shifts').hidden=!k.spec.gears
 $('wheelBar').style.setProperty('--angle',k.steer*100+'%')
 $('rpm').style.transform='scaleX('+clamp(k.rpm/k.spec.red,0,1)+')'
 $('rpm').style.background=k.rpm>k.spec.red*.94?'#ff513b':k.rpm>k.spec.red*.84?'#ffb443':'var(--accent)'
 $('steer').querySelector('svg').style.transform='rotate('+(k.steer*3.6)+'rad)'
 $('steer').setAttribute('aria-valuenow',(k.steer/k.spec.rackLock).toFixed(2))
 $('steer').querySelector('span').hidden=k.started
 $('wrong').hidden=!(Math.cos(angle(k.h-track.at(k.i).h))<-.38&&k.u>1)
 if(opts.hudMode!==2&&now-mapLast>=1000/30){drawMap(ghost);mapLast=now}
 const nearLock=k.real&&k.brake>.4&&k.u>6&&Math.abs(k.rim)<k.u*.7
 const warning=k.real&&k.fuel<=0?'燃油耗尽 · 重新起跑':k.locked?'抱死':nearLock?'接近抱死':k.fade<.97?'制动过热':k.engine>90&&k.power<.99?'引擎过热':k.shiftBlocked?'降挡保护':k.clutchTemp>180?'离合过热':k.real&&k.fuel<.25?'低油量':k.spec.gears&&opts.manual&&k.gear<6&&k.rpm>k.spec.red*.94?'升挡 ↑':''
 const strip=$('warningStrip')
 if(strip.textContent!==warning){strip.textContent=warning;strip.hidden=!warning}
}
function events(action,personal){
 if(action==='lap'){
  if(personal){best=k.last;$('best').textContent=fmt(best);toast((run.stored?'个人最佳　':'本次最佳 · 未存盘　')+fmt(best),3800)}
  else toast('上一圈　'+fmt(k.last),3200)
 }else if(action==='wall'||action==='out')toast(action==='wall'?'碰撞 · 本圈无效':'驶离赛道 · 本圈无效')
 else if(action==='clean')toast('本圈重新计时')
 else if(action==='split'&&!k.bad){
  const timed=k.split-(run.splits[k.segment-2]||0),ref=(run.reference||run.pb)?.segments[k.segment-1]
  const gap=ref==null?'':'　'+(timed>=ref?'+':'')+(timed-ref).toFixed(2)
  toast('S'+k.segment+'　'+timed.toFixed(3)+' s'+gap,1800)
 }
}
// Integrate through input edges as well as frames so a short tap is never dropped.
function advanceClock(now){
 if(status!=='play'||now<=last)return 0
 const dt=(now-last)/1000;last=now
 if(dt>3){if(!race?.waiting)pause();return 0}
 remainder+=Math.min(dt,.1)
 while(remainder>=step){
  if(race){
   const lap=race.player.lap
   race.tick(input(now-(remainder-step)*1000),opts.assist)
   raceCapture.sample(race)
   remainder-=step
   if(race.player.finish){finishRace();return dt}
   if(lap!==race.player.lap)toast(lap+2===race.laps?'最后一圈':'第 '+(lap+2)+' 圈',1600)
   continue
  }
  const old=k.drill?{s:k.s,dist:k.trackDist,length:track.length}:null
  k.assist=opts.assist;const action=advance(track,k,input(now-(remainder-step)*1000),opts.assist)
  const starting=action==='clean'&&k.outlap
  if(starting)k.outlap=false
  drive.record(k,action)
  remainder-=step
  if(k.drill){
   if(drillTick(k,k.drill,old,action)){endDrill();return dt}
   continue
  }
  const personal=run.sample(k,action)
  if(action==='lap'&&run.history.length){
   const lap=run.history[0]
   remember(group,lap).catch(()=>{failStore=true})
  }
  if(starting)toast('开始计时',1200)
  else if(action)events(action,personal)
 }
 return dt
}
let previousFrame=0
function loop(timestamp){
 const now=performance.now()
 external=hardware.read()
 advanceClock(now)
 if(status!=='play')return
 // Only skip presentation. Input, fixed-step physics, sound and haptics
 // continue to run at the browser's normal callback rate.
 if(drawFrame(timestamp,opts.fpsLimit)){
  const ghost=!race&&opts.ghost&&!k.drill&&!k.outlap?run.ghost(k):null
  if(opts.dashPage===1)k.liveDelta=race||k.drill||k.outlap?null:run.delta(k)
  scene.draw(k,opts,(now-previousFrame)/1000,ghost,race)
  previousFrame=now
  updateHUD(ghost)
 }
 hardware.haptics(k);sound?.update(k,opts.soundOn,undefined,opts)
 frameId=requestAnimationFrame(loop)
}
function pause(){
 if(status!=='play'&&status!=='pause')return
 status='pause';cancelAnimationFrame(frameId);clearInputs();sound?.mute();toast('')
 $('stats').innerHTML=(track.id?track.label:'自定义赛道')+'　'+k.spec.name+'<br>有效圈数　'+k.laps+'　　上一圈　'+fmt(k.last)+'<br>个人最佳　'+fmt(best)
 if(k.drill)$('stats').textContent='T'+(opts.corner+1)+' · 已练习 '+attempts+' 次　最快 '+fmt(+get(drillKey()))
 if(race)$('stats').textContent=track.label+' · '+k.spec.name+'　P'+race.position+' / 6　圈数 '+(race.player.lap+1)+' / '+race.laps+'　最佳圈 '+fmt(race.player.best)
 $('again').disabled=k.env.time<.25
 open('paused','已暂停')
}
// Pause the physics clock and clear live inputs, leaving the track visible.
// Saving from chase enters the cockpit. Cancel restores the previous view.
let seatFromPlay=false
const seatUI=seatEditor({
 preview:seat=>{
  const seats=opts.seats.slice();seats[k.model]=seat
  scene?.draw(k,{...opts,perspective:opts.perspective===2?2:0,seats},0,null,race)
 },
 finish:seat=>{
  $('hud').hidden=false
  if(seat){
   opts.seats[k.model]=seat;if(opts.perspective!==2)opts.perspective=0;refresh()
  }
  if(seatFromPlay&&!document.hidden&&document.hasFocus()&&scene)resume()
  else{scene?.draw(k,opts,0,null,race);pause()}
 }
})
function openSeat(){
 if(!scene||seatUI.active||!['play','pause'].includes(status))return
 seatFromPlay=status==='play'
 if(seatFromPlay)pause()
 $('overlay').hidden=$('hud').hidden=true
 seatUI.open(k.spec.name,opts.seats[k.model])
}
$('seatOpen').onclick=$('seatPause').onclick=openSeat
function resume(){
 drawFrame.reset()
 updateInstruments()
 meter(opts.showPerf)
 $('overlay').hidden=true;status='play';clearInputs();external={gas:0,steer:0,brake:0};hardware.resize();previousFrame=last=performance.now();remainder=0;cancelAnimationFrame(frameId)
 if(opts.soundOn)try{if(!sound)sound=makeSound();sound.start()}catch{}
 frameId=requestAnimationFrame(loop)
}
function leave(){
 if(practice){
  Object.assign(opts,practice)
  practice=race=raceConfig=raceCapture=null
  document.body.classList.remove('racing');$('raceLights').hidden=true
 }
 cancelAnimationFrame(frameId);status='menu';sound?.mute()
 const fx=$('weatherFx');fx?.getContext('2d')?.clearRect(0,0,fx.width,fx.height)
 if(window.apexAppleTouch&&scene){scene.release();scene=null;rendered=''}
 $('play').hidden=$('overlay').hidden=$('loading').hidden=true;$('menu').hidden=false;refresh()
}
function newSession(looping=false){
 if(looping!==true){track.marks=new Float32Array(track.n*5);attempts=0;previousDrill=null}
 $('best').textContent=fmt(best)
 if(raceConfig){
  race=createRace(track,raceConfig);k=race.player.k;drive=null;raceCapture=new RaceCapture(race,track,opts)
  document.body.classList.add('racing');$('raceLights').dataset.state=''
 }else{
  run.history=[]
  k=grid(track,opts,setups[opts.model]);drive=new Drive(k,track,opts);run.start(k)
 }
 thermoLast=mapLast=-1000;$('menu').hidden=true;$('play').hidden=false;$('loading').hidden=true;resume()
 scene.draw(k,opts,0,null,race);updateHUD()
 previousFrame=last=performance.now()
 if(race){toast('');return}
 if(k.spec.gears&&looping!==true&&!k.drill){
  toast((opts.manual?'手动六挡':'自动六挡')+' · Q / E 或 − / + 换挡',2400);return
 }
 if(opts.steering&&looping!==true){toast('轻倾手机转向，直道跑偏时握稳并点「校正」',2400);return}
 if(k.drill){if(looping!==true)toast('T'+(1+opts.corner)+' · 过弯自动重练，点复位可重来');return}
 toast(innerWidth<innerHeight?'横屏驾驶视野更宽':matchMedia('(pointer:coarse)').matches?(opts.pedal===1?'按住油门起步，向下滑减小力度':'右侧油门向上滑到底可全油门'):'按 W 或 ↑ 起步',3100)
}
$('quickRace').disabled=false
$('quickRace').onclick=()=>{
 if(status!=='menu')return
 open('raceGrid','快速比赛')
 $('raceMap').getContext('2d').drawImage(mapCache[2].c,0,0)
 const spec=specFor(opts.model,setups[opts.model])
 $('raceCar').textContent=spec.label+' · '+spec.name
 $('raceDetails').textContent='5 名 AI 对手 · '+lights[opts.light]+' · '+skies[opts.weather]+' · '+tyreLabels[setups[opts.model].compound]
}
$('startRace').onclick=()=>{
 if(status!=='menu')return
 const {layout,model,mode,simulation,corner}=opts
 practice={layout,mode,simulation,corner}
 raceConfig={model,setup:{...setups[model]},laps:+$('raceLaps').value,difficulty:+$('raceLevel').value,weather:opts.weather,light:opts.light}
 Object.assign(opts,{layout:2,mode:0,simulation:1,corner:0})
 track=tracks[2];$('overlay').hidden=true
 startDrive()
}
function raceHUD(){
 const car=race.player,lights=$('raceLights'),state=race.waiting?'GRID':race.time<0?String(4-Math.ceil(-race.time)):race.time<.8?'GO':''
 lights.hidden=!state
 if(lights.dataset.state!==state){
  lights.dataset.state=state
  if(state==='GRID')lights.textContent=matchMedia('(pointer:coarse)').matches?'踩油门准备发车':'按 W 或 ↑ 准备发车'
  else if(state==='GO')lights.textContent='GO'
  else lights.replaceChildren(...[1,2,3].map(i=>{
   const lamp=document.createElement('i');lamp.classList.toggle('on',i<=+state);return lamp
  }))
 }
 $('laps').textContent=Math.min(car.lap+1,race.laps)+'/'+race.laps
 $('timer').style.color='white'
 $('timer').textContent='P'+race.position+' / 6'
 $('best').textContent=fmt(car.best)
}
function finishRace(){
 status='results';cancelAnimationFrame(frameId);clearInputs();sound?.mute()
 lastRace=raceCapture.snapshot(race);raceReviewStamp=lastRace.raceId
 remember(raceArchive,lastRace).catch(()=>{failStore=true})
 showRaceResults()
}
function showRaceResults(){
 updateHUD();open('raceResult','比赛结束 · P'+race.position)
 $('raceRows').replaceChildren(...race.order.map((car,i)=>{
  const tr=document.createElement('tr')
  tr.style.setProperty('--team',car.color)
  if(car===race.player)tr.className='mine'
  for(const value of [i+1,car.name,fmt(car.best),car.finish?fmt(car.finish):'第 '+(car.lap+1)+' 圈']){
   const td=document.createElement('td');td.textContent=value;tr.append(td)
  }
  return tr
 }))
}
$('raceLeave').onclick=leave
$('rematch').onclick=()=>newSession()
$('leave').onclick=leave;$('resume').onclick=resume;$('stop').onclick=pause
function loadFailure(e){
 console.warn('Scene:',e)
 const retryId=raceConfig?'startRace':'start'
 leave()
 if(e.name==='AbortError'&&e.message==='Cancelled')return
 open('routes','场景加载失败')
 const info=document.createElement('p')
 const detail=/FetchEvent|Load failed|fetch|import|module/i.test(e.message)?'网络请求失败':e.message
 info.textContent=$('loadText').textContent+' · '+detail+'。可关闭此窗口换赛道，或直接重试。'
 const retry=document.createElement('button')
 retry.className='wide';retry.textContent='重新加载'
 retry.onclick=()=>{close();$(retryId).click()}
 const direct=document.createElement('button')
 direct.className='wide';direct.textContent='直连重开车库'
 direct.onclick=()=>{
  const url=new URL(location.href);url.searchParams.set('direct','1');url.searchParams.set('lite','1');location.replace(url.href)
 }
 $('routes').replaceChildren(info,retry,direct)
}
async function startDrive(){
 if(status!=='menu'&&status!=='pause')return
 if(opts.steering)hardware.enable()
 if(opts.soundOn)try{if(!sound)sound=makeSound();sound.start()}catch{}
 status='loading';$('overlay').hidden=true
 try{
  await ensureScene()
  newSession()
  if(document.hidden)pause()
 }catch(e){loadFailure(e)}
}
$('start').onclick=$('retry').onclick=startDrive
addEventListener('blur',()=>{if(status==='play')pause()})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&status==='play')pause()})
$('world').addEventListener('webglcontextlost',e=>{e.preventDefault();if(seatUI.active){seatFromPlay=false;seatUI.cancel()}if(status==='play')pause();if(status==='replay')finishReplay()})
$('world').addEventListener('webglcontextrestored',async()=>{
 rendered='';scene=null
 if(status==='pause'){
  status='loading'
  try{await ensureScene();scene.draw(k,opts,0,null,race);status='pause'}
  catch(e){loadFailure(e)}
  finally{$('loading').hidden=true}
 }
})

function toggleGhost(){opts.ghost=!opts.ghost;refresh();return opts.ghost}
function saveSetup(cfg){
 const model=opts.model
 setups[model]=cleanSetup(model,{...cfg,engineCC:currentCC(model)})
 if(model===0)rentalSetups.set(opts.rentalCC,setups[model])
 if(model===2)sportSetups.set(opts.engineCC,setups[model])
 put('tune.'+vehicleKey(),JSON.stringify(setups[model]))
 window.dispatchEvent(new CustomEvent('apex:tyres',{detail:{model,rain:setups[model].compound===RAIN}}))
}
function setupMenu(tab){
 if(race){pause();return}
 if(status==='restart')return
 if(status==='play')pause()
 const paused=status==='pause'
 open('garagePanel',paused?'赛道数据':'车辆调校')
 garage({model:opts.model,real:opts.simulation!==0,setup:setups[opts.model],state:k,run,paused,tab,fmt,back:close,ghost:opts.ghost,toggle:toggleGhost,save:cfg=>{
  saveSetup(cfg);refresh()
  if(paused)newSession();else close()
 }})
}
$('setup').onclick=()=>setupMenu()
$('dataBtn').onclick=$('tyreHUD').onclick=()=>setupMenu('轮胎')
$('ghostBtn').onclick=toggleGhost
function updateMods(){
 modelRev++
 if(scene){scene.release();scene=null;rendered=''}
 $('mods').classList.toggle('loaded',!!modCar||tracks.length>local)
 $('mods').title=modCar?'车模 · '+modCar.name:tracks[local]?.label||'导入模型'
 refresh()
}
$('mods').onclick=async()=>{
 open('modPanel','本地模型')
 const panel=$('modPanel')
 panel.textContent='载入模型工具…'
 try{
  const {modPanel}=await import('./mods.js')
  modPanel({panel,close,active:[tracks[local]?.label,modCar?.name].filter(Boolean).join(' · '),
   applyTrack:t=>{tracks[local]=t;mapCache[local]=mapImage(t);opts.layout=local;updateMods()},
   applyCar:car=>{modCar=car;if(car?.rigged)opts.model=1;if(car)opts.perspective=1;updateMods()},
   hasCar:!!modCar,
   clear:()=>{if(opts.layout===local)opts.layout=2;tracks.length=local;mapCache.length=local;modCar=null;updateMods()}
  })
 }catch(e){panel.textContent='模型工具未载入，请刷新后重试。'}
}

async function ensureScene(){
 clearTimeout(preloadTimer)
 // Let the garage release its GL context before parsing track textures.
 $('menu').hidden=true;$('loading').hidden=false
 $('loadText').textContent='正在进入'+(track.label||'汉江湾')+'…'
 const ctl=new AbortController()
 const timeout=setTimeout(()=>ctl.abort(),75000)
 let cancelled=false
 $('cancelLoad').onclick=()=>{cancelled=true;ctl.abort()}
 const stopped=new Promise((_,reject)=>ctl.signal.addEventListener('abort',()=>{
  cancelTrack()
  reject(cancelled?new DOMException('Cancelled','AbortError'):Error('加载超时'))
 },{once:true}))
 try{await Promise.race([prepareScene(ctl.signal),stopped])}
 catch(e){ctl.abort();throw e}
 finally{clearTimeout(timeout);$('cancelLoad').onclick=null}
}
async function prepareScene(signal){
 const key=opts.layout+'-'+opts.model+'-'+(opts.driver||'driver')+'-'+modelRev+'-'+skinId(opts.model)
 if(scene&&rendered===key)return
 const selected=track
 const [module]=await Promise.all([import('./scene.js'),
  stageTrack(selected,(done,total)=>{
   if(!signal.aborted&&selected===track)$('loadText').textContent=selected.label+' · 赛道资源 '+done+' / '+total
  })])
 if(signal.aborted)return
 $('loadText').textContent='正在准备车辆和场景…'
 await prepare(selected)
 if(signal.aborted)return
 scene?.release();scene=null;rendered=''
 const canvas=$('world')
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:!window.apexAppleTouch||opts.quality===2,powerPreference:'high-performance'})
 const built=await module.makeScene(canvas,selected,opts.model,gl,modCar,opts.driver,signal)
 if(signal.aborted||gl?.isContextLost()){
  built.release()
  throw Error('图形资源不足，请使用流畅画质')
 }
 scene=built;rendered=key
}
let attempts=0,previousDrill=null
const drillKey=()=>historyKey+'.turn.'+opts.corner
function endDrill(){
 const d=k.drill,old=+get(drillKey())
 previousDrill={...drive.snapshot(k),attempt:true}
 attempts++
 if(!d.invalid&&(!old||old>d.elapsed))put(drillKey(),d.elapsed)
 let msg=d.invalid?'本段无效':fmt(d.elapsed)+(old?'　'+(d.elapsed>=old?'+':'')+(d.elapsed-old).toFixed(3):'　首个成绩')
 // Complete this animation frame before scheduling the next attempt.
 clearInputs();cancelAnimationFrame(frameId);status='restart'
 toast('T'+(opts.corner+1)+' 第 '+attempts+' 次　'+msg,2400)
 setTimeout(()=>{if(status==='restart'){newSession(true);if(document.hidden)pause()}},600)
}
function rewind(){
 if(race)return
 if(!['play','pause'].includes(status))return
 const prev=drive.rewind(k)
 if(!prev){toast('起步后才能回退');return}
 k=prev;run.start(k);run.cut=true;thermoLast=-1000;resume()
 toast('已回退 · 本次不计成绩')
}
$('rewind').onclick=$('again').onclick=rewind
hardware=devices(opts,put,toast,{live:()=>status==='play',view,pause,rewind,shift})
// Read exactly the centre elevations driven by the solver. Distance grows
// from the beam to the right, including on reverse and bypass layouts.
function elevationPreview(t,corner){
 const panel=$('relief')
 panel.hidden=t.id!=='hanjiang'
 if(panel.hidden)return
 const canvas=$('elevation'),c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
 const levels=t.pts.map(p=>p.y),floor=Math.min(...levels),rise=Math.max(...levels)-floor
 const label='高差约 '+rise.toFixed(1)+' m',readout=panel.querySelector('span')
 readout.textContent=label
 canvas.setAttribute('aria-label',t.label+'，从左至右为行驶方向，'+label)
 canvas.setAttribute('aria-valuemax',Math.round(t.length))
 c.clearRect(0,0,w,h)
 const section=corner==null?null:t.turns[corner]
 if(section!=null){
  c.fillStyle='#56afff38'
  for(const i of [section-t.n,section,section+t.n])
   c.fillRect(w*(i*t.ds-42)/t.length,0,78*w/t.length,h)
 }
 c.beginPath()
 for(let i=0;i<=t.n;i++)c.lineTo(w*i/t.n,h-8-(t.at(i).y-floor)*(h-16)/rise)
 c.strokeStyle='#70baff';c.lineWidth=5;c.lineJoin='round';c.stroke()
 c.lineTo(w,h);c.lineTo(0,h);c.closePath()
 const tint=c.createLinearGradient(0,0,0,h)
 tint.addColorStop(0,'#4eacff60');tint.addColorStop(1,'#4eacff09')
 c.fillStyle=tint;c.fill()
 if(section!=null){
  c.fillStyle='white';c.beginPath()
  c.arc(w*section/t.n,h-8-(t.at(section).y-floor)*(h-16)/rise,8,0,Math.PI*2);c.fill()
 }
 const map=$('layoutMap'),ctx=map.getContext('2d'),xy=mapCache[t.layout].xy
 function snapshot(el){
  const copy=document.createElement('canvas')
  copy.width=el.width;copy.height=el.height
  copy.getContext('2d').drawImage(el,0,0)
  return copy
 }
 const diagram=snapshot(map),profile=snapshot(canvas)
 let index
 function locate(i,show=true){
  index=Math.min(t.n,Math.max(0,Math.round(i)))
  const p=t.at(index),metres=Math.round(index*t.ds)
  const grade=Math.round(p.grade*1000)/10
  const text=metres+' m\n'+(grade>0?'＋':grade<0?'−':'')+Math.abs(grade).toFixed(1)+'%'
  canvas.setAttribute('aria-valuenow',metres)
  canvas.setAttribute('aria-valuetext',text.replace('\n','，坡度 '))
  readout.textContent=show?text:label
  ctx.clearRect(0,0,map.width,map.height);ctx.drawImage(diagram,0,0)
  c.clearRect(0,0,w,h);c.drawImage(profile,0,0)
  if(!show)return
  const [x,z]=xy(p.x,p.z)
  ctx.fillStyle='#ffbb68';ctx.strokeStyle='#102135';ctx.lineWidth=5
  ctx.beginPath();ctx.arc(x*760/480,z*340/215,13,0,Math.PI*2);ctx.fill();ctx.stroke()
  const u=Math.max(8,Math.min(w-8,w*index/t.n))
  c.fillStyle='#ffbb68';c.fillRect(u-2,0,4,h)
  c.beginPath();c.arc(u,h-8-(p.y-floor)*(h-16)/rise,8,0,Math.PI*2);c.fill()
 }
 function seek(e){
  const rect=canvas.getBoundingClientRect()
  locate(t.n*(e.clientX-rect.left)/rect.width)
 }
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);seek(e)}
 canvas.onpointermove=e=>{if(e.buttons)seek(e)}
 canvas.onfocus=()=>locate(index)
 canvas.onblur=()=>locate(section??0,false)
 canvas.onkeydown=e=>{
  const jump=Math.round((e.shiftKey?25:5)/t.ds)
  const next={Home:0,End:t.n,ArrowLeft:index-jump,ArrowRight:index+jump}[e.key]
  if(next!=null){e.stopPropagation();e.preventDefault();locate(next)}
 }
 locate(section??0,false)
}
$('conditions').onclick=()=>{
 const draft={mode:opts.mode,corner:opts.corner,light:opts.light,weather:opts.weather,compound:setups[opts.model].compound}
 open('stage','练习设置')
 function paint(){
  const map=mapCache[opts.layout],canvas=$('layoutMap'),c=canvas.getContext('2d')
  c.clearRect(0,0,760,340);c.drawImage(map.c,0,0,760,340)
  const drill=draft.mode===2
  function choices(id,values,key){
   const bar=$(id);bar.replaceChildren()
   for(let [i,val] of values.entries()){
    const b=document.createElement('button');b.textContent=val
    b.classList.toggle('selected',draft[key]===i);b.setAttribute('aria-pressed',draft[key]===i)
    b.onclick=()=>{draft[key]=i;paint()};bar.append(b)
   }
  }
  choices('modes',track.turns.length?labels:labels.slice(0,2),'mode')
  choices('corners',drill?track.turns.map((v,i)=>'T'+(i+1)):[],'corner')
  choices('lights',lights,'light');choices('skies',skies,'weather');choices('tyreChoice',tyreLabels,'compound')
  if(drill){
   c.lineWidth=15;c.strokeStyle='#67b4ff';c.beginPath()
   for(let j=-Math.round(42/track.ds);j<=Math.round(36/track.ds);j++){
    const p=track.at(track.turns[draft.corner]+j),[x,y]=map.xy(p.x,p.z)
    c.lineTo(x*760/480,y*340/215)
   }
   c.stroke()
  }
  elevationPreview(track,drill?draft.corner:null)
  $('planLabel').textContent=(track.label||'汉江湾')+' · '+Math.round(track.length)+' m'+(drill?' · T'+(draft.corner+1):'')
  $('previewText').textContent=[track.id==='hanjiang'?'从线前约 12 米静止起步，过线开始计时。':'从起终点静止起步。','带速出场，过线开始计时。','从弯前约 42 米开始，弯后 36 米自动重练。'][draft.mode]+
   ['路面干燥，沿线逐渐积累橡胶。','云层遮光，路面升温较慢。','路边会有积水，压湿路肩更容易打滑。','约 48 秒后雨停，常跑的线路先干。'][draft.weather]
  if(draft.compound===RAIN)$('previewText').textContent+=draft.weather>=2?'雨胎排水更好，路干后留意胎温。':'雨胎在干地容易过热，建议用干胎。'
  else if(draft.weather>=2)$('previewText').textContent+='当前装干胎，可换雨胎。'
 }
 paint()
 $('setSession').onclick=()=>{
  const {compound,...session}=draft
  if(compound!==setups[opts.model].compound)saveSetup({...setups[opts.model],compound})
  Object.assign(opts,session);refresh();close()
 }
}
const exampleLaps=new Map()
async function lab(){
 if(race)return raceLab()
 if(status==='play')pause()
 const tok=++reviewToken
 open('lab','遥测与回放')
 const el=$('lab');el.textContent='读取本机记录…'
 const prior=vehicleKey().startsWith('2-')?[]:opts.simulation===0?[['g192','V19.2']]:[['g203','V20.0.3'],['g202','V20.0.2'],['g200','V20.0–20.0.1']]
 if(opts.simulation!==0){
  prior.unshift(['g204',opts.model===0?'V20.0.4':'V20.0.8'])
  if(opts.model===0)prior.unshift(['g205','V20.0.8'])
 }
 let all=[],old=[]
 try{[all,...old]=await Promise.all([recall(group),...prior.map(([id])=>recall(group.replace(/^[^.]+\./,id+'.')))])}catch{failStore=true}
 if(tok!==reviewToken||$('lab').hidden)return
 const laps=[...run.history,...all.filter(v=>!v.session),run.pb].filter(Boolean)
 const seen=new Set()
 const items=laps.filter(v=>{
  if(seen.has(v.stamp)||v.weather!==opts.weather||v.light!==opts.light||v.assist!==opts.assist)return false
  seen.add(v.stamp);return true
 }).sort((a,b)=>b.stamp-a.stamp)
 const records=prior.map(([id,version],i)=>{
  const pb=new Runs(lapKey(id),track.length,storage).pb
  const entries=old[i]||[]
  if(pb&&!entries.some(v=>v.stamp===pb.stamp))entries.unshift(pb)
  return {pb,version,entries}
 })
 const lastPB=records.find(r=>r.pb)
 const previous=new Runs(lapKey('v17'),track.length,storage).pb
 const legacy=lastPB?{...lastPB.pb,version:lastPB.version}:previous?{...previous,version:'V17'}:new Runs(['apex25','v12',track.code||opts.layout,vehicleKey(),opts.weather,opts.light,opts.assist].join('.'),track.length,storage).pb
 const clip=status==='pause'&&k.env.time>.1?drive.snapshot(k):null
 const tapes=all.filter(v=>v.session||v.weather!==opts.weather||v.light!==opts.light||v.assist!==opts.assist)
 for(const {entries,version} of records)tapes.push(...entries.map(v=>({...v,attempt:false,legacy:true,version})))
 if(status==='pause'&&k.drill&&previousDrill&&!tapes.some(x=>x.stamp===previousDrill.stamp))tapes.unshift(previousDrill)
 const personal=items.length
 if(!personal&&exampleLaps.has(group))items.push(...exampleLaps.get(group))
 review({el,t:track,items,tapes,run,fmt,clip,legacy,replay:startReplay,
  choose:lap=>{run.reference=lap;run.indexDistances();run.cursor=0;opts.ghost=true;refresh()},
  storeTape:v=>remember(group,v),
  drill:status==='menu'?corner=>{opts.corner=corner;opts.mode=2;refresh();close();$('start').click()}:null})
 if(!personal&&!track.user&&!exampleLaps.has(group)){
  const example=document.createElement('button')
  example.className='wide';example.textContent='查看两圈模拟示例'
  const target=group,simulation=opts.simulation,layout=opts.layout,model=opts.model,engineCC=currentCC()
  example.onclick=async()=>{
   example.disabled=true;example.textContent='正在模拟两圈驾驶…'
   try{
    const {makeSamples}=await import('./reference.js')
    const data=await makeSamples(layout,model,simulation,engineCC)
    if(data.length!==2)throw Error()
    exampleLaps.set(target,data)
    if(tok===reviewToken)lab()
   }catch{example.textContent='无法生成示例，点此重试';example.disabled=false}
  }
  el.append(example)
 }
 if(failStore)$('toastData').textContent='本机存储不可用，部分成绩可能只保留到页面关闭。'
}
// One separate archive for completed Blue races, independent of garage selection.
async function raceLab(){
 if(status==='play')pause()
 const tok=++reviewToken,el=$('lab')
 open('lab','比赛复盘');el.textContent='读取比赛记录…'
 let stored=[]
 try{stored=await recall(raceArchive)}catch{failStore=true}
 if(tok!==reviewToken||el.hidden)return
 const current=race&&raceCapture&&race.time>.1?raceCapture.snapshot(race):null
 const records=[...new Map((race?[current,lastRace].filter(v=>v?.raceId===raceCapture?.raceId):[lastRace,...stored]).filter(v=>v?.race&&v.points?.length>3&&(v.raceModel!==0||[200,270].includes(v.setup?.engineCC))).reverse().map(v=>[v.raceId,v])).values()].sort((a,b)=>b.stamp-a.stamp)
 if(!records.length){el.textContent='暂无比赛复盘。旧版本未保存比赛遥测，无法恢复旧比赛；完成一场新比赛后自动记录。';return}
 const selected=records.find(v=>v.raceId===raceReviewStamp)||records[0];raceReviewStamp=selected.raceId
 const run={pb:null,reference:null}
 review({el,t:tracks[2],items:selected.validLaps.slice().reverse(),tapes:[selected],run,fmt,
  clip:null,legacy:null,replay:playRaceTape,choose:()=>{},storeTape:()=>Promise.reject(Error('race archive')),drill:null,raceReview:true})
 const heading=document.createElement('div'),picker=document.createElement('select')
 picker.id='raceRecordPicker';picker.setAttribute('aria-label','比赛记录')
 for(const r of records){const o=document.createElement('option');o.value=r.raceId;o.textContent=r.raceName+' · '+new Date(r.stamp).toLocaleString('zh-CN')+' · '+(r.completed?'完赛':'进行中');picker.append(o)}
 picker.value=selected.raceId;picker.onchange=()=>{raceReviewStamp=picker.value;raceLab()}
 const stats=document.createElement('p');stats.id='raceReviewSummary'
 stats.textContent='汉卡蓝区 · '+selected.raceName+' · P'+selected.position+' · '+selected.laps+' 圈 · 最快有效圈 '+fmt(selected.best)+' · '+selected.rows.map(r=>'L'+r.lap+' '+fmt(r.time)+(r.valid?' 有效':' 无效')).join(' / ')
 if(failStore)stats.textContent+=' · 本地存储不可用，当前页内仍可复盘。'
 const detail=document.createElement('p');detail.className='note';detail.textContent='自动保留最近 5 场比赛。整场回放仅记录玩家车辆；无效圈保留在整场回放中，不进入有效圈分析，也不影响练习纪录。'
 heading.append(picker,stats,detail);el.prepend(heading)
}
function playRaceTape(record){
 replayContext={track,layout:opts.layout,model:opts.model,driver:opts.driver,rentalCC:opts.rentalCC,modCar}
 track=tracks[2];opts.layout=2;opts.model=record.raceModel;opts.driver=record.raceDriver||'driver';if(record.raceModel===0)opts.rentalCC=rentalCC(record.setup?.engineCC);modCar=null
 replayReturn=raceLab
 startReplay(record)
}
$('raceReview').onclick=$('raceReviewGarage').onclick=raceLab
$('desk').onclick=$('reviewBtn').onclick=lab
const cameras=['追车','座舱','头盔','路旁','俯视'],rates=[1,.5,.25,2]
async function startReplay(record){
 if(status==='loading'||status==='replay')return
 returnTo=status;status='loading';$('loading').hidden=false;$('overlay').hidden=true
 if(opts.soundOn)try{sound??=makeSound();sound.start()}catch{}
 try{
  await ensureScene()
  playing={time:0,record,rate:0,cam:0,last:performance.now(),pose:replayPose(track,opts.model,record),paused:false}
  $('play').hidden=$('player').hidden=false;$('menu').hidden=$('hud').hidden=true
  $('scrub').max=record.time;$('rate').textContent='1×';$('cam').textContent=cameras[0];$('toggleReplay').textContent='暂停'
  status='replay';showReplay()
 }catch(e){finishReplay();if(e.name!=='AbortError')toast('回放载入失败')}
 finally{$('loading').hidden=true}
}
function showReplay(){
 if(status!=='replay')return
 const p=playing,now=performance.now(),dt=Math.min(.16,(now-p.last)/1000)
 p.last=now
 if(!p.paused)p.time=Math.min(p.record.time,p.time+dt*rates[p.rate])
 if(p.time>=p.record.time){p.paused=true;$('toggleReplay').textContent='重播'}
 const r=p.pose(p.time)
 scene.draw(r,{...opts,perspective:p.cam===2?2:p.cam===1?0:1,replayCam:p.cam>=2?p.cam-1:p.cam},dt)
 $('scrub').value=p.time
 $('timestamp').textContent=(p.time.toFixed(1)+' / '+p.record.time.toFixed(1))+' s'
 $('replaySpeed').textContent=Math.round(3.6*Math.hypot(r.u,r.v))+' km/h'+(r.spec.gears?' · '+r.gear+' 挡':'')
 if(p.paused)sound?.mute()
 else{sound?.update(r,opts.soundOn,undefined,opts,p.cam===2?2:p.cam===1?0:1);frameId=requestAnimationFrame(showReplay)}
}
function redisplay(){cancelAnimationFrame(frameId);playing.last=performance.now();showReplay()}
$('scrub').oninput=e=>{playing.time=+e.target.value;$('toggleReplay').textContent=playing.paused?'播放':'暂停';redisplay()}
$('toggleReplay').onclick=()=>{
 let p=playing;if(p.time>=p.record.time)p.time=0
 p.paused=!p.paused;$('toggleReplay').textContent=p.paused?'播放':'暂停';redisplay()
}
$('rate').onclick=()=>{playing.rate=(playing.rate+1)%4;$('rate').textContent=rates[playing.rate]+'×';redisplay()}
$('cam').onclick=()=>{playing.cam=(playing.cam+1)%cameras.length;$('cam').textContent=cameras[playing.cam];redisplay()}
$('exitReplay').onclick=finishReplay
function finishReplay(){
 cancelAnimationFrame(frameId);sound?.mute();status=returnTo
 $('hud').hidden=false;$('player').hidden=true;$('play').hidden=status==='menu';$('menu').hidden=status!=='menu'
 if(status==='pause'&&scene)scene.draw(k,opts,0,null,race)
 playing=null
 if(replayContext){
  const saved=replayContext;replayContext=null;track=saved.track;opts.layout=saved.layout;opts.model=saved.model;opts.driver=saved.driver;opts.rentalCC=saved.rentalCC;modCar=saved.modCar
  const back=replayReturn;replayReturn=null
  back();return
 }
 lab()
}
addEventListener('resize',()=>{if(status==='replay'&&playing.paused)redisplay()})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&status==='replay'&&!playing.paused)$('toggleReplay').click()})

window.apexReady?.()
syncGarage()
