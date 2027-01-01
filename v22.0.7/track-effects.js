import * as T from './lib/three.module.min.js'
import {clamp} from './track.js'

// Keep visual traces out of the solver. One bounded strip buffer for both
// tyres, with distance-based sampling independent of the presentation rate.
export function trackEffects(scene,track){
 const capacity=4096,geo=new T.BufferGeometry()
 const pos=new T.BufferAttribute(new Float32Array(capacity*12),3).setUsage(T.DynamicDrawUsage)
 const tint=new T.BufferAttribute(new Float32Array(capacity*16),4).setUsage(T.DynamicDrawUsage)
 const indices=[]
 for(let i=0;i<capacity*4;i+=4)indices.push(i,i+1,i+2,i+2,i+1,i+3)
 geo.setAttribute('position',pos);geo.setAttribute('color',tint)
 geo.setIndex(indices);geo.setDrawRange(0,0)
 const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,
  depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
 mat.forceSinglePass=true
 const strips=new T.Mesh(geo,mat);strips.frustumCulled=false;scene.add(strips)
 const count=160,cloud=new T.BufferGeometry()
 const mist=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
 cloud.setAttribute('position',mist)
 const tile=document.createElement('canvas');tile.width=tile.height=32
 const ctx=tile.getContext('2d'),gradient=ctx.createRadialGradient(16,16,0,16,16,16)
 gradient.addColorStop(0,'#ffffffcc');gradient.addColorStop(1,'#ffffff00')
 ctx.fillStyle=gradient;ctx.fillRect(0,0,32,32)
 const mistMat=new T.PointsMaterial({map:new T.CanvasTexture(tile),size:.16,color:0xc4d2de,transparent:true,depthWrite:false})
 const spray=new T.Points(cloud,mistMat)
 spray.userData.skipMirror=true;spray.frustumCulled=false;scene.add(spray)
 // A sparse, reproducible debris band on the outside of corners. Never
 // scatter over the grass or floating above the surveyed road height.
 const chips=[],sites=[],sample={}
 for(let i=0;i<track.n&&chips.length<5400;i++){
  const r=track.at(i)
  if(Math.abs(r.k)<.022)continue
  for(let j=0;j<5;j++){
   const off=-Math.sign(r.k)*r.w*(.7+.28*Math.abs(Math.sin(i*8.33+j*4.71)))
   const [x,y,z]=track.cross(i,off),d=track.ds*j*.18
   const px=x+r.c*d,pz=z+r.d*d
   if(track.field){
    track.field.sample(px,pz,y,sample)
    if(sample.surface<5||sample.surface>=14)continue
   }
   sites.push(i)
   chips.push(px,(track.field?sample.ground:y+r.grade*d)+.011,pz)
  }
 }
 const particles=new T.BufferGeometry()
 const rock=new T.Float32BufferAttribute(chips,3)
 particles.setAttribute('position',rock)
 particles.setDrawRange(0,0)
 const marbles=new T.Points(particles,new T.PointsMaterial({color:0x171517,size:.031,transparent:true,opacity:.57,depthWrite:false}))
 marbles.userData.skipMirror=true;marbles.frustumCulled=false;scene.add(marbles)
 let refreshed=-1,washed=0
 function debris(k,t){
  if(t>=refreshed&&t-refreshed<.85)return
  refreshed=t
  const m=track.marks,n=track.n
  let count=0
  if(m?.length>=5*n)for(let j=0;j<sites.length;j++){
   const i=sites[j],age=Math.max(0,k.env.wash-m[4*n+i])
   if(m[2*n+i]*Math.exp(-.024*age)<(j*137%251+1)/251)continue
   rock.setXYZ(count++,chips[3*j],chips[3*j+1],chips[3*j+2])
  }
  particles.setDrawRange(0,count)
  if(count)rock.needsUpdate=true
 }
 const prev=[{},{}]
 let last=-1,cursor=0,used=0,sampled=false
 function mark(x,y,z,c,s,side,alpha,width){
  const p=prev[side],d=Math.hypot(x-p.x,z-p.z)
  if(sampled&&d<.38)return false
  let changed=false
  if(sampled&&d<2.8&&alpha>0&&p.alpha>0){
   const j=cursor*4,w=width
   for(let a=0;a<2;a++){
    const a0=(a?1:-1)*w
    pos.setXYZ(j+a,p.x-p.s*a0,p.y,p.z+p.c*a0)
    pos.setXYZ(j+2+a,x-s*a0,y,z+c*a0)
    tint.setXYZW(j+a,.014,.013,.015,p.alpha)
    tint.setXYZW(j+2+a,.014,.013,.015,alpha)
   }
   pos.addUpdateRange(j*3,12);tint.addUpdateRange(j*4,16)
   cursor=(cursor+1)%capacity;used=Math.min(capacity,used+1);changed=true
  }
  p.x=x;p.y=y;p.z=z;p.c=c;p.s=s;p.alpha=alpha
  return changed
 }
 return (k,y,quality,replay)=>{
  const t=k.env.time,speed=Math.abs(k.u),c=Math.cos(k.h),s=Math.sin(k.h)
  const rear=-k.spec.front*k.spec.L,half=k.spec.rearWidth*.5
  const x=k.x+c*rear,z=k.z+s*rear
  const wet=Math.max(k.tyres[2].film,k.tyres[3].film)
  marbles.visible=!replay&&!!k.real&&quality>0&&chips.length>0
  if(marbles.visible)debris(k,t)
  spray.visible=k.real&&wet>.1&&speed>4
  if(spray.visible){
   const n=[48,100,count][quality]
   cloud.setDrawRange(0,n)
   mistMat.opacity=clamp((speed-4)*.009,0,.19)*wet*(k.env.light===2?.62:1)
   for(let i=0;i<n;i++){
    const side=i%2?1:-1,life=(t*(2.7+i%7*.16)+i*.618034)%1
    const w=k.tyres[side===1?3:2]
    const distance=life*speed*.14,offset=half*side+Math.sin(i*12.37)*life*.5+k.w*life*life*.3
    const up=.07+life*(1-life)*(.6+1.5*w.film)*(i%11)/10
    mist.setXYZ(i,x-c*distance-s*offset,y+up-distance*k.pitch,z-s*distance+c*offset)
   }
   mist.needsUpdate=true
  }
  strips.visible=!replay
  if(!strips.visible)return
  if(t<last||t===0){
   sampled=false;cursor=used=0;geo.setDrawRange(0,0);washed=k.env.wash
  }
  last=t
  // Rain permanently erodes old marks. They must not reappear at full
  // opacity as soon as the surface dries.
  if(k.env.wash-washed>.6){
   const fade=Math.exp(-.033*(k.env.wash-washed))
   for(let j=3;j<used*16;j+=4)tint.array[j]*=fade
   washed=k.env.wash
   tint.addUpdateRange(0,used*16);tint.needsUpdate=true
  }
  mat.opacity=1-.85*k.env.water
  let changed=false
  for(let i=0;i<2;i++){
   const off=half*(i?1:-1),wheel=k.tyres[i+2]
   // Only the driven contact path deposits rubber. Coasting stays almost
   // invisible, braking and sliding build a trace over successive passes.
   const scrub=k.real?wheel.scrub:k.slip
   const alpha=speed<2||k.grass||k.onKerb||wheel.load<8?0:
    clamp(.007+.018*k.brake+.13*scrub+(k.locked?.17:0)+.065*wheel.grit,0,.30)
   const ground=wheel.ground??(y+rear*(k.pitch||track.at(k.i).grade))
   const width=(k.model?.091:.075)*clamp(1+((wheel.area||35)-35)*.003,.88,1.09)
   if(mark(x-s*off,ground+.006,z+c*off,c,s,i,alpha,width))changed=true
  }
  sampled=true
  if(changed){
   pos.needsUpdate=true;tint.needsUpdate=true
   geo.setDrawRange(0,used*6)
  }
 }
}
