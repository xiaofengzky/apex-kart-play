// Dimensions in metres. +Z points into the work bays, -Z leads to pit lane.
import {routes} from './tracks/routes.js'
import * as T from './lib/three.module.min.js'

const PI=Math.PI, steel=0x525b63, graphite=0x24292e, rubber=0x14181b, silver=0xa9b0b2, red=0xba3022, yellow=0xf3b639
const V=T.Vector3
function canvasMap(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h
 paint(c.getContext('2d'),w,h)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 return map
}
function mesh(group,g,m,x,y,z){
 const o=new T.Mesh(g,m)
 o.position.set(x,y,z);group.add(o);return o
}
function face(group,map,x,y,z,w,h,angle=PI,lit=true){
 const m=lit?new T.MeshStandardMaterial({map,roughness:.56}):new T.MeshBasicMaterial({map})
 const o=mesh(group,new T.PlaneGeometry(w,h),m,x,y,z)
 o.rotation.y=angle;o.receiveShadow=true
 return o
}

// Repeated structural elements share geometry and draw calls within each wall.
function batch(root){
 const sets=new Map(),tmp=new T.Object3D(),up=new V(0,1,0)
 function put(type,color,x,y,z,w,h,d,rotation){
  const key=type+':'+(color.isMaterial?color.uuid:'solid')
  if(!sets.has(key))sets.set(key,{type,material:color.isMaterial?color:null,items:[]})
  tmp.position.set(x,y,z);tmp.scale.set(w,h,d)
  if(rotation?.isQuaternion)tmp.quaternion.copy(rotation)
  else tmp.rotation.set(...(rotation||[0,0,0]))
  tmp.updateMatrix()
  sets.get(key).items.push([tmp.matrix.clone(),color])
 }
 const box=(...args)=>put('box',...args)
 function pipe(col,x,y,z,a,b,c,r){
  const dir=new V(a-x,b-y,c-z),length=dir.length()
  put('pipe',col,(x+a)/2,(y+b)/2,(z+c)/2,r,length,r,new T.Quaternion().setFromUnitVectors(up,dir.normalize()))
 }
 function end(){
  for(const {type,material,items} of sets.values()){
   const g=type==='box'?new T.BoxGeometry():new T.CylinderGeometry(1,1,1,20)
   const m=material||new T.MeshStandardMaterial({roughness:.51,metalness:.28})
   const o=new T.InstancedMesh(g,m,items.length)
   items.forEach(([matrix,c],i)=>{o.setMatrixAt(i,matrix);if(!material)o.setColorAt(i,new T.Color(c))})
   o.receiveShadow=!m.isMeshBasicMaterial
   o.castShadow=o.receiveShadow&&root.name!=='roof'
   root.add(o)
  }
 }
 return {box,pipe,end}
}

