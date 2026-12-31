import {fitRental} from './rental.js'
import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/GLTFLoader.js'
import {tyreTread,mountKit,rigFinish,finishChassis,finishDriver,contactShadow} from './kart-finish.js'
import {clamp} from './track.js'
const V=T.Vector3,PI=Math.PI
const filenames=['K270.glb','R125.glb','R125.glb','R125.glb']
const rawCache=new Map()

export async function loadKart(model){
 // Each rig modifies its own geometry. Share bytes, never mesh instances.
 const name=filenames[model]
 if(!rawCache.has(name)){
  const url=new URL(name,import.meta.url)
  const download=async()=>{
   if(typeof DecompressionStream==='function'){
    try{
     const packed=await fetch(url.href+'.gz')
     if(!packed.ok)throw Error(name)
     const data=await packed.arrayBuffer()
     if(new Uint8Array(data)[0]!==31)return data
     return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    }catch{} // Static hosts may not serve .gz files.
   }
   const r=await fetch(url)
   if(!r.ok)throw Error(name)
   return r.arrayBuffer()
  }
  rawCache.set(name,download().catch(e=>{rawCache.delete(name);throw e}))
 }
 const file=await new GLTFLoader().parseAsync(await rawCache.get(name),'')
 return file.scene
}

// Only the private practice build or an explicitly opened file can supply
// the HIKC rig. Never fetch third-party models from the owner's repository.
export function isHikcRig(asset){
 const root=asset.root
 if(root.getObjectByName('Frame')?.userData.apexRig!=='HIKC-125-v1')return false
 const names=['Frame','Seat','Torso','Helmet','Steering','UpperL','UpperR','LowerL','LowerR','Fairing','Engine',
  'WHEEL_LF','WHEEL_RF','WHEEL_LR','WHEEL_RR']
 const size=asset.bounds.getSize(new V())
 if(asset.triangles>50000||!(size.x>1.35&&size.x<1.6&&size.y>.9&&size.y<1.1&&size.z>1.65&&size.z<1.95)||
    !names.every(n=>root.getObjectByName(n)?.parent===root)||
    asset.meshes.some(m=>!m.geometry.attributes.color||!m.geometry.attributes.normal||Array.isArray(m.material))){
  throw Error('HIKC 车模部件不完整，请使用原始 HIKC-125.glb。')
 }
 return true
}

export function selectBody(car,model){
 // Clone the hierarchy so moving parts and the live dashboard never mutate
 // the retained model when re-entering a session or switching cameras.
 if(car?.rigged)return {built:model===1?car.root.clone(true):null,overlay:null}
 return {built:null,overlay:car}
}

function fmtLap(sec){
 if(!(sec>0))return '0:00.00'
 const cs=Math.floor(sec*100)
 return Math.floor(cs/6000)+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')
}

