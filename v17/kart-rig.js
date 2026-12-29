import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/GLTFLoader.js'
import {clamp} from './track.js'
const V=T.Vector3,PI=Math.PI
const filenames=['K270.glb','HIKC-125.glb','R125.glb','R125.glb']
export async function loadKart(model){
 const url=new URL(filenames[model],import.meta.url)
 const file=await new GLTFLoader().loadAsync(url.href)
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
function dash(wheel,model){
 const panel=document.createElement('canvas');panel.width=384;panel.height=176
 const ctx=panel.getContext('2d'),screen=new T.CanvasTexture(panel)
 screen.colorSpace=T.SRGBColorSpace;screen.anisotropy=4
 const lcd=new T.Mesh(new T.PlaneGeometry(.142,.067),new T.MeshBasicMaterial({map:screen}))
 lcd.position.set(0,.088,.039);wheel.add(lcd)
 let prev=''
 return k=>{
  const speed=Math.round(Math.hypot(k.u,k.v)*3.6),rpm=Math.round(k.rpm/100)*100
  const key=speed+'-'+rpm+'-'+k.gear
  if(key===prev)return
  prev=key
  ctx.fillStyle='#111a21';ctx.fillRect(0,0,384,176);ctx.textAlign='center'
  ctx.fillStyle='#eff7f9';ctx.font='900 122px Arial';ctx.fillText(speed,105,134)
  ctx.fillStyle='#b9c9d5';ctx.font='700 23px Arial';ctx.fillText('KM/H',106,161);ctx.fillText(k.spec.gears?'GEAR  '+k.gear:'R P M',289,130)
  ctx.fillStyle='#d5fc28';ctx.font='700 52px Arial';ctx.fillText(rpm,289,99,164)
  for(let i=0;i<18;i++){
   ctx.fillStyle=i>=rpm/k.spec.red*18?'#384852':i<13?'#c6fe29':i<16?'#ffac45':'#ff414e'
   ctx.fillRect(6+i*20.9,7,17,13)
  }
  screen.needsUpdate=true
 }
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
  const lean=-k.ay*.0029;head.position.x=torso.position.x=lean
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
   if(rear){
    o.position.x+=side*a.setup.axle/2000
    o.position.y+=.014*clamp(1-k.tyres[index].load/45,0,1)*clamp(Math.abs(k.ay)/3,0,1)
   }
   const steer=rear?0:Math.atan2(Math.sin(k.steer),Math.cos(k.steer)-.76*side*a.track*.5/a.L*Math.sin(k.steer))
   o.rotation.set(-(rear?k.spin:k.frontSpin??k.spin),-steer,0,'YXZ')
  }
 }}
}
export function raceKart(scene,model,car,root,attach,ac){
 const base=new T.Group(),body=new T.Group()
 base.name='vehicle';base.add(body);body.add(root);scene.add(base)
 // Use baked vertex occlusion plus one lightweight shading model on mobile.
 const mats=new Map()
 root.traverse(o=>{
  if(!o.isMesh)return
  const mat=o.material
  if(!mats.has(mat)){
   const metal=mat.name==='Machined',gloss=mat.name==='Enamel'||mat.name==='Smoke iridium'
   mats.set(mat,new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
    color:0xffffff,shininess:metal?40:gloss?72:15,specular:metal?0xa1aab4:gloss?0x555d68:0x202227}))
  }
  o.material=mats.get(mat)
 })
 for(const mat of mats.keys())mat.dispose()
 const rig=rigParts(root),display=dash(rig.wheel,model)
 const local=ac?fitChassis(body,root,ac):null
 if(!ac&&(model===2||model===3))decorate(body,root,model)
 const shade=new T.Mesh(new T.CircleGeometry(1,32),new T.MeshBasicMaterial({color:0x0a0c11,transparent:true,depthWrite:false,opacity:.59}))
 shade.scale.set(.794,1.016,1);shade.rotation.x=-PI/2;shade.position.set(0,.021,-.05);base.add(shade)
 const mod=car?attach(body,car):null
 return {update(k,y,grade,chase){
  base.position.set(k.x,y,k.z);base.rotation.set(grade,-k.h-PI/2,k.bank||0,'YXZ')
  body.rotation.z=.00064*k.ay
  mod?.(chase,k)
  if(car&&chase)return
  rig.update(k,chase);local?.(k);display(k)
 }}
}

// The private AC kit supplies the frame, running gear and engine. Keep
// the articulated driver and live instrument from the procedural rig.
function fitChassis(body,root,ac){
 body.add(ac)
 const wheels=['LF','RF','LR','RR'].map(key=>ac.getObjectByName('WHEEL_'+key))
 const wheelCentres=wheels.map(o=>o.position.clone())
 const replaced=root.children.filter(o=>!(/^(Torso|Helmet|Steering|Upper[LR]|Lower[LR])$/.test(o.name)))
 return k=>{
  for(const o of replaced)o.visible=false
  wheels.forEach((o,i)=>{
   const front=i<2
   const side=i%2?1:-1
   o.position.copy(wheelCentres[i])
   if(!front){
    o.position.x+=side*k.spec.setup.axle/2000
    o.position.y+=.014*clamp(1-k.tyres[i].load/45,0,1)*clamp(Math.abs(k.ay)/3,0,1)
   }
   const turn=front?Math.atan2(Math.sin(k.steer),Math.cos(k.steer)-.76*side*k.spec.track*.5/k.spec.L*Math.sin(k.steer)):0
   o.rotation.set(front?-k.frontSpin:-k.spin,-turn,0,'YXZ')
  })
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
export async function localChassis(model){
 const key=[null,'125','206','kz'][model]
 if(!key||!document.querySelector('meta[name=apex-cars]')?.content.split(',').includes(key))return null
 const r=await fetch('./local/'+key+'.glb.gz')
 if(!r.ok)throw Error('本机车模读取失败')
 const bytes=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 return (await new GLTFLoader().parseAsync(bytes,'')).scene
}
