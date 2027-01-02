import {paint,releaseSkin} from './liveries.js'
import {fitRental} from './rental.js'
import {buildWorkshop} from './workshop.js'
import * as T from './lib/three.module.min.js'
import {loadKart,localChassis,localDriver,availableDrivers,selectedDriverKey,setDriverKey} from './kart-rig.js'
import {RAIN,kartKey} from './dynamics.js'
import {tyreTread,finishChassis,finishDriver,rigFinish} from './kart-finish.js'
import {finishState} from './surface-finish.js'
import {createEnvironmentSet} from './pbr-env.js'

const order=[0,2,1,3]
const wetSets=order.map((_,model)=>{
 try{
  const cc=Number(document.getElementById(model===0?'rentalDisplacement':'displacement')?.textContent)
  return JSON.parse(localStorage.getItem('apex25.tune.'+kartKey(model,cc)))?.compound===RAIN
 }catch{return false}
})
window.addEventListener('apex:tyres',({detail:{model,rain}})=>{
 wetSets[model]=rain
 active?.entries[order.indexOf(model)]?.tread(rain)
 kick()
})
document.addEventListener('apex:skin',({detail:model})=>{
 const entry=active?.entries[order.indexOf(model)]
 if(entry?.isAC)paint(entry.car,model).then(kick)
})
const bayMeta=[
 {num:'FUN',hex:'#76bdff',color:0x208aff},
 {num:'4T',hex:'#f59b23',color:0x0a73f2},
 {num:'125',hex:'#ff4c29',color:0xff3e1c},
 {num:'KZ',hex:'#ff6358',color:0xf01d0a}
]
const bayStep=2.35
const standLift=0.43
const drivers=/^(Torso|Helmet|SteeringDummy|Boots|Upper[LR]|Lower[LR])$/
const menu=document.getElementById('menu'), canvas=document.getElementById('showroom')

const compact=!!window.apexAppleTouch
let job=null,active=null,raf=0,lastTick=0
let viewMode='hero' // 'hero' | 'rear' | 'cockpit' | 'lineup'
let showDriver=false
let currentDriverKey=selectedDriverKey()||'driver'
const camState={
 yaw:0.56, pitch:0.20, dist:3.6, tx:0, ty:0.52, tz:0,
 tyaw:0.56, tpitch:0.20, tdist:3.6, ttx:0, tty:0.52, ttz:0
}

function mesh(parent,g,m,x,y,z){
 const o=new T.Mesh(g,m);o.position.set(x,y,z);parent.add(o);return o
}

// Camera looks from -Z toward +Z, so +X is screen-LEFT and -X is screen-RIGHT.
// Placing i=0 (270) at +X and i=3 (KZ) at -X aligns the 3D bays left-to-right with the UI cards.
function bayX(i){return (1.5-i)*bayStep}
function selectedModel(){
 return Number(menu.querySelector('.vehicles [aria-pressed="true"]')?.dataset.model??0)
}
function selectedSlot(){
 const m=selectedModel()
 const idx=order.indexOf(m)
 return idx>=0?idx:0
}

