'use strict';
const walk=(()=>{

const view=$('walkView'),container=$('walk'),mini=$('walkMini'),dial=$('dlg'),keys=new Set(),PI2=2*pi
const st={x:0,y:0,eye:2.05,yaw:0,pitch:0,fast:false,on:false,bob:0,step:0,focal:700,scale:1,near:null,aim:null,selected:null,w:0,h:0,shakeX:0,shakeY:0,shakeZ:0}
let walkingMap,previewMap,intactPreviewMap,intactObstacles=[],intactPicking=[],walkAlpha=null,landOnlyAlpha=null,intactWalkAlpha=null,walkMaskW=0,walkMaskH=0,runId=0,animation=0,last=0,obstacles=[],picking=[],nearbyTrees=[],lamps=[],start,engine,worldSeed=1,oldFocus,dirtyFrame=true,held=null,joy=null,dragX=0,dragY=0,joyX=0,joyY=0,joySmoothX=0,joySmoothY=0,joySprint=false,joyAutoRun=false,loading=false,changedCampus=false
const normalize=t=>(t%PI2+PI2)%PI2
const groundTypes=new Set(['park','water','track','court','plaza'])
const entries=[
 ['主教学楼',422,217,422,134,14.2],
 ['翡翠科教楼A座',586,201,589,309,17],
 ['图书馆',566,516,510.5,440.8,15],
 ['原教学楼',698,178,710,124,11]]
const scenic=[
 {'主教学楼':[422,217,14.2],'斛兵塘':[621,757,3.4],'图书馆':[371,535,12],'校史馆':[510,777,4],'斛兵礼堂':[493,797,8],'西操场':[372,420,3.3],'东操场':[486,418,3.3]},
 {'翡翠科教楼A座':[563,223,22],'翡翠科教楼B座':[616,224,22],'图书馆':[351,679,12],'励人湖':[495,380,3.5],'体育馆':[756,168,7.4]},
 {'图书馆':[566,516,15],'景明湖':[538,495,3.5],'东门':[552,499,6.6]},
 {'原教学楼':[698,178,11],'原图书馆':[654,238,7],'娘娘池':[612,165,3.6]}]
const localPt=(p,u,v)=>[p.x+u*cos(p.r*rad)-v*sin(p.r*rad),p.y+u*sin(p.r*rad)+v*cos(p.r*rad)]
const worldUV=(p,x,y)=>[(x-p.x)*cos(p.r*rad)+(y-p.y)*sin(p.r*rad),-(x-p.x)*sin(p.r*rad)+(y-p.y)*cos(p.r*rad)]
function makeDrawing(w,h){let c=document.createElement('canvas');c.width=w;c.height=h;return c}
function walkTree(x,y){
 if(ci===1&&y>469&&y<485&&x>411&&x<490)return false
 if(ci===3&&abs(y-174)<6&&abs(x-597)<13)return false
 return true
}
function onCrossing(x,y){
 if(shortBridgeLevel(x,y))return shortBridge.owner
 if(ci===0&&pondWalkHeight(x,y)>.001)return places[1]
 if(ci===1&&abs(y-477)<4.5&&abs(x-448)<27.6)return places[5]
 if(ci===2&&x>415&&x<497&&y>473&&y<526&&lakeDeck(x,y)>.001)return places[3]
 if(ci===3&&x>578&&x<607&&y>168&&y<186&&deckHeight(x,y)>.001)return places[31]
}
function floorZ(x,y){
 const z=terrainZ(x,y),above=deckHeight(x,y)
 if(ci===0&&abs(y-729.49)<.392&&(abs(x-494.66)<2.785||abs(x-505.9)<2.785))return z+.495
 if(ci===1&&abs(x-places[7].x)<29&&abs(y-places[7].y)<24)return max(z,windFloor(x-places[7].x,y-places[7].y))
 if(above>0)return z+above
 for(let b of walkStairs){
  let u=x-b.x,v=y-b.y
  if(abs(u)>b.width+b.length+1.7||abs(v)>b.width+b.length+1.7)continue
  let d=(-u*b.s+v*b.c)*b.side
  if(d>=-1.18&&d<b.length&&abs(u*b.c+v*b.s)<b.width)return z+b.base+b.rise*(1-max(d,0)/b.length)
 }
 return z
}
function deckHeight(x,y){
 if(ci===2){
 let [u,v]=worldUV(places[23],x,y)
 if(abs(u)<6.61&&v>-7.86&&v<10.23)return .844*clamp(v>=0?(10.2-v)/5.1:(v+7.852)/2.748,0,1)
 }
 if(ci===1&&x>=624.95&&x<=640.31&&y>79&&y<161)return spectatorHeight(x,y)
 if(ci===1&&abs(x-759)<10.702&&y>99&&y<103.02)return .83*clamp((103.02-y)/2.3,0,1)
 const crossing=shortBridgeLevel(x,y)
 if(crossing)return crossing
 if(ci===0&&x>630&&x<660&&y>673&&y<711)return pondWalkHeight(x,y)
 if(ci===1&&abs(y-308)<21.8){
  const u=abs(abs(x-twinAxis)-37.5),v=abs(y-308)
  if(u<12.68&&v>=12.89&&v<=21.76)return .34*clamp(21.76-v,0,1)
 }
 if(ci===2&&x>415&&x<497&&y>473&&y<526)return lakeDeck(x,y)
 if(ci===0&&abs(x-422)<16.1&&y>148&&y<160.23)return clamp((160.23-y)/3.51,0,1)*1.53
 if(ci===0&&abs(x-422)<15.83&&y>107.67&&y<118.02)return clamp((y-107.678)/2.982,0,1)*1.24
 if(ci===1&&abs(x-448)<25.1&&abs(y-477)<4.2)return bridgeHeight((x-423)/50)
 if(ci===3){
 let u=(x-597)*.96126-(y-174)*.27564,v=(x-597)*.27564+(y-174)*.96126
 if(abs(u)<8.51&&abs(v)<1.49)return lotusProfile((u+8.5)/17)
 const d=hypot(x-586,y-178)
 if(d<6.93)return .64*clamp((6.93-d)/1.36,0,1)
 }
 if(ci===2){
 let [u,v]=worldUV(places.find(p=>p.name==='图书馆'),x,y)
 if(abs(u)<9.97&&v>29&&v<34.2)return 1.104*clamp((34.14-v)/3.24,0,1)
 }
 if(ci===1&&abs(x-364)<16&&y>612&&y<630)return jadeEntryLevel(x,y)
 return 0
}
// Preset views face along a walkable route or across a building's approach.
const stops=[
 [['主楼台阶',0,422,180,0,17.5],['西侧连廊',14,280.48,158,344,6],['宁国路门',9,77,543,270,4.7],['北门中轴线',11,422,24.7,180,10.4],['斛兵塘水廊',1,633.5,676.5,90,1.8],['校史馆',4,442.7,734,88.12,5.1]],
 [['白鹭桥',5,421,477,90,4.5],['双塔广场',22,590.25,201,180,17],['生态谷',6,516,595.5,154.3,.7],['东风广场',7,457.5,311.3,0,12.8],['图书馆圆塔',9,447,559.82,264,16.25],['图书馆南门',9,371.1,649.7,347.5,10.1]],
 [['后山步道',5,192,382,211,-3.1],['景明湖栈桥',3,420.38,480.06,142,1.2],['图书馆前坡',7,566,516,-36.4,6],['新安学堂',24,536.8,352,94.8,17.8]],
 [['拱桥与六角亭',31,607.8,170.9,254,6],['娘娘池岸',31,612,156,234,1.5],['老教学楼',0,698,178,12.5,11],['原图书馆',10,669,249,343.6,6.3]]
]
function stopPosition(stop){
 const [label,id,x,y,dir,look]=stop
 let [u,v]=vacant(x,y,16)||vacant(x,y)||vacant(...entries[ci].slice(1,3))
 return {x:u,y:v,yaw:dir*rad,pitch:look*rad,p:places[id],label}
}
function visitStop(index,stop){
 if(dial.open)dial.close()
 if(index!==ci){
  exitWalk();loadCampus(index);openWalk(null,stop)
 }else{
  spawn(stopPosition(stop))
  toast('已到达'+stop[0],1300)
 }
}
function reliefOverlay(g){
 const {cols,rows,mesh:vertices,step,offset,datum}=relief
 const canvas=makeDrawing(cols,rows),ctx=canvas.getContext('2d')
 let ink=ctx.createImageData(cols,rows),q=ink.data
 for(let i=0;i<cols*rows;i++){
  let l=vertices[i*4+3]
  let a=min(64,abs(l-1)*298)
  q[i*4]=l<1?21:253;q[i*4+1]=l<1?73:249;q[i*4+2]=l<1?80:220;q[i*4+3]=a
 }
 ctx.putImageData(ink,0,0)
 g.save()
 g.beginPath();for(let [x,y] of campus.outline)g.lineTo(x,y)
 g.clip()
 g.drawImage(canvas,-offset-step/2,-offset-step/2,cols*step,rows*step)
 if(shortBridge){
  g.beginPath();for(let [x,y] of shortBridge.points)g.lineTo(x,y)
  g.lineJoin=g.lineCap='round';g.strokeStyle='#a8987f';g.lineWidth=shortBridge.half*2+.38;g.stroke()
  g.strokeStyle='#fff8e8';g.lineWidth=shortBridge.half*2-1.32;g.stroke()
 }
 if(ci===0||ci===2){
  g.beginPath()
  for(let [x,y] of ci===0?hubingWalk:jingmingRoute)g.lineTo(x,y)
  g.lineJoin=g.lineCap='round';g.strokeStyle='#fff7e6';g.lineWidth=6.4;g.stroke()
  g.lineWidth=3.9;g.strokeStyle='#aa744b';g.stroke()
 }
 g.restore()
}

function setupSpace(){
 const {w,h,outline,water,roads}=campus
 indexHeadroom()
 const map=makeDrawing(w*2,h*2),m=map.getContext('2d',{willReadFrequently:true})
 m.scale(2,2)
 function path(ps){m.beginPath();for(let [x,y] of ps)m.lineTo(x,y)}
 m.fillStyle='#fff';path(outline);m.fill()
 m.globalCompositeOperation='destination-out'
 for(let area of water){path(area);m.fill()}
 m.globalCompositeOperation='source-over';m.strokeStyle='white';m.lineJoin='round';m.lineCap='round'
 m.save();path(outline);m.clip()
 for(let [w,...points] of roads){path(points);m.lineWidth=max(1,w-1.4);m.stroke()}
 if(shortBridge){path(shortBridge.points);m.lineWidth=shortBridge.half*2-1.09;m.stroke()}
 if(ci===0){path(hubingWalk);m.lineWidth=3.18;m.stroke()}
 if(ci===1){m.fillRect(421,473.65,54,6.7)}
 if(ci===2){path(jingmingRoute);m.lineWidth=2.54;m.stroke()}
 if(ci===3){
 m.beginPath();m.arc(586,178,7,0,PI2);m.fill()
 m.save();m.translate(597,174);m.rotate(-16*rad);m.fillRect(-10,-1.1,20,2.2);m.restore()
 }
 m.restore();m.globalCompositeOperation='destination-out'
 if(ci===0)for(let {u,v,r,w,l} of waterSupports){
  m.save();m.translate(u,v);m.rotate(r);m.fillRect(-w/2-.46,-l/2-.46,w+.92,l+.92);m.restore()
 }
 if(ci===0){m.beginPath();m.arc(pressPool.x,pressPool.y,pressPool.r+.23,0,PI2);m.fill()}
 if(ci===1)for(let y of [472.85,481.15])m.fillRect(422.5,y-.58,51,1.16)
 if(ci===2){
 for(let segment of boardwalk){
 const {x,y,dx,dy,d}=segment
 m.save();m.translate(x,y);m.rotate(Math.atan2(dy,dx))
 for(let s of [-1,1])m.fillRect(1.32,1.8*s-.36,d-2.64,.72)
 m.restore()
 }
 }
 if(ci===3){
 for(let i=0;i<6;i++){m.beginPath();m.arc(586+4.21*cos(i*pi/3+.18),178+4.21*sin(i*pi/3+.18),.61,0,PI2);m.fill()}
 for(let i of [0,1,3,4]){
  const p=k=>[586+4.21*cos(k*pi/3+.18),178+4.21*sin(k*pi/3+.18)]
  path([p(i),p(i+1)]);m.lineWidth=1.06;m.stroke()
 }
 m.save();m.translate(597,174);m.rotate(-16*rad)
 for(let s of [-1,1])m.fillRect(-8.5,s*1.445-.45,17,.9)
 m.restore()
 }
 if(ci===0)for(let y of [169,184,203,220])for(let x of [409.5,434.5])m.fillRect(x-.65,y-2.4,1.3,4.8)
 if(ci===1){
  // Paved approaches outside the perimeter and the two on-foot lanes.
  m.save();m.globalCompositeOperation='source-over';m.fillStyle='#fff'
  m.beginPath();m.roundRect(567.6,11.5,49.8,32.4,3);m.fill()
  m.translate(582,768);m.rotate(-45*rad);m.beginPath();m.roundRect(-23.64,-4.92,47.28,46.02,4.3);m.fill()
  m.restore()
 }
 // The paved north entrance plaza continues to the sidewalk, outside the fence.
 if(ci===0){
  m.save();m.globalCompositeOperation='source-over';m.fillStyle='#fff'
  m.beginPath();m.roundRect(402,22,40,23.5,3.5);m.fill();m.restore()
 }
 const W2=map.width,H2=map.height
 walkMaskW=W2;walkMaskH=H2
 {
  const rawLand=m.getImageData(0,0,W2,H2).data
  landOnlyAlpha=new Uint8Array(W2*H2)
  for(let i=0,j=3;i<landOnlyAlpha.length;i++,j+=4)landOnlyAlpha[i]=rawLand[j]
 }
 picking=[];obstacles=[];nearbyTrees=[];lamps=[]
 function add(p,u,v,w,l,z,walk=true,pick=true){
 let [x,y]=localPt(p,u,v)
 const b={x,y,w,l,z,p,r:p.r,cs:cos(rad*p.r),sn:sin(rad*p.r)}
 if(pick)picking.push(b)
 if(walk){
 obstacles.push(b)
 m.save();m.translate(x,y);m.rotate(rad*p.r);m.fillRect(-w/2-.34,-l/2-.34,w+.68,l+.68);m.restore()
 }
 }
 for(let p of places){
 const {name,t,x,y,w,l,z,r}=p
 if(groundTypes.has(t)){
  if(name==='东风广场')for(let [u,v,h] of windSupports)add(p,u,v,.4,.4,h)
  continue
 }
 if(p.crafted){
 for(let b of p.solids){
 const z=parentSite(p)
 const shape={...b,p:z,cs:cos(rad*b.r),sn:sin(rad*b.r)}
 picking.push(shape)
 if((b.base||0)<2.4){
  obstacles.push(shape)
  m.save();m.translate(b.x,b.y);m.rotate(rad*b.r)
  let extra=b.w<1.1||b.l<1.1?.20:.26
  m.fillRect(-b.w/2-extra,-b.l/2-extra,b.w+2*extra,b.l+2*extra)
  m.restore()
 }
 }
 continue
 }
 if(t==='gate'){
 for(let k of [-.45,-.23,.23,.45])add(p,w*k,0,w*.09,l+.6,z*.8)
 add(p,0,0,w,l,z,false)
 picking.at(-1).base=z*.74;continue
 }
 if(name==='主教学楼'){
 add(p,0,0,43.1,30,37.5)
 for(let e of [-1,1]){
 add(p,e*59.4,-2,75.7,22,32.5);add(p,e*104.25,-.24,14.1,27.6,33)
 add(p,e*17.64,20.65,3,11.6,2.55)
 }
 add(p,0,16.12,26.8,2.66,36.71)
 for(let k of [-12.65,-4.24,4.24,12.65])add(p,k,20.54,1.65,1.79,11.67)
 add(p,0,-15.29,33.26,2.58,36.64)
 for(let x of [-12.42,-4.14,4.14,12.42])add(p,x,-19.05,1.57,1.81,11.25)
 for(let e of [-1,1])add(p,e*16.96,-20.7,2.34,10.75,2.26)
 }else if(t==='lib'&&ci===2){
 if(name){
 add(p,0,1.52,54.9,55,22)
 for(let e of [-1,1])add(p,e*9.66,32.35,.61,4.35,2.1)
 add(p,0,29.59,19,2.46,12.7)
 for(let side of [-1,1])add(p,15*side,28.6,4,2.9,18.9)
 add(p,0,-4.1,40,22.2,42,false)
 }
 }else if(t==='lib'&&ci===1){
 add(p,0,0,w,l,z)
 if(y>610)add(p,0,l*.5,14,.72,6.4)
 }else if(name==='产学研综合楼'){
 add(p,0,0,w,l,14.9);add(p,0,0,w*.69,l*.69,z+5,false)
 }else{
 add(p,0,0,w,l,z)
 if(name&&!['sport','home','dorm'].includes(t)&&w>=8)add(p,0,l*.5,min(t==='lib'?24:t==='food'?15:9,w*.42)+1.48,2.38,z*.85)
 }
 }
 for(let [x,y,s,k,kind] of trees){
 if(!walkTree(x,y))continue
 nearbyTrees.push([x,y,s,k,kind])
 m.beginPath();m.arc(x,y,.26+s*.02,0,PI2);m.fill()
 }
 for(let [ww,...pts] of roads){
 if(ww<8.5)continue
 let distance=22
 for(let j=1;j<pts.length;j++){
 let [x,y]=pts[j-1],dx=pts[j][0]-x,dy=pts[j][1]-y,len=hypot(dx,dy)
 for(;distance<len;distance+=46){
 for(let side of [-1,1]){
 let u=x+(distance*dx-(ww/2+1.1)*dy*side)/len,v=y+(distance*dy+(ww/2+1.1)*dx*side)/len
 if(!inside(outline,u,v)||water.some(a=>inside(a,u,v))||lamps.some(([a,b])=>hypot(u-a,v-b)<8))continue
 if(ci===0&&u>402&&u<442&&v>43&&v<237||ci===1&&abs(v-477)<6&&abs(u-448)<27||ci===2&&hypot(u-527,v-466)<19)continue
 if(nearbyTrees.some(([x,y])=>(x-u)**2+(y-v)**2<5))continue
 lamps.push([u,v,Math.atan2(dy,dx)/rad,side])
 m.beginPath();m.arc(u,v,.20,0,PI2);m.fill()
 }}
 distance-=len
 }}
 m.setTransform(1,0,0,1,0,0);m.globalCompositeOperation='source-over'
 {
  const rawWalk=m.getImageData(0,0,W2,H2).data
  walkAlpha=new Uint8Array(W2*H2)
  for(let i=0,j=3;i<walkAlpha.length;i++,j+=4)walkAlpha[i]=rawWalk[j]
  intactWalkAlpha=walkAlpha.slice()
 }
 walkingMap=map
 previewMap=makeDrawing(w*2,h*2)
 let g=previewMap.getContext('2d')
 g.scale(2,2);g.fillStyle='#edf1ed';g.fillRect(0,0,w,h)
 g.drawImage(land,-land.offset,-land.offset,land.width/3,land.height/3)
 reliefOverlay(g)
 for(let p of places)if(p.z>1&&!groundTypes.has(p.t)){
 if(p.crafted&&p.solids.length&&p.t!=='home'&&p.t!=='dorm'){
  // Draw accessible courtyards, colonnades and doorways as open ground.
  // These are the same local rectangles that block movement above.
  g.save()
  const fill=p.t==='lib'?'#9e96bf':p.t==='gate'?'#b8684b':ci===0&&p.id===4?'#b57358':'#98b0b3'
  g.fillStyle=fill
  for(let b of p.solids){
   g.save();g.translate(b.x,b.y);g.rotate(b.r*rad)
   if(min(b.w,b.l)>2){
    g.fillStyle='#ffffffdb';g.fillRect(-b.w/2-.43,-b.l/2-.43,b.w+.86,b.l+.86)
    g.fillStyle=fill
   }else if(min(b.w,b.l)<.74)g.fillStyle='#725e4e'
   let w=max(.57,b.w),l=max(.57,b.l)
   g.fillRect(-w*.5,-l*.5,w,l)
   g.restore()
  }
  if(ci===0&&p.id===4){
   g.beginPath();g.arc(pressPool.x,pressPool.y,pressPool.r,0,PI2);g.fillStyle='#489ba1';g.fill()
   g.fillStyle='#729a5d'
   for(const [x,y] of [[524.02,730.32],[494.53,726.84],[506.38,726.64]]){
    g.beginPath();g.arc(x,y,1.65,0,PI2);g.fill()
   }
  }
  g.restore()
  continue
 }
 g.save();g.translate(p.x,p.y);g.rotate(rad*p.r)
 if(ci===1&&p.id===26){
  g.fillStyle='#8c9fa879';g.strokeStyle='#768e96';g.lineWidth=.82
  g.setLineDash([2.8,2.3])
  for(let [y,w,h] of [[-6.7,30.6,10.4],[34.4,32.4,12.91]]){g.fillRect(-w/2,y-h/2,w,h);g.strokeRect(-w/2,y-h/2,w,h)}
  g.restore();continue
 }
 g.fillStyle=p.t==='dorm'?'#d5ad92':p.t==='home'?'#d3af90':p.t==='lib'?'#9e96bf':p.t==='gate'?'#b8684b':'#98b0b3'
 g.strokeStyle='#ffffff';g.lineWidth=1.2;g.fillRect(-p.w*.5,-p.l*.5,p.w,p.l);g.strokeRect(-p.w*.5,-p.l*.5,p.w,p.l);g.restore()
 }
 g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over'
 intactPreviewMap=makeDrawing(w*2,h*2);intactPreviewMap.getContext('2d').drawImage(previewMap,0,0)
 intactObstacles=obstacles.slice();intactPicking=picking.slice()
 applyDestroyedToWalk()
}
// ZERO-READBACK Pure-RAM 1-Byte Alpha Walk Mask Updater (<0.05ms, ZERO Canvas getImageData GPU stalls!)
function _zeroWalkCircle(cx,cy,rad){
 const r2=rad*2,rSq=r2*r2,cx2=cx*2,cy2=cy*2
 const px0=clamp(Math.floor(cx2-r2),0,walkMaskW-1),py0=clamp(Math.floor(cy2-r2),0,walkMaskH-1)
 const px1=clamp(Math.ceil(cx2+r2),0,walkMaskW-1),py1=clamp(Math.ceil(cy2+r2),0,walkMaskH-1)
 for(let py=py0;py<=py1;py++){
  const dy=py+.5-cy2,dy2=dy*dy,row=py*walkMaskW
  for(let px=px0;px<=px1;px++){
   const dx=px+.5-cx2
   if(dx*dx+dy2<=rSq)walkAlpha[row+px]=0
  }
 }
}
function clearCellsFromWalk(place,groundCells){
 if(!walkAlpha||!landOnlyAlpha||!walkMaskW||!groundCells||!groundCells.length)return
 const pm=previewMap?previewMap.getContext('2d'):null
 const W2=walkMaskW,H2=walkMaskH
 let cx0=Infinity,cy0=Infinity,cx1=-Infinity,cy1=-Infinity
 if(pm){pm.save();pm.setTransform(1,0,0,1,0,0);pm.globalCompositeOperation='source-over'}
 for(let k=0;k<groundCells.length;k++){
  const c=groundCells[k]
  const a=(c.r||0)*rad,ca=cos(a),sa=sin(a),acs=abs(ca),asn=abs(sa),hw=c.w*.5+1.15,hl=c.l*.5+1.15
  const ex=hw*acs+hl*asn,ey=hw*asn+hl*acs
  if(c.x-ex<cx0)cx0=c.x-ex;if(c.x+ex>cx1)cx1=c.x+ex
  if(c.y-ey<cy0)cy0=c.y-ey;if(c.y+ey>cy1)cy1=c.y+ey
  const px0=clamp(Math.floor((c.x-ex)*2),0,W2-1),py0=clamp(Math.floor((c.y-ey)*2),0,H2-1)
  const px1=clamp(Math.ceil((c.x+ex)*2),0,W2-1),py1=clamp(Math.ceil((c.y+ey)*2),0,H2-1)
  if(asn<1e-4){
   for(let py=py0;py<=py1;py++){
    const row=py*W2
    walkAlpha.set(landOnlyAlpha.subarray(row+px0,row+px1+1),row+px0)
   }
  }else{
   for(let py=py0;py<=py1;py++){
    const dy=(py+.5)*.5-c.y,row=py*W2
    for(let px=px0;px<=px1;px++){
     const dx=(px+.5)*.5-c.x
     const lu=dx*ca+dy*sa,lv=-dx*sa+dy*ca
     if(abs(lu)<=hw&&abs(lv)<=hl)walkAlpha[row+px]=landOnlyAlpha[row+px]
    }
   }
  }
  if(pm){
   pm.save();pm.scale(2,2);pm.translate(c.x,c.y);pm.rotate(a)
   pm.fillStyle='#b6afa3';pm.strokeStyle='#8a8175';pm.lineWidth=.7
   pm.fillRect(-c.w*.5,-c.l*.5,c.w,c.l);pm.strokeRect(-c.w*.5,-c.l*.5,c.w,c.l);pm.restore()
  }
 }
 if(pm){pm.restore();pm.setTransform(1,0,0,1,0,0);pm.globalCompositeOperation='source-over'}
 // Re-cut ONLY ALIVE trees & lamps inside dirty world bbox (pure RAM, <0.01ms)
 if(destructibleProps.length){
  for(let i=0;i<destructibleProps.length;i++){
   const pr=destructibleProps[i]
   if(!pr.alive)continue
   const tr=pr.kind==='tree'?.26+pr.s*.02:.20
   if(pr.x+tr<cx0||pr.x-tr>cx1||pr.y+tr<cy0||pr.y-tr>cy1)continue
   _zeroWalkCircle(pr.x,pr.y,tr)
  }
 }else{
  for(let i=0;i<nearbyTrees.length;i++){
   const [tx,ty,ts]=nearbyTrees[i],tr=.26+ts*.02
   if(tx+tr<cx0||tx-tr>cx1||ty+tr<cy0||ty-tr>cy1)continue
   _zeroWalkCircle(tx,ty,tr)
  }
  for(let i=0;i<lamps.length;i++){
   const [lx,ly]=lamps[i]
   if(lx+.20<cx0||lx-.20>cx1||ly+.20<cy0||ly-.20>cy1)continue
   _zeroWalkCircle(lx,ly,.20)
  }
 }
 // 0.02ms incremental headroom clear (replaces 80ms full-campus indexHeadroom() stall!)
 if(overhead&&overhead.cells){
  const {span,n,cells}=overhead
  const gx0=Math.floor(cx0/span),gx1=Math.floor(cx1/span),gy0=Math.floor(cy0/span),gy1=Math.floor(cy1/span)
  for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++)cells.delete(gy*n+gx)
 }
}
function clearPropCircleFromWalk(x,y,rad){
 if(!walkAlpha||!landOnlyAlpha||!walkMaskW)return
 const r=(rad+.55)*2,rSq=r*r,cx2=x*2,cy2=y*2
 const px0=clamp(Math.floor(cx2-r),0,walkMaskW-1),py0=clamp(Math.floor(cy2-r),0,walkMaskH-1)
 const px1=clamp(Math.ceil(cx2+r),0,walkMaskW-1),py1=clamp(Math.ceil(cy2+r),0,walkMaskH-1)
 for(let py=py0;py<=py1;py++){
  const dy=py+.5-cy2,dy2=dy*dy,row=py*walkMaskW
  for(let px=px0;px<=px1;px++){
   const dx=px+.5-cx2
   if(dx*dx+dy2<=rSq)walkAlpha[row+px]=landOnlyAlpha[row+px]
  }
 }
}
function clearBuildingFromWalk(rec){
 if(!rec)return
 obstacles=obstacles.filter(b=>parentSite(b.p).id!==rec.id)
 picking=picking.filter(b=>parentSite(b.p).id!==rec.id)
 // Restore full building AABB (+1.5m margin) directly from pure-RAM landOnlyAlpha so zero invisible wall slivers remain!
 if(walkAlpha&&landOnlyAlpha&&walkMaskW){
  const px0=clamp(Math.floor((rec.x0-1.5)*2),0,walkMaskW-1),py0=clamp(Math.floor((rec.y0-1.5)*2),0,walkMaskH-1)
  const px1=clamp(Math.ceil((rec.x1+1.5)*2),0,walkMaskW-1),py1=clamp(Math.ceil((rec.y1+1.5)*2),0,walkMaskH-1)
  for(let py=py0;py<=py1;py++){
   const row=py*walkMaskW
   walkAlpha.set(landOnlyAlpha.subarray(row+px0,row+px1+1),row+px0)
  }
 }
 if(overhead&&overhead.cells){
  const {span,n,cells}=overhead
  const gx0=Math.floor(rec.x0/span),gx1=Math.floor(rec.x1/span),gy0=Math.floor(rec.y0/span),gy1=Math.floor(rec.y1/span)
  for(let gy=gy0;gy<=gy1;gy++)for(let gx=gx0;gx<=gx1;gx++)cells.delete(gy*n+gx)
 }
}
function applyDestroyedToWalk(){
 if(!destruction||!walkAlpha)return
 const groundCells=destruction.getDestroyedGroundCells()
 if(groundCells.length)clearCellsFromWalk(null,groundCells)
 for(const rec of destruction.getDestroyedRecords())clearBuildingFromWalk(rec)
}
function restoreAllInWalk(){
 if(!walkAlpha||!intactWalkAlpha)return
 walkAlpha.set(intactWalkAlpha)
 if(previewMap&&intactPreviewMap){
  const pm=previewMap.getContext('2d')
  pm.save();pm.setTransform(1,0,0,1,0,0);pm.globalCompositeOperation='source-over'
  pm.clearRect(0,0,previewMap.width,previewMap.height);pm.drawImage(intactPreviewMap,0,0)
  pm.restore();pm.setTransform(1,0,0,1,0,0);pm.globalCompositeOperation='source-over'
 }
 obstacles=intactObstacles.slice();picking=intactPicking.slice()
 if(intactWalkFoliage&&walkFoliage&&walkFoliage.length===intactWalkFoliage.length){
  walkFoliage.set(intactWalkFoliage)
  if(engine&&engine.syncFoliage)engine.syncFoliage(0,walkFoliage.length)
 }
 if(intactPainted&&painted&&painted.length===intactPainted.length){
  painted.set(intactPainted)
  if(engine&&engine.syncStreet)engine.syncStreet(0,painted.length)
 }
 for(const pr of destructibleProps)pr.alive=true
 for(let i=0;i<trees.length;i++)trees[i][5]=0
 indexHeadroom()
 if(st.on&&!loading){
  const curGround=floorZ(st.x,st.y)
  const trapped=!safe(st.x,st.y,.35)||feet+eyeHeight+headSpace>ceilingAt(st.x,st.y,curGround)+.002
  if(trapped){
   let spot=safe(st.x,st.y,.38)&&curGround+eyeHeight+headSpace<=ceilingAt(st.x,st.y,curGround)+.002?[st.x,st.y]:null
   if(!spot){
    for(let radius=.65;radius<120&&!spot;radius+=.73){
     const n=round(8+radius*4)
     for(let j=0;j<n;j++){
      const u=st.x+radius*sin(j*PI2/n),v=st.y+radius*cos(j*PI2/n)
      if(!safe(u,v,.44))continue
      const fg=floorZ(u,v)
      if(fg+eyeHeight+headSpace<=ceilingAt(u,v,fg)+.002){spot=[u,v];break}
     }
    }
    if(!spot)spot=vacant(st.x,st.y,120)||vacant(entries[ci][1],entries[ci][2],120)
   }
   if(spot){
    st.x=spot[0];st.y=spot[1]
    landOn(floorZ(st.x,st.y))
    if(physics)physics.syncPlayer(st.x,st.y,feet,0,0,0)
    toast('建筑已重建，已自动移至附近安全空地',1800)
   }
  }
 }
}
function clear(x,y){
 return x>0&&y>0&&x<campus.w&&y<campus.h&&walkAlpha&&walkAlpha[(y*2|0)*walkMaskW+(x*2|0)]>96&&!bridgeContact(x,y)
}
function safe(x,y,margin=0){return clear(x,y)&&(!margin||clear(x-margin,y)&&clear(x+margin,y)&&clear(x,y-margin)&&clear(x,y+margin))}
function vacant(x,y,range=95){
 if(safe(x,y,.38))return [x,y]
 for(let radius=.65;radius<range;radius+=.73){
 let n=round(8+radius*4)
 for(let j=0;j<n;j++){let u=x+radius*sin(j*PI2/n),v=y+radius*cos(j*PI2/n);if(safe(u,v,.44))return [u,v]}
 }
 return null
}
function ray(x,y,z,dx,dy,dz,limit=510,includeFlat=true){
 let best=null,depth=limit
 for(let b of picking){
 let ax=x-b.x,ay=y-b.y,u=ax*b.cs+ay*b.sn,v=-ax*b.sn+ay*b.cs,s=dx*b.cs+dy*b.sn,t=-dx*b.sn+dy*b.cs
 let l1=(-b.w*.5-u)/(s||1e-10),h1=(b.w*.5-u)/(s||1e-10)
 let l2=(-b.l*.5-v)/(t||1e-10),h2=(b.l*.5-v)/(t||1e-10)
 let l3=(b.p.ground+(b.base||0)-z)/(dz||1e-10),h3=(b.p.ground+b.z-z)/(dz||1e-10)
 let a=max(min(l1,h1),min(l2,h2),min(l3,h3),0),q=min(max(l1,h1),max(l2,h2),max(l3,h3))
 if(a>q||a>=depth)continue
 best=b.p;depth=a
 }
 const d=includeFlat&&hitTerrain(x,y,z,dx,dy,dz,depth)
 if(includeFlat&&d!=null&&d<depth){
 let u=x+dx*d,v=y+dy*d
 for(let p of places)if(groundTypes.has(p.t)&&p.name){
 const [a,b]=worldUV(p,u,v)
 if(abs(a)<p.w/2&&abs(b)<p.l/2)return p
 }
 if(campus.water.some(area=>inside(area,u,v)))return nearest(u,v,p=>p.t==='water')
 }
 return best
}
function nearest(x,y,condition=()=>true){
 let p=null,d=Infinity
 for(let b of places)if(b.name&&condition(b)){
 let [u,v]=worldUV(b,x,y),q=hypot(max(abs(u)-b.w*.5,0),max(abs(v)-b.l*.5,0))
 if(q<d){p=b;d=q}
 }
 return p
}
function targetFrom(x,y,p,deg){
 const dist=hypot(x-p.x,y-p.y)
 let ht=2.05+floorZ(x,y)-p.ground
 let pa=p.t==='gate'?Math.atan2(p.z*.85-ht,max(3,dist-.18*p.l)):deg===undefined?Math.atan2((p.z||0)*.42-ht,max(dist-max(p.l,p.w)*.16,6)):Math.atan(Math.tan(deg*rad)+(2.05-ht)/max(dist,7))
 return {x,y,yaw:Math.atan2(p.x-x,y-p.y),pitch:clamp(pa,-.13,.72),p}
}
// Camera anchors are chosen on public paths, with the view centred on the relevant wing.
const viewpoint=[
 {2:[371,543,373,481,11],4:[433,733,511,731,3.81],6:[582,543,605,496,12],7:[202,449,221,390,19.2],8:[514,852,534,803,10.23],14:[208,100,248,106,12],15:[625,109,588,106,12],23:[357,567,353,612,9.41],19:[300,545,318,496,17]},
 {7:[457.5,271,457.5,292,5.4],9:[448,477,377,572,6.76],18:[324,486,318,439,14.3],35:[756,168,759,81,7.6],46:[607,582,630,555,15.65],47:[557,582,551,555,16.2],88:[490,231,462,207,16.3]},
 {0:[560,511,589.7,549.1,10.5],12:[487,529,503,564,12],19:[550,415,521.8,381.9,12.59],24:[536.8,352,562,354,16.4],46:[674,239,700,225,18.7]},
 {0:[698,178,710,124,11],10:[669,249,651,185,6.3],12:[704,104,699,70,10],16:[674,76,661,56,12.47],37:[867,123,890,106,16.1],24:[513,107,542,78,15.4]}]
function architecturalView(p){
 if(ci===1&&p.id===0)return {x:592.5,y:18.34,yaw:pi,pitch:-.017,p}
 if(ci===1&&p.id===2)return {x:606.82,y:792.82,yaw:-pi*.25,pitch:.183,p}
 if(ci===1&&p.id===38)return {x:671.7,y:120,yaw:-pi*.5,pitch:.087,p}
 if(ci===0&&p.id===11)return {x:422,y:24.7,yaw:Math.atan2(-4.74,-21.79),pitch:.067,p}
 let pos=viewpoint[ci][p.id]
 if(!pos)return
 let [tx,ty,x,y,tilt]=pos
 let a=vacant(tx,ty,8)
 if(!a)return
 let [u,v]=a,yaw=Math.atan2(x-u,v-y),pitch=Math.atan(Math.tan(tilt*rad)+(p.ground-floorZ(u,v))/max(5,hypot(x-u,v-y)))
 const obj=surfaceHit(u,v,2.05+floorZ(u,v),sin(yaw),-cos(yaw),Math.tan(pitch),410)
 if(obj?.p!==p)return
 return {x:u,y:v,yaw,pitch,p}
}

function standNear(p){
 const special=architecturalView(p);if(special)return special
 if(ci===1&&p.id===7){
  return {x:457.5,y:311.3,yaw:0,pitch:.235,p}
 }
 if(ci===2&&p.name==='后山'){
 const [x,y]=vacant(192,382)
 return {x,y,yaw:211*rad,pitch:-.054,p}
 }
 if(ci===2&&p.name==='景明湖'){
 let [x,y]=vacant(420,535)
 return {x,y,yaw:Math.atan2(510.5-x,y-440.8),pitch:.081,p}
 }
 if(ci===0&&p.name==='斛兵塘'){
  const [x,y]=vacant(633.52,676.5)
  return {x,y,yaw:pi/2,pitch:.041,p}
 }
 if(ci===1&&p.name==='励人湖'){
 return {x:448,y:477,yaw:198*rad,pitch:-.049,p}
 }
 if(ci===3&&p.name==='娘娘池'){
 let [x,y]=vacant(609,144)
 return {x,y,yaw:Math.atan2(586-x,y-178),pitch:.031,p}
 }
 const v=scenic[ci][p.name]
 if(v){
 let a=vacant(v[0],v[1],12)
 if(a){
 let [x,y]=a,d=hypot(p.x-x,p.y-y),hit=ray(x,y,2.05+floorZ(x,y),(p.x-x)/d,(p.y-y)/d,Math.tan(targetFrom(x,y,p,v[2]).pitch),d+.5,false)
 if(!hit||hit===p||(!hit.name&&hit.t===p.t))return targetFrom(x,y,p,v[2])
 }
 }
 let best=null,score=1e8
 const flat=groundTypes.has(p.t),vantage=flat?max(14,min(50,min(p.l,p.w)*.4)):min(68,max(17,p.z*.88,max(p.w,p.l)*.57))
 const dirs=[0,pi,pi/2,-pi/2,.42,-.42,pi-.42,pi+.42,pi/2-.42,-pi/2+.42,pi/2+.42,-pi/2-.42]
 for(let ratio of [1,.74,1.38,.54,.35,.2,1.8])for(let a of dirs){
 let l=min(p.l*.5/max(abs(cos(a)),.0001),p.w*.5/max(abs(sin(a)),.0001))
 let [u,v]=localPt(p,sin(a)*(l+vantage*ratio),cos(a)*(l+vantage*ratio))
 let q=abs(a)*1.1+abs(1-ratio)*10
 if((p.t==='teach'||p.t==='food'||p.t==='hall'||p.t==='lab')&&p.w>p.l*1.44&&abs(sin(a))>.79)q+=10
 if(q>=score||!safe(u,v,.64))continue
 let dist=hypot(p.x-u,p.y-v),dx=(p.x-u)/dist,dy=(p.y-v)/dist
 const first=flat?null:surfaceHit(u,v,2.05+floorZ(u,v),dx,dy,Math.tan(targetFrom(u,v,p).pitch),dist+p.l*.5)?.p
 if(!flat&&first===p){let hit=surfaceHit(u,v,2.05+floorZ(u,v),dx,dy,Math.tan(targetFrom(u,v,p).pitch),dist+3);if(hit)q+=max(0,min(21,p.z*.63)-hit.d)*3}
 if(!flat&&first!==p&&first?.name)q+=128
 else if(!flat&&!first)q+=60
 if(first&&first!==p)q+=first.t===p.t&&!first.name?5:32
 for(let [x,y,s] of nearbyTrees){
 if(abs(x-u)>dist+10||abs(y-v)>dist+10)continue
 let f=(x-u)*dx+(y-v)*dy
 if(f<0||f>dist-l||abs((x-u)*dy-(y-v)*dx)>s*.91)continue
 if(f<10)q+=12
 q+=1.8
 }
 if(q<score){best=[u,v];score=q}
 }
 best=best||vacant(p.x,p.y)||vacant(...entries[ci].slice(1,3))
 return targetFrom(...best,p,flat?1.5:undefined)
}
function initial(p){
 if(p)return standNear(p)
 let [name,u,v,tx,ty,e]=entries[ci],b=places.find(p=>p.name===name)
 let [x,y]=vacant(u,v)
 return {x,y,yaw:Math.atan2(tx-x,y-ty),pitch:Math.atan(Math.tan(e*rad)+(b.ground-floorZ(x,y))/max(5,hypot(tx-x,y-ty))),p:b}
}
function faceRay(x,y){
 let u=(x-st.w*.5)/st.focal,v=(st.h*.5-y)/st.focal
 let sn=sin(st.yaw),cs=cos(st.yaw),a=cos(st.pitch)-v*sin(st.pitch)
 return [sn*a+u*cs,-cs*a+u*sn,sin(st.pitch)+v*cos(st.pitch)]
}
function pickHere(x,y){
 let direction=faceRay(x,y),eye=st.eye+st.bob
 let hit=surfaceHit(st.x,st.y,eye,...direction,510)
 let [dx,dy,dz]=direction
 const d=hitTerrain(st.x,st.y,eye,dx,dy,dz,hit?.d??510)
 let a=hit?.p
 if(d!=null&&(!hit||d<hit.d-.05)){
 a=null
 const u=st.x+dx*d,v=st.y+dy*d
 if(campus.water.some(area=>inside(area,u,v)))a=nearest(u,v,p=>p.t==='water')
 else a=places.find(p=>{if(!groundTypes.has(p.t)||!p.name||p.t==='water')return false;let [i,j]=worldUV(p,u,v);return abs(i)<p.w*.5&&abs(j)<p.l*.5})
 }
 if(a&&!a.name){
 const other=nearest(a.x,a.y,p=>p.t===a.t)
 if(other&&hypot(a.x-other.x,a.y-other.y)<max(other.w,other.l)*.5+max(a.w,a.l)*.5+7)return other
 }
 return a
}
// Only upward and downward facing surfaces can limit headroom. Index their
// XY projections once, in local cells. The camera can approach a canopy from
// below or from its open side during a running jump.
let overhead
const headSpace=.04,stepUp=.56
function insideSolidBuilding(x,y,curFeet){
 for(let i=0;i<obstacles.length;i++){
  const b=obstacles[i]
  const lo=b.p.ground+(b.base||0),hi=b.p.ground+b.z
  if(curFeet+1.82<=lo||curFeet+.48>=hi)continue
  const dx=x-b.x,dy=y-b.y
  const u=dx*b.cs+dy*b.sn,v=-dx*b.sn+dy*b.cs
  if(abs(u)<b.w*.5+.28&&abs(v)<b.l*.5+.28)return true
 }
 return false
}
function roofSupportZ(x,y,curFeet){
 let best=-Infinity
 for(let i=0;i<obstacles.length;i++){
  const b=obstacles[i]
  if(b.z<1.5)continue
  const top=b.p.ground+b.z
  if(top>curFeet+.65||top<=best)continue
  const dx=x-b.x,dy=y-b.y
  const u=dx*b.cs+dy*b.sn,v=-dx*b.sn+dy*b.cs
  if(abs(u)<=b.w*.5+.20&&abs(v)<=b.l*.5+.20)best=top
 }
 return best
}
function indexHeadroom(){
 const span=4,n=Math.ceil(campus.w/span)+2
 const cells=new Map(),a=geometry
 for(const block of siteBounds){
  if(block.destroyed)continue
  const base=block.p.ground
  for(let k=block.start;k<block.end;k+=27){
   const z=a[k+2],w=a[k+11],h=a[k+20]
   if(max(z,w,h)<base+1.8||min(z,w,h)>base+6.32)continue
   const x=a[k],y=a[k+1],dx=a[k+9]-x,dy=a[k+10]-y,fx=a[k+18]-x,fy=a[k+19]-y
   const area=dx*fy-dy*fx
   if(abs(area)<.00012)continue
   const x0=Math.floor((x+min(0,dx,fx))/span),x1=Math.floor((x+max(0,dx,fx))/span)
   const y0=Math.floor((y+min(0,dy,fy))/span),y1=Math.floor((y+max(0,dy,fy))/span)
   const shape={x,y,z,ux:fy/area,uy:-fx/area,vx:-dy/area,vy:dx/area,uz:w-z,vz:h-z}
   for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
    const slot=j*n+i
    if(!cells.has(slot))cells.set(slot,[])
    cells.get(slot).push(shape)
   }
  }
 }
 overhead={span,n,cells}
}
function ceilingAt(x,y,ground){
 const {cells,n,span}=overhead
 const list=cells.get(Math.floor(y/span)*n+Math.floor(x/span))
 let z=Infinity
 if(list)for(const s of list){
  const dx=x-s.x,dy=y-s.y,u=s.ux*dx+s.uy*dy
  if(u<-.00001||u>1.00001)continue
  const v=s.vx*dx+s.vy*dy
  if(v<-.00001||u+v>1.00001)continue
  const h=s.z+s.uz*u+s.vz*v
  if(h>ground+eyeHeight-.19&&h<z)z=h
 }
 return z
}
function canStepTo(x,y,current){
 // When flying or elevated above obstacles (jumping over low curbs/trees or walking on a building roof!),
 // use true 3D building collision instead of flat 2D walkingMap — ZERO invisible sky air walls!
 if(flying||feet>floorZ(x,y)+.65){
  if(x<-55||y<-55||x>campus.w+55||y>campus.h+55)return false
  return !insideSolidBuilding(x,y,feet)
 }
 if(!clear(x,y))return false
 const floor=floorZ(x,y)
 if(floor>current+stepUp&&(!airborne||feet<floor-.002))return false
 const top=(airborne?max(floor,feet):floor)+eyeHeight+headSpace
 return top<=ceilingAt(x,y,floor)+.002
}

