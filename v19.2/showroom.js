import * as T from './lib/three.module.min.js'
import {loadKart,localChassis,localDriver,availableDrivers,selectedDriverKey,setDriverKey} from './kart-rig.js'
import {finishChassis,finishDriver,rigFinish} from './kart-finish.js'
import {finishState} from './surface-finish.js'
import {createEnvironmentSet} from './pbr-env.js'

// Pro 3D Paddock Showroom for V19.2:
// Bright architectural motorsport workshop with wheeled paddock kart stands,
// bay order matching the bottom selector left-to-right (270 -> 206 -> 125 -> KZ),
// aspect-adaptive unobstructed camera framing, PBR + PMREM reflections, and AC driver preview.
const order=[0,2,1,3]
const bayMeta=[
 {num:'270',sub:'FUN · 4T',hex:'#c7f222',color:0xd2fc27},
 {num:'206',sub:'COMP · 4T',hex:'#f59b23',color:0x0a73f2},
 {num:'125',sub:'DIRECT · 2T',hex:'#ff4c29',color:0xff3e1c},
 {num:'KZ',sub:'SHIFTER · 6-SPD',hex:'#22c55e',color:0xf01d0a}
]
const bayStep=2.16
const standLift=0.24
const drivers=/^(Torso|Helmet|SteeringDummy|Boots|Upper[LR]|Lower[LR])$/
const menu=document.getElementById('menu'), canvas=document.getElementById('showroom')

let active=null,serial=0,raf=0,lastTick=0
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

function makeFloorTextures(){
 const c=document.createElement('canvas');c.width=c.height=512
 const ctx=c.getContext('2d')
 ctx.fillStyle='#8c959c';ctx.fillRect(0,0,512,512)
 let seed=913
 const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 for(let i=0;i<14000;i++){
  const v=128+Math.floor(rng()*28)
  ctx.fillStyle=`rgba(${v},${v+4},${v+8},0.22)`
  ctx.fillRect(rng()*512,rng()*512,2+rng()*6,2+rng()*6)
 }
 // Crisp epoxy concrete expansion joints
 ctx.strokeStyle='rgba(62,70,78,0.42)';ctx.lineWidth=3
 ctx.strokeRect(2,2,508,508)
 ctx.strokeStyle='rgba(255,255,255,0.16)';ctx.lineWidth=1
 ctx.strokeRect(5,5,502,502)
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(9,7);map.anisotropy=8

 const rc=document.createElement('canvas');rc.width=rc.height=256
 const rctx=rc.getContext('2d')
 rctx.fillStyle='#5c5c5c';rctx.fillRect(0,0,256,256)
 for(let i=0;i<3500;i++){
  const v=66+Math.floor(rng()*48)
  rctx.fillStyle=`rgba(${v},${v},${v},0.30)`
  rctx.fillRect(rng()*256,rng()*256,4+rng()*14,4+rng()*14)
 }
 const rough=new T.CanvasTexture(rc)
 rough.wrapS=rough.wrapT=T.RepeatWrapping;rough.repeat.set(9,7);rough.anisotropy=4
 return {map,rough}
}

function makeWallTexture(){
 const c=document.createElement('canvas');c.width=512;c.height=512
 const ctx=c.getContext('2d')
 ctx.fillStyle='#d2dae0';ctx.fillRect(0,0,512,512)
 // Architectural vertical metal cladding grooves
 for(let x=0;x<512;x+=64){
  ctx.fillStyle='rgba(70,82,92,0.14)';ctx.fillRect(x,0,2,512)
  ctx.fillStyle='rgba(255,255,255,0.28)';ctx.fillRect(x+2,0,2,512)
 }
 // Horizontal panel joint
 ctx.fillStyle='rgba(60,72,82,0.18)';ctx.fillRect(0,255,512,2)
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(6,2);map.anisotropy=4
 return map
}

