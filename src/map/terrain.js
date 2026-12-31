'use strict';
const $=x=>document.getElementById(x), pi=Math.PI, rad=pi/180, {sin,cos,abs,min,max,hypot,round,sqrt}=Math, clamp=(v,l,h)=>min(h,max(l,v))
let W,H,ox,oy,dpi,ci=0,campusLoadSeq=0,campus,places,selected=null,hover=null,category=-1,plan=false,tags=true,expanded=false,collapsed=false,small=false,scale=1,angle=-17,elev=46,cx=0,cy=0,ca,sa,ce,se,base=1
let shadow,land,seed=93,trees=[]
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function inside(a,x,y){
 let ret=false
 for(let k=0,j=a.length-1;k<a.length;j=k++){
 let [u,v]=a[k],[m,n]=a[j];if((v>y)!=(n>y)&&x<(m-u)*(y-v)/(n-v)+u)ret=!ret
 }return ret
}

// Use the same local reference as the DEM lookup. Horizontal plan units
// differ between campuses. Vertical displacements already represent metres.
function groundMetres(dx,dy){
 const [a,b,c,d]=heightsByCampus[ci].metric
 return hypot(dx*a+dy*c,dx*b+dy*d)
}
let relief=null
function prepareRelief(){
 const data=heightsByCampus[ci],step=4,offset=40
 const cols=Math.ceil((campus.w+2*offset)/step)+1,rows=Math.ceil((campus.h+2*offset)/step)+1,n=cols*rows
 const basis=new Float32Array(n),locks=new Int16Array(n).fill(-1),occupancy=new Map(),groups=[],which=[]
 const datum=[12,19,22,10][ci]
 function sample(x,y){
  let u=(x+80)/data.step,v=(y+80)/data.step,j=Math.floor(u),k=Math.floor(v),i=k*data.w+j,q=data.heights
  u-=j;v-=k
  return ((q[i]*(1-u)+q[i+1]*u)*(1-v)+(q[i+data.w]*(1-u)+q[i+data.w+1]*u)*v)*.1-datum
 }
 for(let y=0,k=0;y<rows;y++)for(let x=0;x<cols;x++)basis[k++]=sample(x*step-offset,y*step-offset)
 // One level for every continuous structure, including annexes and open galleries.
 function level(key){
  if(!occupancy.has(key))occupancy.set(key,groups.push({key,total:0,count:0,z:0,weight:1})-1)
  return occupancy.get(key)
 }
 function parcel(p){
  if(ci===0&&[0,14,15,93,94].includes(p.id))return 0
  if(ci===0&&[3,16,17,18].includes(p.id))return 3
  if(ci===1&&p.id>=22&&p.id<=26)return 22
  if(ci===1&&p.id>=35&&p.id<=40)return 35
  if(ci===1&&p.id>=46&&p.id<=65)return 46
  if(ci===2&&p.id>=32&&p.id<=39)return 32
  return parentSite(p).id
 }
 const links=new Map()
 function link(i,j,d){
  if(i===j||j<0||i<0)return
  if(j<i){const tmp=i;i=j;j=tmp}
  let key=i*512+j,pair=links.get(key)
  if(!pair||d<pair.d)links.set(key,{i,j,d})
 }
 function lock(i,g){
  if(locks[i]===g)return
  let b=groups[g];b.count++;b.total+=basis[i]
  if(locks[i]!==-1)link(g,locks[i],0)
  locks[i]=g
 }
 function range(x,r,len){return [max(0,Math.ceil((x-r+offset)/step)),min(len-1,Math.floor((x+r+offset)/step))]}
 function rect(id,x,y,w,l,deg=0,pad=3.15){
  let c=cos(deg*rad),s=sin(deg*rad),a=w*.5+pad,b=l*.5+pad
  let [x0,x1]=range(x,abs(c)*a+abs(s)*b,cols),[y0,y1]=range(y,abs(s)*a+abs(c)*b,rows)
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   let u=i*step-offset-x,v=j*step-offset-y
   if(abs(u*c+v*s)<=a&&abs(-u*s+v*c)<=b)lock(j*cols+i,id)
  }
 }
 for(let p of places){
  if(p.t==='water'||p.t==='park')continue
  const id=level(parcel(p));which[p.id]=id
  rect(id,p.x,p.y,p.w,p.l,p.r,p.t==='plaza'?1:3.1)
 }
 // Add the feet of the actual model, including projecting porticoes, curved walls and steps.
 const vertices=geometry.a
 for(let b of siteBounds){
  if(b.p.t==='water')continue
  let id=which[b.p.id]
  if(id==null)continue
  for(let k=b.start;k<b.end;k+=9)if(vertices[k+2]<.145){
   let i=Math.floor((vertices[k]+offset)/step),j=Math.floor((vertices[k+1]+offset)/step),a=j*cols+i
   if(i<0||i>=cols-1||j<0||j>=rows-1)continue
   lock(a,id);lock(a+1,id);lock(a+cols,id);lock(a+cols+1,id)
  }
 }
 if(ci===2)rect(which[7],510.5,442,56.8,58,-36,4.6)
 if(ci===1)rect(which[9],357,577,76,70,0,3.5)
 // Keep both entrances and the lane below the two raised links at grade.
 // End this pad inside the surrounding loop so the approach retains its slope.
 if(ci===1)rect(which[22],twinAxis,317,119.7,65.6,0,2.1)
 if(ci===1)rect(which[7],places[7].x,places[7].y,54.6,44.6,0,0)
 // Flat lakes, with a continuous shoreline and level bridge approaches. The long
 // river at Xuancheng follows its own gradient, separate from Jingming Lake.
 let lakes=[]
 for(let k=0;k<campus.water.length;k++){
  let ring=campus.water[k],xx=ring.map(p=>p[0]),yy=ring.map(p=>p[1])
  const river=ci===2&&k===1
  const g=level(ci===3?-1:-1-k),points=[]
  let x0=Math.floor((min(...xx)+offset)/step)-2,x1=Math.ceil((max(...xx)+offset)/step)+2
  let y0=Math.floor((min(...yy)+offset)/step)-2,y1=Math.ceil((max(...yy)+offset)/step)+2
  for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
   let x=i*step-offset,y=j*step-offset,a=j*cols+i
   let hit=inside(ring,x,y)
   if(!hit){
    for(let t=0;t<ring.length;t++){
     const [u,v]=ring[t],[m,o]=ring[(t+1)%ring.length]
     let dx=m-u,dy=o-v,q=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1),0,1)
     if((x-u-q*dx)**2+(y-v-q*dy)**2<32.01){hit=true;break}
    }
   }
   if(!hit)continue
   points.push(basis[a])
   if(!river)lock(a,g)
   else basis[a]=clamp(17.1-.0168*(x-350),7.2,17.1)
  }
  points.sort((a,b)=>a-b)
  let b=groups[g]
  b.water=true;b.weight=18
  b.preferred=ci===3&&k?b.preferred:points[Math.floor(.3*points.length)]
  lakes.push({ring,id:g,river})
 }
 if(ci===0)rect(lakes[0].id,646.5,692,29,35.6)
 if(ci===1)rect(lakes[0].id,448,477,54,10)
 if(ci===2)for(let s of boardwalk)rect(lakes[0].id,s.x+s.dx*s.d/2,s.y+s.dy*s.d/2,s.d,4,Math.atan2(s.dy,s.dx)/rad)
 if(ci===3)rect(lakes[0].id,594,175,30,14,-16)
 if(shortBridge)for(let {x,y,dx,dy,d} of shortBridge.spans){
  rect(lakes[0].id,x+dx*d*.5,y+dy*d*.5,d,shortBridge.half*2,Math.atan2(dy,dx)/rad,3.87)
 }
 for(let g of groups){
  g.z=g.preferred??g.total/max(g.count,1)
  if(!g.water)g.weight=clamp(sqrt(g.count)/9,.4,3.5)
 }
 // Neighbouring level pads share the elevation change. Bound the transition
 // gradient before diffusing the remaining differences into the surrounding ground.
 for(let i=2;i<rows-2;i++)for(let j=2;j<cols-2;j++){
  let p=i*cols+j,a=locks[p]
  if(a<0||locks[p-1]===a&&locks[p+1]===a&&locks[p+cols]===a&&locks[p-cols]===a)continue
  for(let y=-5;y<=5;y++)for(let x=-5;x<=5;x++){
   let q=p+y*cols+x,b=locks[q]
   if(b!=null&&b>=0&&a!==b)link(a,b,step*sqrt(x*x+y*y))
  }
 }
 const pairs=Array.from(links.values()).sort((a,b)=>b.d-a.d)
 for(let pass=0;pass<48;pass++)for(let {i,j,d} of pairs){
  let a=groups[i],b=groups[j],diff=b.z-a.z,lim=(ci===2?.125:.087)*d
  if(abs(diff)<=lim)continue
  let q=(diff-Math.sign(diff)*lim)/(a.weight+b.weight)
  a.z+=q*b.weight;b.z-=q*a.weight
 }
 const heights=basis.slice(),lerp=ci===2?.012:.009
 for(let i=0;i<n;i++)if(locks[i]>=0)heights[i]=groups[locks[i]].z
 for(let k=0;k<34;k++){
  for(let p=cols+1;p<n-cols-1;p++){
   let i=k%2?p:n-1-p
   if(locks[i]>=0||i%cols===0||(i+1)%cols===0)continue
   let average=(heights[i-1]+heights[i+1]+heights[i+cols]+heights[i-cols])*.25
   heights[i]=average+(basis[i]-average)*lerp
  }
 }
 // Limit abrupt apron edges. Propagating the tolerable rise outward on both
 // axes preserves the anchors while spreading a cut/fill into the hillside.
 const rise=step*[.092,.108,.192,.087][ci]
 const low=heights.slice(),high=heights.slice()
 for(let i=0;i<n;i++)if(locks[i]<0){low[i]=-1e4;high[i]=1e4}
 function visit(a,b,limit){
  low[a]=max(low[a],low[b]-limit);high[a]=min(high[a],high[b]+limit)
 }
 for(let pass=0;pass<2;pass++){
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   let k=j*cols+i
   if(i)visit(k,k-1,rise)
   if(j){visit(k,k-cols,rise);if(i)visit(k,k-cols-1,1.4142*rise);if(i<cols-1)visit(k,k-cols+1,1.4142*rise)}
  }
  for(let j=rows-1;j>=0;j--)for(let i=cols-1;i>=0;i--){
   let k=j*cols+i
   if(i<cols-1)visit(k,k+1,rise)
   if(j<rows-1){visit(k,k+cols,rise);if(i)visit(k,k+cols-1,1.4142*rise);if(i<cols-1)visit(k,k+cols+1,1.4142*rise)}
  }
 }
 for(let k=0;k<n;k++)if(locks[k]===-1)heights[k]=low[k]<=high[k]?clamp(heights[k],low[k],high[k]):.5*(low[k]+high[k])
 // Pin the end of each ramp at its real building pad. Long, steep hill paths
 // can retain a greater grade than the approaches to gates and doorways.
 function redistribute(a,b,limit){
  const change=heights[b]-heights[a]
  if(abs(change)<=limit)return
  let q=change-(change>0?limit:-limit)
  if(locks[a]>=0){if(locks[b]<0)heights[b]-=q}
  else if(locks[b]>=0)heights[a]+=q
  else{heights[a]+=q*.5;heights[b]-=q*.5}
 }
 for(let pass=0;pass<12;pass++){
  for(let k=cols+1;k<n-cols-1;k++){
   let a=pass%2?k:n-1-k
   if(a%cols===0||(a+1)%cols===0)continue
   if(pass<5&&locks[a]<0){
    let z=.45*heights[a]+.1375*(heights[a-1]+heights[a+1]+heights[a-cols]+heights[a+cols])
    heights[a]=low[a]<=high[a]?clamp(z,low[a],high[a]):.5*(low[a]+high[a])
   }
   redistribute(a,a+1,rise)
   redistribute(a,a+cols,rise)
   redistribute(a,a+cols+1,rise*1.4142)
   redistribute(a,a+cols-1,rise*1.4142)
  }
 }
 if(ci===1)for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  let x=i*step-offset,y=j*step-offset
  if(abs(x-places[7].x)<40&&abs(y-places[7].y)<34)heights[j*cols+i]+=windEmbankment(x,y)
 }
 const mesh=new Float32Array(n*4),strips=new Float32Array(((rows-1)*(cols*2+2)-2)*4)
 for(let j=0,i=0;j<rows;j++)for(let k=0;k<cols;k++,i++){
  const dx=(heights[min(i+1,j*cols+cols-1)]-heights[max(j*cols,i-1)])/(2*step)
  const dy=(heights[min(i+cols,n-1)]-heights[max(0,i-cols)])/(2*step)
  mesh[i*4]=k*step-offset;mesh[i*4+1]=j*step-offset;mesh[i*4+2]=heights[i]
  mesh[i*4+3]=clamp((1+.72*dx-.98*dy)/sqrt(1+dx*dx+dy*dy),.72,1.19)
 }
 let dest=0
 function put(i){let a=i*4;strips[dest++]=mesh[a];strips[dest++]=mesh[a+1];strips[dest++]=mesh[a+2];strips[dest++]=mesh[a+3]}
 for(let j=0;j<rows-1;j++){
  if(j)put(j*cols)
  for(let i=0;i<cols;i++){put(j*cols+i);put((j+1)*cols+i)}
  if(j<rows-2)put((j+2)*cols-1)
 }
 relief={step,offset,cols,rows,datum,heights,mesh,strips,lakes:lakes.map(l=>({...l,z:groups[l.id].z}))}
 for(let p of places){
  p.ground=which[p.id]===undefined?terrainZ(p.x,p.y):groups[which[p.id]].z
 }
 for(let b of siteBounds){
  let z=b.p.t==='water'?relief.lakes[0].z:b.p.ground
  b.z0+=z;b.z1+=z
  for(let i=b.start+2;i<b.end;i+=9)vertices[i]+=z
 }
}
// The rendered strip uses the diagonal from lower left to upper right.
// Sample the very same triangles for walking, placing trees, jumping and picking.
function terrainZ(x,y){
 let {cols,rows,step,offset,heights:h}=relief
 let u=clamp((x+offset)/step,0,cols-1.00001),v=clamp((y+offset)/step,0,rows-1.00001)
 let i=Math.floor(u),j=Math.floor(v),k=i+j*cols
 u-=i;v-=j
 return u+v<=1?h[k]*(1-u-v)+h[k+1]*u+h[k+cols]*v:h[k+cols+1]*(u+v-1)+h[k+1]*(1-v)+h[k+cols]*(1-u)
}
function hitTerrain(x,y,z,dx,dy,dz,limit){
 if(dz>.48||limit<0)return
 let prev=0,t=0,remaining=z-terrainZ(x,y)
 if(remaining<0)return 0
 while(t<limit){
  prev=t;t=min(limit,t+clamp(remaining/(.47+max(0,-dz)),1.4,20))
  let u=x+t*dx,v=y+t*dy
  if(u<-40||u>campus.w+40||v<-40||v>campus.h+40){
   if(abs(dx)<.01&&abs(dy)<.01)return
   if((u<-40&&dx<=0)||(u>campus.w+40&&dx>=0)||(v<-40&&dy<=0)||(v>campus.h+40&&dy>=0))return
  }
  remaining=z+t*dz-terrainZ(u,v)
  if(remaining<=0){
   for(let i=0;i<10;i++){
    let m=(prev+t)*.5
    if(z+m*dz<=terrainZ(x+m*dx,y+m*dy))t=m
    else prev=m
   }
   return t
  }
 }
}
function mapGroundPoint(x,y){
 let [u,v]=unproject(x,y,155)
 let t=hitTerrain(u,v,155,-sa*ce,-ca*ce,-se,160/se)
 return t===undefined?unproject(x,y):[u-t*sa*ce,v-t*ca*ce]
}
function mapTargetPoint(x,y){
 const [u,v]=unproject(x,y,155),dx=-sa*ce,dy=-ca*ce,dz=-se,limit=160/se
 const hit=geometry?surfaceHit(u,v,155,dx,dy,dz,limit+1,false):null
 const t=hitTerrain(u,v,155,dx,dy,dz,limit)
 if(hit&&(t===undefined||hit.d<t))return [u-hit.d*sa*ce,v-hit.d*ca*ce,155-hit.d*se]
 const [gx,gy]=t===undefined?unproject(x,y):[u-t*sa*ce,v-t*ca*ce]
 return [gx,gy,terrainZ(gx,gy)]
}
function shiftRecent(start,z){
 let a=geometry.a
 for(let i=start+2;i<geometry.length;i+=9)a[i]+=z
}