function advance(x,y){
 let count=Math.ceil(hypot(x,y)/.31)
 for(let i=0;i<count;i++){
 let dx=x/count,dy=y/count
 let u=st.x+dx,v=st.y+dy
 if(physics&&!flying){
  const res=physics.resolvePlayerStep(u,v,feet,dx,dy)
  u=res[0];v=res[1]
 }
 const here=max(floorZ(st.x,st.y),roofSupportZ(st.x,st.y,feet),physics?physics.supportZ(st.x,st.y,feet):-Infinity)
 const contact=!flying?bridgeContact(u,v):null
 if(contact){
  if(canStepTo(...contact,here)){st.x=contact[0];st.y=contact[1]}
  continue
 }
 if(canStepTo(u,v,here)){st.x=u;st.y=v}
 else if(x&&canStepTo(u,st.y,here))st.x=u
 else if(y&&canStepTo(st.x,v,here))st.y=v
 }
}
// Absolute foot elevation keeps jumps ballistic & supports Minecraft/Gojo double-Space flight!
const eyeHeight=2.05,gravity=17.8,launchSpeed=6.28
let feet=0,verticalSpeed=0,airborne=false,flying=false,lastSpaceTapAt=0
function setFlying(on,announce=true){
 const next=!!on
 if(flying===next)return
 flying=next
 const jb=$('walkJump')
 if(jb){
  jb.classList.toggle('flying',flying)
  const sp=jb.querySelector('span');if(sp)sp.textContent=flying?'上升':'跳跃'
  jb.title=flying?'按住上升 · 双击取消飞行坠落':'跳跃（空格键 · 双击飞行）'
 }
 const rb=$('walkRun')
 if(rb){
  rb.classList.toggle('flyDown',flying)
  const rsp=rb.querySelector('span')
  if(flying){
   if(rsp)rsp.textContent='下降'
   rb.title='按住下降高度（飞行中）'
  }else{
   keys.delete('ShiftLeft')
   if(rsp)rsp.textContent=st.fast?'快走中':'快走'
   rb.title='切换快走'
  }
 }
 if(flying){
  airborne=true;verticalSpeed=0;st.bob=0
  feet=max(feet,floorZ(st.x,st.y)+.85)
  if(jb)jb.classList.add('aloft')
  if(announce)toast(touchDevice()?'飞行已开启 · 按住「上升 / 下降」调高度 · 双击「上升」坠落':'飞行模式已开启 · 按住空格上升 / Shift下降 / Ctrl加速 / 再次双击空格坠落',2600)
 }else{
  airborne=true;verticalSpeed=min(verticalSpeed,-2.6)
  if(announce)toast('取消飞行 · 自由坠落',1300)
 }
 request()
}
function landOn(z){
 feet=z;verticalSpeed=0;airborne=false;st.eye=feet+eyeHeight
 if(flying)setFlying(false,false)
 $('walkJump').classList.remove('aloft')
}
function jump(){
 if(!st.on||loading||paused||dial.open||airborne||flying||document.hidden)return
 feet=max(floorZ(st.x,st.y),roofSupportZ(st.x,st.y,feet),physics?physics.supportZ(st.x,st.y,feet):-Infinity);verticalSpeed=launchSpeed;airborne=true;st.bob=0
 $('walkJump').classList.add('aloft')
 request()
}
function handleSpaceTap(){
 if(!st.on||loading||paused||dial.open||document.hidden)return
 const now=performance.now()
 if(now-lastSpaceTapAt<320){
  lastSpaceTapAt=0
  setFlying(!flying,true)
  return
 }
 lastSpaceTapAt=now
 if(!flying)jump()
}
const _rmQuery=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null
let _prefersReducedMotion=!!(_rmQuery&&_rmQuery.matches)
if(_rmQuery&&_rmQuery.addEventListener)_rmQuery.addEventListener('change',e=>{_prefersReducedMotion=e.matches})
function getFinalCameraAim(){
 const cyaw=cos(st.yaw),syaw=sin(st.yaw),cp=cos(st.pitch),sp=sin(st.pitch)
 return {
  eye:[st.x+st.shakeX,st.y+st.shakeY,st.eye+st.bob+st.shakeZ],
  dir:[syaw*cp,-cyaw*cp,sp],
  right:[cyaw,syaw,0],
  up:[-syaw*sp,cyaw*sp,cp]
 }
}
function update(dt){
 const targetJX=joyAutoRun?0:joyX
 const targetJY=joyAutoRun?-1:joyY
 const joyAlpha=1-Math.exp(-((targetJX||targetJY)?24:18)*dt)
 joySmoothX+=(targetJX-joySmoothX)*joyAlpha
 joySmoothY+=(targetJY-joySmoothY)*joyAlpha
 if(!targetJX&&abs(joySmoothX)<.004)joySmoothX=0
 if(!targetJY&&abs(joySmoothY)<.004)joySmoothY=0
 let f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-joySmoothY
 let s=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joySmoothX
 let t=(keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0)
 let pitch=0
 const flyUp=flying&&(keys.has('Space'))?1:0
 const flyDown=flying&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))?1:0
 if(tour&&(f||s||t||flying))stopTour()
 const route=tour?tourStep(dt):null
 const flyBoost=flying&&(st.fast||joySprint||joyAutoRun||keys.has('ControlLeft')||keys.has('ControlRight'))
 const sprinting=!flying&&(st.fast||joySprint||joyAutoRun||keys.has('ShiftLeft')||keys.has('ShiftRight'))
 let m=max(1,hypot(f,s)),moveSp=flying?(flyBoost?40:24):(sprinting?15.5:6.2),d=moveSp*dt/m
 if(t||pitch){st.yaw+=1.65*t*dt;st.pitch=clamp(st.pitch+pitch*1.04*dt,-1.22,1.28)}
 const x=st.x,y=st.y,oldFeet0=feet,hadAir=airborne,oldBob=st.bob
 const playerAim=getFinalCameraAim()
 if(gameplay&&gameplay.charging)gameplay.updateChargeAim(playerAim.eye,playerAim.dir,playerAim)
 const physActive=physics?physics.step(dt,playerAim):false
 const previewActive=!!(gameplay&&gameplay.hasLiveFxPreview())
 const groundPre=max(floorZ(st.x,st.y),roofSupportZ(st.x,st.y,feet),physics?physics.supportZ(st.x,st.y,feet):-Infinity)
 const needsVert=abs(feet-groundPre)>.01
 if(f||s||airborne||flying||flyUp||flyDown||route||needsVert){
  const count=Math.ceil(dt*90),delta=dt/count
  const dx=(route?route[0]:(sin(st.yaw)*f+cos(st.yaw)*s)*d)/count,dy=(route?route[1]:(-cos(st.yaw)*f+sin(st.yaw)*s)*d)/count
  for(let j=0;j<count;j++){
   if(f||s||route)advance(dx,dy)
   const terrainFloor=floorZ(st.x,st.y)
   const ground=max(terrainFloor,roofSupportZ(st.x,st.y,feet),physics?physics.supportZ(st.x,st.y,feet):-Infinity)
   if(flying){
    const vz=(flyUp-flyDown)*(flyBoost?26:19)
    feet=clamp(feet+vz*delta,ground,terrainFloor+220)
    verticalSpeed=0
    airborne=feet>ground+.08
    st.bob=0
   }else if(airborne||feet-ground>stepUp){
    airborne=true
    const oldFeet=feet
    feet+=(verticalSpeed-.5*gravity*delta)*delta
    verticalSpeed-=gravity*delta
    if(verticalSpeed>0){
     const limit=ceilingAt(st.x,st.y,ground)-eyeHeight-headSpace
     if(feet>limit){feet=max(oldFeet,limit);verticalSpeed=0}
    }
    if(feet<=ground)landOn(ground)
   }else if(feet<ground&&ground>terrainFloor+.01){
    feet=min(ground,feet+max(delta*2.2,(ground-feet)*min(1,delta*16)))
   }else feet=ground
  }
 }
 if(physics)physics.syncPlayer(st.x,st.y,feet,(st.x-x)/dt,(st.y-y)/dt,verticalSpeed)
 const sh=destruction?destruction.sampleShake(dt):[0,0,0]
 st.shakeX=sh[0];st.shakeY=sh[1];st.shakeZ=sh[2]
 const shaking=abs(sh[0])+abs(sh[1])+abs(sh[2])>.001
 st.eye=eyeHeight+feet
 const moved=hypot(x-st.x,y-st.y)
 if(!airborne&&!flying)st.step+=moved*1.8
 st.bob=airborne||flying||moved<.0001||_prefersReducedMotion?0:.039*sin(st.step)
 return !!(f||s||t||pitch||flyUp||flyDown||route||hadAir||airborne||oldBob!==st.bob||physActive||previewActive||shaking||abs(feet-oldFeet0)>1e-4)
}