function floor(scene,tex,centres){
 // Paint scuffs and shadows into the base colour, leaving the scanned normal
 // and roughness detail tiled at full resolution near the camera.
 const size=16
 const resolution=window.apexAppleTouch?1024:2048
 const map=canvasMap(resolution,resolution,(c,w,h)=>{
  c.fillStyle='#83898b';c.fillRect(0,0,w,h)
  c.save();c.globalCompositeOperation='luminosity'
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)c.drawImage(tex.garage_floor.image,i*w/4,j*h/4,w/4,h/4)
  c.restore()
  c.translate(w/2,h/2);c.scale(w/size,h/size)
  function streak(x,z,r,d,alpha,rot=0){
   c.save();c.translate(x,z);c.rotate(rot);c.scale(r,d)
   const g=c.createRadialGradient(0,0,0,0,0,1)
   g.addColorStop(0,'rgba(9,13,16,'+alpha+')');g.addColorStop(1,'rgba(9,13,16,0)')
   c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
  }
  for(let i=-8;i<=8;i+=2){
   c.fillStyle='#454846aa';c.fillRect(i+.47,-8,.012,16);c.fillRect(-8,i+.68,16,.012)
   c.fillStyle='#e6e5de55';c.fillRect(i+.482,-8,.008,16);c.fillRect(-8,i+.692,16,.008)
  }
  c.fillStyle='#e2b141'
  c.fillRect(-5.9,-1.48,11.8,.06)
  c.fillRect(-5.9,-1.6,11.8,.018)
  for(const x of centres){
   for(const s of [-1,1]){
    c.fillStyle='#e7e5dabc';c.fillRect(x+1.10*s,-1.42,.035,2.92)
    c.fillRect(x+1.10*s-(s>0?.28:0),1.46,.3,.04)
    streak(x+s*.36,-.61,.065,1.33,.27,-.04)
    streak(x+s*.38,-1.81,.05,1.5,.18,.065)
   }
   streak(x,2.58,2.1,.71,.85)
   streak(x,2.25,1.77,.47,.97)
   streak(x,0,1.25,1.46,.82)
   streak(x,.08,.77,1.16,.49)
   for(const s of [-1,1])for(const t of [-1,1])streak(x+s*.352,t>0?.44:-.42,.12,.18,.95)
  }
  for(let i=0;i<5;i++)streak((i-2)*2.35,2.69,.3,.8,.84)
  streak(0,2.85,15,.54,.97);streak(-6.18,0,.32,9,.8);streak(6.18,0,.7,10,.9)
  let seed=529
  const rng=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  for(let i=0;i<13000;i++){
   const x=rng()*12-6,z=rng()*8-5
   c.fillStyle=rng()<.7?'#27292b38':'#cecbc433'
   c.fillRect(x,z,rng()*.031,rng()*.013)
  }
  for(let i=0;i<80;i++)streak(rng()*12-6,rng()*6-4,rng()*.065,.1+rng()*.58,.13,rng()*PI)
  // Pool of warm light through the side shutter.
  c.beginPath();c.moveTo(-6.2,-3.5);c.lineTo(-.1,-1.82);c.lineTo(-.1,1.84);c.lineTo(-6.2,.16);c.closePath()
  const g=c.createLinearGradient(-6,0,0,0);g.addColorStop(0,'#fff4d798');g.addColorStop(1,'#ffedbc0a')
  c.fillStyle=g;c.fill()
 })
 tex.garage_floor.dispose()
 for(const t of [tex.nor_gl,tex.rough]){
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(5,5);t.anisotropy=4
 }
 const mat=new T.MeshStandardMaterial({map,normalMap:tex.nor_gl,normalScale:new T.Vector2(.43,.43),roughnessMap:tex.rough,roughness:.68,metalness:.07})
 const o=mesh(scene,new T.PlaneGeometry(size,size),mat,0,0,0);o.rotation.x=-PI/2;o.receiveShadow=true
}

