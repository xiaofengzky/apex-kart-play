// Offsets are in the kart's own frame. Positive values mean up, forward,
// right and looking up. Only the cockpit uses these offsets.
const axes=[
 ['height','高度','低','高',6],
 ['forward','前后','后','前',8],
 ['right','左右','左','右',8],
 ['pitch','俯仰','俯','仰',8]
]
export function cleanSeat(value){
 const result={}
 for(const [key,,,,limit] of axes){
  const v=value?.[key]
  result[key]=Number.isFinite(v)?Math.max(-limit,Math.min(limit,Math.round(v))):0
 }
 return result
}
export function cockpitView(model,ac,seat){
 const kz=ac&&model===3
 const height=ac?(model===0?.695:kz?.745:.765):.757
 return {
  eye:height+seat.height/100,
  offset:(ac?(model===0?.293:kz?.34:.31):.315)-seat.forward/100,
  right:seat.right/100,
  pitch:(-9+seat.pitch)*Math.PI/180
 }
}

// A draft exists only while the modal is open. Coalesce drag events so
// adjusting a slider never starts a second continuous rendering loop.
export function seatEditor({preview,finish}){
 const byId=id=>document.getElementById(id)
 const panel=byId('seatPanel'),rows=byId('seatRows')
 let draft=null,frame=0
 function redraw(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(draft)preview(draft)})
 }
 const sync=[]
 for(const [key,title,less,more,limit] of axes){
  const row=document.createElement('div')
  row.className='seatRow'
  row.innerHTML='<label for="seat-'+key+'">'+title+'</label><button type="button" aria-label="'+title+'向'+less+'调一格">'+less+'</button>'+
   '<input type="range" id="seat-'+key+'" min="-'+limit+'" max="'+limit+'" step="1">'+
   '<button type="button" aria-label="'+title+'向'+more+'调一格">'+more+'</button><output for="seat-'+key+'"></output>'
  const slider=row.querySelector('input'),out=row.querySelector('output')
  function show(){
   const v=draft[key]
   slider.value=v
   out.textContent=(v>0?'+':'')+v+(key==='pitch'?'°':' cm')
   slider.setAttribute('aria-valuetext',out.textContent)
   slider.style.setProperty('--at',(50+v/limit*50)+'%')
  }
  sync.push(show)
  slider.oninput=()=>{draft[key]=slider.valueAsNumber;show();redraw()}
  row.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
   slider.value=draft[key]+(i?1:-1);slider.oninput()
  })
  rows.append(row)
 }
 function reset(v){draft=cleanSeat(v);for(const show of sync)show();redraw()}
 function exit(apply){
  if(!draft)return
  const result=apply?draft:null
  draft=null;cancelAnimationFrame(frame);frame=0
  panel.close();finish(result)
 }
 byId('seatReset').onclick=()=>reset(null)
 byId('seatSave').onclick=()=>exit(true)
 byId('seatCancel').onclick=()=>exit(false)
 panel.oncancel=e=>{e.preventDefault();exit(false)}
 window.addEventListener('resize',()=>{if(draft)redraw()})
 return {
  open(name,seat){
   byId('seatModel').textContent=name
   reset(seat);panel.showModal()
  },
  cancel:()=>exit(false),
  get active(){return !!draft}
 }
}