let softLand
function prepareSoftLand(){
 const m=document.createElement('canvas');m.width=m.height=2048
 const g=m.getContext('2d',{willReadFrequently:true});g.drawImage(campusSkin(),0,0,2048,2048)
 softLand=new Uint32Array(g.getImageData(0,0,2048,2048).data.buffer)
}
// Shared textured terrain for machines without hardware rendering. Clip the
// triangles at the near plane before perspective division, including steep hills.
function softTerrain(width,height,pixels,dep,texture,factor,cam){
 const {mesh,cols,rows}=relief,tx=2048/(campus.w+80),ty=2048/(campus.h+80)
 const k=cam?cam.focal:factor*scale,clip=.18,midX=cam?width*.5:ox*factor,midY=cam?height*.5:oy*factor
 const syaw=cam?sin(cam.yaw):sa,cyaw=cam?cos(cam.yaw):ca
 const sp=cam?sin(cam.pitch):se,cp=cam?cos(cam.pitch):ce
 const px=cam?cam.x:cx,py=cam?cam.y:cy,pz=cam?cam.eye:0
 const v=relief.soft||(relief.soft=new Float64Array(rows*cols*6+24))
 const m=rows*cols*6
 function divide(i){
  let t=1/v[i+2]
  v[i]=midX+v[i]*t;v[i+1]=midY+v[i+1]*t;v[i+2]=t
  v[i+3]*=t;v[i+4]*=t;v[i+5]*=t
 }
 for(let i=0,j=0;i<m;i+=6,j+=4){
  let x=mesh[j]-px,y=mesh[j+1]-py,z=mesh[j+2]-pz
  let d=cam?x*syaw-y*cyaw:x*syaw+y*cyaw
  v[i]=(cam?x*cyaw+y*syaw:x*cyaw-y*syaw)*k
  v[i+1]=(d*sp-z*cp)*k
  v[i+2]=d*cp+z*sp
  v[i+3]=(mesh[j]+40)*tx
  v[i+4]=(mesh[j+1]+40)*ty
  v[i+5]=mesh[j+3]
  if(!cam){v[i]+=midX;v[i+1]+=midY}
 }
 function fill(a,b,c){
  const x=v[a],y=v[a+1],x1=v[b],y1=v[b+1],x2=v[c],y2=v[c+1]
  let left=max(0,Math.floor(min(x,x1,x2))),right=min(width-1,Math.ceil(max(x,x1,x2)))
  if(left>right)return
  let top=max(0,Math.floor(min(y,y1,y2))),bottom=min(height-1,Math.ceil(max(y,y1,y2)))
  if(top>bottom)return
  let det=(x1-x)*(y2-y)-(y1-y)*(x2-x)
  if(abs(det)<.0001)return
  const du=(y2-y)/det,dv=(y-y1)/det,ju=(x-x2)/det,jv=(x1-x)/det
  const z0=v[a+2],zu=v[b+2]-z0,zv=v[c+2]-z0
  const s0=v[a+3],su=v[b+3]-s0,sv=v[c+3]-s0
  const t0=v[a+4],tu=v[b+4]-t0,tv=v[c+4]-t0
  const h0=v[a+5],hu=v[b+5]-h0,hv=v[c+5]-h0
  for(let j=top;j<=bottom;j++){
   let u=(left+.5-x)*du+(j+.5-y)*ju,w=(left+.5-x)*dv+(j+.5-y)*jv
   for(let i=j*width+left,last=j*width+right;i<=last;i++,u+=du,w+=dv){
    if(u<-.00001||w<-.00001||u+w>1.00001)continue
    let depth=z0+zu*u+zv*w
    if(depth<dep[i])continue
    const r=cam?1/depth:1
    let ax=(s0+su*u+sv*w)*r|0,ay=(t0+tu*u+tv*w)*r|0
    let color=texture[clamp(ay,0,2047)*2048+clamp(ax,0,2047)]
    if((color>>>24)<127)continue
    dep[i]=depth
    let fog=cam?clamp((r-44)*.003,0,.92):0
    let f=(h0+hu*u+hv*w)*r*(1-fog)
    pixels[i]=0xff000000|min(255,(color&255)*f+222*fog)|(min(255,((color>>8)&255)*f+233*fog)<<8)|(min(255,((color>>16)&255)*f+230*fog)<<16)
   }
  }
 }
 const poly=new Int32Array(3)
 function triangle(a,b,c){
  if(!cam){fill(a,b,c);return}
  if(max(v[a+2],v[b+2],v[c+2])<=clip)return
  if(min(v[a+2],v[b+2],v[c+2])>clip){
   const d=max(v[a+2],v[b+2],v[c+2])
   if(min(v[a],v[b],v[c])>d*midX||max(v[a],v[b],v[c])< -d*midX||min(v[a+1],v[b+1],v[c+1])>d*midY||max(v[a+1],v[b+1],v[c+1])< -d*midY)return
  }
  poly[0]=a;poly[1]=b;poly[2]=c
  let out=m
  for(let i=0;i<3;i++){
   let start=poly[i],end=poly[(i+1)%3],A=v[start+2],B=v[end+2]
   if(A>clip){
    for(let j=0;j<6;j++)v[out+j]=v[start+j]
    divide(out);out+=6
   }
   if((A>clip)!==(B>clip)){
    let f=(clip-A)/(B-A)
    for(let j=0;j<6;j++)v[out+j]=v[start+j]+f*(v[end+j]-v[start+j])
    divide(out);out+=6
   }
  }
  if(out>=m+18)fill(m,m+6,m+12)
  if(out===m+24)fill(m,m+12,m+18)
 }
 for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
  const a=(j*cols+i)*6,b=a+6,c=a+cols*6
  triangle(a,c,b);triangle(b,c,c+6)
 }
}

