import {wetShader,waterUniforms} from './wet-road.js'
import * as T from './lib/three.module.min.js'
import {roadState} from './road-state.js'
import {bounds} from './light-bounds.js'
import {bayFinish} from './bay-venue.js'

// Data, not albedo. One repeatable tile for aggregate, roughness and fabric.
// A mip chain removes high frequencies before they turn into moving speckles.
export function grainTile(){
 const size=512,data=new Uint8Array(size*size*4)
 let seed=18403
 const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const tables=[8,32,128].map(n=>Float32Array.from({length:n*n},rng))
 function sample(x,y,n,t){
  const u=x*n/size,v=y*n/size,a=Math.floor(u),b=Math.floor(v),s=u-a,r=v-b
  const i=(a+1)%n,j=(b+1)%n
  return (t[b*n+a]*(1-s)+t[b*n+i]*s)*(1-r)+(t[j*n+a]*(1-s)+t[j*n+i]*s)*r
 }
 for(let y=0,i=0;y<size;y++)for(let x=0;x<size;x++){
  const fine=sample(x,y,128,tables[2]),mid=sample(x,y,32,tables[1]),coarse=sample(x,y,8,tables[0])
  data[i++]=255*(.48*rng()+.39*fine+.13*mid)
  data[i++]=255*(.51*coarse+.29*mid+.20*fine)
  data[i++]=rng()*255
  data[i++]=255
 }
 const map=new T.DataTexture(data,size,size)
 map.wrapS=map.wrapT=T.RepeatWrapping
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
 map.generateMipmaps=true;map.anisotropy=2;map.needsUpdate=true
 return map
}

export async function finishState(id,track){
 const grain=grainTile()
 let light
 if(bounds[id]){
  light=await new T.TextureLoader().loadAsync(new URL(id+'-light.webp',import.meta.url).href)
   .catch(()=>{console.warn('场地烘焙贴图不可用，保留动态光照')})
  if(light){light.flipY=false;light.anisotropy=2}
 }
 // Sample once per frame from a small CPU copy. Avoid GPU readback in motion.
 const vehicleSun={value:1},n=256,area=bounds[id]
 let mask
 if(light){
  const c=document.createElement('canvas');c.width=c.height=n
  const ctx=c.getContext('2d');ctx.drawImage(light.image,0,0,n,n)
  mask=ctx.getImageData(0,0,n,n).data
 }
 const state=new T.Vector4(),sky=new T.Color()
 const lamps=[],equipment=[],pools={value:null},maps=new Set()
 const uniforms={...waterUniforms(),vehicleSun,pools,grain:{value:grain},occlusion:{value:light},
  extent:{value:new T.Vector3(...(bounds[id]||[0,0,1]))},climate:{value:state},horizon:{value:sky}}
 const surface=roadState(track,uniforms.extent.value)
 uniforms.passMap={value:surface.map}
 return {uniforms,lamps,equipment,bay:id==='hanjiang',baked:!!light,maps,passes:surface.update,
  quality(q){
   // Keep the full colour map on all tiers. Isotropic mip filtering is
   // enough for secondary channels at mobile render resolutions.
   const set=(map,n)=>{
    if(map&&map.anisotropy!==n){map.anisotropy=n;map.needsUpdate=true}
   }
   set(grain,q===2?2:1);set(light,q===2?2:1)
   for(const map of maps)set(map,[1,2,4][q])
  },
  sync(k,color,quality){
   const e=k.env
   for(const update of equipment)update(k)
   for(const {mat,points} of lamps){
    points.visible=e.light!==0
    points.material.opacity=e.light===1?.56:.94
    mat.emissive.set(e.light===2?0xfff5cf:e.light===1?0xffdaa1:0)
   }
   if(mask){
    const x=(k.x-area[0])*n/area[2]-.5,z=(k.z-area[1])*n/area[2]-.5
    const a=Math.floor(x),b=Math.floor(z),u=x-a,v=z-b
    const index=4*(b*n+a)+(e.light===1?1:0)
    const value=a>=0&&b>=0&&a<n-1&&b<n-1?(
     (mask[index]*(1-u)+mask[index+4]*u)*(1-v)+
     (mask[index+4*n]*(1-u)+mask[index+4*n+4]*u)*v):0
    vehicleSun.value=1-(e.light===2?0:value*.82/255)
   }
   state.set(e.water,e.light===1?1:0,e.light===2?0:1-.86*e.cloud,quality)
   sky.copy(color)
  },
  dispose(){surface.map.dispose();grain.dispose();light?.dispose();pools.value?.dispose()}
 }
}

