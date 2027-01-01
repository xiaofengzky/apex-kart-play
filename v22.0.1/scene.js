import {opponents} from './opponents.js'
import {trackEffects} from './track-effects.js'
import {roadMirror} from './wet-road.js'
import {makeSky} from './weather-sky.js'
import {cockpitView} from './seat.js'
import {finishState} from './surface-finish.js'
import {cockpitKit} from './kart-finish.js'
import {createEnvironmentSet} from './pbr-env.js'
import {atmosphere} from './atmosphere.js'
import {Software} from "./compat.js"
import * as T from './lib/three.module.min.js'
import {world,height,clamp,mix,PI,TAU} from './track.js'
import {paint,releaseSkin} from './liveries.js'
import {raceKart,loadKart,selectBody,localChassis,localDriver} from './kart-rig.js'
import {createKart,makeGhost,attachModel} from './vehicle.js'
const V=T.Vector3,up=new V(0,1,0)
let seed=425
function rng(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
function tex(w,h,draw){
 let c=document.createElement('canvas');c.width=w;c.height=h
 draw(c.getContext('2d'),w,h)
 let map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 map.wrapS=map.wrapT=T.RepeatWrapping
 return map
}
function surface(type){
 const grass=type==='grass'
 return tex(512,512,(c,w,h)=>{
  let image=c.createImageData(w,h),a=image.data
  let field=Array.from({length:5},(_,i)=>{
   let n=4<<i,table=Float32Array.from({length:n*n},()=>rng()-.5)
   return (x,y)=>{
    let p=x*n/w,q=y*n/h,X=Math.floor(p),Y=Math.floor(q),tx=p-X,ty=q-Y
    let f=(i,j)=>table[(i%n)+(j%n)*n]
    return mix(mix(f(X,Y),f(X+1,Y),tx),mix(f(X,Y+1),f(X+1,Y+1),tx),ty)
   }
  })
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let v=0;for(let f of field)v+=f(x,y)
   let idx=(x+y*w)*4,d=(rng()+rng()-1)*(grass?46:25)+v*(grass?25:6)
   a[idx]=d+(grass?118:86);a[idx+1]=d*.95+(grass?134:88);a[idx+2]=d*.85+(grass?63:90);a[idx+3]=255
  }
  c.putImageData(image,0,0)
  if(grass){for(let i=0;i<27000;i++){c.fillStyle=rng()<.52?'#f4d59957':'#202e146b';c.fillRect(rng()*w,rng()*h,1,1+rng()*4)}}
  else for(let i=0;i<245;i++){
   c.fillStyle=rng()<.76?'#0a101416':'#decfbc0f'
   c.fillRect(rng()*w,rng()*h,1+rng()*4,rng()*88)
  }
 })
}
function foliage(i){
 return tex(512,512,(c,w,h)=>{
  const branch=(x,y,l,a,n)=>{
   let X=x+Math.sin(a)*l,Y=y-Math.cos(a)*l
   c.lineCap='round';c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle='#413d32';c.lineWidth=1+n*n*.44;c.stroke()
   if(n>0){
    for(let j=-1;j<=1;j++)branch(X,Y,l*(.58+rng()*.16),a*.8+j*(.39+rng()*.55),n-1)
   }else{
    for(let j=0;j<155;j++){
     let a=TAU*rng(),b=30*rng(),x=X+Math.cos(a)*b,y=Y+Math.sin(a)*b
     let l=14+(230-y)*.056+(x-220)*.028+rng()*13+(Y-y)*.35
     c.fillStyle='hsl('+(77+i*9+rng()*16)+', '+(33+rng()*17)+'%, '+l+'%)'
     c.beginPath();c.ellipse(x,y,2+rng()*6,1+3*rng(),a,0,TAU);c.fill()
    }
   }
  }
  branch(254,510,145,0,5)
 })
}
function skyTexture(){
 return tex(2048,512,(c,w,h)=>{
  let g=c.createLinearGradient(0,0,0,h)
  g.addColorStop(0,'#437aaa');g.addColorStop(.34,'#77aad3');g.addColorStop(.77,'#c8d7de');g.addColorStop(.92,'#efe4cc');g.addColorStop(1,'#cfdbd8');c.fillStyle=g;c.fillRect(0,0,w,h)
  for(let j=0;j<80;j++){
   let x=rng()*w,y=105+rng()*328,sc=rng()*.9+.27
   for(let z=0;z<65;z++){
    let X=x+(rng()+rng()-1)*280*sc,Y=y+Math.sin(X*.02)*11+(rng()+rng()-1)*25*sc
    // Continue the cloud across the joins of the panoramic sky.
    c.save();c.translate(X,Y);c.scale(1,.26)
    let f=c.createRadialGradient(0,0,0,0,0,30+rng()*85*sc)
    f.addColorStop(0,'rgba(255,250,238,'+(.04+rng()*.17)+')');f.addColorStop(1,'#fff0')
    c.fillStyle=f;c.fillRect(-120,-120,240,240)
    if(X<120||X>w-120){c.translate(X<120?w:-w,0);c.fillRect(-120,-120,240,240)}
    c.restore()
   }
  }
 })
}
class Batch{
 constructor(scene,mat){this.scene=scene;this.mat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,...mat});this.pos=[];this.rgb=[];this.uv=[];this.idx=[]}
 quad(a,b,c,d,col=0xffffff,u=1,v=1,off=0,u0=0){
  let i=this.pos.length/3
  this.pos.push(...a,...b,...c,...d)
  let color=new T.Color(col)
  for(let j=0;j<4;j++)this.rgb.push(color.r,color.g,color.b)
  this.uv.push(u0,off,u0+u,off,u0+u,off+v,u0,off+v)
  this.idx.push(i,i+1,i+2,i,i+2,i+3)
 }
 end(){
  let g=new T.BufferGeometry()
  for(let [k,b,n] of [['position',this.pos,3],['color',this.rgb,3],['uv',this.uv,2]])g.setAttribute(k,new T.Float32BufferAttribute(b,n))
  g.setIndex(this.idx);let mesh=new T.Mesh(g,this.mat);mesh.name=this.name||'';this.scene.add(mesh)
 }
}
function scenery(scene,t){
 seed=1722
 const asphalt=new Batch(scene,{map:surface('asphalt')}),grass=new Batch(scene,{map:surface('grass')})
 asphalt.name='tarmac';grass.name='pavement'
 const stripe=new Batch(scene,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
 const shadow=new Batch(scene,{transparent:true,opacity:.24,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
 const boxes=[],pipes=[],temp=new T.Object3D()
 function add(group,x,y,z,w,h,d,color,rot=0){
  temp.position.set(x,y,z);temp.rotation.set(0,rot,0);temp.scale.set(w,h,d);temp.updateMatrix()
  group.push([temp.matrix.clone(),new T.Color(color)])
 }
 const box=(...a)=>add(boxes,...a)
 function beam(a,b,w,color,rect=false){
  let p=new V(...a),q=new V(...b),s=q.clone().sub(p)
  temp.position.copy(p).lerp(q,.5);temp.quaternion.setFromUnitVectors(up,s.clone().normalize());temp.scale.set(w,s.length(),w);temp.updateMatrix()
  ;(rect?boxes:pipes).push([temp.matrix.clone(),new T.Color(color)])
 }
 function finish(items,geo){
  let mesh=new T.InstancedMesh(geo,new T.MeshLambertMaterial(),items.length);mesh.castShadow=true;mesh.receiveShadow=true
  items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)})
  scene.add(mesh)
 }
 const at=(p,s=0,y=0)=>[p.x-p.d*s,p.y+y,p.z+p.c*s]
 function strip(q,p,r,x1,x2,x3=x1,x4=x2,y=.015,col=0xffffff,u=1,v=1,v0=0){
  q.quad(at(p,x1,y),at(p,x2,y),at(r,x4,y),at(r,x3,y),col,u,v,v0)
 }
 const red=0xc92f28,cream=0xece9db,iron=0x555861
 function cast(p,s1,s2,raise=.026){
  let r=t.at(p.i+1)
  strip(shadow,p,r,s1,s2,s1,s2,raise,0x1a2437)
 }
 const boards=tex(384,128,(c,w,h)=>{
  c.fillStyle='#f5f4ef'; c.fillRect(0,0,w,h); c.textAlign='center';c.font='bold 82px Arial'
  for(let [i,text] of ['50','25','10'].entries()){
   c.fillStyle=i===2?'#dd4628':'#171c20'
   c.fillRect(i*128,0,128,15);c.fillText(text,i*128+64,105,118)
  }
 })
 let marker=new Batch(scene,{map:boards})
 for(let [j,index] of t.turns.entries()){
  let before=(t.turns[(j+t.turns.length-1)%t.turns.length]+t.n)%t.n
  let gap=((index-before+t.n)%t.n)*t.ds
  let side=-Math.sign(t.at(index).k)
  for(let [slot,dist] of [50,25,10].entries()){
   if(dist+18>gap||dist===10&&gap>72)continue
   let q=t.at(index-Math.round(dist/t.ds)),l=side*(q.w+q.run+.22)
   marker.quad(at(q,l-.54,.62),at(q,l+.54,.62),at(q,l+.54,1.7),at(q,l-.54,1.7),0xffffff,.328,1,0,slot/3+.002)
   beam(at(q,l,-.1),at(q,l,.64),.047,iron)
  }
 }
 // Broad terrain follows the same height field, feathered below the road shoulder.
 let ground=(x,z)=>[x,height(x,z)-.305,z]
 for(let x=-330;x<330;x+=7)for(let z=-92;z<265;z+=7){
  grass.quad(ground(x,z),ground(x+7,z),ground(x+7,z+7),ground(x,z+7),0xf0f1ee,1,1)
 }
 for(let p of t.pts){
  let i=p.i,r=t.at(i+1),w=p.w
  strip(asphalt,p,r,-w,w,-r.w,r.w,0,0xffffff,1,1/10,i/10)
  if(i>=16&&i<=17)cast(p,-w,w)
  if(i>=16&&i<=22)cast(p,w-.35,w)
  for(let s of [-1,1]){
   let a=p.w*s,b=r.w*s
   let outside=(s,p)=>s*(p.w+p.run+.45)
   grass.quad(at(p,a,-.015),at(p,outside(s,p),-.06),at(r,outside(s,r),-.06),at(r,b,-.015),0xffffff,.66,.16,i*.16)
   strip(stripe,p,r,a-.16*s,a-.035*s,b-.16*s,b-.035*s,.008,0xeae8de)
   if(p.kerb===s){
    let col=i%4<2?0xe94830:0xfffcf0
    stripe.quad(at(p,a),at(p,a+.7*s,.057),at(r,b+.7*s,.057),at(r,b),col)
    strip(stripe,p,r,a+.7*s,a+.85*s,b+.7*s,b+.85*s,.046,col)
   }
   if(i%2===0){
    let e=t.at(i+2),pa=at(p,s*(p.w+p.run+.17)),pb=at(e,s*(e.w+e.run+.17))
    let x=(pa[0]+pb[0])*.5,z=(pa[2]+pb[2])*.5,y=(p.y+e.y)/2
    let len=Math.hypot(pb[0]-pa[0],pb[2]-pa[2]),h=Math.atan2(pa[2]-pb[2],pb[0]-pa[0])
    let col=i%8<4?red:cream
    box(x,y+.187,z,len+.026,.48,.43,col,h)
    box(x,y+.447,z,len*.987,.055,.382,col,h)
    box(x,y+.007,z,len+.05,.105,.54,0x39332f,h)
    shadow.quad(pa,pb,[pb[0]-.34,pb[1],pb[2]+.34],[pa[0]-.34,pa[1],pa[2]+.34],0x191511)
   }
   if(s===-1&&(i>t.n-28||i<39))strip(shadow,p,r,-w,-w+.55,-r.w,-r.w+.55,.014,0x1d2635)
  }
 }
 // Painted grid, finish line, corner boards.
 for(let i=0;i<14;i++){
  let x=-3-i*3,p=t.at(x),r=t.at(x+2),s=(i%2?1:-1)*1.68
  
  for(let d of [-.84,.84])strip(stripe,p,r,s+d-.05,s+d+.05)
  let a=at(r,s-.88,.015),b=at(r,s+.88,.015)
  stripe.quad(a,b,[b[0]+.1*r.c,b[1],b[2]+.1*r.d],[a[0]+.1*r.c,a[1],a[2]+.1*r.d])
 }
 for(let i=0;i<24;i++)for(let row=0;row<2;row++){
  let p=t.at(0),a=-4.56+i*.38,b=a+.38
  let point=(s,d)=>[p.x-p.d*s+p.c*d,p.y+.02,p.z+p.c*s+p.d*d]
  stripe.quad(point(a,row*.38),point(b,row*.38),point(b,row*.38+.38),point(a,row*.38+.38),(i+row)%2?0x141718:0xfdfdf4)
 }
 const signMap=tex(1024,128,(c,w,h)=>{
  c.fillStyle='#151b20';c.fillRect(0,0,w,h);c.fillStyle='#69b8ff'
  for(let j of [0,1])for(let i=0;i<8;i++)c.fillRect(896*j+(i%4)*32,Math.floor(i/4)*64+(i%2)*32,32,32)
  c.font='italic 900 75px sans-serif';c.textAlign='center';c.fillText('汉江湾',298,94)
  c.font='italic 900 55px Arial';c.fillStyle='#fafafa';c.fillText('HANJIANG BAY',657,89,422)
 })
 const banners=new Batch(scene,{map:signMap})
 const directionMap=tex(256,128,c=>{
  c.fillStyle='#161b1b';c.fillRect(0,0,256,128);c.fillStyle='#9eceff'
  for(let i=-10;i<230;i+=85){c.beginPath();c.moveTo(i,0);c.lineTo(i+45,0);c.lineTo(i+96,64);c.lineTo(i+45,128);c.lineTo(i,128);c.lineTo(i+51,64);c.fill()}
 })
 let arrows=new Batch(scene,{map:directionMap})
 for(let i of t.turns){
  let p=t.at(i-7),s=-Math.sign(t.at(i).k),u=s*(p.w+p.run+.5)
  let a=at(p,u,.66),b=at(t.at(i+1),u,.66)
  for(let q of [a,b])beam([q[0],q[1]-1,q[2]],[q[0],q[1]+1.2,q[2]],.065,iron)
  arrows.quad(a,b,[b[0],b[1]+1.23,b[2]],[a[0],a[1]+1.23,a[2]],0xffffff,2.6)
 }
 // Timing gantry and pit sheds.
 let p=t.at(22)
 const pitMark=new Batch(scene,{map:tex(1024,128,(c,w,h)=>{
  c.fillStyle='#1b2025';c.fillRect(0,0,w,h)
  c.fillStyle='#1b73e9';c.fillRect(0,0,w,7);c.fillRect(0,h-7,w,7)
  c.font='900 italic 76px Arial';c.fillText('APEX',48,89)
  c.fillStyle='#eee';c.fillText('KART',262,89)
  c.font='bold 53px Arial';c.fillText('PIT LANE',672,84)
 })})
 for(let j=-24;j<40;j+=16){
  let a=t.at(j),b=t.at(j+15)
  pitMark.quad(at(a,-8.1,.47),at(b,-8.1,.47),at(b,-8.1,1.66),at(a,-8.1,1.66))
 }
 pitMark.end()
 // Stacked tyres on the run-off behind selected barriers.
 const tireBlack=0x2c2a2b
 for(let j of t.turns){
  let dir=-Math.sign(t.at(j).k)
  for(let n=1;n<15;n++){
   let q=t.at(j+n),b=at(q,dir*(q.w+q.run+1.07))
   if(Math.abs(t.locate(b[0],b[2]).off)<q.w+.6)continue
   for(let l=0;l<3;l++)add(pipes,b[0],b[1]+l*.215+.02,b[2],.38,.206,.38,n%6<3?tireBlack:0x3a3a3b)
  }
 }

 for(let s of [-1,1]){let a=at(p,7.4*s);beam(a,at(p,7.4*s,5.6),.257,0x383c40,true)}
 banners.quad(at(p,-7.7,4.04),at(p,7.7,4.04),at(p,7.7,5.96),at(p,-7.7,5.96))
 for(let h of [4,6])beam(at(p,-7.65,h),at(p,7.65,h),.14,0x151618,true)
 for(let i=0;i<5;i++){let [x,y,z]=at(p,(i-2)*.42,3.73);box(x,y,z,.43,.5,.24,0x151515,-p.h-PI/2);beam([x,y,z],[x-p.c*.2,y,z-p.d*.2],.135,0x30f763)}
 for(let i=-27;i<42;i+=5){
  let p=t.at(i),[x,y,z]=at(p,-13,1.3)
  box(x,y,z,4.3,3.1,6.2,0x8b9090,-p.h)
  let front=at(p,-9.88,1.3)
  box(...front,3.83,2.84,.10,0x323941,-p.h)
  for(let n=0;n<6;n++)box(...at(p,-9.785,.39+n*.41),3.8,.032,.031,0x64717a,-p.h)
  box(...at(p,-9.75,2.34),3.7,.46,.035,0x526573,-p.h)
  for(let n of [-1.3,0,1.3])box(front[0]+n*p.c,front[1]+1.04,front[2]+n*p.d,.09,.46,.31,0x1c2227,-p.h)
  box(...at(p,-12,3),4.32,.28,8.05,i%2?cream:0xba3528,-p.h)
  box(...at(p,-12,3.24),4.34,.21,8.1,0xe4e0d7,-p.h)
 }
 // Timber viewing walkway across the infield.
 const bridge=[[524,635],[502,483],[635,316],[680,330],[651,466],[744,507],[788,622]].map(([x,z])=>world(x,z))
 for(let j=0;j<bridge.length-1;j++){
  const [x,z]=bridge[j],[X,Z]=bridge[j+1],L=Math.hypot(X-x,Z-z),h=Math.atan2(Z-z,X-x)
  let end=(s,r,y)=>[mix(x,X,s)-r*Math.sin(h),y,mix(z,Z,s)+r*Math.cos(h)]
  box((x+X)/2,5.37,(z+Z)/2,L+.78,.57,3.48,0x614334,-h)
  for(let s of [-1.62,1.62]){
   for(let y of [5.05,5.85,6.35,6.82])beam(end(0,s,y),end(1,s,y),.11,0x4c3731,true)
   for(let d=0;d<L;d+=1.6)beam(end(d/L,s,5.6),end(d/L,s,6.85),.064,0x543426,true)
  }
  let count=0
  for(let d=0;d<L;d+=1.3){
   let a=end(d/L,0,5.2),{off,r}=t.locate(a[0],a[2])
   if(Math.abs(off)>9&&d>=count){beam(a,[a[0],-1.5,a[2]],.34,0x9d9383);count=d+15}
   let shade=(s,side)=>{let a=end(s,side,0);a[0]-=3.6;a[2]+=2.45;let p=t.locate(a[0],a[2]);a[1]=Math.abs(p.off)<p.r.w+1?p.r.y+.038:height(a[0],a[2])-.24;return a}
   let lo=d/L,hi=(d+1.3)/L
   shadow.quad(shade(lo,-1.7),shade(lo,1.7),shade(hi,1.7),shade(hi,-1.7),0x171b26)
  }
 }
 const halo=tex(64,64,(c,w,h)=>{
  let glow=c.createRadialGradient(32,32,.8,32,32,31)
  glow.addColorStop(0,'#ffffff');glow.addColorStop(.16,'#fffceccc');glow.addColorStop(.5,'#fff3c42c');glow.addColorStop(1,'#fff3c400')
  c.fillStyle=glow;c.fillRect(0,0,64,64)
 })
 const flare=new T.SpriteMaterial({map:halo,transparent:true,depthWrite:false,blending:T.AdditiveBlending})
 // Floodlights
 for(let [u,v] of [[209,333],[426,334],[714,335],[857,300],[580,407],[654,493],[510,513],[799,570],[570,260],[420,484],[331,269],[933,359]]){
  let [x,z]=world(u,v);if(Math.abs(t.locate(x,z).off)<8)continue
  let sprite=new T.Sprite(flare);sprite.position.set(x,15,z);sprite.scale.set(13,10,1);sprite.name='glow';sprite.visible=false;scene.add(sprite)
  beam([x,-1,z],[x,15,z],.145,0xc5c8c5)
  for(let a=0;a<8;a++){let h=a*PI/4
   box(x+1.04*Math.cos(h),15,z+1.04*Math.sin(h),.55,.39,.64,0x5e6565,-h)
   box(x+1.32*Math.cos(h),15,z+1.32*Math.sin(h),.035,.31,.52,cream,-h)
  }
 }
 // River, moorings and distant arch bridge.
 stripe.quad([-620,-2,-92],[620,-2,-92],[620,-2,-420],[-620,-2,-420],0x6999a3)
 for(let x=-220;x<260;x+=29){
  if(rng()<.35)continue
  let z=-118-rng()*27
  box(x,-.75,z,23,2.5,6,0x394647);box(x+6,.95,z,8,2.3,5,0xd8dacf);box(x+6,1.4,z,8.4,.72,5.1,0x385666);box(x+6,2.5,z,9,.36,5.35,cream)
 }
 box(238,11,-153,16,2.8,539,0x868c91)
 for(let x of [231,245])for(let j=0;j<44;j++){
  let arch=i=>[x,12+Math.sin(PI*i/44)*64,-315+i*6.4]
  beam(arch(j),arch(j+1),1.8,0x527d9a,true)
  if(j%2===1)beam(arch(j),[x,12,arch(j)[2]],.125,0xb4b8ba)
 }
 const city=new Batch(scene,{map:tex(128,128,(c,w,h)=>{
  c.fillStyle='#d2d2cd';c.fillRect(0,0,w,h)
  for(let i=0;i<w;i+=16)for(let j=0;j<h;j+=16){c.fillStyle=rng()<.7?'#526377':'#8c999f';c.fillRect(i+1,j+2,12,10)}
 })})
 for(let i=0;i<92;i++){
  let a=rng()*TAU,r=418+rng()*124,x=Math.cos(a)*r,z=Math.sin(a)*r,w=8+rng()*12,h=14+rng()**2*72
  let col=new T.Color().setHSL(.06+rng()*.12,.1,.70+rng()*.25)
  for(let s of [-1,1]){city.quad([x-w,-5,z+w*s],[x+w,-5,z+w*s],[x+w,h,z+w*s],[x-w,h,z+w*s],col,1.6,h/26)
   city.quad([x+w*s,-5,z-w],[x+w*s,-5,z+w],[x+w*s,h,z+w],[x+w*s,h,z-w],col.clone().multiplyScalar(.66),1.6,h/26)}
  box(x,h+1,z,w*1.9,2,w*1.9,0x939393)
 }
 const trees=[0,1,2].map(i=>new Batch(scene,{map:foliage(i),alphaTest:.45}))
 function tree(x,z,size){
  let y=height(x,z)-.42
  let col=new T.Color().setScalar(.59+rng()*.52)
  for(let h of [0,1.57]){
   let dx=Math.cos(h)*size/2,dz=Math.sin(h)*size/2
   trees[Math.floor(rng()*3)].quad([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx,y+size,z+dz],[x-dx,y+size,z-dz],col)
  }
 }
 for(let i=0;i<740;i++){
  let x=rng()*470-240,z=rng()*170+5
  if(z<89&&x>-174&&x<174)continue
  tree(x,z,10+rng()*18)
 }
 for(let x=-280;x<290;x+=9){
  if(rng()<.55)tree(x,-84+rng()*7,5+rng()*6)
  if(x<-72||x>36)tree(x,81+rng()*6,9+rng()*13)
 }
 for(let x=-240;x<245;x+=3.5){beam([x,-2,-90],[x,2,-90],.06,0x475258);beam([x,1.98,-90],[x+3.5,1.98,-90],.049,0x41454d)}
 for(let b of [asphalt,grass,stripe,shadow,banners,marker,arrows,city,...trees])b.end()
 finish(boxes,new T.BoxGeometry(1,1,1));finish(pipes,new T.CylinderGeometry(1,1,1,7))
}
export async function makeScene(canvas,track,model,gl,car=null,driverKey='driver',signal){
 const selection=selectBody(car,model)
 car=selection.overlay
 const wantAC=gl&&model!==0&&!car&&!selection.built
 const [ac,acDriver]=wantAC?await Promise.all([
  localChassis(model).catch(e=>{console.warn(e);return null}),
  localDriver(driverKey).catch(e=>{console.warn(e);return null})
 ]):[null,null]
 if(ac)await paint(ac,model)
 const fullAC=!!(ac&&ac.getObjectByName('STEER_WHEEL')&&acDriver?.scene)
 const built=selection.built??(fullAC?new T.Group():await loadKart(model).catch(error=>{console.warn('车模下载失败，启用轻量车模',error);return null}))
 if(signal?.aborted){if(ac)releaseSkin(ac);throw new DOMException('Cancelled','AbortError')}
 const renderer=gl?new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false,powerPreference:'high-performance'}):new Software(canvas)
 let envSet=null,envLight=-1,maxAniso=4
 if(gl){
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.10
  maxAniso=renderer.capabilities.getMaxAnisotropy()
 }
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(66,1,.037,840)
 scene.background=new T.Color(0xd6dee0);scene.fog=new T.FogExp2(0xd3dbe1,.00295)
 let finish,kit,mirror,sun
 try{
 const sky=await makeSky(gl,skyTexture)
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
 sky.renderOrder=-10;scene.add(sky)
 const light=new T.HemisphereLight(0xe7f1ff,0xc5b79e,1.78);scene.add(light)
 sun=new T.DirectionalLight(0xffedd2,2.12);sun.position.set(38,48,-32);scene.add(sun)
 ;[finish,kit]=gl?await Promise.all([finishState(track.id,track),
  built&&!selection.built&&!fullAC?cockpitKit().catch(e=>{console.warn('驾驶舱附件加载失败',e);return null}):null]):[]
 let cullVenue
 if(signal?.aborted)throw new DOMException('Cancelled','AbortError')
 if(track.id)cullVenue=await (await import('./venue.js')).addVenue(scene,track,gl,finish)
 else if(track.user)placeTrack(scene,track,!gl);else scenery(scene,track)
 if(car&&!gl&&car.triangles>32000)throw Error("当前浏览器仅支持兼容模式，请使用 3.2 万面以内的车模。")
 let kart=built?raceKart(scene,model,car,built,attachModel,ac,finish,kit,acDriver,maxAniso):createKart(scene,model,car),ghost=makeGhost(scene)
 let shadowPlanes=[]
 if(gl){
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const shadowSize=window.apexAppleTouch&&!gl.getContextAttributes()?.antialias?1024:2048
  sun.shadow.mapSize.set(shadowSize,shadowSize)
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:2,far:115})
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.00018;sun.shadow.normalBias=.014
  scene.add(sun.target)
  const ground=scene.children.filter(o=>o.name==='pavement'||o.name==='tarmac')
  for(let o of ground){
   if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals()
   let plane=new T.Mesh(o.geometry,new T.ShadowMaterial({opacity:.35,side:T.DoubleSide,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1}))
   plane.receiveShadow=true
   scene.add(plane);shadowPlanes.push(plane)
  }
  if(!fullAC)scene.getObjectByName('vehicle').traverse(o=>{if(o.isMesh&&!o.material?.transparent){o.castShadow=true;o.receiveShadow=true}})
 }
 mirror=gl&&!track.user?roadMirror(renderer,scene,sky,finish.uniforms):null
 const effects=gl?trackEffects(scene,track):null
 const climate=atmosphere(scene,sky,light,sun,track,gl,canvas,finish)
 let pitch=0,roll=0,lean=0,lookYaw=0,neck=0,fore=0
 renderer.prepare?.(scene,sky);let vw,vh,scale=1,mode=-1,avg=16,frames=0
 function resize(quality=1){
  vw=innerWidth;vh=innerHeight;mode=quality
  const pixels=(gl?[.78e6,1.45e6,3.10e6]:[.14e6,.33e6,.48e6])[quality]
  let ratio=Math.min(devicePixelRatio,Math.sqrt(pixels/(vw*vh)))*(quality===1?scale:1)
  renderer.setSize(Math.round(vw*ratio),Math.round(vh*ratio),false)
  if(gl){
   finish.quality(quality)
   // Resolve the opaque depth buffer first on mobile. Most sky fragments
   // are then rejected before the cloud and sun calculations.
   sky.renderOrder=quality===2?-10:10
   const shadows=quality===2||(quality===1&&scale>.84)
   sun.castShadow=renderer.shadowMap.enabled=shadows
   for(let plane of shadowPlanes)plane.visible=shadows
  }
  camera.aspect=vw/vh;camera.updateProjectionMatrix()
 }
 const rivals=opponents(scene,gl,kart)
 function draw(k,opts,dt,ref=null,race=null){
  ghost(ref,track,k)
  if(vw!==innerWidth||vh!==innerHeight||mode!==opts.quality)resize(opts.quality)
  if(dt>0&&dt<.5)avg=avg*.95+dt*50
  if(++frames%46===0&&mode===1){
   // A deliberate 30 FPS cadence is not evidence of GPU overload.
   const budget=opts.fpsLimit===30?1000/30:1000/60
   const s=scale
   if(avg>budget*1.44)scale=Math.max(.54,s-.12)
   if(avg<budget+.24)scale=Math.min(1,s+.05)
   if(scale!==s)resize(1)
  }
  const road=track.at(k.i),ch=Math.cos(k.h),sh=Math.sin(k.h),speed=Math.min(1,Math.abs(k.u)/20)
  const bump=(k.grass?.024:k.onKerb?.019:.0019)*speed*(.48*Math.sin(k.trackDist*7.4)+.52*Math.sin(k.trackDist*11))+k.impact*.019*Math.sin(k.clock*86)
  let y=(k.floor??(road.y+(k.s-road.s)*road.grade))+(track.field?bump*.28:bump)+.0023*Math.sin(k.clock*2.23),grade=k.pitch??road.grade*Math.cos(k.h-road.h),chase=opts.perspective===1
  const phase=k.env.time
  const pulse=k.real?.004*k.bounce+.0013*k.flatPulse*Math.cos(k.spin):0
  y+=pulse
  k.dashPage=opts.dashPage??0
  const {offset,eye,right,pitch:look}=chase?{offset:3.15,eye:1.48,right:0,pitch:-.246}:
   cockpitView(model,fullAC,opts.seats[model])
  const lerp=dt>0?1-Math.exp(-Math.min(.2,dt)*10):1
  const motion=opts.motion&&!chase&&k.real
  const gain=opts.motion?(motion?clamp((opts.motionGain??75)/100,0,1):1):0
  const kick=motion?k.shiftKick*.009:0
  pitch=mix(pitch,gain*(motion?clamp(k.ax*.0028+kick,-.043,.032):k.ax*.0049),lerp)
  roll=mix(roll,gain*clamp(k.ay*(motion?-.0024:-.0037),-.059,.059),lerp)
  lean=mix(lean,gain*clamp(k.ay*.0041,-.07,.07),lerp)
  fore=mix(fore,motion?gain*clamp(k.bodyX+.003*-k.ax,-.048,.062):pitch,lerp)
  let fov=(opts.fov||65)-(chase?6:0)+speed*3+Math.max(0,(1.42-camera.aspect)*28)
  camera.fov=fov;camera.updateProjectionMatrix()
  // Look along a chord through the next bend. A heading discontinuity at
  // ±pi or one isolated curvature sample should never whip the driver's head.
  let gaze=0
  if(opts.lookAhead&&motion&&k.u>2){
   const ahead=track.at(k.i+Math.round((4+k.u*.43)/track.ds))
   const dx=ahead.x-road.x,dz=ahead.z-road.z
   gaze=clamp(Math.atan2(dz*road.c-dx*road.d,dx*road.c+dz*road.d),-.55,.55)*
    .41*clamp((k.u-2)/7,0,1)*clamp(1-Math.abs(k.slide)/.42,0,1)
  }
  const target=motion?gain*clamp(.046*k.w+gaze,-.265,.265):0
  const focus=dt>0&&dt<.35?1-Math.exp(-dt*13):1
  lookYaw=mix(lookYaw,target,focus)
  const impact=motion?gain*((.009*k.shock+.014*k.landing)*Math.sin(phase*59)
   -.038*k.tuck-.006*k.brake+.0014*speed*speed*Math.sin(phase*49)-pulse):0
  neck=mix(neck,impact,focus)
  const lateral=right-lean+(motion?gain*(k.brace*.23+.52*k.bodyY):0)
  const back=offset+(motion?-fore:pitch)
  camera.position.set(k.x-ch*back-sh*lateral,y+eye+neck-back*grade+right*(k.bank||0),k.z-sh*back+ch*lateral)
  camera.rotation.order='YXZ';camera.rotation.set(look+grade+pitch,-k.h-PI/2-(chase?-.038*k.w:motion?lookYaw:opts.motion?.032*k.w:0),roll+(k.bank||0)*.68,'YXZ')
  if(opts.replayCam===2){
   const p=track.at(Math.round(k.i/22)*22)
   let side=p.k>0?-1:1
   camera.position.set(p.x-side*p.d*(p.w+2),p.y+2.6,p.z+side*p.c*(p.w+2))
   camera.fov=40;camera.lookAt(k.x,y+.45,k.z);camera.updateProjectionMatrix()
  }else if(opts.replayCam===3){
   camera.position.set(k.x,y+24,k.z+2.5)
   camera.fov=55;camera.lookAt(k.x,y,k.z);camera.updateProjectionMatrix()
  }
  rivals(race,camera)
  kart.update(k,y,grade,chase)
  climate(k,camera,!chase&&!(opts.replayCam>=2),opts.perspective===2?opts.lens??0:null)
  finish?.sync(k,scene.fog.color,mode)
  if(gl){
   if(k.env.light!==envLight){
    envLight=k.env.light
    const preset=['day','dusk','night'][envLight]||'day'
    envSet?.dispose()
    envSet=createEnvironmentSet(renderer,[preset])
    scene.environment=envSet.get(preset)
    renderer.toneMappingExposure=[1.10,1.14,1.22][envLight]||1.10
   }
   scene.environmentIntensity=1-.36*k.env.cloud-.09*k.env.rain
   // Snap shadow frustum center to shadow-map texel grid to prevent edge shimmer.
   const texel=24/sun.shadow.mapSize.x
   const X=Math.round((k.x+ch*4.5)/texel)*texel,Z=Math.round((k.z+sh*4.5)/texel)*texel
   sun.position.set(X+38,y+(k.env.light===1?21:48),Z-32);sun.target.position.set(X,y,Z);sun.target.updateMatrixWorld()
  }
  if(gl)sky.position.copy(camera.position);else sky.position.set(k.x,321,k.z)
  finish?.passes(k,mode,opts.replayCam!=null)
  effects?.(k,y,mode,opts.replayCam!=null)
  mirror?.update(k,camera,y,mode)
  cullVenue?.(camera)
  renderer.render(scene,camera)
  if(gl)canvas.frameMeter?.(renderer.info.render)
 }
 return {draw,release}
 }catch(e){release();throw e}
 function release(){
  if(ac)releaseSkin(ac)
  mirror?.dispose()
  finish?.dispose()
  envSet?.dispose()
  sun?.shadow.dispose()
  const geos=new Set(),mats=new Set(),texs=new Set(),inst=new Set()
  const isShared=o=>{for(let p=o;p;p=p.parent)if(p.userData?.sharedAsset)return true;return false}
  scene.traverse(o=>{
   if(isShared(o))return
   if(o.geometry)geos.add(o.geometry)
   if(o.isInstancedMesh)inst.add(o)
   for(const m of [].concat(o.material||[])){
    if(!m)continue
    mats.add(m)
    for(const v of Object.values(m))if(v?.isTexture)texs.add(v)
   }
  })
  texs.forEach(o=>o.dispose());mats.forEach(o=>o.dispose());geos.forEach(o=>o.dispose());inst.forEach(o=>o.dispose())
  renderer.dispose()
  // This canvas and its WebGL context are reused on a car or layout change.
  if(gl){gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)}
 }
}