function makePaddockStand(meta,index){
 const stand=new T.Group()
 const steel=new T.MeshStandardMaterial({color:0x2a3239,roughness:0.38,metalness:0.62})
 const padMat=new T.MeshStandardMaterial({color:0x14181c,roughness:0.82,metalness:0.06})
 const tyreMat=new T.MeshStandardMaterial({color:0x1c2024,roughness:0.78,metalness:0.05})
 const hubMat=new T.MeshStandardMaterial({color:meta.color,roughness:0.35,metalness:0.35})
 const trayMat=new T.MeshStandardMaterial({color:0x363f47,roughness:0.52,metalness:0.45})

 // Top padded rails supporting the kart chassis underside cleanly between the wheels
 const railW=0.25, railL=1.02, topY=standLift+.025
 for(const s of [-1,1]){
  const rail=mesh(stand,new T.BoxGeometry(0.036,0.034,railL),steel,s*railW,topY,0.02)
  rail.castShadow=true;rail.receiveShadow=true
  mesh(stand,new T.BoxGeometry(0.042,0.012,railL*0.92),padMat,s*railW,topY+0.02,0.02)
 }
 // Upper front/rear crossbars
 for(const z of [-0.46,0.50]){
  const bar=mesh(stand,new T.BoxGeometry(railW*2+0.036,0.03,0.034),steel,0,topY-0.012,z)
  bar.castShadow=true
 }
 // Lower frame & steel tool tray
 const lowW=0.33, lowY=0.105
 for(const s of [-1,1]){
  const r=mesh(stand,new T.BoxGeometry(0.03,0.028,1.04),steel,s*lowW,lowY,0.02)
  r.castShadow=true
 }
 for(const z of [-0.48,0.52]){
  const c=mesh(stand,new T.BoxGeometry(lowW*2+0.03,0.028,0.03),steel,0,lowY,z)
  c.castShadow=true
 }
 const tray=mesh(stand,new T.BoxGeometry(lowW*1.86,0.014,0.88),trayMat,0,lowY+0.008,0.02)
 tray.receiveShadow=true

 // Cross-braced folding trolley with through-bolts.
 for(const side of [-1,1]){
  for(const sign of [-1,1]){
   const a=new T.Vector3(side*(lowW+.019*sign),lowY,.02+sign*.46)
   const b=new T.Vector3(side*(railW+.019*sign),topY,.02-sign*.46)
   const leg=mesh(stand,new T.BoxGeometry(.028,a.distanceTo(b),.038),steel,0,0,0)
   leg.position.lerpVectors(a,b,.5)
   leg.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize())
   leg.castShadow=true
  }
  const bolt=mesh(stand,new T.CylinderGeometry(.023,.023,.098,12),hubMat,side*.29,(lowY+topY)/2,.02)
  bolt.rotation.z=Math.PI/2
 }
 // Four rubber paddock trolley wheels resting on y=0
 const wheelGeo=new T.CylinderGeometry(0.056,0.056,0.034,14)
 wheelGeo.rotateZ(Math.PI/2)
 const hubGeo=new T.CylinderGeometry(0.026,0.026,0.038,10)
 hubGeo.rotateZ(Math.PI/2)
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const wx=sx*(lowW+0.022), wz=sz>0?0.44:-0.42
  const w=mesh(stand,wheelGeo,tyreMat,wx,0.056,wz)
  w.castShadow=true
  mesh(stand,hubGeo,hubMat,wx,0.056,wz)
  mesh(stand,new T.BoxGeometry(0.026,0.05,0.026),steel,sx*lowW,0.082,wz)
 }

 // Front bay tag plate mounted cleanly on the front crossbar facing -Z
 const pc=document.createElement('canvas');pc.width=256;pc.height=96
 const pctx=pc.getContext('2d')
 pctx.fillStyle='#192026';pctx.fillRect(0,0,256,96)
 pctx.fillStyle=meta.hex;pctx.fillRect(0,0,22,96)
 pctx.fillStyle='#eef5f8';pctx.font='italic 900 54px Arial';pctx.textAlign='center';pctx.textBaseline='middle'
 pctx.fillText('0'+(index+1)+' · '+meta.num,138,50)
 const pmap=new T.CanvasTexture(pc);pmap.colorSpace=T.SRGBColorSpace;pmap.anisotropy=4
 const plate=mesh(stand,new T.PlaneGeometry(0.39,0.146),new T.MeshBasicMaterial({map:pmap}),0,0.201,-0.502)
 plate.rotation.y=Math.PI

 return stand
}

function makeIdleDash(model){
 const c=document.createElement('canvas');c.width=512;c.height=256
 const ctx=c.getContext('2d')
 const bg=ctx.createLinearGradient(0,0,64,256)
 bg.addColorStop(0,'#14212b');bg.addColorStop(1,'#070c11')
 ctx.fillStyle=bg;ctx.fillRect(0,0,512,256)
 ctx.strokeStyle='#304250';ctx.lineWidth=4;ctx.strokeRect(4,4,504,248)
 for(let i=0;i<18;i++){
  ctx.fillStyle=i<4?'#55afff':'#1e2a32'
  ctx.fillRect(14+i*27,14,22,19)
 }
 ctx.fillStyle='#24333e';ctx.fillRect(14,44,484,2);ctx.fillRect(272,54,2,184)
 ctx.textAlign='center'
 ctx.fillStyle='#8ca3b0';ctx.font='700 20px Arial';ctx.fillText('APEX  /  '+['270','125','4T','KZ'][model],142,74)
 ctx.fillStyle='#f3fafd';ctx.font='900 128px Arial';ctx.fillText('0',142,196)
 ctx.fillStyle='#8da4b2';ctx.font='700 22px Arial';ctx.fillText('KM/H',142,232)
 ctx.fillStyle='#82c4ff';ctx.font='800 54px Arial';ctx.fillText('READY',392,126)
 ctx.fillStyle='#90a6b3';ctx.font='700 26px monospace';ctx.fillText(model===3?'G1  6-SPD':'STAND BY',392,206)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.flipY=false;map.anisotropy=4
 return new T.MeshBasicMaterial({map,toneMapped:false})
}