function makeGround(){
 let {outline,areas,water,roads,w,h}=campus
 const q=3,sz=40
 land=document.createElement('canvas');land.width=(w+2*sz)*q;land.height=(h+2*sz)*q
 const g=land.getContext('2d')
 g.scale(q,q);g.translate(sz,sz);g.lineJoin=g.lineCap='round'
 function pen(ps){g.beginPath();ps.forEach(p=>g.lineTo(...p))}
 function str(color,width){g.strokeStyle=color;g.lineWidth=width;g.stroke()}
 function line(ps,color,width){pen(ps);str(color,width)}
 function fill(c){g.fillStyle=c;g.fill()}
 function poly(ps,c,edge,n){pen(ps);g.closePath();fill(c);if(edge)str(edge,n)}
 function disc(x,y,r,c){g.beginPath();g.arc(x,y,r,0,2*pi);fill(c)}
 function rect(x,y,a,b,c,r=0){g.beginPath();g.roundRect(x,y,a,b,r);fill(c)}
 poly(outline,'#d1e7ba','#f9fbf1',6)
 g.save();pen(outline);g.clip()
 const green=areas.filter(a=>a[0]==='woods').map(a=>a.slice(1))
 for(let [type,...pts] of areas)poly(pts,({grass:'#b7dc97',woods:'#a5cb8a',paving:'#e5dfd3'})[type]||'#b9d99c')
 // Organic multi-scale meadow & woodland canopy ground mottling
 for(let k=0;k<420;k++){
  const gx=rand()*w,gy=rand()*h,gr=12+rand()*26
  disc(gx,gy,gr,k%3===0?'#f4f2be16':k%3===1?'#6fa65f16':'#90c27714')
 }
 for(let k=0;k<9200;k++)disc(rand()*w,rand()*h,1.2+rand()*6.2,k%3===0?'#fbf6c619':k%3===1?'#6ea55e18':'#88bc7416')
 for(let ps of water){
 let grad=g.createLinearGradient(0,h*.12,w,h);grad.addColorStop(0,'#63c4c6');grad.addColorStop(.42,'#3f9fb4');grad.addColorStop(.78,'#2f7e99');grad.addColorStop(1,'#5ab8be')
 poly(ps,grad,'#e4e7d0',7.0);str('#bacdb6',2.5);str('#3994a8',1.4)
 g.save();g.clip()
 // Multi-step shoreline bathymetry & deep-water shadow edge
 str('#0a52664a',22);str('#167a8a52',11);str('#6ad8d63a',3.2);str('#d4f8f530',1.1)
 for(let k=0;k<8800;k++){let x=rand()*w,y=rand()*h;line([[x,y],[x+rand()*13,y+1.0]],k%5?'#e8fffb74':'#ffffff96',rand()*.62+.32)}
 g.restore()
 }
 g.restore()
 pen([...outline,outline[0]]);str('#f5f6ea',3.4);str('#a6b9a1',.75)
 // Sidewalk aprons, raised stone curbs, asphalt base, wheel-track wear & crisp lane markings
 for(let [wd,...ps] of roads)line(ps,'#f3f0e5',wd+4.2)
 for(let [wd,...ps] of roads)if(wd>=6)line(ps,'#c9c7bc',wd+1.5)
 for(let [wd,...ps] of roads)line(ps,wd>=8?'#8d9898':wd>5?'#c1bfb4':'#e7e2d5',wd)
 for(let [wd,...ps] of roads)if(wd>=9.5){
  line(ps,'#828e8f',wd-1.4)
  line(ps,'#78848640',wd-4.0)
 }
 for(let [wd,...ps] of roads)if(wd>=8.5){
  line(ps,'#eef1eb70',wd-.9)
  line(ps,'#849091',wd-1.6)
  g.setLineDash([4.6,5.0]);line(ps,'#fefcf3eb',.48);g.setLineDash([])
 }
 for(let [name,t,x,y,a,b,z,r] of campus.places){
 g.save();g.translate(x,y);g.rotate(r*rad)
 if(t==='track'&&name==='东操场'&&ci===0){
 rect(-a/2,-b/2,a,b,'#faf5de',a/2);rect(-a/2+1,-b/2+1,a-2,b-2,'#d77559',a/2-1);rect(-a/2+6,-b/2+6,a-12,b-12,'#80bf80',a/2-6)
 for(let i=0;i<4;i++)for(let j=0;j<3;j++)court(-36+i*18,-35+j*29,18,29)
 }else if(t==='track'){
 g.scale(a/100,b/172)
 const st=(u,c)=>rect(-50+u,-86+u,100-u*2,172-u*2,c,50-u)
 st(0,'#f3e5cd');st(1.2,'#dc785b')
 for(let k=0;k<7;k++){st(2+k*1.9,'#d7785b');str('#ffeacc',.48)}
 st(14.3,'#72be80')
 for(let k=0;k<14;k++)rect(-32,k*7.5-52.5,64,7.5,k%2?'#80cd8e':'#71be82')
 rect(-32,-52.5,64,105,'#ffffff01');str('white',.9);line([[-32,0],[32,0]],'white',.8)
 disc(0,0,9,'#ffffff00');str('white',.82)
 for(let j of [-1,1]){
 g.save();g.scale(1,j);line([[-20,52],[-20,36],[20,36],[20,52]],'#fff',.92);line([[-9,52],[-9,47],[9,47],[9,52]],'#fff',.8)
 g.beginPath();g.arc(0,41,9,pi*1.19,1.81*pi);str('white',.8);rect(-5,52,10,2,'#fafbeb')
 g.restore()
 }

 }else if(t==='court'){
 let nx=max(1,round(a/18)),ny=max(1,round(b/30)); for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)court(-a/2+i*a/nx,-b/2+j*b/ny,a/nx,b/ny)
 }else if(t==='plaza'){
 rect(-a/2,-b/2,a,b,'#efe3cf',2);str('#d8cbb5',1.0)
 for(let gx=-a/2;gx<a/2-1;gx+=5)for(let gy=-b/2;gy<b/2-1;gy+=5){
  if(((Math.floor(gx/5)+Math.floor(gy/5))&1)===0)rect(gx,gy,min(5,a/2-gx),min(5,b/2-gy),'#e7dac455')
 }
 for(let gx=-a/2+5;gx<a/2;gx+=5)line([[gx,-b/2],[gx,b/2]],'#cabda578',.38)
 for(let gy=-b/2+5;gy<b/2;gy+=5)line([[-a/2,gy],[a/2,gy]],'#cabda578',.38)
 disc(0,0,min(a,b)*.38,'#e5d9c0');str('#fbf5e4',1.2)
 disc(0,0,min(a,b)*.24,'#dcd0b6');str('#f5eedc',.75)
 disc(0,0,min(a,b)*.12,'#cfc1a4');str('#fffdf5',.85)
 }else if(t!=='water'&&t!=='park'&&t!=='gate'){
 rect(-a/2-3.0,-b/2-3.0,a+6.0,b+6.0,'#dedad0',2);str('#f3f0e5',1.4);str('#c5c0b460',.55)
 }
 g.restore()
 }
 function court(x,y,w,h){
 g.save();g.translate(x+w/2,y+h/2);g.scale(w/18,h/30)
 rect(-9,-15,18,30,'#72a9a5');rect(-7.4,-13.4,14.8,26.8,'#639b9f');str('#fff7df',.52)
 for(let s of [-1,1]){disc(0,s*10,3,'#d99074');str('#fff9ed',.45)}
 line([[-7.4,0],[7.4,0]],'#ffffff',.46);disc(0,0,2.4,'#ddb298');str('white',.4)
 g.restore()
 }
 for(let [txt,x,y,a] of campus.street||[]){g.save();g.translate(x,y);g.rotate(a*rad);g.textAlign='center';g.textBaseline='middle';g.font='bold '+(txt.includes('聚')?8:11)+'px Microsoft YaHei,sans-serif';g.lineWidth=2.2;g.strokeStyle='#f4f8f4dc';g.strokeText(txt,0,0);g.fillStyle='#657f84';g.fillText(txt,0,0);g.restore()}
 g.save();pen(outline);g.clip()
 let mask=document.createElement('canvas');mask.width=w;mask.height=h;let m=mask.getContext('2d')
 function mp(ps){m.beginPath();ps.forEach(p=>m.lineTo(...p))}
 mp(outline);m.fill();m.globalCompositeOperation='destination-out'
 for(let ps of water){mp(ps);m.fill();m.lineWidth=5;m.stroke()}
 for(let [t,...ps] of areas)if(t==='paving'){mp(ps);m.fill()}
 for(let [wd,...ps] of roads){mp(ps);m.lineWidth=wd+7.6;m.stroke()}
 for(let [n,t,x,y,a,b,z,r] of campus.places)if(t!=='park'&&t!=='water'){
 m.save();m.translate(x,y);m.rotate(r*rad);m.fillRect(-a/2-4,-b/2-4,a+8,b+8);m.restore()}
 let maskData=m.getImageData(0,0,w,h).data
 trees=[]
 function grow(x,y,size){
 const sightAreas=[[[353,575,12,10],[373,521,14,18],[611,535,29,14],[212,434,21,15],[530,845,29,21],[220,106,19,19],[622,110,13,17],[510,770,15,16],[445,731,19,14]],[[457,269,9,17],[317,472,15,21],[615,575,22,15],[555,575,19,12],[492,231,14,12],[398,511,12,10]],[[548,410,15,16],[548,355,15,24],[495,536,20,20],[729,197,12,14]],[[662,224,17,21],[510,105,14,14]]]
 if(sightAreas[ci].some(([u,v,a,b])=>abs(x-u)<a&&abs(y-v)<b))return
 if(ci===1&&(y<87&&abs(x-592.5)<20.2||abs(x-637.5)<5.8&&y>73&&y<165))return
 if(ci===1&&abs(x-759)<11.4&&y>98&&y<187)return
 if(ci===1&&abs(x-y+186)<35&&abs(x+y-1350)<48)return
 if(ci===0&&x>626&&x<652&&y>671&&y<713)return
 if(ci===0&&x>431&&x<469&&y>719&&y<743)return
 if(ci===0&&y>150&&y<250&&abs(x-422)<max(20,52-(y-150)*.42))return
 if(ci===0&&y<121&&abs(x-422)<43)return
 if(ci===1&&y>178&&y<300&&abs(x-589)<25+(y-178)*.39)return
 if(ci===1&&y>295&&y<393&&abs(x-590.25)<10)return
 if(ci===3&&y>131&&y<187&&abs(x-703)<16)return
 if(ci===3&&hypot(x-586,y-178)<13)return
 if(ci===1&&abs(x-361)<29&&y>615&&y<691)return
 if(ci===3&&x>586&&x<618&&y>150&&y<192)return
 if(ci===2&&(hypot(x-554,y-502)<26||hypot(x-420,y-535)<15))return
 if(trees.some(([u,v,r])=>(x-u)*(x-u)+(y-v)*(y-v)<(r+size)*(r+size)*.124))return
 
 if(x<2||x>w-2||y<2||y>h-2||!maskData[4*(Math.floor(y)*w+Math.floor(x))+3])return
 trees.push([x,y,size,rand()])
 }
 for(let [wd,...ps] of roads)if(wd>=7)for(let i=1;i<ps.length;i++){
 let [x,y]=ps[i-1],dx=ps[i][0]-x,dy=ps[i][1]-y,l=hypot(dx,dy)
 for(let j=6;j<l;j+=14)for(let s of [-1,1]){let d=s*(wd*.5+5.4);grow(x+(dx*j-dy*d)/l,y+(dy*j+dx*d)/l,4.1+rand()*1.7)}
 }
 for(let k=0;k<round(w*h/420);k++){let x=rand()*w,y=rand()*h
 if(rand()>.26&&!green.some(p=>inside(p,x,y)))continue
 for(let j=0;j<4;j++)grow(x+rand()*27-13,y+rand()*27-13,3.1+rand()*4.7)}
 if(ci===0){
 // Two shade trees in the former printing works and a courtyard tree.
 for(const [x,y,r,k] of [[524.02,730.32,3.32,.18],[494.53,726.84,3.42,.064],[506.38,726.64,3.18,.301]])trees.push([x,y,r,k])
 for(let side of [-1,1]){
 for(let [x,y,s,k] of [[24.2,100.71,6.7,.18],[34.14,100.42,7.41,.889],[27.34,78.1,5.64,.34],[41.32,81.37,5.16,.363],[28.64,58.15,5.67,.422]]){
  trees.push([422+side*x,y,s,k+side*.007])
 }
 for(let j=0;j<5;j++)trees.push([422+side*(j===0?34:27-j*1.18),166+j*12.5,j===0?4.7:4.15+j*.13,.04+j*.044])
 }
 }
 // Keep long lake vistas open. A few lower willows frame the water.
 if(ci===1){
  const bank=[[421,352,4.4],[406.6,375,4.9],[398.2,395,4.43],[424.57,439.5,4.2],[428,461,4.41],[428,491,4.7],[411.4,514.8,4.51],[404.31,533,4.59],[416.71,560,5.47],[422,594,5.1],[429.8,634,4.33],[451.52,692,4.72],[478.6,740,4.7],[504.1,726,4.14],[529.7,692,5.17],[530.2,666,4.34],[526.5,642,4.92],[510.74,626.8,5.35],[504.42,593.4,4.5],[474.5,573.28,4.86],[457.01,551.31,5.1],[462.77,521.27,4.6],[462.89,502,4.25],[464,461,4.77],[472.72,435,4.07],[474.41,404,4.18],[477.89,376,4.94],[480.6,347,4.48],[473.35,315.1,4.25],[439,321,4.13]]
   for(let [x0,y0,s0] of bank){
    let [x,y,s]=x0===416.71?[415.92,571.75,4.3]:[x0,y0,s0]
   if(inside(water[0],x,y)||trees.some(([u,v])=>hypot(u-x,v-y)<4.1))continue
   trees.push([x,y,s,(x*.31+y*.069)%1*.79,1])
  }
 }
 if(ci===3)for(let [x,y,s] of [[566,127,4.37],[557.62,157,5.24],[566,196.8,4.86],[581.2,158.3,4.17],[605.7,202,5.81],[612.8,221.3,4.76],[597.82,99.45,4.8],[567,103.47,4.6],[625,170.3,4.63]]){
  if(!water.some(area=>inside(area,x,y))&&!trees.some(([u,v])=>hypot(x-u,y-v)<3.5))trees.push([x,y,s,.87])
 }
 for(let [n,t,x,y,a,b,z,r] of campus.places)if(z>1&&t!=='gate'&&t!=='plaza'){
 let pt=(u,v)=>[x+cos(r*rad)*u-sin(r*rad)*v,y+sin(r*rad)*u+cos(r*rad)*v]
 let pts=[pt(-a/2,-b/2),pt(a/2,-b/2),pt(a/2,b/2),pt(-a/2,b/2)]
 pen(pts);g.closePath();str('#3a4f4616',5.2);str('#2f443c2a',2.3)
 }
 g.restore()
 g.save()
 pen(outline);g.clip()
 for(let [wd,...ps] of roads)if(wd>=8){
 for(let i=1;i<ps.length;i++){
 let [x,y]=ps[i-1],[a,b]=ps[i],dd=hypot(x-a,y-b)
 if(dd<68)continue
 g.save();g.translate(x,y);g.rotate(Math.atan2(b-y,a-x))
 for(let f of [10,dd-14])for(let j=-2;j<3;j++)rect(f-1,(wd-1)*j/5-.5,4,(wd-1)/10,'#f5f1dfcf')
 g.restore()
 }}
 if(ci===0){
 rect(410.3,155,23.4,82,'#d7cfbd')
 for(let i=-5;i<=5;i++)line([[422+i*2,155],[422+i*2,237]],'#b1a694',.12)
 for(let i=0;i<=40;i++)line([[411,156+2*i],[433,156+2*i]],'#b2aca3',.12)
 for(let s of [-1,1]){rect(421.6+s*10.8,155,.8,82,'#a59583');rect(421.6+s*11.7,155,.8,82,'#f0e8d5')}
 // Flush stone margins only on the land side of the gallery approaches.
 g.save()
 g.beginPath();g.rect(630,651,20,74);g.clip()
 pen(water[0]);g.closePath();g.rect(629,650,22,76);g.clip('evenodd')
 hubingBank((x,y,a,d,i)=>{
  g.save();g.translate(x,y);g.rotate(a)
  rect(-d/2,-2.62,d,2.65,'#9b9c8d')
  rect(-d/2+.05,-2.45,d-.1,1.76,i%3?'#cdc9ba':'#c2c0b1')
  rect(-d/2+.04,-.59,d-.08,.56,'#9ca479')
  g.restore()
 })
 g.restore()
 }
 if(ci===1){
  // Flush paving at the two abutments and the existing lakeside paths.
  const approach=[[413,477],[483,477]]
  line(approach,'#d7d6c9',10.4);line(approach,'#bbb9ad',8.8)
  for(let s of [-1,1]){
   const x=448+s*25
   for(let k=0;k<=11;k++)line([[x+s*k*.835,472.6],[x+s*k*.835,481.4]],'#888d895e',.124)
   for(let i=-2;i<=2;i++){
    let y=477+i*1.38
    line([[x,y],[x+s*9.2,y]],'#8d908d63',.111)
   }
  }
  // Edge tint on the land side only, away from the bridge entries.
  g.save();g.beginPath();g.rect(398,429,90,42);g.rect(398,483,90,98)
  g.clip()
  pen(water[0]);g.closePath();g.rect(396,427,94,156);g.clip('evenodd')
  pen(water[0]);g.closePath();str('#9cb480',2.63);str('#898876',.98)
  g.restore()
  for(let [w,...path] of roads){
   if(!((w===4.8||w===6||w===4.1)&&path.some(([x,y])=>x>400&&x<480&&y>490&&y<570)))continue
   g.save();g.beginPath();g.rect(398,482,79,94);g.clip()
   line(path,'#a3a59b',w+1.22);line(path,'#eae8dc',w+.86);line(path,'#cfcbbd',w-.17)
   for(let j=1;j<path.length;j++){
    const [x,y]=path[j-1],[u,v]=path[j],d=hypot(u-x,v-y)
    g.save();g.translate(x,y);g.rotate(Math.atan2(v-y,u-x))
    for(let k=1;k<d-1;k+=1.45)line([[k,-w*.48],[k,w*.48]],'#797c754e',.153)
    g.restore()
   }
   g.restore()
  }
 }
 if(ci===1){
 rect(342.75,616,24,66,'#ddd4c2')
 for(let i=0;i<10;i++)line([[344+i*2.4,616],[344+i*2.4,682]],'#9d8a7140',.21)
 }
 if(ci===3){disc(586,178,7.8,'#b6cb87');disc(586,178,5.5,'#f3dfbe')}
 g.restore()
 // Small tiled aprons, planting beds and transverse paths through the academic courtyards.