const road=/^(hk_(asphalt|pit)|road|pit)$/
const ground=/^(hk_(slab|grass|kerb_.*|.*_road|lane)|paddock_concrete|kerb_.*|grass|apron_stripes|ground_far|bay_tuft)$/
export function venueFinish(mat,id,finish){
 if(finish.bay)bayFinish(mat,id,finish)
 if(/glass|_pane|_win_|windows/.test(id)){
  mat.color.multiply(new T.Color(0xaac7dd))
  mat.emissive.set(0x0e1a26)
 }
 if(/leaf|trees_bb|grass/.test(id))mat.color.multiply(new T.Color(0xeff5dd))
 if(/^(hk_(tankred|tankwhite|blue_road)|barrier)$/.test(id))mat.color.multiplyScalar(.87)
 const wall=/^(hk_(tankred|tankwhite|rubber|stack)|barrier|barrier_black|tyre_rubber)$/.test(id)
 const bay=finish.bay,marking=bay&&/^(sf|line|bay_grid_ink)$/.test(id)
 const type=wall?'wall':road.test(id)?'road':ground.test(id)||marking?'paint':''
 if(/leaf|trees_bb/.test(id)){
  if(finish.bay)mat.color.multiplyScalar(id==='trees_bb'?1.89:1.51)
  mat.customProgramCacheKey=()=> 'breeze'
  mat.onBeforeCompile=shader=>{
   shader.uniforms.breeze=finish.uniforms.rainState
   shader.vertexShader='uniform vec4 breeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vec3 wp=(modelMatrix*vec4(transformed,1.)).xyz;
    float sway=sin(breeze.x*1.9+wp.x*.24+wp.z*.21)*(.025+.044*breeze.y);
    transformed.x+=sway*smoothstep(1.,6.,wp.y);
   `)
  }
 }
 if(!type)return
 if(mat.map)finish.maps.add(mat.map)
 mat.customProgramCacheKey=()=>type+finish.baked+(bay?id==='grass'?'baygrass':'bay':'')+(/kerb|stripe/.test(id)?'chipped':'')
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,finish.uniforms)
  shader.vertexShader='varying vec3 survey;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nsurvey=(modelMatrix*vec4(transformed,1.)).xyz;')
  if(wall){
   // Stretched, world-anchored rubber transfer. Two skewed projections
   // keep scuffs horizontal on curved barriers without extra geometry.
   shader.fragmentShader=`
    varying vec3 survey;
    uniform sampler2D grain;
    uniform vec4 climate;
   `+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 wear=texture2D(grain,vec2(.16*survey.x+.11*survey.z,survey.y*1.8)).rgb;
    float stain=texture2D(grain,vec2(.09*survey.z-.12*survey.x,survey.y*.48)).g;
    float scuff=smoothstep(.55,.76,wear.g*.56+stain*.44);
    diffuseColor.rgb*=max(.32,1.+.21*(wear.r-.5)-.51*scuff-.16*climate.x);
   `).replace('#include <opaque_fragment>',`
    vec3 face=cross(dFdx(survey),dFdy(survey));
    float facing=abs(dot(face,normalize(cameraPosition-survey)))/max(length(face),1.e-10);
    float sheen=1.-clamp(facing,0.,1.);
    outgoingLight+=vec3(.82,.90,1.)*sheen*sheen*(.008+.05*climate.x)*(.14+.86*climate.z);
    #include <opaque_fragment>
   `)
   return
  }
  shader.fragmentShader=`
   ${type==='road'?wetShader:''}
   varying vec3 survey;
   uniform sampler2D grain,occlusion,pools,passMap;
   uniform vec3 extent,horizon;
   uniform vec4 climate;
  `+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 uvSite=(survey.xz-extent.xy)/extent.z;
   vec3 baked=${finish.baked?'texture2D(occlusion,uvSite).rgb':'vec3(0.)'};
   float occluded=mix(baked.r,baked.g,climate.y)*climate.z;
   vec3 stone=texture2D(grain,survey.xz*.475).rgb-.5;
   ${type==='road'?`
    vec3 eye=normalize(cameraPosition-survey);
    vec3 patches=climate.w>.5?texture2D(grain,mat2(.061,-.037,.037,.061)*survey.xz).rgb-.5:vec3(0.);
    // Session deposits and drainage are dynamic, separate from the sun map.
    vec3 pathState=texture2D(passMap,uvSite).rgb;
    float damp=clamp(climate.x*(.94+.58*patches.g+.24*stone.g)-pathState.g*.22*(1.-rainState.y),0.,1.);
    float facing=1.-clamp(abs(eye.y)+stone.r*.07,0.,1.);
    float fres=facing*facing*facing*facing;
    float aggregate=stone.r*1.20+stone.b*.45+stone.g*.27;
    float chip=smoothstep(.22,.44,stone.r)*.21;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.086,.089,.095),${bay?'.16':'.32'});
    diffuseColor.rgb*=max(.23,1.11+aggregate+chip+patches.r*.26+patches.g*.36);
    float reseal=pathState.b*(.56+.24*stone.r);
    diffuseColor.rgb*=(1.-damp*.59)*(1.-reseal-.076*pathState.r);
    diffuseColor.b+=.004*pathState.b;
   `:`
    diffuseColor.rgb*=1.+stone.r*.69+stone.g*.26+stone.b*.12-climate.x*.19;
    ${bay&&id==='grass'?`
     vec2 turf=texture2D(grain,mat2(.056,.024,-.024,.056)*survey.xz).rg;
     float dry=smoothstep(.37,.68,turf.g+.14*(turf.r-.5));
     diffuseColor.rgb*=mix(vec3(.72,.88,1.),vec3(1.28,1.06,.98),dry);
    `:''}
    ${/kerb|stripe/.test(id)?'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2),smoothstep(.17,.37,stone.g+stone.r*.55)*.64);':''}
   `}
  `).replace('#include <opaque_fragment>',`
   outgoingLight-=reflectedLight.directDiffuse*occluded*.97;
   ${bay?'outgoingLight*=1.-.69*baked.b;':''}
   if(climate.z==0.){
    float pool=texture2D(pools,uvSite).r;
    outgoingLight+=diffuseColor.rgb*vec3(.79,.74,.63)*pool*(.9+.15*stone.g);
   }
   ${type==='road'?`
    // Keep the reflected sunlight distinct from the wet film.
    vec3 sunDir=normalize(vec3(38.,mix(48.,21.,climate.y),-32.));
    vec3 reflection=reflect(-eye,vec3(0.,1.,0.));
    float spot=max(0.,dot(reflection,sunDir));
    float exposure=1.-.82*occluded;
    float skyLobe=.003+.026*fres+damp*(.01+.024*fres)*(.99+patches.g*.56);
    outgoingLight+=horizon*skyLobe*exposure;
    outgoingLight=waterFilm(outgoingLight,survey,damp,fres,stone,patches.g);
    outgoingLight+=mix(vec3(1.,.91,.73),vec3(1.,.5,.21),climate.y)
        *pow(spot,32.)*climate.z*(.044+damp*.38)*exposure;
   `:''}
   #include <opaque_fragment>
  `)
 }
}

// Cluster the existing luminaires into floodlight banks. One depth-tested
// batch for the halos, one low-frequency irradiance texture for the ground.
export function lightBanks(scene,geo,matrix,mat,finish){
 const pos=geo.attributes.position,v=new T.Vector3(),banks=[]
 for(let i=0;i<pos.count;i++){
  v.fromBufferAttribute(pos,i).applyMatrix4(matrix)
  if(v.y<9)continue
  const bank=banks.find(b=>b.distanceToSquared(v)<25)
  if(!bank)banks.push(v.clone())
  else bank.lerp(v,.018)
 }
 if(!banks.length)return
 const {extent,pools}=finish.uniforms
 const [x,z,span]=extent.value.toArray()
 const canvas=document.createElement('canvas');canvas.width=canvas.height=256
 const c=canvas.getContext('2d')
 c.fillStyle='#000';c.fillRect(0,0,256,256)
 c.globalCompositeOperation='lighter'
 for(const b of banks){
  const u=(b.x-x)*256/span,v=(b.z-z)*256/span,r=b.y*2.2*256/span
  const g=c.createRadialGradient(u,v,1,u,v,r)
  g.addColorStop(0,'#eee');g.addColorStop(.55,'#777');g.addColorStop(1,'#000')
  c.fillStyle=g;c.fillRect(u-r,v-r,2*r,2*r)
 }
 pools.value=new T.CanvasTexture(canvas);pools.value.flipY=false
 const flare=document.createElement('canvas');flare.width=flare.height=64
 const ctx=flare.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32)
 g.addColorStop(0,'#fff');g.addColorStop(.12,'#fffbeae6');g.addColorStop(.31,'#fef2c945');g.addColorStop(1,'#ffe89600')
 ctx.fillStyle=g;ctx.fillRect(0,0,64,64)
 const map=new T.CanvasTexture(flare);map.colorSpace=T.SRGBColorSpace
 const points=new T.Points(new T.BufferGeometry().setFromPoints(banks),
  new T.PointsMaterial({map,size:18,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 scene.add(points)
 finish.lamps.push({mat,points})
}
