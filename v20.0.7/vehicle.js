import * as T from './lib/three.module.min.js'
import {PI,TAU} from './track.js'
const clampLean=ax=>Math.max(-.13,Math.min(.13,ax*.019))
export function createKart(scene,model,car){
 const black=0x16191d,tire=0x222225,grey=0x484e53,metal=0xbbc1c4,lime=0xd5fb22,white=0xf3f1eb,suit=0x262a2d
 const matCache=new Map()
 function material(color){
  if(typeof color!=='number')return color
  if(!matCache.has(color))matCache.set(color,new T.MeshPhongMaterial({color,shininess:color===metal?65:28,specular:color===metal?0xffffff:color===tire?0x111111:0x363638}))
  return matCache.get(color)
 }
 let group=(parent,x=0,y=0,z=0)=>{let o=new T.Group();parent.add(o);o.position.set(x,y,z);return o}
 const base=group(scene),body=group(base),driver=group(body),rim=group(body,0,.446,-.194)
 base.name="vehicle"
 rim.rotation.x=-.51
 const wheel=group(rim)
 function mesh(parent,geo,color,x=0,y=0,z=0){
  let o=new T.Mesh(geo,material(color));parent.add(o);o.position.set(x,y,z);return o
 }
 const cube=new T.BoxGeometry(),ballGeo=new T.SphereGeometry(1,14,9),rodGeo=new T.CylinderGeometry(1,1,1,10)
 function box(parent,color,x,y,z,w,h,d){
  let q=mesh(parent,cube,color,x,y,z);q.scale.set(w,h,d);return q
 }
 function ball(parent,color,x,y,z,w,h,d){
  let q=mesh(parent,ballGeo,color,x,y,z);q.scale.set(w,h,d);return q
 }
 const vec=a=>new T.Vector3(...a)
 function stretch(o,a,b,r){
  o.position.copy(a).lerp(b,.5);o.scale.set(r,a.distanceTo(b),r)
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize())
 }
 function rod(parent,color,a,b,r){
  let q=mesh(parent,rodGeo,color);stretch(q,vec(a),vec(b),r);return q
 }
 function ring(parent,r,w,x,y,z,color,start=0,arc=TAU){
  let q=mesh(parent,new T.TorusGeometry(r,w,7,Math.max(4,Math.round(36*arc/TAU)),arc),color,x,y,z);q.rotation.z=start;return q
 }
 function label(text,color,bg,w=256,h=128){
  const c=document.createElement('canvas');c.width=w;c.height=h;let ctx=c.getContext('2d')
  ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);ctx.fillStyle=color;ctx.font='italic 900 '+h*.78+'px Arial';ctx.textAlign='center';ctx.fillText(text,w/2,.78*h,w*.94)
  let map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return new T.MeshBasicMaterial({map})
 }
 const nameplate=label('25','#0a0f13','#d4fc22',148),brand=label('APEX','#181b20','#d4fc22',360)
 box(body,black,0,.108,.02,.62,.067,1.48)
 rod(body,grey,[-.67,.14,.43],[.67,.14,.43],.032)
 const tires=[],front=[],sleeves=[]
 for(let s of [-1,1]){
  // side pods, body rails, tie rods and pedal boxes
  rod(body,metal,[.29*s,.115,.54],[.30*s,.103,-.75],.021)
  rod(body,metal,[.3*s,.13,-.5],[.59*s,.135,-.61],.018)
  rod(body,grey,[.039*s,.18,-.32],[.52*s,.17,-.55],.009)
  box(body,black,.503*s,.156,.022,.286,.182,.58)
  box(body,white,.503*s,.253,.022,.285,.018,.55)
  box(body,lime,.548*s,.264,.005,.135,.008,.49).rotation.y=s*.13
  if(model===0)box(body,black,.702*s,.125,0,.081,.128,.819)
  for(let rear of [true,false]){
   let knuckle=group(body,s*(rear?.592:.566),.143,rear?.421:-.599)
   let hub=group(knuckle);tires.push(hub);if(!rear)front.push(knuckle)
   let w=rear?.207:.141,r=rear?.143:.136
   let profile=[[.079,-w*.5],[.109,-w*.50],[r-.012,-w*.47],[r,-w*.39],[r,.39*w],[r-.012,w*.47],[.109,w*.5],[.079,w*.5]].map(([x,y])=>new T.Vector2(x,y))
   mesh(hub,new T.LatheGeometry(profile,32),tire).rotation.z=PI*.5
   mesh(hub,new T.CylinderGeometry(.08,.08,w*1.025,20),grey).rotation.z=PI*.5
   for(let a of [-1,1]){
    ring(hub,.076,.004,w*.51*a,0,0,metal).rotation.y=PI/2
    ring(hub,.098,.0028,w*.504*a,0,0,0x3a3a34).rotation.y=PI/2
   }
   rod(hub,metal,[-.127,0,0],[.127,0,0],.027)
   for(let j=0;j<5;j++){let ang=j*TAU/5
    rod(hub,0x242426,[.51*w*s,0,0],[.51*w*s,.07*Math.cos(ang),.07*Math.sin(ang)],.013)}
  }
  // Driver legs, suit panels and shoes.
  rod(body,suit,[s*.148,.18,.17],[s*.237,.315,-.19],.087)
  rod(body,black,[s*.237,.316,-.18],[s*.198,.148,-.6],.066)
  ball(body,suit,s*.237,.31,-.19,.089,.08,.105)
  ball(body,black,.196*s,.185,-.612,.065,.085,.123).rotation.x=.9
  rod(body,lime,[s*.237,.384,-.19],[s*.20,.223,-.56],.012)
  let shoulder=[s*.223,.57,.19]
  let glove=group(wheel,s*.169,.015,.001)
  ball(glove,suit,0,0,.009,.048,.064,.047)
  for(let j=0;j<4;j++){
   let y=.041-j*.02
   ball(glove,black,-s*.004,y,-.007,.043,.013,.031)
   ball(glove,lime,-s*.008,y,.023,.031,.006,.013)
  }
  ball(glove,black,-s*.037,-.008,.018,.021,.042,.023).rotation.z=-s*.46
  ball(glove,white,.001,-.019,.048,.025,.025,.004)
  let upper=mesh(body,rodGeo,black),fore=mesh(body,rodGeo,suit),cuff=mesh(body,rodGeo,lime),stripe=mesh(body,rodGeo,white)
  sleeves.push({s,glove,upper,fore,cuff,stripe,shoulder:vec(shoulder)})
 }
 // Wheel moulding, hub, fasteners, top marker, steering shaft.
 rod(body,metal,[0,.112,-.508],[0,.449,-.196],.017)
 ring(wheel,.169,.017,0,0,0,black)
 for(let j of [0,PI]){
  ring(wheel,.169,.018,0,0,0,suit,j-.62,1.24)
  for(let a of [-.62,.58])ring(wheel,.169,.0185,0,0,0,lime,j+a,.043)
 }
 ring(wheel,.169,.0174,0,0,0,lime,1.49,.162)
 for(let i=0;i<3;i++){
  let a=[.076,PI-.076,-PI/2][i]
  box(wheel,grey,.092*Math.cos(a),.092*Math.sin(a),-.002,.149,.036,.012).rotation.z=a
  for(let d of [.055,.107])ball(wheel,metal,d*Math.cos(a),d*Math.sin(a),.006,.005,.005,.004)
 }
 mesh(wheel,new T.CylinderGeometry(.047,.047,.027,24),black).rotation.x=PI*.5
 mesh(wheel,new T.PlaneGeometry(.071,.028),brand,0,0,.015)
 for(let i=0;i<6;i++)ball(wheel,metal,.038*Math.cos(i*PI/3),.038*Math.sin(i*PI/3),.015,.003,.003,.002)
 box(wheel,black,0,.084,.007,.151,.078,.024)
 let panel=document.createElement('canvas');panel.width=256;panel.height=122
 let ctx=panel.getContext('2d'),screen=new T.CanvasTexture(panel);screen.colorSpace=T.SRGBColorSpace
 mesh(wheel,new T.PlaneGeometry(.141,.068),new T.MeshBasicMaterial({map:screen}),0,.084,.020)
 box(body,model?white:grey,0,.165,-.833,1.182,.16,.209)
 box(body,black,0,.096,-.827,1.268,.072,.236)
 box(body,lime,0,.249,-.847,.89,.016,.189)
 const nose=group(body,0,.252,-.625);nose.rotation.x=.39
 box(nose,white,0,0,0,.239,.069,.45)
 for(let s of [-1,1])box(nose,black,s*.098,.035,0,.042,.008,.45).rotation.y=-s*.05
 mesh(nose,new T.PlaneGeometry(.158,.144),nameplate,0,.04,-.024).rotation.x=-PI/2
 // Seat, engine and bumper for chase view.
 box(body,black,0,.131,.704,1.352,.176,.14)
 box(body,lime,0,.203,.781,.95,.034,.018)
 mesh(body,new T.PlaneGeometry(.202,.16),nameplate,0,.182,.791)
 box(body,0x333336,.33,.29,.309,.242,.25,.323)
 for(let i=0;i<7;i++)box(body,0x77797d,.33,.305+i*.016,.310,.254,.006,.267)
 if(model)rod(body,grey,[-.46,.323,.565],[.353,.323,.565],.057)
 else box(body,0x98382c,.357,.402,.178,.233,.193,.211)
 ball(driver,black,0,.409,.202,.246,.344,.177)
 box(driver,grey,0,.319,.372,.4,.245,.105)
 ball(driver,suit,0,.594,.177,.288,.119,.145)
 for(let s of [-1,1]){ball(driver,lime,.171*s,.604,.204,.043,.078,.128);ball(driver,white,.099*s,.56,.228,.026,.114,.115)}
 mesh(driver,new T.PlaneGeometry(.163,.112),nameplate,0,.522,.393)
 const head=group(driver,0,.815,.153)
 ball(head,black,0,0,0,.168,.175,.19)
 for(let s of [-1,1]){
  ring(head,.167,.018,.072*s,.001,.004,lime).rotation.y=PI/2
  ring(head,.155,.009,.1*s,.002,.004,white).rotation.y=PI/2
 }
 ball(head,0x101f29,0,-.008,-.065,.169,.078,.151)
 const badge=mesh(head,new T.PlaneGeometry(.139,.051),brand,0,.023,.191)
 badge.rotation.x=-.13
 for(let s of [-1,1]){
  rod(body,metal,[s*.46,.108,.53],[s*.552,.17,.689],.013)
  rod(body,grey,[s*.318,.124,.44],[s*.321,.215,.59],.019)
  box(body,0x393b41,s*.32,.14,.781,.29,.044,.015)
  for(let i=0;i<6;i++)box(body,metal,s*(.20+i*.047),.14,.794,.011,.037,.008).rotation.z=-.37
  box(body,white,s*.48,.19,.784,.14,.052,.008)
  box(body,lime,s*.465,.264,.094,.032,.012,.32).rotation.y=s*.14
  rod(body,grey,[s*.19,.128,-.469],[s*.454,.148,-.555],.019)
  ball(body,metal,s*.446,.148,-.555,.03,.025,.03)
 }
 if(model){
  rod(body,0x888d90,[-.485,.323,.566],[-.34,.323,.566],.068)
  rod(body,0x303030,[-.4,.335,.60],[-.48,.335,.64],.029)
  for(let j=0;j<6;j++)box(body,0x77797e,-.34,.37,.175+j*.045,.104,.264,.017)
 }else{
  box(body,0x353a3b,.371,.334,.545,.19,.125,.129)
  ball(body,grey,.381,.501,.22,.044,.022,.044)
 }
 let patch=mesh(base,new T.CircleGeometry(1,28),new T.MeshBasicMaterial({transparent:true,color:0x120f0b,opacity:.67,depthWrite:false}),-.03,.021,.025)
 patch.scale.set(.846,1.02,1);patch.rotation.x=-PI/2
 const showMod=car?attachModel(body,car):null
 let last=''
 function update(k,y,grade,chase){
  base.position.set(k.x,y,k.z);base.rotation.set(grade,-k.h-PI/2,k.bank||0,'YXZ')
  body.rotation.z=k.real?.000033*k.twist:.0013*k.ay
  head.rotation.z=k.ay*.009;head.rotation.y=-k.steer*.82;head.rotation.x=clampLean(k.ax);driver.position.x=k.real?-k.brace*.74:-.0034*k.ay
  showMod?.(chase,k);driver.visible=!!chase&&!car
  wheel.rotation.z=-k.steer*3.5
  for(let [i,hub] of tires.entries()){hub.rotation.x=-k.spin;let axle=i%2===0;let index=axle?(i<2?2:3):(i<2?0:1);hub.parent.position.y=.143+(k.real?k.tyres[index].travel:axle&&k.tyres[index].load<15?.014:0);if(axle)hub.parent.position.x=(i<2?-1:1)*(.592+k.spec.setup.axle/2000)}
  for(let x of front)x.rotation.y=-k.steer
  rim.updateMatrix();wheel.updateMatrix()
  for(let {s,glove,upper,fore,cuff,stripe,shoulder} of sleeves){
   let wrist=glove.position.clone().applyMatrix4(wheel.matrix).applyMatrix4(rim.matrix)
   let elbow=new T.Vector3(s*.294,.309+wrist.y*.14,.084)
   stretch(upper,shoulder,elbow,.075);stretch(fore,elbow,wrist,.053)
   stretch(cuff,elbow.clone().lerp(wrist,.69),elbow.clone().lerp(wrist,.85),.055)
   stretch(stripe,elbow.clone().lerp(wrist,.59),elbow.clone().lerp(wrist,.68),.054)
  }
  let speed=Math.round(Math.hypot(k.u,k.v)*3.6),rpm=Math.round(k.rpm/100)*100,key=speed+' '+rpm
  if(key!==last){
   ctx.fillStyle='#11161b';ctx.fillRect(0,0,256,122);ctx.fillStyle='#ecf3f6';ctx.textAlign='center';ctx.font='bold 83px Arial';ctx.fillText(speed,77,98)
   ctx.fillStyle='#c9f332';ctx.font='bold 33px Arial';ctx.fillText(rpm,192,72)
   ctx.fillStyle='#9ca8ac';ctx.font='bold 17px Arial';ctx.fillText('R P M',192,99)
   for(let j=0;j<16;j++){ctx.fillStyle=j>rpm/k.spec.red*16?'#3a444b':j<12?'#cbf739':'#fb4637';ctx.fillRect(4+j*15.6,6,12,11)}
   screen.needsUpdate=true;last=key
  }
 }
 return {update}
}