function paving(x,y,w,l,t=0,color='#dcd8c9'){
 g.save();g.translate(x,y);g.rotate(t*rad)
 rect(-w*.5,-l*.5,w,l,color,.41);str('#f0eee4',.61)
 for(let u=-w*.5+2.75;u<w*.5;u+=2.75)line([[u,-l/2],[u,l/2]],'#a6a29968',.16)
 for(let v=-l*.5+2.75;v<l*.5;v+=2.75)line([[-w/2,v],[w/2,v]],'#a6a29968',.16)
 g.restore()
}
if(ci===0){
 rect(383.6,21,76.8,26.6,'#d2cabc',2.7)
 line([[383.8,21.55],[460.2,21.55]],'#f3efe5',.72)
 for(let i=0;i<8;i++)line([[384,23.14+2.8*i],[460,23.14+2.8*i]],'#b0a895',.18)
 for(let i=-13;i<=13;i++)line([[422+2.8*i,22],[422+2.8*i,46.86]],'#a7a395',.17)
 rect(410.66,21.85,22.68,31.76,'#c9c5bc')
 for(let i=-5;i<=5;i++)line([[422+i*2,22],[422+i*2,53.64]],'#aaa9a6',.12)
 for(let i=0;i<=15;i++)line([[410.6,22+2*i],[433.4,22+2*i]],'#aeadac',.12)
 for(let s of [-1,1]){
  rect(421.6+s*11.41,21.91,.8,31.73,'#92887a')
  rect(421.68+s*10.78,21.91,.62,31.73,'#ebe4d9')
 }
 paving(422,81.57,24.12,55.85,0,'#d5c9b9')
 for(let side of [-1,1]){
  const u=422+side*17.62
  rect(u-4.54,60,9.08,33.1,'#a5c882',4.38);str('#e6dfce',.64)
  for(let i=0;i<6;i++)disc(u,64.21+i*4.886,1.668,'#79a361')
 }
 paving(453,731,29,21.9,0,'#c8c5bc')
 paving(511,731.02,92,44.5,0,'#d1cfc4')
 paving(491,732.86,51.14,3.83,0,'#babbb2')
 rect(490.32,724.02,20.42,5.34,'#9bb675',.32)
 disc(pressPool.x,pressPool.y,pressPool.r,'#658e8d')
 for(let i=0;i<27;i++){
  const y=(i-13)*.217,r=.9*Math.sqrt(10-y*y)
  line([[pressPool.x-r,pressPool.y+y],[pressPool.x+r,pressPool.y+y]],i%2?'#c5f9f32c':'#b8d6d733',.09)
 }
 for(let x=439.5;x<454;x+=3.2)line([[x,720.15],[x,741.85]],'#979993',.28)
 for(const y of [722.37,740.94])line([[438.64,y],[455.39,y]],'#989891',.34)
 paving(535,833,21.33,15)
}
if(ci===1){
 // Forecourts at Danxia Road and the southern gate. Keep the paths
 // aligned with the openings on each side of the north name wall.
 paving(592.5,31,55.87,40.18,0,'#c9c5bb')
 rect(567.33,11.2,51.2,6.23,'#a4abae',1)
 for(let e of [-1,1]){
  const p=[[592.5+e*14.38,16.3],[592.5+e*14.38,42.97],[592.5+e*10.96,63.43],[592.5,82.46]]
  line(p,'#e3e2dc',9.76);line(p,'#a7adaf',8.1)
  for(let j=0;j<5;j++)rect(592.5+e*14.38-3.88+j*1.667,26.21,.947,3.14,'#f0ece4')
 }
 // North forecourt: flush edging keeps the central approach walkable.
 rect(583.04,23.8,18.92,13.55,'#dad7cc')
 for(let s of [-1,1]){
  rect(592.5+s*northRailX-.24,23.8,.48,13.06,'#85847b')
  rect(592.5+s*7.24-.16,23.8,.32,13.06,'#99988e')
 }
 rect(585.35,29.92,14.3,7.28,'#676c54')
 rect(585.56,30.14,13.88,7.06,'#779845')
 rect(586.1,45.31,12.8,26.11,'#a4bb7a',6.33)
 disc(592.14,65.87,4.39,'#e4dacf')
 paving(582,768,47.93,13.6,-45,'#d1cfc8')
 g.save();g.translate(582,768);g.rotate(-45*rad)
 rect(-22.82,5.981,45.66,36.88,'#cecdc6',2.7)
 rect(-6.69,-10.2,13.38,51.94,'#afb4b6',1.9)
 for(let s of [-1,1])line([[5.67*s,3.07],[5.67*s,41.02]],'#eeede1',.155)
 for(let j=0;j<7;j++)rect(-5.377+j*1.664,12.087,.88,3.37,'#f4f0e6')
 g.restore()
 paving(759,101.95,29.53,7.25,0,'#d6cdc2')
 paving(756.04,146.51,9.41,78.21,0,'#e1ded2')
 paving(638.38,120,6.82,87.75,0,'#decdbd')
 // Continue the pedestrian axis through the open undercrofts, without a
 // raised block on the walking plane.
 paving(twinAxis,311.21,24.41,84.19,0,'#d7d2c7')
 for(let s of [-1,1]){
  paving(twinAxis+37.5*s,282.6,47.04,13.73,0,'#d7d2c8')
  for(let d of [7.45,11.83])line([[twinAxis+s*d,269.55],[twinAxis+s*d,353]],'#998f7d',.46)
  for(let u of [275,283,291,304,315,326,337,347])line([[twinAxis+7.41*s,u],[twinAxis+11.9*s,u]],'#b3a998',.48)
 }
 line([[twinAxis,354],[twinAxis,360]],'#ebe9dc',10.2)
 line([[twinAxis,360],[589.5,379]],'#edeadd',9.15)
 paving(318,426,20.4,41.1)
 paving(318,458.5,14.3,24.23)
 for(let s of [-1,1]){
 rect(314.95+s*6.34,409.5,6.1,33,'#a0bc78',1.14);str('#e9eadb',.76)
 }
}
if(ci===2){
 g.save();g.translate(507,354.1);g.rotate(-36*rad)
 paving(0,0,13.6,68)
 for(let e of [-1,1]){
 rect(-3.96,e*16.4-8.54,7.92,17.08,'#9ebe79',1);str('#d9e7c4',.86)
 }
 paving(0,40.19,18,14)
 g.restore()
 g.save();g.translate(583.4,340.1);g.rotate(-36*rad)
 paving(0,0,18.9,82)
 paving(-24.7,0,8.7,91.4)
 paving(-31.5,1.4,8.1,12.1)
 for(let e of [-3,-1,1,3]){
 let y=e*10.06
 rect(-5.6,y-4.52,11.2,9.04,'#a5c181',.71);str('#f4f3e1',.66)
 line([[-5.6,y-1.82],[5.6,y+2.24]],'#dfdaca',1.06)
 }
 g.restore()
}

 land.offset=sz
}


