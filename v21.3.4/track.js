import {lineAt} from './conditions.js'
// X,Z refer to the orientation of the published track plan. All physics uses metres.
// Ordered survey estimates, T1 through T11. The two chicanes are separate layouts.
const straight=[[475,447],[424,398],[389,366]]
const west=[[373,351],[362,345],[349,345],[302,355],[238,371],[215,374],[192,372],[168,364],[151,353],[142,339],[142,321],[150,305],[165,298],[192,297],[305,300],[391,302]]
const link=[[371,346],[364,332],[364,318],[370,307],[380,302],[395,302]]
const river=[[465,303],[541,307],[577,308],[598,305],[625,292],[648,282],[668,280],[688,285],[713,298],[737,307],[761,307],[780,300],[797,286],[822,259],[839,243],[855,236],[870,236],[888,244],[912,264],[920,276],[918,291],[897,343]]
const hook=[[880,385],[861,427],[853,435],[843,438],[833,435],[828,428],[825,413],[819,401],[808,394],[792,389]]
const short=[[887,368],[880,381],[867,388],[847,390],[793,388]]
const infield=[[705,380],[592,356],[552,349],[530,349],[514,355],[502,369],[497,386],[499,404],[510,424],[531,444],[558,457],[584,462],[611,461],[647,451],[699,431],[727,426],[753,429],[780,439],[802,456],[812,476],[812,497],[805,515],[791,528],[772,534],[707,541],[611,551],[592,552],[577,546],[561,533],[521,492]]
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
const courses=[curve([...straight,...west,...river,...hook,...infield]),curve([...straight,...link,...river,...short,...infield])]
export const scale=1038/courses[0].d
export function world(x,z){return [(x-530)*scale,(z-390)*scale]}
export function height(x,z){return .83*Math.sin(x*.018+.32)+.42*Math.cos(z*.046-1.8)}
export function buildTrack(layout=0,user=null){
 const {p,d}=user?curve(user.points):courses[layout],length=user?d:d*scale,n=user?Math.round(length/.84):2*Math.round(length/1.68),ds=length/n,pts=[]
 if(!(length>35&&length<6500))throw Error("请检查路线和单位，支持 35 米到 6.5 公里的闭合赛道。")
 let j=1
 for(let i=0;i<n;i++){
  let l=i/n*d;while(p[j].d<l)j++
  let a=p[j-1],b=p[j],t=(l-a.d)/(b.d-a.d)
  let X=mix(a.x,b.x,t),Z=mix(a.z,b.z,t)
  let [x,z]=user?[X,Z]:world(X,Z)
  let y=user?user.floor(x,z,mix(a.y,b.y,t)):height(x,z)
  pts.push({x,z,y,s:i*ds,i})
 }
 // A local bend with a radius smaller than the offset folds the kerb through
 // itself. Fair the plan before calculating normals, then restore its length.
 if(!user){
  for(let pass=0;pass<18;pass++){
   const delta=pts.map(({x,z},i)=>{
    const a=pts[mod(i-1,n)],b=pts[mod(i+1,n)]
    return [(a.x+b.x-2*x)*.28,(a.z+b.z-2*z)*.28]
   })
   pts.forEach((r,i)=>{r.x+=delta[i][0];r.z+=delta[i][1]})
  }
  const xy=pts.map(r=>[r.x,r.z]),{p:path,d:L}=curve(xy,8)
  let b=1
  for(const r of pts){
   let v=r.s*L/length
   while(path[b].d<v)b++
   const a=path[b-1],c=path[b],f=(v-a.d)/(c.d-a.d||1)
   r.x=mix(a.x,c.x,f)*length/L;r.z=mix(a.z,c.z,f)*length/L;r.y=height(r.x,r.z)
  }
 }
 const at=i=>pts[mod(i,n)]
 for(let i=0;i<n;i++){
  let a=at(i-1),b=at(i+1),r=pts[i],h=Math.atan2(b.z-a.z,b.x-a.x)
  Object.assign(r,{h,c:Math.cos(h),d:Math.sin(h),grade:(b.y-a.y)/(2*ds)})
 }
 for(let r of pts){
  r.k=angle(at(r.i+4).h-at(r.i-4).h)/(ds*8)
  r.w=user?user.width/2:4.65+Math.min(1.0,Math.abs(r.k)*16)
  r.kerb=user?0:Math.abs(r.k)>.013?Math.sign(r.k):0
  r.run=user?.88:1.8+Math.min(1.45,Math.abs(r.k)*27)
 }
 if(!user){
  // Cap offsets at the local radius, with a smooth lead-in and exit.
  const margins=pts.map(r=>{
   const radius=ds/Math.max(.00001,Math.abs(angle(at(r.i+1).h-r.h)),Math.abs(angle(r.h-at(r.i-1).h)))
   return Math.min(r.run+r.w,Math.max(4.65,radius*.90-.34))
  })
  for(let r of pts){
   let edge=margins[r.i]
   for(let j=-32;j<=32;j++)edge=Math.min(edge,margins[mod(r.i+j,n)]+Math.abs(j)*ds*.20)
   r.w=Math.min(r.w,edge-1.05);r.run=edge-r.w
  }
 }
 const local={at}
 for(const r of pts){r.line=lineAt(local,r.i);r.pool=clamp((.58*Math.sin(r.s*.117)+.42*Math.sin(r.s*.234+1)-.38)*2,0,1)}
 function locate(x,z,hint=null){
  let best=Infinity,idx=0
  let low=hint===null?0:hint-7,high=hint===null?n:hint+8
  for(let i=low;i<high;i++){let r=at(i),q=(x-r.x)**2+(z-r.z)**2;if(q<best){best=q;idx=r.i}}
  let r=at(idx),dx=x-r.x,dz=z-r.z
  return {r,off:dz*r.c-dx*r.d,s:r.s+dx*r.c+dz*r.d}
 }
 const turns=user?[]:(layout?[[365,325],[666,280],[752,308],[857,236],[920,277],[875,385],[496,390],[812,491],[580,550]]:[[362,345],[142,331],[663,280],[752,308],[857,236],[920,277],[841,438],[811,396],[496,390],[812,491],[580,550]]).map(q=>locate(...world(...q)).r.i).sort((a,b)=>a-b)
 const cross=(i,side=0)=>{let r=at(i);return [r.x-r.d*side,r.y,r.z+r.c*side]}
 return {n,ds,length,pts,at,locate,cross,turns,layout,user,label:user?.name,code:user?.code}
}