function recolor(root,color){
 const target=root.getObjectByName('Fairings')||root.getObjectByName('Fairing')
 target?.traverse(o=>{
  const a=o.geometry?.attributes.color
  if(!a)return
  const c=new T.Color(color)
  for(let i=0;i<a.count;i++){const r=a.getX(i),g=a.getY(i),b=a.getZ(i),v=Math.max(r,g,b);if(v-Math.min(r,g,b)>.15)a.setXYZ(i,c.r*v,c.g*v,c.b*v)}
  a.needsUpdate=true
 })
}

async function carFor(model,i,finish,maxAniso,options){
 let car,isAC=false
 try{car=await localChassis(model,options)}catch(e){if(options.signal.aborted)throw e}
 if(car){
  isAC=true
  finishChassis(car,null,model,maxAniso)
  const dash=car.getObjectByName('DASH_SCREEN')
  if(dash){
   const old=dash.material
   dash.material=makeIdleDash(model)
   old?.dispose?.()
  }
 }else{
  car=await loadKart(model,options)
  const replacements=new Map()
  car.traverse(o=>{
   if(drivers.test(o.name))o.visible=false
   if(!o.isMesh)return
   o.castShadow=true;o.receiveShadow=true
   const m=o.material
   if(!replacements.has(m))replacements.set(m,rigFinish(m.name,finish))
   o.material=replacements.get(m)
  })
  for(const m of replacements.keys())m.dispose()
  if(model===0){
   fitRental(car,true)
   const screen=car.getObjectByName('DASH_SCREEN')
   screen.material.dispose()
   screen.material=makeIdleDash(model);screen.material.map.flipY=true
  }
  if(model===2||model===3)recolor(car,bayMeta[i].color)
  if(model===3){
   const rod=new T.Mesh(new T.CylinderGeometry(.009,.009,.31,10),new T.MeshStandardMaterial({color:0xd0d5da,metalness:.85,roughness:.25}))
   rod.position.set(.241,.284,-.106);rod.rotation.x=-.29
   const knob=new T.Mesh(new T.SphereGeometry(.027,14,10),new T.MeshStandardMaterial({color:0xef4524,roughness:.3}))
   knob.position.set(.241,.433,-.15);car.add(rod,knob)
  }
 }
 // Compute visible bounding box so chassis rests cleanly atop the wheeled paddock stand.
 const box=new T.Box3()
 car.updateMatrixWorld(true)
 car.traverse(o=>{
  if(!o.isMesh||!o.visible)return
  let vis=true;for(let p=o.parent;p;p=p.parent)if(!p.visible){vis=false;break}
  if(!vis)return
  o.geometry.computeBoundingBox()
  if(o.geometry.boundingBox)box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld))
 })
 const minY=Number.isFinite(box.min.y)?box.min.y:0
 car.position.y=-minY+standLift
 return {car,isAC,tread:tyreTread(car),offsetY:car.getObjectByName('Frame')?.userData?.acOffsetY??0,offsetZ:car.getObjectByName('Frame')?.userData?.acOffsetZ??(model===3?-0.065:-0.16)}
}

