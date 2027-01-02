import {clamp,mix} from './track.js'
import {tyreLabels} from './dynamics.js'
import {parseGPS} from './gps.js'
import {skies,lights} from './conditions.js'
const blue='#72baff',orange='#ffa473',ice='#7edfff'
const n=v=>Math.abs(v)<.05?'0.0':v.toFixed(1),delta=t=>(t>=0?'+':'')+t.toFixed(3)
export function align(lap){
 const sorted=[]
 for(const p of lap.points)if(!sorted.length||p[4]>sorted.at(-1)[4])sorted.push(p)
 return (x,i=0)=>{
  let l=0,h=sorted.length-1
  while(h-l>1){const m=(l+h)>>1;if(sorted[m][4]<x)l=m;else h=m}
  const a=sorted[l],b=sorted[h],f=clamp((x-a[4])/(b[4]-a[4]||1),0,1)
  return mix(a[i]??0,b[i]??0,f)
 }
}
export function zones(t){
 let turns=t.turns.map(i=>t.at(i).s)
 if(!turns.length)turns=Array.from({length:6},(_,j)=>t.length*(j+.5)/6)
 let edges=[0,...turns.slice(1).map((s,i)=>(s+turns[i])/2),t.length]
 return turns.map((s,j)=>({s,a:edges[j],b:edges[j+1],label:(t.turns.length?'T':'S')+(j+1)}))
}
export function summary(f,z){
 let min=Infinity,brake=null,gas=null,slow=z.a
 for(let x=Math.max(z.a,z.s-28);x<Math.min(z.s+28,z.b);x+=.5){
  if(f(x,6)<min){slow=x;min=f(x,6)}
 }
 for(let x=Math.max(z.s-85,z.a);x<slow;x+=.5)if(f(x,8)>.08){brake=x;break}
 let low=false
 for(let x=Math.max(z.a,slow-15);x<z.b;x+=.5){
  const g=f(x,7)
  if(g<.46)low=true
  if(low&&g>.6){gas=x;low=false;if(x>=slow-2)break}
 }
 return {min,brake,gas,exit:f(Math.min(z.b,z.s+24),6),time:f(z.b)-f(z.a)}
}
export function theory(items,t){
 const F=items.filter(x=>!x.gps&&!x.session).map(align)
 return F.length?zones(t).reduce((sum,z)=>sum+Math.min(...F.map(f=>f(z.b)-f(z.a))),0):0
}
// Distance-weighted comparison. A driver, line or sensor difference is not
// enough evidence to rewrite the engine curve or friction coefficients.
export function speedError(f,g,length){
 let sum=0,absolute=0,squares=0,peak=0,at=0
 const samples=Math.ceil(length)
 for(let i=0;i<samples;i++){
  const s=(i+.5)*length/samples,d=f(s,6)-g(s,6)
  sum+=d;absolute+=Math.abs(d);squares+=d*d
  if(Math.abs(d)>Math.abs(peak)){peak=d;at=s}
 }
 return {bias:sum/samples,mae:absolute/samples,rms:Math.sqrt(squares/samples),peak,at}
}
const corners=['左前','右前','左后','右后']
const wheelChannels=(key,start,unit)=>corners.map((label,i)=>[label+key,start+i,unit])
const advanced=[['发动机',12,'rpm'],['制动盘',38,'°C'],['离合转差',39,'rpm'],
 ['前轮滑移强度',40,'%'],['后轮滑移强度',41,'%'],['左后离地',42,'mm'],['右后离地',43,'mm'],
 ...wheelChannels('载荷',25,'N'),...wheelChannels('水膜',52,'%'),...wheelChannels('胎温',56,'°C'),...wheelChannels('胎压',60,'bar')]
const response=[['燃油',66,'L'],['离合器',67,'°C'],['趴车程度',68,''],['后轴跳动',69,''],['后轴拖拽',74,''],
 ...wheelChannels('胎内气温',75,'°C'),...wheelChannels('胎体温度',79,'°C'),...wheelChannels('磨平程度',83,''),...wheelChannels('接地面积',87,'cm²')]