// Plant silhouettes share the tree atlas. All sizes are in local map units.
function understoryAtlas(g,rnd){
 for(let k=0;k<4;k++){
  g.save();g.translate(k%2*512,1024+(k>>1)*512)
  g.beginPath();g.rect(4,4,504,504);g.clip();g.lineCap='round'
  const tone=a=>{let v=clamp(round(a),32,255);return 'rgb('+v+','+v+','+round(v*.89)+')'}
  if(k===0){
   // A spray of pendant willow shoots.
   for(let j=0;j<108;j++){
    let x=26+rnd()*452,r=abs(x-256)/236,y=24+55*r+43*rnd()
    let bend=(rnd()-.42)*68,len=clamp(440-y+42*rnd()-r*94-145*rnd(),176,486-y)
    let col=112+rnd()*83
    const point=t=>[x+t*bend+8*sin(t*5+j),y+t*len]
    g.beginPath();g.moveTo(256,104);g.quadraticCurveTo(x,8,...point(0))
    for(let i=1;i<=9;i++)g.lineTo(...point(i/9))
    g.strokeStyle=tone(col*.73);g.lineWidth=1.6+rnd();g.stroke()
    for(let i=0;i<37;i++){
     let t=i/37,[u,v]=point(t),side=i%2?1:-1
     g.beginPath();g.ellipse(u+side*5,v+11,2.8+rnd()*2.41,9+rnd()*13,-side*(.2+rnd()*.52),0,PI2)
     g.fillStyle=tone(col+(rnd()-.5)*78+t*21);g.fill()
    }
   }
  }else if(k===1){
   for(let j=0;j<118;j++){
    const x=rnd()*426+43,v=62+(x-262)**2*.0034+rnd()*308
    for(let i=0;i<63;i++){
     const a=rnd()*PI2,d=sqrt(rnd())*67,yy=d*sin(a)
     g.fillStyle=tone(213-v*.195-yy*.52+rnd()*56-38)
     g.beginPath();g.ellipse(x+d*cos(a),v+yy,10+rnd()*12,5+rnd()*6,a,0,PI2);g.fill()
    }
   }
  }else{
   for(let j=0;j<186;j++){
    let x=46+rnd()*413,b=x+(rnd()-.5)*191,y=35+rnd()*327+(x-260)**2*.0012
    const d=3+rnd()*11
    g.beginPath();g.moveTo(x-d,514);g.quadraticCurveTo(x-16,317,b,y)
    g.quadraticCurveTo(x+d+3,319,x+d,514);g.fillStyle=tone(87+rnd()*142);g.fill()
    if(k===3&&j%17===1){
     g.strokeStyle=tone(168);g.lineWidth=3.6;g.beginPath();g.moveTo(x,512);g.lineTo(b,y+17);g.stroke()
     g.fillStyle=tone(225);g.beginPath();g.ellipse(b,y+12,6,25,(x-b)*-.0018,0,PI2);g.fill()
    }
   }
  }
  g.restore()
 }
}
function spray(x,y,z,w,h,d,angle,kind,col,light=1){
 const dx=w*cos(angle)*.5,dy=w*sin(angle)*.5
 const a=-sin(angle)*d,b=cos(angle)*d
 surface=kind
 face([x-dx,y-dy,z],[x+dx,y+dy,z],[x+dx+a,y+dy+b,z+h],[x-dx+a,y-dy+b,z+h],col,light,1,1)
 surface=0
}
function willow(x,y,r,k,canopy){
 const z=terrainZ(x,y)
 origin(0,0)
 if(!canopy){
  rod(x,y,z-.17,.36,.259,r*.53+.21,0x544833,8)
  rod(x,y,z-.12,.54,.31,.66,0x60503f,8)
 }
 for(let j=0;j<9;j++){
  let a=PI2*j/9+k*31,h=r*(1.44+.19*sin(j*9+k*31)),b=r*(.74+.21*cos(j*11+k*19))
  let dx=cos(a),dy=sin(a),X=x+dx*b,Y=y+dy*b
  if(canopy){
   spray(X,Y,z+h-r*1.112,r*.973,r*1.378,r*.25,a+pi/2,11,0x7ba747,.913+.131*sin(a-.85))
   spray(x+dx*b*.42,y+dy*b*.42,z+r*.837,r*1.27,r*(1+.23*k),r*.23,a-pi/2,12,0x66943f,1.05+.17*sin(a-.86))
  }else{
   const mid=[x+dx*b*.44,y+dy*b*.44,z+h*.82]
   beam([x,y,z+r*(.37+.085*(j%2))],mid,.242,0x544737)
   beam(mid,[X,Y,z+h],.118,0x655539)
   beam(mid,[X+.664*dy,Y-.664*dx,z+h*.91],.088,0x60503f)
  }
 }
}
function plantBanks(){
 let seed=41879
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 function shrub(x,y,r,h,kind,color){
  const base=terrainZ(x,y)-.094,az=rnd()*pi
  for(let k=0;k<3;k++)spray(x,y,base,r,h,r*.07,az+pi*k/3,kind,color,.94+rnd()*.166)
 }
 // A loose understory around the tree trunks, kept clear of doorways and paths.
 for(let [x,y,r,k,isWillow] of nearbyTrees){
  let wood=(ci===2&&x<290&&y>290)||(ci===3&&abs(x-587)<45&&y<248)
  if(!wood&&!isWillow&&rnd()>.29)continue
  if(ci===0&&abs(x-422)<22&&y<240)continue
  let n=wood?6:isWillow?4:3
  for(let j=0;j<n;j++){
   const a=j*2.399+k*8,d=(wood?1.7:1.2)*rnd(),u=x+cos(a)*d,v=y+sin(a)*d
   let s=.64+rnd()*.89
   shrub(u,v,1.19*s,(.54+rnd()*.45)*s,j%3===2?13:12,[0x649246,0x648b38,0x496f39,0x7d9e42][j%4])
  }
 }
 for(let [i,ring] of campus.water.entries()){
  if(ci===2&&i!==0)continue
  for(let k=0;k<ring.length;k++){
   let [x,y]=ring[k],[a,b]=ring[(k+1)%ring.length],l=hypot(x-a,y-b)
   if(l<.1||rnd()>.62)continue
   let ux=(a-x)/l,uy=(b-y)/l
   for(let j=0;j<l;j+=.36+.51*rnd()){
    let u=x+ux*j+.63*(rnd()-.5),v=y+uy*j+.63*(rnd()-.5)
    if(shortBridgeLevel(u,v,1.24))continue
    if(ci===2&&(u>=465&&v<525||lakeDeck(u,v)>.01))continue
    if(ci===1&&(abs(v-477)<10||v<329||abs(u-463)<19&&v<526))continue
    if(ci===3&&u>579&&u<608&&v>164&&v<184)continue
    if(clear(u,v)&&clear(u+.94*uy,v-.94*ux)&&clear(u-.94*uy,v+.94*ux))continue
    const r=.54+rnd()*.77
    if(ci===0&&i===0&&u>634&&u<646&&v>655&&v<720){
     // Taper the existing tufts, keeping the same seeded sequence.
     const h=pondWalkHeight(u,v)>.001 ? .18 : .42+.16*sin(v*1.74)
     shrub(u-.18,v,r*.78,h*(r+.19),j%3>1?14:13,j%3>1?0x879950:0x637e40)
    }else shrub(u,v,r,.41+r*.41,j%3>1?14:13,j%3>1?0x9ba854:0x7d993d)
   }
  }
 }
 // Low planting beds at the main gate, beside the pedestrian path.
 if(ci===0)for(let s of [-1,1])for(let k=0;k<90;k++){
  let x=422+s*(15.53+4.2*rnd()),y=63+k*.294
  shrub(x,y,2.88,1.142+.355*sin(k*.184),12,k%2?0x486d32:0x648e3b)
 }
 // Low planting on the plinths flanking the museum's west entrance.
 if(ci===0){
  const p=places[4],z=p.ground+.374
  for(let u of [-10.68,14.6])for(let i=-4;i<=4;i++){
   const y=p.y+u+i*.693
   for(let k=0;k<3;k++)spray(p.x-47.09,y,z,k===1?1.18:.7,1.17+.31*cos(i*4+u),.04,k*pi/3+.52,12+(i&1),i%3?0x61843b:0x467044)
  }
  for(let k=0;k<3;k++){
   spray(p.x-53.78,p.y-9.19,z,.59,.77+.18*k,.021,k*pi/3,13,0x688436)
   for(let i=0;i<4;i++)spray(p.x-55.2+i*.69,p.y+11.14,z,k ? .55 : .94,.78+.19*sin(i*4),.025,k*pi/3,13,0x597832)
  }
 }
 origin(0,0)
}
// Continuous low kerbs follow both the longitudinal and cross slope. Vertices
// sample the same terrain as walking. Leave the junctions with other paths open.
function pathStones(){
 origin(0,0)
 let routes=[]
 if(ci===2)routes=[campus.roads.find(p=>p[0]===3.6),campus.roads.find(p=>p[1][0]===358.8)]
 if(ci===1)routes=[campus.roads.find(p=>p[1][0]===490.5&&p[1][1]===565.5)]
 for(let road of routes){
  if(!road)continue
  let [width,...pts]=road
  let points=pts.map(([x,y],i)=>{
   const basis=j=>{let [a,b]=pts[j],[u,v]=pts[j+1],d=hypot(u-a,v-b)||1;return [(a-u)/d,(b-v)/d]}
   let [a,b]=basis(max(0,i-1)),[c,d]=basis(min(pts.length-2,i))
   let s=max(.5,1+a*c+b*d)
   return [x,y,(b+d)/s,-(a+c)/s]
  })
  for(let k=1;k<points.length;k++){
   const [x,y,n,m]=points[k-1],[a,b,p,q]=points[k],len=hypot(x-a,y-b)
   let count=Math.ceil(len/.94)
   const at=(i,w,h)=>{
    const f=i/count,A=x+(a-x)*f+(n+(p-n)*f)*w,B=y+(b-y)*f+(m+(q-m)*f)*w
    return [A,B,terrainZ(A,B)+h]
   }
   for(let i=0;i<count;i++){
    if(k===1&&i<5||k===points.length-1&&i>count-6)continue
    for(let e of [-1,1]){
     const inner=e*(width*.5+.18),outer=e*(width*.5+.43)
     const t=at(i,inner,.072),u=at(i+1,inner,.072),v=at(i+1,outer,.072),w=at(i,outer,.072)
     face(t,u,v,w,(i+k)%4===0?0xafa892:0xc1bba4)
     face(t,u,at(i+1,inner,-.13),at(i,inner,-.13),0x7b796b)
     face(w,v,at(i+1,outer,-.135),at(i,outer,-.135),0x999786)
     beam(t,w,.017,0x766f62)
    }
   }
  }
 }
 origin(0,0)
}

let signAtlas,painted,groundArt,skyArt,walkFoliage,leavesArt,intactWalkFoliage=null,intactPainted=null,destructibleProps=[]
function textureArt(){
 signAtlas=siteSigns;worldSeed=553
 let a=makeDrawing(2048,2048),g=a.getContext('2d')
 g.fillStyle='#a1c685';g.fillRect(0,0,2048,2048);g.drawImage(land,0,0,2048,2048)
 groundArt=a
 if(skyArt)return
 let sky=makeDrawing(2048,512),k=sky.getContext('2d',{willReadFrequently:true})
 const grad=k.createLinearGradient(0,0,0,512)
 grad.addColorStop(0,'#4889ce');grad.addColorStop(.44,'#75b4e8');grad.addColorStop(.76,'#b4ddf4');grad.addColorStop(.99,'#f5f4da')
 k.fillStyle=grad;k.fillRect(0,0,2048,512)
 let random=()=>((worldSeed=Math.imul(worldSeed,1664525)+1013904223>>>0)/4294967296)
 // A continuous cylindrical sky. Periodic noise avoids a seam when looking west.
 let grid=Float32Array.from({length:65536},random)
 function noise(x,y,period){
  let u=Math.floor(x),v=Math.floor(y),s=x-u,t=y-v
  s=s*s*(3-2*s);t=t*t*(3-2*t)
  let i=u%period&255,j=(u+1)%period&255,a=(v&255)*256,b=((v+1)&255)*256
  return (grid[a+i]*(1-s)+s*grid[a+j])*(1-t)+(grid[b+i]*(1-s)+s*grid[b+j])*t
 }
 const air=k.getImageData(0,0,2048,512),pixels=air.data
 for(let y=112;y<497;y++){
  const v=8.9*y/(610-y),t=Math.min(1,(y-112)/160,(497-y)/67)
  let previous=.51
  for(let x=0;x<2048;x++){
   let u=x/128
   let h=.54*noise(u,v,16)+.25*noise(u*2,v*2+13,32)+.12*noise(u*4,v*4+.5,64)+.057*noise(u*8,v*8+1,128)+.033*noise(u*16,v*16+.61,256)
   let opacity=clamp((h-.495)*4.4,0,1)*t,light=clamp((previous-h)*11.4,-1,1)
   previous=h
   if(opacity<=0)continue
   let i=(y*2048+x)*4,glow=clamp(251+light*14-41*(h-.58),210,255)
   opacity=opacity*opacity*(3-2*opacity)*.81
   pixels[i]+=(glow-pixels[i])*opacity
   pixels[i+1]+=(glow+3-pixels[i+1])*opacity
   pixels[i+2]+=(glow+7-pixels[i+2])*opacity
  }
 }
 k.putImageData(air,0,0)
 skyArt=sky
}

function crownArt(){
 let a=makeDrawing(1024,2048),g=a.getContext('2d')
 let k=19021,rand=()=>((k=Math.imul(k,1664525)+1013904223>>>0)/4294967296)
 for(let t=0;t<4;t++){
 const pine=t===3
 g.save();g.translate((t%2)*512,(t>>1)*512)
 g.beginPath();g.rect(3,3,506,506);g.clip()
 let tufts=[]
 function twig(x,y,u,v,w){
 g.lineWidth=w;g.lineCap='round';g.strokeStyle='#514639'
 g.beginPath();g.moveTo(x,y);g.quadraticCurveTo((x+u)/2,(y+v)/2+abs(x-u)*.14,u,v);g.stroke()
 }
 twig(256,506,256,85,7)
 if(!pine){
 for(let i=0;i<67;i++){
 let theta=rand()*pi*2,r=Math.pow(rand(),.52),x=255+cos(theta)*r*176,y=232+sin(theta)*r*151+.0009*(x-256)**2
 let size=40+rand()*38
 twig(256,480-rand()*120,x,y,1.5+rand()*2.5)
 tufts.push([x,y,size,1])
 }}else{
 for(let i=0;i<80;i++){
 let z=rand(),x=256+(rand()-.5)*z*364,y=54+358*z+abs(x-256)*.13
 twig(256,max(57,y-42),x,y,2.8)
 tufts.push([x,y,z*30+22,.68])
 }}
 tufts.sort((a,b)=>b[1]-a[1])
 for(let [x,y,r,h] of tufts){
 let lum=.62+(1-y/512)*.38+.21*rand()-.18*(x-255)/255
 for(let j=0;j<135;j++){
 let u=rand()*2*pi,d=Math.pow(rand(),.52)
 let xx=x+r*sin(u)*d,yy=y+r*cos(u)*d*h
 let c=clamp((lum+(y-yy)*.0037+rand()*.36-.2)*192,75,253)
 let w=(j<50?11:4)+rand()*6
 g.fillStyle='rgb('+round(c*.98)+','+round(c)+','+round(c*.92)+')'
 g.beginPath();g.ellipse(xx,yy,w,w*(pine?.27:.56),u+rand(),0,2*pi);g.fill()
 }
 }
 g.restore()
 }
 understoryAtlas(g,rand)
 return a
}
function furnishings(){
 let old=geometry;worldSeed=5245
 destructibleProps=[]
 const treeRecords=[]
 geometry=new Solid(786432);origin(0,0)
 if(gpu){
 leavesArt=leavesArt||crownArt()
 for(let ti=0;ti<nearbyTrees.length;ti++){
 const trArr=nearbyTrees[ti]
 const [x,y,s,k,kind]=trArr
 const fStart=geometry.length
 const conifer=k>.833&&k<.925,col=kind===1?0x5e9c50:(conifer?0x387758:treeColor(k))
 const soil=terrainZ(x,y)
 if(kind===1){willow(x,y,s,k,true)}
 else{
  let h=soil+s*(conifer?3.4:2.45+.47*k)+1.36,w=s*(conifer?1.35:2.16),low=soil+1.87+s*.146
  for(let j=0;j<3;j++){
   let angle=k*pi+j*pi/3,dx=cos(angle)*w/2,dy=sin(angle)*w/2
   surface=conifer?10:7+Math.floor(k*12+j)%3
   face([x-dx,y-dy,low],[x+dx,y+dy,low],[x+dx,y+dy,h],[x-dx,y-dy,h],col,1.07+.082*j,1,1)
  }
 }
 treeRecords.push({kind:'tree',treeRef:trArr,x,y,z:soil,s,ht:1.93+s*.96,leafColor:col,trunkColor:k<.4?0x71503b:0x63503c,fStart,fEnd:geometry.length,sStart:0,sEnd:0,alive:true})
 }
 plantBanks()
 walkFoliage=geometry.take();geometry=new Solid(1572864)
 }else{
 leavesArt=null;walkFoliage=old.subarray(facadeEnd)
 }
 origin(0,0);surface=0
 function trunk(x,y,h,r,col){
 let n=5
 function pt(i,z){let a=i*PI2/n,b=r*(1-.52*z/h);return[x+cos(a)*b,y+sin(a)*b,z]}
 for(let k=0;k<n;k++)face(pt(k,0),pt(k+1,0),pt(k+1,h),pt(k,h),col,.8+.17*sin(k*PI2/n))
 }

 if(gpu)for(let ti=0;ti<nearbyTrees.length;ti++){
 const [x,y,s,k,kind]=nearbyTrees[ti],tr=treeRecords[ti]
 const startTree=geometry.length
 if(kind===1){willow(x,y,s,k,false)}
 else{
  let ht=1.93+s*.96
  trunk(x,y,ht,max(.145,s*.041),k<.4?0x71503b:0x63503c)
  for(let j=0;j<3;j++){
   let a=k*23+j*2*pi/3,b=ht*.52+.23*j,d=s*(.24+.17*k)
   let dx=cos(a)*d,dy=sin(a)*d,r=s*.024
   face([x-r,y, b],[x+r,y,b],[x+dx+.04,y+dy,ht],[x+dx-.04,y+dy,ht],0x624734,.86)
   face([x,y-r,b],[x,y+r,b],[x+dx,y+dy+.04,ht],[x+dx,y+dy-.04,ht],0x60442f)
  }
  shiftRecent(startTree,terrainZ(x,y)-.038)
 }
 if(tr){tr.sStart=startTree;tr.sEnd=geometry.length;destructibleProps.push(tr)}
 }
 for(let [x,y,a,side] of lamps){
 let startLamp=geometry.length
 origin(x,y,a)
 box(0,0,0,.4,.4,.75,0x344650);box(0,0,.74,.145,.145,5.18,0x3a5056)
 box(0,0,5.8,.5,.5,.21,0x273e42)
 box(0,0,6,.54,.54,.83,0xffe6aa)
 for(let i of [-.27,.27])for(let j of [-.27,.27])box(i,j,5.91,.052,.052,1,0x34484c)
 pitched(0,0,6.84,.98,.98,.34,0x31454b)
 shiftRecent(startLamp,terrainZ(x,y)-.06)
 destructibleProps.push({kind:'lamp',x,y,z:terrainZ(x,y),a,ht:7.0,fStart:0,fEnd:0,sStart:startLamp,sEnd:geometry.length,alive:true})
 }

 if(ci===0){
 for(let y of [169,184,203,220])for(let x of [409.5,434.5]){
 let startBed=geometry.length
 origin(x,y,90)
 box(0,0,0,4.8,1.12,.5,0xb4a58f,0,0xe5ddd0)
 box(0,0,.5,4.86,1.16,.1,0xebe3d3)
 for(let j=-4;j<=4;j++)for(let e of [-1,1]){
 let u=j*.51,v=.24*e,ht=.82+.07*sin(34*j+y+e)
 canopyBlob(...world(u,v,ht),.401,.38,u+v,0x4d8037,5)
 for(let i=0;i<4;i++){
 let a=.19*sin(12*j+i*2.6),b=.19*cos(12*j+i*2.6)
 let color=[0xd44337,0xffebb6,0xf6ab61,0xf4e0bc][(j+i+12)%4]
 canopyBlob(...world(u+a,v+b,ht+.315),.088,.081,u+v,color,4)
 }
 }
 shiftRecent(startBed,terrainZ(x,y)-.045)
 }
 }
 origin(0,0)
 pathStones()
 painted=geometry.take()
 intactWalkFoliage=walkFoliage?walkFoliage.slice():null
 intactPainted=painted?painted.slice():null
 geometry=old
}
function destroyPropsInArea(cx,cy,cz,radius,mode='explosion',dirOrTarget=null,strength=30){
 if(!destructibleProps.length||!physics||!physics.available)return 0
 const PROTO=physics.PROTO
 const hits=[]
 for(let i=0;i<destructibleProps.length;i++){
  const pr=destructibleProps[i]
  if(!pr.alive)continue
  const dx=pr.x-cx,dy=pr.y-cy,dz=(pr.z+pr.ht*.5)-cz
  const d=hypot(dx,dy,dz*.55)
  if(d<=radius)hits.push({pr,dx,dy,dz,d})
 }
 if(!hits.length)return 0
 // Sort closest-first so nearest trees & lamps get full tumbling Rapier3D rigid bodies, while 100% of props inside the blast are cleanly destroyed!
 if(hits.length>16)hits.sort((a,b)=>a.d-b.d)
 let count=0,spawnedBodies=0,particleBursts=0
 const busyPool=physics.dynamicEntries&&physics.maxDynamic&&physics.dynamicEntries.length>physics.maxDynamic*.72
 const maxBodies=busyPool?(mode==='fuga'?8:6):(mode==='fuga'?14:11)
 const maxParticleBursts=busyPool?12:(mode==='fuga'?22:15)
 const syncFol=engine&&engine.syncFoliage,syncStr=engine&&engine.syncStreet
 let anyTreeRemoved=false
 for(let i=0;i<hits.length;i++){
  const {pr,dx,dy}=hits[i]
  pr.alive=false;count++
  if(pr.fEnd>pr.fStart&&walkFoliage){
   walkFoliage.fill(0,pr.fStart,pr.fEnd)
   if(syncFol)syncFol(pr.fStart,pr.fEnd)
  }
  if(pr.sEnd>pr.sStart&&painted){
   painted.fill(0,pr.sStart,pr.sEnd)
   if(syncStr)syncStr(pr.sStart,pr.sEnd)
  }
  clearPropCircleFromWalk(pr.x,pr.y,pr.kind==='tree'?.26+pr.s*.02:.24)
  if(pr.kind==='tree'){
   anyTreeRemoved=true
   for(let ti=0;ti<trees.length;ti++){
    const t=trees[ti]
    if(!t[5]&&abs(t[0]-pr.x)<.85&&abs(t[1]-pr.y)<.85){t[5]=1;break}
   }
   if(typeof queueShadowUpdate==='function'){
    const trRad=pr.s*1.55+1.5
    queueShadowUpdate(pr.x-trRad,pr.y-trRad,pr.x+trRad,pr.y+trRad,pr.z,pr.z+pr.ht+pr.s*2.2)
   }
   if(!physics.removeTreeCollidersInRadius&&physics.removeTreeColliderAt)physics.removeTreeColliderAt(pr.x,pr.y,2.2,true)
  }
  // Compute physically authentic launch vector (Lapse Blue sucks INWARD, Reversal Red rockets AWAY, Fuga blasts outward & incinerates!)
  let vx=0,vy=0,vz=4
  if(mode==='vortex'){
   const tx=dirOrTarget?dirOrTarget[0]:cx,ty=dirOrTarget?dirOrTarget[1]:cy,tz=dirOrTarget?dirOrTarget[2]:cz
   const px=tx-pr.x,py=ty-pr.y,pz=tz-(pr.z+2.5),pd=hypot(px,py,pz)||1
   vx=(px/pd)*strength-(py/pd)*(strength*.45)
   vy=(py/pd)*strength+(px/pd)*(strength*.45)
   vz=(pz/pd)*strength*.8+7
  }else if(mode==='repulse'){
   const hasD=Array.isArray(dirOrTarget)&&hypot(dirOrTarget[0],dirOrTarget[1],dirOrTarget[2])<=1.5
   const inv=1/(hypot(dx,dy)||1)
   const rx=hasD?(dirOrTarget[0]*.72+dx*inv*.52):(dx*inv)
   const ry=hasD?(dirOrTarget[1]*.72+dy*inv*.52):(dy*inv)
   const rl=hypot(rx,ry)||1
   vx=(rx/rl)*strength;vy=(ry/rl)*strength;vz=14+Math.random()*14
  }else{
   const inv=1/(hypot(dx,dy)||1)
   vx=dx*inv*strength*(.6+Math.random()*.5);vy=dy*inv*strength*(.6+Math.random()*.5);vz=6+Math.random()*10
  }
  if(spawnedBodies<maxBodies){
   spawnedBodies++
   if(pr.kind==='tree'){
    physics.spawnBody({
     protoId:PROTO.MASONRY_START,
     pos:[pr.x,pr.y,pr.z+pr.ht*.55],
     sx:.28,sy:.28,sz:max(1.1,pr.ht*.45),
     vel:[vx,vy,vz],angVel:[(Math.random()-.5)*9,(Math.random()-.5)*9,(Math.random()-.5)*5],
     mass:28,color:mode==='fuga'?0x2a1d18:pr.trunkColor,kind:'debris',material:'brick',useCuboid:true
    })
    const cs=clamp(pr.s*.38,.65,1.85)
    for(let c=0;c<2;c++){
     physics.spawnBody({
      protoId:PROTO.MASONRY_START+1+c,
      pos:[pr.x+(c-.5)*cs,pr.y+(c-.5)*cs*.6,pr.z+pr.ht+cs*.6],
      sx:cs,sy:cs,sz:cs*.85,
      vel:[vx*(1.08+c*.12)+(Math.random()-.5)*5,vy*(1.08+c*.12)+(Math.random()-.5)*5,vz+3+c*2],
      angVel:[(Math.random()-.5)*11,(Math.random()-.5)*11,(Math.random()-.5)*11],
      mass:14,color:mode==='fuga'?0x4a2414:pr.leafColor,kind:'debris',material:'brick'
     })
    }
   }else{
    physics.spawnBody({
     protoId:PROTO.CRATE,
     pos:[pr.x,pr.y,pr.z+3.1],
     sx:.16,sy:.16,sz:2.65,
     vel:[vx*1.05,vy*1.05,vz+2],angVel:[(Math.random()-.5)*12,(Math.random()-.5)*12,(Math.random()-.5)*6],
     mass:22,color:0x3a5056,kind:'debris',material:'concrete',useCuboid:true
    })
    physics.spawnBody({
     protoId:PROTO.GLASS_START,
     pos:[pr.x,pr.y,pr.z+6.3],
     sx:.36,sy:.36,sz:.42,
     vel:[vx*1.25+(Math.random()-.5)*6,vy*1.25+(Math.random()-.5)*6,vz+5],
     angVel:[(Math.random()-.5)*16,(Math.random()-.5)*16,(Math.random()-.5)*16],
     mass:8,color:0xffe6aa,emissive:1.8,faceTypeOverride:4,kind:'debris',material:'glass'
    })
   }
  }
  if(particleBursts<maxParticleBursts){
   particleBursts++
   if(mode==='fuga'){
    physics.spawnParticles(pr.x,pr.y,pr.z+pr.ht*.85,5,0xff6a14,{kind:1,speed:16,size:2.1,life:.85,alpha:.72,gravityScale:-.22,spread:pr.s*.7})
    physics.spawnParticles(pr.x,pr.y,pr.z+pr.ht,4,0xffe478,{kind:2,speed:24,size:.75,life:.95,spread:.9})
   }else if(pr.kind==='tree'){
    physics.spawnParticles(pr.x,pr.y,pr.z+pr.ht+1.2,7,pr.leafColor,{kind:0,speed:10,size:1.35,life:1.35,alpha:.62,spread:pr.s*.8})
   }else{
    physics.spawnParticles(pr.x,pr.y,pr.z+6.2,8,0xffe488,{kind:2,speed:18,size:.65,life:.72,spread:.9})
   }
  }
 }
 if(anyTreeRemoved&&physics.removeTreeCollidersInRadius)physics.removeTreeCollidersInRadius(cx,cy,radius)
 if(count>0){if(gameplay&&gameplay.onPropsDestroyed)gameplay.onPropsDestroyed(count);request()}
 return count
}