function makePlacard(scene,meta,x,y,z){
 const c=document.createElement('canvas');c.width=512;c.height=220
 const ctx=c.getContext('2d')
 ctx.fillStyle='#1d242a';ctx.fillRect(0,0,512,220)
 ctx.strokeStyle='#39454f';ctx.lineWidth=8;ctx.strokeRect(4,4,504,212)
 // Colored top accent bar
 ctx.fillStyle=meta.hex;ctx.fillRect(10,10,492,16)
 ctx.fillStyle='#f3f8fb';ctx.font='italic 900 108px Arial';ctx.textAlign='center';ctx.textBaseline='middle'
 ctx.fillText(meta.num,256,108)
 ctx.fillStyle='#a8b9c6';ctx.font='700 32px Arial'
 ctx.fillText(meta.sub,256,180)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 // Notice back wall faces -Z (toward camera), so PlaneGeometry rotated Math.PI around Y faces -Z cleanly!
 const o=mesh(scene,new T.PlaneGeometry(1.42,.62),new T.MeshBasicMaterial({map}),x,y,z)
 o.rotation.y=Math.PI
 return o
}

function makeBrandBanner(scene,x,y,z){
 const c=document.createElement('canvas');c.width=768;c.height=128
 const ctx=c.getContext('2d')
 ctx.fillStyle='#1a2127';ctx.fillRect(0,0,768,128)
 ctx.strokeStyle='#34404a';ctx.lineWidth=4;ctx.strokeRect(2,2,764,124)
 ctx.fillStyle='#d4fb27';ctx.fillRect(26,28,12,72)
 ctx.fillStyle='#d4fb27';ctx.font='italic 900 54px Arial';ctx.textAlign='left';ctx.textBaseline='middle'
 ctx.fillText('APEX',54,66)
 ctx.fillStyle='#f2f7fa';ctx.fillText('KART  PADDOCK',224,66)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 mesh(scene,new T.BoxGeometry(2.66,.46,.04),new T.MeshStandardMaterial({color:0x1b2228,roughness:0.5,metalness:0.4}),x,y,z+0.025)
 const o=mesh(scene,new T.PlaneGeometry(2.6,.42),new T.MeshBasicMaterial({map}),x,y,z)
 o.rotation.y=Math.PI
 return o
}

function makePaddockStand(meta,index){
 const stand=new T.Group()
 const steel=new T.MeshStandardMaterial({color:0x2a3239,roughness:0.38,metalness:0.62})
 const padMat=new T.MeshStandardMaterial({color:0x14181c,roughness:0.82,metalness:0.06})
 const tyreMat=new T.MeshStandardMaterial({color:0x1c2024,roughness:0.78,metalness:0.05})
 const hubMat=new T.MeshStandardMaterial({color:meta.color,roughness:0.35,metalness:0.35})
 const trayMat=new T.MeshStandardMaterial({color:0x363f47,roughness:0.52,metalness:0.45})

 // Top padded rails supporting the kart chassis underside cleanly between the wheels
 const railW=0.25, railL=1.02, topY=0.255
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

 // Four angled tubular corner legs
 const legGeo=new T.CylinderGeometry(0.015,0.015,0.19,8)
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const x0=sx*lowW, z0=sz>0?0.49:-0.46
  const x1=sx*railW, z1=sz>0?0.48:-0.45
  const leg=mesh(stand,legGeo,steel,(x0+x1)/2,(lowY+topY)/2,(z0+z1)/2)
  leg.rotation.z=sx*0.44
  leg.castShadow=true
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
 const plate=mesh(stand,new T.PlaneGeometry(0.30,0.11),new T.MeshBasicMaterial({map:pmap}),0,0.165,-0.502)
 plate.rotation.y=Math.PI

 return stand
}

function makeWorkbench(scene,x,z){
 const g=new T.Group();g.position.set(x,0,z)
 const bodyMat=new T.MeshStandardMaterial({color:0x2b333a,roughness:0.55,metalness:0.42})
 const topMat=new T.MeshStandardMaterial({color:0x1b2127,roughness:0.45,metalness:0.30})
 const drawerMat=new T.MeshStandardMaterial({color:0x39434c,roughness:0.48,metalness:0.45})
 const handleMat=new T.MeshStandardMaterial({color:0xcbd5dc,roughness:0.25,metalness:0.85})
 // Low-profile paddock tool cabinet cleanly below the dado lime stripe
 mesh(g,new T.BoxGeometry(1.78,0.80,0.48),bodyMat,0,0.40,0).receiveShadow=true
 mesh(g,new T.BoxGeometry(1.84,0.045,0.54),topMat,0,0.82,0)
 for(const dx of [-0.56,0,0.56]){
  for(const dy of [0.16,0.36,0.56,0.70]){
   const h=dy>0.64?0.10:0.16
   mesh(g,new T.BoxGeometry(0.50,h,0.02),drawerMat,dx,dy,-0.245)
   mesh(g,new T.BoxGeometry(0.28,0.015,0.022),handleMat,dx,dy+h*0.18,-0.26)
  }
 }
 scene.add(g)
}

