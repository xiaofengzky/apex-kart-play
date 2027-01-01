// RAF timestamps follow the display clock. Keep the fractional remainder
// so e.g. a 90 FPS request on a 120 Hz display does not collapse to 60.
export function frameGate(){
 let next=0
 function due(time,limit){
  if(!limit)return true
  const step=1000/limit
  if(time+.4<next)return false
  next=next&&time-next<step?next+step:time+step
  return true
 }
 due.reset=()=>{next=0}
 return due
}

export function performanceMeter(world,play){
 const forced=new URLSearchParams(location.search).get('perf')==='1'
 const out=document.createElement('output')
 out.className='perfStats'
 out.hidden=true
 out.setAttribute('aria-live','off')
 play.append(out)
 let last,elapsed,samples
 function measure(info){
  const now=performance.now()
  if(last){
   samples.push(now-last)
   elapsed+=now-last
   if(elapsed>=1500){
    samples.sort((a,b)=>a-b)
    const p95=samples[Math.ceil(samples.length*.95)-1]
    out.textContent=(samples.length*1000/elapsed).toFixed(1)+' FPS   P95 '+p95.toFixed(1)+' ms\n'+
     world.width+'×'+world.height+'   '+info.calls+' 次   '+Math.round(info.triangles/1000)+'k 面'
    samples=[];elapsed=0
   }
  }
  last=now
 }
 return enabled=>{
  // Respect external profilers, including the original private ?perf=1 script.
  if(world.frameMeter&&world.frameMeter!==measure)return
  out.hidden=!enabled&&!forced
  world.frameMeter=out.hidden?null:measure
  samples=[];elapsed=last=0
  out.textContent='采样中…'
 }
}