// The walk camera visits the same wall from both sides. Keep its tangent
// stable across frames so that the brick courses do not move when turning.
function normalBuffer(data,scratch){
 const need=data.length/3
 const out=(scratch&&scratch.length>=need)?scratch.subarray(0,need):new Int8Array(need)
 for(let i=0,k=0;i<data.length;i+=27,k+=9){
  let a=data[i+9]-data[i],b=data[i+10]-data[i+1],c=data[i+11]-data[i+2]
  let d=data[i+18]-data[i],e=data[i+19]-data[i+1],f=data[i+20]-data[i+2]
  let x=b*f-c*e,y=c*d-a*f,z=a*e-b*d,n=127/(sqrt(x*x+y*y+z*z)||1)
  x=round(x*n);y=round(y*n);z=round(z*n)
  for(let m=k;m<k+9;m+=3){out[m]=x;out[m+1]=y;out[m+2]=z}
 }
 return out
}
// A compact height field represents the skyline reflected in the glazing.
// R and G hold the upper and lower elevations, B distinguishes roofs and
// foliage. The field follows the actual tree coordinates and building pads.
function skylineTexture(){
 const e=1024,cv=makeDrawing(e,e),g=cv.getContext('2d')
 const ink=(top,bottom,k)=>'rgb('+clamp(round(top*2),0,255)+','+clamp(round(bottom*2),0,255)+','+k+')'
 g.fillStyle='black';g.fillRect(0,0,e,e)
 g.scale(e/(campus.w+80),e/(campus.h+80));g.translate(40,40)
 const blocks=obstacles.filter(b=>b.z>3.7&&b.w>1.2&&b.l>1.2)
 blocks.sort((a,b)=>a.z-b.z)
 for(const b of blocks){
  let p=b.p
  let k=p.t==='lib'||p.t==='lab'?68:ci===0||ci===3?123:39
  g.fillStyle=ink(b.z+p.ground,p.ground,k)
  g.save();g.translate(b.x,b.y);g.rotate(b.r*rad)
  g.fillRect(-b.w*.5,-b.l*.5,b.w,b.l);g.restore()
 }
 for(const [x,y,s,k,kind] of nearbyTrees){
  const base=terrainZ(x,y),thin=k>.833&&k<.925
  const top=base+s*(kind?2.1:thin?3.4:2.45+.47*k)+1
  for(let j=0;j<4;j++){
   g.fillStyle=ink(top-.68*s*(1-j/3),base+1.77+.184*s,184+round(k*69))
   g.beginPath();g.arc(x,y,s*(thin?.64:.94)*(1-.208*j),0,PI2);g.fill()
  }
 }
 return cv
}
const opticalShader=`
#define WALK_MATERIALS
varying vec3 vNormal;
uniform sampler2D sky,skyline;
uniform vec2 ext;
vec3 reflectedScene(vec3 p,vec3 n,vec3 sight,float weight){
 vec3 r=reflect(sight,n);
 vec3 skyColor=texture2D(sky,vec2(.5+atan(r.y,r.x)*.159154943,1.-pow(clamp(r.z,0.,1.),.72)),-1.).rgb;
 vec3 c=mix(vec3(.39,.44,.386),skyColor,smoothstep(-.12,.103,r.z));
 float sun=clamp(dot(r,normalize(vec3(-.53,.81,1.))),0.,1.);
 c+=vec3(.93,.91,.72)*(.191*pow(sun,18.)+.84*pow(sun,196.));
 if(weight>.08&&r.z<.68){
  float coverage=0.;
  // 6 non-linear depth steps with cache-friendly mip bias (covers 3.6m-56m at ~3x higher fragment throughput)
  for(int i=0;i<6;i++){
   float fi=float(i);
   float t=3.6+fi*3.2+fi*fi*1.35;
   vec3 q=p+t*r;
   vec3 e=texture2D(skyline,(q.xy+40.)/ext,-1.2).rgb;
   float h=min(e.x*127.5-q.z,q.z-e.y*127.5);
   float a=smoothstep(-.36,.73,h)*smoothstep(.04,.102,e.b);
   if(a>.01){
    float tree=smoothstep(.583,.687,e.b);
    float branch=.55+.255*sin(q.x*2.21+q.y*.79)+.147*sin(q.z*5.41+q.y*3.17);
    vec3 leaf=mix(vec3(.119,.223,.161),vec3(.368,.462,.239),branch);
    vec2 cell=fract(vec2((q.x+q.y)*.228,(q.z-e.y*127.5)*.241));
    float glass=1.-smoothstep(.241,.354,max(abs(cell.x-.5),abs(cell.y-.5)));
    vec3 facade=mix(vec3(.624,.624,.56),vec3(.626,.365,.261),smoothstep(.32,.48,e.b));
    facade=mix(facade,vec3(.24,.341,.417),glass*.68);
    a*=1.-coverage;
    c=mix(c,mix(facade,leaf,tree),a*(.94-.003*t));coverage+=a;
    if(coverage>.96)break;
   }
  }
 }
 return c;
}
`

