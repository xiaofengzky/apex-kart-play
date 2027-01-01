// Single raster layout for the embedded race chassis, rental and lightweight rig.
export const pages=['驾驶','圈速','车况']
const time=s=>{
 if(!s)return '–:––.––'
 const cs=Math.round(s*100)
 return Math.floor(cs/6000)+':'+(cs%6000/100).toFixed(2).padStart(5,'0')
}
export function instrument(ctx,screen,model){
 const blue='#62b6ff',white='#f7fbff',quiet='#9eafc6',alarm='#ff694b'
 let last='',stamp=-1,page=-1
 const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
 function text(value,x,y,size,col=white,width=240){
  ctx.font='bold '+size+'px Arial';ctx.fillStyle=col;ctx.fillText(String(value),x,y,width)
 }
 return k=>{
  const id=k?.dashPage||0,now=k?.env?.time??0
  if(page===id&&now>stamp&&now-stamp<.049)return
  page=id;stamp=now
  const speed=k?Math.round(Math.hypot(k.u,k.v)*3.6):0
  const rpm=Math.round((k?.rpm||0)/25)*25,red=k?.spec?.red??14000
  const gear=k?.spec?.gears?k.gear:model===3?'1':k?.revTime>.62?'R':'D'
  const lap=k?.racing?time(k.clock):k?.outlap?'OUT':k?.bad?'INVALID':time(k?.clock)
  const delta=k?.liveDelta,valid=Number.isFinite(delta)&&!k?.bad&&!k?.outlap
  const diff=valid?(delta>0?'+':'')+delta.toFixed(2):'–.––'
  const temp=Math.round(k?.engine||0),fuel=k?.real?k.fuel.toFixed(2):'—'
  const key=[id,speed,rpm,gear,lap,red,diff,temp,fuel,k?.last,k?.laps].join('|')
  if(key===last)return
  last=key
  ctx.save();ctx.scale(ctx.canvas.width/512,ctx.canvas.height/256)
  ctx.textAlign='center';ctx.textBaseline='middle'
  box(0,0,512,256,'#06101c')
  for(let i=0;i<16;i++){
   const active=i<Math.round(rpm*16/red)
   box(10+i*31,10,26,22,active?i<11?blue:i<14?'#ffb247':alarm:'#233243')
  }
  box(10,41,492,2,'#46596f')
  const gain=valid&&delta>0?'#ff9869':blue
  if(id===0){
   text('APEX   /   KM/H',118,67,25,quiet)
   text(speed,118,156,131,white,208)
   box(231,57,2,181,'#34485b')
   text(rpm,366,89,72,rpm>red*.93?alarm:blue,245)
   box(246,137,246,2,'#34485b')
   box(246,149,73,85,'#1557ac')
   text(gear,282,195,62)
   text('RPM',369,123,17,quiet)
   text('LAP '+((k?.laps||0)+1),412,170,24,quiet)
   text(lap,411,211,40,white,163)
  }else if(id===1){
   text('DELTA   /   S',138,72,28,quiet)
   text(diff,138,138,82,gain,244)
   text(speed+' KM/H   ·   '+gear,138,212,33)
   box(270,55,2,180,'#34485b')
   text('LAST',390,68,23,quiet);text(time(k?.last),390,110,48,white,211)
   text('CURRENT',390,166,23,quiet);text(lap,390,212,48,white,211)
  }else{
   const wheels=k?.tyres||[]
   for(let i=0;i<4;i++){
    const x=74+i%2*132,y=100+Math.floor(i/2)*95,w=wheels[i]
    box(x-60,y-43,120,85,'#102032')
    text(w?Math.round(w.temp)+'°':'—',x,y-12,46,w&&w.temp>w.optimal+17?alarm:white)
    text(w?w.pressure.toFixed(2):'—',x,y+23,26,blue)
   }
   text('ENGINE °C',389,69,24,quiet)
   text(temp,389,114,64,temp>93?alarm:white)
   text('FUEL   /   L',389,165,24,quiet);text(fuel,389,211,60,blue)
  }
  ctx.restore();screen.needsUpdate=true
 }
}