// Crisp 512x256 MyChron 5S / AiM style digital racing dashboard.
function dash(wheel,model,screenMesh=null){
 const panel=document.createElement('canvas');panel.width=512;panel.height=256
 const ctx=panel.getContext('2d'),screen=new T.CanvasTexture(panel)
 screen.colorSpace=T.SRGBColorSpace;screen.anisotropy=8
 if(screenMesh){
  screen.flipY=false
  const prevMat=screenMesh.material
  screenMesh.material=new T.MeshBasicMaterial({map:screen,toneMapped:false})
  if(prevMat&&prevMat!==screenMesh.material)prevMat.dispose()
 }else{
  const lcd=new T.Mesh(new T.PlaneGeometry(.142,.067),new T.MeshBasicMaterial({map:screen,toneMapped:false}))
  lcd.position.set(0,.088,.039);wheel.add(lcd)
 }
 let prev=''
 const draw=(k)=>{
  const speed=k?Math.round(Math.hypot(k.u,k.v)*3.6):0
  const rpm=k?Math.round(k.rpm/50)*50:0
  const gear=k?.gear||1
  const lapTxt=k?.started?fmtLap(k.clock):'0:00.00'
  const red=k?.spec?.red||14000
  const key=red+'-'+speed+'-'+rpm+'-'+gear+'-'+lapTxt.slice(0,6)
  if(key===prev)return
  prev=key

  // Deep backlit racing LCD background
  const bg=ctx.createLinearGradient(0,0,64,256)
  bg.addColorStop(0,'#131d25');bg.addColorStop(.5,'#0a1118');bg.addColorStop(1,'#060a0e')
  ctx.fillStyle=bg;ctx.fillRect(0,0,512,256)
  ctx.strokeStyle='#2c3b47';ctx.lineWidth=4;ctx.strokeRect(4,4,504,248)

  // Top 18-LED shift light array
  const lit=Math.round((rpm/red)*18)
  for(let i=0;i<18;i++){
   ctx.fillStyle=i>=lit?'#202c34':i<11?'#c9ff24':i<15?'#ffae33':'#ff3545'
   ctx.fillRect(14+i*27,14,22,19)
  }

  // Thin horizontal & vertical dividers
  ctx.fillStyle='#24333e'
  ctx.fillRect(14,44,484,2)
  ctx.fillRect(272,54,2,184)

  // Left: large speed + KM/H + model header
  ctx.textAlign='center'
  ctx.fillStyle='#89a0ae';ctx.font='700 20px Arial'
  ctx.fillText('MYCHRON  /  '+(k?.spec?.engineCC??['270','125','4T','KZ'][model]),142,72)
  ctx.fillStyle='#f3fafd';ctx.font='900 132px Arial'
  ctx.fillText(String(speed),142,196)
  ctx.fillStyle='#8da4b2';ctx.font='700 22px Arial'
  ctx.fillText('KM/H',142,232)

  // Right top: RPM readout + compact bar
  ctx.fillStyle='#d5fc28';ctx.font='800 58px Arial'
  ctx.fillText(String(rpm),392,114,210)
  ctx.fillStyle='#7e94a1';ctx.font='700 18px Arial'
  ctx.fillText('RPM',392,138)

  // Right bottom: Gear (KZ) or Lap Timer
  ctx.fillStyle='#24333e';ctx.fillRect(286,152,208,2)
  if(k?.spec?.gears||model===3){
   ctx.fillStyle='#192832';ctx.fillRect(292,166,76,68)
   ctx.fillStyle='#d5fc28';ctx.font='900 52px Arial';ctx.fillText('G'+gear,330,218)
   ctx.fillStyle='#e5f1f6';ctx.font='700 28px monospace';ctx.fillText(lapTxt,434,209,122)
  }else{
   ctx.fillStyle='#e5f1f6';ctx.font='700 38px monospace';ctx.fillText(lapTxt,392,214,206)
  }
  screen.needsUpdate=true
 }
 draw(null)
 return draw
}

// Articulated sleeves preserve thickness as the hands move with the steering
// wheel. Constrain the elbow to the outward half of the arm's reach circle.
export function fitLimb(mesh,start,end,rest){
 const current=end.clone().sub(start),length=rest.length(),a=rest.clone().normalize()
 const q=new T.Quaternion().setFromUnitVectors(a,current.clone().normalize())
 const t=current.length()/length-1,{x,y,z}=a
 mesh.matrixAutoUpdate=false
 mesh.matrix.set(1+t*x*x,t*x*y,t*x*z,0,t*y*x,1+t*y*y,t*y*z,0,t*z*x,t*z*y,1+t*z*z,0,0,0,0,1)
 mesh.matrix.premultiply(new T.Matrix4().makeRotationFromQuaternion(q)).setPosition(start)
 mesh.matrixWorldNeedsUpdate=true
}

