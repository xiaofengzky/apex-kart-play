import * as T from './lib/three.module.min.js'

export function bayFinish(mat,id,finish){
 if(id==='bay_timing')timingBoard(mat,finish)
 if(id==='bay_green'||id==='bay_amber'){
  const start=id==='bay_amber',color=new T.Color(start?0xff5604:0x00ff38)
  finish.equipment.push(k=>{
   const on=start?!k.started||!!k.bad:k.started&&!k.bad
   mat.emissive.copy(color).multiplyScalar(on?1.9:.006)
   mat.color.setScalar(on?.98:.19)
  })
 }
 if(id==='bay_lamp'||id==='bay_brand'){
  finish.equipment.push(k=>mat.emissive.setScalar(k.env.light===0?0:id==='bay_brand'?.085:1.6))
 }
 if(id.startsWith('bay_city_'))windows(mat,id,finish)
 if(id==='bay_water')river(mat,finish)
}

// Small double-sided LED board on the cantilever. Limit texture updates to
// the vicinity of the beam. It also works during playback and rewinds.
function timingBoard(mat,finish){
 const c=document.createElement('canvas');c.width=384;c.height=124
 const ctx=c.getContext('2d')
 mat.map?.dispose()
 mat.map=new T.CanvasTexture(c);mat.map.flipY=false;mat.map.colorSpace=T.SRGBColorSpace
 mat.emissiveMap=mat.map;mat.emissive.setScalar(1.2)
 let previous=-1
 finish.equipment.push(k=>{
  if(previous>=0&&Math.hypot(k.x+60,k.z-3)>60)return
  const tick=k.outlap?0:Math.floor((k.last&&k.clock<6?k.last:k.clock)*10)
  if(tick===previous)return
  previous=tick
  const two=n=>String(n).padStart(2,'0')
  const label=two(Math.floor(tick/600))+':'+two(Math.floor(tick/10)%60)+'.'+tick%10
  ctx.fillStyle='#0a0b11';ctx.fillRect(0,0,384,124)
  ctx.font='bold 86px monospace';ctx.fillStyle='#fff3b5'
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,192,67,362)
  ctx.fillStyle='#11152265'
  for(let y=0;y<124;y+=4)ctx.fillRect(0,y,384,1)
  mat.map.needsUpdate=true
 })
}

// Light a subset of the window panes. Hash by world position and storey so
// a stack does not illuminate in the same pattern every eight floors.
function windows(mat,id,finish){
 const glass=id==='bay_city_glass'
 mat.customProgramCacheKey=()=>glass?'bay-glazing':'bay-balconies'
 mat.onBeforeCompile=shader=>{
  shader.uniforms.rainState=finish.uniforms.rainState
  shader.vertexShader='varying vec3 facadePosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nfacadePosition=position;')
  shader.fragmentShader='uniform vec4 rainState; varying vec3 facadePosition;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   // Pale bands reflect the sky in the dark blue parts of the facade.
   float storey=facadePosition.y;
   float glassiness=smoothstep(.003,.045,diffuseColor.b-diffuseColor.r);
   float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   float sky=pow(1.-facing,2.)*.047+.012+.047*smoothstep(15.,92.,storey);
   float light=smoothstep(.3,1.03,rainState.z);
   outgoingLight+=vec3(.64,.79,.98)*sky*glassiness*(1.-.92*light);
   if(rainState.z>.5){
    vec2 pane=vec2(6.,8.)*vMapUv;
    vec2 cell=fract(pane);
    vec2 key=floor(pane)+floor(facadePosition.xz/33.)*31.;
    float v=fract(sin(dot(key,vec2(75.349,41.272)))*27318.5);
    float interior=step(.112,cell.x)*step(cell.x,.911)*step(.17,cell.y)*step(cell.y,.69);
    float edge=step(.075,fract(cell.x*3.));
    vec3 lamp=mix(vec3(1.,.69,.32),vec3(.84,.89,1.),step(.94,v));
    float on=smoothstep(${glass?'.56,.67':'.71,.78'},v)*interior*edge;
    outgoingLight=outgoingLight*(1.-.24*light)+lamp*on*light*(.39+.49*v);
   }
   #include <opaque_fragment>
  `)
 }
}

// Low angle, wind-broken reflections behind the safety mesh. Both ripples
// move in world metres, independent of replay camera and driving direction.
function river(mat,finish){
 mat.customProgramCacheKey=()=> 'bay-water'
 mat.onBeforeCompile=shader=>{
  for(const key of ['rainState','horizon','grain'])shader.uniforms[key]=finish.uniforms[key]
  shader.vertexShader='varying vec3 riverPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
   '#include <begin_vertex>\nriverPoint=position;')
  shader.fragmentShader='varying vec3 riverPoint;uniform sampler2D grain;uniform vec3 horizon;uniform vec4 rainState;\n'+
   shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 p=riverPoint.xz;
   float t=rainState.x;
   float a=texture2D(grain,p*vec2(.026,.124)+vec2(-t*.011,t*.009)).g;
   float b=texture2D(grain,p*vec2(.05,.041)+vec2(t*.009,t*.013)).r;
   float ripple=.94*a+.58*b-.76;
   vec3 eye=normalize(cameraPosition-riverPoint);
   float fres=pow(max(0.,1.-abs(eye.y)+.035*ripple),3.);
   float glint=smoothstep(.15,.42,ripple)*.23;
   float night=smoothstep(1.,1.9,rainState.z);
   vec3 water=mix(vec3(.038,.115,.125),horizon*vec3(.158,.205,.264),clamp(.36+.51*fres+ripple,0.,1.));
   outgoingLight=(water+vec3(.95,.93,.87)*glint)*(1.-.84*night);
   #include <opaque_fragment>
  `)
 }
}
