import * as T from './lib/three.module.min.js'

// Optical depth and in-scattering are expensive to integrate on a phone.
// Bake those in cloud-field.cpp and do the weather/light response at runtime.
export async function makeSky(gl,fallback){
 const map=await new T.TextureLoader().loadAsync(new URL('cloud-field.webp',import.meta.url).href)
   .catch(()=>null)
 const field=!!map
 if(field)map.wrapS=T.RepeatWrapping

 const mat=new T.MeshBasicMaterial({map:map||fallback(),side:T.BackSide,fog:false,depthWrite:false,toneMapped:false})
 const mesh=new T.Mesh(gl?new T.SphereGeometry(620,48,26):new T.CylinderGeometry(660,660,785,96,1,true),mat)
 if(!gl){
  if(field)Object.assign(mat.userData,softwareSky(map))
  return mesh
 }
 const weather={value:new T.Vector4()},rain={value:0}
 mat.userData.setWeather=e=>{
  weather.value.set(e.cloud,+(e.light===1),+(e.light===2),e.time)
  rain.value=e.rain
 }
 mat.customProgramCacheKey=()=>field?'weatherSky':'fallbackSky'
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{weather,rain})
  shader.vertexShader='varying vec3 skyRay;\n'+shader.vertexShader
   .replace('#include <begin_vertex>','#include <begin_vertex>\nskyRay=position;')
   .replace('#include <project_vertex>','#include <project_vertex>\ngl_Position.z=gl_Position.w;')
  shader.fragmentShader='varying vec3 skyRay; uniform vec4 weather; uniform float rain;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   vec3 dir=normalize(skyRay);
   float h=max(0.,dir.y);
   float cover=weather.x, dusk=weather.y, night=weather.z;
   float t=weather.w;
   vec2 at=vec2(atan(dir.z,dir.x)*.15915494+.5,asin(min(h,1.))*.63661977);
   // Two layers advect at different velocities. Use explicit texture gradients
   // across the longitude seam to keep mip filtering continuous.
   vec2 uv=at+vec2(.00038*t,.003*sin(t*.083+dir.x*6.+dir.z*4.));
   vec2 dx=dFdx(uv),dy=dFdy(uv);
   dx.x-=round(dx.x);dy.x-=round(dy.x);
   ${field?`
   vec3 data=textureGrad(map,uv,dx,dy).rgb;
   float wisps=textureGrad(map,at*vec2(2.,.65)+vec2(t*.00021,.065),dx*vec2(2.,.65),dy*vec2(2.,.65)).b;
   `:`vec3 data=vec3(.23,.32,.51);float wisps=.45;`}
   float opacity=data.g;
   float energy=clamp(data.r/max(.06,opacity),0.,1.);
   vec3 solar=normalize(vec3(38.,mix(48.,21.,dusk),-32.));
   float towards=max(0.,dot(dir,solar));
   float glow=pow(towards,8.);
   float heightFade=1.-exp(-4.3*h);
   vec3 clear=mix(vec3(.865,.926,.976),vec3(.119,.413,.736),heightFade);
   clear+=vec3(.26,.2,.12)*glow+smoothstep(.62,.94,wisps)*.12;
   vec3 evening=mix(vec3(.968,.659,.512),vec3(.136,.258,.51),1.-exp(-5.32*h));
   clear=mix(clear,evening+vec3(.45,.215,.046)*glow,dusk);
   clear=mix(clear,mix(vec3(.183,.241,.345),vec3(.014,.036,.113),heightFade),night);
   vec3 sunColor=mix(vec3(1.,.97,.88),vec3(1.,.67,.315),dusk);
   clear+=sunColor*(1.-night)*(.43*pow(towards,110.)+1.65*smoothstep(.99978,.99995,towards));
   float silver=smoothstep(.065,.957,energy);
   vec3 cloud=mix(vec3(.527,.606,.712),vec3(.998,.986,.964),silver);
   cloud+=.059*glow+vec3(.072)*(wisps-.5)+vec3(.071)*(data.b-.5);
   vec3 sunset=mix(vec3(.307,.291,.398),vec3(1.,.683,.436),silver);
   cloud=mix(cloud,mix(sunset,vec3(.566,.51,.59),heightFade*.38)+glow*vec3(.39,.126,.032),dusk);
   cloud=mix(cloud,vec3(.084,.122,.201)+vec3(.109,.127,.163)*silver,night);
   vec3 sky=mix(clear,cloud,opacity*smoothstep(.011,.115,h));
   float layers=.72*data.b+.28*wisps;
   vec3 ceiling=mix(vec3(.29,.36,.459),vec3(.944,.963,.979),layers);
   ceiling+=opacity*.25*(silver-.42);
   ceiling=mix(vec3(.773,.821,.874),ceiling,smoothstep(.012,.265,h));
   ceiling*=1.-.23*rain;
   ceiling*=mix(vec3(1.),vec3(.92,.735,.664),dusk);
   ceiling*=mix(vec3(1.),vec3(.195,.251,.364),night);
   sky=mix(sky,ceiling,smoothstep(.05,1.,cover));
   diffuseColor.rgb=sRGBTransferEOTF(vec4(clamp(sky,0.,1.),1.)).rgb;
  `)
 }
 return mesh
}

// For browsers that block WebGL, shade a smaller panorama only on weather
// changes. The software renderer can pan its columns without drawing layers.
function softwareSky(map){
 const w=1280,h=320,c=document.createElement('canvas')
 c.width=w;c.height=h
 const ctx=c.getContext('2d')
 ctx.drawImage(map.image,0,0,w,h)
 const data=ctx.getImageData(0,0,w,h).data
 const field={w,h,pixels:new Uint32Array(w*h),offset:0}
 let last=-1
 const mix=(a,b,f)=>a+(b-a)*f
 const setWeather=e=>{
  field.offset=.00038*e.time
  const code=Math.round(e.cloud*12)+16*Math.round(e.rain*6)
  if(code===last)return
  last=code
  for(let y=0;y<h;y++){
   const k=Math.exp(-4.3*Math.cos((y+.5)/h*Math.PI*.5))
   for(let x=0;x<w;x++){
    const i=y*w+x,opacity=data[i*4+1]/255,lit=data[i*4]/255
    const cloud=135*opacity+120*lit
    const gray=mix(74+data[i*4+2]*.66,197,k)*(1-.23*e.rain)
    const r=mix((30+k*190)*(1-opacity)+cloud,gray,e.cloud)
    const g=mix((105+k*130)*(1-opacity)+cloud+15*(opacity-lit),gray+11,e.cloud)
    const b=mix((188+k*61)*(1-opacity)+cloud+41*(opacity-lit),gray+27,e.cloud)
    field.pixels[i]=0xff000000|(Math.min(255,b)<<16)|(Math.min(255,g)<<8)|Math.min(255,r)
   }
  }
 }
 map.dispose()
 return {field,setWeather}
}
