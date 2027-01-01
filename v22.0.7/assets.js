// Bound a complete read, including a stalled response body. Track preloads
// can be cancelled by their caller without starting a fresh request.
export async function binary(url,{signal,priority='auto',timeout=30000}={}){
 const name=new URL(url).pathname.split('/').pop()
 for(let attempt=0;attempt<2;attempt++){
  if(signal?.aborted)throw signal.reason||new DOMException('Cancelled','AbortError')
  const ctl=new AbortController(),cancel=()=>ctl.abort()
  signal?.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(cancel,timeout)
  try{
   const r=await fetch(url,{signal:ctl.signal,priority,cache:attempt?'reload':'default'})
   if(ctl.signal.aborted)throw new DOMException('Cancelled','AbortError')
   if(!r.ok)throw Error('HTTP '+r.status)
   const bytes=await r.arrayBuffer()
   if(!bytes.byteLength||/text\/html/i.test(r.headers.get('content-type')||''))throw Error('资源内容异常')
   return bytes
  }catch(e){
   if(signal?.aborted)throw e
   if(attempt||globalThis.navigator?.onLine===false)
    throw Error(name+' · '+(ctl.signal.aborted?'下载超时':/^HTTP |资源内容/.test(e.message)?e.message:'网络连接中断'))
  }finally{
   clearTimeout(timer)
   signal?.removeEventListener('abort',cancel)
  }
 }
}

// Safari may lack gzip stream support, or the host may already have decoded
// the response. Load the bundled inflater only if the native path fails.
export async function inflateAsset(bytes){
 const src=new Uint8Array(bytes)
 if(src[0]!==31||src[1]!==139)return bytes
 if(src.length<18)throw Error('压缩文件不完整')
 const size=new DataView(bytes).getUint32(src.length-4,true)
 if(!size||size>64*1024*1024)throw Error('压缩文件大小异常')
 if(typeof DecompressionStream==='function'){
  try{
   const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
   const data=await new Response(stream).arrayBuffer()
   if(data.byteLength===size)return data
  }catch{}
 }
 const {Inflate}=await import('./lib/pako-inflate.js')
 const inflater=new Inflate({windowBits:31,chunkSize:65536})
 const out=new Uint8Array(size)
 let offset=0
 inflater.onData=chunk=>{out.set(chunk,offset);offset+=chunk.length}
 for(let i=0;i<src.length;i+=262144){
  if(i)await new Promise(done=>setTimeout(done,0))
  if(!inflater.push(src.subarray(i,i+262144),i+262144>=src.length))throw Error('解压失败，请重试')
 }
 if(inflater.err||offset!==size)throw Error('压缩文件不完整')
 return out.buffer
}
export async function modelAsset(url,options){
 const bytes=await inflateAsset(await binary(url,options))
 if(bytes.byteLength<12||new DataView(bytes).getUint32(0,true)!==0x46546c67||new DataView(bytes).getUint32(8,true)!==bytes.byteLength)throw Error('车模文件不完整')
 return bytes
}