function setPreset(mode,instant=false){
 viewMode=mode
 const requested=selectedSlot()
 // Hold the last occupied bay until the newly selected kart is ready.
 if(active?.entries[requested])active.focus=requested
 const slot=active?.focus??requested,x=bayX(slot)
 const w=Math.max(1,canvas.clientWidth), h=Math.max(1,canvas.clientHeight)
 const aspect=w/h
 const portrait=aspect<1
 const driverActive=showDriver&&!!active?.entries?.[slot]?.isAC&&!!active?.driver

 if(mode==='lineup'&&portrait){
  // Look down the row on tall screens so the four karts read top to bottom.
  camState.ttx=.89
  camState.tty=.72
  camState.ttz=-.08
  camState.tyaw=1.49
  camState.tpitch=.84
  camState.tdist=Math.max(19.65,6.7/aspect)
 }else if(mode==='lineup'){
  // Fit all 4 bays (total width ~9.4m) + all 4 back-wall placards cleanly inside the open viewport band.
  const fovRad=36*Math.PI/180
  const halfSpan=4.7
  const distForWidth=halfSpan/(0.88*Math.tan(fovRad/2)*aspect)
  camState.ttx=0
  camState.tty=0.98
  camState.ttz=0.12
  camState.tyaw=0.0
  camState.tpitch=0.149
  camState.tdist=Math.max(8.8,distForWidth)
 }else if(mode==='rear'){
  camState.ttx=x
  camState.tty=driverActive ? .81 : .61
  camState.ttz=0.14
  camState.tyaw=slot===0?3.76:2.52
  camState.tpitch=0.20
  camState.tdist=Math.max(3.5,3.98/aspect)
 }else if(mode==='cockpit'){
  // Over-the-shoulder close-up looking forward at the AC steering wheel & live MyChron 5S LCD.
  camState.ttx=x
  camState.tty=(portrait?0.42:0.48)+standLift
  camState.ttz=-0.22
  camState.tyaw=Math.PI-0.15
  camState.tpitch=0.34
  camState.tdist=Math.max(1.22,.84/aspect)
 }else{
  // Clean centered 3/4 hero view: full kart + stand sits completely above bottom selector and below top bar.
  camState.ttx=x
  camState.tty=driverActive ? .79 : slot===0 ? .652 : .627
  camState.ttz=0.02
  camState.tyaw=(slot===3?-1:1)*(portrait ? .265 : .52)
  camState.tpitch=slot===0 ? .365 : .19
  const baseDist=driverActive?4.25:slot===0?4.21:3.93
  camState.tdist=Math.max(baseDist,3.91/aspect)
 }
 if(instant){
  camState.tx=camState.ttx;camState.ty=camState.tty;camState.tz=camState.ttz
  camState.yaw=camState.tyaw;camState.pitch=camState.tpitch;camState.dist=camState.tdist
  syncToolbar()
  renderOnce(performance.now())
  return
 }
 syncToolbar()
 kick()
}