let walkGrainPixels
function walkGrain(){
 if(walkGrainPixels)return walkGrainPixels
 let seed=0x5eeda11
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)-.5
 // Wrap both axes at every scale. RGBA stores stone, clay, concrete and grass.
 function field(w,h){
  const a=new Float32Array(w*h)
  for(let i=0;i<a.length;i++)a[i]=rand()
  return (x,y)=>{
   let u=x*w/512,v=y*h/512,i=u|0,j=v|0
   u-=i;v-=j;u*=u*(3-2*u);v*=v*(3-2*v)
   const r=(i+1)%w,b=(j+1)%h*w,t=j*w
   return (a[t+i]*(1-u)+a[t+r]*u)*(1-v)+(a[b+i]*(1-u)+a[b+r]*u)*v
  }
 }
 const cloud=field(8,8),stone=field(96,96),clay=field(32,128),grass=field(192,84),asph=field(160,160)
 const data=new Uint8ClampedArray(512*512*4)
 for(let y=0,k=0;y<512;y++)for(let x=0;x<512;x++,k+=4){
  const a=cloud(x,y),b=stone(x,y),g0=asph(x,y),s=rand(),p=rand()
  data[k]=128+46*a+94*b+110*s+(s>.44?34:s<-.45?-24:0)
  data[k+1]=128+38*a+88*clay(x,y)+34*b+112*rand()
  data[k+2]=128+36*a+68*g0+42*b+86*p-(p<-.44?62:p>.45?-22:0)
  data[k+3]=128+64*a+112*grass(x,y)+126*rand()
 }
 return walkGrainPixels=new Uint8Array(data.buffer)
}
function walkGL(g){
 const isGL2=typeof WebGL2RenderingContext!=='undefined'&&g instanceof WebGL2RenderingContext
 const vaoExt=!isGL2?g.getExtension('OES_vertex_array_object'):null
 if(physics&&physics.perf)physics.perf.webglVer=isGL2?'GL2':'GL1'
 function createVao(){return isGL2?g.createVertexArray():(vaoExt?vaoExt.createVertexArrayOES():null)}
 function bindVao(v){if(isGL2)g.bindVertexArray(v);else if(vaoExt)vaoExt.bindVertexArrayOES(v)}
 function deleteVao(v){if(!v)return;if(isGL2)g.deleteVertexArray(v);else if(vaoExt)vaoExt.deleteVertexArrayOES(v)}
 const programs=[],textures=[],batches=[]
 function compile(type,src){
  if(isGL2){
   if(type===g.VERTEX_SHADER){
    src='#version 300 es\n'+src.replace(/\battribute\b/g,'in').replace(/\bvarying\b/g,'out')
   }else{
    src='#version 300 es\nprecision highp float;\n#define texture2D texture\n#define gl_FragColor _walkFrag\nout vec4 _walkFrag;\n'+src.replace(/precision\s+highp\s+float;/g,'').replace(/\bvarying\b/g,'in')
   }
  }
  const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s)
  if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s))
  return s
 }
 function build(vs,fs){
 let p=g.createProgram(),v=compile(g.VERTEX_SHADER,vs),f=compile(g.FRAGMENT_SHADER,fs)
 g.attachShader(p,v);g.attachShader(p,f);g.linkProgram(p)
 if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p))
 g.deleteShader(v);g.deleteShader(f)
 programs.push(p);return p
 }
 function texture(unit,src,repeat,side=0){
 const t=g.createTexture()
 if(!t)return null
 textures.push(t);g.activeTexture(g.TEXTURE0+unit);g.bindTexture(g.TEXTURE_2D,t)
 if(side)g.texImage2D(g.TEXTURE_2D,0,g.RGBA,side,side,0,g.RGBA,g.UNSIGNED_BYTE,src)
 else g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,src)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,repeat?g.REPEAT:g.CLAMP_TO_EDGE)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,side?g.REPEAT:g.CLAMP_TO_EDGE)
 g.generateMipmap(g.TEXTURE_2D)
 let aniso=g.getExtension('EXT_texture_filter_anisotropic')
 if(aniso)g.texParameterf(g.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,min(8,g.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
 return t
 }
 const landTex=texture(0,groundArt,false);texture(1,skyArt,true)
 const signs=texture(2,signAtlas,false);texture(3,leavesArt,false);const walkSunTex=sunTexture(g,4);textures.push(walkSunTex)
 // Isolate water from blue roofs, courts and bridge crossings.
 const wet=makeDrawing(1024,1024),wc=wet.getContext('2d')
 wc.fillStyle='black';wc.fillRect(0,0,wet.width,wet.height)
 wc.scale(1024/(campus.w+80),1024/(campus.h+80));wc.translate(40,40);wc.lineCap=wc.lineJoin='round'
 function trace(arr){wc.beginPath();for(let p of arr)wc.lineTo(...p)}
 wc.fillStyle='#fff'
 for(let area of campus.water){trace(area);wc.closePath();wc.fill()}
 if(ci===0){wc.beginPath();wc.arc(pressPool.x,pressPool.y,pressPool.r,0,2*pi);wc.fill()}
 if(ci===3){wc.fillStyle='#000';wc.beginPath();wc.arc(586,178,7.14,0,2*pi);wc.fill()}
 for(let [width,...path] of campus.roads){trace(path);wc.lineWidth=width+.55;wc.stroke()}
 if(shortBridge){
  wc.save();trace(campus.water[0]);wc.closePath();wc.clip()
  trace(shortBridge.points);wc.strokeStyle='#fff';wc.lineWidth=shortBridge.half*2+1;wc.stroke()
  wc.restore()
 }
 if(ci===1){wc.save();wc.beginPath();wc.rect(423,471.5,50,11);wc.clip();trace(campus.water[0]);wc.closePath();wc.fillStyle='#fff';wc.fill();wc.restore()}
 texture(6,wet,false)
 texture(7,skylineTexture(),false)
 const target=g.createFramebuffer(),depth=g.createRenderbuffer(),waterImage=g.createTexture()
 const rw=448,rh=256
 textures.push(waterImage);g.activeTexture(g.TEXTURE5);g.bindTexture(g.TEXTURE_2D,waterImage)
 g.texImage2D(g.TEXTURE_2D,0,g.RGBA,rw,rh,0,g.RGBA,g.UNSIGNED_BYTE,null)
 for(let param of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,param,g.LINEAR)
 for(let param of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,param,g.CLAMP_TO_EDGE)
 g.bindFramebuffer(g.FRAMEBUFFER,target)
 g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,waterImage,0)
 g.bindRenderbuffer(g.RENDERBUFFER,depth);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,rw,rh)
 g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,depth)
 const canMirror=g.checkFramebufferStatus(g.FRAMEBUFFER)===g.FRAMEBUFFER_COMPLETE
 g.bindFramebuffer(g.FRAMEBUFFER,null);g.bindRenderbuffer(g.RENDERBUFFER,null)
 const units=g.getParameter(g.MAX_TEXTURE_IMAGE_UNITS),detailUnit=units>8?8:2
 const derivExt=!isGL2&&g.getExtension('OES_standard_derivatives')
 const derivatives=isGL2||!!derivExt
 const header=derivExt?'#extension GL_OES_standard_derivatives : enable\n':''
 let detailTexture=null
 if(units>=8&&g.getParameter(g.MAX_TEXTURE_SIZE)>=512){
  const t=texture(detailUnit,walkGrain(),true,512)
  if(t&&g.getError()===g.NO_ERROR)detailTexture=t
  else{
   if(t){g.deleteTexture(t);textures.pop()}
   if(t&&detailUnit===2)g.bindTexture(g.TEXTURE_2D,signs)
  }
 }
 // With eight units, reserve 2 for detail. Land and signage never share a program.
 const shareLand=detailTexture&&detailUnit===2
 const materialShader=`
#ifdef WALK_MATERIALS
${detailTexture?'#define WALK_DETAIL':''}
${derivatives?'#define WALK_DERIVATIVES':''}
#ifdef WALK_DETAIL
uniform sampler2D walkDetail;
vec4 grain;
#endif
#ifdef WALK_DERIVATIVES
vec2 surfacePx,windowPx;
// Pixel coverage of a narrow strip, including the subpixel case.
float stripAA(float d,float radius,float px){
 return clamp((radius-d)/px+.5,0.,min(1.,2.*radius/px));
}
float jointsAA(vec2 coord,vec2 radius,vec2 px){
 vec2 d=abs(fract(coord+.5)-.5),w=clamp(px,radius*.75,vec2(1.));
 vec2 cov=clamp((radius-d)/w+.5,vec2(0.),min(vec2(1.),2.*radius/w));
 cov=mix(cov,2.*radius,smoothstep(vec2(.48),vec2(1.),w));
 return max(cov.x,cov.y);
}
#endif
#endif
`
 let reflected=false,mirrorLevel=0,mirrorFrame=0,mirrorValid=false
 // Precompute lake bounding boxes & centroids ONCE (eliminates per-frame ring polygon vertex scans!)
 const lakeMeta=[]
 for(const lake of relief.lakes){
  if(lake.river||!lake.ring||!lake.ring.length)continue
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(const [lx,ly] of lake.ring){
   if(lx<x0)x0=lx;if(lx>x1)x1=lx
   if(ly<y0)y0=ly;if(ly>y1)y1=ly
  }
  const cx=(x0+x1)*.5,cy=(y0+y1)*.5
  lakeMeta.push({x0,y0,x1,y1,cx,cy,rad:hypot(x1-x0,y1-y0)*.5,z:lake.z})
 }
 const baseProg=build(`
 attribute vec2 pos;
 varying vec2 screen;
 void main(){screen=pos;gl_Position=vec4(pos,.99999,1.0);}`,`
 precision highp float;
 varying vec2 screen;
 uniform vec4 rot;
 uniform vec2 plane;
 uniform sampler2D sky;
 uniform vec3 uSkyMul,uSunCol,uFogCol;
 uniform float uNight;
 void main(){
  vec2 s=screen/plane;
  float u=rot.z-s.y*rot.w;
  vec3 r=normalize(vec3(rot.y*u+rot.x*s.x,-rot.x*u+rot.y*s.x,rot.w+s.y*rot.z));
  float tilt=clamp(r.z,0.,1.);
  vec3 color=texture2D(sky,vec2(atan(r.y,r.x)*.159154943+.5,1.-pow(tilt,.72)),-1.).rgb*uSkyMul;
  vec3 sunDir=normalize(vec3(-.53,.81,1.));
  float glow=max(dot(r,sunDir),0.);
  color+=uSunCol*(.34*pow(glow,10.)+.95*pow(glow,720.));
  // Subtle zenith Rayleigh depth & horizon atmospheric scatter
  color=mix(color,color*vec3(.78,.86,1.08),pow(tilt,1.3)*.28);
  if(uNight>.4){
   vec2 sp=floor(vec2(atan(r.y,r.x)*42.,r.z*130.));
   float st=fract(sin(dot(sp,vec2(127.1,311.7)))*43758.5453);
   float star=step(.993,st)*smoothstep(.12,.45,tilt)*uNight;
   color+=vec3(.78,.86,1.)*star*.65;
  }
  color=mix(uFogCol,color,smoothstep(.0,.16,tilt));
  gl_FragColor=vec4(clamp(color,0.,1.),1.);
 }`)
 const groundProg=build(`
 attribute vec4 pos;
 uniform vec3 eye;
 uniform vec4 rot;
 uniform vec2 plane;
 varying vec4 terrain;
 void main(){
  vec3 p=pos.xyz-eye;
  float dep=p.x*rot.y-p.y*rot.x;
  float z=dep*rot.z+p.z*rot.w;
  gl_Position=vec4((p.x*rot.x+p.y*rot.y)*plane.x,(p.z*rot.z-dep*rot.w)*plane.y,z*1.00048-.3601,z);
  terrain=pos;
  }`,header+`
 precision highp float;
 varying vec4 terrain;
 uniform vec3 eye;
 uniform vec2 ext,viewport;
 uniform float present,mirrorLevel,uNight,uPerfDetail,uLodDetailDist,uTime;
 uniform vec3 uFogCol,uSunCol;
 uniform vec4 uDynLightPos,uDynLightCol;
 uniform sampler2D land,sky,mirrorTex,wetness;
 `+sunShader+`\n#define WALK_MATERIALS\n`+materialShader+`
 float rnd(vec2 p){vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
 void main(){
  vec2 p=terrain.xy,st=(p+40.)/ext;
  vec3 ray=terrain.xyz-eye;
  float z=length(ray);
  vec3 r=ray/max(.1,z);
#ifdef WALK_DERIVATIVES
  surfacePx=fwidth(p);
#endif
#ifdef WALK_DETAIL
  grain=vec4(0.);
  vec4 tint=vec4(0.);
  if(uPerfDetail>.5&&z<uLodDetailDist){
   grain=texture2D(walkDetail,p*.33)-.5;
   tint=texture2D(walkDetail,mat2(.083,.047,-.047,.083)*p)-.5;
  }
#endif
  vec3 mist=uFogCol;
  vec3 color=texture2D(land,st).rgb;
  float water=smoothstep(.32,.75,texture2D(wetness,st).r);
  float light=sunShade(terrain.xyz);
  float nearDetail=1.-smoothstep(7.,min(48.,max(18.,uLodDetailDist*.45)),z);
  float asphalt=0.;
  if(nearDetail>0.){
   float neutralRG=1.-smoothstep(.038,.102,abs(color.g-color.r));
   float stone=neutralRG*(1.-smoothstep(.14,.24,abs(color.b-color.r)))*smoothstep(.60,.77,color.r);
   asphalt=neutralRG*(1.-smoothstep(.035,.090,abs(color.b-color.r)))*smoothstep(.40,.52,color.r)*(1.-smoothstep(.61,.70,color.r));
   vec2 grid=p*vec2(1.14,1.73);
   grid.x+=.5*mod(floor(grid.y),2.);
#ifdef WALK_DERIVATIVES
   float seam=jointsAA(grid,vec2(.015),surfacePx*vec2(1.14,1.73));
#else
   vec2 tile=abs(fract(grid)-.5);
   float seam=smoothstep(.475,.496,max(tile.x,tile.y));
#endif
   // Sunlit paver bevel highlight + grout recess + subtle stone hue variance
   float bevel=smoothstep(.36,.46,fract(grid.y))*.034-smoothstep(.03,.13,fract(grid.y))*.024;
   color+=stone*nearDetail*((rnd(floor(grid))-.5)*.062-seam*.132+bevel);
   float grass=smoothstep(.042,.100,color.g-color.r);
   float detailFade=1.-smoothstep(6.,24.,z);
#ifdef WALK_DETAIL
   float finePore=detailFade*(texture2D(walkDetail,p*1.12).r-.5)*.11;
   float concrete=max(0.,1.-stone-grass-asphalt);
   vec3 finish=stone*(vec3(.175*grain.r+finePore)+vec3(.088,.080,.070)*tint.r)
    +asphalt*(vec3(.185*grain.b+finePore*.85)+vec3(.065,.068,.072)*tint.b)
    +concrete*(.145*grain.b+.092*tint.b)
    +grass*(vec3(.235,.262,.150)*grain.a+vec3(.210,.172,.080)*tint.a);
   color+=nearDetail*finish*(.58+.42*detailFade);
   // Subtle sun grazing-angle micro-sheen on paved asphalt roads
   if(asphalt>.08&&uPerfDetail>.5){
    float graz=pow(1.-clamp(abs(r.z),0.,1.),3.4);
    float microSpark=smoothstep(.16,.42,grain.b)*detailFade;
    color+=uKeyTint*(asphalt*nearDetail*(graz*.065+microSpark*.042))*(1.-light*.65);
   }
#else
   color+=nearDetail*detailFade*(rnd(floor(p*28.))-.5)*(.068+grass*.128+asphalt*.075);
   color+=grass*nearDetail*(rnd(floor(p*5.))-.5)*.064;
#endif
  }
  vec3 baseAlb=color;
  color*=mix(uKeyTint,uFillTint,light)*terrain.w;
  if(uDynLightCol.a>.01){
   vec3 toL=uDynLightPos.xyz-terrain.xyz;
   float dd=length(toL);
   float att=clamp(1.-dd/max(1.,uDynLightPos.w),0.,1.);
   att*=att;
   float ndl=max(.22,toL.z/max(.1,dd));
   color+=baseAlb*uDynLightCol.rgb*(uDynLightCol.a*att*ndl*1.45);
  }
  if(water>.01){
   float t=uTime;
   float wave=.5
    +.22*sin(5.4*p.y+t*1.65+sin(2.6*p.x+.62*p.y-t*.95))
    +.18*sin(7.9*p.x-t*1.35+cos(4.1*p.y+1.15*p.x+t*.8))
    +.10*sin((p.x+p.y)*11.5+t*2.4);
   vec3 reflection=texture2D(sky,vec2(atan(r.y,r.x)*.159154943+.5,1.-pow(abs(r.z),.72)*.76),-1.).rgb*mix(vec3(1.),uFillTint*1.22,uNight);
   vec2 distort=vec2(.0042*sin(16.8*p.y+wave*3.9+t*1.4),.022*(wave-.5)+.0044*sin(2.7*p.x+p.y*14.2-t*1.1));
   vec4 detail=texture2D(mirrorTex,gl_FragCoord.xy/viewport+distort);
   float fres=pow(1.-clamp(abs(r.z),.05,1.),2.6);
   float contrast=clamp(.34+.46*fres+.14*wave,.16,.84);
   reflection=mix(reflection,detail.rgb,detail.a*present*.92*(1.-smoothstep(.07,.37,abs(terrain.z-mirrorLevel))));
   vec3 deepWater=mix(vec3(.08,.30,.38),vec3(.14,.44,.48),clamp(wave*.7+.25,0.,1.))*mix(vec3(1.),uFillTint,uNight*.72);
   vec3 ripples=mix(deepWater,reflection,contrast);
   // Crisp moving sunlight glints across water facets
   vec3 sunDir=normalize(vec3(-.53,.81,1.));
   float sunAlign=pow(max(0.,dot(normalize(vec3(r.x,r.y,-abs(r.z))),sunDir)),18.);
   ripples+=uSunCol*(.26+.55*sunAlign)*smoothstep(.88,.988,wave)*(1.-smoothstep(18.,95.,z));
   color=mix(color,ripples*(1.-light*.26),water);
  }
  color=mix(color,mist,1.-exp(-.0039*max(0.,z-45.)));
  float luma=dot(color,vec3(.299,.587,.114));
  color=mix(vec3(luma),color,1.06);
  color=color*(color*.20+.92)/(color*.20+.87);
  gl_FragColor=vec4(clamp(color,0.,1.),1.);
 }`)

 const sceneProg=build(`
 attribute vec3 pos,color;
 attribute vec3 normal;
 varying vec3 vNormal;
 attribute vec2 tex;
 attribute float idx;
 uniform vec3 eye;
 uniform vec4 rot;
 uniform vec2 plane;
 uniform float mirrorZ,mirrorLevel;
 varying vec3 vCol,vPos;
 varying vec2 uv;
 varying float id;
 void main(){
 vec3 p=vec3(pos.xy,(pos.z-mirrorLevel)*mirrorZ+mirrorLevel)-eye;
 float dep=p.x*rot.y-p.y*rot.x;
 float z=dep*rot.z+p.z*rot.w;
 gl_Position=vec4((p.x*rot.x+p.y*rot.y)*plane.x,(p.z*rot.z-dep*rot.w)*plane.y,z*1.00048-.3601,z);
 vPos=pos;vCol=color;uv=tex;id=idx;vNormal=normal;
 }`,header+`
 precision highp float;
 varying vec3 vCol,vPos;
 varying vec2 uv;
 varying float id;
 uniform vec3 eye;
 uniform float focal,mirrorZ,mirrorLevel,uNight,uPerfDetail,uLodDetailDist;
 uniform vec3 uFogCol,uSunCol;
 uniform vec4 uDynLightPos,uDynLightCol;
 uniform sampler2D foliageAtlas;
 `+sunShader+opticalShader+materialShader+wallShader+`
#ifdef WALK_DETAIL
uniform bool facadeBatch;
#endif
 void main(){
 if(mirrorZ<0.&&vPos.z<mirrorLevel-.03)discard;
 vec3 ray=vPos-eye;
 float d=length(ray);
 vec3 sight=ray/max(d,.1);
#if defined(WALK_DERIVATIVES) || defined(WALK_DETAIL)
 vec2 tangent=vec2(-vNormal.y,vNormal.x)*inversesqrt(max(.00001,dot(vNormal,vNormal)));
 vec2 planeUV=abs(vNormal.z)>.7?vPos.xy:vec2(dot(vPos.xy,tangent),vPos.z);
#endif
#ifdef WALK_DERIVATIVES
 surfacePx=fwidth(planeUV);
 windowPx=fwidth(uv);
#endif
#ifdef WALK_DETAIL
 grain=vec4(0.);
 if(facadeBatch&&mirrorZ>0.&&uPerfDetail>.5&&d<uLodDetailDist)grain=texture2D(walkDetail,planeUV*.31)-.5;
#endif
 vec3 c;
 vec3 sunDir=normalize(vec3(-.53,.81,1.));
 if(id>1750.){
 float t=floor((id+1.5)/256.)-7.;
 vec2 st=(vec2(mod(t,2.),floor(t/2.))+vec2(uv.x,1.-uv.y))*vec2(.5,.25);
 vec4 leaves=texture2D(foliageAtlas,st);
 if(leaves.a<.41)discard;
 float crownLift=.78+.28*smoothstep(1.2,9.5,vPos.z);
 float backLit=pow(max(0.,dot(sight,sunDir)),3.2)*smoothstep(.15,.85,uv.y)*(1.-uNight*.75);
 c=vCol*(leaves.rgb*1.32)*crownLift+vec3(.062,.052,.014)*leaves.g;
 c*=mix(uKeyTint,uFillTint,.32);
 c+=uSunCol*vec3(.34,.44,.12)*backLit*.42;
 }else if(d>uLodDetailDist*1.35&&uv.x>=0.&&uv.y<=.005){
 c=vCol;
 }else c=surfacePaint(vCol,vPos,uv,id,focal/max(d,.1),sight);
 vec3 N=vNormal*inversesqrt(max(.00001,dot(vNormal,vNormal)));
 if(id<1750.&&uv.x>=-.00001){
  float ndl=dot(N,sunDir);
  float hemi=.5+.5*N.z;
  float contactAO=.82+.18*smoothstep(.0,3.2,vPos.z);
  c=sunLight(c,vPos)*contactAO*(1.+.12*max(0.,ndl)-.09*max(0.,-ndl));
  if(uPerfDetail>.5){
   float rim=pow(1.-clamp(abs(dot(N,sight)),0.,1.),2.5);
   vec3 H=normalize(sunDir-sight);
   float sheenPow=uv.y>.005?44.:18.;
   float sheenStr=uv.y>.005?.18:.055;
   float spec=pow(max(0.,dot(N,H)),sheenPow)*sheenStr*(1.-uNight*.65);
   c+=uFillTint*(rim*.055*(.4+.6*hemi))+uKeyTint*spec;
  }
  // Warm interior window illumination during Golden Sunset & Shibuya Night!
  if(uNight>.08&&uv.y>.005){
   vec2 wCell=abs(fract(uv)-.5);
   float isWin=step(wCell.x,.31)*step(wCell.y,.31);
   float litSeed=wRand(floor(uv)+vec2(floor(id),7.3));
   float lit=step(.36,litSeed)*isWin;
   vec3 winGlow=mix(vec3(1.,.78,.42),vec3(.78,.90,1.),step(.84,litSeed));
   c+=winGlow*(lit*uNight*.68);
  }
  // Live dynamic cursed-technique / explosion point light illuminating surrounding campus facades!
  if(uDynLightCol.a>.01){
   vec3 toL=uDynLightPos.xyz-vPos;
   float dd=length(toL);
   float att=clamp(1.-dd/max(1.,uDynLightPos.w),0.,1.);
   att*=att;
   float dndl=max(.22,dot(N,toL/max(.1,dd)));
   c+=vCol*uDynLightCol.rgb*(uDynLightCol.a*att*dndl*1.45);
  }
 }
 c=mix(c,uFogCol,1.-exp(-.0039*max(0.,d-48.)));
 float cLuma=dot(c,vec3(.299,.587,.114));
 c=mix(vec3(cLuma),c,1.06);
 c=c*(c*.20+.92)/(c*.20+.87);
 gl_FragColor=vec4(clamp(c,0.,1.),1.);
 }`)
 const facadeBatch=g.getUniformLocation(sceneProg,'facadeBatch')
 const progUnifs=new Map()
 const unifNames=['eye','rot','plane','ext','viewport','land','sky','skyline','signage','focal','foliageAtlas','caster','mirrorZ','mirrorLevel','mirrorTex','wetness','present','uKeyTint','uFillTint','uFogCol','uSunCol','uSkyMul','uNight','uDynLightPos','uDynLightCol','uShadowFast','uPerfDetail','uLodDetailDist','uTime']
 const extW=land.width/3,extH=land.height/3
 // Upload constant texture sampler bindings & campus extent ONCE at init instead of every draw call!
 for(const p of [baseProg,groundProg,sceneProg]){
  g.useProgram(p)
  const u={};for(const q of unifNames)u[q]=g.getUniformLocation(p,q)
  progUnifs.set(p,u)
  if(u.ext)g.uniform2f(u.ext,extW,extH)
  if(u.land)g.uniform1i(u.land,0)
  if(u.sky)g.uniform1i(u.sky,1)
  if(u.signage)g.uniform1i(u.signage,shareLand?0:2)
  if(u.foliageAtlas)g.uniform1i(u.foliageAtlas,3)
  if(u.caster)g.uniform1i(u.caster,4)
  if(u.mirrorTex)g.uniform1i(u.mirrorTex,5)
  if(u.wetness)g.uniform1i(u.wetness,6)
  if(u.skyline)g.uniform1i(u.skyline,7)
  if(detailTexture&&p!==baseProg)g.uniform1i(g.getUniformLocation(p,'walkDetail'),detailUnit)
 }
 function applyPassUniforms(p,invert){
  const u=progUnifs.get(p)
  g.useProgram(p)
  const lm=(window.CAMPUS_LIGHTING&&window.CAMPUS_LIGHTING.current)||{keyTint:[1.08,1.03,.94],fillTint:[.56,.67,.80],fogCol:[.855,.908,.935],sunCol:[1.,.88,.56],skyMul:[1.,1.,1.],night:0}
  const perfCfg=window.CAMPUS_PERF
  const lodTier=perfCfg?perfCfg.tier:'balanced'
  const lodDist=(window.CAMPUS_LOD&&window.CAMPUS_LOD.LOD_DISTANCES[lodTier])?window.CAMPUS_LOD.LOD_DISTANCES[lodTier].detailDist:240
  if(u.uKeyTint)g.uniform3f(u.uKeyTint,lm.keyTint[0],lm.keyTint[1],lm.keyTint[2])
  if(u.uFillTint)g.uniform3f(u.uFillTint,lm.fillTint[0],lm.fillTint[1],lm.fillTint[2])
  if(u.uFogCol)g.uniform3f(u.uFogCol,lm.fogCol[0],lm.fogCol[1],lm.fogCol[2])
  if(u.uSunCol)g.uniform3f(u.uSunCol,lm.sunCol[0],lm.sunCol[1],lm.sunCol[2])
  if(u.uSkyMul)g.uniform3f(u.uSkyMul,lm.skyMul[0],lm.skyMul[1],lm.skyMul[2])
  if(u.uNight)g.uniform1f(u.uNight,lm.night)
  if(u.uShadowFast)g.uniform1f(u.uShadowFast,perfCfg?perfCfg.shadowFastUniform:0)
  if(u.uPerfDetail)g.uniform1f(u.uPerfDetail,perfCfg?perfCfg.detailUniform:1)
  if(u.uLodDetailDist)g.uniform1f(u.uLodDetailDist,lodDist)
  if(u.uTime)g.uniform1f(u.uTime,performance.now()*.001)
  const dl=(physics&&physics.getDynamicLight)?physics.getDynamicLight():null
  if(u.uDynLightPos)g.uniform4f(u.uDynLightPos,dl&&dl.intensity>.01?dl.x:0,dl&&dl.intensity>.01?dl.y:0,dl&&dl.intensity>.01?dl.z:0,dl&&dl.intensity>.01?dl.radius:1)
  if(u.uDynLightCol)g.uniform4f(u.uDynLightCol,dl&&dl.intensity>.01?dl.r:0,dl&&dl.intensity>.01?dl.g:0,dl&&dl.intensity>.01?dl.b:0,dl&&dl.intensity>.01?dl.intensity:0)
  if(u.eye)g.uniform3f(u.eye,st.x+st.shakeX,st.y+st.shakeY,st.eye+st.bob+st.shakeZ)
  if(u.rot)g.uniform4f(u.rot,cos(st.yaw),sin(st.yaw),cos(st.pitch),sin(st.pitch))
  if(u.plane)g.uniform2f(u.plane,st.focal*2/st.w,st.focal*2/st.h)
  if(u.mirrorLevel)g.uniform1f(u.mirrorLevel,mirrorLevel)
  if(shareLand&&p!==baseProg){
   g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,p===groundProg?landTex:signs)
  }
  if(p===baseProg||p===groundProg){
   if(u.viewport)g.uniform2f(u.viewport,view.width,view.height)
   if(u.present)g.uniform1f(u.present,reflected?1:0)
  }else{
   g.uniform1f(u.mirrorZ,invert?-1:1)
   g.uniform1f(u.focal,st.focal*view.width/st.w)
  }
 }
 function array(p,data,attrs,size,normals=false,dynamic=false){
  const buf=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,buf);g.bufferData(g.ARRAY_BUFFER,data,dynamic?g.DYNAMIC_DRAW:g.STATIC_DRAW)
  let a=attrs.map(([name,num,off])=>[g.getAttribLocation(p,name),num,off])
  const normalLoc=p===sceneProg?g.getAttribLocation(p,'normal'):-1
  let extra=null
  if(normals&&normalLoc>=0){
   extra=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,extra)
   g.bufferData(g.ARRAY_BUFFER,normalBuffer(data),g.STATIC_DRAW)
  }
  const vao=createVao()
  if(vao){
   bindVao(vao)
   g.bindBuffer(g.ARRAY_BUFFER,buf)
   for(let [loc,n,off] of a){if(loc>=0){g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,n,g.FLOAT,false,size*4,off*4)}}
   if(extra){
    g.bindBuffer(g.ARRAY_BUFFER,extra);g.enableVertexAttribArray(normalLoc);g.vertexAttribPointer(normalLoc,3,g.BYTE,true,3,0)
   }
   bindVao(null)
  }
  let out={buf,extra,vao,count:data.length/size,drawRaw(){
   if(facadeBatch&&p===sceneProg)g.uniform1i(facadeBatch,normals?1:0)
   if(vao){
    bindVao(vao)
    if(!extra&&normalLoc>=0)g.vertexAttrib3f(normalLoc,0,0,1)
    g.drawArrays(p===groundProg?g.TRIANGLE_STRIP:g.TRIANGLES,0,out.count)
    bindVao(null)
   }else{
    g.bindBuffer(g.ARRAY_BUFFER,buf)
    for(let [loc,n,off] of a){g.enableVertexAttribArray(loc);g.vertexAttribPointer(loc,n,g.FLOAT,false,size*4,off*4)}
    if(extra){
     g.bindBuffer(g.ARRAY_BUFFER,extra);g.enableVertexAttribArray(normalLoc);g.vertexAttribPointer(normalLoc,3,g.BYTE,true,3,0)
    }else if(normalLoc>=0)g.vertexAttrib3f(normalLoc,0,0,1)
    g.drawArrays(p===groundProg?g.TRIANGLE_STRIP:g.TRIANGLES,0,out.count)
    for(let [loc] of a)g.disableVertexAttribArray(loc)
    if(extra)g.disableVertexAttribArray(normalLoc)
   }
  },draw(invert=false){
   applyPassUniforms(p,invert)
   out.drawRaw()
  }}
  batches.push(out);return out
 }
 const backdrop=array(baseProg,new Float32Array([-1,-1,3,-1,-1,3]),[['pos',2,0]],2)
 const landBatch=array(groundProg,relief.strips,[['pos',4,0]],4)
 const fields=[['pos',3,0],['color',3,3],['tex',2,6],['idx',1,8]]
 const buildings=array(sceneProg,geometry.subarray(0,facadeEnd),fields,9,true,true)
 const initInt=(window.campusLodCtrl&&window.campusLodCtrl.getPackedInteriors)?window.campusLodCtrl.getPackedInteriors():new Float32Array(0)
 const interiors=array(sceneProg,initInt.length?initInt:new Float32Array(27),fields,9,true,true)
 if(!initInt.length)interiors.count=0
 let interiorsByteCap=max(initInt.byteLength,27*4),interiorsNormCap=max((initInt.length/9)*3,9)
 let interiorsNormScratch=new Int8Array(max(interiorsNormCap,24576))
 const foliage=array(sceneProg,walkFoliage,fields,9,false,true)
 const street=array(sceneProg,painted,fields,9,false,true)
 let pendingBldSlices=[],pendingFolSlices=[],pendingStrSlices=[],pendingIntVerts=null,pendingIntDirty=false
 // Coalesce nearby dirty intervals (gap <= 4096 floats = 16KB) instead of uploading megabytes between distant buildings!
 function uploadCoalescedRanges(buf,src,slices,maxLen){
  if(!slices.length||!src)return
  if(slices.length>1)slices.sort((a,b)=>a[0]-b[0])
  bindVao(null)
  g.bindBuffer(g.ARRAY_BUFFER,buf)
  let curLo=max(0,slices[0][0]),curHi=min(maxLen,slices[0][1])
  for(let i=1;i<slices.length;i++){
   const lo=max(0,slices[i][0]),hi=min(maxLen,slices[i][1])
   if(hi<=lo)continue
   if(lo<=curHi+4096){
    if(hi>curHi)curHi=hi
   }else{
    if(curHi>curLo)g.bufferSubData(g.ARRAY_BUFFER,curLo*4,src.subarray(curLo,curHi))
    curLo=lo;curHi=hi
   }
  }
  if(curHi>curLo)g.bufferSubData(g.ARRAY_BUFFER,curLo*4,src.subarray(curLo,curHi))
  slices.length=0
 }
 function flushWalkBufferUploads(){
  if(pendingBldSlices.length)uploadCoalescedRanges(buildings.buf,geometry,pendingBldSlices,facadeEnd)
  if(pendingFolSlices.length&&walkFoliage)uploadCoalescedRanges(foliage.buf,walkFoliage,pendingFolSlices,walkFoliage.length)
  if(pendingStrSlices.length&&painted)uploadCoalescedRanges(street.buf,painted,pendingStrSlices,painted.length)
  if(pendingIntDirty){
   pendingIntDirty=false
   const verts=pendingIntVerts
   if(!verts||!verts.length){
    interiors.count=0
   }else{
    bindVao(null)
    g.bindBuffer(g.ARRAY_BUFFER,interiors.buf)
    if(verts.byteLength>interiorsByteCap){
     interiorsByteCap=max(verts.byteLength,65536)
     g.bufferData(g.ARRAY_BUFFER,interiorsByteCap,g.DYNAMIC_DRAW)
    }
    g.bufferSubData(g.ARRAY_BUFFER,0,verts)
    if(interiors.extra){
     const needNorms=verts.length/3
     if(needNorms>interiorsNormScratch.length){
      let nextN=max(24576,interiorsNormScratch.length)
      while(nextN<needNorms)nextN*=2
      interiorsNormScratch=new Int8Array(nextN)
     }
     const norms=normalBuffer(verts,interiorsNormScratch)
     g.bindBuffer(g.ARRAY_BUFFER,interiors.extra)
     if(norms.byteLength>interiorsNormCap){
      interiorsNormCap=max(norms.byteLength,24576)
      g.bufferData(g.ARRAY_BUFFER,interiorsNormCap,g.DYNAMIC_DRAW)
     }
     g.bufferSubData(g.ARRAY_BUFFER,0,norms)
    }
    interiors.count=verts.length/9
   }
  }
 }
 let walkInst=(window.InstancedRenderer&&physics)?window.InstancedRenderer.createRenderer(g,'walk',physics.shapes):null
 function drawWalkInst(invert=false,skipUpload=false){
  if(!physics)return 0
  if(!walkInst&&window.InstancedRenderer){
   walkInst=window.InstancedRenderer.createRenderer(g,'walk',physics.shapes)
   if(physics.perf)physics.perf.webglVer=isGL2?'GL2':'GL1'
  }
  if(!walkInst)return 0
  const fd=physics.getFrameData()
  if(!fd.totalInstances&&!fd.bakedVertCount&&!fd.particleCount&&!fd.fxVertCount&&!fd.fxAddVertCount&&(!fd.fallingChunks||!fd.fallingChunks.length)&&(!fd.customModels||!fd.customModels.length))return 0
  const cyaw=cos(st.yaw),syaw=sin(st.yaw),cp=cos(st.pitch),sp=sin(st.pitch)
  return walkInst.draw(fd,{
   eyeX:st.x+st.shakeX,eyeY:st.y+st.shakeY,eyeZ:st.eye+st.bob+st.shakeZ,
   cosYaw:cyaw,sinYaw:syaw,cosPitch:cp,sinPitch:sp,
   planeX:st.focal*2/st.w,planeY:st.focal*2/st.h,
   mirrorLevel,
   rightX:cyaw,rightY:syaw,rightZ:0,
   upX:-syaw*sp,upY:cyaw*sp,upZ:cp
  },invert,skipUpload)
 }
 return {draw(){
  flushWalkBufferUploads()
  const perfCfg=window.CAMPUS_PERF
  const mirrorMode=perfCfg?perfCfg.mirrorMode:'half'
  const heavyChaos=!!(physics&&(physics.hasCataclysmFx||physics.perf.activeBodies>85))
  const allowMirror=canMirror&&mirrorMode!=='off'&&!(heavyChaos&&mirrorMode!=='full')
  const showFoliage=!perfCfg||perfCfg.options.foliage!==false
  let nearLake=146*146
  reflected=false
  const fwdX=sin(st.yaw),fwdY=-cos(st.yaw)
  if(allowMirror&&ci===0&&st.pitch<.48){
   const dx=pressPool.x-st.x,dy=pressPool.y-st.y,d2=dx*dx+dy*dy
   if(d2<26*26&&(d2<64||dx*fwdX+dy*fwdY>-pressPool.r)){
    nearLake=d2;mirrorLevel=places[4].ground;reflected=true
   }
  }
  if(allowMirror&&st.pitch<.46){
   for(let i=0;i<lakeMeta.length;i++){
    const lk=lakeMeta[i]
    const cx=clamp(st.x,lk.x0,lk.x1),cy=clamp(st.y,lk.y0,lk.y1)
    const d2=(cx-st.x)*(cx-st.x)+(cy-st.y)*(cy-st.y)
    if(d2>=nearLake)continue
    // View-frustum direction cull: skip water mirror pass if standing outside lake & facing away!
    const toX=lk.cx-st.x,toY=lk.cy-st.y
    if(d2>16&&toX*fwdX+toY*fwdY<-lk.rad*0.75)continue
    nearLake=d2;mirrorLevel=lk.z;reflected=true
   }
  }
  let mirrorRendered=false
  if(reflected){
   mirrorFrame++
   const heavyLoad=mirrorMode==='half'||(physics&&(physics.perf.activeBodies>20||physics.perf.particles>220))
   const shouldRenderMirror=!mirrorValid||!heavyLoad||(mirrorFrame&1)===0
   if(shouldRenderMirror){
    g.bindFramebuffer(g.FRAMEBUFFER,target);g.viewport(0,0,rw,rh)
    g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT)
    applyPassUniforms(sceneProg,true)
    buildings.drawRaw()
    street.drawRaw()
    if(showFoliage&&mirrorMode==='full'&&(!physics||physics.perf.activeBodies<55))foliage.drawRaw()
    drawWalkInst(true,false)
    g.bindFramebuffer(g.FRAMEBUFFER,null)
    mirrorValid=true;mirrorRendered=true
   }
  }else{
   mirrorValid=false
  }
  g.viewport(0,0,view.width,view.height)
  g.disable(g.DEPTH_TEST);backdrop.draw()
  g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.clear(g.DEPTH_BUFFER_BIT)
  landBatch.draw()
  applyPassUniforms(sceneProg,false)
  buildings.drawRaw()
  if(interiors.count>0)interiors.drawRaw()
  street.drawRaw()
  if(showFoliage)foliage.drawRaw()
  const dc=drawWalkInst(false,mirrorRendered)
  const baseDc=(showFoliage?5:4)+(interiors.count>0?1:0)
  if(physics)physics.perf.drawCalls=(mirrorRendered?baseDc+3:baseDc)+dc
 },syncBuildings(startFloat,endFloat){
  if(endFloat<=startFloat||startFloat>=facadeEnd)return
  pendingBldSlices.push([startFloat,min(endFloat,facadeEnd)])
 },syncFoliage(startFloat,endFloat){
  if(!walkFoliage||endFloat<=startFloat||startFloat>=walkFoliage.length)return
  pendingFolSlices.push([startFloat,min(endFloat,walkFoliage.length)])
 },syncStreet(startFloat,endFloat){
  if(!painted||endFloat<=startFloat||startFloat>=painted.length)return
  pendingStrSlices.push([startFloat,min(endFloat,painted.length)])
 },syncInteriors(verts){
  pendingIntVerts=(verts&&verts.length)?verts:null
  pendingIntDirty=true
 },updateShadowRect(rx0,ry0,rw,rh,subBuf){
  if(!walkSunTex||!subBuf||rw<=0||rh<=0)return
  g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,walkSunTex)
  g.pixelStorei(g.UNPACK_ALIGNMENT,1)
  g.texSubImage2D(g.TEXTURE_2D,0,rx0,ry0,rw,rh,g.LUMINANCE,g.UNSIGNED_BYTE,subBuf)
 },updateShadowFull(fullBuf){
  if(!walkSunTex||!fullBuf)return
  g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,walkSunTex)
  g.pixelStorei(g.UNPACK_ALIGNMENT,1)
  g.texImage2D(g.TEXTURE_2D,0,g.LUMINANCE,sunSide,sunSide,0,g.LUMINANCE,g.UNSIGNED_BYTE,fullBuf)
 },warmPhysicsRenderer(){
  if(!physics||!window.InstancedRenderer)return
  if(!walkInst){
   walkInst=window.InstancedRenderer.createRenderer(g,'walk',physics.shapes)
   if(physics.perf)physics.perf.webglVer=isGL2?'GL2':'GL1'
  }
  if(walkInst&&walkInst.warmUp){
   const cyaw=cos(st.yaw),syaw=sin(st.yaw),cp=cos(st.pitch),sp=sin(st.pitch)
   walkInst.warmUp({
    eyeX:st.x,eyeY:st.y,eyeZ:st.eye,
    cosYaw:cyaw,sinYaw:syaw,cosPitch:cp,sinPitch:sp,
    planeX:st.focal*2/max(1,st.w),planeY:st.focal*2/max(1,st.h),
    mirrorLevel:0,rightX:cyaw,rightY:syaw,rightZ:0,upX:-syaw*sp,upY:cyaw*sp,upZ:cp
   })
  }
 },dispose(){
 g.deleteRenderbuffer(depth);g.deleteFramebuffer(target)
 if(walkInst)walkInst.dispose()
 for(let p of programs)g.deleteProgram(p)
 for(let t of textures)g.deleteTexture(t)
 for(let batch of batches){deleteVao(batch.vao);g.deleteBuffer(batch.buf);if(batch.extra)g.deleteBuffer(batch.extra)}
 }}
}