function makeTyreRack(scene,x,z){
 const g=new T.Group();g.position.set(x,0,z)
 const steel=new T.MeshStandardMaterial({color:0x2c343c,roughness:0.48,metalness:0.55})
 const rubber=new T.MeshStandardMaterial({color:0x1b1f23,roughness:0.82,metalness:0.04})
 const rim=new T.MeshStandardMaterial({color:0xcfd6dc,roughness:0.32,metalness:0.7})
 for(const sx of [-0.62,0.62])mesh(g,new T.BoxGeometry(0.05,1.55,0.05),steel,sx,0.78,0)
 for(const sy of [0.52,1.18]){
  mesh(g,new T.BoxGeometry(1.28,0.04,0.36),steel,0,sy,0)
  const tyreGeo=new T.CylinderGeometry(0.14,0.14,0.18,16);tyreGeo.rotateZ(Math.PI/2)
  const hubGeo=new T.CylinderGeometry(0.07,0.07,0.186,12);hubGeo.rotateZ(Math.PI/2)
  for(let k=-2;k<=2;k++){
   mesh(g,tyreGeo,rubber,k*0.21,sy+0.16,-0.02)
   mesh(g,hubGeo,rim,k*0.21,sy+0.16,-0.02)
  }
 }
 scene.add(g)
}