export function rigParts(root){
 const get=n=>{const o=root.getObjectByName(n);if(!o)throw Error(n);return o}
 const wheels=['LF','RF','LR','RR'].map((n,i)=>{
  const o=get('WHEEL_'+n)
  return {o,p:o.position.clone(),side:i%2?1:-1,index:i}
 })
 const head=get('Helmet'),torso=get('Torso'),wheel=get('Steering'),rest=wheel.quaternion.clone()
 const hiddenInCab=[get('Engine'),get('WHEEL_LR'),get('WHEEL_RR')]
 const arms=['L','R'].map((name,i)=>{
  const upper=get('Upper'+name),lower=get('Lower'+name),s=i?1:-1
  const a=upper.position.clone(),b=lower.position.clone(),c=new V(.161*s,.468,-.169)
  return {upper,lower,s,a,ab:b.clone().sub(a),bc:c.sub(b)}
 })
 const steerAxis=new V(0,0,1)
 return {wheel,update(k,chase){
  for(const part of hiddenInCab)part.visible=!!chase
  head.visible=torso.visible=!!chase
  head.rotation.z=k.ay*.008;head.rotation.y=-k.steer*.78;head.rotation.x=clamp(k.ax*.017,-.13,.13)
  const lean=k.real?-k.brace*.68:-k.ay*.0029;head.position.x=torso.position.x=lean
  wheel.quaternion.copy(rest).multiply(new T.Quaternion().setFromAxisAngle(steerAxis,-k.steer*3.5))
  wheel.updateMatrix()
  for(const {upper,lower,s,a,ab,bc} of arms){
   const wrist=new V(.161*s,.012,.026).applyMatrix4(wheel.matrix)
   const shoulder=a.clone();shoulder.x+=lean
   const line=wrist.clone().sub(shoulder),d=Math.max(.10,line.length());line.normalize()
   const along=(ab.lengthSq()-bc.lengthSq()+d*d)/(2*d)
   const out=new V(.79*s,-1,.47);out.addScaledVector(line,-out.dot(line)).normalize()
   const elbow=shoulder.clone().addScaledVector(line,along).addScaledVector(out,Math.sqrt(Math.max(.0009,ab.lengthSq()-along*along)))
   fitLimb(upper,shoulder,elbow,ab);fitLimb(lower,elbow,wrist,bc)
  }
  for(const {o,p,side,index} of wheels){
   const rear=index>=2,a=k.spec
   o.position.copy(p)
   if(k.real)o.position.y+=k.tyres[index].travel
   if(rear){
    o.position.x+=side*a.setup.axle/2000
    if(!k.real)o.position.y+=.014*clamp(1-k.tyres[index].load/45,0,1)*clamp(Math.abs(k.ay)/3,0,1)
   }
   const steer=rear?0:Math.atan2(Math.sin(k.steer),Math.cos(k.steer)-.76*side*a.track*.5/a.L*Math.sin(k.steer))
   o.rotation.set(-(rear?k.spin:k.frontSpin??k.spin),-steer,0,'YXZ')
  }
 }}
}

export function raceKart(scene,model,car,root,attach,ac,finish,kit,acDriver=null,maxAniso=8){
 const fullAC=!!(ac&&ac.getObjectByName('STEER_WHEEL')&&acDriver?.scene)
 if(!fullAC)mountKit(root,kit,ac)
 if(ac)finishChassis(ac,finish,model,maxAniso)
 if(fullAC)finishDriver(acDriver.scene,finish,maxAniso)
 const base=new T.Group(),body=new T.Group()
 base.name='vehicle';base.add(body)
 if(!fullAC)body.add(root)
 scene.add(base)

 let rig=null,display=null
 if(!fullAC){
  const mats=new Map()
  root.traverse(o=>{
   if(!o.isMesh)return
   const mat=o.material
   if(!mats.has(mat)){
    const metal=mat.name==='Machined',gloss=mat.name==='Enamel'||mat.name==='Smoke iridium'
    mats.set(mat,finish?rigFinish(mat.name,finish):new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
     color:0xffffff,shininess:metal?40:gloss?72:15,specular:metal?0xa1aab4:gloss?0x555d68:0x202227}))
   }
   o.material=mats.get(mat)
  })
  for(const mat of mats.keys())mat.dispose()
  if(model===0&&finish)fitRental(root)
  rig=rigParts(root)
  display=dash(rig.wheel,model)
 }else{
  // Dispose unused procedural fallback root cleanly so it doesn't hold VRAM.
  const g=new Set(),m=new Set()
  root.traverse(o=>{if(o.geometry)g.add(o.geometry);if(o.material)m.add(o.material)})
  m.forEach(v=>v.dispose());g.forEach(v=>v.dispose())
 }

 const local=ac?fitChassis(body,fullAC?null:root,ac,fullAC?acDriver:null,model):null
 if(fullAC&&local?.dash)display=local.dash
 if(!ac&&(model===2||model===3))decorate(body,root,model)
 const shade=finish?contactShadow(root,ac):new T.Mesh(new T.CircleGeometry(1,32),new T.MeshBasicMaterial({color:0x0a0c11,transparent:true,depthWrite:false,opacity:.59}))
 if(!finish){shade.scale.set(.794,1.016,1);shade.rotation.x=-PI/2;shade.position.set(0,.021,-.05)}
 base.add(shade)
 const tread=finish?tyreTread(ac||root):null
 const mod=car?attach(body,car):null
 return {update(k,y,grade,chase){
  tread?.(k.tyres[0].rain)
  base.position.set(k.x,y,k.z);base.rotation.set(grade,-k.h-PI/2,k.bank||0,'YXZ')
  body.rotation.z=k.real?clamp(k.twist*.000033,-.012,.012):.00064*k.ay
  mod?.(chase,k)
  if(car&&chase)return
  rig?.update(k,chase)
  local?.update(k,chase)
  display?.(k)
 }}
}

