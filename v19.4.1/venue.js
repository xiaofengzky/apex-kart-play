import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/GLTFLoader.js'
import {unpack} from './circuits.js'
import {venueFinish,lightBanks} from './surface-finish.js'

async function load(name){
 const data=await unpack(name+'.glb')
 const {scene}=await new GLTFLoader().parseAsync(data,'')
 return scene
}

// The survey groups all tyres, kerbs etc by material across the whole site.
// Partition large batches for frustum rejection. Reuse every vertex and UV,
// with one occurrence of each triangle. Keep transparent sorting unchanged.
export function partitions(geo){
 const p=geo.attributes.position,idx=geo.index?.array
 if(!idx||idx.length<27000)return [geo]
 geo.computeBoundingBox()
 const box=geo.boundingBox,span=box.getSize(new T.Vector3())
 if(Math.max(span.x,span.z)<42)return [geo]
 const across=idx.length>90000?4:2
 const bins=new Map(),step=Math.max(32,Math.max(span.x,span.z)/across)
 for(let i=0;i<idx.length;i+=3){
  const a=idx[i],b=idx[i+1],c=idx[i+2]
  const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3
  const key=Math.floor((x-box.min.x)/step)+8*Math.floor((z-box.min.z)/step)
  if(!bins.has(key))bins.set(key,[])
  bins.get(key).push(a,b,c)
 }
 if(bins.size===1)return [geo]
 const point=new T.Vector3()
 return Array.from(bins.values(),indices=>{
  const g=new T.BufferGeometry()
  for(const [key,attr] of Object.entries(geo.attributes))g.setAttribute(key,attr)
  g.setIndex(indices)
  g.boundingBox=new T.Box3()
  for(const i of indices)g.boundingBox.expandByPoint(point.fromBufferAttribute(p,i))
  g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere())
  return g
 })
}
export async function addVenue(scene,t,gl,finish){
 const bins=[]
 const parts=await Promise.all((t.id==='hikc'?[t.id]:[t.id,'venue']).map(load))
 for(const part of parts){
  const meshes=[]
  part.updateMatrixWorld(true)
  part.traverse(o=>{if(o.isMesh)meshes.push(o)})
  for(const o of meshes){
   const m=o.material,geo=o.geometry
   if(m.map)m.map.anisotropy=gl?4:1
   const decal=/linewear|groove|skirt|shadow/i.test(m.name)
   const mat=new T.MeshLambertMaterial({map:m.map,color:m.color,side:T.DoubleSide,
    transparent:m.transparent,alphaTest:m.alphaTest,depthWrite:!m.transparent,
    polygonOffset:decal,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
   if(gl){
    venueFinish(mat,m.name,finish)
    if(/^(hk_light|lamp_lens)$/.test(m.name))lightBanks(scene,geo,o.matrixWorld,mat,finish)
   }
   for(const chunk of gl&&!m.transparent?partitions(geo):[geo]){
    const obj=new T.Mesh(chunk,mat)
    obj.applyMatrix4(o.matrixWorld)
    obj.name=o.name;obj.userData.surfaceId=m.name
    obj.receiveShadow=!!gl&&!decal&&!/leaf|trees|city|win_|res[A-C]/.test(m.name)
    obj.matrixAutoUpdate=false;obj.updateMatrix()
    if(chunk!==geo){
     // Tight world-space boxes reject long flat strips more accurately than spheres.
     obj.frustumCulled=false
     bins.push({obj,box:chunk.boundingBox.clone().applyMatrix4(obj.matrix)})
    }
    scene.add(obj)
   }
   m.dispose()
  }
 }
 if(!bins.length)return
 const frustum=new T.Frustum(),vp=new T.Matrix4()
 return camera=>{
  camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  for(const {obj,box} of bins)obj.visible=frustum.intersectsBox(box)
 }
}
