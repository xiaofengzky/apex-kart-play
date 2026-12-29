// Single-lap distance alignment. GPX lab coordinates are never sent to a server.
const num=s=>s==null||String(s).trim()===''?NaN:Number(s)
function seconds(s){
 if(Number.isFinite(num(s)))return num(s)
 if(/^\d*:?\d+:\d+(\.\d+)?$/.test(s))return s.split(':').reduce((t,n)=>t*60+Number(n),0)
 return Date.parse(s)/1000
}
function rowsCSV(text){
 const lines=text.trim().split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('#'))
 const sep=lines[0]?.includes(';')?';':lines[0]?.includes('\t')?'\t':','
 const fields=s=>s.split(sep).map(x=>x.trim().replace(/^"|"$/g,''))
 const head=fields(lines.shift()||'').map(k=>k.toLowerCase().replace(/[ _()\[\]\/.-]/g,''))
 const idx=re=>head.findIndex(s=>re.test(s))
 const t=idx(/^(timestamp|elapsed|time|时间|用时|秒|时间戳)/),x=idx(/^(lon|lng|经度)/),y=idx(/^(lat|纬度)/)
 const d=idx(/^(distance|dist|里程|距离|s米)/),s=idx(/^(speed|速度|车速|kmh|vkmh)/)
 return lines.map(l=>{const f=fields(l)
  return {time:seconds(f[t]||'')*(/ms|毫秒/.test(head[t])?.001:1),lat:num(f[y]),lon:num(f[x]),dist:num(f[d])*(/km|公里/.test(head[d])?1000:1),speed:num(f[s])*(/ms$|mps/.test(head[s])?3.6:1)}
 })
}
export function parseGPS(text,length){
 let rows
 if(text.trim().startsWith('<')){
  const xml=new DOMParser().parseFromString(text,'application/xml')
  if(xml.querySelector('parsererror'))throw Error('GPX 文件无法解析')
  rows=Array.from(xml.getElementsByTagNameNS('*','trkpt'),p=>{
   const child=n=>p.getElementsByTagNameNS('*',n)[0]?.textContent
   return {time:seconds(child('time')||''),lat:num(p.getAttribute('lat')),lon:num(p.getAttribute('lon')),speed:num(child('speed'))*3.6}
  })
 }else rows=rowsCSV(text)
 if(rows.length<6||rows.length>100000)throw Error('请导入一整圈带时间的 GPX 或 CSV，至少 6 个采样点')
 let prev,raw=[],total=0,start=rows[0].time
 let scale=start>1e11?.001:1
 for(let r of rows){
  if(!Number.isFinite(r.time))throw Error('缺少时间，CSV 表头请用 time_s、distance_m、speed_kmh')
  if(prev){
   let dt=(r.time-prev.time)*scale
   if(dt<0)throw Error('请按时间顺序导入单圈数据')
   if(!dt)continue
   let delta=Number.isFinite(r.dist)?r.dist-prev.dist:Math.hypot((r.lat-prev.lat)*111195,(r.lon-prev.lon)*111195*Math.cos(r.lat*Math.PI/180))
   if(!Number.isFinite(delta)||delta<0)throw Error('请提供递增的距离或有效经纬度')
   total+=delta
  }
  raw.push([(r.time-start)*scale,0,0,0,total,0,r.speed]);prev=r
 }
 if(total<length*.70||total>length*1.30||raw.length<6||raw.at(-1)[0]<1)throw Error('轨迹长约 '+Math.round(total)+' 米，请选择相应布局，从起终点截取完整一圈')
 raw.forEach((p,i)=>{
  const a=raw[Math.max(0,i-2)],b=raw[Math.min(raw.length-1,i+2)]
  if(!(p[6]>=0))p[6]=(b[4]-a[4])*3.6/(b[0]-a[0])
 })
 for(const p of raw)p[4]*=length/total
 return {gps:true,points:raw,time:raw.at(-1)[0],length:total}
}
