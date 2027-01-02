import {helmetLayer} from './helmet.js'
import {rainEffect} from './visor.js'
import * as T from './lib/three.module.min.js'
import {clamp} from './track.js'
export function atmosphere(scene,sky,light,sun,t,gl,canvas,finish){
 const fx=document.getElementById('weatherFx'),ctx=fx.getContext('2d')
 ctx.clearRect(0,0,fx.width,fx.height)
 const color=new T.Color(),fog=new T.Color()
 const basic=scene.children.filter(o=>o!==sky&&o.material?.isMeshBasicMaterial&&o.name!=='glow')
 const warm=new T.Color(0xffbe87),cool=new T.Color(0xc5d8f6)
 const lamps=scene.children.filter(o=>o.name==='glow')
 const projected=new T.Vector3()
 const setWeather=sky.material.userData.setWeather
 const drawRain=rainEffect()
 let previous='',active=false
 const visor=helmetLayer()
 return function(k,camera,helmet,lens=null){
  const e=k.env,dusk=e.light===1,night=e.light===2
  setWeather?.(e)
  const code=e.light+'-'+Math.round(e.cloud*60)+'-'+Math.round(e.rain*60)
  if(code!==previous){
   previous=code
   fog.set(night?0x2e3d58:dusk?0xffb27c:0xdbeafa).lerp(new T.Color(night?0x26364b:dusk?0xa77e70:0xb0bfd0),e.cloud).multiplyScalar(1-.23*e.rain)
   scene.fog.color.copy(fog);scene.fog.density=(t.id==='hanjiang'?.00285:.00365)+e.cloud*.00225+e.rain*.0098+(night?.0018:0)
   scene.background.copy(fog)
   light.intensity=(night?1.25:dusk?1.39:1.52)+e.cloud*.44-e.rain*.39
   light.color.set(night?0xb7cdff:dusk?0xc3d0ec:0xd6e8ff)
   sun.color.copy(dusk?warm:cool);if(!dusk&&!night)sun.color.set(0xffedd2)
   sun.intensity=(night?.95:dusk?2.37:2.69)*(1-.93*e.cloud-.05*e.rain)
   color.set(night?0x7185aa:dusk?0xf2be9f:0xffffff).multiplyScalar(1-.28*e.cloud)
   for(let mesh of basic)mesh.material.color.copy(color)
   if(!gl)canvas.style.filter=night?'brightness(.62) contrast(1.08) saturate(.74) hue-rotate(8deg)':dusk?'sepia(.38) brightness(.85)':e.cloud>.38?'saturate(.55) brightness(.86)':''
   for(let m of lamps)m.visible=night||dusk
  }
  const w=Math.min(1280,innerWidth),h=Math.round(innerHeight*w/innerWidth)
  if(fx.width!==w||fx.height!==h){fx.width=w;fx.height=h}
  if(lens==null&&!active&&!night&&!dusk&&e.rain<.01&&gl)return
  ctx.clearRect(0,0,w,h);active=lens!=null||night||dusk||e.rain>=.01||!gl
  if(night||dusk){
   let g=ctx.createLinearGradient(0,0,0,h)
   g.addColorStop(0,night?'rgba(5,17,50,'+(gl?.29:.82)+')':'rgba(255,133,47,.115)')
   g.addColorStop(.44,night?'rgba(11,26,61,'+(gl?.12:.26)+')':'rgba(255,167,77,.04)')
   g.addColorStop(1,'#04102a00');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
  }
  // The software rasterizer has no sprite pass. Project distant floodlights
  // into the same view, including the stationary track and aerial cameras.
  if(!gl&&(night||dusk)){
   camera.updateMatrixWorld()
   ctx.save();ctx.globalCompositeOperation='lighter'
   for(const lamp of lamps){
    const a=projected.copy(lamp.position).project(camera)
    if(a.z<0||a.z>=1||Math.abs(a.x)>1.2||Math.abs(a.y)>1.2)continue
    const x=(1+a.x)*w*.5,y=(1-a.y)*h*.5
    const r=clamp(h*camera.projectionMatrix.elements[5]*3.5/lamp.position.distanceTo(camera.position),5,h*.15)
    let g=ctx.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,'#fffbe8ee');g.addColorStop(.13,'#fff6dcc4');g.addColorStop(.32,'#ffe8b429');g.addColorStop(1,'#ffe8b400')
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
   }
   ctx.restore()
  }
  if(!gl&&e.water>.12){
   let g=ctx.createLinearGradient(0,h*.22,0,h*.78);g.addColorStop(0,'#a3c4d300');g.addColorStop(.5,'rgba(137,182,219,'+e.water*.22+')');g.addColorStop(1,'#a3c4d300');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
  }
  if(e.rain>=.01)drawRain(ctx,w,h,k,helmet)
  if(lens!=null)visor(ctx,w,h,lens,e.light,k)
 }
}