function syncToolbar(){
 const bar=document.getElementById('showroomTools')
 if(!bar)return
 bar.querySelectorAll('[data-cam]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.cam===viewMode)))
 const hasAC=!!active?.entries?.[selectedSlot()]?.isAC
 const avail=availableDrivers()
 const hasAnyDriver=hasAC&&avail.length>0
 const drvBtn=bar.querySelector('[data-driver]')
 if(drvBtn){
  drvBtn.hidden=!hasAnyDriver
  drvBtn.setAttribute('aria-pressed',String(showDriver&&hasAnyDriver))
 }
 const pickBtn=bar.querySelector('[data-driver-pick]')
 if(pickBtn){
  pickBtn.hidden=!(hasAC&&avail.length>1)
  const meta=avail.find(d=>d.id===currentDriverKey)||avail[0]
  if(meta){
   pickBtn.textContent='车手：'+meta.label
   pickBtn.classList.toggle('verstappen',meta.id.startsWith('driver_ver'))
  }
 }
}

async function ensureShowroomDriver(key){
 if(!active)return null
 if(active.drivers.has(key))return active.drivers.get(key)
 const garage=active
 if(garage.pendingDrivers.has(key))return garage.pendingDrivers.get(key)
 const pending=loadDriver(garage,key).finally(()=>garage.pendingDrivers.delete(key))
 garage.pendingDrivers.set(key,pending)
 return pending
}
async function loadDriver(garage,key){
 const drvAsset=await localDriver(key,{signal:garage.ctl.signal}).catch(()=>null)
 if(active!==garage||!drvAsset?.scene){
  if(drvAsset?.scene)dispose({scene:drvAsset.scene})
  return null
 }
 finishDriver(drvAsset.scene,null,active.maxAniso)
 const mixer=new T.AnimationMixer(drvAsset.scene)
 const actions={}
 for(const clip of drvAsset.animations){
  if(!/^steer_/.test(clip.name))continue
  const act=mixer.clipAction(clip);act.play();act.paused=true;act.setEffectiveWeight(0)
  actions[clip.name]=act
 }
 drvAsset.scene.visible=false
 active.scene.add(drvAsset.scene)
 const rec={id:key,scene:drvAsset.scene,mixer,actions}
 active.drivers.set(key,rec)
 return rec
}

async function selectShowroomDriver(key,autoShow=false){
 currentDriverKey=key
 if(autoShow)showDriver=true
 syncToolbar()
 if(!active)return
 if(!showDriver){active.driver=null;syncDriverMount();return}
 const garage=active,rec=await ensureShowroomDriver(key)
 if(active!==garage||key!==currentDriverKey)return
 active.driver=rec
 syncDriverMount()
 setPreset(viewMode,false)
}

function ensureToolbar(){
 const picker=document.getElementById('cameraPicker')
 picker.hidden=false
 if(document.getElementById('showroomTools'))return
 const bar=document.createElement('div')
 bar.id='showroomTools'
 bar.className='garageList'
 bar.innerHTML=
  '<button data-cam="hero">整车特写</button>'+
  '<button data-cam="rear">车尾引擎</button>'+
  '<button data-cam="cockpit">驾驶座舱</button>'+
  '<button data-cam="lineup">四车总览</button>'+
  '<button data-driver="1" hidden>车手试坐</button>'+
  '<button data-driver-pick="1" hidden></button>'
 bar.querySelectorAll('[data-cam]').forEach(b=>{
  b.onclick=e=>{e.stopPropagation();setPreset(b.dataset.cam,false)}
 })
 bar.querySelector('[data-driver]').onclick=async e=>{
  e.stopPropagation()
  showDriver=!showDriver
  if(showDriver&&active&&!active.driver){
   const garage=active,key=currentDriverKey,rec=await ensureShowroomDriver(key)
   if(active!==garage||key!==currentDriverKey)return
   active.driver=rec
  }
  syncDriverMount()
  setPreset(viewMode,false)
 }
 bar.querySelector('[data-driver-pick]').onclick=e=>{
  e.stopPropagation()
  const avail=availableDrivers()
  if(avail.length<2)return
  const idx=avail.findIndex(d=>d.id===currentDriverKey)
  const next=avail[(idx+1)%avail.length]
  showDriver=true
  setDriverKey(next.id)
 }
 picker.append(bar)
}

function syncDriverMount(){
 if(!active)return
 for(const rec of active.drivers.values())rec.scene.visible=false
 const slot=selectedSlot(), entry=active.entries[slot]
 if(!active.driver)return
 const {scene:drvScene,mixer,actions}=active.driver
 if(showDriver&&entry?.isAC){
  entry.group.add(drvScene)
  drvScene.visible=true
  drvScene.position.set(0,entry.car.position.y+entry.offsetY,entry.offsetZ)
  const clipKey=order[slot]===0?'steer_fx7':order[slot]===3?'steer_kz':'steer_acfl'
  for(const [k,act] of Object.entries(actions)){
   if(k===clipKey){act.setEffectiveWeight(1);act.time=0.5}
   else act.setEffectiveWeight(0)
  }
  mixer.update(0)
 }else{
  drvScene.visible=false
 }
 if(active?.renderer)active.renderer.shadowMap.needsUpdate=true
}

function dispose(inst){
 for(const entry of inst.entries||[])if(entry)releaseSkin(entry.car)
 const g=new Set(),m=new Set(),t=new Set()
 inst.scene?.traverse(o=>{
  if(o.isInstancedMesh)o.dispose()
  if(o.geometry)g.add(o.geometry)
  for(const v of [].concat(o.material||[])){
   m.add(v)
   for(const p of Object.values(v))if(p?.isTexture)t.add(p)
  }
 })
 t.forEach(v=>v.dispose());m.forEach(v=>v.dispose());g.forEach(v=>v.dispose())
 inst.envSet?.dispose();inst.finish?.dispose();inst.sun?.shadow?.dispose()
 if(inst.renderer){
  const el=inst.renderer.domElement
  el.removeEventListener('webglcontextlost',inst.onLost)
  inst.renderer.dispose()
  inst.renderer.forceContextLoss()
  el.width=el.height=1
 }
}

function stop(){
 const old=job
 job=active=drag=null
 cancelAnimationFrame(raf);raf=lastTick=0
 if(old){
  clearTimeout(old.watchdog)
  old.ctl.abort()
  dispose(old)
 }
 canvas.width=canvas.height=1
 menu.classList.remove('showroom-ready')
 delete menu.dataset.garageComplete
 delete menu.dataset.garageCars
 const picker=document.getElementById('cameraPicker')
 picker.open=false;picker.hidden=true
}

function fallback(owner,error){
 if(!owner||owner!==job)return
 console.warn('3D Garage:',error)
 stop()
 if(!menu.hidden)window.dispatchEvent(new Event('apex:garage-fallback'))
}

function renderOnce(now){
 cancelAnimationFrame(raf);raf=0
 if(!active||menu.hidden)return
 try{draw(now)}catch(e){fallback(active,e)}
}
function draw(now){
 const rawDt=lastTick?(now-lastTick)/1000:0.016
 lastTick=now
 const {scene,renderer,camera,bays,spot}=active
 const w=canvas.clientWidth,h=canvas.clientHeight
 if(w<1||h<1)return

 // Smooth glide on fast GPUs; snap cleanly on slow/software frames so clicks stay instant.
 const snap=rawDt>0.18&&!drag
 const k=snap?1:1-Math.exp(-Math.min(0.12,rawDt)*11)
 const lerp=(a,b)=>a+(b-a)*k
 camState.tx=lerp(camState.tx,camState.ttx)
 camState.ty=lerp(camState.ty,camState.tty)
 camState.tz=lerp(camState.tz,camState.ttz)
 camState.yaw=lerp(camState.yaw,camState.tyaw)
 camState.pitch=lerp(camState.pitch,camState.tpitch)
 camState.dist=lerp(camState.dist,camState.tdist)

 const settled=!drag&&
  Math.abs(camState.tx-camState.ttx)+Math.abs(camState.ty-camState.tty)+Math.abs(camState.tz-camState.ttz)+
  Math.abs(camState.yaw-camState.tyaw)+Math.abs(camState.pitch-camState.tpitch)+Math.abs(camState.dist-camState.tdist)<0.004

 const maxPixels=compact?(settled?820000:440000):settled?(w>900?1.85e6:1.25e6):0.72e6
 const ratio=compact?(settled?1.6:1.1):(settled?2:1.25)
 const scale=Math.min(ratio,Math.sqrt(maxPixels/(w*h)),window.devicePixelRatio||1)
 if(renderer.getPixelRatio()!==scale)renderer.setPixelRatio(scale)
 if(renderer.domElement.width!==Math.floor(w*scale)||renderer.domElement.height!==Math.floor(h*scale))renderer.setSize(w,h,false)
 camera.aspect=w/h;camera.updateProjectionMatrix()

 const cp=Math.cos(camState.pitch),sp=Math.sin(camState.pitch)
 camera.position.set(
  camState.tx+Math.sin(camState.yaw)*cp*camState.dist,
  camState.ty+sp*camState.dist,
  camState.tz-Math.cos(camState.yaw)*cp*camState.dist
 )
 camera.lookAt(camState.tx,camState.ty,camState.tz)

 const selected=selectedModel()
 bays.forEach((b,i)=>{
  const on=order[i]===selected
  b.material.color.setHex(on?0x66afff:0xdde4e9)
 })
 if(spot){
  const sx=bayX(selectedSlot())
  spot.position.set(sx+.68,3.53,-1.38)
  spot.target.position.set(sx,0.45,0)
  spot.target.updateMatrixWorld()
 }

 active.cutaway(camera.position)
 renderer.render(scene,camera)
 if(canvas.width!==renderer.domElement.width)canvas.width=renderer.domElement.width
 if(canvas.height!==renderer.domElement.height)canvas.height=renderer.domElement.height
 canvas.getContext('2d').drawImage(renderer.domElement,0,0)
 if(!menu.classList.contains('showroom-ready')){
  clearTimeout(active.watchdog)
  menu.classList.add('showroom-ready')
 }

 if(!settled){raf=requestAnimationFrame(renderOnce)}
 else{lastTick=0}
}

function kick(){
 if(active&&!raf&&!menu.hidden){lastTick=0;raf=requestAnimationFrame(renderOnce)}
}

const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve))

