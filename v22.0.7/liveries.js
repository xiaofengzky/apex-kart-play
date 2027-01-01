import {decodeDDS} from './dds.js'

const layouts={
 fx7:{'body.dds':'BODY','body_2.dds':'body2','body_3.dds':'floor','ac_gas_tank.dds':'GAS_TANK','numpad.dds':'NumPad'},
 acfl:{'body.dds':'BODY','ac_chassis.dds':'CHASSIS','rims.dds':'RIMS'},
 kz:{'fronts.dds':'WCEXTRA3','sidepods.dds':'WCEXTRA2','extras.dds':'plasticos'}
}
const factory=['discoverer_rental_kart/1','acfl_gokart/mclorange','TRKG_kart206/2066','reg_otk_kz/1']
const family=m=>m===0?'fx7':m===3?'kz':'acfl'
const $=id=>document.getElementById(id)
const choices=new Map(),targets=new WeakMap()
let vehicle='0',model=0,revision=0,fourKey='2'
const key=m=>m===0?'0-fx7':m===2?fourKey:String(m)
export function skinId(m){
 const id=key(m)
 if(!choices.has(id)){
  let saved
  try{saved=localStorage.getItem('apex25.skin.'+id)}catch{}
  choices.set(id,saved||factory[m])
 }
 return choices.get(id)
}
function choose(id){
 choices.set(vehicle,id)
 try{localStorage.setItem('apex25.skin.'+vehicle,id)}catch{}
 document.dispatchEvent(new CustomEvent('apex:skin',{detail:model}))
 highlight()
}

