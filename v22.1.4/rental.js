// SR4-inspired rental body built in metres around the original K270 hubs. Front is -Z.
import * as T from './lib/three.module.min.js'
import {mergeGeometries} from './lib/BufferGeometryUtils.js'
const V=(...a)=>new T.Vector3(...a),TAU=Math.PI*2
const mix=(a,b,f)=>a+(b-a)*f
const signed=(n,e)=>Math.sign(n)*Math.abs(n)**e
const paint=(color,roughness=.42,metalness=.09)=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide})

// All panels share a single locally painted atlas.
function graphics(){
 const c=document.createElement('canvas');c.width=c.height=1024
 const g=c.getContext('2d'),red='#fa2c19',ink='#16161b',chalk='#eef2f4',grey='#b3bac2'
 function poly(col,...p){
  g.beginPath()
  for(let j=0;j<p.length;j+=2)g.lineTo(p[j],p[j+1])
  g.closePath();g.fillStyle=col;g.fill()
 }
 function type(txt,x,y,size,col,max=450){
  g.fillStyle=col;g.textAlign='center';g.font='italic 1000 '+size+'px Arial';g.fillText(txt,x,y,max)
 }
 g.fillStyle=ink;g.fillRect(0,0,1024,1024)
 // Nose, wheel end at the top.
 for(const side of [-1,1]){
  g.save();g.translate(256,0);g.scale(side,1)
  poly(red,250,26,250,969,34,1020,0,1002,0,956,68,925,148,611,224,416)
  poly(chalk,234,263,209,443,124,706,171,499)
  poly(grey,237,288,223,422,212,453)
  poly(chalk,0,552,133,520,53,909,0,939)
  poly('#62656c',249,31,236,48,220,204)
  g.restore()
 }
 type('25',245,362,281,'#ffffff',360)
 type('Sodi',248,497,66,chalk)
 type('SR4',252,690,87,'#1d1e21',165)
 type('270',249,760,48,'#34373b')
 // Wing from the centre seam to the outboard tip.
 g.save();g.translate(512,0)
 poly(chalk,8,18,282,16,29,414,7,408)
 poly(red,45,490,358,8,504,14,503,134,205,491)
 poly(red,234,486,504,149,503,281,398,469)
 poly(chalk,165,465,492,40,479,95,323,352)
 poly(grey,74,301,233,20,284,16)
 poly('#07090e',165,344,329,114,434,90,231,339)
 poly('#4b4c50',177,328,334,125,409,107,323,148)
 for(let i=0;i<6;i++)poly(ink,287+i*28,450,343+i*28,354,362+i*28,339,299+i*28,450)
 // Side shells.
 g.translate(0,512)
 poly(red,12,27,232,22,487,308,491,481,309,492,20,139)
 poly(chalk,20,157,324,493,255,493,18,314)
 poly(chalk,270,23,491,17,496,221,377,178)
 poly(ink,28,28,114,32,286,163,155,91)
 poly('#920c0a',177,92,474,326,487,356)
 for(let i=0;i<4;i++)poly(ink,20,349+i*32,135,475+i*15,105,475+i*15,20,368+i*32)
 poly(chalk,288,398,393,425,465,478,389,451)
 poly(ink,299,358,398,401,444,440,374,399)
 g.restore()
 g.globalAlpha=.18;g.fillStyle='#07090b'
 for(let i=0;i<1024;i+=6)for(let j=0;j<1024;j+=6)g.fillRect(i,j,2,2)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
 const m=paint(0xffffff,.29,.09);m.map=map
 return m
}