function board(i){
 return canvasMap(1024,256,(c,w,h)=>{
  c.fillStyle='#191f22';c.fillRect(0,0,w,h)
  c.fillStyle='#398cff';c.fillRect(0,0,14,h)
  c.font='italic 900 198px Arial';c.fillText('0'+(i+1),48,199)
  c.fillStyle='#687178';c.fillRect(323,48,3,160)
  c.fillStyle='#f7f9fa';c.font='italic 900 98px Arial';c.fillText(['270   RENTAL','4T   SPORT','125   DIRECT','KZ    SHIFTER'][i],374,127,590)
  c.font='bold 38px Arial';c.fillStyle='#b9c1c5';c.fillText('A P E X    /    R A C I N G',382,195,575)
 })
}
function workbay(root,b,x,i,led){
 const {box,pipe}=b
 const paint=[0x3c474f,0xa4251a,0x284665,0x313b3f][i]
 box(graphite,x,2.30,2.67,2.23,.56,.18)
 face(root,board(i),x,2.30,2.569,2.16,.52)
 box(steel,x,1.985,2.515,2.15,.075,.40)
 box(led,x,1.932,2.34,1.93,.026,.052)
 // Tool chest on levelling feet, brushed handles and a laminated worktop.
 box(rubber,x,.411,2.503,1.89,.762,.555)
 for(let j=0;j<3;j++){
  const xx=x+(j-1)*.62
  for(let k=0;k<5;k++){
   const y=[.18,.366,.514,.638,.739][k],h=[.205,.14,.124,.098,.08][k]
   box(paint,xx,y,2.216,.602,h,.043)
   box(0x171b1d,xx,y+h*.29,2.19,.564,.028,.028)
   box(silver,xx,y+h*.29+.01,2.171,.562,.01,.024)
  }
 }
 box(0x86613e,x,.835,2.47,1.96,.067,.67)
 box(steel,x,.818,2.13,1.97,.027,.02)
 // Dense perforations, grime and under-shelf light falloff baked into the panel.
 const peg=canvasMap(768,384,(c,w,h)=>{
  const g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#effaff');g.addColorStop(.14,'#899ba6');g.addColorStop(.50,'#495b66');g.addColorStop(1,'#1d2830')
  c.fillStyle=g;c.fillRect(0,0,w,h)
  c.fillStyle='#12171c'
  for(let a=6;a<w;a+=10)for(let b=5;b<h;b+=10){c.beginPath();c.arc(a,b,1.6,0,2*PI);c.fill()}
 })
 face(root,peg,x,1.405,2.681,2.09,1.04,PI,false)
 for(let j=0;j<9;j++){
  const xx=x+(i%2?-.91:.22)+j*.078, y=1.683, len=.31-.019*j
  pipe(silver,xx,y,2.642,xx,y-len,2.642,.011)
  pipe(steel,xx,y,2.667,xx,y,2.614,.026-j*.001)
  pipe(graphite,xx,y,2.616,xx,y,2.610,.014-j*.0006)
  pipe(silver,xx,y-len,2.657,xx,y-len,2.629,.024-j*.001)
 }
 // Coiled air line, brass quick-connect and colour-coded sockets.
 const hoseX=x+(i%2?.57:-.56)
 if(i===0||i===3){
  const line=canvasMap(512,384,(c,w,h)=>{
   c.fillStyle='#121b20';c.fillRect(0,0,w,h)
   c.fillStyle='#8dcaff';c.font='italic bold 24px Arial';c.fillText(i?'HIKC    /    1 225 M':'HANKA    /    744 M',24,44)
   const pts=routes[i?'hikc':'blue'].points
   const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1])
   const x=Math.min(...xs),z=Math.min(...zs),dx=Math.max(...xs)-x,dz=Math.max(...zs)-z
   const scale=Math.min(442/dx,278/dz)
   c.beginPath();pts.forEach(p=>c.lineTo(256+(p[0]-x-dx/2)*scale,210+(p[1]-z-dz/2)*scale))
   c.closePath();c.strokeStyle='#f6f9f9';c.lineWidth=7;c.stroke()
  })
  box(steel,hoseX,1.45,2.63,.87,.66,.07)
  face(root,line,hoseX,1.45,2.587,.824,.618,PI,false)
 }else{
  for(let j=0;j<5;j++){
   const hose=mesh(root,new T.TorusGeometry(.186+j*.007,.010,6,42),
    new T.MeshStandardMaterial({color:i%2?0xd56615:0x137da1,roughness:.53}),hoseX,1.44,2.61-j*.016)
   hose.scale.y=1.21
  }
  pipe(steel,hoseX,1.67,2.68,hoseX,1.67,2.51,.024)
  pipe(rubber,hoseX+.185,1.44,2.54,hoseX+.185,1.06,2.54,.012)
  pipe(0xb38e43,hoseX+.185,1.06,2.54,hoseX+.185,.992,2.54,.017)
 }
 for(let j=0;j<4;j++){
  const xx=x+(i%2?.15:-.17)+j*.06
  pipe(silver,xx,1.37,2.61,xx,1.62,2.61,.006)
  pipe(j%2?red:rubber,xx,1.62,2.61,xx,1.73,2.61,.017)
 }
 for(let j=0;j<3+i%2;j++){
  const xx=x+(i%2?-.86:.84)+(i%2?1:-1)*.106*j,h=.158+(j%3)*.042
  pipe(silver,xx,.866,2.36,xx,.866+h,2.36,.04)
  pipe([red,0x223345,yellow][j%3],xx,.889,2.36,xx,.843+h,2.36,.041)
  pipe(graphite,xx,.866+h,2.36,xx,.912+h,2.36,.037)
 }
 if(i===1||i===3){
  for(let j=0;j<(i===1?3:2);j++){
   const a=x+.32*(j-1),col=j%2?0x236692:0xd84424
   box(col,a,.94,2.43,.304,.14,.236)
   box(0xceced2,a,.952,2.305,.129,.05,.008)
   box(0x1e2326,a,.96,2.30,.095,.016,.005)
  }
  return
 }
 box(0x191e24,x,.909,2.385,.48,.081,.245)
 box(silver,x,.91,2.259,.473,.005,.012)
 for(const s of [-1,1])box(0xc09461,x+s*.13,.908,2.25,.034,.046,.018)
}


