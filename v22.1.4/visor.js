// A few prelit, irregular menisci. The large drops show dark sky reflections
// above an inverted bright horizon. No readback from the WebGL canvas.
function meniscus(j){
 const img=document.createElement('canvas')
 img.width=img.height=40
 const g=img.getContext('2d')
 g.translate(20,20);g.rotate((j%3-1)*.29)
 const y=j<3?-14:-18,x=(j%3-1)*3
 g.beginPath();g.moveTo(x,y)
 g.bezierCurveTo(9+x,y+1,17,4,9,12)
 g.bezierCurveTo(3,19,-12,15,-12,5)
 g.bezierCurveTo(-13,-2,-6+x,y-1,x,y)
 const shade=g.createLinearGradient(0,y,1,16)
 shade.addColorStop(0,'#172234bb');shade.addColorStop(.19,'#07192aa6')
 shade.addColorStop(.51,'#26354d17');shade.addColorStop(.65,'#e6f2ff54')
 shade.addColorStop(.84,'#f3faffd8');shade.addColorStop(1,'#04142c87')
 g.fillStyle=shade;g.fill();g.lineWidth=1;g.strokeStyle='#11254082';g.stroke()
 g.fillStyle='#ffffffdf';g.beginPath();g.ellipse(x-4,y+5,1.1,2.4,.61,0,Math.PI*2);g.fill()
 g.strokeStyle='#f9fdffbd';g.lineWidth=1.5
 g.beginPath();g.arc(0,2,10,.69,1.71);g.stroke()
 return img
}
export function rainEffect(){
 let seed=5382,images
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const drops=Array.from({length:520},(_,i)=>({
  x:random(),y:random(),phase:random(),rate:.18+.36*random(),
  size:.004+.024*random()**4,wind:random()-.5,index:i%6
 }))
 const frac=x=>x-Math.floor(x)
 const ease=x=>Math.min(1,Math.max(0,x))
 return (ctx,w,h,k,helmet)=>{
  const {time:t,rain,light}=k.env,scale=Math.min(h,w*.68)
  const speed=ease(Math.abs(k.u)/24),turn=Math.max(-1,Math.min(1,k.ay*.08))
  ctx.save()
  // A thin veil of spray in the air, strongest near the vanishing point.
  if(light!==2){
   const haze=ctx.createLinearGradient(0,0,0,h)
   haze.addColorStop(0,'#8097b325');haze.addColorStop(.38,'#98afd342')
   haze.addColorStop(.67,'#5c71931f');haze.addColorStop(1,'#2f446614')
   ctx.globalAlpha=rain*.85;ctx.fillStyle=haze;ctx.fillRect(0,0,w,h)
  }
  // Distant rain is fine and faint. Direction fans out with forward speed.
  ctx.lineWidth=.68;ctx.strokeStyle='#dcf1ff';ctx.globalAlpha=rain*(light===2?.14:.21)
  ctx.beginPath()
  for(let i=0;i<128*rain;i++){
   const d=drops[i],x=w*frac(d.x+t*d.rate*.15),y=h*frac(d.y+t*d.rate*3.9)
   const len=scale*(d.size+.004)
   ctx.moveTo(x,y);ctx.lineTo(x+len*(.16+speed*3*(x/w-.5)),y+len*(1+speed*(y/h-.4)))
  }
  ctx.stroke()
  if(helmet){
   images??=Array.from({length:6},(_,j)=>meniscus(j))
   for(const d of drops){
    const cycle=d.phase+d.rate*t,life=frac(cycle),tick=Math.floor(cycle)
    const px=frac(d.x+tick*.618034),py=frac(d.y+tick*.414214)
    const amount=ease(12*life)*ease((1-life)*4.4)*rain
    const center=(px-.5)**2+1.6*(py-.39)**2<.033
    const size=d.size*scale*(.8+life*.36)*(center?.59:1)
    const slip=Math.max(0,life-.48)**2*scale*(.075+2.6*d.size)
    const dx=slip*(d.wind*.39+speed*(px-.5)*3.3-turn*.72)
    const dy=slip*(.95-speed*(1.5-py))
    const x=px*w+dx,y=py*h+dy
    ctx.globalAlpha=amount*(center?.36:.86)
    if(d.size>.015&&slip>2){
     ctx.strokeStyle='#effaff44';ctx.lineWidth=size*.19
     ctx.beginPath();ctx.moveTo(x-dx*.8,y-dy*.8);ctx.lineTo(x,y);ctx.stroke()
    }
    const height=size+Math.abs(dy)*.27
    ctx.drawImage(images[d.index],x-size*.5,y-height*.5,size,height)
   }
  }
  ctx.restore()
 }
}
