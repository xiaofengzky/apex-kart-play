import {lineAt} from './conditions.js'
import {bay} from './tracks/hanjiang.js'
export const PI=Math.PI, TAU=2*PI
export const clamp=(v,l,h)=>Math.max(l,Math.min(h,v))
export const mod=(v,m)=>(v%m+m)%m
export const angle=v=>mod(v+PI,TAU)-PI
export const mix=(a,b,k)=>a+(b-a)*k
function curve(ctrl,steps=70){
 let d=0,p=[]
 for(let i=0;i<ctrl.length;i++){
  let [a,b,c,e]=[-1,0,1,2].map(n=>ctrl[mod(i+n,ctrl.length)])
  for(let j=0;j<steps;j++){
   let t=j/steps,t2=t*t,t3=t2*t
   let [x,z]=[0,1].map(k=>.5*((2*b[k])+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-e[k])*t2+(-a[k]+3*b[k]-3*c[k]+e[k])*t3))
   if(p.length)d+=Math.hypot(x-p.at(-1).x,z-p.at(-1).z)
   p.push({x,z,d,y:mix(b[2]||0,c[2]||0,t)})
  }
 }
 d+=Math.hypot(p.at(-1).x-p[0].x,p.at(-1).z-p[0].z)
 p.push({...p[0],d});return {p,d}
}

// Keep the original layout indices for the two existing venues. The split
// and PB keys include direction, but both directions share the same survey.
const versions={
 0:['l','长线',5],1:['s','短线',6],7:['i','绕岛',8],
 5:['l','长线',0],6:['s','短线',1],8:['i','绕岛',7]
}
export function buildTrack(layout=0,user=null){
 const [variant,title,opposite]=user?[]:versions[layout]
 const route=bay[variant],reverse=layout>opposite
 const source=user?curve(user.points):route
 const length=route?route.length:source.d,n=route?route.points.length:Math.round(length/.84)
 const ds=length/n,pts=[]
 if(!(length>35&&length<6500))throw Error("请检查路线和单位，支持 35 米到 6.5 公里的闭合赛道。")
 let j=1
 for(let i=0;i<n;i++){
  if(route){
   const [x,z,y,w,line]=route.points[reverse?(n-i)%n:i]
   pts.push({x,z,y,w,s:i*ds,i,line:reverse?-line:line})
  }else{
   const l=i/n*length,p=source.p
   while(p[j].d<l)j++
   const a=p[j-1],b=p[j],t=(l-a.d)/(b.d-a.d)
   const x=mix(a.x,b.x,t),z=mix(a.z,b.z,t)
   const y=user.floor(x,z,mix(a.y,b.y,t))
   pts.push({x,z,y,w:user.width/2,s:i*ds,i})
  }
 }
 const at=i=>pts[mod(i,n)]
 for(let i=0;i<n;i++){
  let a=at(i-1),b=at(i+1),r=pts[i],h=Math.atan2(b.z-a.z,b.x-a.x)
  Object.assign(r,{h,c:Math.cos(h),d:Math.sin(h),grade:(b.y-a.y)/(2*ds)})
 }
 for(let r of pts){
  r.k=angle(at(r.i+4).h-at(r.i-4).h)/(ds*8)
  r.kerb=!user&&Math.abs(r.k)>.013?Math.sign(r.k):0
  r.run=user?.88:1.55
 }
 const local={at}
 for(const r of pts){
  if(user)r.line=lineAt(local,r.i)
  // Pooling belongs to a location on the pavement in both directions.
  const d=user?r.s:r.x*.91+r.z*.48
  r.pool=clamp((.58*Math.sin(d*.117)+.42*Math.sin(d*.234+1)-.38)*2,0,1)
 }
 function locate(x,z,hint=null){
  let best=Infinity,idx=0
  let low=hint===null?0:hint-7,high=hint===null?n:hint+8
  for(let i=low;i<high;i++){let r=at(i),q=(x-r.x)**2+(z-r.z)**2;if(q<best){best=q;idx=r.i}}
  let r=at(idx),dx=x-r.x,dz=z-r.z
  return {r,off:dz*r.c-dx*r.d,s:r.s+dx*r.c+dz*r.d}
 }
 const cross=(i,side=0)=>{let r=at(i);return [r.x-r.d*side,r.y,r.z+r.c*side]}
 const t={n,ds,length,pts,at,locate,cross,turns:[],layout,user,label:user?.name,code:user?.code}
 if(!route)return t
 const turns=reverse?route.turns.map(i=>(n-i)%n).reverse():route.turns.slice()
 const gates=reverse?[0,2,1].map(i=>route.gates[i].slice().reverse()):route.gates
 return Object.assign(t,{id:'hanjiang',variant,reverse,opposite,turns,gates,closures:route.closures,
  label:'汉江湾 · '+title+(reverse?'反跑':'正跑'),version:'武汉 · '+(variant==='l'?'实跑线':'分支线'),
  code:'hanjiang-1-'+variant+(reverse?'-rev':'-fwd')})
}
