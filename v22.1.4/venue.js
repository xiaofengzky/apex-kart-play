import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/GLTFLoader.js'
import {unpack,venueParts} from './circuits.js'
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
 if(!idx||idx.length<4500)return [geo]
 geo.computeBoundingBox()
 const box=geo.boundingBox,span=box.getSize(new T.Vector3())
 if(Math.max(span.x,span.z)<18)return [geo]
 const bins=new Map(),step=Math.max(10,Math.max(span.x,span.z)/24)
 for(let i=0;i<idx.length;i+=3){
  const a=idx[i],b=idx[i+1],c=idx[i+2]
  const x=(p.getX(a)+p.getX(b)+p.getX(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3
  const key=Math.floor((x-box.min.x)/step)+32*Math.floor((z-box.min.z)/step)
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
// Keep one draw per material. Only rewrite the index buffer when the set of
// visible cells changes. Full triangle bounds include edges spanning cells.
const mirrorIndices=new WeakMap()
export function reflectionGeometry(geo){
 const original=mirrorIndices.get(geo)
 if(!original)return geo
 const copy=new T.BufferGeometry()
 for(const [key,attr] of Object.entries(geo.attributes))copy.setAttribute(key,attr)
 return copy.setIndex(original)
}
export function visibleCells(obj,chunks){
 const geo=obj.geometry
 const cells=chunks.map(g=>({
  box:g.boundingBox.clone().applyMatrix4(obj.matrix),
  indices:g.index.array,visible:false
 }))
 // The wet mirror uses a different view. Keep the source index for it.
 mirrorIndices.set(geo,geo.index)
 const index=geo.index.clone()
 geo.setIndex(index)
 index.setUsage(T.DynamicDrawUsage)
 obj.frustumCulled=false
 obj.visible=false
 return frustum=>{
  let dirty=false
  for(const c of cells){
   const show=frustum.intersectsBox(c.box)
   if(show!==c.visible){dirty=true;c.visible=show}
  }
  if(!dirty)return
  let count=0
  for(const c of cells)if(c.visible){
   index.array.set(c.indices,count)
   count+=c.indices.length
  }
  obj.visible=count>0
  geo.setDrawRange(0,count)
  if(count){
   index.clearUpdateRanges()
   index.addUpdateRange(0,count)
   index.needsUpdate=true
  }
 }
}
export async function addVenue(scene,t,gl,finish){
 const bins=[]
 const parts=await Promise.all(venueParts(t.id).map(load))
 for(const part of parts){
  const meshes=[]
  part.updateMatrixWorld(true)
  part.traverse(o=>{if(o.isMesh)meshes.push(o)})
  for(const o of meshes){
   const m=o.material,geo=o.geometry
   if(o.userData.layouts&&!o.userData.layouts.includes(t.variant)){geo.dispose();m.dispose();continue}
   // These transparent overlays trace a fixed lap over the actual asphalt.
   if(m.name==='hk_groove'||m.name==='hikc_linewear'){m.dispose();continue}
   if(m.map)m.map.anisotropy=gl?4:1
   const marking=t.id==='hanjiang'&&/^(line|sf|bay_grid_ink|apron_stripes)$/.test(m.name)
   const decal=marking||/skirt|shadow/i.test(m.name)
   const mat=new T.MeshLambertMaterial({map:m.map,color:m.color,side:T.DoubleSide,vertexColors:t.id==='hanjiang'&&!!geo.attributes.color,
    transparent:m.transparent,alphaTest:m.alphaTest,depthWrite:!m.transparent,
    polygonOffset:decal,polygonOffsetFactor:-1,polygonOffsetUnits:marking?-3:-1})
   if(gl){
    venueFinish(mat,m.name,finish)
    if(/^(hk_light|lamp_lens)$/.test(m.name))lightBanks(scene,geo,o.matrixWorld,mat,finish)
   }
   const obj=new T.Mesh(geo,mat)
   obj.applyMatrix4(o.matrixWorld)
   obj.name=o.name;obj.userData.surfaceId=m.name
   obj.receiveShadow=!!gl&&(!decal||marking)&&!/leaf|trees|city|win_|res[A-C]/.test(m.name)
   obj.matrixAutoUpdate=false;obj.updateMatrix()
   if(gl&&!m.transparent){
    const chunks=partitions(geo)
    if(chunks.length>1)bins.push(visibleCells(obj,chunks))
   }
   scene.add(obj)
   m.dispose()
  }
 }
 if(!bins.length)return
 const frustum=new T.Frustum(),vp=new T.Matrix4()
 return camera=>{
  camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  for(const update of bins)update(frustum)
 }
}