export function lapCSV(lap){
 const columns=[0,4,6,7,8,9,10,11,12,1,2,33]
 let header='time_s,distance_m,speed_kmh,gas,brake,steer_rad,lat_g,long_g,rpm,x_m,z_m,gear'
 if(lap.real){
  columns.push(38,39,40,41,42,43,64)
  header+=',disc_C,clutch_delta_rpm,front_scrub_pct,rear_scrub_pct,lift_LR_mm,lift_RR_mm,brake_factor'
  if(lap.points[0]?.length>=92){
   columns.push(66,67,68,69,70,71,74)
   header+=',fuel_L,clutch_C,tuck,axle_hop,body_forward_m,body_right_m,axle_bind'
   for(const [name,start] of [['air_C',75],['core_C',79],['flat',83],['patch_cm2',87]]){
    for(const [i,pos] of ['LF','RF','LR','RR'].entries()){
     columns.push(start+i);header+=','+pos+'_'+name
    }
   }
  }
  for(const [name,start] of [['load_N',25],['film_pct',52],['temp_C',56],['pressure_bar',60]]){
   for(const [i,pos] of ['LF','RF','LR','RR'].entries()){
    columns.push(start+i);header+=','+pos+'_'+name
   }
  }
 }
 return [header,...lap.points.map(p=>columns.map(i=>p[i]).join(','))].join('\n')
}
function text(el,txt){el.textContent=txt;return el}
function opt(sel,value,label){let o=document.createElement('option');o.value=value;text(o,label);sel.append(o)}
export function review({el,t,items,tapes,fmt,run,replay,choose,storeTape,clip,legacy,drill,raceReview=false}){
 const $=id=>el.querySelector('#'+id)
 const saved=[...items]
 if(legacy&&!items.some(v=>v.time===legacy.time))items.push({...legacy,legacy:true})
 const name=(v,i)=>v.raceLap?'比赛有效圈 '+v.raceLap+' · '+fmt(v.time):v.race&&v.session?'整场比赛回放 · '+fmt(v.time):v.attempt?'上次练习 T'+(v.corner+1)+' · '+fmt(v.time):v.demo?'模拟 '+(2-i)+' · '+fmt(v.time):v.gps?'GPS · '+fmt(v.time):v.legacy?(v.version||'V14')+' · '+fmt(v.time):
  v.session?(v===clip?'本次驾驶':'已存回放 '+new Date(v.stamp).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))+' · '+fmt(v.time):
  ((i<0?'历史圈':v.time===run.pb?.time?'最佳':'圈 '+(saved.length-i))+' · '+fmt(v.time)+' · '+lights[v.light??0]+' '+skies[v.weather??0]+' · '+(tyreLabels[v.setup?.compound]||'默认胎')+' · '+(v.assist?'标准':'专业'))
 const list=[...(clip?[clip]:[]),...tapes.filter(x=>x.stamp!==clip?.stamp),...items.filter(v=>!v.legacy)]
 let z=zones(t),focus=0,pos=0,tab=0
 el.innerHTML=`<div class="strip" id="tape"><select aria-label="回放记录" id="tapes"></select><button id="playTape" class="accent">播放回放</button><button id="saveTape">保存本次</button></div>
 <div id="toastData" role="status"></div>
 <div id="analysis"><div class="strip twins"><label>本圈<select id="lapA"></select></label><label>比较<select id="lapB"></select></label></div>
 <div class="strip" id="tools"><button id="useGhost">选本圈为幽灵车</button><label class="pick">导入 GPS<input hidden type="file" id="gps" accept=".csv,.gpx"></label><button id="export">导出 CSV</button></div>
 <div id="explain"></div><div class="metrics" id="metrics"></div>
 <div id="gpsReport" class="note" hidden></div>
 <div class="strip" id="charts"></div>
 <div id="contactReadout" hidden></div>
 <div class="scope"><canvas width="790" height="280" id="curves" aria-label="按距离比较两圈，可拖动查看"></canvas><canvas id="trace" width="460" height="280" aria-label="行驶轨迹"></canvas></div>
 <div class="readings" id="legend"></div><input id="cursor" type="range" aria-label="查看距离" min="0" step=".2">
 <div id="turns" class="strip"></div><div id="loss"></div>
 <p class="note">按相邻弯标记的中点分区，首尾延伸到计时线。理论圈取同组各区最快成绩之和。刹车点按首次制动超过 8% 估算，补油点按油门从低于 46% 回到 60% 估算。距离从计时线起算。</p>
 </div><p class="note" id="help"></p>`
 const say=s=>text($('toastData'),s)
 for(const [i,v] of list.entries())opt($('tapes'),i,name(v,items.indexOf(v)))
 $('tape').hidden=!list.length
 function tapeChoice(){
  const selected=list[+$('tapes').value]
  $('saveTape').hidden=!selected||(!selected.attempt&&selected!==clip)
  $('saveTape').textContent=selected?.attempt?'保存上次练习':'保存本次'
 }
 $('tapes').onchange=tapeChoice;tapeChoice()
 $('saveTape').onclick=async()=>{try{const selected=list[+$('tapes').value];await storeTape({...selected,attempt:false});say('已保存在本机的回放记录中')}catch{say('本机存储不可用，请保留当前页面')}}
 $('playTape').onclick=()=>replay(list[+$('tapes').value])
 const info='单圈 GPS 支持带时间的 GPX，或表头为 time_s、distance_m、speed_kmh 的 CSV。最近 30 个有效圈和 5 个手动保存的完整回放按车型与赛道保存在本机，所有组合共保留最近 130 条记录。'
 text($('help'),items.length?info:'跑完一个有效圈后即可逐弯分析、选择幽灵车和导入 GPS。'+info)
 $('analysis').hidden=!items.length
 if(raceReview){$('useGhost').hidden=true;$('explain').textContent='比赛有效圈复盘，不写入练习纪录。'}
 if(!items.length)return
 for(let [i,v] of items.entries()){
  opt($('lapA'),i,name(v,i));opt($('lapB'),i,name(v,i))
 }
 $('lapB').value=String(Math.max(0,items.findIndex(v=>v.time===run.pb?.time)))
 if($('lapB').value==='0'&&items.length>1)$('lapB').value='1'
 const channels=[['速度',6,'km/h'],['刹车',8,'%'],['油门',7,'%'],['转向',9,'°'],['横向 G',10,'g'],['纵向 G',11,'g'],['时间差',0,'s']]
 function button(parent,label,fn){
  const b=text(document.createElement('button'),label);b.onclick=fn;parent.append(b);return b
 }
 const buttons=channels.map(([title],i)=>button($('charts'),title,()=>{tab=i;render()}))
 const sensor=document.createElement('select')
 sensor.id='sensorChart';sensor.setAttribute('aria-label','底盘遥测通道')
 opt(sensor,'','底盘数据')
 for(const [j,ch] of advanced.entries())opt(sensor,j+channels.length,ch[0])
 channels.push(...advanced)
 if([...items,...tapes,clip].some(l=>l?.points?.[0]?.length>=92)){
  for(const [j,ch] of response.entries())opt(sensor,j+channels.length,ch[0])
  channels.push(...response)
 }
 $('charts').append(sensor)
 sensor.onchange=()=>{tab=Number(sensor.value);render()}
 const turns=z.map((zone,i)=>button($('turns'),zone.label,()=>{pos=zone.s;render()}))
 const tt=theory(saved,t)
 let A,B,F,G
 function reload(){
  A=items[+$('lapA').value];B=items[+$('lapB').value];F=align(A);G=align(B)
  $('useGhost').disabled=raceReview||!!(A.legacy||A.demo)
  $('export').disabled=!!A.legacy
  $('useGhost').textContent=run.reference?.stamp===A.stamp&&A.stamp?'恢复最佳圈幽灵':'选本圈为幽灵车'
  $('explain').textContent=raceReview?'比赛有效圈独立复盘，不计入练习纪录。':B.gps?'GPS 实长 '+n(B.length)+' m，按圈长比例对齐，仅对比速度和用时。文件只在本机读取。':A.demo?'晴天模拟示例，不写入个人成绩。可查看曲线、加载 GPS 或切换机位回放。':A.legacy||B.legacy?'旧版成绩仅供对照，动力参数已更新，成绩分开记录。':'回放可选择完整驾驶或单圈。幽灵车和实时差值跟随所选参考圈。'
  $('metrics').innerHTML='<div>本圈<b>'+fmt(A.time)+'</b></div><div>对比圈<b>'+fmt(B.time)+'</b></div><div>总差值<b>'+delta(A.time-B.time)+'</b></div><div>理论圈<b>'+fmt(tt)+'</b></div>'
  for(let i=1;i<6;i++)buttons[i].disabled=!!(B.gps||B.legacy||A.legacy)
  sensor.disabled=!A.real||B.gps||B.legacy
  const unavailable=i=>!B.real&&channels[i][1]>=38||channels[i][1]>=Math.min(A.points[0]?.length??0,B.points[0]?.length??0)
  for(const o of sensor.options)if(o.value)o.disabled=unavailable(+o.value)
  if(buttons[tab]?.disabled||tab>=buttons.length&&(sensor.disabled||unavailable(tab)))tab=0
  $('gpsReport').hidden=!B.gps
  if(B.gps){
   const d=speedError(F,G,t.length)
   $('gpsReport').textContent='本圈 − GPS　平均偏差 '+n(d.bias)+' km/h　平均绝对误差 '+n(d.mae)+' km/h　均方根误差 '+n(d.rms)+' km/h　最大偏差 '+n(d.peak)+' km/h @ '+n(d.at)+' m。请核对起点、车型、天气和走线。'
  }
  turns.forEach((b,i)=>{
   const v=z[i],loss=F(v.b)-F(v.a)-G(v.b)+G(v.a)
   b.innerHTML=v.label+'<small style="color:'+(loss>.0005?orange:loss<-.0005?blue:'#b6c4cc')+'">'+(Math.abs(loss)<.005?'0.00':(loss>0?'+':'')+loss.toFixed(2))+'</small>'
  })
  render()
 }
 $('lapA').onchange=$('lapB').onchange=reload
 $('useGhost').onclick=()=>{choose(run.reference?.stamp===A.stamp?null:A);say(run.reference?'已设为参考圈，幽灵车已开启':'已切回个人最佳圈');reload()}
 $('gps').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
   if(file.size>10e6)throw Error('单圈文件需小于 10 MB')
   const ref=parseGPS(await file.text(),t.length)
   items.push(ref);opt($('lapB'),items.length-1,name(ref));$('lapB').value=items.length-1;say('已对齐 GPS 单圈');reload()
  }catch(err){say(err.message)}
 }
 $('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([lapCSV(A)],{type:'text/csv'}))
  const a=document.createElement('a');a.href=url;a.download='APEX-'+(A.stamp||'lap')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 const c=$('curves'),ctx=c.getContext('2d'),map=$('trace').getContext('2d'),range=$('cursor')
 range.max=t.length;range.oninput=()=>{pos=+range.value;render()}
 function hit(e){
  const r=c.getBoundingClientRect()
  pos=t.length*clamp(((e.clientX-r.left)/r.width*790-58)/717,0,1);render()
 }
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);hit(e)}
 c.onpointermove=e=>{if(c.hasPointerCapture(e.pointerId))hit(e)}
 function render(){
  range.value=pos
  sensor.value=tab<buttons.length?'':String(tab)
  const readout=$('contactReadout')
  readout.hidden=!A.real
  if(A.real)readout.innerHTML=corners.map((name,i)=>{
   const load=Math.round(F(pos,25+i)),lift=i>=2?F(pos,40+i):0
   return '<div>'+name+' <b>'+load+' N</b><small>'+Math.round(F(pos,56+i))+'°C · '+F(pos,60+i).toFixed(2)+' bar</small>'+
    (lift>.1?'<strong>离地 '+n(lift)+' mm</strong>':'<small>水膜 '+Math.round(F(pos,52+i))+'%</small>')+'</div>'
  }).join('')
  focus=z.findIndex(v=>v.b>=pos);if(focus<0)focus=z.length-1
  buttons.forEach((b,i)=>b.classList.toggle('selected',i===tab))
  turns.forEach((b,i)=>b.classList.toggle('selected',i===focus))
  let [title,id,unit]=channels[tab],mul=id===7||id===8?100:id===9?180/Math.PI:1
  const value=(f,s)=>id?f(s,id)*mul:F(s)-G(s)
  let lines=id?[[F,blue],[G,orange]]:[[F,ice]],max=.01,min=0
  const series=lines.map(([f,col])=>{
   const y=Array.from({length:721},(_,i)=>value(f,i*t.length/720))
   max=Math.max(max,...y);min=Math.min(min,...y)
   return {y,col}
  })
  const Y=v=>240-209*(v-min)/(max-min),X=v=>58+717*v/t.length
  ctx.clearRect(0,0,790,280);ctx.font='19px sans-serif';ctx.fillStyle='#c2cbd2'
  const segment=z[focus]
  ctx.fillStyle='#378aff24';ctx.fillRect(X(segment.a),16,X(segment.b)-X(segment.a),228)
  for(let i=0;i<=4;i++){
   let v=mix(min,max,i/4)
   ctx.fillStyle='#35414a';ctx.fillRect(58,Y(v),717,1);ctx.fillStyle='#b4c1cd';ctx.fillText(v.toFixed(max-min>8?0:1),4,Y(v)+5)
  }
  for(let a of z){ctx.fillStyle='#52606b';ctx.fillRect(X(a.s),19,1,222);ctx.fillStyle='#c4ced5';ctx.fillText(a.label,X(a.s)-12,268,39)}
  for(let {y,col} of series.reverse()){
   ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=3
   y.forEach((v,i)=>ctx.lineTo(58+717*i/720,Y(v)));ctx.stroke()
  }
  ctx.fillStyle='white';ctx.fillRect(X(pos),14,2,228)
  let num=v=>v.toFixed(id===0?3:id===10||id===11?2:1)
  $('legend').innerHTML=n(pos)+' m　'+title+' <b>'+num(value(F,pos))+'</b>'+(id?' / <em>'+num(value(G,pos))+'</em>':'')+' '+unit+'　Δ '+delta(F(pos)-G(pos))+' s'
  const a=summary(F,segment),b=summary(G,segment)
  let pair=(v,w)=>'<b>'+(v==null?'—':n(v))+'</b> / <em>'+(w==null?'—':n(w))+'</em>'
  const compare=(v,w,what)=>v==null||w==null?'':'<span>'+what+(Math.abs(v-w)<.05?'相同':(v<w?'提前 ':'推迟 ')+n(Math.abs(v-w))+' m')+'</span>'
  const markers=A.legacy||B.legacy||B.gps?'':'<span>刹车点 m '+pair(a.brake,b.brake)+'</span><span>补油点 m '+pair(a.gas,b.gas)+'</span>'+compare(a.brake,b.brake,'刹车')+compare(a.gas,b.gas,'补油')
  $('loss').innerHTML='<strong>'+segment.label+'　'+delta(a.time-b.time)+' s</strong><span>最低速度 '+pair(a.min,b.min)+' km/h</span><span>出口速度 '+pair(a.exit,b.exit)+' km/h</span>'+markers
  if(drill&&t.turns.length)button($('loss'),'练习 '+segment.label,()=>drill(focus))
  // Magnify this corner to compare the two actual driven lines.
  const pts=t.pts.filter(p=>Math.abs(p.s-segment.s)<34)
  const xx=pts.map(p=>p.x),zz=pts.map(p=>p.z),l=Math.min(...xx),r=Math.max(...xx),u=Math.min(...zz),v=Math.max(...zz)
  const scale=Math.min(440/(r-l+14),258/(v-u+14))
  map.clearRect(0,0,460,280);map.lineJoin='round'
  function line(p,color,width){
   map.beginPath();for(let [x,y] of p)map.lineTo(230+(x-(r+l)/2)*scale,140+(y-(u+v)/2)*scale)
   map.lineWidth=width;map.strokeStyle=color;map.stroke()
  }
  line(pts.map(q=>[q.x,q.z]),'#3a4752',scale*9)
  for(const [lap,col] of [[B,orange],[A,blue]])if(!lap.gps)line(lap.points.filter(q=>Math.abs(q[4]-segment.s)<34).map(q=>[q[1],q[2]]),col,lap===A?3:5)
  if(Math.abs(pos-segment.s)<34)for(const [lap,f,col] of [[B,G,orange],[A,F,blue]])if(!lap.gps){
   map.beginPath();map.arc(230+(f(pos,1)-(r+l)/2)*scale,140+(f(pos,2)-(u+v)/2)*scale,lap===A?5:8,0,Math.PI*2)
   map.fillStyle=col;map.fill()
  }
  map.fillStyle='#edf3f7';map.font='bold 22px sans-serif';map.fillText(segment.label,14,30)

 }
 pos=z[0].s;reload()
}