// Public release rows contain same-origin, version-relative, content-addressed
// WebPs. No runtime bridge to a PC or third-party image host is required.
const pack=new URL('./liveries/',import.meta.url)
let published,local
function publishedRows(){
 if(!published)published=fetch(new URL('index.json',pack),{mode:'same-origin',redirect:'error'}).then(async r=>{
  if(!r.ok)throw Error('Livery index: '+r.status)
  const url=(name,prefix)=>{
   if(typeof name!=='string'||!new RegExp('^'+prefix+'-[a-f0-9]{24}\\.webp$').test(name))throw Error('Unknown livery asset')
   return new URL(name,pack).href
  }
  return (await r.json()).map(({id,name,family,preview,files})=>({
   id,name,family,format:'webp',preview:url(preview,'p'),
   files:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,url(v,'t')]))
  }))
 }).catch(()=>{published=null;return []}) // retry when the picker is reopened
 return published
}
function localRows(){
 if(!local)local=document.querySelector('meta[name="apex-skins"]')&&/^(127\.0\.0\.1|localhost)$/.test(location.hostname)
  ?fetch('/__ac_skins__/index.json',{cache:'no-store'}).then(r=>r.ok?r.json():[]).catch(()=>[])
  :Promise.resolve([])
 return local
}
async function sourceRows(){
 const [online,installed]=await Promise.all([publishedRows(),localRows()])
 // A local preview may expose extra installed skins; do not double-list the
 // authorized set or prefer a PC-only absolute URL over its offline copy.
 return [...new Map([...installed,...online].map(row=>[row.id,row])).values()]
}
let db
async function library(action,write=false){
 if(!db)db=new Promise((resolve,reject)=>{
  const r=indexedDB.open('apex-kart-skins',1)
  r.onupgradeneeded=()=>r.result.createObjectStore('dds')
  r.onerror=()=>reject(r.error)
  r.onsuccess=()=>resolve(r.result)
 })
 const connection=await db
 return new Promise((resolve,reject)=>{
  const tx=connection.transaction('dds',write?'readwrite':'readonly')
  const req=action(tx.objectStore('dds'))
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error)
 })
}
function validDDS(buffer){
 if(buffer.byteLength<128||buffer.byteLength>24*1024*1024)return false
 const d=new DataView(buffer)
 return d.getUint32(0,true)===0x20534444&&d.getUint32(12,true)<=4096&&d.getUint32(16,true)<=4096
}
async function bitmap(data){
 if(!validDDS(data))throw Error('无效的 DDS 文件')
 const img=decodeDDS(data,{opaque:true})
 if(!img)throw Error('不支持的 DDS 格式')
 const max=matchMedia('(pointer:coarse)').matches?1024:2048
 const scale=Math.min(1,max/Math.max(img.width,img.height))
 return createImageBitmap(new ImageData(img.data,img.width,img.height),{
  resizeWidth:Math.max(1,Math.round(img.width*scale)),resizeHeight:Math.max(1,Math.round(img.height*scale)),resizeQuality:'high'
 })
}
// 125 and 206 share UVs. Read only the diffuse images of the other
// supplied chassis, without instantiating a duplicate vehicle or driver.
async function bundled(id,images,skip=new Set()){
 const {fetchLocalGz}=await import('./kart-rig.js')
 const bytes=await fetchLocalGz(id===factory[1]?'125':'206')
 const size=new DataView(bytes).getUint32(12,true)
 const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,size)))
 for(const mat of gltf.materials){
  if(!Object.values(layouts.acfl).includes(mat.name)||skip.has(mat.name))continue
  const texture=gltf.textures[mat.pbrMetallicRoughness.baseColorTexture.index]
  const image=gltf.images[texture.extensions.EXT_texture_webp.source]
  const view=gltf.bufferViews[image.bufferView]
  const data=new Uint8Array(bytes,28+size+(view.byteOffset||0),view.byteLength)
  images.set(mat.name,await createImageBitmap(new Blob([data],{type:image.mimeType})))
 }
}
async function load(m,id,images,signal){
 if(id===factory[m])return // baked into this chassis; no download or quality loss
 const type=family(m),imported=id.startsWith('import/'+type+'/')
 const row=imported?null:(await sourceRows()).find(v=>v.id===id&&v.family===type)
 // Retain cross-chassis factory fallback if the catalogue is unavailable.
 if(!row&&!imported&&factory.includes(id)&&m!==3)return bundled(id,images)
 // The 206 has no separate rim or chassis DDS. Preserve the complete factory
 // look when it is applied to a 125, using the existing 206 model for those slots.
 if(m===1&&id===factory[2]&&row)
  await bundled(id,images,new Set(Object.keys(row.files).map(k=>layouts.acfl[k])))
 const files=imported?await library(s=>s.get(id)):row?.files
 if(!files)throw Error('未找到这个涂装')
 for(const [file,name] of Object.entries(layouts[type])){
  const source=files[file]
  if(!source)continue
  if(signal.aborted)return
  const response=typeof source==='string'?await fetch(source,{signal,mode:'same-origin',redirect:'error',cache:row?.format==='webp'?'default':'no-store'}):source
  if(response.ok===false)throw Error('涂装下载失败')
  images.set(name,row?.format==='webp'?await createImageBitmap(await response.blob()):await bitmap(await response.arrayBuffer()))
 }
 if(!images.size)throw Error('涂装与底盘不匹配')
}
function clear(state){
 for(const [material,original] of state.base)material.map=original
 for(const texture of state.maps.values()){
  texture.dispose()
  texture.image.close()
 }
 state.maps.clear()
}
export function releaseSkin(root){
 const state=targets.get(root)
 if(!state)return
 state.request?.abort()
 clear(state)
 targets.delete(root)
}
export async function paint(root,m){
 if(!root)return
 const id=skinId(m)
 let state=targets.get(root)
 if(!state){
  if(id===factory[m])return
  const base=new Map(),names=Object.values(layouts[family(m)])
  root.traverse(o=>{
   if(o.isMesh&&(names.includes(o.material.name)||(m===0&&o.material.name==='engine_in'))&&o.material.map)base.set(o.material,o.material.map)
  })
  if(!base.size)return
  state={base,maps:new Map()};targets.set(root,state)
 }
 state.request?.abort()
 const request=state.request=new AbortController(),images=new Map()
 const status=$('skinStatus')
 if(m===model&&id!==factory[m])status.textContent='正在装配涂装…'
 try{
  const T=await import('./lib/three.module.min.js')
  await load(m,id,images,request.signal)
  if(request.signal.aborted)return
  clear(state)
  for(const [material,original] of state.base){
   const name=m===0&&material.name==='engine_in'?'body2':material.name
   if(!images.has(name))continue
   if(!state.maps.has(name)){
    const map=new T.Texture(images.get(name))
    map.colorSpace=original.colorSpace
    map.wrapS=original.wrapS;map.wrapT=original.wrapT
    map.flipY=false;map.anisotropy=original.anisotropy;map.needsUpdate=true
    state.maps.set(name,map)
   }
   material.map=state.maps.get(name)
  }
  if(m===model)status.textContent='已装配 · 自动保存'
 }catch(error){
  if(request.signal.aborted)return
  clear(state)
  if(m===model)status.textContent='涂装不可用，已显示原装'
  console.warn('Livery:',error.message)
 }finally{
  for(const [name,image] of images)if(state.maps.get(name)?.image!==image)image.close()
 }
}

