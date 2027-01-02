import {clamp,mix} from './track.js'
import {unpack} from './circuits.js'

// Surface IDs follow tools/surface.mjs. 0 is outside the surveyed mesh.
const friction=[.47,.51,.84,.88,.9,.96,.97,.97,.96,.9,1,1,1.008,1.012,.96,.93,.94,.94]
const wetLoss=[0,0,.06,.27,.1,.08,.07,.08,.05,.22,0,0,0,0,.17,.21,.24,.24]
// All six Hanjiang configurations share one height/surface buffer. Only
// different closures need their own collision bins and wall arrays.
let bayData
const bayFields=new WeakMap()
export async function prepare(t){
 if(!t.id||t.field)return
 if(!t.closures){t.field=decode(await unpack(t.id+'.field'));return}
 bayData??=await unpack(t.id+'.field')
 if(!bayFields.has(t.closures))bayFields.set(t.closures,decode(bayData,t.closures))
 t.field=bayFields.get(t.closures)
}
export function decode(buffer,closures=[]){
 const count=new Int32Array(buffer,0,1)[0],base=new Float32Array(buffer,4,count*4)
 const walls=closures.length?new Float32Array(base.length+closures.length):base
 if(closures.length){walls.set(base);walls.set(closures,base.length)}
 const bins=new Map(),tiles=new Map()
 for(let n=0;n<walls.length;n+=4){
  const x=walls[n],z=walls[n+1],a=walls[n+2],b=walls[n+3]
  for(let i=Math.floor((Math.min(x,a)-1.3)/4);i<=Math.floor((Math.max(x,a)+1.3)/4);i++)
   for(let j=Math.floor((Math.min(z,b)-1.3)/4);j<=Math.floor((Math.max(z,b)+1.3)/4);j++){
    const key=i*65536+j
    if(!bins.has(key))bins.set(key,[])
    bins.get(key).push(n)
   }
 }
 for(let p=4+base.byteLength;p<buffer.byteLength;p+=3076){
  const [i,j]=new Int16Array(buffer,p,2)
  tiles.set(i*65536+j,{c:new Uint8Array(buffer,p+4,1024),h:new Int16Array(buffer,p+1028,1024)})
 }
 function value(i,j,material=false){
  const tile=tiles.get((i>>5)*65536+(j>>5)),k=(i&31)+32*(j&31)
  return material?tile?.c[k]||0:tile?.c[k]?tile.h[k]:NaN
 }
 function sample(x,z,base,out){
  const u=x*10,v=z*10,i=Math.floor(u),j=Math.floor(v)
  const c=value(Math.round(u),Math.round(v),true)
  const y=value(Math.round(u),Math.round(v))
  const h=(a,b)=>{let f=value(a,b);return Number.isFinite(f)?f:y}
  const height=c?mix(mix(h(i,j),h(i+1,j),u-i),mix(h(i,j+1),h(i+1,j+1),u-i),v-j)*.001:base
  out.ground=Number.isFinite(height)&&Math.abs(height-base)<.55?height:base
  out.surface=c
 }
 // Three overlapping bumper circles resolve the deepest contact, even
 // alongside the Y junction where a single centreline offset is ambiguous.
 function collide(k,ch,sh){
  const candidates=bins.get(Math.floor(k.x/4)*65536+Math.floor(k.z/4))
  if(!candidates)return false
  let best=.658**2,nx=0,nz=0
  for(const n of candidates){
   const x=walls[n],z=walls[n+1],a=walls[n+2]-x,b=walls[n+3]-z,len=a*a+b*b
   for(let i=-1;i<=1;i++){
    const u=k.x+.31*i*ch-x,v=k.z+.31*i*sh-z,f=clamp((u*a+v*b)/len,0,1)
    const dx=u-f*a,dz=v-f*b,d2=dx*dx+dz*dz
    if(d2<best&&d2>1e-10){best=d2;nx=dx;nz=dz}
   }
  }
  if(!nx&&!nz)return false
  const d=Math.sqrt(best)
  nx/=d;nz/=d
  k.x+=nx*(.66-d);k.z+=nz*(.66-d)
  const ax=nx*ch+nz*sh,az=nz*ch-nx*sh,speed=k.u*ax+k.v*az
  if(speed<0){
   k.u-=1.12*speed*ax;k.v-=1.12*speed*az
   const drag=Math.min(.32,-speed*.033)
   k.u*=1-drag;k.v*=1-drag;k.w*=.63;k.rim*=1-drag
   k.impact=Math.max(k.impact,Math.min(1,-speed*.14))
  }
  return true
 }
 return {sample,collide}
}
export function contacts(t,k,dt){
 const a=k.spec,f=t.field,ch=Math.cos(k.h),sh=Math.sin(k.h),ty=k.tyres
 // Zhidian Hanka's concrete aprons and painted run-offs are drivable in real life;
 // keep strict grass/off-surface limits on HIKC and other venues.
 const minSurface=t.id==='blue'||t.id==='full'?2:5
 let invalid=0
 for(let i=0;i<4;i++){
  const rear=i>1,x=(rear?-a.front:1-a.front)*a.L,z=(i%2?1:-1)*(rear?a.rearWidth:a.track)*.5
  const w=ty[i],last=w.ground
  f.sample(k.x+x*ch-z*sh,k.z+x*sh+z*ch,t.at(k.i).y,w)
  const id=w.surface
  w.factor=friction[id]-k.env.wet*wetLoss[id]
  if(id<minSurface)invalid++
  const bump=last==null?0:clamp((w.ground-last)/dt,-1.1,1.1)
  w.bump=mix(w.bump||0,bump,.25)
 }
 const left=ty[0].ground+ty[2].ground,right=ty[1].ground+ty[3].ground
 const front=(ty[0].ground+ty[1].ground)*.5,rear=(ty[2].ground+ty[3].ground)*.5
 const floor=mix(rear,front,a.front)
 k.floor=mix(k.floor??floor,floor,.38)
 k.bank=mix(k.bank??0,(right-left)*.5/a.track,.19)
 k.pitch=mix(k.pitch??0,(front-rear)/a.L,.19)
 k.offRoad=invalid===4
}
// Fraction of a physics step remaining after crossing a directed timing gate.
export function crossGate(line,x,z,k){
 const [[a,b],[c,d]]=line,u=c-a,v=d-b
 const h0=(x-a)*v-(z-b)*u,h1=(k.x-a)*v-(k.z-b)*u
 if(h0===h1||h0*h1>0)return -1
 const f=h0/(h0-h1)
 if(f<=0||f>1)return -1
 const along=((mix(x,k.x,f)-a)*u+(mix(z,k.z,f)-b)*v)/(u*u+v*v)
 return along>=0&&along<=1?1-f:-1
}