async function start(owner){
 // Give the menu a paint before compiling shaders. The menu remains usable
 // throughout, including while the first kart is still downloading.
 await nextFrame()
 await nextFrame()
 if(job!==owner||menu.hidden)return
 const {signal}=owner.ctl
 owner.watchdog=setTimeout(()=>fallback(owner,'首帧超时'),20000)
 const renderer=owner.renderer=new T.WebGLRenderer({antialias:!compact,alpha:false,powerPreference:'high-performance'})
 owner.onLost=()=>fallback(owner,'WebGL 上下文丢失')
 renderer.domElement.addEventListener('webglcontextlost',owner.onLost)
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=1.06
 renderer.shadowMap.enabled=true
 renderer.shadowMap.autoUpdate=false
 renderer.shadowMap.needsUpdate=true
 renderer.shadowMap.type=T.PCFShadowMap
 const maxAniso=Math.min(compact?4:Infinity,renderer.capabilities.getMaxAnisotropy())
 const envSet=owner.envSet=createEnvironmentSet(renderer,['garage'])
 const scene=owner.scene=new T.Scene()
 scene.background=new T.Color(0x545962)
 scene.fog=new T.Fog(0xa9b5bc,42,68)
 scene.environment=envSet.get('garage')

 const camera=new T.PerspectiveCamera(36,1,0.048,110)

 // Bright daylight architectural paddock workshop lighting
 scene.add(new T.HemisphereLight(0xe1f0ff,0x797068,.79))
 const sun=owner.sun=new T.DirectionalLight(0xffebcc,2.28)
 sun.position.set(-5.3,4.1,-3.2)
 sun.castShadow=true
 const shadowSize=compact?512:canvas.clientWidth>960?2048:1024
 sun.shadow.mapSize.set(shadowSize,shadowSize);sun.shadow.radius=2.4
 Object.assign(sun.shadow.camera,{left:-6.5,right:6.5,top:4.8,bottom:-4.8,near:0.5,far:20})
 sun.shadow.bias=-0.00025;sun.shadow.normalBias=0.006;sun.shadow.camera.updateProjectionMatrix()
 scene.add(sun);scene.add(sun.target)

 const rim=new T.DirectionalLight(0xd2e6ff,1.64)
 rim.position.set(2.2,4.8,3.6);scene.add(rim)
 const spot=new T.SpotLight(0xf4f9ff,17,0,.48,.87,2)
 scene.add(spot);scene.add(spot.target)

 // Fetch workshop textures and the selected car in parallel.
 const firstSlot=owner.focus=selectedSlot()
 const finish=owner.finish=await finishState(null)
 if(signal.aborted){finish.dispose();return}
 const car=async(i,priority)=>{
  const res=await carFor(order[i],i,finish,maxAniso,{signal,priority,timeout:priority==='low'?6000:10000})
  if(signal.aborted){dispose({scene:res.car});return null}
  // Track unmounted meshes too, in case the workshop is slower than the car.
  scene.add(res.car)
  return res
 }
 const [cutaway,firstCar]=await Promise.all([
  buildWorkshop(scene,order.map((_,i)=>bayX(i)),signal),car(firstSlot,'high')
 ])
 if(signal.aborted||menu.hidden)return
 const bays=order.map((_,i)=>{
  const marker=mesh(scene,new T.BoxGeometry(1.94,.003,.048),new T.MeshStandardMaterial(),bayX(i),.002,-1.34)
  marker.receiveShadow=true
  return marker
 })
 finish.uniforms.horizon.value.set(0xc2d4e2);finish.uniforms.climate.value.set(0,0,1,1)

 const entries=owner.entries=new Array(4).fill(null)
 const mountEntry=(res,i)=>{
  const group=new T.Group()
  group.position.set(bayX(i),0,0)
  group.add(makePaddockStand(bayMeta[i],i))
  res.tread(wetSets[order[i]])
  group.add(res.car)
  scene.add(group)
  entries[i]={...res,group,slot:i,model:order[i]}
  menu.dataset.garageCars=String(entries.filter(Boolean).length)
  if(res.isAC)paint(res.car,order[i]).then(kick).catch(()=>{})
  renderer.shadowMap.needsUpdate=true
 }

 mountEntry(firstCar,firstSlot)
 currentDriverKey=selectedDriverKey()||'driver'
 active=Object.assign(owner,{cutaway,camera,bays,driver:null,drivers:new Map(),pendingDrivers:new Map(),maxAniso,spot})
 ensureToolbar()
 setPreset(viewMode,true)
 if(signal.aborted)return
 if(showDriver)selectShowroomDriver(currentDriverKey)

 const remaining=order.map((_,i)=>i).filter(i=>i!==firstSlot)
 async function fill(i){
  try{
   const res=await car(i,'low')
   if(!res||signal.aborted)return
   mountEntry(res,i)
   if(i===selectedSlot()){
    syncDriverMount()
    setPreset(viewMode,false)
   }else kick()
  }catch(e){
   if(signal.aborted)return
   if(i===selectedSlot())throw e
   console.warn('Garage bay',i,e)
  }
 }
 if(compact){
  // Paint each bay before decoding another. A newly tapped kart gets
  // the next slot without interrupting an in-flight download.
  while(remaining.length){
   await nextFrame()
   await nextFrame()
   if(signal.aborted||menu.hidden)return
   const index=Math.max(0,remaining.indexOf(selectedSlot()))
   await fill(remaining.splice(index,1)[0])
  }
 }else await Promise.all(remaining.map(fill))
 if(!signal.aborted)menu.dataset.garageComplete=''
}

