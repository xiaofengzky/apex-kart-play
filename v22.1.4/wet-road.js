import {reflectionGeometry} from './venue.js'
import * as T from './lib/three.module.min.js'

export const waterUniforms=()=>({
 rainMirror:{value:null}, rainVP:{value:new T.Matrix4()}, rainState:{value:new T.Vector4()}
})

// Project using the matrix that actually captured the image. This keeps
// reflected objects fixed on the asphalt even between mirror updates.
export const wetShader=`
 uniform sampler2D rainMirror;
 uniform mat4 rainVP;
 uniform vec4 rainState;
 vec3 waterFilm(vec3 base,vec3 site,float damp,float fres,vec3 grainSample,float basin){
  if(damp<.025||rainState.w<.5)return base;
  vec4 clip=rainVP*vec4(site,1.);
  vec2 r=clip.xy/max(.001,clip.w)*.5+.5;
  vec2 edge=min(r,1.-r);
  float fade=smoothstep(0.,.045,min(edge.x,edge.y))*step(.01,clip.w);
  float ripple=sin(39.*site.z+16.*site.x-7.*rainState.x+24.*grainSample.g);
  float depth=clamp(damp+.48*basin+.12*grainSample.g,0.,1.);
  float rough=(1.4-.79*depth)*(.55+.45*fres);
  vec2 bend=vec2(grainSample.b*.011+grainSample.g*.012,
    grainSample.r*.045+grainSample.g*.035+.004*rainState.y*ripple);
  r+=bend*rough;
  vec2 spread=vec2(.0016,.0085)*rough;
  vec3 reflected=texture2D(rainMirror,r).rgb;
  reflected=.46*reflected+.27*(texture2D(rainMirror,r+spread).rgb+texture2D(rainMirror,r-spread).rgb);
  // The wet aggregate stays visible through a thin water film. Standing water
  // reflects a sharper image and grazing rays see the most sky.
  float gloss=smoothstep(.01,.67,depth)*(.106+.58*fres+.10*depth)*(.86+.31*grainSample.r+.27*grainSample.g);
  reflected*=mix(vec3(.67,.74,.84),vec3(.91,.94,1.),depth);
  return mix(base,reflected,clamp(gloss*fade,0.,.86));
 }
`

const reflectedSurface=/^(hk_(tankred|tankwhite|red|black|light|corrugated|porcelain|bluewall|darkred|l2frame|l2metal|tentblue|display|mural_f1|steel|photo_leaf_[23]|res[A-C]|hall_glass|glass|flag_.*)|bay_(bridge|deck|pillar|plastic|roof|brand|mast|flag|lamp|kart|city.*|canopy|timing|club|sign|steel|res.*|trees|rim|gate|frames)|lamp_steel|lamp_lens|barrier|barrier_black|build|stad_roof|stad_wall|pit_charcoal|metal_dark|trees_bb|gantry|gate07_.*|tyre_rubber|club_white_stucco|red|white|glass)$/

// Only fixed silhouettes share the low-resolution reflection scene. No
// vehicle, shadows, road, post effects, or duplicate venue geometry.
export function roadMirror(renderer,scene,sky,uniforms){
 const {rainMirror,rainVP,rainState}=uniforms
 let rt,world,last=-100,mode=-1,light=-1
 const extra=new Set()
 const camera=new T.PerspectiveCamera(),objects=new Map(),normal=new T.Vector3(),forward=new T.Vector3()
 const position=new T.Vector3(),origin=new T.Vector3(),facing=new T.Vector3()
 function create(){
  world=new T.Scene()
  world.background=scene.background;world.fog=scene.fog
  const dome=sky.clone(false);dome.renderOrder=10;world.add(dome)
  for(const o of scene.children){
   if(o.userData.skipMirror)continue
   if(o.isPoints||o.name==='glow'){
    const halo=o.clone(false)
    world.add(halo)
    continue
   }
   const id=o.userData.surfaceId
   if(!reflectedSurface.test(id)&&!(o.isInstancedMesh&&o.geometry.type==='BoxGeometry'))continue
   if(!objects.has(o.material)){
    const m=o.material
    const mat=new T.MeshBasicMaterial({side:T.DoubleSide,map:m.map,alphaTest:m.alphaTest,vertexColors:m.vertexColors})
    objects.set(m,{mat,bulb:/lamp_lens|hk_light/.test(id)})
   }
   const geometry=reflectionGeometry(o.geometry)
   if(geometry!==o.geometry)extra.add(geometry)
   const proxy=o.isInstancedMesh?o.clone(false):new T.Mesh(geometry)
   proxy.material=objects.get(o.material).mat
   proxy.matrixAutoUpdate=false;proxy.matrix.copy(o.matrix)
   world.add(proxy)
  }
  rt=new T.WebGLRenderTarget(256,128,{depthBuffer:true,stencilBuffer:false})
  rainMirror.value=rt.texture
 }
 function update(k,view,y,quality){
  const e=k.env
  rainState.value.set(e.time,e.rain,e.light,0)
  if(e.water<.025||view.position.y-y>10)return
  if(!world)create()
  rainState.value.w=1
  if(e.time>last&&e.time-last<1/[12,20,30][quality]&&mode===quality&&light===e.light&&
     position.distanceToSquared(view.position)<1.44&&view.getWorldDirection(forward).dot(facing)>.996)return
  mode=quality;last=e.time;light=e.light
  position.copy(view.position);view.getWorldDirection(facing)
  const width=[256,416,640][quality]
  rt.setSize(width,Math.max(120,Math.min(width,Math.round(width/view.aspect))))
  for(const o of world.children)if(o.isPoints||o.isSprite)o.visible=light!==0
  for(const [m,{mat,bulb}] of objects){
   mat.color.copy(m.color).multiplyScalar(light===2?.27:light===1?.57:.78)
   if(bulb&&light)mat.color.setRGB(1,.97,.82)
  }
  // Reflect camera about the road tangent at the kart, not world sea level.
  const c=Math.cos(k.h),s=Math.sin(k.h),p=k.pitch||0,b=k.bank||0
  normal.set(-p*c+b*s,1,-p*s-b*c).normalize()
  origin.set(k.x,y,k.z)
  camera.copy(view)
  camera.position.sub(origin).reflect(normal).add(origin)
  camera.up.set(0,1,0).applyQuaternion(view.quaternion).reflect(normal).negate()
  camera.lookAt(forward.copy(facing).reflect(normal).add(camera.position))
  camera.fov=Math.atan(Math.tan(view.fov*Math.PI/360)*1.12)*360/Math.PI
  camera.far=170;camera.updateProjectionMatrix();camera.updateMatrixWorld()
  world.children[0].position.copy(camera.position)
  rainVP.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const previous=renderer.getRenderTarget()
  renderer.setRenderTarget(rt)
  try{renderer.render(world,camera)}finally{renderer.setRenderTarget(previous)}
 }
 return {update,dispose(){
  rt?.dispose()
  for(const g of extra)g.dispose()
  for(const {mat} of objects.values())mat.dispose()
  for(const o of world?.children||[])if(o.isInstancedMesh)o.dispose()
 }}
}