function shutter(b,x,width,opening){
 // Local coordinates: looking out along -Z.
 const {box,pipe}=b
 for(const s of [-1,1]){
  const a=x+s*width/2
  box(graphite,a,1.97,0,.16,3.94,.22)
  box(silver,a,1.96,.114,.046,3.92,.02)
  pipe(yellow,a,.06,.36,a,.81,.36,.069)
  for(const h of [.33,.60])pipe(graphite,a,h,.36,a,h+.091,.36,.071)
  box(steel,a,.03,.36,.22,.06,.22)
 }
 for(let y=opening;y<4.25;y+=.105){
  box(steel,x,y,0,width,.104,.035)
  box(silver,x,y-.05,.027,width,.008,.024)
 }
 box(graphite,x,opening-.042,.04,width,.09,.1)
 box(yellow,x,opening-.049,.096,width,.033,.012)
 pipe(steel,x-width*.5,3.97,.25,x+width*.5,3.97,.25,.18)
}
function rack(b,x,z){
 const {box,pipe}=b
 for(const s of [-1,1])for(const t of [-1,1])box(steel,x+.61*s,1,z+t*.21,.048,2,.048)
 for(let j=0;j<4;j++){
  const y=.129+j*.485
  for(const t of [-1,1])box(silver,x,y,z+t*.153,1.26,.044,.039)
  for(let i=0;i<6;i++){
   if(j===3&&i>3)continue
   const a=x+(i-2.5)*.192
   pipe(rubber,a-.089,y+.125,z,a+.089,y+.125,z,.155)
   pipe(0x080a0c,a-.091,y+.125,z,a+.091,y+.125,z,.124)
   pipe(steel,a-.092,y+.125,z,a+.092,y+.125,z,.072)
   if((i+j)%3===0)box(0xd7d0ad,a,y+.135,z-.155,.053,.038,.004)
  }
 }
}

