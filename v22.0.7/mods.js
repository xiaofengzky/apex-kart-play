import {isHikcRig} from './kart-rig.js'
import {readAsset,toGLB} from './importer.js'
import {buildTrack,clamp} from './track.js'
import * as T from './lib/three.module.min.js'
function triangles(list,fn){
 let a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
 for(let mesh of list){
  let g=mesh.geometry,p=g.attributes.position,idx=g.index
  let get=(v,k)=>v.fromBufferAttribute(p,idx?idx.getX(k):k).applyMatrix4(mesh.matrixWorld)
  for(let i=0,n=idx?.count||p.count;i+2<n;i+=3)fn(get(a,i),get(b,i+1),get(c,i+2),mesh)
 }
}
export function makeFloor(asset){
 // Bucket visible road faces by horizontal position. Choose the closest layer to the guide point.
 const grid=new Map(),side=7,large=[]
 triangles(asset.roads.length?asset.roads:asset.meshes,(a,b,c)=>{
  let dx=b.x-a.x,dz=b.z-a.z,ex=c.x-a.x,ez=c.z-a.z,D=dx*ez-dz*ex
  if(Math.abs(D)<.0001)return
  let x=Math.floor(Math.min(a.x,b.x,c.x)/side),X=Math.floor(Math.max(a.x,b.x,c.x)/side)
  let z=Math.floor(Math.min(a.z,b.z,c.z)/side),Z=Math.floor(Math.max(a.z,b.z,c.z)/side)
  let tri=[a.x,a.z,a.y,ez/D,-ex/D,-dz/D,dx/D,b.y-a.y,c.y-a.y]
  if((X-x+1)*(Z-z+1)>96){large.push(tri);return}
  for(let u=x;u<=X;u++)for(let v=z;v<=Z;v++){
   let key=u*1e5+v
   if(!grid.has(key))grid.set(key,[])
   grid.get(key).push(tri)
  }
 })
 return (x,z,base)=>{
  let bucket=grid.get(Math.floor(x/side)*1e5+Math.floor(z/side))
  let y=base,d=Infinity
  for(let data of [bucket,large])if(data)for(let a of data){
   let dx=x-a[0],dz=z-a[1],p=dx*a[3]+dz*a[4],q=dx*a[5]+dz*a[6]
   if(p<-.0001||q<-.0001||p+q>1.0001)continue
   let Y=a[2]+a[7]*p+a[8]*q
   if(Math.abs(Y-base)<d){y=Y;d=Math.abs(Y-base)}
  }
  return y+.017
 }
}
export function asTrack(asset,points,width,name){
 if(points.length<6)throw Error('请按行驶方向沿路面中心点选至少 6 个点，终点会自动闭合。')
 if(points.length>4000)throw Error('请将中心线精简至 4000 个路点以内。')
 const clean=[]
 for(let p of points)if(!clean.length||Math.hypot(p[0]-clean.at(-1)[0],p[1]-clean.at(-1)[1])>.15)clean.push(p)
 if(Math.hypot(clean[0][0]-clean.at(-1)[0],clean[0][1]-clean.at(-1)[1])<.15)clean.pop()
 if(clean.length<6)throw Error('请至少设置 6 个不同的路点。')
 points=clean
 let floor=makeFloor(asset)
 let code=JSON.stringify([name,points,width]).split('').reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,5381)
 let track=buildTrack(2,{points,width,name,code:'local'+code,root:asset.root,floor})
 if(track.pts.some(p=>!Number.isFinite(p.y)||Math.abs(p.grade)>.55))throw Error('路线存在高度突变，请检查中心点和路面命名。')
 // Only the sampled path is needed at runtime.
 track.user.floor=null
 return track
}
function boundsFor(a,roads){
 if(!roads||!a.roads.length)return a.bounds
 let b=new T.Box3()
 for(let mesh of a.roads)b.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld))
 return b
}
export function modPanel({panel,applyTrack,applyCar,hasCar,clear,active,close}){
 panel.innerHTML=`<div class="rowbuttons"><label class="filepick">选择模型<input accept=".glb,.kn5,model/gltf-binary,application/octet-stream" type="file" hidden></label><button hidden id="personalCar">HIKC 125</button><button id="sample">试用示例</button><button hidden id="removeCar">卸下车模</button><button id="removeMod">全部卸下</button><span id="modInfo"></span></div>
 <div class="modbox" hidden>
 <div class="plan"><canvas width="960" height="510" id="plan"></canvas></div>
 <div class="modCtrl"><select id="kind" aria-label="模型用途"><option value="track">作为赛道</option><option value="car">作为车尾视角车模</option><option value="rig" hidden disabled>HIKC 125 · 双视角</option></select>
 <div id="roadConfig"><label>路宽 <input type="number" min="3" max="24" step="0.1" inputmode="decimal" value="9" id="roadWidth"> 米</label><div class="rowbuttons"><button id="undo">撤销</button><button id="clearPoints">清空</button><button id="reverse">反向</button></div><div id="nodes"></div></div>
 <div id="carConfig" hidden><label>旋转车头 <select id="turn"><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label></div>
 <button id="install" class="wide">应用模型</button><button id="convert">导出 GLB</button></div></div>
 <p id="helpMod" class="note"></p><p class="note" id="modFeedback"></p>`
 const $=id=>panel.querySelector('#'+id),box=panel.querySelector('.modbox')
 const info=$('modInfo'),plan=$('plan'),c=plan.getContext('2d'),select=$('kind'),msg=$('modFeedback')
 const base=document.createElement('canvas');base.width=plan.width;base.height=plan.height
 let asset,name,pts=[],xy,xyz,revision=0
 info.textContent=active||'可读入自制 GLB 或未加密 KN5'
 $('removeMod').disabled=!active
 $('removeCar').hidden=!hasCar
 $('removeCar').onclick=()=>{applyCar(null);close()}
 const practice=document.querySelector('meta[name="apex-personal"]')?.content==='HIKC-125'
 $('personalCar').hidden=!practice
 if(practice)$('personalCar').onclick=()=>load('HIKC-125.glb',async()=>{
  const r=await fetch('./HIKC-125.glb')
  if(!r.ok)throw Error('请检查私人预览目录内的 HIKC-125.glb。')
  return r.arrayBuffer()
 })
 $('helpMod').textContent='文件仅在本机读取，刷新后需重新选择。可先试用 Blender 制作的 190 米椭圆赛道。自己的模型建议导出为内嵌贴图的 GLB，单位为米。支持部分 KN5 v5/v6 静态网格和 DXT 贴图，不执行脚本或读取加密内容。'
 $('removeMod').onclick=()=>{clear();close()}
 function draw(){
  c.drawImage(base,0,0)
  if(select.value!=='track')return
  c.strokeStyle='#75bcff';c.lineWidth=4;c.beginPath()
  pts.forEach(p=>c.lineTo(...xy(...p)));c.stroke()
  if(pts.length>2){c.setLineDash([8,9]);c.lineTo(...xy(...pts[0]));c.stroke();c.setLineDash([])}
  pts.forEach((p,i)=>{c.beginPath();c.arc(...xy(...p),i?6:10,0,Math.PI*2);c.fillStyle=i?'#75bcff':'#ff9641';c.fill()})
  if(pts.length>1){
   const [x,z]=pts[0], [nx,nz]=pts[1]
   c.save();c.translate(...xy(x,z));c.rotate(Math.atan2(nz-z,nx-x))
   c.lineWidth=5;c.strokeStyle='#131a1f';c.fillStyle='#ff982f'
   c.beginPath();c.moveTo(29,0);c.lineTo(-15,-16);c.lineTo(-8,0);c.lineTo(-15,16)
   c.closePath();c.stroke();c.fill();c.restore()
  }
  $('nodes').textContent=pts.length+(pts.length<6?' 个路点 · 至少需要 6 个':' 个路点 · 橙色标记起跑方向')
  $('undo').disabled=$('clearPoints').disabled=!pts.length
  $('reverse').disabled=pts.length<3
 }
 function map(){
  let road=select.value==='track'
  $('roadConfig').hidden=!road;$('carConfig').hidden=select.value!=='car'
  const bb=boundsFor(asset,road),size=bb.getSize(new T.Vector3()),center=bb.getCenter(new T.Vector3())
  let q=base.getContext('2d'),scale=Math.min(913/Math.max(.001,size.x),468/Math.max(.001,size.z))
  q.fillStyle='#0b1016';q.fillRect(0,0,960,510)
  xy=(x,z)=>[480+(x-center.x)*scale,255+(z-center.z)*scale]
  xyz=(u,v)=>[(u-480)/scale+center.x,(v-255)/scale+center.z,center.y]
  for(let group of [asset.meshes,road?asset.roads:[]]){
   q.fillStyle=group===asset.roads?'#a1b7c2':'#485762'
   let n=0;q.beginPath()
   triangles(group,(a,b,c)=>{
    q.moveTo(...xy(a.x,a.z));q.lineTo(...xy(b.x,b.z));q.lineTo(...xy(c.x,c.z));q.closePath()
    if(++n%900===0){q.fill('nonzero');q.beginPath()}
   })
   q.fill('nonzero')
  }
  $('helpMod').textContent=road?'俯视图中沿道路中心按行驶方向依次点选，弯中多放几个点。也可在 Blender 中按顺序放置 KART_001、KART_002 等空物体自动取线。碰撞边界按路宽估算。导出 GLB 可保存路点和路宽。':'仅替换跟车视角的外观，车头默认朝图上方。驾驶舱和物理沿用所选车型。车模按卡丁车尺寸统一缩放。'
  if(select.value==='rig')$('helpMod').textContent='孝感 HIKC · 个人练习车模。应用后选中 125 cc 竞技车，座舱和追车视角同步更换。驾驶物理及圈速分组不变。'
  draw()
 }
 const picker=panel.querySelector('input[type=file]')
 picker.onchange=e=>{
  const file=e.target.files[0];if(!file)return
  e.target.value=''
  load(file.name,()=>{
   if(file.size>94*1024*1024)throw Error('请先将模型压缩至 94 MB 以内。')
   return file.arrayBuffer()
  })
 }
 $('sample').onclick=()=>load('椭圆练习场.glb',async()=>{
  const r=await fetch('./oval.glb')
  if(!r.ok)throw Error('示例暂时无法载入，请刷新重试。')
  return r.arrayBuffer()
 })
 const roadWidth=()=>clamp(Number($('roadWidth').value)||9,3,24)
 async function load(filename,bytes){
  const request=++revision
  info.textContent='正在解析模型…';box.hidden=true;msg.textContent=''
  try{
   const result=await readAsset(await bytes())
   if(request!==revision||!panel.contains(box))return
   const rigged=isHikcRig(result)
   const option=select.querySelector('[value=rig]')
   option.hidden=option.disabled=!rigged
   asset=result;name=filename.replace(/\.(glb|kn5)$/i,'').slice(0,42)||'自定义模型'
   let size=asset.bounds.getSize(new T.Vector3())
   pts=asset.points.slice()
   $('roadWidth').value=asset.width
   $('turn').value=0
   info.textContent=asset.source+' · '+asset.count+' 个网格 · '+Math.round(asset.triangles).toLocaleString()+' 面'
   select.value=rigged?'rig':pts.length>=6||Math.max(size.x,size.z)>12?'track':'car'
   box.hidden=false;map()
   if(asset.triangles>250000)msg.textContent='面数较高，建议先减面再上赛道。'
  }catch(e){
   if(request!==revision||!panel.contains(box))return
   info.textContent='无法打开';msg.textContent=e.message;box.hidden=true
  }
 }
 select.onchange=map
 plan.onclick=e=>{
  if(!asset||select.value!=='track')return
  let b=plan.getBoundingClientRect(),p=xyz((e.clientX-b.left)*960/b.width,(e.clientY-b.top)*510/b.height)
  if(pts.length>=4000){msg.textContent='最多可设置 4000 个路点。';return}
  if(pts.length&&Math.hypot(pts.at(-1)[0]-p[0],pts.at(-1)[1]-p[1])<.8)return
  pts.push(p);draw()
 }
 $('undo').onclick=()=>{pts.pop();draw()}
 $('clearPoints').onclick=()=>{pts=[];draw()}
 $('reverse').onclick=()=>{pts=pts.length?[pts[0],...pts.slice(1).reverse()]:[];draw()}
 $('install').onclick=()=>{
  try{
   if(select.value==='track'){
    if(asset.triangles>600000)throw Error('行驶模式请先将赛道减至 60 万面内。')
    applyTrack(asTrack(asset,pts,roadWidth(),name))
   }else if(select.value==='rig'&&isHikcRig(asset)){
    applyCar({root:asset.root,rigged:true,name:'HIKC 125',triangles:asset.triangles})
   }else{
    if(asset.triangles>160000)throw Error('请将车模减至 16 万面内。')
    applyCar({root:asset.root,rotation:Number($('turn').value),name,triangles:asset.triangles})
   }
   close()
  }catch(e){msg.textContent=e.message;msg.scrollIntoView({block:'nearest'})}
 }
 $('convert').onclick=async()=>{
  const button=$('convert'),request=revision
  button.disabled=true
  try{
   const route=select.value==='track'?{points:pts.slice(),width:roadWidth()}:null
   const data=await toGLB(asset,route)
   if(request!==revision||!panel.contains(box))return
   let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}));a.download=name+'-kart.glb';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000)
   msg.textContent=route?'已生成 GLB，包含 '+route.points.length+' 个路点和设定路宽。':'已生成 GLB。'
  }catch(e){msg.textContent='无法导出 · '+e.message}
  finally{button.disabled=false}
 }
}