// K270 packs gloves and legs into the same primitives as the rim and seat.
// Filter by whole connected components so rigged parts retain their shape.
function keepParts(obj,keep){
 const g=obj.geometry,p=g.attributes.position,idx=g.index.array
 const parent=Array.from({length:p.count},(_,i)=>i)
 function find(i){return parent[i]===i?i:parent[i]=find(parent[i])}
 for(let i=0;i<idx.length;i+=3)for(let j=1;j<3;j++)parent[find(idx[i+j])]=find(idx[i])
 const bounds=new Map()
 for(let i=0;i<p.count;i++){
  const id=find(i)
  if(!bounds.has(id))bounds.set(id,new T.Box3())
  bounds.get(id).expandByPoint(V().fromBufferAttribute(p,i))
 }
 const retained=new Set([...bounds].filter(([,b])=>keep(b)).map(([id])=>id))
 g.setIndex(new T.BufferAttribute(idx.filter(i=>retained.has(find(i))),1))
}

function builder(parent){
 const parts=new Map()
 function add(m,g){
  if(!parts.has(m))parts.set(m,[])
  parts.get(m).push(g.index?g.toNonIndexed():g)
 }
 function finish(){
  for(const [mat,geos] of parts){
   const obj=new T.Mesh(mergeGeometries(geos),mat)
   obj.castShadow=obj.receiveShadow=true
   parent.add(obj)
   for(const g of geos)g.dispose()
  }
 }
 function rod(m,a,b,r,n=12){
  const dir=V().subVectors(b,a),mid=a.clone().lerp(b,.5)
  const g=new T.CylinderGeometry(r,r,dir.length(),n)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()))
  add(m,g.translate(mid.x,mid.y,mid.z))
 }
 function tube(m,pts,r,closed=false,n=Math.max(8,pts.length)){
  add(m,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(a=>V(...a)),closed),n,r,8,closed))
 }
 function block(m,x,y,z,w,h,d,angle=0){
  add(m,new T.BoxGeometry(w,h,d).rotateX(angle).translate(x,y,z))
 }
 function sheet(mat,n,k,fn,uv=(u,t)=>[u,1-t]){
  const p=[],coords=[],ix=[]
  for(let j=0;j<=k;j++)for(let i=0;i<=n;i++){
   const a=p.length/3
   p.push(...fn(i/n,j/k));coords.push(...uv(i/n,j/k))
   if(i<n&&j<k)ix.push(a,a+n+1,a+1,a+1,a+n+1,a+n+2)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  geo.setIndex(ix);geo.computeVertexNormals();add(mat,geo)
 }
 function rounded(m,x,y,z,w,h,d,e=.27){
  sheet(m,20,12,(u,t)=>{
   const a=TAU*u,b=(t-.5)*Math.PI,k=signed(Math.cos(b),e)*.5
   return [x+k*w*signed(Math.cos(a),e),y+h*.5*signed(Math.sin(b),e),z+k*d*signed(Math.sin(a),e)]
  })
 }
 return {add,finish,rod,tube,block,sheet,rounded}
}

function furniture(root,parked){
 const wheel=root.getObjectByName('Steering'),seat=root.getObjectByName('Seat')
 // Drop the stock pedal faces and the optional cockpit kit's oversized rim.
 keepParts(root.getObjectByName('Chassis_3'),b=>!(b.max.z<-.67&&b.min.y>.12))
 const kit=wheel.getObjectByName('Instruments')
 if(kit){kit.removeFromParent();kit.traverse(o=>o.geometry?.dispose())}
 if(parked)seat.visible=false
 else keepParts(seat,b=>b.max.z<.21)
 for(const obj of wheel.children.slice()){
  if(!obj.name.startsWith('Steering_'))continue
  if(!parked&&obj.name==='Steering_1'){
   keepParts(obj,b=>Math.min(Math.abs(b.min.x),Math.abs(b.max.x))>.092&&b.max.y<.09&&b.min.y>-.081)
  }else{wheel.remove(obj);obj.geometry.dispose()}
 }
 const {block,tube,rod,rounded,finish}=builder(wheel)
 const grip=paint(0x19191c,.65),metal=paint(0x96999f,.29,.78),red=paint(0xe11d0f),black=paint(0x09090c)
 const path=a=>[.161*signed(Math.cos(a),.76),.132*signed(Math.sin(a),.68),0]
 tube(grip,Array.from({length:40},(_,i)=>path(i/40*TAU)),.017,true,68)
 for(const s of [-1,1]){
  rounded(black,.114*s,.009,.005,.045,.065,.022)
  for(const y of [-.005,.023])rod(s<0&&y>0?red:metal,V(.114*s,y,.013),V(.114*s,y,.021),.010)
  const phase=s<0?Math.PI:0
  tube(grip,Array.from({length:13},(_,i)=>path(phase-.55+.09*i)),.021)
  for(const a of [-.584,.584])rod(red,V(...path(phase+a-.03)),V(...path(phase+a+.03)),.021)
  for(const y of [-.012,.018])rod(metal,V(.018*s,y,0),V(.151*s,y+.006,0),.009)
  rod(metal,V(.018*s,-.02,0),V(.065*s,-.13,0),.013)
 }
 rod(grip,V(0,0,-.02),V(0,0,.022),.05,26)
 for(let i=0;i<6;i++){
  const x=.039*Math.cos(i*TAU/6),y=.039*Math.sin(i*TAU/6)
  rod(metal,V(x,y,.022),V(x,y,.025),.005,6)
 }
 rounded(red,0,.001,.024,.051,.028,.006)
 rounded(black,0,.088,.014,.165,.091,.043)
 block(grip,0,.088,.036,.145,.07,.003)
 if(parked){
  const screen=new T.Mesh(new T.PlaneGeometry(.142,.067),new T.MeshBasicMaterial())
  screen.name='DASH_SCREEN';screen.position.set(0,.088,.039);wheel.add(screen)
 }
 finish()
}

