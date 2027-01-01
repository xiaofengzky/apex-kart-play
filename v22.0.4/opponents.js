import * as T from './lib/three.module.min.js'

// Freeze the seated pose once. Cloning the original skinned meshes directly
// would bind every opponent to the player's steering animation.
function seated(mesh){
 if(!mesh.isSkinnedMesh)return mesh.geometry
 const g=mesh.geometry.clone(),p=g.attributes.position,v=new T.Vector3()
 mesh.skeleton.update()
 for(let i=0;i<p.count;i++){
  mesh.getVertexPosition(i,v)
  p.setXYZ(i,v.x,v.y,v.z)
 }
 g.deleteAttribute('skinWeight');g.deleteAttribute('skinIndex')
 g.computeVertexNormals();g.computeBoundingSphere()
 return g
}

// One instance batch per original mesh, sharing the loaded kart's geometry,
// textures and livery. Software rendering uses the very same mesh list.
export function opponents(scene,gl,kart){
 const group=new T.Group(),parts=[],wheels=new Map()
 const pose=new T.Object3D(),wheel=new T.Object3D(),matrix=new T.Matrix4()
 const clip=new T.Matrix4(),frustum=new T.Frustum(),bounds=new T.Sphere(new T.Vector3(),1.6)
 group.name='opponents';scene.add(group)
 function populate(field){
  const vehicle=scene.getObjectByName('vehicle')
  kart.update({...field.player.k,steer:0,spin:0,frontSpin:0,h:-Math.PI/2,x:0,z:0,bank:0},0,0,true)
  vehicle.updateMatrixWorld(true)
  vehicle.traverseVisible(o=>{
   if(!o.isMesh)return
   const geo=seated(o),n=field.entries.length-1
   const batch=gl?new T.InstancedMesh(geo,o.material,n):new T.Group()
   batch.frustumCulled=false
   if(gl)batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
   else for(let i=0;i<n;i++){
    const mesh=new T.Mesh(geo,o.material)
    mesh.matrixAutoUpdate=false;batch.add(mesh)
   }
   group.add(batch)
   let hub=o
   while(hub!==vehicle&&!/^WHEEL_(LF|RF|LR|RR)$/.test(hub.name))hub=hub.parent
   let local=o.matrixWorld.clone(),axle=null
   if(hub!==vehicle){
    if(!wheels.has(hub)){
     const index=['LF','RF','LR','RR'].indexOf(hub.name.slice(-2))
     wheels.set(hub,{index,origin:hub.position.clone(),parent:hub.parent.matrixWorld.clone(),matrix:new T.Matrix4()})
    }
    axle=wheels.get(hub)
    local.premultiply(hub.matrixWorld.clone().invert())
   }
   if(!geo.boundingSphere)geo.computeBoundingSphere()
   parts.push({batch,local,axle,radius:geo.boundingSphere.radius*local.getMaxScaleOnAxis()})
  })
 }
 return (field,camera)=>{
  group.visible=!!field
  if(!field)return
  if(!parts.length)populate(field)
  camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  for(const {batch} of parts)batch.count=0
  for(const car of field.entries){
   if(car===field.player)continue
   const k=car.k
   bounds.center.set(k.x,k.floor??0,k.z)
   const distance=camera.position.distanceTo(bounds.center)
   if(distance>155||!frustum.intersectsSphere(bounds))continue
   pose.position.copy(bounds.center)
   pose.rotation.set(k.pitch,-k.h-Math.PI/2,k.bank,'YXZ')
   pose.updateMatrix()
   for(const axle of wheels.values()){
    const front=axle.index<2
    wheel.position.copy(axle.origin)
    wheel.position.y+=k.tyres[axle.index].travel
    wheel.rotation.set(front?-k.frontSpin:-k.spin,front?-k.steer:0,0,'YXZ')
    wheel.updateMatrix()
    axle.matrix.multiplyMatrices(pose.matrix,axle.parent).multiply(wheel.matrix)
   }
   for(const {batch,local,axle,radius} of parts){
    if(distance>18&&radius<distance*.004)continue
    matrix.multiplyMatrices(axle?axle.matrix:pose.matrix,local)
    if(gl)batch.setMatrixAt(batch.count++,matrix)
    else batch.children[batch.count++].matrix.copy(matrix)
   }
  }
  for(const {batch} of parts){
   batch.visible=batch.count>0
   if(gl)batch.instanceMatrix.needsUpdate=true
   else batch.children.forEach((mesh,i)=>mesh.visible=i<batch.count)
  }
 }
}