function makeIdleDash(model){
 const c=document.createElement('canvas');c.width=512;c.height=256
 const ctx=c.getContext('2d')
 const bg=ctx.createLinearGradient(0,0,64,256)
 bg.addColorStop(0,'#14212b');bg.addColorStop(1,'#070c11')
 ctx.fillStyle=bg;ctx.fillRect(0,0,512,256)
 ctx.strokeStyle='#304250';ctx.lineWidth=4;ctx.strokeRect(4,4,504,248)
 for(let i=0;i<18;i++){
  ctx.fillStyle=i<4?'#c9ff24':'#1e2a32'
  ctx.fillRect(14+i*27,14,22,19)
 }
 ctx.fillStyle='#24333e';ctx.fillRect(14,44,484,2);ctx.fillRect(272,54,2,184)
 ctx.textAlign='center'
 ctx.fillStyle='#8ca3b0';ctx.font='700 20px Arial';ctx.fillText('MYCHRON  /  '+['270','125','206','KZ'][model],142,74)
 ctx.fillStyle='#f3fafd';ctx.font='900 128px Arial';ctx.fillText('0',142,196)
 ctx.fillStyle='#8da4b2';ctx.font='700 22px Arial';ctx.fillText('KM/H',142,232)
 ctx.fillStyle='#d5fc28';ctx.font='800 54px Arial';ctx.fillText('READY',392,126)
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

async function carFor(model,i,finish,maxAniso){
 let car,isAC=false
 try{car=await localChassis(model)}catch{}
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
  car=await loadKart(model)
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
 return {car,isAC,offsetZ:car.getObjectByName('Frame')?.userData?.acOffsetZ??(model===3?-0.065:-0.16)}
}

function setPreset(mode,instant=false){
 viewMode=mode
 const slot=selectedSlot(), x=bayX(slot)
 const w=Math.max(1,canvas.clientWidth), h=Math.max(1,canvas.clientHeight)
 const aspect=w/h
 const portrait=aspect<1
 const driverActive=showDriver&&!!active?.entries?.[slot]?.isAC&&!!active?.driver

 if(mode==='lineup'){
  // Fit all 4 bays (total width ~8.4m) + all 4 back-wall placards cleanly inside the open viewport band.
  const fovRad=36*Math.PI/180
  const halfSpan=4.35
  const distForWidth=halfSpan/(0.88*Math.tan(fovRad/2)*Math.max(aspect,0.52))
  camState.ttx=0
  camState.tty=portrait?0.38:0.56
  camState.ttz=0.12
  camState.tyaw=0.0
  camState.tpitch=portrait?0.17:0.20
  camState.tdist=Math.max(8.8,Math.min(24.0,distForWidth))
 }else if(mode==='rear'){
  camState.ttx=x
  camState.tty=portrait?(driverActive?0.52:0.40):(driverActive?0.64:0.52)
  camState.ttz=0.14
  camState.tyaw=2.52
  camState.tpitch=0.20
  camState.tdist=portrait?4.25:Math.max(3.05,4.2/Math.max(aspect,0.9))
 }else if(mode==='cockpit'){
  // Over-the-shoulder close-up looking forward at the AC steering wheel & live MyChron 5S LCD.
  camState.ttx=x
  camState.tty=(portrait?0.42:0.48)+standLift
  camState.ttz=-0.22
  camState.tyaw=Math.PI-0.15
  camState.tpitch=0.34
  camState.tdist=portrait?1.62:1.22
 }else{
  // Clean centered 3/4 hero view: full kart + stand sits completely above bottom selector and below top bar.
  camState.ttx=x
  camState.tty=portrait?(driverActive?0.50:0.38):(driverActive?0.62:0.48)
  camState.ttz=0.02
  camState.tyaw=0.56
  camState.tpitch=0.19
  const baseDist=driverActive?3.95:3.55
  camState.tdist=portrait?(driverActive?4.95:4.65):Math.max(baseDist,5.2/Math.max(aspect,1.0))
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
 bar.querySelectorAll('[data-cam]').forEach(b=>b.classList.toggle('active',b.dataset.cam===viewMode))
 const hasAC=!!active?.entries?.[selectedSlot()]?.isAC
 const avail=availableDrivers()
 const hasAnyDriver=hasAC&&avail.length>0
 const drvBtn=bar.querySelector('[data-driver]')
 if(drvBtn){
  drvBtn.hidden=!hasAnyDriver
  drvBtn.classList.toggle('active',showDriver&&hasAnyDriver)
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
 const tok=serial
 const drvAsset=await localDriver(key).catch(()=>null)
 if(tok!==serial||!active||!drvAsset?.scene){
  if(drvAsset?.scene){
   const tmp=new T.Scene();tmp.add(drvAsset.scene)
   dispose({scene:tmp,renderer:{dispose(){},forceContextLoss(){}}})
  }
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
 const rec=await ensureShowroomDriver(key)
 if(!active)return
 active.driver=rec
 syncDriverMount()
 setPreset(viewMode,false)
}

function ensureToolbar(){
 if(document.getElementById('showroomTools'))return
 const bar=document.createElement('div')
 bar.id='showroomTools'
 bar.innerHTML=
  '<button data-cam="hero" class="active">3/4 特写</button>'+
  '<button data-cam="rear">引擎后部</button>'+
  '<button data-cam="cockpit">座舱方向盘</button>'+
  '<button data-cam="lineup">四车总览</button>'+
  '<button data-driver="1" hidden>车手试坐</button>'+
  '<button data-driver-pick="1" hidden></button>'
 bar.querySelectorAll('button').forEach(b=>{
  b.onpointerdown=e=>e.stopPropagation()
 })
 bar.querySelectorAll('[data-cam]').forEach(b=>{
  b.onclick=e=>{e.stopPropagation();setPreset(b.dataset.cam,false)}
 })
 bar.querySelector('[data-driver]').onclick=async e=>{
  e.stopPropagation()
  showDriver=!showDriver
  if(showDriver&&active&&!active.driver){
   active.driver=await ensureShowroomDriver(currentDriverKey)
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
  setDriverKey(next.id)
  selectShowroomDriver(next.id,true)
 }
 menu.append(bar)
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
  drvScene.position.set(0,entry.car.position.y,entry.offsetZ)
  const clipKey=order[slot]===3?'steer_kz':'steer_acfl'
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
 const g=new Set(),m=new Set(),t=new Set()
 inst.scene.traverse(o=>{
  if(o.geometry)g.add(o.geometry)
  for(const v of [].concat(o.material||[])){
   m.add(v)
   for(const p of Object.values(v))if(p?.isTexture)t.add(p)
  }
 })
 t.forEach(v=>v.dispose());m.forEach(v=>v.dispose());g.forEach(v=>v.dispose())
 inst.envSet?.dispose();inst.finish?.dispose();inst.sun?.shadow?.dispose()
 inst.renderer.dispose();inst.renderer.forceContextLoss()
}

function stop(){
 serial++;cancelAnimationFrame(raf);raf=0
 if(active){dispose(active);active=null}
 menu.classList.remove('showroom-ready')
}

function renderOnce(now){
 raf=0
 if(!active||menu.hidden)return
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

 const maxPixels=settled?(w>900?1.85e6:1.25e6):0.72e6
 const scale=Math.min(settled?2:1.25,Math.sqrt(maxPixels/(w*h)),window.devicePixelRatio||1)
 renderer.setPixelRatio(scale);renderer.setSize(w,h,false)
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
  b.material.color.setHex(on?0xd4fb27:0xdde4e9)
 })
 if(spot){
  const sx=bayX(selectedSlot())
  spot.position.set(sx+1.6,4.4,-2.6)
  spot.target.position.set(sx,0.45,0)
  spot.target.updateMatrixWorld()
 }

 renderer.render(scene,camera)
 canvas.width=renderer.domElement.width;canvas.height=renderer.domElement.height
 canvas.getContext('2d').drawImage(renderer.domElement,0,0)
 menu.classList.add('showroom-ready')

 if(!settled){raf=requestAnimationFrame(renderOnce)}
 else{lastTick=0}
}

function kick(){
 if(active&&!raf&&!menu.hidden){lastTick=0;raf=requestAnimationFrame(renderOnce)}
}

async function start(){
 if(active||menu.hidden)return
 const token=++serial
 let renderer
 try{
  renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.06
  renderer.shadowMap.enabled=true
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
 }catch{return}

 const maxAniso=renderer.capabilities.getMaxAnisotropy()
 const envSet=createEnvironmentSet(renderer,['garage'])
 const scene=new T.Scene()
 scene.background=new T.Color(0x88949e)
 scene.fog=new T.Fog(0x88949e,22,48)
 scene.environment=envSet.get('garage')

 const camera=new T.PerspectiveCamera(36,1,0.08,70)

 // Bright daylight architectural paddock workshop lighting
 scene.add(new T.HemisphereLight(0xf6faff,0x6e7882,1.25))
 const sun=new T.DirectionalLight(0xfffaf2,1.95)
 sun.position.set(2.4,6.4,-4.4)
 sun.castShadow=true
 sun.shadow.mapSize.set(1024,1024)
 Object.assign(sun.shadow.camera,{left:-6.5,right:6.5,top:4.8,bottom:-4.8,near:0.5,far:20})
 sun.shadow.bias=-0.00025;sun.shadow.normalBias=0.015
 scene.add(sun);scene.add(sun.target)

 const rim=new T.DirectionalLight(0xcde2ff,0.85)
 rim.position.set(-4.5,3.8,4.6);scene.add(rim)
 const spot=new T.DirectionalLight(0xfff3e0,0.60)
 scene.add(spot);scene.add(spot.target)

 // Clean bright semi-gloss epoxy workshop floor
 const {map:floorMap,rough:floorRough}=makeFloorTextures()
 const floorMat=new T.MeshStandardMaterial({
  map:floorMap,roughnessMap:floorRough,roughness:0.32,metalness:0.08,envMapIntensity:0.80
 })
 const floor=mesh(scene,new T.PlaneGeometry(34,26),floorMat,0,0,0.6)
 floor.rotation.x=-Math.PI/2;floor.receiveShadow=true

 // Bright light-grey architectural cladding walls & ceiling soffit
 const wallMap=makeWallTexture()
 const wallMat=new T.MeshStandardMaterial({map:wallMap,roughness:0.78,metalness:0.04})
 const dadoMat=new T.MeshStandardMaterial({color:0x57616a,roughness:0.72,metalness:0.10})
 const pillarMat=new T.MeshStandardMaterial({color:0x323b43,roughness:0.46,metalness:0.52})
 const ceilMat=new T.MeshStandardMaterial({color:0xbec7ce,roughness:0.85,metalness:0.05})
 const ledMat=new T.MeshBasicMaterial({color:0xf9fcff})
 const accentMat=new T.MeshBasicMaterial({color:0xcff727})

 // Back wall + side walls + high single-sided ceiling so far lineup cameras never get blocked
 mesh(scene,new T.BoxGeometry(28,6.6,0.22),wallMat,0,3.3,2.85)
 mesh(scene,new T.BoxGeometry(28,0.88,0.26),dadoMat,0,0.44,2.83)
 mesh(scene,new T.BoxGeometry(28,0.055,0.28),accentMat,0,0.90,2.82)
 // Side enclosure walls
 mesh(scene,new T.BoxGeometry(0.24,6.6,22),wallMat,-12.5,3.3,-3.5)
 mesh(scene,new T.BoxGeometry(0.24,6.6,22),wallMat,12.5,3.3,-3.5)
 // High architectural warehouse ceiling (faces downward only so it never occludes elevated cameras)
 const ceil=mesh(scene,new T.PlaneGeometry(28,22),ceilMat,0,6.2,-3.5)
 ceil.rotation.x=Math.PI/2

 for(let i=0;i<5;i++){
  const x=(2-i)*bayStep
  mesh(scene,new T.BoxGeometry(0.14,6.2,0.28),pillarMat,x,3.1,2.72)
  if(i<4){
   const cx=bayX(i)
   mesh(scene,new T.BoxGeometry(1.75,0.05,0.18),ledMat,cx,5.2,2.15)
   mesh(scene,new T.BoxGeometry(1.75,0.05,0.22),ledMat,cx,5.6,-0.10)
   mesh(scene,new T.BoxGeometry(1.75,0.05,0.22),ledMat,cx,5.6,-2.65)
  }
 }
 // Team tool cabinets, tyre racks & center paddock banner along back wall
 makeWorkbench(scene,0,2.30)
 makeTyreRack(scene,5.25,2.42)
 makeTyreRack(scene,-5.25,2.42)
 makeBrandBanner(scene,0,2.10,2.55)

 // Four numbered paddock bays with painted floor guidelines, soft contact shadows & eye-level bay placards
 const bays=[]
 const lineMat=new T.MeshBasicMaterial({color:0xe2e8ed})
 const bayPadMat=new T.MeshStandardMaterial({color:0x768088,roughness:0.36,metalness:0.10})
 for(let i=0;i<4;i++){
  const x=bayX(i)
  const pad=mesh(scene,new T.BoxGeometry(1.94,0.006,2.52),bayPadMat,x,0.003,0)
  pad.receiveShadow=true
  // Front painted bay line highlights bright lime for the active kart
  const frontEdge=mesh(scene,new T.BoxGeometry(1.96,0.009,0.052),new T.MeshBasicMaterial({color:0xdde4e9}),x,0.006,-1.28)
  bays.push(frontEdge)
  for(const s of [-1,1]){
   mesh(scene,new T.BoxGeometry(0.036,0.008,2.56),lineMat,x+s*0.97,0.005,0)
  }
  mesh(scene,new T.BoxGeometry(1.96,0.008,0.036),lineMat,x,0.005,1.28)
  // Crisp bay placard placed cleanly at eye-level behind each kart (visible in both hero & 4-bay lineup)
  makePlacard(scene,bayMeta[i],x,1.40,2.71)

  // Soft ambient occlusion shadow under each wheeled stand
  const sc=document.createElement('canvas');sc.width=sc.height=128
  const sg=sc.getContext('2d'),gr=sg.createRadialGradient(64,64,8,64,64,60)
  gr.addColorStop(0,'rgba(0,0,0,0.46)');gr.addColorStop(0.55,'rgba(0,0,0,0.22)');gr.addColorStop(1,'rgba(0,0,0,0)')
  sg.fillStyle=gr;sg.fillRect(0,0,128,128)
  const smap=new T.CanvasTexture(sc)
  const sh=mesh(scene,new T.PlaneGeometry(1.72,2.16),new T.MeshBasicMaterial({map:smap,transparent:true,depthWrite:false}),x,0.011,0.04)
  sh.rotation.x=-Math.PI/2
 }

 const finish=await finishState(null)
 finish.uniforms.horizon.value.set(0xc2d4e2);finish.uniforms.climate.value.set(0,0,1,1)

 const entries=new Array(4).fill(null)
 const mountEntry=(res,i)=>{
  const group=new T.Group()
  group.position.set(bayX(i),0,0)
  group.add(makePaddockStand(bayMeta[i],i))
  group.add(res.car)
  scene.add(group)
  entries[i]={...res,group,slot:i,model:order[i]}
  renderer.shadowMap.needsUpdate=true
 }

 // Load the initially selected kart first so the showroom paints fast, then stream the other bays + AC driver.
 const firstSlot=selectedSlot()
 let firstCar
 try{firstCar=await carFor(order[firstSlot],firstSlot,finish,maxAniso)}catch{firstCar=null}
 if(token!==serial||menu.hidden||!firstCar){
  if(firstCar)scene.add(firstCar.car)
  dispose({scene,renderer,finish,envSet,sun})
  return
 }
 mountEntry(firstCar,firstSlot)
 currentDriverKey=selectedDriverKey()||'driver'
 active={scene,renderer,camera,bays,entries,driver:null,drivers:new Map(),maxAniso,finish,envSet,sun,spot}
 ensureToolbar()
 setPreset(viewMode,true)

 const restSlots=order.map((_,i)=>i).filter(i=>i!==firstSlot)
 const [restLoaded,drvRec]=await Promise.all([
  Promise.allSettled(restSlots.map(i=>carFor(order[i],i,finish,maxAniso).then(res=>({i,res})))),
  ensureShowroomDriver(currentDriverKey)
 ])
 if(token!==serial||menu.hidden||!active){
  for(const r of restLoaded)if(r.status==='fulfilled'){
   const tmp=new T.Scene();tmp.add(r.value.res.car)
   dispose({scene:tmp,renderer:{dispose(){},forceContextLoss(){}}})
  }
  return
 }
 for(const r of restLoaded){
  if(r.status==='fulfilled')mountEntry(r.value.res,r.value.i)
 }
 if(drvRec)active.driver=drvRec
 syncDriverMount()
 syncToolbar()
 renderOnce(performance.now())
}

// Interactive 360° orbit drag, zoom, and direct click-to-select kart in the 3D garage.
let drag=null
const raycaster=new T.Raycaster(),ptrNdc=new T.Vector2()
canvas.onpointerdown=e=>{
 if(!active||menu.hidden)return
 canvas.setPointerCapture(e.pointerId)
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false}
}
canvas.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId||!active)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 drag.x=e.clientX;drag.y=e.clientY
 if(Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)>5)drag.moved=true
 if(drag.moved){
  camState.tyaw-=dx*0.0085
  camState.tpitch=Math.max(0.06,Math.min(1.18,camState.tpitch+dy*0.0065))
  kick()
 }
}
canvas.onpointerup=canvas.onpointercancel=e=>{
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
 camState.tdist=Math.max(1.15,Math.min(24.0,camState.tdist*(1+Math.sign(e.deltaY)*0.11)))
 kick()
},{passive:false})

new MutationObserver(()=>{
 if(menu.hidden){stop()}else start()
}).observe(menu,{attributes:true,attributeFilter:['hidden']})
new MutationObserver(()=>{
 if(!active)return
 syncDriverMount()
 setPreset(viewMode,false)
}).observe(menu.querySelector('.vehicles'),{attributes:true,attributeFilter:['aria-pressed'],subtree:true})
new ResizeObserver(()=>{if(active)setPreset(viewMode,true)}).observe(canvas)
window.addEventListener('apex:driver',e=>{
 if(typeof e.detail==='string'&&e.detail!==currentDriverKey){
  selectShowroomDriver(e.detail,false)
 }
})
start()
