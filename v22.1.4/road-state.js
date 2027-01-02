import * as T from './lib/three.module.min.js'
import {clamp} from './track.js'

// One small world-space texture shared by all asphalt batches. Red and
// green carry the current pass history. Blue stores static repair details.
export function roadState(track,extent){
 const size=384,bytes=new Uint8Array(size*size*4)
 const map=new T.DataTexture(bytes,size,size)
 map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true
 if(!track?.id)return {map,update(){}}
 const scale=size/extent.z
 const base=document.createElement('canvas')
 base.width=base.height=size
 const ctx=base.getContext('2d')
 ctx.scale(scale,scale);ctx.translate(-extent.x,-extent.y)
 // Reverse practice shares the original grid boxes and pavement repairs.
 const dir=track.reverse?-1:1,rotation=track.reverse?Math.PI:0
 // Oil drops at alternating grid boxes. Repaired strips and short branching
 // joints break up the aggregate at isolated, repeatable sites.
 for(let i=0;i<14;i++){
  const r=track.at(-dir*Math.round((4+i*3.7)/track.ds))
  ctx.save();ctx.translate(r.x,r.z);ctx.rotate(r.h+rotation)
  ctx.translate(0,i%2?1.5:-1.5)
  ctx.fillStyle='rgba(0,0,130,.85)'
  for(let j=0;j<6;j++){
   ctx.beginPath();ctx.ellipse(Math.sin(i*31+j)*.48,Math.cos(j*7)*.22,.15+j*.032,.12,i,0,Math.PI*2);ctx.fill()
  }
  ctx.restore()
 }
 for(let i=47;i<track.n;i+=67+(i%23)){
  const r=track.at(dir*i)
  ctx.save();ctx.translate(r.x,r.z);ctx.rotate(r.h+rotation+.15*Math.sin(i));ctx.translate(0,r.w*.59*Math.sin(i*8))
  ctx.fillStyle='rgb(0,0,48)';ctx.strokeStyle='rgb(0,0,115)';ctx.lineWidth=.095
  ctx.beginPath();ctx.rect(-1.55,-.7,3.1+i%3,1.25);ctx.fill();ctx.stroke()
  for(const sign of [-1,1]){
   ctx.beginPath();ctx.moveTo(0,0)
   for(let j=1;j<13;j++)ctx.lineTo(j*.26*sign,Math.sin(j*43+i)*.28+j*.065)
   ctx.stroke()
  }
  ctx.restore()
 }
 const pixels=ctx.getImageData(0,0,size,size).data
 for(let j=2;j<bytes.length;j+=4)bytes[j]=pixels[j]*pixels[j+1]/255
 let prev=-1,ref
 function update(k,quality,replay){
  const m=replay?null:track.marks,n=track.n,e=k.env
  if(ref===m&&prev<=e.time&&e.time-prev<(quality?.36:.8))return
  prev=e.time;ref=m
  for(let j=0;j<bytes.length;j+=4)bytes[j]=bytes[j+1]=0
  if(m&&m.length>=5*n)for(let i=0;i<n;i++){
   if(!m[2*i]&&!m[3*n+i])continue
   const r=track.at(i),off=m[2*i+1],wash=Math.max(0,e.wash-m[4*n+i])
   const rubber=m[2*i]*Math.exp(-wash*.009),dry=m[3*n+i]*Math.exp(-wash*.32)
   const u=(r.x-r.d*off-extent.x)*scale,v=(r.z+r.c*off-extent.y)*scale
   const radius=Math.ceil(1.25*scale)
   for(let y=Math.max(0,Math.floor(v)-radius);y<=Math.min(size-1,v+radius);y++){
    for(let x=Math.max(0,Math.floor(u)-radius);x<=Math.min(size-1,u+radius);x++){
     const p=(x+y*size)*4
     const a=255*clamp(1-((x+.5-u)**2+(y+.5-v)**2)/(1.56*scale*scale),0,1)
     bytes[p]=Math.max(bytes[p],rubber*a)
     bytes[p+1]=Math.max(bytes[p+1],dry*a)
    }
   }
  }
  map.needsUpdate=true
 }
 return {map,update}
}
