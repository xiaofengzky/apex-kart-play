import {helmetLayer} from './helmet.js'
import {rainEffect} from './visor.js'
import {wetShader} from './wet-road.js'
import * as T from './lib/three.module.min.js'
import {clamp} from './track.js'
// Extra coordinates on the asphalt use the same cross sections as physics.
// Each vertex carries its section distance, offset, preferred line and drainage.
export function asphaltLayer(asphalt,t,finish){
 const n=t.n,detail=new Float32Array(n*16),deposit=new Float32Array(n*8)
 for(let i=0;i<n;i++)for(let j=0;j<4;j++){
  const p=t.at(i+Number(j>=2)),off=(j===0||j===3?-1:1)*p.w
  detail.set([p.s,off,p.line,p.pool],16*i+4*j)
 }
 const buffer=new T.BufferAttribute(deposit,2).setUsage(T.DynamicDrawUsage)
 asphalt.geometry.setAttribute('lane',new T.BufferAttribute(detail,4))
 asphalt.geometry.setAttribute('tracks',buffer)
 const surface={value:new T.Vector4()},tint={value:new T.Color()}
 asphalt.material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,finish.uniforms)
  shader.uniforms.roadState=surface;shader.uniforms.reflectionTint=tint
  shader.vertexShader='attribute vec4 lane; attribute vec2 tracks; varying vec4 stripData; varying vec2 traces; varying vec3 surfacePos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstripData=lane;traces=tracks;surfacePos=position;')
  shader.fragmentShader=wetShader+'uniform sampler2D grain; varying vec4 stripData; varying vec2 traces; varying vec3 surfacePos; uniform vec4 roadState; uniform vec3 reflectionTint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    float edge=abs(stripData.y);
    float dist=abs(stripData.y-stripData.z);
    float water=roadState.x;
    float wet=water-(1.-roadState.y)*exp(-dist*dist*.52)*min(.36,water*.84);
    float pool=stripData.w*clamp((water-.27)*2.2,0.,1.)*smoothstep(1.9,4.,edge);
    float trail=abs(stripData.y-traces.y);
    float tread=1.-smoothstep(.03,.23,abs(trail-.58));
    float stains=traces.x*exp(-trail*trail*.55);
    wet=clamp(wet+pool*.35-stains*.08,0.,1.);
    vec3 gritMap=texture2D(grain,surfacePos.xz*.475).rgb;
    float grit=gritMap.r;
    vec3 eye=normalize(cameraPosition-surfacePos);
    float fres=pow(1.-abs(eye.y),4.);
    float lamp=.5+.5*cos(surfacePos.x*.276+surfacePos.z*.09);
    vec3 sheen=reflectionTint*(.28+.66*fres);
    float sparkle=pow(lamp,18.)*(.09+pool*.5)*roadState.z;
    diffuseColor.rgb*=1.-wet*.46-stains*.12-traces.x*tread*.3;
    diffuseColor.rgb*=1.+.94*(grit-.5)+.27*(gritMap.b-.5)+.16*(gritMap.g-.5);
    diffuseColor.rgb*=1.-.06*smoothstep(2.5,5.,dist)-.12*exp(-dist*dist*.72);
    diffuseColor.rgb+=wet*sheen*.036+vec3(1.,.88,.6)*sparkle*wet;
    diffuseColor.rgb+=vec3(.06,.07,.09)*roadState.z*(.62+.38*lamp);
    diffuseColor.rgb=waterFilm(diffuseColor.rgb,surfacePos,wet,fres,gritMap-.5,pool*.36);
  `)
 }
 let last=-1
 return (e,color)=>{
  surface.value.set(e.water,e.rain,e.light===2?1:0,e.time)
  tint.value.copy(color)
  if(Math.abs(e.time-last)<.27)return
  last=e.time
  for(let i=0;i<n;i++)for(let j=0;j<4;j++){
   let a=(i+Number(j>=2))%n
   deposit[i*8+j*2]=t.marks?.[a*2]||0
   deposit[i*8+j*2+1]=t.marks?.[a*2+1]||0
  }
  buffer.needsUpdate=true
 }
}
export function atmosphere(scene,sky,light,sun,t,gl,canvas,finish){
 const fx=document.getElementById('weatherFx'),ctx=fx.getContext('2d')
 ctx.clearRect(0,0,fx.width,fx.height)
 const color=new T.Color(),fog=new T.Color()
 const basic=scene.children.filter(o=>o!==sky&&o.material?.isMeshBasicMaterial&&o.name!=='glow')
 const road=gl&&scene.getObjectByName('tarmac'),sync=road&&asphaltLayer(road,t,finish)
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
   scene.fog.color.copy(fog);scene.fog.density=.00365+e.cloud*.00225+e.rain*.0098+(night?.0018:0)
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
  if(sync)sync(e,fog)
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