// Low-poly, translucent reference kart. Ghost is never sent to the physics solver.
export function makeGhost(scene){
 const group=new T.Group()
 group.name='ghost';group.visible=false;scene.add(group)
 const dark=new T.MeshBasicMaterial({color:0x42acd4,opacity:.32,transparent:true,depthWrite:false})
 const ice=new T.MeshBasicMaterial({color:0x92faff,opacity:.47,transparent:true,depthWrite:false})
 function part(geo,m,x,y,z){
  const o=new T.Mesh(geo,m);o.position.set(x,y,z);group.add(o);return o
 }
 part(new T.BoxGeometry(1.22,.19,1.04),dark,0,.18,-.1)
 part(new T.BoxGeometry(1.29,.12,.21),ice,0,.15,.663)
 part(new T.BoxGeometry(1.18,.13,.21),ice,0,.17,-.84)
 for(let s of [-1,1])for(let d of [-.594,.421])part(new T.CylinderGeometry(.145,.145,.195,12),dark,s*.59,.15,d).rotation.z=PI/2
 part(new T.BoxGeometry(.44,.43,.28),dark,0,.45,.19)
 part(new T.SphereGeometry(.176,12,8),ice,0,.811,.174)
 for(let s of [-1,1])part(new T.BoxGeometry(.151,.13,.42),ice,s*.195,.5,.02).rotation.x=-.27
 return (pose,track,k)=>{
  group.visible=!!pose&&Math.hypot(k.x-pose.x,k.z-pose.z)>1.85
  if(!group.visible)return
  let p=track.at(pose.i)
  group.position.set(pose.x,p.y+.026,pose.z)
  group.rotation.set(p.grade,-pose.h-PI/2,0,'YXZ')
 }
}

export function attachModel(body,car){
 const pivot=new T.Group(),obj=car.root.clone(true)
 obj.userData.sharedAsset=true
 pivot.add(obj);obj.rotateY(car.rotation*Math.PI/180)
 const bb=new T.Box3().setFromObject(pivot),center=bb.getCenter(new T.Vector3()),size=bb.getSize(new T.Vector3())
 const scale=1.79/Math.max(size.z,size.x,.001)
 obj.position.sub(new T.Vector3(center.x,bb.min.y,center.z));pivot.scale.setScalar(scale)
 pivot.position.y=.014;body.add(pivot)
 const wheels=[]
 obj.traverse(o=>{
  if(/^WHEEL_[LR][FR]$/i.test(o.name))wheels.push({o,q:o.quaternion.clone(),steer:/F$/i.test(o.name)})
 })
 return (chase,k)=>{
  pivot.visible=!!chase
  for(let child of body.children)if(child!==pivot)child.visible=!chase
  if(chase)for(let p of wheels){
   p.o.quaternion.copy(p.q)
   if(p.steer)p.o.rotateY(-k.steer)
   p.o.rotateX(-k.spin)
  }
 }
}