function fitChassis(body,root,ac,acDriver,model){
 body.add(ac)
 const wheels=['LF','RF','LR','RR'].map(key=>ac.getObjectByName('WHEEL_'+key))
 const wheelCentres=wheels.map(o=>o.position.clone())
 const steerWheel=ac.getObjectByName('STEER_WHEEL')
 const steerRest=steerWheel?steerWheel.quaternion.clone():null
 const dashScreen=ac.getObjectByName('DASH_SCREEN')
 const dashFn=dashScreen?dash(steerWheel,model,dashScreen):null
 const replaced=root?root.children.filter(o=>!(/^(Torso|Helmet|Steering|Boots|Upper[LR]|Lower[LR])$/.test(o.name))):[]

 // Set up native AC skinned driver + real steer.ksanim animation mixer.
 let mixer=null,steerAction=null,shiftAction=null,headBone=null,headParts=[],lockDeg=280,shiftBlend=0,animatedHeadQ=null
 if(acDriver?.scene){
  const drv=acDriver.scene
  const frame=ac.getObjectByName('Frame')
  const acOffsetZ=frame?.userData?.acOffsetZ??(model===3?-0.065:-0.16)
  lockDeg=steerWheel?.userData?.acLockDeg||280
  drv.position.set(0,0,acOffsetZ)
  body.add(drv)
  mixer=new T.AnimationMixer(drv)
  const clipName=model===3?'steer_kz':'steer_acfl'
  const steerClip=acDriver.animations.find(a=>a.name===clipName)||acDriver.animations[0]
  if(steerClip){
   steerAction=mixer.clipAction(steerClip)
   steerAction.play()
   steerAction.paused=true
  }
  if(model===3){
   const shiftClip=acDriver.animations.find(a=>a.name==='shift_kz')
   if(shiftClip){
    shiftAction=mixer.clipAction(shiftClip)
    shiftAction.play()
    shiftAction.paused=true
    shiftAction.setEffectiveWeight(0)
   }
  }
  headBone=drv.getObjectByName('DRIVER_RIG_Head')
  animatedHeadQ=headBone?.quaternion.clone()??null
  headParts=['DRIVER_HELMET','DRIVER_HELMET_GLASS','DRIVER_GEO_Driver_FACE']
   .map(n=>drv.getObjectByName(n)).filter(Boolean)
 }

 const spinAxis=new V(0,0,1),qSpin=new T.Quaternion(),qHead=new T.Quaternion(),eHead=new T.Euler(0,0,0,'YXZ')
 return {
  dash:dashFn,
  update(k,chase){
   for(const o of replaced)o.visible=false
   wheels.forEach((o,i)=>{
    const front=i<2
    const side=i%2?1:-1
    o.position.copy(wheelCentres[i])
    if(k.real)o.position.y+=k.tyres[i].travel
    if(!front){
     o.position.x+=side*k.spec.setup.axle/2000
     if(!k.real)o.position.y+=.014*clamp(1-k.tyres[i].load/45,0,1)*clamp(Math.abs(k.ay)/3,0,1)
    }
    const turn=front?Math.atan2(Math.sin(k.steer),Math.cos(k.steer)-.76*side*k.spec.track*.5/k.spec.L*Math.sin(k.steer)):0
    o.rotation.set(front?-k.frontSpin:-k.spin,-turn,0,'YXZ')
   })
   const wheelAngle=k.steer*3.5
   if(steerWheel&&steerRest){
    qSpin.setFromAxisAngle(spinAxis,-wheelAngle)
    steerWheel.quaternion.copy(steerRest).multiply(qSpin)
   }
   for(const part of headParts)part.visible=!!chase
   if(mixer&&steerAction){
    // PropertyMixer skips identical samples. Undo our last render-only offset
    // before sampling, so holding the wheel cannot spin the head every frame.
    if(headBone)headBone.quaternion.copy(animatedHeadQ)
    const deg=wheelAngle*180/PI
    const t=clamp(0.5-deg/(2*lockDeg),0.04,0.96)
    steerAction.time=t
    if(shiftAction){
     const shifting=k.shiftCut>0?1:0
     shiftBlend+=(shifting-shiftBlend)*0.35
     shiftAction.setEffectiveWeight(shiftBlend*0.8)
     shiftAction.time=clamp(0.5+(0.065-k.shiftCut)*6,0.1,0.9)
    }
    mixer.update(0)
    if(headBone)animatedHeadQ.copy(headBone.quaternion)
    if(headBone&&chase){
     // Subtle AC-style head look-into-corner & G-force lean.
     eHead.set(clamp(k.ax*0.012,-0.09,0.09),clamp(-k.steer*0.42,-0.22,0.22),clamp(k.real?-k.brace*1.7:-k.ay*0.008,-0.16,0.16),'YXZ')
     qHead.setFromEuler(eHead)
     headBone.quaternion.multiply(qHead)
    }
   }
  }
 }
}

