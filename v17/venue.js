import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/GLTFLoader.js'
import {unpack} from './circuits.js'

async function load(name){
 const data=await unpack(name+'.glb')
 const {scene}=await new GLTFLoader().parseAsync(data,'')
 return scene
}
export async function addVenue(scene,t,gl){
 const parts=await Promise.all((t.id==='hikc'?[t.id]:[t.id,'venue']).map(load))
 for(const part of parts){
  const meshes=[]
  part.updateMatrixWorld(true)
  part.traverse(o=>{if(o.isMesh)meshes.push(o)})
  for(const o of meshes){
   const m=o.material,geo=o.geometry
   if(m.map)m.map.anisotropy=gl?4:1
   // Thin painted layers start just above the scanned asphalt.
   const decal=/linewear|groove|skirt|shadow/i.test(m.name)
   const mat=new T.MeshLambertMaterial({map:m.map,color:m.color,side:T.DoubleSide,
    transparent:m.transparent,alphaTest:m.alphaTest,depthWrite:!m.transparent,
    polygonOffset:decal,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
   const obj=new T.Mesh(geo,mat)
   obj.applyMatrix4(o.matrixWorld)
   obj.name=o.name;obj.receiveShadow=!!gl
   obj.matrixAutoUpdate=false;obj.updateMatrix()
   scene.add(obj);m.dispose()
  }
 }
}
