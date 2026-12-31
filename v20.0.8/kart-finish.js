import * as T from './lib/three.module.min.js'
import {mergeGeometries} from './lib/BufferGeometryUtils.js'
import {GLTFLoader} from './lib/GLTFLoader.js'

export async function cockpitKit(){
 const r=await fetch(new URL('cockpit.glb.gz',import.meta.url))
 if(!r.ok)throw Error('cockpit '+r.status)
 let bytes=await r.arrayBuffer()
 if(new Uint8Array(bytes)[0]===31){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  bytes=await new Response(stream).arrayBuffer()
 }
 return (await new GLTFLoader().parseAsync(bytes,'')).scene
}

export function mountKit(root,kit,ac){
 if(!kit)return
 for(const [name,parent] of [['Instruments','Steering'],['Vent','Helmet'],['SuitTrim','Torso']]){
  const obj=kit.getObjectByName(name)
  if(obj)root.getObjectByName(parent)?.add(obj)
 }
 if(ac){const boots=kit.getObjectByName('Boots');if(boots)root.add(boots)}
}

// Shading in view and object space for built-in vertex-colored rigs (K270 / R125 / HIKC).
function coat(mat,type,finish){
 const shine={metal:.33,exhaust:.25,rad:.18,visor:.48,paint:.113,tyre:.032,cloth:.014}[type]
 mat.customProgramCacheKey=()=>'coat_'+type
 mat.onBeforeCompile=shader=>{
  const {grain,climate,horizon}=finish.uniforms
  Object.assign(shader.uniforms,{grain,climate,horizon,vehicleSun:finish.uniforms.vehicleSun})
  shader.vertexShader='varying vec3 localPart;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nlocalPart=position;')
  shader.fragmentShader=`
    varying vec3 localPart;
    uniform sampler2D grain;
    uniform vec3 horizon;
    uniform vec4 climate;
    uniform float vehicleSun;
  `+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   ${type==='cloth'?`
    vec2 weave=vec2(localPart.x+.63*localPart.z,localPart.y-.35*localPart.z);
    vec3 threads=texture2D(grain,weave*5.2).rgb;
    diffuseColor.rgb*=.73+.42*threads.r+.12*threads.b;
   `:type==='tyre'?`
    vec3 rubber=texture2D(grain,vec2(localPart.x*4.,(localPart.y+localPart.z)*1.2)).rgb;
    diffuseColor.rgb*=.54+.65*rubber.r+.28*rubber.g;
    diffuseColor.rgb+=vec3(.006,.005,.004)*smoothstep(.48,.64,rubber.r);
   `:type==='rad'?`
    float fin=localPart.y*128.;
    float lines=sin(fin*6.283)*(1.-smoothstep(.25,.7,fwidth(fin)));
    diffuseColor.rgb*=.58+.33*lines;
   `:type==='exhaust'?`
    float band=localPart.x*12.;
    float weld=1.-smoothstep(.012,.042+min(.24,fwidth(band)),abs(fract(band)-.5));
    diffuseColor.rgb*=mix(vec3(.71,.84,1.),vec3(1.,.76,.53),.5+.5*sin(band*6.283));
    diffuseColor.rgb+=vec3(.11,.076,.055)*weld;
   `:''}
  `).replace('#include <opaque_fragment>',`
   outgoingLight-=(1.-vehicleSun)*(reflectedLight.directDiffuse+reflectedLight.directSpecular);
   vec3 V=normalize(vViewPosition);
   vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
   float grazing=1.-clamp(dot(normal,V),0.,1.);
   float rim=grazing*grazing*grazing;
   float sky=smoothstep(-.08,.16,R.y);
   float strip=1.-smoothstep(.018,.16,abs(R.y-.19));
   vec3 env=mix(vec3(.075,.064,.061),mix(horizon,vec3(.21,.42,.66),max(R.y,0.)),sky);
   env+=vec3(.47,.48,.50)*strip;
   float amount=${shine.toFixed(3)}*(.46+rim)*(.42+.58*climate.z);
   ${type==='tyre'?'amount*=1.+climate.x*1.7;':''}
   outgoingLight=outgoingLight*(1.-amount*.53)+env*amount;
   #include <opaque_fragment>
  `)
 }
 return mat
}

// Lightweight baked-track occlusion hook for native PBR MeshStandard/Physical materials.
// Preserves full Three.js PBR, PMREM IBL, normalMap, aoMap, and clearcoat.
function attachTrackSun(mat,finish){
 if(!finish?.baked||mat.userData._trackSun)return
 mat.userData._trackSun=true
 mat.customProgramCacheKey=()=>'pbr_sun_'+(mat.clearcoat>0?'cc':'std')
 mat.onBeforeCompile=shader=>{
  shader.uniforms.vehicleSun=finish.uniforms.vehicleSun
  shader.fragmentShader='uniform float vehicleSun;\n'+shader.fragmentShader.replace(
   '#include <opaque_fragment>',
   'outgoingLight-=(1.-vehicleSun)*(reflectedLight.directDiffuse+reflectedLight.directSpecular);\n#include <opaque_fragment>'
  )
 }
 mat.needsUpdate=true
}

function setAniso(mat,aniso){
 for(const slot of ['map','normalMap','roughnessMap','metalnessMap','aoMap']){
  const t=mat[slot]
  if(t){t.anisotropy=aniso;t.needsUpdate=true}
 }
}

export function rigFinish(name,finish){
 const type=({'Machined':'metal','Smoke iridium':'visor','Enamel':'paint'})[name]||'cloth'
 return coat(new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
  shininess:type==='metal'?55:type==='cloth'?12:78,
  specular:type==='metal'?0xa8adb6:type==='cloth'?0x151820:0x585c64}),type,finish)
}

// Legacy fallback for older AC GLB conversions.
function substrate(name,model){
 if(/^(BODY|WCEXTRA[23]|Material #3)$/.test(name))return ['paint',0xffffff,true]
 if(/^(SLICK|TIRES|gomas)$/.test(name))return ['tyre',0xffffff]
 if(/^(echapp|escape)$/.test(name))return ['exhaust',0x79695f]
 if(/^(radiateur|radiador)$/.test(name))return ['rad',0x80878c]
 if(/^(CHASSIS|bastidor)$/.test(name))return ['paint',[0,0x1e354d,0xc43518,0x149052][model]]
 if(/^(RIMS|llantas|mazas)$/.test(name))return ['metal',0x87795a]
 if(/^(frenos|pompe)$/.test(name))return ['metal',0x882b19]
 if(/^(motor|moteur|carbu|meca)$/.test(name))return ['metal',0x4b5053]
 if(/^(METAL|metal|aluminium|aluu|visserie|vis_siege|VOLANT|cromados|ressort|plomo|BRAKE_DISK)$/.test(name))
  return ['metal',0x757b80]
 if(/^(GAS_TANK|tanque)$/.test(name))return ['paint',0xd5d1b9]
 return ['cloth',0x23252a]
}

function slick(group){
 const old=group.children.filter(o=>/^(gomas|SLICK|TIRES)$/.test(o.material?.name))
 if(!old.length)return
 const box=new T.Box3()
 for(const part of old){
  part.geometry.computeBoundingBox();part.updateMatrix()
  box.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix))
 }
 const mid=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3())
 const w=size.x*.5,r=(size.y+size.z)*.25
 if(w<.045||w>.13||r<.11||r>.16)return
 const edge=[[.071, .985],[.078,1],[r-.039,1.012],[r-.024,1],[r-.015,.975],
  [r-.008,.93],[r-.003,.86],[r-.001,.78],[r-.0004,.56]]
 const profile=[...edge.map(([a,b])=>new T.Vector2(a,-b*w)),new T.Vector2(r,0),
  ...edge.slice().reverse().map(([a,b])=>new T.Vector2(a,b*w))]
 const geo=new T.LatheGeometry(profile,56)
 geo.rotateZ(-Math.PI/2);geo.translate(mid.x,mid.y,mid.z)
 const tyre=new T.Mesh(geo,old[0].material)
 tyre.name='Slick_'+group.name
 group.remove(...old)
 for(const part of old)part.geometry?.dispose()
 group.add(tyre)
}

function tyrePrint(){
 const c=document.createElement('canvas');c.width=1024;c.height=384
 const g=c.getContext('2d')
 g.fillStyle='#17191c';g.fillRect(0,0,1024,384)
 for(const [y,col] of [[26,'#323337'],[32,'#101216'],[85,'#252729'],[89,'#101216']]){
  g.fillStyle=col
  for(const s of [y,c.height-y])g.fillRect(0,s,1024,2)
 }
 g.fillStyle='#c8bc70';g.font='italic 900 31px sans-serif'
 for(const x of [47,559]){
  for(let i=0;i<2;i++){
   g.save()
   if(i){g.translate(1024,384);g.rotate(Math.PI)}
   g.fillText('APEX',x,67)
   g.font='bold 17px sans-serif';g.fillText('RACING   /   S',x+260,63)
   g.restore()
  }
 }
 const rubber=g.createLinearGradient(0,90,0,294)
 for(const [t,col] of [[0,'#17191b'],[.16,'#262628'],[.3,'#2c2b2a'],[.54,'#282727'],[.79,'#2d2c2c'],[1,'#17191b']])rubber.addColorStop(t,col)
 g.fillStyle=rubber;g.fillRect(0,90,1024,204)
 let seed=89
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 for(let i=0;i<3800;i++){
  g.fillStyle=i%2?'#dad1b814':'#0e0e1044'
  g.fillRect(random()*1024,random()*204+90,1+random()*17,.65+random())
 }
 for(let x=0;x<1024;x+=256){
  g.fillStyle='#101113'
  for(let y of [155,229]){g.beginPath();g.arc(x+30,y,2.6,0,Math.PI*2);g.fill()}
 }
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace;map.wrapS=T.RepeatWrapping;map.anisotropy=4
 return map
}

// Object-space rain tread turns with the wheel. Clone only tyre materials
// when first requested, leaving shared chassis materials and decals intact.
export function tyreTread(root){
 const enabled={value:false}
 let installed=false
 return rain=>{
  enabled.value=!!rain
  if(installed||!rain)return
  installed=true
  for(const key of ['LF','RF','LR','RR']){
   const wheel=root.getObjectByName('WHEEL_'+key)
   wheel?.traverse(o=>{
    if(!o.isMesh||!o.geometry.attributes.position)return
    const g=o.geometry
    if(!g.boundingBox)g.computeBoundingBox()
    const {min,max}=g.boundingBox
    const radius=(max.y-min.y)*.5
    if(radius<.115||radius>.166||max.x-min.x<.08)return
    const original=o.material,m=original.clone(),baseKey=original.customProgramCacheKey()
    const shape=new T.Vector3((max.x+min.x)*.5,(max.x-min.x)*.5,radius)
    m.customProgramCacheKey=()=>baseKey+'_rain_tread'
    m.onBeforeCompile=(shader,renderer)=>{
     original.onBeforeCompile(shader,renderer)
     shader.uniforms.rainTyre=enabled
     shader.uniforms.treadShape={value:shape}
     shader.vertexShader='varying vec3 treadPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntreadPoint=position;')
     shader.fragmentShader='varying vec3 treadPoint; uniform vec3 treadShape; uniform bool rainTyre;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
       if(rainTyre){
        float across=abs((treadPoint.x-treadShape.x)/treadShape.y);
        float band=smoothstep(.94,.99,length(treadPoint.yz)/treadShape.z)*(1.-smoothstep(.83,.97,across));
        float repeatAngle=atan(treadPoint.z,treadPoint.y)*4.45634;
        float slash=abs(fract(repeatAngle-.64*across+.5)-.5);
        float groove=min(slash,abs(across-.355)*1.6);
        float blur=clamp(fwidth(groove)*.55,.014,.16);
        float channel=1.-smoothstep(.066-blur,.066+blur,groove);
        float edge=1.-smoothstep(.005,.027+blur,abs(groove-.097));
        outgoingLight=mix(outgoingLight,outgoingLight*(1.13-.94*channel)+vec3(.017)*edge,band);
       }
       #include <opaque_fragment>
      `)
    }
    o.material=m
   })
  }
 }
}