function decorate(body,root,model){
 const kz=model===3
 const fairing=root.getObjectByName('Fairings')
 if(fairing)fairing.traverse(o=>{
  const c=o.geometry?.attributes.color
  if(!c)return
  for(let i=0;i<c.count;i++){
   const r=c.getX(i),g=c.getY(i),b=c.getZ(i),v=Math.max(r,g,b)
   if(v-Math.min(r,g,b)>.15)c.setXYZ(i,kz?.94*v:.04*v,kz?.115*v:.45*v,kz?.04*v:.95*v)
  }
 })
 if(kz){
  const rod=new T.Mesh(new T.CylinderGeometry(.009,.009,.31,10),new T.MeshPhongMaterial({color:0xced1d5}))
  rod.position.set(.241,.284,-.106);rod.rotation.x=-.29
  const knob=new T.Mesh(new T.SphereGeometry(.027,14,10),new T.MeshPhongMaterial({color:0xef4524}))
  knob.position.set(.241,.433,-.15);body.add(rod,knob)
 }
}

export const DRIVERS=[
 {id:'driver',label:'标准车手'},
 {id:'driver_ver',label:'维斯塔潘 #1'},
 {id:'driver_ver_nl',label:'维斯塔潘 · 橙狮'},
 {id:'driver_ver_gold',label:'维斯塔潘 · 金狮'}
]

function availableLocal(){
 return (document.querySelector('meta[name=apex-cars]')?.content||'').split(',').filter(Boolean)
}

export function availableDrivers(){
 const avail=new Set(availableLocal())
 return DRIVERS.filter(d=>avail.has(d.id))
}

export function selectedDriverKey(){
 const avail=availableDrivers()
 if(!avail.length)return null
 try{
  const saved=JSON.parse(localStorage.getItem('apex25.opts')||'{}')?.driver
  if(saved&&avail.some(d=>d.id===saved))return saved
 }catch{}
 return avail[0].id
}

export function setDriverKey(key){
 const avail=availableDrivers()
 const valid=avail.find(d=>d.id===key)?.id||avail[0]?.id||null
 if(!valid)return null
 try{
  const raw=JSON.parse(localStorage.getItem('apex25.opts')||'{}')
  raw.driver=valid
  localStorage.setItem('apex25.opts',JSON.stringify(raw))
 }catch{}
 window.dispatchEvent(new CustomEvent('apex:driver',{detail:valid}))
 return valid
}

export async function fetchLocalGz(key){
 if(!rawCache.has(key)){
  const p=(async()=>{
   const r=await fetch(new URL('./local/'+key+'.glb.gz',import.meta.url))
   if(!r.ok)throw Error('本机模型读取失败: '+key)
   let bytes=await r.arrayBuffer()
   if(new Uint8Array(bytes)[0]===31){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    bytes=await new Response(stream).arrayBuffer()
   }
   return bytes
  })().catch(err=>{rawCache.delete(key);throw err})
  rawCache.set(key,p)
 }
 return rawCache.get(key)
}

export async function localChassis(model){
 const key=[null,'125','206','kz'][model]
 if(!key||!availableLocal().includes(key))return null
 const bytes=await fetchLocalGz(key)
 return (await new GLTFLoader().parseAsync(bytes.slice(0),'')).scene
}

export async function localDriver(key){
 const avail=availableLocal()
 const target=key&&avail.includes(key)?key:selectedDriverKey()
 if(!target||!avail.includes(target))return null
 const bytes=await fetchLocalGz(target)
 const gltf=await new GLTFLoader().parseAsync(bytes.slice(0),'')
 return {id:target,scene:gltf.scene,animations:gltf.animations||[]}
}
