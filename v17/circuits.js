import {buildTrack} from './track.js'
import {routes} from './tracks/routes.js'

export const venues=[
 ['blue','智电汉卡 · 蓝区','武汉 · 1.3'],
 ['full','智电汉卡 · 全场','武汉 · 1.3'],
 ['hikc','孝感 HIKC','孝感 · 实景 1.8']
]
export function circuit(layout){
 if(layout<2)return buildTrack(layout)
 const [id,label,version]=venues[layout-2],data=routes[id]
 const t=buildTrack(layout,{points:data.points,width:id==='hikc'?10:8,floor:(x,z,y)=>y})
 const turns=data.turns.map(s=>Math.round(t.n*s/data.length)%t.n)
 return Object.assign(t,{id,label,version,user:null,code:id+'-'+(id==='hikc'?'18':'13'),turns,gates:data.gates})
}
export async function unpack(file){
 const r=await fetch(new URL('./tracks/'+file+'.gz',import.meta.url))
 if(!r.ok)throw Error(file+' 下载失败 '+r.status)
 let b=await r.arrayBuffer()
 if(new Uint8Array(b)[0]===31){
  const stream=new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))
  b=await new Response(stream).arrayBuffer()
 }
 return b
}
