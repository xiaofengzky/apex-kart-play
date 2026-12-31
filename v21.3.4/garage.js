import {baseSetup,cleanSetup,tune,range,fields,compounds,tyreColor,tyreLabels} from './dynamics.js'
import {specFor} from './physics.js'
const $=id=>document.getElementById(id)
const labels=['左前','右前','左后','右后']
const fixed=n=>Number(n).toFixed(2)
export function garage({model,real=true,setup,paused,state,run,save,back,fmt,ghost,toggle,tab}){
 const panel=$('garagePanel'),a=specFor(model,setup,real),cfg={...setup}
 let tabs=paused?['轮胎','圈速','调校']:['调校','最佳圈']
 let current=tab||tabs[0]
 function build(){
  panel.replaceChildren()
  const top=document.createElement('div');top.className='tabstrip'
  for(let name of tabs){
   const b=document.createElement('button');b.textContent=name
   if(name===current)b.className='active'
   b.onclick=()=>{current=name;build()};top.append(b)
  }
  const meta=document.createElement('small');meta.textContent=a.name+'　'+a.label;top.append(meta)
  panel.append(top)
  let body=document.createElement('div');panel.append(body)
  const btns=document.createElement('div');btns.className='setupButtons';panel.append(btns)
  function button(label,fn,primary=false){
   let b=document.createElement('button');b.textContent=label;b.onclick=fn;if(primary)b.className='primary';btns.append(b);return b
  }
  if(current==='调校'){
   body.className='controlGrid'
   let readouts=[]
   for(const [id,name,,,step,unit,note] of fields){
    if((id==='fuel'&&!real)||(id==='bias'&&(!real||model!==3)))continue
    if(id==='compound'){
     const row=document.createElement('div')
     row.className='tyreOptions';row.setAttribute('role','group');row.setAttribute('aria-label',name)
     const title=document.createElement('strong'),bar=document.createElement('div'),hint=document.createElement('small')
     title.textContent=name;bar.className='strip';hint.textContent=note
     const refresh=()=>Array.from(bar.children).forEach((b,i)=>{
      b.classList.toggle('selected',cfg.compound===i);b.setAttribute('aria-pressed',String(cfg.compound===i))
     })
     for(const [i,value] of tyreLabels.entries()){
      const b=document.createElement('button');b.textContent=value
      b.onclick=()=>{cfg.compound=i;refresh()};bar.append(b)
     }
     row.append(title,bar,hint);body.append(row);readouts.push(refresh);refresh()
     continue
    }
    const lab=document.createElement('label'),out=document.createElement('output'),input=document.createElement('input')
    const [min,max]=range(id,model)
    Object.assign(input,{type:'range',min,max,step,value:cfg[id]})
    input.setAttribute('aria-label',name);input.title=note
    const small=document.createElement('small');small.textContent=note
    lab.append(name,out,input,small);body.append(lab)
    const refresh=()=>{
     input.value=cfg[id]
     if(id==='sprocket'){
      const ratio=tune(a,model,cfg).ratio*(a.gears?.at(-1)??1)
      const redline=Math.round(2*Math.PI*a.rad*a.red*.06/ratio)
      small.textContent=(a.gears?'六挡':'')+'传动比 '+ratio.toFixed(2)+'，红线轮速约 '+redline+' km/h。'+note
      input.title=small.textContent
     }
     const value=step<1?fixed(cfg[id]):(id==='axle'&&cfg[id]>0?'+':'')+cfg[id]
     out.textContent=value+unit;input.setAttribute('aria-valuetext',value+unit)
    }
    input.oninput=()=>{cfg[id]=Number(input.value);refresh()};readouts.push(refresh);refresh()
   }
   button('恢复默认',()=>{Object.assign(cfg,baseSetup(model));readouts.forEach(fn=>fn())})
   if(run.pb?.setup)button('套用最佳圈',()=>{Object.assign(cfg,cleanSetup(model,run.pb.setup));readouts.forEach(fn=>fn())})
   button(paused?'应用并重新起跑':'保存调校',()=>save({...cfg}),true)
  }else{
   if(current==='轮胎'){
    body.innerHTML=(state.real?'<p class="note">燃油 '+state.fuel.toFixed(2)+' L　离合 '+Math.round(state.clutchTemp)+'°C　车重含车手 '+state.spec.m.toFixed(1)+' kg</p>':'')+'<table class="dataTable"><thead><tr><th>车轮</th><th>胎温</th><th>热胎压</th><th>剩余</th><th>负荷</th></tr></thead><tbody>'+
     state.tyres.map((t,i)=>'<tr><td>'+labels[i]+'</td><td style="color:'+tyreColor(t)+'">'+t.temp.toFixed(1)+'°C</td><td>'+fixed(t.pressure)+' bar</td><td>'+((1-t.wear)*100).toFixed(1)+'%</td><td>'+Math.round(t.load)+' N</td></tr>').join('')+
     '</tbody></table><p class="note">蓝色偏冷，白色接近工作温度，橙红提示过热或严重磨损。当前为'+compounds[setup.compound]+'胎，模拟工作温度约 '+state.tyres[0].optimal+'°C。复位保留热量和磨损，重新起跑会换新胎。</p>'
    if(state.real){
    const more=document.createElement('details')
    more.innerHTML='<summary>轮胎细节 · 胎体与接地面积</summary><table class="dataTable"><thead><tr><th>车轮</th><th>胎体</th><th>气温</th><th>接地</th><th>磨平</th></tr></thead><tbody>'+
     state.tyres.map((t,i)=>'<tr><td>'+labels[i]+'</td><td>'+t.core.toFixed(1)+'°</td><td>'+t.airTemp.toFixed(1)+'°</td><td>'+Math.round(t.area)+' cm²</td><td>'+Math.round(t.flat*100)+'%</td></tr>').join('')+'</tbody></table>'
    body.append(more)
   }
   }else{
    const pb=run.pb,list=run.history
    if(!pb)body.innerHTML='<p>跑完第一个有效圈后，这里会显示分段、最高速度和最佳圈速度曲线。开启幽灵车后，下一圈就能和自己比赛。</p>'
    else{
     let h='<div class="gstats"><span>最佳圈 <strong>'+fmt(pb.time)+'</strong></span><span>极速 <strong>'+Math.round(pb.speed)+'</strong> km/h</span></div>'
     h+='<canvas width="760" height="150" class="plot" aria-label="最佳圈速度随赛道距离变化"></canvas>'
     h+='<table class="dataTable"><thead><tr><th>圈</th><th>S1</th><th>S2</th><th>S3</th><th>成绩</th></tr></thead><tbody>'
     for(let [i,item] of [pb,...list].entries()){
      h+='<tr class="'+(i===0?'fastest':'')+'"><td>'+(i===0?'最佳':state.laps+1-i)+'</td>'+item.segments.map(n=>'<td>'+n.toFixed(2)+'</td>').join('')+'<td>'+fmt(item.time)+'</td></tr>'
     }
     body.innerHTML=h+'</tbody></table><p class="note">速度曲线按距离绘制，竖线为分段点。计时差为负表示领先最佳圈。'+(run.stored?'最佳圈按场地和车型保存在当前浏览器。':'浏览器存储不足或不可用，本次最佳圈仅在当前页面有效。')+'</p>'
     const c=body.querySelector('canvas').getContext('2d')
     c.strokeStyle='#45515c';c.lineWidth=1
     for(let x of [253,507]){c.beginPath();c.moveTo(x,0);c.lineTo(x,150);c.stroke()}
     c.strokeStyle='#75bcff';c.lineWidth=3;c.beginPath()
     for(let p of pb.points)c.lineTo(3+754*p[4]/run.length,136-118*p[6]/Math.max(1,pb.speed))
     c.stroke();c.lineTo(758,150);c.lineTo(3,150)
     let fill=c.createLinearGradient(0,0,0,150);fill.addColorStop(0,'#75bcff40');fill.addColorStop(1,'#75bcff00');c.fillStyle=fill;c.fill()
    }
   }
   const toggleB=button('',()=>{ghost=toggle();show()})
   const show=()=>{toggleB.textContent='幽灵车 · '+(ghost?'开':'关');toggleB.setAttribute('aria-pressed',ghost)}
   show()
   button(paused?'返回暂停页':'返回车库',back,true)
  }
  panel.closest('section').scrollTop=0
 }
 build()
}