export function fitRental(root,parked=false){
 const old=root.getObjectByName('Fairings')
 if(!old)return
 old.removeFromParent();old.traverse(o=>o.geometry?.dispose())
 const body=new T.Group();body.name='Fairings';root.add(body)
 const engine=root.getObjectByName('Engine')
 for(const o of engine.children.slice()){engine.remove(o);o.geometry.dispose()}
 furniture(root,parked)
 root.traverse(o=>{
  const c=o.geometry?.attributes.color
  if(!c)return
  for(let i=0;i<c.count;i++){
   const r=c.getX(i),g=c.getY(i),b=c.getZ(i)
   if(g>r*1.05&&g>b*1.8&&g>.15)c.setXYZ(i,g,.024*g,.012*g)
   else if(g>r*2&&b>r*2&&b>.08)c.setXYZ(i,.16*b,.17*b,.2*b)
  }
 })
 const {block,rod,tube,rounded,sheet,finish}=builder(body)
 const dark=paint(0x242328,.37),rubber=paint(0x222124,.61),edge=paint(0x343336,.46)
 const metal=paint(0xb9bec2,.26,.78),black=paint(0x0c0d10,.59),white=paint(0xe9e9d8,.45)
 const red=paint(0xf22012,.34),green=paint(0x04b981,.42),print=graphics()
 function bolt(x,y,z,r=.012){
  rod(black,V(x,y-.004,z),V(x,y+.002,z),r,14)
  rod(metal,V(x,y+.002,z),V(x,y+.005,z),r*.58,6)
  rod(dark,V(x,y+.005,z),V(x,y+.0056,z),r*.27,6)
 }
 // Segmented impact belt with a waist behind the front wheels.
 const path=new T.CatmullRomCurve3([
  [0,-1.047],[.22,-1.039],[.447,-.992],[.641,-.884],[.714,-.748],[.728,-.585],
  [.697,-.396],[.684,-.326],[.721,-.118],[.738,.43],[.714,.654],[.606,.779],[.345,.823],[0,.823]
 ].map(([x,z])=>V(x,0,z)))
 function rail(s,u,t,d=0){
  const a=path.getPointAt(u),b=path.getTangentAt(u)
  const h=.189+.029*Math.exp(-(((a.z+.61)/.16)**2))+.015*Math.exp(-(((a.z-.54)/.24)**2))
  return [s*(a.x+b.z*d),mix(.043,h,t),a.z-b.x*d]
 }
 for(const s of [-1,1]){
  const joints=[0,.229,.416,.727,1]
  for(let i=0;i<joints.length-1;i++){
   const a=joints[i]+(i===0?0:.0009),b=joints[i+1]-(i===3?0:.0009)
   const section=[[.012,.075],[.012,.945],[.009,.99],[.006,1],[-.009,1],[-.013,.97],[-.013,.04],[-.009,0],[.006,0],[.012,.075]].map(([depth,height])=>[height,depth])
   sheet(rubber,24,section.length-1,(u,t)=>rail(s,mix(a,b,u),...section[Math.round(t*(section.length-1))]))
   for(const u of [a,b])sheet(edge,1,1,(p,t)=>rail(s,u,t,mix(-.012,.011,p)))
   for(const u of [a+.014,b-.014])for(const h of [.22,.76]){
    const p=d=>V(...rail(s,u,h,d))
    rod(black,p(.011),p(.013),.009)
    rod(metal,p(.013),p(.015),.0055,6)
   }
  }
  for(const [a,b] of [[.049,.196],[.766,.848],[.917,.987]]){
   tube(edge,Array.from({length:9},(_,i)=>rail(s,mix(a,b,i/8),.61,.007)),.018)
   tube(black,Array.from({length:9},(_,i)=>rail(s,mix(a,b,i/8),.61,.014)),.011)
  }
  for(const z of [-.305,-.154,.113,.64]){
   rod(dark,V(.28*s,.112,z),V(.687*s,.13,z),.018)
   block(rubber,.653*s,.131,z,.075,.092,.062)
  }
 }

 // Wing shoulders sweep outward and leave the front wheels exposed.
 for(const s of [-1,1]){
  const wing=(u,t)=>{
   const r=u*(.592-.068*t),x=r*s
   const z=mix(-.779-.013*u,-1.025+.040*u*u+.085*u**4,t)
   const y=.215+.076*Math.sin(u*2.26)*(1-t)+.022*Math.sin(t*Math.PI)-.015*t
   return [x,y,z]
  }
  sheet(print,28,9,wing,(u,t)=>[.504+.49*u,.996-.49*t])
  for(const u of [0,1])sheet(dark,12,2,(p,t)=>{
   const [x,y,z]=wing(u,p);return [x,y-t*.108,z]
  })
  for(const t of [0,1]){
   sheet(dark,28,2,(u,p)=>{
    const [x,y,z]=wing(u,t);return [x,y-p*.116,z]
   })
   tube(dark,Array.from({length:17},(_,j)=>wing(j/16,t)),.005)
  }
  tube(edge,[wing(.39,.63),wing(.58,.45),wing(.78,.23)],.008)
  tube(black,[wing(.39,.605),wing(.58,.425),wing(.78,.205)],.007)
  // Side shells rise into wheel arches. The outer edges of each shell
  // share a profile with the side skirts, even above the rear axle.
  const pod=(u,t)=>{
   const z=-.382+1.05*t+.034*u
   const rise=1/(1+Math.exp(-(t-.43)*14))
   const x=mix(.32-.089*rise,.65+.042*rise-.048*t**9,u)
   const y=.243+.162*rise+.032*Math.sin(t*3.2)+.018*Math.sin(u*3.14)-.063*u**3-.042*t**8
   return [s*x,y,z]
  }
  sheet(print,16,42,pod,(u,t)=>[.505+.49*u,.008+.486*t])
  for(const u of [0,1]){
   tube(dark,Array.from({length:25},(_,j)=>pod(u,j/24)),.008)
   sheet(dark,32,3,(t,v)=>{
    const [x,y,z]=pod(u,t)
    const well=u?Math.max(0,1-((z-.45)/.234)**2):0
    return [x-s*.007*v,mix(y,.12+.17*well,v),z]
   })
  }
  for(const t of [0,1]){
   sheet(dark,14,2,(u,v)=>{
    const [x,y,z]=pod(u,t);return [x,mix(y,t ? .213 : .11,v),z]
   })
  }
  for(const [u,t] of [[.18,.55],[.12,.70],[.33,.94],[.88,.66],[.88,.88],[.78,.2]])bolt(...pod(u,t),.017)
  // Removable vent covers and the brace over the engine bay.
  const panel=(u,t,d)=>{
   const [x,y,z]=pod(.255+.48*u,.396+.294*t)
   return [x,y+d,z]
  }
  sheet(dark,6,12,(u,t)=>panel(u,t,.004))
  for(const u of [.25,.75])for(const t of [.26,.73]){
   const slit=d=>Array.from({length:9},(_,j)=>panel(u,t+(j-4)*.031,d))
   tube(edge,slit(.008),.024);tube(black,slit(.015),.019)
  }
  const pedal=s>0?green:red
  rod(pedal,V(.214*s,.117,-.695),V(.214*s,.266,-.65),.014)
  block(pedal,.214*s,.254,-.649,.112,.055,.028,-.25)
  rod(pedal,V(.186*s,.145,-.687),V(.186*s,.255,-.661),.009)
  rod(pedal,V(.242*s,.145,-.687),V(.242*s,.255,-.661),.009)
  for(let j=0;j<4;j++)block(black,(.18+j*.023)*s,.254,-.634,.008,.038,.003,-.25)
  rod(metal,V(.186*s,.145,-.687),V(.242*s,.145,-.687),.014)
  for(const z of [-.136,-.113,-.09,-.067,-.044])block(edge,.217*s,.094,z,.116,.013,.009)
  // Front tread stripes turn with the original wheels.
  const tyre=root.getObjectByName('WHEEL_'+(s>0?'RF':'LF'))
  const trim=builder(tyre)
  for(const [dx,col] of [[-.036,red],[.035,white]]){
   trim.add(col,new T.TorusGeometry(.133,.0009,4,56).rotateY(Math.PI/2).translate(dx*s,0,0))
  }
  trim.finish()
 }
 // Convex centre shield with a rolled return underneath.
 function nose(u,t){
  const f=2*u-1
  const w=.115+.073*Math.sin(Math.PI*t)-.082*t-.014*Math.exp(-t*30)
  return [w*f,.533-.304*t+.032*Math.sin(5.8*t)-.045*f*f*(1-.79*t),-.328-.608*t+.025*f*f*(1-t)]
 }
 sheet(print,18,36,nose,(u,t)=>[.498-.496*u,.998-.996*t])
 for(const u of [0,1]){
  tube(dark,Array.from({length:23},(_,i)=>nose(u,i/22)),.006)
  sheet(dark,32,6,(t,f)=>{
   const [x,y,z]=nose(u,t)
   return [x*(1-.11*f)+Math.sign(x)*.005*Math.sin(f*Math.PI),y-f*(.087-.055*t),z+f*.018]
  })
 }
 for(const t of [0,1])sheet(dark,16,2,(u,f)=>{
  const [x,y,z]=nose(u,t)
  return [x*(1-.11*f),y-f*(.087-.058*t),z+f*.018]
 })
 bolt(...nose(.5,.848),.009)
 for(const u of [.09,.91])bolt(...nose(u,.232),.007)
 // Moulded bucket with wraparound bolsters and rolled lips.
 const seat=(u,t)=>{
  const a=2*u-1,abs=Math.abs(a),bend=Math.min(1,Math.max(0,(t-.41)/.59))
  const w=.195+.027*bend-.025*Math.sin(t*4)
  const z=.005+.33*(1-Math.exp(-t*4.1))+.095*bend-abs**3*.122*bend
  const y=.201-.056*Math.sin(t*4)+.341*bend**1.6+abs**3*(.104-.132*bend)+.026*Math.cos(t*8)*abs**2
  return [a*w,y,z]
 }
 sheet(dark,28,28,seat)
 for(const u of [0,1])tube(edge,Array.from({length:25},(_,j)=>seat(u,j/24)),.012)
 for(const t of [0,1])tube(edge,Array.from({length:19},(_,j)=>seat(j/18,t)),.012)
 for(const s of [-1,1]){
  tube(black,[[s*.16,.13,-.085],[s*.176,.139,.196],[s*.158,.245,.346],[s*.161,.527,.428]],.013)
  rod(metal,V(s*.164,.15,.091),V(s*.229,.15,.091),.028)
 }
 rounded(red,-.213,.201,.078,.027,.105,.049)
 // Cream-coloured central tank and vent line.
 rounded(white,0,.208,-.267,.207,.231,.294,.28)
 rod(black,V(0,.312,-.199),V(0,.35,-.199),.042,24)
 tube(black,[[.037,.307,-.289],[.054,.355,-.274],[.105,.34,-.161],[.154,.136,-.133]],.005)
 // Shrouded single cylinder, cooling fins, air filter and recoil housing.
 const motor=builder(engine)
 motor.rounded(metal,.354,.207,.19,.207,.17,.217)
 motor.rod(red,V(.408,.213,.19),V(.545,.213,.19),.107,24)
 motor.rod(black,V(.543,.213,.19),V(.55,.213,.19),.081,24)
 motor.rod(edge,V(.55,.213,.19),V(.561,.213,.19),.033,16)
 for(let j=0;j<14;j++){
  const a=j*TAU/14
  const point=r=>V(.551,.213+r*Math.sin(a),.19+r*Math.cos(a))
  motor.rod(edge,point(.032),point(.082),.004,6)
 }
 for(let j=0;j<8;j++)motor.block(metal,.365,.269+j*.012,.253,.188,.004,.14)
 motor.tube(black,[[.38,.269,.192],[.53,.269,.324],[.43,.299,.587],[.102,.275,.63],[0,.269,.732]],.024)
 motor.finish()
 rounded(dark,.505,.439,.326,.163,.093,.171)
 rod(black,V(.505,.48,.326),V(.505,.497,.326),.031,18)
 bolt(.505,.498,.326,.013)
 tube(black,[[.591,.379,.196],[.611,.428,.239],[.617,.418,.412],[.594,.376,.461]],.009)
 // Tail bridge over both rear tyres, exhaust surround, recessed centre outlet.
 function tail(u,t){
  const a=2*u-1,r=Math.abs(a)
  return [a*(.59-.112*t),.388-.096*t-.052*r**3+.015*Math.sin(Math.PI*t),.443+.341*t-.076*t*r**3]
 }
 for(const s of [-1,1]){
  sheet(print,20,12,(u,t)=>tail(.5+s*u*.5,t),(u,t)=>[.505+.49*u,.996-.49*t])
  for(const f of [.11,.68])bolt(...tail(.5+s*f*.5,.85),.015)
 }
 sheet(dark,42,6,(u,t)=>{
  const [x,y,z]=tail(u,1);return [x,y-.091*t,z+.01*Math.sin(t*Math.PI)]
 })
 tube(dark,Array.from({length:25},(_,i)=>tail(i/24,1)),.011)
 // The rolled metal lip around the outlet casts a shadow on the inset grille.
 const outlet=(u,z,w,h)=>[w*signed(Math.cos(TAU*u),.52),.30+h*signed(Math.sin(TAU*u),.52),z]
 sheet(metal,32,2,(u,t)=>outlet(u,.724+.107*t,.083-.008*t,.056-.005*t))
 sheet(metal,32,2,(u,t)=>outlet(u,.831,.075-.009*t,.051-.009*t))
 sheet(edge,32,2,(u,t)=>outlet(u,.831-.031*t,.066,.042))
 sheet(black,32,1,(u,t)=>outlet(u,.80,.066*t,.042*t))
 for(let i=-2;i<=2;i++)block(edge,0,.30+i*.013,.808,.127-.007*i*i,.004,.009)
 for(const s of [-1,1]){
  for(let i=0;i<5;i++){
   const u=.5+s*(.145+i*.041)
   const [x,y,z]=tail(u,1)
   block(black,x,y-.047,z+.011,.025,.052,.006)
  }
 }
 sheet(red,10,14,(u,t)=>{
  const [x,y,z]=tail(.5+(u-.5)*(.103+.066*t),t)
  return [x,y+.005+.021*Math.sin(u*Math.PI),z]
 })
 finish()
}
