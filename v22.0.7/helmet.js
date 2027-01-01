// Rasterise the visor seal only when lens, orientation or dimensions change.
export function helmetLayer(){
 const layer=document.createElement('canvas')
 let key=''
 return (ctx,w,h,lens,light,k)=>{
  const id=[w,h,lens,light].join('/')
  if(id!==key){
   key=id;layer.width=w;layer.height=h
   const c=layer.getContext('2d')
   c.scale(w/1000,h/600)
   c.fillStyle=['#b7d6ea06','#1424373d','#fcac3e22'][lens]||'#0000'
   c.fillRect(0,0,1000,600)
   const shade=c.createRadialGradient(500,300,197,500,300,534)
   shade.addColorStop(0,'#03081000');shade.addColorStop(.78,'#070d1828');shade.addColorStop(1,'#03050bd9')
   c.fillStyle=shade;c.fillRect(0,0,1000,600)
   const aperture=new Path2D('M 30 121 C 48 55 169 36 280 31 Q 500 19 720 31 C 831 36 952 55 970 121 Q 1017 306 953 461 C 933 512 830 555 665 562 C 589 565 583 541 500 541 C 417 541 411 565 335 562 C 170 555 67 512 47 461 Q -17 306 30 121 Z')
   const mask=new Path2D(aperture);mask.rect(-2,-2,1004,604)
   c.save();c.clip(mask,'evenodd')
   const rubber=c.createLinearGradient(0,0,0,600)
   for(const [v,col] of [[0,'#040507'],[.18,'#14181e'],[.6,'#0d1116'],[1,'#020305']])rubber.addColorStop(v,col)
   c.fillStyle=rubber;c.fillRect(0,0,1000,600)
   for(const [width,col] of [[42,'#080a0e'],[39,'#222730'],[36,'#14181d'],[22,'#363b42'],[20,'#090d12'],[11,'#30343b'],[9,'#0a0e13']]){
    c.lineWidth=width;c.strokeStyle=col;c.stroke(aperture)
   }
   c.setLineDash([4,4]);c.lineWidth=1.4;c.strokeStyle='#939a9e65'
   c.translate(0,26);c.stroke(aperture);c.restore()
   c.save();c.clip(aperture)
   const reflection=c.createLinearGradient(0,20,0,112)
   reflection.addColorStop(0,'#cee7ff38');reflection.addColorStop(.48,'#c0e0ff08');reflection.addColorStop(1,'#ffffff00')
   c.fillStyle=reflection;c.fillRect(0,0,1000,120)
   c.lineWidth=2;c.strokeStyle='#d9edff36';c.stroke(aperture)
   // Small dust specks and grazing scratches stay fixed to the lens.
   for(let j=1;j<=52;j++){
    const x=(j*747.07)%1000,y=(j*139.13)%600
    if(x>190&&x<810&&y>120&&y<450)continue
    c.fillStyle=light===2?'#aecadd12':'#1c161627'
    c.beginPath();c.ellipse(x,y,.38+j%4*.27,.4+j%3*.35,j,0,Math.PI*2);c.fill()
   }
   c.restore()
   for(const x of [205,795]){
    c.save();c.translate(x,582);c.rotate(x>500?-.14:.14)
    for(let j=-3;j<4;j++){
     c.fillStyle='#2e343a';c.fillRect(j*10,-6,5,12)
     c.fillStyle='#040507';c.fillRect(j*10,-6,5,10)
    }
    c.restore()
   }
  }
  ctx.drawImage(layer,0,0)
  if(!k?.real)return
  // Accumulated rubber flecks stay at fixed visor coordinates. Rain washes them off.
  const count=Math.floor(40*k.debris)
  if(count){
   ctx.save()
   ctx.scale(w/1000,h/600)
   ctx.fillStyle='#170f09a6'
   for(let j=1;j<=count;j++){
    const x=80+(j*431.93)%840,y=j%2?57+(j*37)%71:468+(j*29)%62
    ctx.beginPath();ctx.ellipse(x,y,.6+j%4*.45,.58+j%3*.26,j,0,Math.PI*2);ctx.fill()
   }
   ctx.restore()
  }
 }
}