export function finishChassis(ac,finish,model,maxAniso=8){
 const aniso=Math.min(8,Math.max(1,maxAniso||4))
 // V19.2 PBR AC models ship with crisp WebP diffuse/normal/AO maps, real clearcoat,
 // real VEGA/MG tyres, and real steering wheels. Preserve every material & texture intact.
 if(ac.getObjectByName('Frame')?.userData?.acVersion==='v19.2'){
  const seen=new Set()
  ac.traverse(o=>{
   if(!o.isMesh)return
   const isDash=o.name==='DASH_SCREEN'
   o.castShadow=!isDash
   o.receiveShadow=!isDash
   const m=o.material
   if(!m||seen.has(m))return
   seen.add(m)
   setAniso(m,aniso)
   const id=(m.name||'').toLowerCase()
   if(/^(slick|tires|gomas|volant|volante)$/.test(id)){
    m.envMapIntensity=0.55
   }else if(/^(body|wcextra[23]|chassis|bastidor|rims|llantas|mazas)$/.test(id)){
    m.envMapIntensity=1.35
   }else if(/^(echapp|escape|metal|cromados|aluminium|motor|moteur|radiateur|radiador|brake_disk|frenos|nouveau)$/.test(id)){
    m.envMapIntensity=1.28
   }else{
    m.envMapIntensity=0.95
   }
   if(!isDash)attachTrackSun(m,finish)
  })
  return
 }

 // Legacy v17/v18 AC chassis path.
 const materials=new Map(),original=new Set()
 for(const group of ac.children){
  if(group.name.startsWith('WHEEL_'))slick(group)
  const batches=new Map()
  for(const o of group.children){
   if(!o.isMesh)continue
   const m=o.material
   original.add(m)
   const [type,color,skin]=substrate(m.name,model)
   const key=skin?m.name:type+color
   if(!materials.has(key)){
    const map=type==='tyre'?tyrePrint():skin?m.map:null
    if(map)map.anisotropy=aniso
    const mat=new T.MeshPhongMaterial({map,color,side:T.DoubleSide,
     specular:type==='cloth'?0x1a1c21:type==='tyre'?0x242426:type==='paint'?0x44484e:0x707277,
     shininess:type==='tyre'?16:type==='paint'?76:42})
    materials.set(key,coat(mat,type,finish))
   }
   o.material=materials.get(key)
   if(!batches.has(key))batches.set(key,[])
   batches.get(key).push(o)
  }
  for(const parts of batches.values()){
   if(parts.length<2)continue
   const geos=parts.map(o=>{
    o.updateMatrix()
    return o.geometry.clone().applyMatrix4(o.matrix)
   })
   const merged=mergeGeometries(geos)
   for(const g of geos)g.dispose()
   if(!merged)continue
   for(const o of parts){group.remove(o);o.geometry.dispose()}
   const o=new T.Mesh(merged,parts[0].material)
   o.name=parts[0].name;group.add(o)
  }
 }
 for(const m of original){
  const used=Array.from(materials.values()).some(v=>v.map===m.map)
  if(m.map&&!used)m.map.dispose()
  m.dispose()
 }
}

