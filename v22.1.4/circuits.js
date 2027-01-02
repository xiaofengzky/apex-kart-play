import {binary,inflateAsset} from './assets.js'
import {buildTrack} from './track.js'
import {routes} from './tracks/routes.js'

export const venues=[
 ['blue','智电汉卡 · 蓝区','武汉 · 1.3'],
 ['full','智电汉卡 · 全场','武汉 · 1.3'],
 ['hikc','孝感 HIKC','孝感 · 实景 1.8']
]
export const layoutCount=9
export function circuit(layout){
 if(!venues[layout-2])return buildTrack(layout)
 const [id,label,version]=venues[layout-2],data=routes[id]
 const t=buildTrack(layout,{points:data.points,width:id==='hikc'?10:8,floor:(x,z,y)=>y})
 const turns=data.turns.map(s=>Math.round(t.n*s/data.length)%t.n)
 return Object.assign(t,{id,label,version,user:null,code:id+'-'+(id==='hikc'?'18':'13'),turns,gates:data.gates})
}
// Keep only compressed responses for the selected venue. No GLTF parsing or
// decompression competes with orbit controls while the garage is visible.
const downloads=new Map()
export function venueParts(id){return id==='hikc'||id==='hanjiang'?[id]:[id,'venue']}
function download(file,background){
 if(downloads.has(file))return downloads.get(file).promise
 const controller=new AbortController()
 const entry={controller,background}
 entry.promise=binary(new URL('./tracks/'+file+'.gz',import.meta.url),{
  signal:controller.signal,priority:background?'low':'auto'
 }).then(bytes=>{entry.complete=true;return bytes}).catch(e=>{
  if(downloads.get(file)===entry)downloads.delete(file)
  throw e
 })
 downloads.set(file,entry)
 return entry.promise
}
export function cancelTrack(){
 for(const [file,entry] of downloads)if(!entry.complete){
  downloads.delete(file)
  entry.controller.abort()
 }
}
export async function stageTrack(t,progress){
 const files=t?.id?venueParts(t.id).map(name=>name+'.glb'):[]
 if(t?.id&&!t.field)files.push(t.id+'.field')
 for(const [file,entry] of downloads){
  if(!files.includes(file)){
   downloads.delete(file)
   if(entry.background)entry.controller.abort()
  }
 }
 let done=0
 if(files.length)progress?.(0,files.length)
 await Promise.all(files.map(async file=>{
  const pending=download(file,!progress)
  if(progress)downloads.get(file).background=false
  await pending
  progress?.(++done,files.length)
 }))
}
export async function unpack(file){
 const cached=downloads.get(file)
 if(cached)cached.background=false
 const promise=cached?.promise??download(file,false)
 try{
  const data=await inflateAsset(await promise)
  if(file.endsWith('.glb')&&(data.byteLength<12||new DataView(data).getUint32(0,true)!==0x46546c67||
    new DataView(data).getUint32(8,true)!==data.byteLength))throw Error(file+' 文件不完整')
  return data
 }catch(e){
  if(downloads.get(file)?.promise===promise)downloads.delete(file)
  throw e
 }
}