// Interactive 360° orbit drag, zoom, and direct click-to-select kart in the 3D garage.
let drag=null
const raycaster=new T.Raycaster(),ptrNdc=new T.Vector2()
canvas.onpointerdown=e=>{
 if(!active||menu.hidden||drag||!e.isPrimary||e.button!==0)return
 canvas.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false}
}
canvas.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId||!active)return
 if(!drag.moved&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<=5)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 drag.x=e.clientX;drag.y=e.clientY;drag.moved=true
 // The camera looks toward +Z. Orbit in the opposite world direction
 // so a point on the near car body follows the finger horizontally.
 camState.tyaw+=dx*0.0085
 camState.tpitch=Math.max(0.06,Math.min(1.18,camState.tpitch+dy*0.0065))
 kick()
}
canvas.onpointercancel=canvas.onlostpointercapture=e=>{
 if(!drag||drag.id!==e.pointerId)return
 drag=null;kick()
}
canvas.onpointerup=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const clicked=!drag.moved
 drag=null
 if(!clicked){kick();return}
 if(active){
  const r=canvas.getBoundingClientRect()
  ptrNdc.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1)
  raycaster.setFromCamera(ptrNdc,active.camera)
  for(const entry of active.entries){
   if(!entry)continue
   if(raycaster.intersectObject(entry.group,true).length){
    const btn=menu.querySelector(`.vehicles [data-model="${entry.model}"]`)
    if(btn&&btn.getAttribute('aria-pressed')!=='true'){btn.click()}
    else if(viewMode==='lineup'){setPreset('hero',false)}
    break
   }
  }
 }
}
canvas.addEventListener('wheel',e=>{
 if(!active||menu.hidden)return
 e.preventDefault()
 camState.tdist=Math.max(1.15,Math.min(32.0,camState.tdist*(1+Math.sign(e.deltaY)*0.11)))
 kick()
},{passive:false})

new MutationObserver(()=>{
 if(menu.hidden||menu.hasAttribute('data-static'))stop();else launch()
}).observe(menu,{attributes:true,attributeFilter:['hidden','data-static']})
new MutationObserver(()=>{
 if(!active){
  if(job?.focus!=null&&job.focus!==selectedSlot()){stop();launch()}
  return
 }
 if(menu.hasAttribute('data-garage-complete')&&!active.entries[selectedSlot()]){
  fallback(active,'所选车辆未载入');return
 }
 syncDriverMount()
 setPreset(viewMode,false)
}).observe(menu.querySelector('.vehicles'),{attributes:true,attributeFilter:['aria-pressed'],subtree:true})
new ResizeObserver(()=>{if(active)setPreset(viewMode,true)}).observe(canvas)
window.addEventListener('apex:driver',e=>{
 if(typeof e.detail==='string'&&e.detail!==currentDriverKey){
  selectShowroomDriver(e.detail,false)
 }
})
function launch(){
 if(job||menu.hidden||menu.hasAttribute('data-static'))return
 const owner=job={ctl:new AbortController()}
 start(owner).catch(e=>fallback(owner,e))
}
launch()
