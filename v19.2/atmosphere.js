import * as T from './lib/three.module.min.js'
import {mix,clamp} from './track.js'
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
  shader.uniforms.grain=finish.uniforms.grain;shader.uniforms.roadState=surface;shader.uniforms.reflectionTint=tint
  shader.vertexShader='attribute vec4 lane; attribute vec2 tracks; varying vec4 stripData; varying vec2 traces; varying vec3 surfacePos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nstripData=lane;traces=tracks;surfacePos=position;')
  shader.fragmentShader='uniform sampler2D grain; varying vec4 stripData; varying vec2 traces; varying vec3 surfacePos; uniform vec4 roadState; uniform vec3 reflectionTint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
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
    diffuseColor.rgb+=wet*sheen*(.14+pool*.45+grit*.065)+vec3(1.,.88,.6)*sparkle*wet;
    diffuseColor.rgb+=vec3(.06,.07,.09)*roadState.z*(.62+.38*lamp);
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
 const color=new T.Color(),fog=new T.Color(),skyColor=new T.Color()
 const basic=scene.children.filter(o=>o!==sky&&o.material?.isMeshBasicMaterial&&o.name!=='glow')
 const road=gl&&scene.getObjectByName('tarmac'),sync=road&&asphaltLayer(road,t,finish)
 const warm=new T.Color(0xffbe87),cool=new T.Color(0xc5d8f6)
 const lamps=scene.children.filter(o=>o.name==='glow')
 const projected=new T.Vector3()
 const skyMat=sky.material
 if(gl){
  const style={value:new T.Vector4()}
  skyMat.userData.style=style
  skyMat.onBeforeCompile=shader=>{
   shader.uniforms.weather=style
   shader.vertexShader='varying vec3 skyRay;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nskyRay=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;')
   shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ngl_Position.z=gl_Position.w;')
   shader.fragmentShader='varying vec3 skyRay; uniform vec4 weather;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    vec3 dir=normalize(skyRay);
    float h=smoothstep(-.08,.48,dir.y);
    float mist=weather.x;
    vec3 base=diffuseColor.rgb;
    float cloud=dot(base,vec3(.3333));
    vec3 overcast=mix(vec3(.19,.24,.30),vec3(.73,.79,.84),cloud);
    vec3 airy=mix(vec3(.74,.81,.85),vec3(.09,.32,.67),pow(h,.55));
    base=mix(airy,vec3(.98,.96,.92),smoothstep(.59,.92,cloud)*.55);
    vec3 blueHour=mix(vec3(1.,.50,.235),vec3(.055,.104,.244),pow(h,.69))*(.52+cloud*.52);
    vec3 night=mix(vec3(.043,.068,.138),vec3(.001,.005,.016),h)*(.6+.48*cloud);
    vec3 rgb=mix(base,blueHour,weather.y);
    rgb=mix(rgb,night,weather.z);
    vec3 sunRay=normalize(vec3(38.,mix(48.,21.,weather.y),-32.));
    float halo=max(0.,dot(dir,sunRay));
    rgb+=mix(vec3(1.,.87,.65),vec3(1.,.48,.19),weather.y)*(1.-weather.z)
        *(.21*pow(halo,9.)+.49*pow(halo,235.)+3.*smoothstep(.99985,.99996,halo));
    diffuseColor.rgb=mix(rgb,overcast*(1.-.92*weather.z-.53*weather.y),mist*.97);
   `)
  }
 }
 const streaks=Array.from({length:235},()=>[Math.random(),Math.random(),.5+Math.random()*.8])
 let previous='',active=false
 return function(k,camera){
  const e=k.env,dusk=e.light===1,night=e.light===2
  const code=e.light+'-'+Math.round(e.cloud*60)+'-'+Math.round(e.water*60)
  if(code!==previous){
   previous=code
   fog.set(night?0x344363:dusk?0xf6bd92:0xc7d8e4).lerp(new T.Color(night?0x303e56:0xa9b9c4),e.cloud*.84)
   scene.fog.color.copy(fog);scene.fog.density=.00365+e.cloud*.0018+e.rain*.0039+(night?.0018:0)
   scene.background.copy(fog)
   light.intensity=(night?1.25:dusk?1.39:1.52)+e.cloud*.79
   light.color.set(night?0xb7cdff:dusk?0xc3d0ec:0xd6e8ff)
   sun.color.copy(dusk?warm:cool);if(!dusk&&!night)sun.color.set(0xffedd2)
   sun.intensity=(night?.95:dusk?2.37:2.69)*(1-.78*e.cloud)
   skyMat.userData.style?.value.set(e.cloud,+dusk,+night,0)
   color.set(night?0x7185aa:dusk?0xf2be9f:0xffffff).multiplyScalar(1-.28*e.cloud)
   for(let mesh of basic)mesh.material.color.copy(color)
   if(!gl)canvas.style.filter=night?'brightness(.62) contrast(1.08) saturate(.74) hue-rotate(8deg)':dusk?'sepia(.38) brightness(.85)':e.cloud>.38?'saturate(.55) brightness(.86)':''
   for(let m of lamps)m.visible=night||dusk
  }
  if(sync)sync(e,fog)
  const w=Math.min(1280,innerWidth),h=Math.round(innerHeight*w/innerWidth)
  if(fx.width!==w||fx.height!==h){fx.width=w;fx.height=h}
  if(!active&&!night&&!dusk&&e.rain<.01&&gl)return
  ctx.clearRect(0,0,w,h);active=night||dusk||e.rain>.01||!gl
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
  if(e.rain<.01)return
  ctx.lineWidth=Math.max(.8,w*.00095);ctx.strokeStyle='rgba(223,242,255,'+(.10+.31*e.rain)+')';ctx.beginPath()
  for(let i=0;i<streaks.length*e.rain;i++){
   let [x,y,r]=streaks[i],u=((x+e.time*.083*r)%1)*w,v=((y+e.time*r*1.71)%1)*h
   ctx.moveTo(u,v);ctx.lineTo(u+(u-w*.5)*.002*k.u+2,v+r*h*.033)
  }
  ctx.stroke()
 }
}
