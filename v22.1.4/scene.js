import {opponents} from './opponents.js'
import {trackEffects} from './track-effects.js'
import {roadMirror} from './wet-road.js'
import {makeSky} from './weather-sky.js'
import {cockpitView} from './seat.js'
import {finishState} from './surface-finish.js'
import {cockpitKit} from './kart-finish.js'
import {createEnvironmentSet} from './pbr-env.js'
import {atmosphere} from './atmosphere.js'
import {Software} from "./compat.js"
import * as T from './lib/three.module.min.js'
import {clamp,mix,PI} from './track.js'
import {paint,releaseSkin} from './liveries.js'
import {raceKart,loadKart,selectBody,localChassis,localDriver} from './kart-rig.js'
import {createKart,makeGhost,attachModel} from './vehicle.js'

let seed=425
function rng(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
function tex(w,h,draw){
 let c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 let map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 map.wrapS=map.wrapT=T.RepeatWrapping
 return map
}
function skyTexture(){
 return tex(2048,512,(c,w,h)=>{
  let g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#437aaa');g.addColorStop(.34,'#77aad3');g.addColorStop(.77,'#c8d7de');g.addColorStop(.92,'#efe4cc');g.addColorStop(1,'#cfdbd8');c.fillStyle=g;c.fillRect(0,0,w,h)
  for(let j=0;j<80;j++){
   let x=rng()*w,y=105+rng()*328,sc=rng()*.9+.27
   for(let z=0;z<65;z++){
    let X=x+(rng()+rng()-1)*280*sc,Y=y+Math.sin(X*.02)*11+(rng()+rng()-1)*25*sc
    // Continue the cloud across the joins of the panoramic sky.
    c.save();c.translate(X,Y);c.scale(1,.26)
    let f=c.createRadialGradient(0,0,0,0,0,30+rng()*85*sc)
    f.addColorStop(0,'rgba(255,250,238,'+(.04+rng()*.17)+')');f.addColorStop(1,'#fff0')
    c.fillStyle=f;c.fillRect(-120,-120,240,240)
    if(X<120||X>w-120){c.translate(X<120?w:-w,0);c.fillRect(-120,-120,240,240)}
    c.restore()
   }
  }
 })
}
class Batch{
 constructor(scene,mat){this.scene=scene;this.mat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,...mat});this.pos=[];this.rgb=[];this.uv=[];this.idx=[]}
 quad(a,b,c,d,col=0xffffff,u=1,v=1,off=0,u0=0){
  let i=this.pos.length/3
  this.pos.push(...a,...b,...c,...d)
  let color=new T.Color(col)
  for(let j=0;j<4;j++)this.rgb.push(color.r,color.g,color.b)
  this.uv.push(u0,off,u0+u,off,u0+u,off+v,u0,off+v)
  this.idx.push(i,i+1,i+2,i,i+2,i+3)
 }
 end(){
  let g=new T.BufferGeometry()
  for(let [k,b,n] of [['position',this.pos,3],['color',this.rgb,3],['uv',this.uv,2]])g.setAttribute(k,new T.Float32BufferAttribute(b,n))
  g.setIndex(this.idx);let mesh=new T.Mesh(g,this.mat);mesh.name=this.name||'';this.scene.add(mesh)
 }
}
export async function makeScene(canvas,track,model,gl,car=null,driverKey='driver',signal){
 const selection=selectBody(car,model)
 car=selection.overlay
 const wantAC=gl&&!car&&!selection.built
 const [ac,acDriver]=wantAC?await Promise.all([
  localChassis(model).catch(e=>{console.warn(e);return null}),
  localDriver(driverKey).catch(e=>{console.warn(e);return null})
 ]):[null,null]
 if(ac)await paint(ac,model)
 const fullAC=!!(ac&&ac.getObjectByName('STEER_WHEEL')&&acDriver?.scene)
 const built=selection.built??(fullAC?new T.Group():await loadKart(model).catch(error=>{console.warn('车模下载失败，启用轻量车模',error);return null}))
 if(signal?.aborted){if(ac)releaseSkin(ac);throw new DOMException('Cancelled','AbortError')}
 const renderer=gl?new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false,powerPreference:'high-performance'}):new Software(canvas)
 let envSet=null,envLight=-1,maxAniso=4
 if(gl){
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.10
  maxAniso=renderer.capabilities.getMaxAnisotropy()
 }
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(66,1,.037,840)
 scene.background=new T.Color(0xd6dee0);scene.fog=new T.FogExp2(0xd3dbe1,.00295)
 let finish,kit,mirror,sun
 try{
 const sky=await makeSky(gl,skyTexture)
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
 sky.renderOrder=-10;scene.add(sky)
 const light=new T.HemisphereLight(0xe7f1ff,0xc5b79e,1.78);scene.add(light)
 sun=new T.DirectionalLight(0xffedd2,2.12);sun.position.set(38,48,-32);scene.add(sun)
 ;[finish,kit]=gl?await Promise.all([finishState(track.id,track),
  built&&!selection.built&&!fullAC?cockpitKit().catch(e=>{console.warn('驾驶舱附件加载失败',e);return null}):null]):[]
 let cullVenue
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
 if(track.id)cullVenue=await (await import('./venue.js')).addVenue(scene,track,gl,finish)
 else placeTrack(scene,track,!gl)
 if(car&&!gl&&car.triangles>32000)throw Error("当前浏览器仅支持兼容模式，请使用 3.2 万面以内的车模。")
 let kart=built?raceKart(scene,model,car,built,attachModel,ac,finish,kit,acDriver,maxAniso):createKart(scene,model,car),ghost=makeGhost(scene)
 let shadowPlanes=[]
 if(gl){
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const shadowSize=window.apexAppleTouch&&!gl.getContextAttributes()?.antialias?1024:2048
  sun.shadow.mapSize.set(shadowSize,shadowSize)
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:2,far:115})
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00018;sun.shadow.normalBias=.014
  scene.add(sun.target)
  const ground=scene.children.filter(o=>o.name==='pavement'||o.name==='tarmac')
  for(let o of ground){
   if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals()
   let plane=new T.Mesh(o.geometry,new T.ShadowMaterial({opacity:.35,side:T.DoubleSide,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1}))
   plane.receiveShadow=true
   scene.add(plane);shadowPlanes.push(plane)
  }
  if(!fullAC)scene.getObjectByName('vehicle').traverse(o=>{if(o.isMesh&&!o.material?.transparent){o.castShadow=true;o.receiveShadow=true}})
 }
 mirror=gl&&!track.user?roadMirror(renderer,scene,sky,finish.uniforms):null
 const effects=gl?trackEffects(scene,track):null
 const climate=atmosphere(scene,sky,light,sun,track,gl,canvas,finish)
 let pitch=0,roll=0,lean=0,lookYaw=0,neck=0,fore=0
 renderer.prepare?.(scene,sky);let vw,vh,scale=1,mode=-1,avg=16,frames=0
 function resize(quality=1){
  vw=innerWidth;vh=innerHeight;mode=quality
  const pixels=(gl?[.78e6,1.45e6,3.10e6]:[.14e6,.33e6,.48e6])[quality]
  let ratio=Math.min(devicePixelRatio,Math.sqrt(pixels/(vw*vh)))*(quality===1?scale:1)
  renderer.setSize(Math.round(vw*ratio),Math.round(vh*ratio),false)
  if(gl){
   finish.quality(quality)
   // Resolve the opaque depth buffer first on mobile. Most sky fragments
   // are then rejected before the cloud and sun calculations.
   sky.renderOrder=quality===2?-10:10
   const shadows=quality===2||(quality===1&&scale>.84)
   sun.castShadow=renderer.shadowMap.enabled=shadows
   for(let plane of shadowPlanes)plane.visible=shadows
  }
  camera.aspect=vw/vh;camera.updateProjectionMatrix()
 }
 const rivals=opponents(scene,gl,kart)
 function draw(k,opts,dt,ref=null,race=null){
  ghost(ref,track,k)
  if(vw!==innerWidth||vh!==innerHeight||mode!==opts.quality)resize(opts.quality)
  if(dt>0&&dt<.5)avg=avg*.95+dt*50
  if(++frames%46===0&&mode===1){
   // A deliberate 30 FPS cadence is not evidence of GPU overload.
   const budget=opts.fpsLimit===30?1000/30:1000/60
   const s=scale
   if(avg>budget*1.44)scale=Math.max(.54,s-.12)
   if(avg<budget+.24)scale=Math.min(1,s+.05)
   if(scale!==s)resize(1)
  }
  const road=track.at(k.i),ch=Math.cos(k.h),sh=Math.sin(k.h),speed=Math.min(1,Math.abs(k.u)/20)
  const bump=(k.grass?.024:k.onKerb?.019:.0019)*speed*(.48*Math.sin(k.trackDist*7.4)+.52*Math.sin(k.trackDist*11))+k.impact*.019*Math.sin(k.clock*86)
  let y=(k.floor??(road.y+(k.s-road.s)*road.grade))+(track.field?bump*.28:bump)+.0023*Math.sin(k.clock*2.23),grade=k.pitch??road.grade*Math.cos(k.h-road.h),chase=opts.perspective===1
  const phase=k.env.time
  const pulse=k.real?.004*k.bounce+.0013*k.flatPulse*Math.cos(k.spin):0
  y+=pulse
  k.dashPage=opts.dashPage??0
  const {offset,eye,right,pitch:look}=chase?{offset:3.15,eye:1.48,right:0,pitch:-.246}:
   cockpitView(model,fullAC,opts.seats[model])
  const lerp=dt>0?1-Math.exp(-Math.min(.2,dt)*10):1
  const motion=opts.motion&&!chase&&k.real
  const gain=opts.motion?(motion?clamp((opts.motionGain??75)/100,0,1):1):0
  const kick=motion?k.shiftKick*.009:0
  pitch=mix(pitch,gain*(motion?clamp(k.ax*.0028+kick,-.043,.032):k.ax*.0049),lerp)
  roll=mix(roll,gain*clamp(k.ay*(motion?-.0024:-.0037),-.059,.059),lerp)
  lean=mix(lean,gain*clamp(k.ay*.0041,-.07,.07),lerp)
  fore=mix(fore,motion?gain*clamp(k.bodyX+.003*-k.ax,-.048,.062):pitch,lerp)
  let fov=(opts.fov||65)-(chase?6:0)+speed*3+Math.max(0,(1.42-camera.aspect)*28)
  camera.fov=fov;camera.updateProjectionMatrix()
  // Look along a chord through the next bend. A heading discontinuity at
  // ±pi or one isolated curvature sample should never whip the driver's head.
  let gaze=0
  if(opts.lookAhead&&motion&&k.u>2){
   const ahead=track.at(k.i+Math.round((4+k.u*.43)/track.ds))
   const dx=ahead.x-road.x,dz=ahead.z-road.z
   gaze=clamp(Math.atan2(dz*road.c-dx*road.d,dx*road.c+dz*road.d),-.55,.55)*
    .41*clamp((k.u-2)/7,0,1)*clamp(1-Math.abs(k.slide)/.42,0,1)
  }
  const target=motion?gain*clamp(.046*k.w+gaze,-.265,.265):0
  const focus=dt>0&&dt<.35?1-Math.exp(-dt*13):1
  lookYaw=mix(lookYaw,target,focus)
  const impact=motion?gain*((.009*k.shock+.014*k.landing)*Math.sin(phase*59)
   -.038*k.tuck-.006*k.brake+.0014*speed*speed*Math.sin(phase*49)-pulse):0
  neck=mix(neck,impact,focus)
  const lateral=right-lean+(motion?gain*(k.brace*.23+.52*k.bodyY):0)
  const back=offset+(motion?-fore:pitch)
  camera.position.set(k.x-ch*back-sh*lateral,y+eye+neck-back*grade+right*(k.bank||0),k.z-sh*back+ch*lateral)
  camera.rotation.order='YXZ';camera.rotation.set(look+grade+pitch,-k.h-PI/2-(chase?-.038*k.w:motion?lookYaw:opts.motion?.032*k.w:0),roll+(k.bank||0)*.68,'YXZ')
  if(opts.replayCam===2){
   const p=track.at(Math.round(k.i/22)*22)
   let side=p.k>0?-1:1
   camera.position.set(p.x-side*p.d*(p.w+2),p.y+2.6,p.z+side*p.c*(p.w+2))
   camera.fov=40;camera.lookAt(k.x,y+.45,k.z);camera.updateProjectionMatrix()
  }else if(opts.replayCam===3){
   camera.position.set(k.x,y+24,k.z+2.5)
   camera.fov=55;camera.lookAt(k.x,y,k.z);camera.updateProjectionMatrix()
  }
  rivals(race,camera)
  kart.update(k,y,grade,chase)
  climate(k,camera,!chase&&!(opts.replayCam>=2),opts.perspective===2?opts.lens??0:null)
  finish?.sync(k,scene.fog.color,mode)
  if(gl){
   if(k.env.light!==envLight){
    envLight=k.env.light
    const preset=['day','dusk','night'][envLight]||'day'
    envSet?.dispose()
    envSet=createEnvironmentSet(renderer,[preset])
    scene.environment=envSet.get(preset)
    renderer.toneMappingExposure=[1.10,1.14,1.22][envLight]||1.10
   }
   scene.environmentIntensity=1-.36*k.env.cloud-.09*k.env.rain
   // Snap shadow frustum center to shadow-map texel grid to prevent edge shimmer.
   const texel=24/sun.shadow.mapSize.x
   const X=Math.round((k.x+ch*4.5)/texel)*texel,Z=Math.round((k.z+sh*4.5)/texel)*texel
   sun.position.set(X+38,y+(k.env.light===1?21:48),Z-32);sun.target.position.set(X,y,Z);sun.target.updateMatrixWorld()
  }
  if(gl)sky.position.copy(camera.position);else sky.position.set(k.x,321,k.z)
  finish?.passes(k,mode,opts.replayCam!=null)
  effects?.(k,y,mode,opts.replayCam!=null)
  mirror?.update(k,camera,y,mode)
  cullVenue?.(camera)
  renderer.render(scene,camera)
  if(gl)canvas.frameMeter?.(renderer.info.render)
 }
 return {draw,release}
 }catch(e){release();throw e}
 function release(){
  if(ac)releaseSkin(ac)
  mirror?.dispose()
  finish?.dispose()
  envSet?.dispose()
  sun?.shadow.dispose()
  const geos=new Set(),mats=new Set(),texs=new Set(),inst=new Set()
  const isShared=o=>{for(let p=o;p;p=p.parent)if(p.userData?.sharedAsset)return true;return false}
  scene.traverse(o=>{
   if(isShared(o))return
   if(o.geometry)geos.add(o.geometry)
   if(o.isInstancedMesh)inst.add(o)
   for(const m of [].concat(o.material||[])){
    if(!m)continue
    mats.add(m)
    for(const v of Object.values(m))if(v?.isTexture)texs.add(v)
   }
  })
  texs.forEach(o=>o.dispose());mats.forEach(o=>o.dispose());geos.forEach(o=>o.dispose());inst.forEach(o=>o.dispose())
  renderer.dispose()
  // This canvas and its WebGL context are reused on a car or layout change.
  if(gl){gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)}
 }
}