export async function buildWorkshop(scene,centres,signal){
 const names=['garage_floor','nor_gl','rough','concrete_wall_004','kart_club']
 const mobile=window.apexAppleTouch||Math.max(innerWidth,innerHeight)<=1024
 const tex={}
 await Promise.all(names.map(async name=>{
  const file=name==='kart_club'&&mobile?'kart_club_mobile':name
  const img=new Image()
  const cancel=()=>{img.removeAttribute('src')}
  signal?.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(cancel,8000)
  try{
   img.src=new URL('./garage/'+file+'.webp',import.meta.url).href
   await img.decode()
   tex[name]=new T.Texture(img);tex[name].needsUpdate=true
  }catch{
   tex[name]=canvasMap(8,8,c=>{c.fillStyle=name==='nor_gl'?'#8080ff':'#83898e';c.fillRect(0,0,8,8)})
  }finally{
   clearTimeout(timer)
   signal?.removeEventListener('abort',cancel)
  }
 }))
 if(signal?.aborted){
  Object.values(tex).forEach(t=>t.dispose())
  throw new DOMException('Cancelled','AbortError')
 }
 floor(scene,tex,centres)
 // Equirectangular circuit beyond the open pit shutters.
 const pano=tex.kart_club;pano.colorSpace=T.SRGBColorSpace
 const outside=mesh(scene,new T.SphereGeometry(48,64,32),new T.MeshBasicMaterial({map:pano,side:T.BackSide,fog:false,color:new T.Color(1.18,1.21,1.22)}),0,3.86,0)
 outside.rotation.y=PI*.91
 const brick=tex.concrete_wall_004
 brick.colorSpace=T.SRGBColorSpace;brick.wrapS=brick.wrapT=T.RepeatWrapping;brick.repeat.set(7,2.4);brick.anisotropy=4
 const wall=new T.MeshStandardMaterial({map:brick,color:0xe4e9ef,roughness:.86})
 const led=new T.MeshBasicMaterial({color:new T.Color(4.2,4.8,5.4),toneMapped:false})
 const part=(x,y,z,angle=0)=>{
  const g=new T.Group();g.position.set(x,y,z);g.rotation.y=angle;scene.add(g);return g
 }
 const back=part(0,0,0),front=part(0,0,-6.4),left=part(6.2,0,-1.8,-PI/2),right=part(-6.2,0,-1.8,PI/2),roof=part(0,0,0)
 roof.name='roof'
 const b=batch(back),{box,pipe}=b
 box(wall,0,2.16,2.94,12.6,4.32,.18)
 box(0x32393f,0,.552,2.818,12.6,1.10,.08)
 box(0x2a78ca,0,1.117,2.802,12.6,.044,.115)
 box(graphite,0,.068,2.754,12.6,.136,.16)
 for(let i=0;i<5;i++){
  const x=centres[0]+(centres[0]-centres[1])*(.5-i)
  box(graphite,x,2.15,2.686,.142,4.3,.28)
  box(steel,x,2.15,2.52,.188,4.3,.036)
  box(0x242c30,x,.33,2.463,.205,.66,.13)
  for(let j=0;j<4;j++)box(yellow,x,.105+.137*j,2.392,.168,.055,.01,[0,0,-.29])
  for(const y of [.742,1.94,2.64,3.31]){
   box(graphite,x,y,2.496,.166,.178,.018)
   for(const s of [-1,1])pipe(silver,x+s*.049,y,2.49,x+s*.049,y,2.47,.014)
  }
 }
 for(let j=0;j<4;j++)pipe(j===0?red:steel,-6.17,2.785+j*.108,2.55,6.17,2.785+j*.108,2.55,j===0?.045:.027)
 for(let j=-5;j<=5;j++)box(silver,j,2.947,2.492,.032,.46,.032)
 centres.forEach((x,i)=>workbay(back,b,x,i,led))
 rack(b,5.47,2.38);rack(b,-5.47,2.38)

 // Recessed pit-lane drain across the door thresholds.
 box(graphite,0,.002,-5.48,12.26,.003,.19)
 for(let i=0;i<244;i++)box(steel,-6.075+i*.05,.005,-5.48,.023,.004,.168)
 b.end()
 const f=batch(front)
 for(const x of [-3.04,3.04])shutter(f,x,5.64,x<0?2.07:2.62)
 for(const x of [-6,0,6])f.box(wall,x,2.15,0,.49,4.3,.18)
 f.end()
 const r=batch(right);shutter(r,0,3.8,2.30)
 for(const x of [-3.29,3.29]){
  r.box(wall,x,2.16,0,2.75,4.32,.16)
  r.box(graphite,x,.61,.088,2.75,1.22,.05)
  r.box(yellow,x,1.22,.115,2.75,.036,.01)
 }
 r.end()
 const l=batch(left);l.box(wall,0,2.15,0,9.4,4.3,.18)
 l.box(graphite,0,.59,.102,9.4,1.18,.084)
 for(const x of [-3.6,-2.65,-1.7,-.75,.2,1.15,2.1,3.05]){
  l.box(steel,x,1,.38,.932,2,.54)
  for(let j=0;j<2;j++){
   l.box(0x30383e,x+j*.46-.23,1,.66,.446,1.93,.036)
   l.box(silver,x+j*.46-.37,1,.692,.026,.132,.03)
   for(let k=0;k<5;k++)l.box(graphite,x+j*.46-.23,1.68+k*.036,.683,.29,.014,.008)
  }
 }
 l.end()
 const top=batch(roof)
 top.box(0x343b40,0,4.32,-1.8,12.6,.15,9.4)
 for(let x=-6;x<6.1;x+=.24)top.box(steel,x,4.225,-1.8,.048,.06,9.3)
 for(const z of [-5.95,-3.68,-1.41,.86,2.65]){
  top.box(graphite,0,4.01,z,12.5,.37,.074)
  top.box(steel,0,3.82,z,12.5,.039,.24)
  for(const x of centres){
   top.box(graphite,x,3.63,z,1.91,.097,.272)
   for(const s of [-1,1]){
    top.box(led,x,3.576,z+s*.064,1.82,.02,.041)
    top.pipe(silver,x+s*.74,3.66,z,x+s*.74,3.9,z,.01)
   }
  }
 }
 for(const x of [-5.41,5.41]){
  top.pipe(silver,x,3.52,-6.34,x,3.52,2.73,.206)
  for(let z=-6;z<=2.6;z+=.86)top.pipe(steel,x,3.52,z,x,3.52,z+.04,.212)
 }
 top.end()
 // Cut away only the walls between an orbiting camera and its subject.
 return p=>{
  back.visible=p.z<2.37;front.visible=p.z>-5.94
  left.visible=p.x<5.41;right.visible=p.x>-5.7;roof.visible=p.y<3.42
 }
}
