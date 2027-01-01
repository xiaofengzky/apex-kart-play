// Software path for browsers with GPU acceleration turned off. Rasterizes the same
// meshes, lights, alpha masks and cockpit, with a smaller internal frame buffer.
import * as T from './lib/three.module.min.js'
const light=new T.Vector3(38,48,-32).normalize(),unit=new T.Matrix4(),color=new T.Color()
const cache=new WeakMap(),moving=new WeakMap(),tint=new T.Color()
// Moving meshes keep their vertex and triangle storage for the lifetime of
// each GLB primitive. Reproject shared vertices just once per frame.
function movingBatch(o,max,ps,m,mat){
 let mem=moving.get(o)
 if(!mem||mem.xyz.length!==ps.count*3||mem.batch.arr.length!==max/3*19){
  const batch=newChunk(mat)
  batch.arr=new Float32Array(max/3*19)
  mem={batch,xyz:new Float32Array(ps.count*3)}
  moving.set(o,mem)
 }
 mem.batch.tex=texture(mat.map)
 const v=new T.Vector3()
 for(let j=0;j<ps.count;j++)v.fromBufferAttribute(ps,j).applyMatrix4(m).toArray(mem.xyz,j*3)
 return mem
}
function texture(map){
 if(!map?.image)return null
 let info=cache.get(map)
 if(info&&info.version===map.version)return info
 let c=map.image,w=c.width,h=c.height
 if(!w||!h)return null
 if(!c.getContext||!map.flipY){let el=document.createElement('canvas');el.width=w;el.height=h;let g=el.getContext('2d');if(!map.flipY){g.translate(0,h);g.scale(1,-1)}g.drawImage(c,0,0);c=el}
 let ctx=c.getContext('2d')
 info={w,h,pixels:new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer),version:map.version}
 cache.set(map,info);return info
}
function newChunk(material){
 return {arr:[],tex:texture(material.map),alpha:material.alphaTest>0,offset:material.polygonOffset?1.0008:1,blend:material.transparent?material.opacity:1,
  x:0,z:0,rad:0,wall:false}
}
function meshToChunks(o,m,c,chunks,dynamic=false){
 let {position:ps,uv,color:cs}=o.geometry.attributes,ids=o.geometry.index?.array,mat=Array.isArray(o.material)?o.material[0]:o.material
 if(!ps||!mat)return
 let batch
 let max=ids?ids.length:ps.count
 const cv=cs
 let useLight=mat.isMeshLambertMaterial||mat.isMeshPhongMaterial||mat.isMeshStandardMaterial
 let m0=new T.Vector3(),m1=new T.Vector3(),m2=new T.Vector3()
 const mem=dynamic?movingBatch(o,max,ps,m,mat):null
 const convert=mem?(a,i)=>a.fromArray(mem.xyz,i*3):(a,i)=>a.fromBufferAttribute(ps,i).applyMatrix4(m)
 for(let j=0;j<max;j+=3){
  let a=ids?ids[j]:j,b=ids?ids[j+1]:j+1,d=ids?ids[j+2]:j+2
  convert(m0,a);convert(m1,b);convert(m2,d)
  let dx=m1.x-m0.x,dy=m1.y-m0.y,dz=m1.z-m0.z,ex=m2.x-m0.x,ey=m2.y-m0.y,ez=m2.z-m0.z
  let nx=dy*ez-dz*ey,ny=dz*ex-dx*ez,nz=dx*ey-dy*ex
  let brightness=1
  if(useLight){
   let inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1)
   brightness=.36+.12*ny*inv+.75*Math.max(0,(nx*light.x+ny*light.y+nz*light.z)*inv)
  }
  if(dynamic){
   if(!batch){batch=mem.batch;chunks.push(batch)}
  }else{
   let cx=Math.floor((m0.x+m1.x+m2.x)/75),cz=Math.floor((m0.z+m1.z+m2.z)/75)
   let id=mat.id+' '+cx+' '+cz
   if(!chunks.has(id)){
    let chunk=newChunk(mat);chunk.x=cx*25+12.5;chunk.z=cz*25+12.5;chunk.wall=o.isInstancedMesh
    chunks.set(id,chunk)
   }
   batch=chunks.get(id)
   let dist=Math.max(Math.abs(m0.x-batch.x)+Math.abs(m0.z-batch.z),Math.abs(m1.x-batch.x)+Math.abs(m1.z-batch.z),Math.abs(m2.x-batch.x)+Math.abs(m2.z-batch.z))
   batch.rad=Math.max(dist,batch.rad)
  }
  color.copy(mat.color).multiply(c)
  if(cv)color.multiply(tint.setRGB(cs.getX(a),cs.getY(a),cs.getZ(a)))
  color.multiplyScalar(brightness).convertLinearToSRGB()
  let arr=batch.arr
  if(dynamic){
   let k=j/3*19
   arr[k++]=m0.x;arr[k++]=m0.y;arr[k++]=m0.z;arr[k++]=uv?.getX(a)||0;arr[k++]=uv?.getY(a)||0
   arr[k++]=m1.x;arr[k++]=m1.y;arr[k++]=m1.z;arr[k++]=uv?.getX(b)||0;arr[k++]=uv?.getY(b)||0
   arr[k++]=m2.x;arr[k++]=m2.y;arr[k++]=m2.z;arr[k++]=uv?.getX(d)||0;arr[k++]=uv?.getY(d)||0
   arr[k++]=Math.min(color.r,1);arr[k++]=Math.min(color.g,1);arr[k++]=Math.min(color.b,1);arr[k]=mat.side===T.FrontSide?1:0
   continue
  }
  arr.push(m0.x,m0.y,m0.z,uv?.getX(a)||0,uv?.getY(a)||0,
    m1.x,m1.y,m1.z,uv?.getX(b)||0,uv?.getY(b)||0,
    m2.x,m2.y,m2.z,uv?.getX(d)||0,uv?.getY(d)||0,
    Math.min(color.r,1),Math.min(color.g,1),Math.min(color.b,1),mat.side===T.FrontSide?1:0)
 }
}
const white=new T.Color(1,1,1)
export class Software{
 constructor(canvas){this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.res=.36}
 setSize(w,h){
  let r=Math.min(1,Math.sqrt(480000/(w*h)))
  let W=Math.round(w*r),H=Math.round(h*r)
  this.W=this.canvas.width=W;this.H=this.canvas.height=H
  this.image=this.ctx.createImageData(W,H);this.buf=new Uint32Array(this.image.data.buffer)
  this.depth=new Float32Array(W*H)
 }
 prepare(scene,sky){
  let chunks=new Map();this.sky=sky.material.userData.field||texture(sky.material.map)
  scene.updateMatrixWorld()
  for(let o of scene.children){
   if(o.name==='ghost'){this.ghost=o;continue}
   if(o.name==='vehicle'){this.kart=o;continue}
   if(!o.geometry||o===sky||o.isSprite)continue
   if(o.isInstancedMesh){
    let matrix=new T.Matrix4(),c=new T.Color()
    for(let j=0;j<o.count;j++){o.getMatrixAt(j,matrix);o.getColorAt(j,c);meshToChunks(o,matrix,c,chunks)}
   }else meshToChunks(o,o.matrixWorld,white,chunks)
  }
  this.fixed=Array.from(chunks.values())
  for(let c of this.fixed)c.arr=new Float32Array(c.arr)
 }
 render(scene,camera){
  let W=this.W,H=this.H,buf=this.buf,depth=this.depth
  camera.updateMatrixWorld();this.kart.updateMatrixWorld()
  const e=camera.matrixWorldInverse.elements,x=camera.position.x,z=camera.position.z
  let f=H*.5*camera.projectionMatrix.elements[5],mx=W/2,my=H/2
  this.f=f;this.e=e
  depth.fill(0)
  const sky=this.sky,pix=sky.pixels,base=camera.rotation.y
  let cols=new Int32Array(W),lens=new Float32Array(W)
  for(let i=0;i<W;i++){
   let q=(i-mx)/f
   const a=(base-Math.atan(q))/(2*Math.PI)
   const u=sky.offset==null ? .5+a:.25-a+sky.offset
   cols[i]=Math.floor((u-Math.floor(u))*sky.w)
   lens[i]=1/Math.sqrt(1+q*q)
  }
  for(let j=0;j<H;j++){
   let q=(my-j)/f+camera.rotation.x
   if(q<-.1){buf.fill(0xffc1cdbb,W*j,W*j+W);continue}
   for(let i=0;i<W;i++){
    const v=sky.offset==null ? .908-.84*q*lens[i]:1-.63662*q*lens[i]
    let yy=Math.min(sky.h-1,Math.max(0,(sky.h*v)|0))
    buf[j*W+i]=pix[yy*sky.w+cols[i]]
   }
  }
  let all=[]
  this.kart.traverseVisible(o=>{if(o.isMesh)meshToChunks(o,o.matrixWorld,white,all,true)})
  if(this.ghost?.visible){this.ghost.updateMatrixWorld();this.ghost.traverseVisible(o=>{if(o.isMesh)meshToChunks(o,o.matrixWorld,white,all,true)})}
  const rivals=scene.getObjectByName('opponents')
  if(rivals?.visible){
   rivals.updateMatrixWorld()
   rivals.traverseVisible(o=>{if(o.isMesh)meshToChunks(o,o.matrixWorld,white,all,true)})
  }
  let visible=[]
  for(let c of this.fixed){
   let dx=c.x-x,dz=c.z-z,fw=-dx*e[2]-dz*e[10]
   if(fw< -c.rad-9||Math.abs(dx*e[0]+dz*e[8])>fw*mx/f+c.rad*2.4+18)continue
   c.dist=fw
   visible.push(c)
  }
  visible.sort((a,b)=>a.dist-b.dist)
  for(let c of [...all,...visible])if(c.blend===1)this.batch(c)
  for(let c of [...all,...visible])if(c.blend!==1)this.batch(c)
  this.ctx.putImageData(this.image,0,0)
 }
 batch(c){
  const {e,W,H,f}=this,a=c.arr
  let X=W*.5/f,Y=H*.5/f
  for(let i=0;i<a.length;i+=19){
   let p=a[i],q=a[i+1],r=a[i+2],u=a[i+5],v=a[i+6],w=a[i+7],x=a[i+10],y=a[i+11],z=a[i+12]
   let az=-(p*e[2]+q*e[6]+r*e[10]+e[14]),bz=-(u*e[2]+v*e[6]+w*e[10]+e[14]),cz=-(x*e[2]+y*e[6]+z*e[10]+e[14])
   if(az<.05&&bz<.05&&cz<.05)continue
   let ax=p*e[0]+q*e[4]+r*e[8]+e[12],bx=u*e[0]+v*e[4]+w*e[8]+e[12],cx=x*e[0]+y*e[4]+z*e[8]+e[12]
   if(ax>X*az&&bx>X*bz&&cx>X*cz||ax< -X*az&&bx< -X*bz&&cx< -X*cz)continue
   let ay=p*e[1]+q*e[5]+r*e[9]+e[13],by=u*e[1]+v*e[5]+w*e[9]+e[13],cy=x*e[1]+y*e[5]+z*e[9]+e[13]
   if(ay>Y*az&&by>Y*bz&&cy>Y*cz||ay< -Y*az&&by< -Y*bz&&cy< -Y*cz)continue
   if(az<.05||bz<.05||cz<.05){
    let vertices=[[ax,ay,az,a[i+3],a[i+4]],[bx,by,bz,a[i+8],a[i+9]],[cx,cy,cz,a[i+13],a[i+14]]],out=[]
    for(let j=0;j<3;j++){
     let cur=vertices[j],next=vertices[(j+1)%3]
     if(cur[2]>=.05)out.push(cur)
     if((cur[2]<.05)!==(next[2]<.05)){let l=(.05-cur[2])/(next[2]-cur[2]);out.push(cur.map((n,k)=>n+l*(next[k]-n)))}
    }
    for(let j=1;j<out.length-1;j++)this.tri(c,i,...out[0],...out[j],...out[j+1])
   }else this.tri(c,i,ax,ay,az,a[i+3],a[i+4],bx,by,bz,a[i+8],a[i+9],cx,cy,cz,a[i+13],a[i+14])
  }
 }
 tri(c,i,ax,ay,az,au,av,bx,by,bz,bu,bv,cx,cy,cz,cu,cv){
  let {W,H,f,buf,depth}=this,a=c.arr
  let fog=1-Math.exp(-1*((az+bz+cz)*.00098)**2)
  az=1/az;bz=1/bz;cz=1/cz
  ax=W*.5+ax*f*az;ay=H*.5-ay*f*az;bx=W*.5+bx*f*bz;by=H*.5-by*f*bz;cx=W*.5+cx*f*cz;cy=H*.5-cy*f*cz
  let dx=bx-ax,dy=by-ay,ex=cx-ax,ey=cy-ay,area=dx*ey-dy*ex
  if((a[i+18]&&area>0)||Math.abs(area)<.15)return
  let x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(W-1,Math.floor(Math.max(ax,bx,cx)))
  let y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(H-1,Math.floor(Math.max(ay,by,cy)))
  if(x1<x0||y1<y0)return
  let r=a[i+15]*(1-fog),g=a[i+16]*(1-fog),b=a[i+17]*(1-fog),tx=c.tex
  let rx=ey/area,ry=-ex/area,sx=-dy/area,sy=dx/area
  let alpha=c.blend,adj=c.offset
  au*=az;av*=az;bu*=bz;bv*=bz;cu*=cz;cv*=cz
  for(let y=y0;y<=y1;y++){
   let l=(x0-ax)*rx+(y-ay)*ry,m=(x0-ax)*sx+(y-ay)*sy
   for(let x=x0;x<=x1;x++,l+=rx,m+=sx){
    if(l<-.00001||m<-.00001||l+m>1.00001)continue
    let n=1-l-m,d=az*n+bz*l+cz*m,j=y*W+x
    if(depth[j]>d*adj)continue
    let base=0xffffffff
    if(tx){
     let u=(au*n+bu*l+cu*m)/d,v=-(av*n+bv*l+cv*m)/d
     let ix=((u-Math.floor(u))*tx.w)|0,iy=((v-Math.floor(v))*tx.h)|0
     base=tx.pixels[iy*tx.w+ix]
     if(c.alpha&&(base>>>24)<110)continue
    }
    let R=(base&255)*r+fog*211,G=((base>>>8)&255)*g+fog*219,B=((base>>>16)&255)*b+fog*225
    if(alpha<1){let prev=buf[j];R=R*alpha+(prev&255)*(1-alpha);G=G*alpha+((prev>>>8)&255)*(1-alpha);B=B*alpha+((prev>>>16)&255)*(1-alpha)}
    else depth[j]=d*adj
    buf[j]=0xff000000|((B|0)<<16)|((G|0)<<8)|(R|0)
   }
  }
 }
 dispose(){this.fixed=[]}
}