export function finishDriver(driverRoot,finish,maxAniso=8){
 const aniso=Math.min(8,Math.max(1,maxAniso||4))
 const seen=new Set()
 driverRoot.traverse(o=>{
  if(!o.isMesh)return
  if(o.isSkinnedMesh)o.frustumCulled=false
  const m=o.material
  if(!m)return
  o.castShadow=!m.transparent
  o.receiveShadow=!m.transparent
  if(seen.has(m))return
  seen.add(m)
  setAniso(m,aniso)
  const id=(m.name||'').toLowerCase()
  if(/glass/.test(id)){
   m.envMapIntensity=1.75
   m.depthWrite=false
  }else if(/visor/.test(id)){
   m.envMapIntensity=1.65
  }else if(/helemt|helmet|wing/.test(id)){
   m.envMapIntensity=1.45
  }else{
   m.envMapIntensity=0.68
  }
  attachTrackSun(m,finish)
 })
}

export function contactShadow(root,ac){
 const c=document.createElement('canvas');c.width=c.height=192
 const ctx=c.getContext('2d')
 function spot(x,z,rx,rz,strength){
  ctx.save();ctx.translate(96+x*96,96-z*80);ctx.scale(rx*96,rz*80)
  const gradient=ctx.createRadialGradient(0,0,0,0,0,1)
  gradient.addColorStop(0,'rgba(6,9,14,'+strength+')')
  gradient.addColorStop(.55,'rgba(6,9,14,'+strength*.73+')')
  gradient.addColorStop(1,'rgba(6,9,14,0)')
  ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore()
 }
 spot(0,0,.84,1.1,.66);spot(0,.35,.8,.49,.42)
 for(const side of ['LF','RF','LR','RR']){
  const p=(ac||root).getObjectByName('WHEEL_'+side).position
  spot(p.x,p.z,.21,.23,.86)
 }
 const map=new T.CanvasTexture(c)
 map.colorSpace=T.SRGBColorSpace
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2.4),new T.MeshBasicMaterial({
  map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
 mesh.rotation.x=-Math.PI/2;mesh.position.y=.017
 return mesh
}