function placeTrack(scene,t,soft){
 const imported=t.user.root.clone(true)
 imported.userData.sharedAsset=true
 let count=0
 imported.updateMatrixWorld(true)
 imported.traverseVisible(o=>{
  if(!o.isMesh)return
  o.receiveShadow=true
  if(soft){
   const geo=o.geometry
   count+=(geo.index?.count||geo.attributes.position.count)/3
   if(count>160000)throw Error('当前浏览器只能使用兼容模式，请先将赛道简化至 16 万面内。')
   let m=Array.isArray(o.material)?o.material[0]:o.material
   let copy=new T.Mesh(geo,m);copy.userData.sharedAsset=true;copy.applyMatrix4(o.matrixWorld);scene.add(copy)
  }
 })
 if(!soft)scene.add(imported)
 // Paint the timing line on the custom circuit.
 let paint=new Batch(scene,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
 const p=t.at(0),q=t.at(1),w=p.w
 const v=(x,y)=>[p.x-p.d*x+p.c*y,p.y+.038+p.grade*y,p.z+p.c*x+p.d*y]
 for(let i=0;i<24;i++)for(let j=0;j<2;j++){
  let a=-w+2*w*i/24,b=a+w/12
  paint.quad(v(a,j*.33),v(b,j*.33),v(b,j*.33+.33),v(a,j*.33+.33),(i+j)%2?0x19191b:0xf7f7f2)
 }
 paint.end()
}