const label=id=>({
 'discoverer_rental_kart/1':'FX7 #1 原装',
 'TRKG_kart206/2066':'TRKG 206',
 'acfl_gokart/mclorange':'McL Orange',
 'acfl_gokart/mclaren':'McLaren',
 'reg_otk_kz/1':'#1 Tony Kart',
 'reg_otk_kz/v':'#V · Bahrain'
})[id]
function highlight(){
 for(const button of $('skinList').children)button.setAttribute('aria-pressed',button.dataset.skin===skinId(model))
}
async function list(){
 const token=++revision,type=family(model),stock=factory[model]
 const rows=new Map()
 for(const id of (model===3||model===0?[stock]:[stock,model===1?factory[2]:factory[1]]))rows.set(id,{id,name:label(id)})
 const [local,custom]=await Promise.all([sourceRows(),library(s=>s.getAllKeys()).catch(()=>[])])
 if(token!==revision)return
 for(const row of local)if(row.family===type)rows.set(row.id,row)
 for(const id of custom)if(id.startsWith('import/'+type+'/'))rows.set(id,{id,name:id.split('/').at(-1)})
 const grid=$('skinList')
 grid.replaceChildren()
 for(const {id,name,preview} of rows.values()){
  const b=document.createElement('button'),title=document.createElement('span')
  b.dataset.skin=id
  const text=label(id)||name.charAt(0).toUpperCase()+name.slice(1)
  title.textContent=text
  if(preview){
   const img=document.createElement('img')
   img.loading='lazy';img.alt='';img.src=preview
   if(type==='kz'||id===factory[2])img.className='wideShot'
   b.append(img)
  }else{
   const mark=document.createElement('b')
   mark.textContent=id===stock?'原装':id.startsWith('import/')?'DDS':'内置'
   b.append(mark)
  }
  b.append(title);b.title=text
  b.onclick=()=>choose(id)
  grid.append(b)
 }
 $('skinCount').textContent=rows.size+' 款'
 $('skinStatus').textContent=type==='kz'?'KZ · 前鼻 / 侧箱':'125 / 4T · 车身 / 车架 / 轮圈'
 highlight()
 const selected=grid.querySelector('[aria-pressed=true]')
 grid.scrollTop=selected?selected.offsetTop-grid.firstElementChild.offsetTop:0
}
export function skinVehicle(m,selected,mod){
 const changed=fourKey!==selected
 model=m;vehicle=m===0?'0-fx7':selected
 if(m===2)fourKey=selected
 const picker=$('skinPicker')
 picker.hidden=!!mod||!document.querySelector('meta[name="apex-cars"]')
 if(picker.hidden)picker.open=false
 if(changed&&m===2)document.dispatchEvent(new CustomEvent('apex:skin',{detail:m}))
}
export function bindSkins(){
 const picker=$('skinPicker'),input=$('skinFiles')
 picker.ontoggle=()=>{if(picker.open)list()}
 $('importSkin').onclick=()=>input.click()
 input.onchange=async()=>{
  const files=Array.from(input.files)
  input.value=''
  if(!files.length)return
  const type=family(model),slot=vehicle
  const group={}
  for(const file of files){
   const key=file.name.toLowerCase()
   if(Object.hasOwn(layouts[type],key))group[key]=file
  }
  try{
   if(type==='kz'?!group['fronts.dds']||!group['sidepods.dds']:!group['body.dds'])
    throw Error(type==='kz'?'请选择 fronts.dds 和 sidepods.dds':'请选择 BODY.dds')
   const name=prompt('涂装名称（同名会替换）','')?.trim().replaceAll('/','-').slice(0,32)
   if(!name)return
   for(const f of Object.values(group)){
    if(f.size>24*1024*1024)throw Error('单张贴图上限 24 MB')
    const image=await bitmap(await f.arrayBuffer());image.close()
   }
   const id='import/'+type+'/'+name
   await library(s=>s.put(group,id),true)
   if(vehicle!==slot)return
   await list()
   if(vehicle===slot){
    document.dispatchEvent(new Event('apex:skin-import'))
    choose(id)
   }
  }catch(error){$('skinStatus').textContent=error.message||'无法保存，请检查浏览器空间'}
 }
}