function walkSoft(c){
 const bg=groundArt.getContext('2d').getImageData(0,0,2048,2048)
 const art=new Uint32Array(bg.data.buffer)
 const atlas=new Uint32Array(signAtlas.getContext('2d').getImageData(0,0,2048,2048).data.buffer)
 const sky=new Uint32Array(skyArt.getContext('2d').getImageData(0,0,2048,512).data.buffer)
 let img,pixel,zmap
 let positions=[],sx=0,sy=0,sz=0,cx=0,cy=0,width=0,height=0,fx=0,rotX=0,rotY=0,up=0,cp=0
 function shade(r,g,b){return (255<<24)|(min(255,b)<<16)|(min(255,g)<<8)|min(255,r)}
 function paint(a,b,c,r,g,bv,kind,id){
 let ax=a[0],ay=a[1],bx=b[0],by=b[1],dx=c[0],dy=c[1]
 const area=(bx-ax)*(dy-ay)-(by-ay)*(dx-ax)
 if(abs(area)<.08||kind===2&&id===246&&area>0)return
 let l=max(0,Math.floor(min(ax,bx,dx))),h=min(width-1,Math.ceil(max(ax,bx,dx)))
 let top=max(0,Math.floor(min(ay,by,dy))),bottom=min(height-1,Math.ceil(max(ay,by,dy)))
 if(h<l||bottom<top)return
 let ux=(dy-ay)/area,uy=(ax-dx)/area,vx=(ay-by)/area,vy=(bx-ax)/area
 let col=shade(r,g,bv),p0=a[2],p1=b[2]-p0,p2=c[2]-p0
 let du=b[3]-a[3],dv=c[3]-a[3],eu=b[4]-a[4],ev=c[4]-a[4]
 for(let y=top;y<=bottom;y++){
 let u=(l+.5-ax)*ux+(y+.5-ay)*uy,v=(l+.5-ax)*vx+(y+.5-ay)*vy
 for(let j=y*width+l,last=y*width+h;j<=last;j++,u+=ux,v+=vx){
 if(u<-.000004||v<-.000004||u+v>1.000004)continue
 let z=p0+p1*u+p2*v
 if(z<zmap[j])continue
 if(kind!==2)zmap[j]=z
 if(!kind){pixel[j]=col;continue}
 let s=(a[3]+du*u+dv*v)/z,t=(a[4]+eu*u+ev*v)/z
 if(kind===2){
 let px=(id%8)*256+clamp(Math.floor(-s*255),0,255)
 let py=(id>>3)*64+clamp(Math.floor((1+t)*63),0,63)
 if(id>=144&&id<152){
  px=(id%2)*1024+clamp(Math.floor(-s*1023),0,1023)
  py=1088+((id-144)>>1)*160+clamp(Math.floor((1+t)*159),0,159)
 }
 let colSign=atlas[py*2048+px];if(colSign>>>24>92){zmap[j]=z;pixel[j]=colSign|0xff000000}continue
 }
 let x=abs(s-Math.floor(s)-.5),w=t-Math.floor(t),k=abs(w-.5)
 if((id>=512&&id<768)||x<.304&&k<.30){
 pixel[j]=(x>(id>=512&&id<768?.48:.28)||k>(id>=512&&id<768?.48:.276)||x<.012||abs(w-.635)<.012)&&z>.012?0xffc4d5dc:(w>.58?0xff886f56:0xff735e49)
 }else pixel[j]=(x<.34&&abs(w-.18)<.02)?0xffbfd4db:col
 }
 }
 }
 function point(ar,i){
 let x=ar[i]-sx,y=ar[i+1]-sy,z=ar[i+2]-sz,d=x*rotX-y*rotY
 return [fx*(x*rotY+y*rotX),fx*(d*up-z*cp),d*cp+z*up,ar[i+6],ar[i+7]]
 }
 function project(p){let k=1/p[2];return [cx+p[0]*k,cy+p[1]*k,k,p[3]*k,p[4]*k]}
 function raster(arr,limit,reach){
 for(let i=0;i<limit;i+=27){
 let x=arr[i]-sx,y=arr[i+1]-sy
 if(abs(x)>reach||abs(y)>reach)continue
 let depth=x*rotX-y*rotY
 if(depth<-90||abs(x*rotY+y*rotX)>max(0,depth)*cx/fx+100)continue
 let a=point(arr,i),b=point(arr,i+9),d=point(arr,i+18)
 if(max(a[2],b[2],d[2])<.18)continue
 let kind=(a[3]<0||b[3]<0||d[3]<0)?2:(a[4]>0||b[4]>0||d[4]>0)?1:0
 let fog=clamp((depth-60)*.0028,0,.78)
 let r=arr[i+3]*255*(1-fog)+fog*225,g=arr[i+4]*255*(1-fog)+fog*234,k=arr[i+5]*255*(1-fog)+fog*231
 if(min(a[2],b[2],d[2])>.18){
 paint(project(a),project(b),project(d),r,g,k,kind,arr[i+8]);continue
 }
 let pts=[],tri=[a,b,d]
 for(let j=0;j<3;j++){
 let u=tri[j],v=tri[(j+1)%3]
 if(u[2]>.18)pts.push(project(u))
 if((u[2]>.18)!==(v[2]>.18)){
 let f=(.18-u[2])/(v[2]-u[2])
 pts.push(project(u.map((q,n)=>q+(v[n]-q)*f)))
 }}
 for(let m=1;m<pts.length-1;m++)paint(pts[0],pts[m],pts[m+1],r,g,k,kind,arr[i+8])
 }
 }
 function draw(){
 width=view.width;height=view.height;fx=st.focal*width/st.w;cx=width/2;cy=height/2
 sx=st.x;sy=st.y;sz=st.eye+st.bob
 rotX=sin(st.yaw);rotY=cos(st.yaw);up=sin(st.pitch);cp=cos(st.pitch)
 if(!img||img.width!==width||img.height!==height){
 img=c.createImageData(width,height);pixel=new Uint32Array(img.data.buffer);zmap=new Float32Array(width*height)
 }else zmap.fill(0)
 for(let y=0;y<height;y++){
 let v=(cy-y)/fx,rz=up+v*cp,rd=cp-v*up,idx=y*width
 if(rz>=-.001){
 let row=clamp(Math.floor(511*(1-Math.pow(max(0,rz)/sqrt(1+v*v),.72))),0,511)
 for(let x=0;x<width;x++){
 let angle=st.yaw-pi/2+Math.atan2((x-cx)/fx,rd)
 pixel[idx+x]=sky[row*2048+((1024+Math.floor(angle/PI2*2048))&2047)]
 }
 }else{
 pixel.fill(0xffe6e9de,idx,idx+width)
 }}
 softTerrain(width,height,pixel,zmap,art,1,{x:sx,y:sy,eye:sz,yaw:st.yaw,pitch:st.pitch,focal:fx})
 raster(geometry,facadeEnd,440);raster(painted,painted.length,269);raster(walkFoliage,walkFoliage.length,205)
 if(physics&&physics.dynFloatCount>0)raster(physics.dynVerts,physics.dynFloatCount,420)
 c.putImageData(img,0,0)
 }
 return {draw,dispose(){img=pixel=zmap=null}}
}


let noticeTimer=0,readTarget=null,prevMap=0,lastGPU=null,lastCampusSeq=0,paused=false,pointerLockEnteredAt=0,pointerLockPending=false,smoothLookDelta=0,landscapeRun=0
let drsScale=1.0,drsSmoothMs=16.6,drsBadSec=0,drsGoodSec=0,drsCooldownSec=0,lastWalkDrawAt=0,walkFpsSmooth=60
const controls=$('walkPad'),joyZone=$('walkJoyZone'),thumb=controls.querySelector('.joyKnob'),joyArc=controls.querySelector('.joyArc'),joyStem=controls.querySelector('.joyStem'),joyLockBtn=$('joyAutoLock'),joyLockLabel=$('joyLockLabel')
const _walkGLOpts={alpha:false,antialias:true,depth:true,preserveDrawingBuffer:false,powerPreference:'high-performance'}
const gpu=view.getContext('webgl2',_walkGLOpts)||view.getContext('webgl',_walkGLOpts)
function toast(message,time=2300){
 clearTimeout(noticeTimer);$('walkMessage').textContent=message;$('walkMessage').hidden=false
 noticeTimer=setTimeout(()=>$('walkMessage').hidden=true,time)
}
function resize(){
 st.w=view.clientWidth;st.h=view.clientHeight
 if(!st.w||!st.h)return
 const perfCfg=window.CAMPUS_PERF
 const preset=perfCfg?perfCfg.preset:{walkMaxDpr:1.22,walkMaxPx:1480000,miniDpr:1.5}
 const d=gpu?(perfCfg?perfCfg.computeRenderDpr(st.w,st.h,window.devicePixelRatio||1,preset.walkMaxDpr,preset.walkMaxPx,drsScale):min(window.devicePixelRatio||1,1.25)*drsScale):min(1,1140/st.w)
 const nw=max(320,round(st.w*d)),nh=max(180,round(st.h*d))
 if(view.width!==nw||view.height!==nh){view.width=nw;view.height=nh}
 st.focal=max(st.w*.443,st.h*.77)
 const mDpr=preset.miniDpr||1.5
 const mw=max(140,round(mini.clientWidth*mDpr)),mh=max(96,round(mini.clientHeight*mDpr))
 if(mini.width!==mw||mini.height!==mh){mini.width=mw;mini.height=mh}
 if(physics&&physics.perf)physics.perf.resScale=drsScale
 dirtyFrame=true
}
function mapMarker(c,x,y,s){
 c.save();c.translate(x,y);c.rotate(st.yaw)
 c.beginPath();c.moveTo(0,0);c.arc(0,0,s*4,-pi*.69,-pi*.31);c.lineTo(0,0)
 let f=c.createRadialGradient(0,0,0,0,0,s*4);f.addColorStop(.1,'#be381ca8');f.addColorStop(1,'#be381c05');c.fillStyle=f;c.fill()
 c.shadowColor='#58504766';c.shadowBlur=s*.35;c.beginPath();c.moveTo(0,-s);c.lineTo(s*.67,s*.78);c.lineTo(0,s*.54);c.lineTo(-s*.67,s*.78);c.closePath()
 c.fillStyle='#b2352c';c.strokeStyle='#ffffff';c.lineWidth=s*.19;c.lineJoin='round';c.stroke();c.fill();c.restore()
}
// Walkable cross-section sampled from the same floor as the foot controller.
const profile=$('walkProfile'),profileButton=$('wHeight'),profileCanvas=$('profilePlot')
function toggleProfile(){
 if(!st.on||loading||dial.open)return
 if(tour)tour.restore=false
 setProfile(profile.hidden)
 view.focus({preventScroll:true})
}
function setProfile(visible){
 profile.hidden=!visible
 profileButton.setAttribute('aria-expanded',String(!profile.hidden))
 profileButton.title=(profile.hidden?'展开':'收起')+'前方地形剖面（H）'
 if(!profile.hidden){
  $('walkMessage').hidden=true
 }
 request()
}
profileButton.onclick=toggleProfile
function profileSamples(){
 let s=sin(st.yaw),c=-cos(st.yaw),z=floorZ(st.x,st.y)
 const metres=groundMetres(s,c)
 let samples=[0]
 for(let i=1;i<=160;i++){
  const u=st.x+s*i*.25/metres,v=st.y+c*i*.25/metres
  if(!clear(u,v))break
  const rise=floorZ(u,v)-z
  if(abs(rise-samples.at(-1))>.32)break
  samples.push(rise)
 }
 return {samples,dx:(samples.length-1)*s*.25/metres,dy:(samples.length-1)*c*.25/metres}
}
function drawProfile(track){
 const a=track.samples,n=a.length-1,d=n*.25,k=min(20,n),grade=k>=4?round(400*a[k]/k):0
 let net=a[n],label=d<1?'前方受阻':abs(grade)<2?'平缓':(grade<0?'下坡 ':'上坡 ')+abs(grade)+'%'
 $('walkGrade').textContent=airborne?'离地 '+max(0,feet-floorZ(st.x,st.y)).toFixed(1)+' m':label
 $('walkAhead').textContent=d<1?'当前位置':'前方约 '+round(d)+' m'
 $('walkRise').textContent=d<1?'转身查看':abs(net)<.05?'基本持平':(net<0?'下降 ':'上升 ')+abs(net).toFixed(1)+' m'
 // Start at the foot of the camera, with the current level as the dashed reference.
 const cv=profileCanvas,w=cv.clientWidth,h=cv.clientHeight
 if(!w||!h)return
 if(cv.width!==w*2||cv.height!==h*2){cv.width=w*2;cv.height=h*2}
 const g=cv.getContext('2d')
 g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,w,h)
 const low=min(-.44,...a),high=max(.44,...a),x=i=>4+(w-8)*i/max(4,n),y=z=>4+(h-8)*(high-z)/(high-low)
 g.lineWidth=1;g.setLineDash([3,3]);g.strokeStyle='#e2f2ef61'
 g.beginPath();g.moveTo(2,y(0));g.lineTo(w-2,y(0));g.stroke();g.setLineDash([])
 function line(){g.beginPath();for(let i=0;i<=n;i++)g.lineTo(x(i),y(a[i]))}
 const fill=g.createLinearGradient(0,0,0,h)
 fill.addColorStop(0,'#8de6bd8c');fill.addColorStop(1,'#8de6bd0a')
 line();g.lineTo(x(n),h);g.lineTo(x(0),h);g.closePath();g.fillStyle=fill;g.fill()
 line();g.lineWidth=1.9;g.lineJoin='round';g.strokeStyle='#9ce1c4';g.stroke()
 for(let i of [n,0]){g.beginPath();g.arc(x(i),y(a[i]),i?2.36:3.26,0,PI2);g.fillStyle=i?'#9ce1c4':'#fff';g.fill()}
}
// Trace intersections directly on each of the two rendered terrain triangles.
// The overlay is built once per visited campus, on demand when H is opened.
let profileMap=null
function heightMap(){
 if(profileMap)return profileMap
 const {mesh,cols,rows,datum}=relief
 const canvas=makeDrawing(previewMap.width,previewMap.height),g=canvas.getContext('2d')
 g.drawImage(previewMap,0,0)
 g.scale(2,2)
 g.beginPath()
 for(let [x,y] of campus.outline)g.lineTo(x,y)
 g.closePath();g.clip()
 contourLines(g,ci===2?2:1,.707,'#34574294')
 profileMap=canvas
 return canvas
}
function profileLine(c,w,h,s,{dx,dy}){
 const x=w*.5+dx*s,y=h*.5+dy*s
 if(hypot(dx,dy)<3)return
 c.save()
 c.lineCap='round';c.lineJoin='round'
 for(let [color,t] of [['#f8fff9',8],['#106d5d',4.5]]){
  c.beginPath();c.moveTo(w*.5,h*.5);c.lineTo(x,y);c.lineWidth=t;c.strokeStyle=color;c.stroke()
 }
 c.beginPath();c.arc(x,y,6,0,PI2);c.fillStyle='#106d5d';c.fill();c.strokeStyle='#fff';c.lineWidth=2.6;c.stroke()
 c.restore()
}

// Optional, user-started walks along public paths. Positions are passed
// through advance() and the same height / jump integration as manual input.
const tourOptions=[
 {name:'北门到主教学楼',id:11,speed:4.8,points:()=>[[422,24.7],[422,58],[422,105],[422,115.65]]},
 {name:'跨湖看图书馆',id:9,speed:3.37,points:()=>[[461.75,552.43],...shortBridge.points.slice().reverse(),[405,559.5]]},
 {name:'宣城后山步道',id:5,speed:5.8,points:()=>campus.roads.find(a=>a[0]===3.6).slice(1).reverse()},
 {name:'拱桥到六角亭',id:31,speed:2.18,points:()=>[[607.8,170.9],[597,174],[586.45,177.035]]}
]
let tour=null
const tourBadge=$('walkTour')
function tourRoute(){
 const def=tourOptions[ci],path=def.points(),s=[0],length=[0]
 for(let i=1;i<path.length;i++){
  const u=path[i][0]-path[i-1][0],v=path[i][1]-path[i-1][1]
  s.push(s.at(-1)+hypot(u,v))
  length.push(length.at(-1)+groundMetres(u,v))
 }
 const total=s.at(-1)
 function at(d){
  let k=1
  while(k<path.length-1&&s[k]<d)k++
  const t=clamp((d-s[k-1])/(s[k]-s[k-1]),0,1),[x,y]=path[k-1],[a,b]=path[k]
  return [x+(a-x)*t,y+(b-y)*t,length[k-1]+(length[k]-length[k-1])*t]
 }
 function pose(d){
  let [x,y,m]=at(d),[u,v]=at(d-4.7),[a,b]=at(d+7.2)
  const slope=Math.atan2(floorZ(a,b)-floorZ(u,v),hypot(a-u,b-v))
  let yaw=Math.atan2(a-u,v-b),pitch=0
  if(ci===0)pitch=(10.7+9.2*sin(pi*d/total)-1.6*d/total)*rad
  if(ci===1){
   const center=Math.atan2(391.5-x,y-567)
   yaw+=Math.atan2(sin(center-yaw),cos(center-yaw))*(.54+.39*(d/total)**4)
   pitch=clamp(Math.atan2(14.7,hypot(391.5-x,567-y)),.162,.57)
  }
  if(ci===2)pitch=slope*.68-.037
  if(ci===3)pitch=.107-.092*d/total
  return {x,y,yaw,pitch,m,p:places[def.id]}
 }
 return {path,total,pose,v:0,time:0,still:0,speed:def.speed,length:length.at(-1),name:def.name}
}
function stopTour(message){
 if(!tour)return
 const restore=tour.restore
 tour=null;tourBadge.hidden=true;container.classList.remove('guided')
 if(restore&&!profile.hidden)setProfile(false)
 if(message)toast(message,1650)
 request()
}
function startTour(){
 if(loading||!st.on)return
 stopTour()
 const t=tourRoute(),a=t.pose(0)
 if(!clear(a.x,a.y)){toast('路线起点暂时无法通行');return}
 spawn(a)
 tour=t;tour.last=a;tour.restore=profile.hidden
 $('tourName').textContent=tour.name
 $('tourLeft').textContent='余 '+round(tour.length)+' m'
 $('tourProgress').style.transform='scaleX(0)'
 container.classList.add('guided');tourBadge.hidden=false
 setProfile(true);$('walkMessage').hidden=true
 view.focus({preventScroll:true});request()
}
function pickTour(index){
 if(dial.open)dial.close()
 if(index!==ci){
  exitWalk();loadCampus(index);openWalk(null,null,true)
 }else startTour()
}
function tourStep(dt){
 const t=tour
 if(t.v>=t.total-.0001){stopTour('已走完全程，可以自由漫游');return null}
 t.time+=dt
 const boost=st.fast||keys.has('ShiftLeft')||keys.has('ShiftRight')
 const gain=min(1,.28+t.time*1.35,.41+(t.total-t.v)*.41)
 t.v=min(t.total,t.v+t.speed*gain*dt*(boost?1.86:1))
 const o=t.last,q=t.pose(t.v)
 // Apply the change in road bearing without overriding a user's head turn.
 if(held?.moved)t.free=true
 if(!t.free){
  st.yaw=normalize(st.yaw+Math.atan2(sin(q.yaw-o.yaw),cos(q.yaw-o.yaw)))
  st.pitch=q.pitch
 }
 t.last=q
 if(hypot(st.x-q.x,st.y-q.y)>1.5){stopTour('前方受阻，已切换为自由漫游');return null}
 const label='余 '+Math.max(0,round(t.length-q.m))+' m'
 if($('tourLeft').textContent!==label)$('tourLeft').textContent=label
 $('tourProgress').style.transform='scaleX('+(q.m/t.length)+')'
 return [q.x-st.x,q.y-st.y]
}
function tourLine(g,w,h,s){
 g.save();g.lineJoin='round';g.lineCap='round'
 g.beginPath()
 for(const [x,y] of tour.path)g.lineTo(w/2+(x-st.x)*s,h/2+(y-st.y)*s)
 g.strokeStyle='#fff8ed';g.lineWidth=8;g.stroke()
 g.strokeStyle='#b5482b';g.lineWidth=4.7;g.stroke()
 g.restore()
}
$('tourStop').onclick=()=>{stopTour('已切换为自由漫游');view.focus({preventScroll:true})}