function placeTrack(scene,t,soft){
 const imported=t.user.root.clone(true)
 imported.userData.sharedAsset=true
 let count=0
 imported.updateMatrixWorld(true)
 imported.traverseVisible(o=>{
  if(!o.isMesh)return
  o.receiveShadow=true
  if(soft){
   const geo=o.geometry
   count+=(geo.index?.count||geo.attributes.position.count)/3
   if(count>160000)throw Error('当前浏览器只能使用兼容模式，请先将赛道简化至 16 万面内。')
   let m=Array.isArray(o.material)?o.material[0]:o.material
   let copy=new T.Mesh(geo,m);copy.userData.sharedAsset=true;copy.applyMatrix4(o.matrixWorld);scene.add(copy)
  }
 })
 if(!soft)scene.add(imported)
 // Paint the timing line on the custom circuit.
 let paint=new Batch(scene,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
 const p=t.at(0),q=t.at(1),w=p.w
 const v=(x,y)=>[p.x-p.d*x+p.c*y,p.y+.038+p.grade*y,p.z+p.c*x+p.d*y]
 for(let i=0;i<24;i++)for(let j=0;j<2;j++){
  let a=-w+2*w*i/24,b=a+w/12
  paint.quad(v(a,j*.33),v(b,j*.33),v(b,j*.33+.33),v(a,j*.33+.33),(i+j)%2?0x19191b:0xf7f7f2)
 }
 paint.end()
}
