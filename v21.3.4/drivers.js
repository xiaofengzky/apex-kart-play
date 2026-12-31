export const DRIVERS=[
 {id:'driver',label:'标准车手'},
 {id:'driver_ver',label:'维斯塔潘 #1'},
 {id:'driver_ver_nl',label:'维斯塔潘 · 橙狮'},
 {id:'driver_ver_gold',label:'维斯塔潘 · 金狮'}
]

export function availableLocal(){
 return (document.querySelector('meta[name=apex-cars]')?.content||'').split(',').filter(Boolean)
}

export function availableDrivers(){
 const avail=new Set(availableLocal())
 return DRIVERS.filter(d=>avail.has(d.id))
}

export function selectedDriverKey(){
 const avail=availableDrivers()
 if(!avail.length)return null
 try{
  const saved=JSON.parse(localStorage.getItem('apex25.opts')||'{}')?.driver
  if(saved&&avail.some(d=>d.id===saved))return saved
 }catch{}
 return avail[0].id
}

export function setDriverKey(key){
 const avail=availableDrivers()
 const valid=avail.find(d=>d.id===key)?.id||avail[0]?.id||null
 if(!valid)return null
 try{
  const raw=JSON.parse(localStorage.getItem('apex25.opts')||'{}')
  raw.driver=valid
  localStorage.setItem('apex25.opts',JSON.stringify(raw))
 }catch{}
 window.dispatchEvent(new CustomEvent('apex:driver',{detail:valid}))
 return valid
}