function radar(){
 let c=mini.getContext('2d'),w=mini.width,h=mini.height
 c.fillStyle='#e3eeea';c.fillRect(0,0,w,h)
 const trace=profile.hidden?null:profileSamples()
 let s=trace?min(w/137,h/103)*groundMetres(sin(st.yaw),-cos(st.yaw)):w/254
 c.drawImage(trace?heightMap():previewMap,w/2-st.x*s,h/2-st.y*s,campus.w*s,campus.h*s)
 if(tour)tourLine(c,w,h,s)
 if(trace)profileLine(c,w,h,s,trace)
 mapMarker(c,w*.5,h*.5,w*.062)
 c.fillStyle='#183336cc';c.beginPath();c.arc(w-25,26,18,0,PI2);c.fill()
 c.fillStyle='white';c.font='bold 19px Arial';c.textAlign='center';c.fillText('N',w-25,33)
 let deg=round(normalize(st.yaw)/rad)%360
 $('wDegrees').textContent=deg+'°';$('wDirection').textContent=coords[round(deg/45)%8]
 const altitude='海拔约 '+round(relief.datum+floorZ(st.x,st.y))+' m'
 if($('walkAltitude').textContent!==altitude)$('walkAltitude').textContent=altitude
 if(trace)drawProfile(trace)
 st.near=onCrossing(st.x,st.y)||nearest(st.x,st.y)
 let label=st.near?.name||campus.name
 $('walkNearName').textContent=label+'附近'
}
let lastPickAt=0,lastPickedObj=null,lastRadarAt=0,lastWalkLodAt=0
function refresh(){
 if(!st.on||!engine||loading||paused)return
 const now=performance.now()
 const perfCfg=window.CAMPUS_PERF
 if(window.campusLodCtrl&&places&&places.length){
  const hasDmg=window.campusLodCtrl.hasPendingDamage()
  const lodInterval=hasDmg?(physics&&physics.hasCataclysmFx?140:90):260
  if(now-lastWalkLodAt>=lodInterval){
   lastWalkLodAt=now
   window._inWalkRefresh=true
   try{
    window.campusLodCtrl.update(st.x,st.y,places,terrainZ,perfCfg?perfCfg.tier:'balanced',{overview:false,damagedOnly:true})
    if(window.campusLodCtrl.flushPendingPack)window.campusLodCtrl.flushPendingPack()
   }finally{
    window._inWalkRefresh=false
   }
  }
 }
 // Lock any in-hand held items (Hollow Purple orb, Fuga flaming bow, World Slash sightline) to the EXACT post-move/post-shake camera matrix right before draw!
 if(physics&&gameplay&&(gameplay.charging||gameplay.hasLiveFxPreview())){
  const camAim=getFinalCameraAim()
  if(gameplay.charging)gameplay.updateChargeAim(camAim.eye,camAim.dir,camAim)
  physics.refreshFx(camAim)
 }
 engine.draw()
 const radarMs=perfCfg?perfCfg.preset.radarMs:65
 const pickMs=perfCfg?perfCfg.preset.pickMs:85
 if(now-lastRadarAt>=radarMs){lastRadarAt=now;radar()}
 if(now-lastPickAt<pickMs){dirtyFrame=false;return}
 lastPickAt=now
 let obj=pickHere(st.w/2,st.h/2)
 lastPickedObj=obj
 readTarget=obj
 if(st.selected&&groundTypes.has(st.selected.t)&&hypot(st.x-start.x,st.y-start.y)<6&&cos(st.yaw-start.yaw)>.96&&abs(st.pitch-start.pitch)<.19)readTarget=st.selected
 else if(st.selected&&groundTypes.has(st.selected.t)&&cos(Math.atan2(st.selected.x-st.x,st.y-st.selected.y)-st.yaw)>.94&&hypot(st.x-st.selected.x,st.y-st.selected.y)<max(st.selected.l,st.selected.w)+75&&st.pitch<.2)readTarget=st.selected
 if(!obj?.name&&st.selected&&hypot(st.x-st.selected.x,st.y-st.selected.y)<max(st.selected.l,st.selected.w)*.7+max(85,st.selected.z*1.72)){
 let aim=Math.atan2(st.selected.x-st.x,st.y-st.selected.y)
 if(cos(aim-st.yaw)>(ci===1&&st.selected.name.includes('翡翠科教楼')?.89:.925)&&(!obj||obj.t===st.selected.t))readTarget=st.selected
 }
 if(ci===0&&st.y<45.6&&abs(st.x-422)<17&&cos(st.yaw)<-.91&&st.pitch<.239)readTarget=places[11]
 if(ci===0&&(st.x>257&&st.x<311||st.x>533&&st.x<578)&&abs(st.y-141)<20&&(!readTarget||!readTarget.name)){
  readTarget=places[st.x<422?14:15]
 }
 if(!readTarget?.name){
  const water=onCrossing(st.x,st.y)
  if(water)readTarget=water
 }
 if(!readTarget&&st.near){
 let [u,v]=worldUV(st.near,st.x,st.y)
 if(hypot(max(0,abs(u)-st.near.w/2),max(0,abs(v)-st.near.l/2))<22)readTarget=st.near
 }
 if(readTarget!==st.aim||!readTarget){
 $('walkRead').hidden=!readTarget
 $('walkRead').querySelector('strong').textContent=readTarget?(readTarget.name||anonymousTitle(readTarget)):''
 st.aim=readTarget
 }
 if(destruction)destruction.updateTargetHud(obj)
 dirtyFrame=false
}
function render(time){
 animation=0
 if(!st.on||loading||paused||dial.open||document.hidden)return
 const rawMs=time-last
 let dt=min(.09,max(.001,rawMs/1000));last=time
 if(rawMs>2&&rawMs<200)walkFpsSmooth=walkFpsSmooth*.9+(1000/rawMs)*.1
 let moving=update(dt)
 const perfCfg=window.CAMPUS_PERF
 const cap30=!!(perfCfg&&perfCfg.options.fpsCap30)
 const canDrawNow=!cap30||(time-lastWalkDrawAt>=31.5)||!moving
 if((dirtyFrame||moving||st.bob)&&canDrawNow){
  // CRITICAL: Evaluate DRS & resize BEFORE refresh()! Calling resize() after refresh() clears the WebGL backbuffer to black!
  if(gpu&&moving&&perfCfg&&!cap30){
   const next=perfCfg.stepDrs({scale:drsScale,smoothMs:drsSmoothMs,badSec:drsBadSec,goodSec:drsGoodSec,cooldownSec:drsCooldownSec},rawMs,dt,perfCfg.preset.drsMin,perfCfg.options.autoDrs)
   drsScale=next.scale;drsSmoothMs=next.smoothMs;drsBadSec=next.badSec;drsGoodSec=next.goodSec;drsCooldownSec=next.cooldownSec||0
   if(next.changed)resize()
  }
  lastWalkDrawAt=time
  refresh()
 }
 if((moving||dirtyFrame)&&!animation)animation=requestAnimationFrame(render)
}
function request(){
 if(!st.on||loading||paused)return
 dirtyFrame=true
 if(!animation){last=performance.now()-12;animation=requestAnimationFrame(render)}
}
function resetInputs(){
 keys.clear();held=null;st.bob=0;view.classList.remove('grabbing')
 clearJoystick(true)
 if(gameplay&&gameplay.charging)gameplay.cancelCharge()
 if(document.pointerLockElement===view)document.exitPointerLock()
 view.classList.remove('pointerLocked')
}
function touchDevice(){return matchMedia('(pointer: coarse)').matches}
function setLandscapeFallback(on){
 const use=false
 const changed=container.classList.contains('landscapeFallback')!==use
 container.classList.toggle('landscapeFallback',use)
 document.body.classList.toggle('walkFallback',use)
 if(changed&&joy!==null)clearJoystick(false)
 if(st.on){resize();request()}
}
function requestLandscape(){
 if(!touchDevice())return
 ++landscapeRun
 setLandscapeFallback(false)
}
function lookPoint(x,y){
 if(container.classList.contains('landscapeFallback'))return [y,innerWidth-x]
 const r=view.getBoundingClientRect();return [x-r.left,y-r.top]
}
function turnView(dx,dy,isTouch=false){
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||!st.w)return
 if(container.classList.contains('landscapeFallback'))[dx,dy]=[dy,-dx]
 dx=clamp(dx,-140,140);dy=clamp(dy,-110,110)
 const baseSens=2.75/min(1200,max(440,st.w))
 const sensitivity=isTouch?baseSens*(1+min(.68,hypot(dx,dy)/52)):baseSens
 st.yaw=normalize(st.yaw+dx*sensitivity)
 st.pitch=clamp(st.pitch-dy*sensitivity,-1.22,1.28)
 request()
}
function spawn(where){
 stopTour()
 Object.assign(st,{x:where.x,y:where.y,yaw:where.yaw,pitch:where.pitch,bob:0,step:0,selected:where.p||null})
 landOn(floorZ(st.x,st.y));start={...where};resetInputs();st.aim=null;request()
}
function setWalkLoadStage(msg){
 const el=$('walkLoading')
 if(!el)return
 let txt=el.lastChild
 if(txt&&txt.nodeType===3)txt.nodeValue=msg
 else el.append(document.createTextNode(msg))
}
function nextFrameYield(){
 return new Promise(r=>{let done=false;const go=()=>{if(!done){done=true;r()}};requestAnimationFrame(go);setTimeout(go,48)})
}
async function openWalk(p=null,opening=null,travel=false){
 if(st.on)return
 stop();q.blur();pointers.clear();wrap.style.cursor='grab'
 oldFocus=document.activeElement;st.on=true;loading=true;container.hidden=false;document.body.classList.add('walking');setWalkLoadStage('正在进入校园…');$('walkLoading').hidden=false
 requestLandscape()
 $('walkCampus').textContent=campus.name+(ci===3?' · 旧图':'')
 if(physics&&physics.mapModeActive)physics.toggleMapMode(false)
 for(let el of document.querySelectorAll('body > header,body > main,body > aside:not(#gameModeHud):not(#perfPanel),body > footer,body > #expand,body > #control,body > #topoLegend'))el.inert=true
 const id=++runId
 await nextFrameYield()
 if(!st.on||id!==runId)return
 try{
  if(!engine||lastGPU!==ci||lastCampusSeq!==campusLoadSeq){
   if(engine)engine.dispose();engine=null
   profileMap=null
   setWalkLoadStage('构建步行与碰撞网格…')
   await nextFrameYield()
   if(!st.on||id!==runId)return
   setupSpace()
   setWalkLoadStage('生成天空与地表纹理…')
   await nextFrameYield()
   if(!st.on||id!==runId)return
   textureArt()
   setWalkLoadStage('装配校园草木与路灯…')
   await nextFrameYield()
   if(!st.on||id!==runId)return
   furnishings()
   setWalkLoadStage('初始化三维渲染管线…')
   await nextFrameYield()
   if(!st.on||id!==runId)return
   engine=gpu?walkGL(gpu):walkSoft(view.getContext('2d'))
   lastGPU=ci;lastCampusSeq=campusLoadSeq
  }else{
   if(engine.syncBuildings)engine.syncBuildings(0,facadeEnd)
   restoreAllInWalk();applyDestroyedToWalk()
  }
  if(physics)physics.stopMapLoop()
  resize()
  const site=opening?.point
  if(site){
   const pos=vacant(...site,70)||vacant(...entries[ci].slice(1,3))
   spawn({x:pos[0],y:pos[1],yaw:opening.yaw,pitch:-.052,p:null})
   setProfile(true)
  }else spawn(opening?stopPosition(opening):initial(p))
  if(window.campusLodCtrl&&places&&places.length){
   const tier=window.CAMPUS_PERF?window.CAMPUS_PERF.tier:'balanced'
   window.campusLodCtrl.update(st.x,st.y,places,terrainZ,tier,{overview:false,damagedOnly:true})
   if(window.campusLodCtrl.flushPendingPack)window.campusLodCtrl.flushPendingPack()
   if(engine&&engine.syncInteriors)engine.syncInteriors(window.campusLodCtrl.getPackedInteriors())
  }
  loading=false;refresh()
  $('walkLoading').hidden=true;view.focus({preventScroll:true})
  if(travel)startTour()
  else if(opening&&!site)toast('已到达'+opening[0],1400)
  else if(touchDevice())toast('左侧滑屏移动（上推疾跑），右侧滑动转向，右下角可跳跃',3400)
  else toast('点击画面锁定鼠标 · Esc 释放鼠标，E 阅读建筑历史',3400)
 }catch(e){console.error('无法绘制漫游场景',String(e));exitWalk();let box=panel('校园漫游');storyElement(box,'p','storyLead','当前浏览器没有完成三维场景初始化。刷新后重试，或使用 Chrome、Edge 打开本地文件。');reveal()}
}
function exitWalk(){
 if(!st.on)return
 stopTour()
 if(flying)setFlying(false,false)
 st.on=false;loading=false;runId++;cancelAnimationFrame(animation);animation=0;resetInputs()
 if(physics){if(physics.modeActive)physics.toggleWalkMode(false);physics.hidePlayer();if(physics.hasActiveBodies())physics.wakeLoop()}
 landscapeRun++
 container.classList.remove('landscapeFallback')
 document.body.classList.remove('walkFallback')
 try{screen.orientation?.unlock?.()}catch{}
 if(document.fullscreenElement===document.documentElement){const result=document.exitFullscreen?.();result?.catch?.(()=>{})}
 if(dial.open)dial.close()
 dial.classList.remove('walkDialog');container.hidden=true;document.body.classList.remove('walking');$('walkMessage').hidden=true;clearTimeout(noticeTimer)
 for(let el of document.querySelectorAll('body > header,body > main,body > aside:not(#gameModeHud):not(#perfPanel),body > footer,body > #expand,body > #control,body > #topoLegend'))el.inert=false
 if(oldFocus?.isConnected&&oldFocus!==document.body)oldFocus.focus({preventScroll:true})
 else wrap.focus({preventScroll:true})
 if(typeof syncMapInteriors==='function'&&window.campusLodCtrl&&window.campusLodCtrl.getPackedInteriors){
  syncMapInteriors(window.campusLodCtrl.getPackedInteriors())
 }
 if(typeof syncMapShadowIfDirty==='function')syncMapShadowIfDirty()
 paint()
}
function openPanel(title){
 resetInputs()
 const box=panel(title);dial.classList.remove('storyDlg');dial.classList.add('walkDialog')
 return box
}
function displayInfo(p){
 if(!p||!st.on||loading)return
 let box=openPanel(p.name||anonymousTitle(p)),record=storyOf(p)
 storyElement(box,'p','storyLead',campus.name+'　·　'+(kinds[p.t]||'校园配楼'))
 if(p.desc)storyElement(box,'p','desc',p.desc)
 insertDesign(box,p);let stream=storyElement(box,'section','story')
 storyElement(stream,'h3','storyHead',record?record[1]:'校区沿革')
 if(!record)storyElement(stream,'div','noArchive','暂无这座建筑的独立史料，下面列出校区的历史背景。')
 let ol=storyElement(stream,'ol','storyLine')
 for(let [date,what,key] of record?record[2]:campus.chronicle.campus){
 let li=storyElement(ol,'li','event'),head=storyElement(li,'div','stamp');storyElement(head,'b','year',date)
 let a=storyElement(head,'a','citation','出处 ↗'),source=campus.chronicle.sources[key]
 a.href=source[1];a.title=source[0];a.target='_blank';a.rel='noreferrer noopener'
 storyElement(li,'div','eventText',what)
 }
 button(box,'继续漫游',()=>dial.close(),'wJump')
 reveal()
}
function warp(p){
 if(dial.open)dial.close()
 if(p.i!==ci){
 exitWalk();loadCampus(p.i);openWalk(p);return
 }
 spawn(standNear(p));toast('已到达'+p.name+'附近',1500)
}
function mapDialog(focus=false){
 if(loading||!st.on)return
 let box=openPanel('切换地点')
 const head=storyElement(box,'div','wCampuses')
 const shown=ci
 let pickCampus=shown
 const cs=campuses.map((d,i)=>button(head,d.name.replace('校区',''),()=>{
 pickCampus=i;input.value='';drawList()
 }))
 const routes=storyElement(box,'div','wHighlights');routes.id='walkStops'
 const goRoute=button(box,'',()=>pickTour(pickCampus),'wTourStart')
 goRoute.id='tourStart'
 const mapView=storyElement(box,'canvas','','');mapView.id='wSheetMap'
 const caption=storyElement(box,'div','wMapKey','当前位置　·　点地图可移到附近空地')
 const find=storyElement(box,'label','wFind')
 find.innerHTML=icon('search')+'<input id="walkInput" aria-label="搜索漫游地点" placeholder="搜索校区、建筑或景观" autocomplete="off">'
 const input=find.querySelector('input')
 const list=storyElement(box,'div','');list.id='walkResults'
 function drawList(){
 let keyword=input.value.trim()
 cs.forEach((b,i)=>setOn(b,pickCampus===i))
 routes.hidden=!!keyword
 goRoute.hidden=!!keyword
 goRoute.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2.3"/><circle cx="18" cy="6" r="2.3"/><path d="M8.3 18H16a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h7.7"/></svg><b>'+escapeHtml(tourOptions[pickCampus].name)+'</b><span>沿路走</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l7 5-7 5z"/></svg>'
 routes.replaceChildren()
 for(const item of stops[pickCampus])button(routes,icon('pin')+escapeHtml(item[0]),()=>visitStop(pickCampus,item))
 mapView.hidden=caption.hidden=!!keyword||pickCampus!==ci
 list.classList.toggle('long',mapView.hidden)
 let data=keyword?findMatches(keyword):db[pickCampus].filter(p=>p.name).sort((a,b)=>b.pri-a.pri)
 list.replaceChildren();list.scrollTop=0
 if(keyword)for(let index=0;index<4;index++)for(let item of stops[index]){
 const k=keyword.replace(/校区|\s/g,''),label=campuses[index].name.replace('校区','')+item[0]
 if(k.length>=2&&(item[0]===k||label===k||item[0].includes(k)&&!data.some(p=>p.name===k)))button(list,icon('pin')+'<span>'+escapeHtml(item[0])+'</span><small>'+escapeHtml(campuses[index].name)+'</small>'+icon('next'),()=>visitStop(index,item),'row')
 }
 for(let p of data)button(list,glyph(p)+'<span>'+escapeHtml(p.name)+'</span><small>'+escapeHtml(keyword?campuses[p.i].name:kinds[p.t])+'</small>'+icon('next'),()=>warp(p),'row')
 if(!list.childElementCount)storyElement(list,'p','empty','没有找到这个地点，可以换个关键词。')
 
 if(!mapView.hidden)drawSheet()
 }
 function drawSheet(){
 let W=mapView.clientWidth*2,H=mapView.clientHeight*2
 if(!W)return
 mapView.width=W;mapView.height=H
 let c=mapView.getContext('2d'),s=min((W-22)/campus.w,(H-22)/campus.h)
 let a=(W-campus.w*s)/2,b=(H-campus.h*s)/2
 c.drawImage(previewMap,a,b,campus.w*s,campus.h*s)
 c.font='bold 21px Microsoft YaHei, sans-serif';c.textBaseline='middle';c.textAlign='center';c.lineWidth=6;c.lineJoin='round'
 let boxes=[]
 for(let p of places.filter(p=>p.name&&p.pri>7).sort((a,b)=>b.pri-a.pri)){
 let x=a+p.x*s,y=b+p.y*s,t=c.measureText(p.name).width
 if(y<14||y>H-14||x<t/2||x>W-t/2||boxes.some(([u,v,r])=>abs(u-x)<(r+t)/2+12&&abs(v-y)<35))continue
 c.strokeStyle='#ffffffdf';c.strokeText(p.name,x,y);c.fillStyle='#243e43';c.fillText(p.name,x,y);boxes.push([x,y,t])
 }
 mapMarker(c,a+st.x*s,b+st.y*s,23)
 mapView.onclick=e=>{
 let rect=mapView.getBoundingClientRect(),x=((e.clientX-rect.left)*W/rect.width-a)/s,y=((e.clientY-rect.top)*H/rect.height-b)/s
 let found=vacant(x,y,34)
 if(!found){caption.textContent='这里离校区较远，请点校园内的道路或建筑。';return}
 let p=nearest(x,y),[u,v]=worldUV(p,x,y)
 const onBuilding=p&&abs(u)<=p.w*.5&&abs(v)<=p.l*.5&&!groundTypes.has(p.t)
 let pos
 if(onBuilding&&destruction&&destruction.isDestroyed(p)){
  const pt=safe(p.x,p.y,.35)?[p.x,p.y]:found
  pos={x:pt[0],y:pt[1],yaw:st.yaw,pitch:.03,p:null}
 }else{
  pos=onBuilding?standNear(p):{x:found[0],y:found[1],yaw:st.yaw,pitch:.03,p:null}
 }
 dial.close();spawn(pos);toast('已切换位置',1300)
 }
 }
 input.oninput=drawList;input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)list.querySelector('button')?.click()}
 reveal();drawList()
 if(focus&&st.w>800)input.focus()
}
function instructions(){
 const box=openPanel('第一人称漫游')
 const items=storyElement(box,'div','wOps')
 for(let [a,b] of [['移动','按 W / S 前进或后退，A / D 左右平移。手机横屏后用左下角摇杆移动。'],['转头','电脑点击画面锁定鼠标，移动鼠标转头，Esc 释放。手机从右侧画面滑动转向。按左右方向键也能转身。'],['快走','按住 Shift，或点右下角「快走」切换速度。'],['看历史','朝向建筑按 E 或点击下方「读历史」按钮。点「继续漫游」回到原地。'],['换地点','按 M 或点击小地图选落脚点，也能搜索其他校区的建筑。'],['回到起点','按 Home 或点右下角的定位按钮。'],['退出','按 Esc 或点左上角「返回地图」。']]){
 storyElement(items,'b','',a);storyElement(items,'span','',b)
 if(a==='快走'){
  storyElement(items,'b','','跳跃与飞行');storyElement(items,'span','','单按空格键或点右下角「跳跃」起跳；双击空格或双击「跳跃」进入飞行模式，按住空格/「上升」爬升、按住 Shift/「下降」降落、按住 Ctrl 加速飞行，空中再次双击即可自由坠落。')
  storyElement(items,'b','','沿路走');storyElement(items,'span','','按 G，或在「切换地点」中选择校区并点「沿路走」。红线是路线，绿线是眼前的地形剖面。途中能转头、跳跃或快走。推摇杆、按方向键或点「停止」可接手。')
  storyElement(items,'b','','看地形');storyElement(items,'span','','点击顶部海拔，或按 H，查看前方约 40 米内的地形。小地图绿线是剖面对应的路段，遇到障碍物会截短。坡度按前方最多 5 米估算。起跳时显示离地高度。')
  storyElement(items,'b','','原著术式拆迁 v4.0');storyElement(items,'span','','按 B 或点击右上角「术式拆迁」进入自由沙盒 / 精准定向 / 60 秒狂潮三选一（支持声音开关与全模式实时计分）。左三为五条悟术式（苍·赫·茈），右三为两面宿傩术式（世界斩·灶开·伏魔御厨子），带 PvZ 卡牌冷却与台词咏唱保护。电脑端只需 WASD、左键、右键、滚轮、空格、X 即可畅玩；手机端左下摇杆移动、底部切术式、按住右下圆形术式键蓄力并滑动瞄准、双击「跳跃」用「上升/下降」飞行。')
 }
 }
 storyElement(box,'p','','海拔显示脚下地面的估算高度，跳起时不计腾空高度。小地图等高线间隔约 '+(ci===2?2:1)+' 米。距离按各校区的地理参照估算，湖岸、桥面和平台按校园图调整。地形和建筑仅用于漫游示意。')
 appendTerrainSources(box)
 button(box,'继续漫游',()=>dial.close(),'wJump');reveal()
}
function setFast(){if(flying)return;st.fast=!st.fast;setOn('walkRun',st.fast);$('walkRun').querySelector('span').textContent=st.fast?'快走中':'快走';view.focus({preventScroll:true})}
function resetPos(){if(!loading&&start){spawn(start);toast('回到出发点',1400);view.focus({preventScroll:true})}}
$('walkExit').onclick=exitWalk;$('walkDest').onclick=()=>mapDialog(true);$('walkRadar').onclick=()=>mapDialog(false)
$('walkRead').onclick=()=>displayInfo(readTarget)
$('walkHelp').onclick=instructions;$('walkReset').onclick=resetPos
const runButton=$('walkRun')
runButton.oncontextmenu=e=>e.preventDefault()
runButton.onpointerdown=e=>{
 if(e.button!==0)return
 if(flying){e.preventDefault();try{runButton.setPointerCapture(e.pointerId)}catch{}keys.add('ShiftLeft');request()}
}
runButton.onpointerup=runButton.onpointercancel=runButton.onlostpointercapture=()=>{keys.delete('ShiftLeft')}
runButton.onclick=()=>{if(!flying)setFast()}
const jumpButton=$('walkJump')
jumpButton.oncontextmenu=e=>e.preventDefault()
jumpButton.onpointerdown=e=>{
 if(e.button!==0)return
 e.preventDefault()
 try{jumpButton.setPointerCapture(e.pointerId)}catch{}
 view.focus({preventScroll:true});keys.add('Space');handleSpaceTap()
}
jumpButton.onpointerup=jumpButton.onpointercancel=jumpButton.onlostpointercapture=()=>{keys.delete('Space')}
jumpButton.onclick=e=>{if(e.detail===0)handleSpaceTap()}
$('enterWalk').onclick=()=>openWalk(selected)
dial.addEventListener('close',()=>{dial.classList.remove('walkDialog');if(st.on){view.focus({preventScroll:true});request()}})
view.oncontextmenu=e=>e.preventDefault()
view.onpointerdown=e=>{
 if(document.pointerLockElement===view){
  if(physics&&physics.modeActive&&gameplay){
   const camAim=getFinalCameraAim(),origin=camAim.eye,dir=camAim.dir
   if(e.button===0){
    if(gameplay.isHoldTool(physics.currentTool))gameplay.beginCharge(origin,dir,camAim)
    else gameplay.fireWalkPrimary(origin,dir)
    request()
   }else if(e.button===2){
    gameplay.fireWalkSecondary(origin,dir)
    request()
   }
  }
  return
 }
 if(loading||held||e.pointerId===joy||e.button>0&&e.button!==2)return
 view.focus({preventScroll:true})
 if(e.pointerType==='mouse'&&e.button===0&&!touchDevice()&&view.requestPointerLock){
  // Request raw unadjusted mouse input (prevents Windows DPI cursor-warp jumps) without triggering held-drag race!
  pointerLockPending=true
  setTimeout(()=>{pointerLockPending=false},280)
  try{
   const result=view.requestPointerLock({unadjustedMovement:true})
   if(result?.catch)result.catch(()=>{
    try{const r2=view.requestPointerLock();if(r2?.catch)r2.catch(()=>{pointerLockPending=false})}catch{pointerLockPending=false}
   })
  }catch{
   try{const r2=view.requestPointerLock();if(r2?.catch)r2.catch(()=>{pointerLockPending=false})}catch{pointerLockPending=false}
  }
  return
 }
 try{view.setPointerCapture(e.pointerId)}catch{}
 held={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false,button:e.button,touch:e.pointerType!=='mouse'}
 view.classList.add('grabbing')
}
let lastWheelSwitchAt=0
function handleWalkWheel(e){
 if(!st.on||dial.open||!physics||!physics.modeActive||!gameplay)return
 if(document.pointerLockElement!==view&&e.target?.closest?.('#walkPhysTools,#walkKeybinds'))return
 e.preventDefault()
 const now=performance.now()
 if(now-lastWheelSwitchAt<90||abs(e.deltaY)<4)return
 lastWheelSwitchAt=now
 const t=physics.cycleTool(e.deltaY>0?1:-1)
 const meta=gameplay.TOOL_META[t]
 if(meta)toast(`${meta.key}/6 ${meta.name} · ${meta.tip}`,1700)
 request()
}
container.addEventListener('wheel',handleWalkWheel,{passive:false})
const kbPanel=$('walkKeybinds'),kbToggleBtn=$('kbToggle')
function setKeybindsCollapsed(col){
 if(!kbPanel||!kbToggleBtn)return
 kbPanel.classList.toggle('collapsed',!!col)
 kbToggleBtn.textContent=col?'按键':'收起'
}
if(kbToggleBtn){
 kbToggleBtn.onclick=()=>setKeybindsCollapsed(!kbPanel.classList.contains('collapsed'))
 if(innerWidth<=900||touchDevice())setKeybindsCollapsed(true)
}
view.onpointermove=e=>{
 if(document.pointerLockElement===view||pointerLockPending){held=null;view.classList.remove('grabbing');return}
 if(held?.id!==e.pointerId)return
 let x=e.clientX,y=e.clientY
 if(!held.moved&&hypot(x-held.startX,y-held.startY)<4)return
 const dx=x-held.x,dy=y-held.y
 held.x=x;held.y=y;held.moved=true
 // Reject impossible single-frame pointer teleport jumps
 if(abs(dx)>180||abs(dy)>180)return
 turnView(dx,dy,held.touch)
}
view.onpointerup=e=>{
 if(document.pointerLockElement===view&&e.button===0&&gameplay&&gameplay.charging){
  const origin=[st.x,st.y,st.eye+st.bob],dir=faceRay(st.w*.5,st.h*.5)
  gameplay.releaseCharge(origin,dir);request();return
 }
 if(held?.id!==e.pointerId)return
 let click=!held.moved&&held.button===0;held=null;view.classList.remove('grabbing')
 if(click&&physics&&physics.modeActive&&gameplay){
  const origin=[st.x,st.y,st.eye+st.bob],dir=faceRay(...lookPoint(e.clientX,e.clientY))
  gameplay.fireWalkPrimary(origin,dir);request()
 }
}
// Mobile / Touch Ergonomic Fire + Hold-to-Charge + Thumb Drag-to-Aim Button!
const touchFireBtn=$('walkTouchFire')
if(touchFireBtn){
 let firePtr=null
 touchFireBtn.oncontextmenu=e=>e.preventDefault()
 touchFireBtn.onpointerdown=e=>{
  if(!st.on||!physics||!gameplay)return
  e.preventDefault();e.stopPropagation();try{touchFireBtn.setPointerCapture(e.pointerId)}catch{}
  if(!physics.modeActive)physics.toggleWalkMode(true)
  firePtr={id:e.pointerId,x:e.clientX,y:e.clientY}
  const camAim=getFinalCameraAim(),origin=camAim.eye,dir=camAim.dir
  if(gameplay.isHoldTool(physics.currentTool)){
   if(gameplay.beginCharge(origin,dir,camAim))touchFireBtn.classList.add('charging')
  }else{
   gameplay.fireWalkPrimary(origin,dir)
  }
  request()
 }
 touchFireBtn.onpointermove=e=>{
  if(!firePtr||firePtr.id!==e.pointerId)return
  const dx=e.clientX-firePtr.x,dy=e.clientY-firePtr.y
  firePtr.x=e.clientX;firePtr.y=e.clientY
  if(abs(dx)>180||abs(dy)>180)return
  if(dx||dy)turnView(dx,dy,e.pointerType!=='mouse')
 }
 touchFireBtn.onpointerup=touchFireBtn.onpointercancel=touchFireBtn.onlostpointercapture=e=>{
  if(firePtr&&firePtr.id===e.pointerId)firePtr=null
  touchFireBtn.classList.remove('charging')
  if(!gameplay||!gameplay.charging)return
  e.preventDefault()
  const origin=[st.x,st.y,st.eye+st.bob],dir=faceRay(st.w*.5,st.h*.5)
  gameplay.releaseCharge(origin,dir);request()
 }
}
controls.oncontextmenu=e=>e.preventDefault()
view.onpointercancel=view.onlostpointercapture=e=>{if(held?.id===e.pointerId){held=null;view.classList.remove('grabbing')}}
let lastLookAt=0
document.addEventListener('mousemove',e=>{
 if(document.pointerLockElement!==view||!st.on||dial.open)return
 const now=performance.now()
 // Ignore initial 90ms settle window right after pointer lock engages (Chromium center-warp artifact!)
 if(now-pointerLockEnteredAt<90)return
 const dx=e.movementX,dy=e.movementY
 if(!Number.isFinite(dx)||!Number.isFinite(dy))return
 if(now-lastLookAt>180)smoothLookDelta=0
 lastLookAt=now
 const mag=hypot(dx,dy)
 // Reject Windows/Chromium Pointer Lock cursor-recenter glitch spikes (sudden +/-200..1500px warps!)
 if(abs(dx)>200||abs(dy)>160)return
 if(mag>145&&smoothLookDelta<12){smoothLookDelta=24;return}
 smoothLookDelta=smoothLookDelta*.72+mag*.28
 turnView(dx,dy)
})
document.addEventListener('pointerlockchange',()=>{
 const locked=document.pointerLockElement===view
 pointerLockPending=false
 smoothLookDelta=0
 view.classList.toggle('pointerLocked',locked)
 if(locked){pointerLockEnteredAt=performance.now();held=null;view.classList.remove('grabbing');toast('鼠标已锁定 · Esc 释放鼠标',2400)}
 else{if(gameplay&&gameplay.charging)gameplay.releaseCharge([st.x,st.y,st.eye+st.bob],faceRay(st.w*.5,st.h*.5));held=null;view.classList.remove('grabbing');if(st.on)request()}
})
document.addEventListener('pointerlockerror',()=>{pointerLockPending=false;toast('鼠标锁定不可用，可按住画面拖动转头')})
function haptic(ms){try{if(navigator.vibrate)navigator.vibrate(ms)}catch{}}
let joyAnchorX=0,joyAnchorY=0,joyRestX=0,joyRestY=0,joyStartLocalX=0,joyStartLocalY=0,joyStartAt=0,joyMoved=false,joyFromPad=false,joyLockArmed=false
function clientToWalkLocal(cx,cy){
 if(container.classList.contains('landscapeFallback'))return [cy,innerWidth-cx]
 const r=container.getBoundingClientRect()
 return [cx-r.left,cy-r.top]
}
function joyPadMetrics(){
 const w=controls.offsetWidth||118,h=controls.offsetHeight||118
 return {w,h,half:w*.5,maxR:w*.44,restX:controls.offsetLeft+w*.5,restY:controls.offsetTop+h*.5}
}
function clampJoyAnchor(ax,ay,half){
 const walkW=container.clientWidth||innerWidth,walkH=container.clientHeight||innerHeight
 const physPortrait=document.body.classList.contains('walkPhysOn')&&!container.classList.contains('landscapeFallback')&&walkW<=640
 const minX=half+8,maxX=max(minX,walkW*.47-half*.35)
 const minY=max(half+94,walkH*.28),maxY=max(minY,walkH-half-(physPortrait?60:12))
 return [clamp(ax,minX,maxX),clamp(ay,minY,maxY)]
}
function setJoyVisual(ox,oy,kx,ky,mag){
 controls.style.transform=(abs(ox)>.5||abs(oy)>.5)?`translate3d(${ox.toFixed(1)}px,${oy.toFixed(1)}px,0)`:''
 thumb.style.transform=(abs(kx)>.3||abs(ky)>.3)?`translate3d(${kx.toFixed(1)}px,${ky.toFixed(1)}px,0)`:''
 if(mag>.04){
  const radA=Math.atan2(ky,kx)
  if(joyArc)joyArc.style.setProperty('--joy-ang',(radA*180/pi+90).toFixed(1)+'deg')
  if(joyStem)joyStem.style.transform=`rotate(${radA.toFixed(3)}rad) scaleX(${max(0,hypot(kx,ky)-10).toFixed(1)})`
 }else{
  if(joyStem)joyStem.style.transform='scaleX(0)'
 }
}
function clearJoystick(hard=false){
 joy=null;joyX=joyY=0;joySprint=false;joyLockArmed=false;joyMoved=false
 if(hard){joyAutoRun=false;joySmoothX=joySmoothY=0}
 controls.classList.remove('dragging','active','sprinting','showLock','lockArmed')
 controls.classList.toggle('autoRunning',joyAutoRun)
 if(joyAutoRun){
  const m=joyPadMetrics()
  setJoyVisual(0,0,0,-m.maxR*.72,1)
  if(joyLockLabel)joyLockLabel.textContent='自动奔跑 ×'
 }else{
  setJoyVisual(0,0,0,0,0)
  if(joyLockLabel)joyLockLabel.textContent='上推锁定'
 }
}
function applyJoystickAt(lx,ly){
 const m=joyPadMetrics(),maxR=m.maxR
 let dx=lx-joyAnchorX,dy=ly-joyAnchorY
 let rawDist=hypot(dx,dy)
 // Elastic floating follow when thumb slides well past rim (except straight up into auto-run lock dock)
 const aimingLock=dy<-maxR*1.12&&abs(dx)<maxR*.75
 if(!aimingLock&&rawDist>maxR*1.28){
  const pull=rawDist-maxR*1.28
  const [nx,ny]=clampJoyAnchor(joyAnchorX+(dx/rawDist)*pull,joyAnchorY+(dy/rawDist)*pull,m.half)
  joyAnchorX=nx;joyAnchorY=ny
  dx=lx-joyAnchorX;dy=ly-joyAnchorY;rawDist=hypot(dx,dy)
 }
 const rawNorm=rawDist/maxR
 const dz=.09
 let outMag=0
 if(rawNorm>dz){
  const t=clamp((rawNorm-dz)/(1-dz),0,1)
  outMag=t*(.38+.62*t)
 }
 const inv=rawDist>1e-4?1/rawDist:0
 joyX=outMag*dx*inv;joyY=outMag*dy*inv
 const clampedDist=min(rawDist,maxR)
 const kx=clampedDist*dx*inv,ky=clampedDist*dy*inv
 const nextSprint=rawNorm>=.88&&dy<-rawDist*.35
 if(nextSprint&&!joySprint)haptic(8)
 joySprint=nextSprint
 const showLock=rawNorm>=.58&&dy<-rawDist*.55
 const nextArmed=rawDist>=maxR*1.16&&dy<-rawDist*.72
 if(nextArmed&&!joyLockArmed)haptic(14)
 joyLockArmed=nextArmed
 controls.classList.toggle('active',outMag>.01)
 controls.classList.toggle('sprinting',joySprint||joyLockArmed)
 controls.classList.toggle('showLock',showLock||joyLockArmed)
 controls.classList.toggle('lockArmed',joyLockArmed)
 if(joyLockLabel)joyLockLabel.textContent=joyLockArmed?'松手锁定':'上推锁定'
 setJoyVisual(joyAnchorX-joyRestX,joyAnchorY-joyRestY,kx,ky,outMag)
 request()
}
function beginJoy(e,fromPad){
 if(loading||joy!==null)return
 if(e.pointerType==='mouse'&&e.button!==0)return
 if(e.target===joyLockBtn||e.target?.closest?.('#joyAutoLock'))return
 e.preventDefault();e.stopPropagation()
 try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}
 if(joyAutoRun){joyAutoRun=false;controls.classList.remove('autoRunning')}
 const [lx,ly]=clientToWalkLocal(e.clientX,e.clientY)
 const m=joyPadMetrics()
 joyRestX=m.restX;joyRestY=m.restY
 joy=e.pointerId;joyFromPad=fromPad;joyMoved=false;joyLockArmed=false
 joyStartLocalX=lx;joyStartLocalY=ly;joyStartAt=performance.now()
 if(fromPad){
  joyAnchorX=joyRestX;joyAnchorY=joyRestY
 }else{
  const [ax,ay]=clampJoyAnchor(lx,ly,m.half)
  joyAnchorX=ax;joyAnchorY=ay
 }
 controls.classList.add('dragging')
 applyJoystickAt(lx,ly)
}
function moveJoy(e){
 if(joy!==e.pointerId)return
 e.preventDefault()
 const [lx,ly]=clientToWalkLocal(e.clientX,e.clientY)
 if(!joyMoved&&hypot(lx-joyStartLocalX,ly-joyStartLocalY)>8)joyMoved=true
 applyJoystickAt(lx,ly)
}
function endJoy(e){
 if(joy!==e.pointerId)return
 const lockNow=joyLockArmed&&e.type==='pointerup'
 if(lockNow){
  joyAutoRun=true
  haptic(18)
  clearJoystick(false)
  request()
  return
 }
 clearJoystick(false)
 request()
}
controls.onpointerdown=e=>beginJoy(e,true)
controls.onpointermove=moveJoy
controls.onpointerup=controls.onlostpointercapture=controls.onpointercancel=endJoy
if(joyZone){
 joyZone.oncontextmenu=e=>e.preventDefault()
 joyZone.onpointerdown=e=>beginJoy(e,false)
 joyZone.onpointermove=moveJoy
 joyZone.onpointerup=joyZone.onlostpointercapture=joyZone.onpointercancel=endJoy
}
if(joyLockBtn){
 joyLockBtn.onpointerdown=e=>{e.stopPropagation()}
 joyLockBtn.onclick=e=>{
  e.stopPropagation()
  if(joyAutoRun){clearJoystick(true);request()}
 }
}
const keysMove=new Set(['KeyW','KeyA','KeyD','KeyS','ArrowLeft','ArrowRight','ArrowDown','ArrowUp','ShiftLeft','ShiftRight','ControlLeft','ControlRight'])
document.addEventListener('keydown',e=>{
 if($('modeSelectModal')&&!$('modeSelectModal').hidden){
  if(e.key==='Escape'){e.preventDefault();closeModePicker()}
  return
 }
 if(!st.on||dial.open||e.metaKey||e.altKey||e.isComposing)return
 const ctrlFlightMove=flying&&e.ctrlKey&&(keysMove.has(e.code)||e.code==='Space'||e.key===' ')
 if(e.ctrlKey&&e.code!=='ControlLeft'&&e.code!=='ControlRight'&&!ctrlFlightMove)return
 if(e.key==='Escape'){
  e.preventDefault()
  if($('perfPanel')&&!$('perfPanel').hidden){closePerfPanel();return}
  if(document.pointerLockElement===view){document.exitPointerLock();return}
  exitWalk();return
 }
 if(loading)return
 if(e.code==='Space'||e.key===' '){
 if((e.target?.tagName==='BUTTON'||e.target?.tagName==='INPUT')&&e.target!==jumpButton)return
 e.preventDefault()
 keys.add('Space')
 if(!e.repeat)handleSpaceTap()
 request();return
 }
 if(keysMove.has(e.code)){
 e.preventDefault();keys.add(e.code);request();return
 }
 if(e.repeat)return
 if(e.code==='KeyB'){
  e.preventDefault()
  if(physics&&gameplay){
   if(physics.modeActive){physics.toggleWalkMode(false);toast('已切换回漫游浏览模式',2000);if(destruction)destruction.updateTargetHud(null);request()}
   else openModePicker('walk')
  }else{
   toast('首次进入正在按需加载物理与音效引擎…',2600)
   ensurePhysicsStack().then(()=>{if(st.on)openModePicker('walk')},err=>toast(err instanceof Error?err.message:'物理引擎加载失败',2600))
  }
  return
 }
 const walkTools={'1':'singularity','2':'c4','3':'cannon','4':'laser','5':'meteor','6':'domino'}
 if(walkTools[e.key]&&(!physics||!gameplay)){
  e.preventDefault()
  const t=walkTools[e.key]
  toast('正在按需加载术式物理引擎…',2400)
  ensurePhysicsStack().then(()=>{
   if(!st.on||!physics||!gameplay)return
   physics.setTool(t);if(!physics.modeActive)physics.toggleWalkMode(true)
   const meta=gameplay.TOOL_META[t]
   toast(`${meta.name} · ${meta.tip}`,2000);request()
  },err=>toast(err instanceof Error?err.message:'物理引擎加载失败',2600))
  return
 }
 if(e.code==='F3'){
  e.preventDefault()
  if(typeof togglePerfHud==='function')togglePerfHud()
  return
 }
 if(physics&&gameplay){
  if(e.code==='KeyK'){e.preventDefault();if(kbPanel&&!kbPanel.hidden)setKeybindsCollapsed(!kbPanel.classList.contains('collapsed'));return}
  if(e.code==='KeyQ'){e.preventDefault();if(!physics.modeActive)physics.toggleWalkMode(true);const camAim=getFinalCameraAim();if(gameplay.isHoldTool(physics.currentTool))gameplay.beginCharge(camAim.eye,camAim.dir,camAim);else gameplay.fireWalkPrimary(camAim.eye,camAim.dir);request();return}
  if(e.code==='KeyV'){e.preventDefault();const origin=[st.x,st.y,st.eye+st.bob],dir=faceRay(st.w*.5,st.h*.5);gameplay.fireWalkSecondary(origin,dir);request();return}
  if(e.code==='KeyZ'){e.preventDefault();gameplay.cycleLaserAngle(1);request();return}
  // [Reserved: Unlimited Void temporarily hidden — gameplay.toggleBulletTime() preserved]
  // if(e.code==='KeyT'){e.preventDefault();gameplay.toggleBulletTime();request();return}
  if(e.code==='KeyC'){e.preventDefault();const dir=faceRay(st.w*.5,st.h*.5),fl=hypot(dir[0],dir[1])||1;gameplay.spawnCratePyramid(st.x+(dir[0]/fl)*7,st.y+(dir[1]/fl)*7);request();return}
  if(e.code==='KeyX'){if(!physics.modeActive)return;e.preventDefault();if(destruction)destruction.rebuildAll();gameplay.onRebuild();return}
  if(walkTools[e.key]){
   const t=walkTools[e.key]
   physics.setTool(t);if(!physics.modeActive)physics.toggleWalkMode(true)
   const meta=gameplay.TOOL_META[t]
   toast(`${meta.name} · ${meta.tip}`,2000);request();return
  }
 }
 if(e.code==='KeyM'||e.key==='/'){e.preventDefault();mapDialog(e.key==='/')}
 else if(e.code==='KeyG'){e.preventDefault();if(tour)stopTour('已切换为自由漫游');else startTour()}
 else if(e.code==='KeyH'){e.preventDefault();toggleProfile()}
 else if(e.code==='KeyE')displayInfo(readTarget)
 else if(e.key==='Home'){e.preventDefault();resetPos()}
 else if(e.key==='?')instructions()
})
document.addEventListener('keyup',e=>{
 if(e.code==='KeyQ'&&st.on&&gameplay&&gameplay.charging){
  const origin=[st.x,st.y,st.eye+st.bob],dir=faceRay(st.w*.5,st.h*.5)
  gameplay.releaseCharge(origin,dir);request()
 }
 if(keys.delete(e.code))request()
})
window.addEventListener('resize',()=>{if(st.on){resize();if(engine&&!loading&&!paused)refresh();else request()}})
screen.orientation?.addEventListener?.('change',()=>{if(st.on){resize();if(engine&&!loading&&!paused)refresh();else request()}})
window.addEventListener('blur',()=>{if(st.on)resetInputs()})
document.addEventListener('visibilitychange',()=>{if(st.on){resetInputs();if(!document.hidden)request()}})
view.addEventListener('webglcontextlost',e=>{e.preventDefault();paused=true;resetInputs();if(st.on)toast('正在恢复漫游画面…')})
view.addEventListener('webglcontextrestored',()=>{
 paused=false;engine=null;lastGPU=null
 if(st.on){
  engine=walkGL(gpu);lastGPU=ci;lastCampusSeq=campusLoadSeq
  if(destruction&&typeof rebuildAllShadows==='function')rebuildAllShadows()
  request()
 }
})
walkBridge.active=()=>st.on
walkBridge.request=request
walkBridge.resize=()=>{if(st.on){resize();if(engine&&!loading&&!paused)refresh();else request()}}
walkBridge.toast=toast
walkBridge.plantRed=()=>{if(st.on&&physics&&gameplay){gameplay.fireWalkSecondary([st.x,st.y,st.eye+st.bob],faceRay(st.w*.5,st.h*.5));request()}}
walkBridge.syncBuildings=(s,e)=>{if(engine&&engine.syncBuildings)engine.syncBuildings(s,e)}
walkBridge.updateShadowRect=(x,y,w,h,buf)=>{if(engine&&engine.updateShadowRect)engine.updateShadowRect(x,y,w,h,buf)}
walkBridge.updateShadowFull=(buf)=>{if(engine&&engine.updateShadowFull)engine.updateShadowFull(buf)}
walkBridge.destroyPropsInArea=destroyPropsInArea
walkBridge.getPos=()=>[st.x,st.y,feet]
walkBridge.raycast=(o,d)=>{
 const hit=surfaceHit(o[0],o[1],o[2],d[0],d[1],d[2],420)
 const td=hitTerrain(o[0],o[1],o[2],d[0],d[1],d[2],hit?hit.d:420)
 const dist=td!=null&&(!hit||td<hit.d)?td:(hit?hit.d:null)
 return dist!=null?[o[0]+d[0]*dist,o[1]+d[1]*dist,o[2]+d[2]*dist]:null
}
walkBridge.raycastSurface=(o,d,maxD=280)=>{
 const hit=surfaceHit(o[0],o[1],o[2],d[0],d[1],d[2],maxD)
 if(!hit)return null
 const td=hitTerrain(o[0],o[1],o[2],d[0],d[1],d[2],hit.d)
 if(td!=null&&td<hit.d-.05)return null
 return {place:hit.p,dist:hit.d,point:[o[0]+d[0]*hit.d,o[1]+d[1]*hit.d,o[2]+d[2]*hit.d]}
}
walkBridge.onCellsCleared=(place,cells)=>{clearCellsFromWalk(place,cells);request()}
walkBridge.onDestroyed=(place,rec)=>{clearBuildingFromWalk(rec);request()}
walkBridge.onRebuilt=()=>{restoreAllInWalk();request()}
walkBridge.getPerfStats=()=>({fps:round(walkFpsSmooth),width:view.width,height:view.height,drs:round(drsScale*100)})
walkBridge.resetDrs=()=>{drsScale=1.0;drsBadSec=0;drsGoodSec=0;drsCooldownSec=0}
walkBridge.warmPhysicsRenderer=()=>{if(st.on&&engine&&engine.warmPhysicsRenderer)engine.warmPhysicsRenderer()}
if(window.campusLodCtrl&&typeof window.campusLodCtrl.setOnInteriorUpdated==='function'){
 window.campusLodCtrl.setOnInteriorUpdated((verts)=>{
  if(st.on){
   if(engine&&engine.syncInteriors)engine.syncInteriors(verts)
   if(!window._inWalkRefresh)request()
  }else{
   if(typeof syncMapInteriors==='function')syncMapInteriors(verts)
   if(typeof paint==='function'&&!window._inMapDraw)paint(true)
  }
 })
}
return {enter:openWalk,exit:exitWalk,get active(){return st.on},get position(){return [st.x,st.y,st.yaw,st.pitch]},get motion(){return {ground:floorZ(st.x,st.y),feet,eye:st.eye,verticalSpeed,airborne,flying,altitude:relief.datum+floorZ(st.x,st.y)}},get props(){let alive=0;for(const p of destructibleProps)if(p.alive)alive++;return {total:destructibleProps.length,alive,destroyed:destructibleProps.length-alive}},get ready(){return st.on&&!loading&&!!engine}}

})();
window.__hfutV2={get physics(){return physics},get destruction(){return destruction},get gameplay(){return gameplay},get audio(){return audioV2},get perf(){return window.CAMPUS_PERF},get lod(){return window.campusLodCtrl},ensurePhysicsStack,walk,loadCampus,getCampusIndex:()=>ci,getPlaces:()=>places}
if(location.hash==="#walk"||document.body.hasAttribute("data-walk")) walk.enter();
