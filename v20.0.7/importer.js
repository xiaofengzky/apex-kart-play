import * as T from './lib/three.module.min.js'
import {GLTFLoader} from './lib/GLTFLoader.js'
const txt=new TextDecoder()
function error(message){throw new Error(message)}
// Diffuse texture support for standard DDS blocks found in unprotected mods.
export function dds(b){
 const d=new DataView(b.buffer,b.byteOffset,b.length)
 if(b.length<128||d.getUint32(0,true)!==0x20534444)return
 const w=d.getUint32(16,true),h=d.getUint32(12,true),fmt=txt.decode(b.subarray(84,88)),sz=fmt==='DXT1'?8:16
 if(!['DXT1','DXT3','DXT5'].includes(fmt)||!w||!h||w*h>4194304||128+Math.ceil(w/4)*Math.ceil(h/4)*sz>b.length)return
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h),out=im.data
 let i=128
 const palette=new Uint8Array(16),alphas=new Uint8Array(8)
 for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4,i+=sz){
  let j=i+sz-8,c0=d.getUint16(j,true),c1=d.getUint16(j+2,true),idx=d.getUint32(j+4,true)
  for(let a=0;a<2;a++){
   let c=a?c1:c0
   palette[a*4]=((c>>11)&31)*255/31;palette[a*4+1]=((c>>5)&63)*255/63;palette[a*4+2]=(c&31)*255/31;palette[a*4+3]=255
  }
  for(let n=0;n<4;n++){
   let a=palette[n],f=palette[4+n]
   palette[8+n]=c0<=c1&&sz===8?(a+f)/2:(2*a+f)/3;palette[12+n]=c0<=c1&&sz===8?0:(a+2*f)/3
  }
  if(fmt==='DXT5'){
   alphas[0]=b[i];alphas[1]=b[i+1]
   let n=b[i]>b[i+1]?7:5;alphas[6]=0;alphas[7]=255
   for(let k=1;k<n;k++)alphas[k+1]=((n-k)*alphas[0]+k*alphas[1])/n
  }
  for(let k=0;k<16;k++){
   let u=x+(k%4),v=y+(k>>2)
   if(u>=w||v>=h)continue
   let offset=(v*w+u)*4,l=((idx>>>(k*2))&3)*4
   out[offset]=palette[l];out[offset+1]=palette[l+1];out[offset+2]=palette[l+2]
   let s=i+2+((k*3)>>3)
   out[offset+3]=sz===8?palette[l+3]:fmt==='DXT3'?((b[i+(k>>1)]>>((k%2)*4))&15)*17:alphas[((b[s]|b[s+1]<<8)>>((3*k)%8))&7]
  }
 }
 ctx.putImageData(im,0,0)
 return canvas
}
function kn5(data){
 const raw=new Uint8Array(data),dv=new DataView(data)
 if(txt.decode(raw.subarray(Math.max(0,raw.length-4096))).includes('SHADERS_PATCH_KN5ENC'))error('不支持受保护模型。请从你自己的 Blender 工程导出 GLB。')
 let pos=6,meshCount=0,verts=0,nodes=0,pixels=0
 const take=n=>{let a=pos;pos+=n;if(n<0||pos>data.byteLength)error('KN5 数据不完整');return a}
 const u=()=>dv.getUint32(take(4),true),float=()=>dv.getFloat32(take(4),true),byte=()=>dv.getUint8(take(1))
 function count(limit){let n=u();if(n>limit)error('KN5 的结构或模型规模不适合当前版本');return n}
 function str(){let n=count(65536),p=take(n);return txt.decode(raw.subarray(p,p+n))}
 let version=u()
 if(version!==5&&version!==6)error('支持 KN5 v5 和 v6 静态模型')
 if(version===6)u()
 let images=new Map(),mats=[],decoded=new Map()
 for(let i=count(4096);i;i--){
  u();let name=str().toLowerCase(),n=u(),p=take(n);images.set(name,raw.subarray(p,p+n))
 }
 for(let i=count(8192);i;i--){
  let name=str(),shader=str(),blend=byte(),alpha=byte();u()
  for(let j=count(512);j;j--){str();take(40)}
  let map=null
  for(let j=count(256);j;j--){
   let purpose=str();u();let path=str().toLowerCase()
   if(purpose.toLowerCase()!=='txdiffuse'||!images.has(path)||pixels>12582912)continue
   if(!decoded.has(path)){
    let canvas=dds(images.get(path))
    if(canvas){
     pixels+=canvas.width*canvas.height
     const t=new T.CanvasTexture(canvas);t.flipY=false;t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping
     decoded.set(path,t)
    }
   }
   map=decoded.get(path)||null
  }
  let mat=new T.MeshStandardMaterial({side:T.DoubleSide,color:map?0xffffff:/grass|tree|leaf|bush/i.test(name)?0x688049:/asphalt|road|tarmac|tyre/i.test(name)?0x51565b:0xaaa9a2,map,roughness:.83,alphaTest:alpha?.4:0,transparent:!!blend})
  mat.name=name;mats.push(mat)
 }
 function node(depth){
  if(depth>60||++nodes>18000)error('模型层级过深')
  let kind=u(),name=str(),children=count(18000),active=byte(),o
  if(kind===1){
   o=new T.Group()
   let m=new T.Matrix4().fromArray(Array.from({length:16},float))
   m.decompose(o.position,o.quaternion,o.scale)
  }else if(kind===2||kind===3){
   byte();let visible=byte();byte()
   if(kind===3)for(let k=count(1024);k;k--){str();take(64)}
   let n=count(200000);verts+=n
   if(verts>1600000)error('请先在 Blender 中减面')
   let p=new Float32Array(3*n),norm=new Float32Array(3*n),uv=new Float32Array(2*n)
   for(let v=0;v<n;v++){
    for(let j=0;j<3;j++)p[v*3+j]=float()
    for(let j=0;j<3;j++)norm[v*3+j]=float()
    uv[2*v]=float();uv[2*v+1]=float();take(kind===3?44:12)
   }
   let size=count(3600000),idx=new Uint16Array(size)
   for(let j=0;j<size;j++){idx[j]=dv.getUint16(take(2),true);if(idx[j]>=n)error('KN5 网格索引越界')}
   let mat=mats[u()]
   take(12)
   let render=true
   if(kind===2){take(16);render=byte()}
   let geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.BufferAttribute(p,3));geo.setAttribute('normal',new T.BufferAttribute(norm,3));geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.setIndex(new T.BufferAttribute(idx,1))
   o=new T.Mesh(geo,mat||new T.MeshStandardMaterial({side:T.DoubleSide}))
   o.visible=!!visible&&!!render;meshCount++
  }else error('无法识别的 KN5 节点')
  o.name=name;o.visible=o.visible&&!!active
  for(let j=0;j<children;j++)o.add(node(depth+1))
  return o
 }
 let root=node(0)
 if(!meshCount)error('模型中没有可用网格')
 // AC uses +Z forward, +X to the driver's left. Rotate into right-handed scene coordinates.
 root.rotation.y+=Math.PI
 return root
}
export async function readAsset(data){
 if(data.byteLength>94*1024*1024)error('文件过大，请先在 Blender 中减面并压缩贴图。')
 let head=txt.decode(new Uint8Array(data,0,Math.min(6,data.byteLength)))
 let root
 if(head==='sc6969')root=kn5(data)
 else if(head.startsWith('glTF')){
  const view=new DataView(data)
  let len=view.getUint32(12,true)
  const json=JSON.parse(txt.decode(new Uint8Array(data,20,len)))
  const linked=[...json.images||[],...json.buffers||[]].some(a=>a.uri&&!a.uri.startsWith('data:'))
  if(linked)error('请使用贴图内嵌的 GLB，不能加载外部文件。')
  const manager=new T.LoadingManager()
  manager.setURLModifier(url=>{if(!/^(data:|blob:)/i.test(url))error('不能加载外部文件');return url})
  root=(await new GLTFLoader(manager).parseAsync(data,'')).scene
 }else error('请选择 GLB 或开放的 KN5 文件。请先在 Blender 里将 .blend 导出为 GLB。')
 root.updateMatrixWorld(true)
 let bounds=new T.Box3(),count=0,triangles=0,waypoints=[],meshes=[],width=9
 root.traverseVisible(o=>{
  if(o.name==='KART_ROUTE'&&Number.isFinite(o.userData.kartWidth))width=Math.min(24,Math.max(3,o.userData.kartWidth))
  let m=o.name.match(/^KART_(?:PATH_)?(\d+)$/i)
  if(m)waypoints.push([+m[1],o.getWorldPosition(new T.Vector3())])
  if(!o.isMesh)return
  let geo=o.geometry,ps=geo.attributes.position
  if(!ps?.count)return
  if(!geo.attributes.normal)geo.computeVertexNormals()
  geo.computeBoundingBox();bounds.union(geo.boundingBox.clone().applyMatrix4(o.matrixWorld))
  count++;triangles+=(geo.index?.count||ps.count)/3
  for(let mat of [o.material].flat())mat.side=T.DoubleSide
  meshes.push(o)
 })
 if(!count||!Number.isFinite(bounds.max.x+bounds.max.z+bounds.min.y))error('没有找到有效的可见网格。')
 if(triangles>1250000)error('模型超过 125 万面，请先导出简化版本。')
 waypoints.sort((a,b)=>a[0]-b[0])
 let points=waypoints.map(([n,p])=>[p.x,p.z,p.y])
 let roads=meshes.filter(o=>/road|asphalt|tarmac|raceway|track_surface|赛道|路面/i.test(o.name+' '+o.material.name))
 return {root,bounds,triangles,count,meshes,roads,points,width,source:head==='sc6969'?'KN5':'GLB'}
}
export async function toGLB(asset,route){
 const {GLTFExporter}=await import('./lib/GLTFExporter.js')
 let root=asset.root
 if(route){
  // Keep the original asset intact. Save edited guides in world units at scene level.
  const model=root.clone(true)
  model.traverse(o=>{
   if(/^KART_(?:PATH_)?\d+$/i.test(o.name)||o.name==='KART_ROUTE'){
    o.name='';delete o.userData.kartWidth
   }
  })
  root=new T.Scene()
  if(model.isScene){for(const child of [...model.children])root.add(child)}
  else root.add(model)
  const guides=new T.Group()
  guides.name='KART_ROUTE';guides.userData.kartWidth=route.width
  root.add(guides)
  route.points.forEach(([x,z,y],i)=>{
   const marker=new T.Object3D()
   marker.name='KART_'+String(i+1).padStart(3,'0')
   marker.position.set(x,y||0,z)
   guides.add(marker)
  })
 }
 return new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:true,maxTextureSize:2048})
}
