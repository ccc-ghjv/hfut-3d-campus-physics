'use strict';
let facadeEnd=0,siteSigns,geometry,X,Y,cosR,sinR,identity
function world(x,y,z=0){return [X+cosR*x-sinR*y,Y+sinR*x+cosR*y,z]}
function origin(x,y,r=0,id=-1){X=x;Y=y;cosR=cos(r*rad);sinR=sin(r*rad);identity=id}
function face(a,b,c,d,col,light=1,wu=0,wv=0){
 const cr=(col>>16)*light/255,cg=(col>>8&255)*light/255,cb=(col&255)*light/255
 const id=identity+surface*256
 function v(p,u,t){geometry.push(p[0],p[1],p[2],cr,cg,cb,u,t,id)}
 if(d&&identity>=0&&wu>=0&&wv>=0){
  const lenU=max(hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),hypot(c[0]-d[0],c[1]-d[1],c[2]-d[2]))
  const lenV=max(hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]),hypot(c[0]-b[0],c[1]-b[1],c[2]-b[2]))
  if(lenU>7.5||lenV>6.5){
   const nu=min(12,max(1,Math.ceil(lenU/7.2))),nv=min(8,max(1,Math.ceil(lenV/6.2)))
   const pt=(s,r)=>{
    const w0=(1-s)*(1-r),w1=s*(1-r),w2=s*r,w3=(1-s)*r
    return [a[0]*w0+b[0]*w1+c[0]*w2+d[0]*w3,a[1]*w0+b[1]*w1+c[1]*w2+d[1]*w3,a[2]*w0+b[2]*w1+c[2]*w2+d[2]*w3]
   }
   for(let j=0;j<nv;j++){
    const r0=j/nv,r1=(j+1)/nv
    for(let i=0;i<nu;i++){
     const s0=i/nu,s1=(i+1)/nu
     const p0=pt(s0,r0),p1=pt(s1,r0),p2=pt(s1,r1),p3=pt(s0,r1)
     v(p0,wu*s0,wv*r0);v(p1,wu*s1,wv*r0);v(p2,wu*s1,wv*r1)
     v(p2,wu*s1,wv*r1);v(p3,wu*s0,wv*r1);v(p0,wu*s0,wv*r0)
    }
   }
   return
  }
 }
 v(a,0,0);v(b,wu,0);v(c,wu,wv)
 if(d){v(c,wu,wv);v(d,0,wv);v(a,0,0)}
}
function box(x,y,z,w,l,h,col,windows=0,cap=col){
 const a=x-w/2,b=y-l/2,c=x+w/2,d=y+l/2
 let p=[world(a,b,z),world(c,b,z),world(c,d,z),world(a,d,z)],q=p.map(([a,b])=>[a,b,z+h])
 for(let j=0;j<4;j++){
 let side=j%2?l:w,n=(j+1)%4, dot=[sinR-cosR,-cosR-sinR,cosR-sinR,cosR+sinR][j]
 face(p[j],p[n],q[n],q[j],col,.835+dot*.101,windows?max(1,round(side/4.5)):0,windows)
 }
 face(...q,cap,1)
 // Architectural 3D relief: stepped granite plinth, corner pilasters, rhythmic bay piers, floor stringcourses & crown cornice
 if(windows>=2&&w>=10&&l>=6.5&&h>=7&&identity>=0){
  const savedSurf=surface;surface=0
  const bandCol=tint(col,.93),plinthCol=tint(col,.74),trimCol=tint(col,1.05),pierCol=tint(col,.95)
  const addRectBand=(pad,zz,hh,cWall,cTop)=>{
   let r0=[world(a-pad,b-pad,zz),world(c+pad,b-pad,zz),world(c+pad,d+pad,zz),world(a-pad,d+pad,zz)]
   let r1=r0.map(([ux,uy])=>[ux,uy,zz+hh])
   for(let j=0;j<4;j++){let n=(j+1)%4;face(r0[j],r0[n],r1[n],r1[j],cWall,.89)}
   // Hollow perimeter top ledge only (never a solid plate spanning the building interior!)
   const rim=min(min(w,l)*.22,pad+.18)
   const i1=[world(a-pad+rim,b-pad+rim,zz+hh),world(c+pad-rim,b-pad+rim,zz+hh),world(c+pad-rim,d+pad-rim,zz+hh),world(a-pad+rim,d+pad-rim,zz+hh)]
   for(let j=0;j<4;j++){let n=(j+1)%4;face(r1[j],r1[n],i1[n],i1[j],cTop,.98)}
  }
  // 1. Stepped ground stone plinth & water-table cap
  if(z<.45){
   addRectBand(.15,z,.52,plinthCol,tint(col,.85))
   addRectBand(.20,z+.52,.13,trimCol,trimCol)
  }
  // 2. Intermediate horizontal floor-slab stringcourse cornices
  const stepF=h/windows,strideF=windows>7?2:1
  for(let f=strideF;f<windows;f+=strideF){
   const fz=z+f*stepF-.09
   addRectBand(.15,fz,.22,bandCol,trimCol)
  }
  // 3. Double-stepped roofline crown cornice molding
  addRectBand(.17,z+h-.36,.16,bandCol,trimCol)
  addRectBand(.25,z+h-.20,.20,trimCol,tint(cap,1.04))
  // 4. Sculpted corner stone pilasters + rhythmic vertical bay piers aligned strictly to window mullions
  const pw=clamp(min(w,l)*.042,.40,.78)
  const addPier=(px,py,uw,ul,ph)=>{
   let q0=[world(px-uw/2,py-ul/2,z),world(px+uw/2,py-ul/2,z),world(px+uw/2,py+ul/2,z),world(px-uw/2,py+ul/2,z)]
   let q1=q0.map(([ux,uy])=>[ux,uy,z+ph])
   for(let j=0;j<4;j++){let n=(j+1)%4;face(q0[j],q0[n],q1[n],q1[j],pierCol,.86+(j%2)*.08)}
   face(...q1,trimCol,.98)
  }
  for(let sx of [-1,1])for(let sy of [-1,1]){
   addPier(x+sx*(w*.5+.01),y+sy*(l*.5+.01),pw,pw,h-.18)
  }
  const colsW=max(1,round(w/4.5))
  if(colsW>=4){
   const stepC=colsW>=9?3:2
   for(let i=stepC;i<colsW;i+=stepC){
    const px=a+w*(i/colsW)
    for(let sy of [-1,1])addPier(px,y+sy*(l*.5+.04),.34,.22,h-.22)
   }
  }
  const colsL=max(1,round(l/4.5))
  if(colsL>=4){
   const stepC=colsL>=9?3:2
   for(let i=stepC;i<colsL;i+=stepC){
    const py=b+l*(i/colsL)
    for(let sx of [-1,1])addPier(x+sx*(w*.5+.04),py,.22,.34,h-.22)
   }
  }
  surface=savedSurf
 }
}
function pitched(x,y,z,w,l,h,col){
 let a=x-w/2,b=y-l/2,c=x+w/2,d=y+l/2,u=min(w,l)*.32
 let p=[world(a,b,z),world(c,b,z),world(c,d,z),world(a,d,z)]
 let v=w>l?world(a+u,y,z+h):world(x,b+u,z+h),k=w>l?world(c-u,y,z+h):world(x,d-u,z+h)
 if(w>l){
 face(p[0],p[1],k,v,col,.77);face(p[1],p[2],k,null,col,.86);face(p[2],p[3],v,k,col);face(p[3],p[0],v,null,col,1.06)
 }else{
 face(p[0],p[1],v,null,col,.77);face(p[1],p[2],k,v,col,.82);face(p[2],p[3],k,null,col,.97);face(p[3],p[0],v,k,col,1.08)
 }
}

let surface=0,siteBounds=[]
class Solid{
 constructor(n=2097152){this.a=new Float32Array(n);this.length=0}
 push(a,b,c,d,e,f,g,h,k){
 let i=this.length,v=this.a
 if(i+9>v.length){let o=new Float32Array(v.length*2);o.set(v);v=this.a=o}
 v[i]=a;v[i+1]=b;v[i+2]=c;v[i+3]=d;v[i+4]=e;v[i+5]=f;v[i+6]=g;v[i+7]=h;v[i+8]=k
 this.length+=9
 }
 take(){return this.a.subarray(0,this.length)}
}
function tint(c,f){return (min(255,round((c>>16)*f))<<16)|(min(255,round((c>>8&255)*f))<<8)|min(255,round((c&255)*f))}
function material(type,...args){
 const last=surface;surface=type;box(...args);surface=last
}
function flat(x,y,z,w,h,c,cols=0,rows=0,style=0,reverse=false){
 let q=reverse?-1:1;let a=surface;surface=style
 face(world(x-w*q/2,y,z),world(x+w*q/2,y,z),world(x+w*q/2,y,z+h),world(x-w*q/2,y,z+h),c,1,cols,rows)
 surface=a
}
// Reserve the unused centre of the 2048² atlas for the signs one can
// walk right up to. These get four times the horizontal pixel count.
const largeSigns=[
 [246,247,240,228,229,237,2,5],
 [246,22,23,9,230,18,0,2],
 [246,7,234,235,242,243,15,12],
 [246,0,10,6,12,14,16,21]]
function sign(x,y,z,w,h,slot,rev=false){
 let id=identity,j=largeSigns[ci].indexOf(slot);identity=j<0?slot:144+j
 flat(x,y,z,w,h,0xffffff,-1,-1,0,rev);identity=id
}
function rod(x,y,z,b,t,r,c,num=9){
 let v=(j,u,e)=>world(x+u*cos(j*2*pi/num),y+u*sin(j*2*pi/num),z+e)
 for(let i=0;i<num;i++){
 let a=v(i,b,0),d=v(i+1,b,0),p=v(i+1,t,r),q=v(i,t,r)
 face(a,d,p,q,c,.81+.17*sin((i+.5)*2*pi/num-.7))
 face(p,q,world(x,y,z+r),null,c)
 }}
function beam(a,b,w,c){
 let x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],d=hypot(x,y),l=hypot(d,z)||1
 let u=d?y/d:1,v=d?-x/d:0
 // Both cross-section axes are perpendicular to the beam, including on stairs.
 let h=[u*w/2,v*w/2,0],k=[v*z*w/(2*l),-u*z*w/(2*l),d*w/(2*l)]
 function vertex(p,m,n){return world(p[0]+m*h[0]+n*k[0],p[1]+m*h[1]+n*k[1],p[2]+n*k[2])}
 let j=[[-1,-1],[-1,1],[1,1],[1,-1]],a1=j.map(s=>vertex(a,...s)),b1=j.map(s=>vertex(b,...s))
 for(let i=0;i<4;i++)face(a1[i],a1[(i+1)%4],b1[(i+1)%4],b1[i],c,[.7,1,.86,.57][i])
 if(w>=.083){face(...a1,c,.73);face(...b1,c,.78)}
}
function glass(x,y,z,w,l,h,cols,rows,c=0x52788a){
 let saved=surface;surface=2
 for(let e of [-1,1]){
 flat(x,y+e*l/2,z,w,h,c,cols,rows,2,e<0)
 let xx=x+e*w/2
 face(world(xx,y-l/2,z),world(xx,y+l/2,z),world(xx,y+l/2,z+h),world(xx,y-l/2,z+h),c,.85,max(1,round(cols*l/w)),rows)
 }
 surface=saved
 face(world(x-w/2,y-l/2,z+h),world(x+w/2,y-l/2,z+h),world(x+w/2,y+l/2,z+h),world(x-w/2,y+l/2,z+h),0xc6cccb)
}
function cap(x,y,z,w,l,col=0xeaebdf,shade=0xb4bab5){
 box(x,y,z,w+.92,l+.92,.46,col,0,shade)
 if(w>10&&l>8)box(x,y,z+.34,w-.52,l-.52,.13,tint(shade,.88),0,tint(shade,.84))
 for(let e of [-1,1]){
 box(x,y+e*l/2,z+.42,w+.50,.38,.72,col)
 box(x,y+e*l/2,z+1.12,w+.66,.52,.15,tint(col,1.06))
 box(x+e*w/2,y,z+.42,.38,l-.12,.72,col)
 box(x+e*w/2,y,z+1.12,.52,l+.14,.15,tint(col,1.06))
 }
 if(w>=14&&l>=10){
  for(let sx of [-1,1])for(let sy of [-1,1]){
   box(x+sx*w*.5,y+sy*l*.5,z+.42,.68,.68,.92,tint(col,.96),0,tint(col,1.08))
  }
 }
}
function doors(x,y,z,w,h,count=3,mirror=1){
 // Deep recessed entrance vestibule + glowing lobby transom + metallic door mullions & handles + cantilevered glass-steel canopy with diagonal tie-rods
 flat(x,y-.34*mirror,z,w+.16,h,0x1d2830,0,0,0,mirror<0)
 flat(x,y-.02*mirror,z,w,h,0x305161,count*2,1,2,mirror<0)
 // Subtle warm interior lobby soffit light band
 box(x,y-.14*mirror,z+h-.16,w*.88,.22,.08,0xf6e6be)
 for(let i=0;i<=count;i++){
 let a=x+w*(i/count-.5)
 box(a,y+.08*mirror,z,.14,.22,h,0xdcdbd4)
 if(i<count){
  for(let e of [-1,1])box(a+w/(count*2)+e*.13,y+.17*mirror,z+h*.30,.048,.09,h*.28,0xeae6dc)
  box(a+w/(count*2),y+.10*mirror,z+h*.44,w/count-.12,.10,.06,0xb7bab5)
 }}
 // Granite entrance sill & transom bar
 box(x,y+.14*mirror,z,w+.32,.46,.09,0xb4b1a6)
 box(x,y+.07*mirror,z+h*.76,w+.06,.22,.12,0xb8bab2)
 // Sleek cantilevered architectural entrance canopy + glass top + steel tie-rods
 const canD=clamp(w*.14,.68,1.15)
 box(x,y+(canD*.5+.04)*mirror,z+h-.12,w+.56,canD,.18,0x495358)
 box(x,y+(canD*.5+.06)*mirror,z+h+.06,w+.66,canD+.10,.07,0xd9d7ce)
 if(w>=3.2){
  for(let s of [-1,1]){
   const rx=x+s*(w*.36)
   beam([rx,y+.04*mirror,z+h+.88],[rx,y+(canD*.88)*mirror,z+h+.04],.055,0x6e787e)
  }
 }
}
let walkStairs=[]
function stairs(x,y,z,w,count,step,depth,stone=0xc7c5bc,mirror=1){
 const [u,v]=world(x,y)
 walkStairs.push({x:u,y:v,c:cosR,s:sinR,width:w/2,length:depth*count,side:mirror,base:z,rise:step*count})
 for(let j=0;j<count;j++){
 let ht=(count-j)*step,yy=y+(j+.5)*depth*mirror
 box(x,yy,z,w,depth+.01,ht,stone,0,tint(stone,1.12))
 flat(x,yy+(depth/2+.021)*mirror,z+ht-.055,w,.05,0x878986)
 }}
function rails(a,b,z,h,segments,c=0x596266){
 let u=(b[0]-a[0])/segments,v=(b[1]-a[1])/segments
 for(let j=0;j<=segments;j++)box(a[0]+j*u,a[1]+j*v,z,.083,.083,h,c)
 for(let dh of [.34,.69,1])beam([a[0],a[1],z+dh*h],[b[0],b[1],z+dh*h],dh===1?.115:.057,c)
}
function facadeRoof(x,y,w,l,h,col){
 let ht=clamp(min(w,l)*.186,1.25,5.2)
 box(x,y,h-.26,w+1.46,l+1.46,.46,0xe4decf,0,0x606a69)
 box(x,y,h+.14,w+1.68,l+1.68,.12,tint(col,.82))
 surface=4;pitched(x,y,h+.22,w+1.66,l+1.66,ht,col);surface=0
 if(w>l){
  let rl=max(.36,w-.64*l)
  box(x,y,h+ht+.12,rl,.48,.32,tint(col,.72))
  for(let e of [-1,1])box(x+e*(rl*.5+.08),y,h+ht+.18,.34,.58,.46,tint(col,.64))
  if(w>=36&&l>=12)for(let s of [-1,1])for(let u of [-w*.24,w*.24]){
   box(x+u,y+s*l*.22,h+ht*.34,2.4,1.7,1.45,0xe6dfd0)
   box(x+u,y+s*l*.22,h+ht*.34+1.42,2.7,1.95,.28,tint(col,.8))
  }
 }else{
  let rl=max(.36,l-.64*w)
  box(x,y,h+ht+.12,.48,rl,.32,tint(col,.72))
  for(let e of [-1,1])box(x,y+e*(rl*.5+.08),h+ht+.18,.58,.34,.46,tint(col,.64))
 }
}
function canopy(x,y,z,w,l,c=0xdddfd4){
 box(x,y,z,w,l,.3,c)
 box(x,y,z+.28,w+.16,l+.16,.09,tint(c,.82))
 face(world(x-w/2,y-l/2,z),world(x+w/2,y-l/2,z),world(x+w/2,y+l/2,z),world(x-w/2,y+l/2,z),0x888d87)
}
function mechanical(x,y,w,l,z){
 if(w<7||l<7)return
 // 1. Stairwell / elevator penthouse with roof overhang, access door & exhaust louvers
 let a=clamp(w*.26,3.8,10.2),b=clamp(l*.27,3.1,6.6)
 const px=x-w*.19,py=y-l*.15
 box(px,py,z,a,b,2.35,0xd7d9d2)
 box(px,py,z+2.30,a+.48,b+.48,.28,0xf2eee6)
 box(px-a*.22,py+b*.5+.04,z,.96,.12,1.92,0x49555c)
 flat(px+a*.12,py+b/2+.03,z+.62,a*.52,1.08,0x5b676d,max(2,round(a*.8)),1,2)
 // 2. Architectural skylight glass monitor on large halls
 if(w>=24&&l>=15){
  let sw=clamp(w*.24,5.2,11.2),sl=clamp(l*.22,3.4,6.4)
  box(x+w*.08,y-l*.10,z,sw,sl,.46,0xcad0cf)
  box(x+w*.08,y-l*.10,z+.46,sw-.42,sl-.42,.62,0x4f7487,0,0x7aa2b6)
  for(let m=-2;m<=2;m++)box(x+w*.08+m*sw*.20,y-l*.10,z+1.06,.16,sl-.24,.12,0xe3e7e5)
 }
 // 3. Tilted solar photovoltaic panel array on modern mid/large roofs
 if(w>=20&&l>=12){
  const rows=l>=20?2:1,cols=min(4,max(2,Math.floor(w/10)))
  for(let r=0;r<rows;r++){
   const sy=y+l*.16-r*2.8
   for(let c=0;c<cols;c++){
    const sx=x-w*.08+c*2.75
    if(sx>x+w*.38)continue
    box(sx,sy,z,.14,.14,.42,0x8b9599)
    box(sx,sy-.45,z,.14,.14,.86,0x8b9599)
    const p0=world(sx-1.12,sy+.48,z+.40),p1=world(sx+1.12,sy+.48,z+.40)
    const p2=world(sx+1.12,sy-.52,z+.90),p3=world(sx-1.12,sy-.52,z+.90)
    face(p0,p1,p2,p3,0x274662,1.06)
    face(p3,p2,p1,p0,0x55646e,.72)
   }
  }
 }
 if(w<16)return
 // 4. Industrial HVAC chiller bank + connecting galvanized duct run
 const chCount=min(4,Math.floor(w/12))
 for(let k=0;k<chCount;k++){
  let u=x+w*.24-k*2.55,v=y+l*.22
  box(u,v,z,2.04,1.82,1.22,0xa5b0b3,0,0xd4d8d4)
  box(u,v+.92,z+.24,1.46,.09,.68,0x546268)
  rod(u,v,z+1.22,.70,.70,.16,0x434f54,8)
  rod(u,v,z+1.36,.52,.52,.06,0x2a3338,8)
 }
 if(chCount>=2){
  const dx0=x+w*.24-(chCount-1)*2.55,dx1=x+w*.24
  box((dx0+dx1)*.5,y+l*.22-1.15,z+.38,(dx1-dx0)+1.6,.56,.48,0xbec6c8,0,0xd6dcde)
 }
}
function mainBuilding(p){
 let brick=0xce7758,limestone=0xd3cec0,sill=0xf1ecdb,base=0xaaa9a4,slate=0x4d565c
 function section(x,y,w,l,h,n,cols){
 let step=(h-1.45)/n
 function corniceRing(x,y,z,w,l,h,col){
  const rim=min(min(w,l)*.18,1.15)
  box(x,y-l/2+rim/2,z,w,rim,h,col)
  box(x,y+l/2-rim/2,z,w,rim,h,col)
  if(l>rim*2.05){
   box(x-w/2+rim/2,y,z,rim,l-rim*2,h,col)
   box(x+w/2-rim/2,y,z,rim,l-rim*2,h,col)
  }
 }
 box(x,y,0,w+.68,l+.68,1.45,base)
 material(3,x,y,1.44,w+.17,l+.17,step*2,limestone,2)
 let z=1.44+step*2
 material(1,x,y,z,w,l,(n-3)*step,brick,n-3)
 corniceRing(x,y,z-.16,w+.88,l+.88,.34,sill)
 material(3,x,y,h-step,w+.23,l+.23,step,0xeee8d9,1)
 corniceRing(x,y,h-step-.14,w+.65,l+.65,.28,0xb0aa9d)
 corniceRing(x,y,h-step+.14,w+.91,l+.91,.28,sill)
 corniceRing(x,y,h-.5,w+1,l+1,.39,0xb6afa2)
 corniceRing(x,y,h-.12,w+1.4,l+1.4,.47,sill)
 cap(x,y,h+.35,w,l,0xc3bcac,0xa5a6a1)
 for(let e of [-1,1]){
 let front=y+e*(l/2+.19),north=ci===0&&p.id===0&&e<0
 if(north){
  // Only the two edge bays show beside the projecting portico.
  const center=x===0,bays=center?1:cols
  for(let u of center?[-w*5/12,w*5/12]:[x])
   for(let [j,rows,c] of [[0,2,0xdddcd4],[2,n-3,0xd8643d],[n-1,1,0xf2efe7]])
    flat(u,front,j*step+1.45,w*bays/cols,rows*step,c,j===2?0:bays,j===2?0:rows,j===2?1:3,true)
 }else for(let j=0;j<n;j++)flat(x,front,j*step+1.45,w,step,j<2?0xd4d0c6:j===n-1?0xf0eee7:0xcb7054,cols,1,j>1&&j<n-1?1:3,e<0)
 for(let col=0;col<cols;col++){
 let px=x-w*.5+(col+.5)*w/cols
 for(let j=0;j<n;j++){
 let zz=j*step+1.45
 // These upper sills would be entirely inside the north projection.
 if(north&&x===0&&col>0&&col<cols-1&&j>0)continue
 if(north&&j>1&&j<n-1&&abs(px)>17){
  let a=col*7+j*(col+3)+(x>0?1:0),shade=[0x4c6c79,0xc0d3d8,0x1e3547,0x7197b0,0x517085][a%5]
  flat(px,front-.012,zz+.191*step,w/cols*.621,.619*step,0xd4cdc1)
  // Whole UV cells vary the existing glass seed without moving the mullions.
  const start=geometry.length
  strip(px,front-.022,zz+.205*step,w/cols*.575,.579*step,1,1,shade,true)
  for(let i=start+6;i<geometry.length;i+=9)geometry.a[i]+=a%13
 }
 box(px,front+e*.145,zz+.19*step-.07,w/cols*.65,.43,.14,0xd5d3c4,0,0xf5efe0)
 if(e>0&&j>1&&j<n-1)box(px,front+e*.08,zz+.81*step,w/cols*.663,.22,.115,0xa96852)
 }}
 for(let n of [-1,1])box(x+n*(w*.5-.53),front+e*.23,1,.13,.19,h-.9,0xa7a9a2)
 }}
 section(0,0,43,30,36.4,7,6)
 for(let s of [-1,1]){
 section(s*59.4,-2,75.7,22,31.55,6,15)
 section(s*104.25,-.24,14.1,27.6,32,6,3)
 for(let k=0;k<6;k++)box(s*(25.9+12.3*k),9.48,1,.29,.29,30.4,0xb4afa6)
 box(s*61,-1,32.45,14,7.8,1.3,0xc7c1b5,0,0xe1dace)
 }
 box(0,15.5,1.45,26.8,2.8,34.83,0xb96b4e)
 flat(0,16.94,1.45,26.7,9.94,0xbbb8ad,3,2,3)
 flat(0,16.94,11.39,26.7,19.95,0xd27b5d,3,4,1)
 flat(0,16.94,31.3,26.7,5,0xf1efe8,3,1,3)
 for(let x of [-12.65,-4.24,4.24,12.65]){
 material(1,x,17.32,11.36,1.62,1.05,19.54,0xcc704f)
 box(x,17.32,11.46,1.99,1.62,.46,sill)
 box(x,17.28,30.78,1.9,1.43,.41,limestone)
 }
 for(let y of [30.97,31.62,36.12,36.72]){
 box(0,16.25,y,27.8,3.86,.38,y===31.62||y===36.72?sill:0xb5b2a9)
 }
 for(let j=0;j<5;j++)for(let i=-1;i<=1;i++)box(i*8.9,17.17,12.3+4.99*j,6,.57,.14,sill)
 box(0,19,0,31.9,7.4,1.53,0xb8b5ad,0,0xe3ddce)
 stairs(0,22.7,0,32.3,9,.17,.39,0xbebcb6)
 for(let s of [-1,1]){
 box(17.64*s,20.65,0,3,11.6,2.36,0xa5a6a4)
 box(17.64*s,20.65,2.33,3.24,11.7,.22,0xd9d4c9)
 for(let i=0;i<8;i++)box(s*(16.44+i*.34),26.47,1.12,.022,.04,.87,0xab8662)
 }
 for(let i=-1;i<=1;i++){
 let x=8.42*i
 box(x,17.09,1.52,7.8,.32,9.87,0xaba99f)
 doors(x,17.32,1.54,6.05,3.95,3)
 box(x,17.64,5.52,6.47,.91,.23,0xbebba9)
 flat(x,17.28,6.36,6.42,4.26,0xa9a8a3,1,1,3)
 }
 for(let x of [-12.65,-4.24,4.24,12.65]){
 material(5,x,20.54,1.52,1.65,1.78,10.16,0xbfc0bc)
 box(x,20.54,1.52,1.98,2.03,.46,0xa7a7a0)
 box(x,20.54,10.74,2,2,.39,0xcccac2)
 box(x,20.54,11.1,2.56,2.46,.32,0xdedbd1)
 box(x,21.49,8.72,.25,.36,.5,0x635c50)
 box(x,21.72,8.86,.32,.34,.7,0xffdf98)
 }
 canopy(0,19.25,11.36,28.78,6.37,0xcccac2)
 material(5,0,19.23,11.68,28.41,6.01,1.21,0xc3c0bb)
 box(0,19.22,12.85,28.95,6.55,.23,0xe5e1d5)
 rails([-13.55,22.32],[13.55,22.32],13.08,2.01,15,0x939a9a)
 sign(0,22.58,13.21,23.42,2.24,247)
 for(let j=0;j<6;j++)for(let a of [-1,1]){
 let x=(j-2.5)*6.04+a*.79
 box(x,17.58,37.01,.087,.11,2.56,0x76675e)
 beam([x,17.58,37.07],[x,13.72,37.02],.12,0x80776a)
 }
 sign(0,17.89,37.92,37,5.02,246)
 box(0,-6,37.16,15,5.2,1.5,0xc7c6bd,0,0xddd9d1)
}


function labTower(p){
 let {w,l,z:h}=p,t=.69
 let stone=0xe4ddce,steel=0x365665,grey=0xa1acb1
 let a=w*t,b=l*.69,nfl=19
 box(0,0,0,w,l,.95,0xaaa39a)
 glass(0,0,.95,w,l,14,Math.ceil(w/2.1),3,steel)
 cap(0,0,14.9,w,l)
 glass(0,0,11.9,a,b,h-12,round(a/2.05),nfl-3,0x527789)
 for(let i=3;i<nfl;i++){
 let zz=11.8+(h-12)*(i-3)/(nfl-3)
 box(0,0,zz,a+.29,b+.29,.42,grey,0,0x9ba1a1)
 }
 for(let e of [-1,1]){
 for(let j of [-1,1]){
 box(e*a*.453,j*b*.49,11.6,a*.085,1.09,h-10,stone)
 box(e*a*.49,j*b*.365,11.6,1.22,b*.3,h-10,stone)
 }
 let wcore=6.2
 box(0,e*(b*.5+.11),11.7,wcore,1.05,h-9,0xd5cebf)
 box(e*a*.5,0,11.68,1.32,4.2,h-10,0xdfd8cc)
 for(let i=-6;i<=6;i++)if(abs(i)>1){
 box(i*a/15,e*(b*.5+.32),12,.21,.9,h-12,0xf1eee6)
 box(e*(a*.5+.24),i*b/15,12,.78,.19,h-12,0xf0f1ee)
 }
 for(let k=0;k<4;k++)box(0,e*(b*.5+.65),h-4.4+k*.94,wcore*.86,.13,.36,steel)
 for(let x=-5;x<=5;x++)box(x*w/11,e*(l*.5+.21),.45,.5,.56,11.81,stone)
 doors(0,e*(l*.5+.53),.4,9.5,4.3,4,e)
 canopy(0,e*(l*.5+1.4),4.95,14.3,3.4,0x8c9b9b)
 sign(0,e*(l*.5+.68),5.38,17,2.13,p.id,e<0)
 }
 cap(0,0,h,a,b,stone)
 box(0,0,h+.67,a*.76,b*.79,2.8,grey,0,0xd7dcdb)
 mechanical(0,0,a*.68,b*.72,h+3.49)
 for(let j=0;j<3;j++)box(0,0,h+2.9+j*.62,a+.86,b+1.68,.23,0xe8e6dc)
}
// White Egret Bridge. The lower edges of the three soffits stay open over
// the lake. Use the same piecewise-linear profile for the deck and footfall.
function lotusProfile(t){
 t=clamp(t,0,1)
 const f=clamp((t-.193)/.807,0,1)
 return .64*(1-f)+.579*sin(pi*f)+.04*f
}
const bridgeSections=60
function bridgeProfile(t){return .055+2.43*sin(clamp(t,0,1)*pi)}
function bridgeHeight(u){
 const f=clamp(u,0,1)*bridgeSections,i=Math.floor(f),part=f-i
 return bridgeProfile(i/bridgeSections)*(1-part)+bridgeProfile((i+1)/bridgeSections)*part
}
function egretBridge(){
 origin(448,477,0,places[5].id)
 const stone=0x686d6b,white=0xf2efe5,edge=0xdedcd2,pier=0x555c59
 const deck=x=>bridgeHeight((x+25)/50)
 function postLamp(x,y,z){
  const black=0x222b2e,trim=0x404a4d,pole=0x929d9d
  rod(x,y,z,.145,.102,.29,trim,8)
  rod(x,y,z+.267,.081,.064,2.08,pole,8)
  rod(x,y,z+2.247,.109,.115,.198,trim,8)
  rod(x,y,z+2.42,.115,.25,.21,black,8)
  // Shallow dark bonnet above a round opal diffuser.
  rod(x,y,z+2.58,.147,.245,.135,0xcabfa5,12)
  rod(x,y,z+2.71,.245,.281,.148,0xf6e4bc,12)
  rod(x,y,z+2.858,.281,.238,.196,0xfcecc9,12)
  rod(x,y,z+3.05,.238,.124,.101,0xe3dbbf,12)
  for(let j=0;j<4;j++){
   const a=j*pi/2+pi/4
   beam([x+.184*cos(a),y+.184*sin(a),z+2.49],[x+.421*cos(a),y+.421*sin(a),z+3.146],.04,black)
  }
  rod(x,y,z+3.135,.442,.438,.09,black,8)
  rod(x,y,z+3.25,.438,.108,.114,trim,8)
  rod(x,y,z+3.32,.093,.048,.056,black,7)
 }
 function soffitLevel(x){
  let side=abs(x),t=side<7.4?x/6.82:(side-12.26)/4.35
  return -.32+(side<7.4?2.1:1.52)*sqrt(max(0,1-t*t))
 }
 for(let i=0;i<bridgeSections;i++){
  let x=i*50/bridgeSections-25,y=(i+1)*50/bridgeSections-25,z=deck(x),h=deck(y)
  let c=soffitLevel(x),d=soffitLevel(y)
  for(let k=-3;k<=2;k++){
   let a=k*1.38,b=a+1.38
   const tone=[0xcac9c1,0xc4c4bd,0xbcbeb9,0xd3d0c6][(i*7+k*k+i*k+19)%4]
   face(world(x,a,z),world(y,a,h),world(y,b,h),world(x,b,z),tone)
   // Narrow flush joints follow the same linear deck segments as footfall.
   const seam=(u,v)=>world(x+(y-x)*u,v,z+(h-z)*u+.006)
   face(seam(0,a),seam(.027,a),seam(.027,b),seam(0,b),0x8c8d88)
   face(seam(0,a),seam(1,a),seam(1,a+.023),seam(0,a+.023),0x989a96)
  }
  face(world(x,-4.12,c),world(x,4.12,c),world(y,4.12,d),world(y,-4.12,d),0x636864)
  for(let e of [-1,1]){
   const q=4.13*e,run=abs((x+y)/2)<16.66
   // Splayed, individually shaded voussoirs follow the existing soffit.
   // Clamp their extrados below the coping where the deck is thin.
   const ring=(t,u,f)=>{
    const p=x+(y-x)*t,v=c+(d-c)*t
    const slope=(soffitLevel(p+.19)-soffitLevel(p-.19))/.38
    return world(p-u*clamp(slope,-1,1)*.15,q+f*e,v+u*min(.386,z+(h-z)*t-v-.21))
   }
   face(world(x,q,z),world(x,q,c),world(y,q,d),world(y,q,h),0x9c9d93,e<0?.84:1)
   const rows=max(1,Math.ceil(((z+h-c-d)*.5-.19)/.41))
   for(let j=0;j<rows;j++){
    const node=(u,k)=>{
     const f=k/rows,t=u+.177*sin(i*4.1+u*4.1+k*3)
     const a=c+(d-c)*t,b=z+(h-z)*t-.15
     return world(x+(y-x)*t,q+e*.028,a+(b-a)*f+.112*sin(i*7+u*7+k)*sin(pi*f))
    }
    const a=node(.024,j+.045),b=node(.976,j+.045),r=node(.976,j+.95),l=node(.024,j+.95)
    const shade=.68+.28*abs(sin(i*31+j*19))
    face(a,b,r,null,stone,shade)
    face(a,r,l,null,stone,shade+.112*cos(i+j*7))
   }
   if(run){
    face(ring(0,0,.061),ring(1,0,.061),ring(1,1,.061),ring(0,1,.061),0x727572)
    for(let j=0;j<2;j++){
     const a=j*.5+.018,b=a+.464
     face(ring(a,0,.087),ring(b,0,.087),ring(b,1,.087),ring(a,1,.087),0xb5b6ab,.84+.153*abs(sin(i*7+j*11)))
    }
    beam([x,q+.07*e,c],[y,q+.07*e,d],.121,0xadafa6)
   }
   beam([x,q,z-.117],[y,q,h-.117],.229,0xd9dad1)
  }
 }
 for(let e of [-1,1]){
  let q=e*4.09
  for(let i=0;i<=24;i++){
   let x=50*i/24-25,z=deck(x),y=x+50/24,h=deck(y)
   box(x,q,z-.09,.311,.369,1.25,white)
   box(x,q,z-.057,.44,.51,.236,edge)
   box(x,q,z+1.1,.38,.416,.137,white)
   box(x,q,z+1.23,.335,.393,.071,edge)
   rod(x,q,z+1.29,.194,.157,.12,white,8)
   rod(x,q,z+1.409,.175,.081,.094,edge,8)
   for(let s of [-1,1]){
    box(x,q+s*.191,z+.281,.212,.031,.676,0x979e99)
    box(x,q+s*.213,z+.316,.162,.023,.603,edge)
   }
   if(i<24){
    for(let [u,w,c] of [[.086,.217,0xafb2ab],[.272,.116,white],[.744,.151,edge],[1.054,.179,white]])beam([x,q,z+u],[y,q,h+u],w,c)
    for(let s of [-1,1]){
     const leaf=(t,u,r)=>[x+(y-x)*t,q+s*r,z+(h-z)*t+u]
     function panel(l,r,b,t,dep,c){face(world(...leaf(l,b,dep)),world(...leaf(r,b,dep)),world(...leaf(r,t,dep)),world(...leaf(l,t,dep)),c)}
     panel(.06,.94,.248,.77,.072,0xe9e7dd)
     panel(.124,.876,.354,.687,.076,0x979f9a)
     panel(.139,.861,.377,.667,.08,0xd4d4c9)
     // Shallow relief, with a dark bevel under the carved wave.
     const wave=(k,d,h)=>world(...leaf(.173+.654*k/12,.526+h+.088*sin(k*pi/4),d))
     for(let k=0;k<12;k++){
      face(wave(k,.085,-.046),wave(k+1,.085,-.046),wave(k+1,.109,-.016),wave(k,.109,-.016),0x959b94)
      face(wave(k,.109,-.016),wave(k+1,.109,-.016),wave(k+1,.085,.031),wave(k,.085,.031),white)
     }
    }
    for(let t of [.29,.71])box(x+(y-x)*t,q,z+(h-z)*t+.742,.134,.153,.307,white)
   }
   if(i%5===2)postLamp(x,q,z+1.28)
  }
  for(let x of [-7.35,7.35]){
   const z=deck(x)
   material(3,x,q,-.15,1.07,.51,z-.11,stone)
   box(x,q,-.12,1.29,.66,.47,pier)
   box(x,q,z-.42,1.2,.58,.22,0xa7aca5)
  }
  // The life buoy hangs outside the central span, clear of the walkway.
  const v=q+e*.342,z=deck(0)+.586
  for(let s of [-1,1]){
   beam([s*.21,q,z+.41],[s*.21,v,z+.41],.064,0x4f5b5a)
   beam([s*.21,v,z+.41],[s*.21,v,z+.21],.058,0x4f5b5a)
  }
  const pt=(k,r)=>[r*cos(k*pi/16),v,z+r*sin(k*pi/16)]
  for(let k=0;k<32;k++){
   beam(pt(k,.361),pt(k+1,.361),.142,(k+1)%8<2?white:0xf2531c)
   beam(pt(k,.465),pt(k+1,.465),.024,0xe9d6aa)
  }
 }
 origin(0,0)
}

// Lake crossings on the two official campus plans. The sections are
// illustrative. Width, rail position and foot height share the same polyline.
let shortBridge=null
function makeLakeCrossing(){
 shortBridge=null
 if(ci!==1&&ci!==2)return
 const jade=ci===1,points=jade?
  [[412.72,561.044],[427.5,564],[448.5,559.5],[457.79,554.545]]:
  [[445.38,430.477],[464.448,427.471]]
 const half=jade?2.06:2.74,p=places[jade?5:3]
 const lengths=[0],dirs=[],sides=[],spans=[]
 for(let i=1;i<points.length;i++){
  let [x,y]=points[i-1],[u,v]=points[i],d=hypot(u-x,v-y)
  lengths.push(lengths.at(-1)+d)
  dirs.push([(u-x)/d,(v-y)/d])
 }
 for(let i=0;i<points.length;i++){
  let [a,b]=dirs[max(0,i-1)],[c,d]=dirs[min(dirs.length-1,i)],s=1+a*c+b*d
  sides.push([-(b+d)/s,(a+c)/s])
 }
 const length=lengths.at(-1),rise=jade?.823:.695
 const f=d=>.025+rise*sin(pi/2*clamp(min(d,length-d)/(jade?10.8:8.9),0,1))
 const rails=[[],[]],c=jade?0xe9e9e1:0xb5afa3,top=jade?0xf7f4e9:0xd5d1c5
 const start=geometry.length
 origin(0,0,0,p.id)
 for(let i=0;i<dirs.length;i++){
  const [x,y]=points[i],[dx,dy]=dirs[i],d=lengths[i+1]-lengths[i]
  const [a,b]=sides[i],[u,v]=sides[i+1],count=Math.ceil(d/1.87)
  const pt=(t,s,z=0)=>[x+dx*d*t+s*(a+t*(u-a)),y+dy*d*t+s*(b+t*(v-b)),z+f(lengths[i]+d*t)]
  spans.push({x,y,dx,dy,d,before:lengths[i]})
  for(let j=0;j<count*3;j++){
   const t=j/(count*3),q=(j+1)/(count*3)
   for(let e of [-1,1]){
    const w=e*half
    face(pt(t,0),pt(t,w),pt(q,w),pt(q,0),jade?(j%4===1?0xbebdb7:0xcccac1):j%4===1?0xc9b9a6:0xd4c6b3)
    face(pt(t,w),pt(t,w,-.36),pt(q,w,-.36),pt(q,w),jade?0x727973:0x8b8881)
    beam(pt(t,w,-.053),pt(q,w,-.053),.16,top)
   }
   beam(pt(t,-half),pt(t,half),.016,jade?0x93968f:0x9f9281)
   beam(pt(t,0),pt(q,0),.013,jade?0x8f938e:0x918778)
  }
  for(let e of [-1,1]){
   let vv=e*(half-.144)
   let rail=rails[(e+1)/2]
   for(let j=0;j<=count;j++){
    if(i&&j===0)continue
    const t=j/count,[xx,yy,h]=pt(t,vv)
    const dist=lengths[i]+t*d
    if(!jade&&dist>length-1.63)continue
    const lamp=jade&&(rail.length+2)%4===0
    const H=lamp?.672:1.171
    if(rail.length){
     const [px,py,pz]=rail.at(-1),P=(s,z)=>[px+(xx-px)*s,py+(yy-py)*s,pz+(h-pz)*s+z]
     for(let [z,w] of [[.129,.239],[.702,.119],[.966,.199]])beam(P(0,z),P(1,z),w,c)
     for(let w of [-.082,.082]){
      const panel=(k,z)=>{let [x,y,a]=P(k,z);return [x-dy*w,y+dx*w,a]}
      face(panel(.04,.211),panel(.96,.211),panel(.96,.687),panel(.04,.687),c,w*e>0?.92:1.02)
      const inner=(k,z)=>{let [x,y,a]=panel(k,z);return [x-dy*w*.17,y+dx*w*.17,a]}
      face(inner(.117,.272),inner(.883,.272),inner(.883,.596),inner(.117,.596),jade?0xbec5c1:0x958e87)
     }
     for(let u of [.11,.46,.54,.89]){
      let [m,n,k]=P(u,.727)
      box(m,n,k,.105,.111,.235,c)
     }
    }
    rail.push([xx,yy,h])
    rod(xx,yy,h,.145,.129,H,c,12)
    rod(xx,yy,h+H-.016,.133,.056,.086,top,10)
    if(lamp){
     rod(xx,yy,h+.56,.095,.078,1.892,0xbcc6c5,12)
     rod(xx,yy,h+2.408,.096,.189,.211,0x465359,12)
     rod(xx,yy,h+2.576,.176,.157,.466,0xfff6de,12)
     rod(xx,yy,h+3.042,.193,.067,.119,0x34454a,12)
     for(let k=0;k<3;k++)rod(xx,yy,h+2.991-.051*k,.178,.178,.022,0x596668,10)
    }
    if(j%3===1&&dist>4&&dist<length-4)rod(xx-dy*e*(-.312),yy+dx*e*(-.312),-.314,.227,.239,h+.18,0x969488,9)
   }
  }
 }
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
 shortBridge={points,half,spans,rails,f,length,owner:p,
  x0:min(...xs)-half,x1:max(...xs)+half,y0:min(...ys)-half,y1:max(...ys)+half}
 captureBlock(p,start)
 if(jade){
  // Low split stone at the waterline. Use the original bank normals,
  // leave both landings open and keep the stones on the water side.
  const bank=campus.water[0],first=geometry.length
  for(let i=0;i<bank.length;i++){
   const [x,y]=bank[i],[u,v]=bank[(i+1)%bank.length]
   const d=hypot(u-x,v-y)
   if(!d||min(y,v)<425||max(y,v)>584)continue
   const a=(u-x)/d,b=(v-y)/d,n=Math.ceil(d/1.24),step=d/n
   for(let j=0;j<n;j++){
    const t=(j+.5)*step,m=x+a*t,k=y+b*t
    if(abs(k-477)<6.4||shortBridgeLevel(m,k,1.45))continue
    const f=sin(13*i+17*j),g=cos(31*i+13*j)
    const w=.486+.133*f,h=.158+.051*g
    const p=(s,r,z)=>[m+a*s*step-b*r,k+b*s*step+a*r,z]
    const A=p(-.48,.01,h),B=p(.48,.01,h),C=p(.429,w+.08*g,h-.026),D=p(-.442,w-.08*g,h-.026)
    const E=p(-.49,w+.08,.045),F=p(.49,w+.07,.045)
    face(A,B,C,D,0xb8b6a8,.91+.127*f)
    face(D,C,F,E,0x838780,1+.138*g)
    face(E,F,p(.5,w+.13,-.1),p(-.5,w+.14,-.1),0x555f59)
    face(A,D,E,p(-.49,.01,-.043),0x898c85)
    face(B,C,F,p(.49,.01,-.043),0x787f79)
    face(A,B,p(.49,.01,-.043),p(-.49,.01,-.043),0x92968f)
   }
  }
  captureBlock(p,first)
 }
 origin(0,0)
}
function shortBridgeLevel(x,y,margin=0){
 const s=shortBridge
 if(!s||x<s.x0-margin||x>s.x1+margin||y<s.y0-margin||y>s.y1+margin)return 0
 let best=Infinity,pos
 for(let {x:u,y:v,dx,dy,d,before} of s.spans){
  const t=clamp((x-u)*dx+(y-v)*dy,0,d)
  let r=(x-u-dx*t)**2+(y-v-dy*t)**2
  if(r<best){best=r;pos=before+t}
 }
 if(best<(s.half+margin)**2)return s.f(pos)
 return 0
}
// Resolve contact in the normal direction. Sliding on a rotated rail by
// testing X and Y separately makes an orthogonal push drift toward a corner.
function bridgeContact(x,y){
 const b=shortBridge
 if(!b||x<b.x0-.8||x>b.x1+.8||y<b.y0-.8||y>b.y1+.8)return
 let limit=.565**2,hit
 for(const rail of b.rails)for(let i=1;i<rail.length;i++){
  const [a,c]=rail[i-1],[u,v]=rail[i],m=u-a,n=v-c
  const t=clamp(((x-a)*m+(y-c)*n)/(m*m+n*n),0,1)
  const dx=x-a-t*m,dy=y-c-t*n,r=dx*dx+dy*dy
  if(r>=limit)continue
  limit=r
  const len=sqrt(r)||.0001
  hit=[x+dx*(.568/len-1),y+dy*(.568/len-1)]
 }
 return hit
}

// Hu Bing Pond. The tiled water gallery and its landing are interpreted from
// the university's aerial view. Its location and dimensions are schematic.
const hubingWalk=[[632.9,676.5],[655.8,676.5],[655.8,707.4],[632.9,707.4]]
let waterPath=[],waterSupports=[]
function pondWalkHeight(x,y){
 if(ci!==0||x<630||x>660||y<673||y>711)return 0
 let z=0
 for(let s of waterPath){
  let dx=x-s.x,dy=y-s.y,u=dx*s.c+dy*s.s,v=dy*s.c-dx*s.s
  if(u>=-1.91&&u<=s.length+1.91&&abs(v)<1.93)z=max(z,s.height(clamp(u,0,s.length)))
 }
 return z
}
// Short runs of the existing west bank. Local +Y points into the pond.
function hubingBank(put){
 const ring=campus.water[0]
 for(let i=1;i<ring.length;i++){
  const [x,y]=ring[i-1],[u,v]=ring[i]
  if(max(x,u)>646||min(y,v)<652||max(y,v)>728)continue
  const a=Math.atan2(v-y,u-x),d=hypot(u-x,v-y),n=Math.ceil(d/1.78)
  for(let j=0;j<n;j++){
   const t=(j+.5)/n,b=y+t*(v-y)
   if(b<656||b>719||abs(b-676.5)<3.56||abs(b-707.4)<3.56)continue
   put(x+t*(u-x),b,a,d/n,j)
  }
 }
}
function hubingGallery(){
 waterPath=[];waterSupports=[]
 const stone=0xf8f7f0,soffitColor=0xebeae2,red=0x99382c,ochre=0xbc513a,trim=0x793126
 const p=places[1],floor=.557,bay=3.92
 function obstacle(x,y,w,l){
  const [u,v]=world(x,y)
  waterSupports.push({u,v,r:Math.atan2(sinR,cosR),w,l})
 }
 function support(x,v,z){
  box(x,v,-.15,.463,.485,z+.23,0x928f7f)
  box(x,v,z,.414,.426,.429,0xaaa99f)
  material(3,x,v,z+.415,.301,.306,3.19,stone)
  box(x,v,z+3.297,.436,.461,.28,soffitColor)
  box(x,v,z+3.529,.538,.57,.183,stone)
  obstacle(x,v,.37,.39)
 }
 function sidePanel(u,v,y){
  const h=1.205
  box((u+v)/2,y,floor+.047,v-u,.167,.241,0xc3c1b6)
  box((u+v)/2,y,h+.321,v-u,.183,.123,stone)
  for(let k=1;k<10;k++){
   let x=u+(v-u)*k/10
   box(x,y,floor+.278,.077,.09,.686,stone)
  }
  obstacle((u+v)/2,y,v-u,.17)
 }
 for(let [i,start] of hubingWalk.slice(0,-1).entries()){
  const [x,y]=start,[x1,y1]=hubingWalk[i+1],len=hypot(x1-x,y1-y),c=(x1-x)/len,s=(y1-y)/len
  const height=u=>.034+(floor-.034)*clamp((i===0?u:i===1?5:len-u)/4.6,0,1)
  origin(x,y,Math.atan2(s,c)/rad,p.id)
  waterPath.push({x,y,c,s,length:len,height})
  const n=Math.ceil(len/.53)
  for(let j=0;j<n;j++){
   let u=j*len/n,v=(j+1)*len/n,a=height(u),b=height(v)
   for(let side of [-1,1]){
    const f=side*1.94
    face(world(u,0,a),world(v,0,b),world(v,f,b),world(u,f,a),j%3?0xc4bcac:0xbfb7a5)
    face(world(u,f,a-.293),world(v,f,b-.293),world(v,f,b),world(u,f,a),0x9b9486)
    beam([u,f,a],[v,f,b],.071,0xe5d8c6)
   }
   beam([u,-1.92,a],[u,1.92,a],.018,0x9d927e)
  }
  const a=i===0?4.61:1.743,b=i===2?len-4.61:len-1.743
  const count=Math.ceil((b-a)/bay),step=(b-a)/count
  for(let e of [-1,1]){
   let q=e*1.72
   for(let k=0;k<=count;k++){
    const u=a+step*k
    support(u,q,floor)
    if(k<count)sidePanel(u,u+step,q)
   }
   const X=(a+b)/2,d=b-a
   slab(X,q,floor+3.48,d+.534,.326,.309,stone)
   const edge=e*1.952
   face(world(a,edge,.41),world(b,edge,.41),world(b,edge,.491),world(a,edge,.491),0xaa4631)
   beam([a-.58,e*2.24,floor+3.67],[b+.58,e*2.24,floor+3.67],.142,trim)
   face(world(a-.71,0,5.105),world(b+.71,0,5.105),world(b+.71,e*2.32,4.265),world(a-.71,e*2.32,4.265),red,e>0?1.01:.84)
   for(let k=0;k<=count*17;k++){
    let u=a-.69+(d+1.38)*k/(count*17)
    beam([u,0,5.145],[u,2.323*e,4.279],.071,k%4===1?0xa5402e:ochre)
   }
   for(let k=1;k<7;k++){
    let v=2.317*k/7,t=5.135-.826*k/7
    beam([a-.69,e*v,t],[b+.69,e*v,t],.028,trim)
   }
   for(let u of [a-.69,b+.69])face(world(u,0,5.105),world(u,e*2.32,4.265),world(u,0,4.265),null,soffitColor)
  }
  slab((a+b)/2,0,4.172,b-a+1.46,4.714,.104,soffitColor)
  beam([a-.69,0,5.127],[b+.69,0,5.127],.19,trim)
  // Only the ridge tips project beyond the soffit over the two ramps.
  // Keep their underside and footprint, returning to the low ridge inboard.
  if(i!==1){
   const u=i?b:a,s=i?1:-1
   beam([u+s*.872,0,5.562],[u+s*.435,0,5.562],.235,trim)
   const tip=(d,v,z)=>world(u+s*d,.104*v,z)
   for(let v of [-1,1])face(tip(.68,v,5.047),tip(.68,v,5.45),tip(.44,v,5.45),tip(-.19,v,5.047),red,.87+.13*v)
   face(tip(.68,-1,5.047),tip(.68,1,5.047),tip(.68,1,5.45),tip(.68,-1,5.45),trim)
   face(tip(.44,-1,5.45),tip(.44,1,5.45),tip(-.19,1,5.047),tip(-.19,-1,5.047),trim)
  }
  for(let j=0;j<count;j++){
   let u=a+(j+.5)*step
   box(u,0,4.061,.396,.43,.114,0x5b6258)
   soffit(u,0,4.053,.32,.339,0xffeed2)
  }
  // Outer banks of the two corner bays, leaving both inner passages open.
  if(i<2){
   box(len,0,-.067,3.93,3.93,.622,0xafa18d,0,0xc4bdaa)
   support(len+1.72,-1.72,floor)
   sidePanel(len-1.72,len+1.72,-1.72)
   origin(x1,y1,Math.atan2(s,c)/rad+90,p.id)
   sidePanel(-1.72,1.72,-1.72)
   slab(0,0,4.153,5.41,5.41,.314,stone)
   slab(0,0,4.42,5.66,5.66,.141,trim)
   const corner=(j,z,t)=>[t*3.17*cos(j*pi/2+pi*.25)*1.34,t*3.17*sin(j*pi/2+pi*.25)*1.34,z]
   for(let j=0;j<4;j++){
    function part(f,t){
     const z=4.56+1.105*(1-t)+.084*t**4*(2*f-1)**2
     const A=corner(j,z,t),B=corner(j+1,z,t)
     return A.map((q,k)=>q+(B[k]-q)*f)
    }
    for(let k=0;k<18;k++){
     let m=k/18,n=(k+1)/18
     for(let l=0;l<6;l++){
      let t=l/6,b=(l+1)/6
      face(world(...part(n,b)),world(...part(m,b)),world(...part(m,t)),l?world(...part(n,t)):null,red,.96+.131*sin(j*pi/2))
      beam(part(m,t),part(m,b),k===0?.148:.056,k===0?trim:ochre)
     }
     beam(part(m,1),part(n,1),.124,trim)
    }
   }
   // An open white frame follows the two outer lines of columns.
   for(let [u,v] of [[-1,-1],[-1,1],[1,-1]])box(u*1.72,v*1.72,4.45,.207,.207,1.57,stone)
   box(-1.72,0,5.97,.231,3.69,.204,stone)
   box(0,-1.72,5.97,3.46,.231,.204,stone)
  }
 }
 // A square overlook outside the continuous rail, with four piers.
 // Its size and position are indicative. It is not part of waterPath.
 origin(651.07,682.95,0,p.id)
 for(let x of [-2.49,2.49])for(let y of [-2.49,2.49])box(x,y,-.05,.56,.56,.305,0x797970)
 box(0,0,.24,5.6,5.6,.12,0xb2ab99)
 box(0,0,.36,5.6,5.6,.081,0xa84932,0,0xd2cec0)
 for(let k=-2;k<=2;k++){
  soffit(k,0,.446,.024,5.58,0x9f9b8d)
  soffit(0,k,.446,5.58,.024,0x9f9b8d)
 }
 for(let e of [-1,1]){
  box(0,e*2.6,1.164,5.37,.13,.112,stone)
  box(0,e*2.6,.44,5.32,.16,.161,0xb8b5a8)
 }
 box(-2.6,0,1.164,.13,5.21,.112,stone)
 box(-2.6,0,.44,.16,5.22,.161,0xb8b5a8)
 for(let i=0;i<=3;i++){
  let t=5.2*i/3-2.6
  for(let e of [-1,1])box(t,e*2.6,.44,.216,.216,.92,stone)
  if(i>0&&i<3)box(-2.6,t,.44,.216,.216,.92,stone)
 }
 // Split stone edging and two low clusters of weathered rock.
 hubingBank((x,y,a,d,i)=>{
  origin(x,y,a/rad,p.id)
  const f=sin(i*7+y),g=cos(i*3-y),h=.33+.105*f,w=.81+.17*g
  const top=[world(-d*.48,.03,h),world(d*.48,.03,h+.034*g),
   world(d*.44,w,h-.083),world(-d*.42,w+.11*f,h-.06)]
  face(...top,0xb0ad9d,.94+.088*g)
  for(let j=0;j<4;j++){
   const A=top[j],B=top[(j+1)%4]
   face(A,B,[B[0],B[1],-.05],[A[0],A[1],-.05],0x7c8079,.89+.14*sin(j+f))
  }
 })
 origin(0,0,0,p.id)
 for(let [x,y,r,h] of [[644.21,698.66,.84,.86],[644.37,699.68,1.12,1.64],
     [645.35,699.11,.74,1.08],[644.07,700.86,.68,.71],[638.45,667.83,.86,1.17],[638.78,668.91,.66,.67]]){
  const pt=(k,t)=>{
   const a=k*2*pi/5+y+.26*t,d=r*(1-.22*t-.28*t*t)*(.96+.147*cos(3*a+x))
   return world(x+d*cos(a)+.13*t,y+d*sin(a)-.18*t,t?h*t*(.78+.16*sin(2*a)):-.035)
  }
  for(let k=0;k<5;k++){
   const A=pt(k,1),B=pt(k+1,1),light=.88+.23*sin(x+k)
   const C=pt(k,.53),D=pt(k+1,.53)
   face(pt(k,0),pt(k+1,0),D,C,0x67685c,light)
   face(C,D,B,A,0x919184,light+.09*cos(k*3))
   face(A,B,world(x+.04,y-.26,h),null,0xb5b19f,light+.12)
  }
 }
 // Lotus groups are small independent leaves, not a flat patch of green.
 origin(0,0,0,p.id)
 let seed=207,random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 for(let [x,y,r] of [[652,663,9.5],[672,682,10.42],[647,693,4.57],[665,703,5.94],[681,732,16.25],[652,725,9.47],[731,877,12.5]]){
  for(let j=0;j<104;j++){
   let a=random()*2*pi,d=sqrt(random())*r,u=x+cos(a)*d,v=y+sin(a)*d
   if(!inside(campus.water[0],u,v)||pondWalkHeight(u,v)>.001)continue
   const h=.085+.316*random(),R=.261+random()*.495
   let leaf=k=>world(u+R*cos(k*.819+a),v+.794*R*sin(k*.819+a),h+.074+.11*sin(k*1.71+a))
   beam([u,v,-.048],[u,v,h],.044,0x588054)
   for(let k=0;k<7;k++)face(world(u,v,h),leaf(k),leaf(k+1),null,j%3===1?0x628649:0x779a51,.97+.19*sin(k*.82))
   if(j%12===0){
    beam([u,v,h],[u,v,h+.411],.03,0x699154)
    for(let k=0;k<8;k++){
     let a=k*pi/4
     face(world(u,v,h+.337),world(u+.14*cos(a-.6),v+.14*sin(a-.6),h+.51),world(u+.19*cos(a),v+.19*sin(a),h+.69),world(u+.14*cos(a+.6),v+.14*sin(a+.6),h+.51),0xf09cb2,.98+.156*sin(a))
    }
   }
  }
 }
 origin(0,0)
}

// Jingming Lake: a low timber crossing with turns, open slat balusters
// and short landings. Horizontal control points are schematic.
const jingmingRoute=[[418.9,478],[429.2,492],[442.3,485.1],[456.6,503.8],[469.4,497.2],[481.1,512.7],[492.5,520.6]]
let boardwalk=[]
function jingmingPath(){
 const p=places[3],points=jingmingRoute,rail=0x814933,top=0x774029
 for(let i=0;i<points.length-1;i++){
  let [x,y]=points[i],[a,b]=points[i+1],d=hypot(a-x,b-y),n=Math.ceil(d/.48),m=Math.ceil(d/2.63)
  let start=i===0,finish=i===points.length-2
  const height=t=>.74*(start?clamp(t*d/5,0,1):finish?clamp((1-t)*d/5,0,1):1)
  boardwalk.push({x,y,dx:(a-x)/d,dy:(b-y)/d,d,height})
  origin(x,y,Math.atan2(b-y,a-x)/rad,p.id)
  function segment(v,z,w,c,t0=0,t1=1){
   for(let k=0;k<m;k++){
    let f=t0+(t1-t0)*k/m,g=t0+(t1-t0)*(k+1)/m
    beam([d*f,v,height(f)+z],[d*g,v,height(g)+z],w,c)
   }
  }
  for(let j=0;j<n;j++){
   let q=j/n,r=(j+1)/n,low=height(q),high=height(r)
   face(world(d*q,-1.87,low),world(d*r,-1.87,high),world(d*r,1.87,high),world(d*q,1.87,low),[0xc09369,0xba8154,0xc8976c,0xb5825b][j%4])
   beam([q*d,-1.88,low],[q*d,1.88,low],.019,0x845539)
  }
  for(let side of [-1,1]){
   let v=1.8*side
   segment(v,-.14,.28,0x684331)
   const trimStart=start?0:.93/d,trimEnd=finish?1:1-.93/d
   // The gallery photographs show long wooden benches held by paired
   // uprights. Keep the water and library visible above the low backrest.
   for(let [z,w] of [[.27,.103],[.768,.095],[.88,.143]])segment(v,z,w,top,trimStart,trimEnd)
   for(let j=0;j<4;j++)segment(v-side*(.053+.102*j),.441,.096,j===1?0x9f5837:0x985539,trimStart,trimEnd)
   let count=m*2
   for(let j=0;j<=count;j++){
    let f=trimStart+(trimEnd-trimStart)*j/count,u=d*f,h=height(f)
    box(u,v,h-.133,.113,.135,1.067,rail)
    box(u,v-side*.176,h+.323,.129,.537,.09,top)
    beam([u,v,h+.07],[u,v-side*.38,h+.325],.061,rail)
    if(j%2===0){
     box(u,v,h+.865,.177,.173,.113,0x69371f)
     box(u,v,-.36,.308,.316,h+.28,0x756e60)
     box(u,0,h-.199,.25,3.97,.159,0x8d887a)
    }
   }
  }
  if(!start){
   box(0,0,.43,3.78,3.78,.309,0x784731,0,0xbb8963)
  }
 }
 origin(0,0)
}
function lakeDeck(x,y){
 if(ci!==2)return 0
 let z=0
 for(let s of boardwalk){
  let u=(x-s.x)*s.dx+(y-s.y)*s.dy,v=(y-s.y)*s.dx-(x-s.x)*s.dy
  if(u>=-1.86&&u<=s.d+1.86&&abs(v)<1.89)z=max(z,s.height(clamp(u/s.d,0,1)))
 }
 return z
}
// Recessed glass, contrasting spandrels, stone reveals and projecting frames.
// Geometry is also visible from the sides and from the ground below each canopy.
function mainDetails(p){
 frameOf(p)
 const stone=0xe2ded3,clad=0xbab9b1,frame=0xe9e8df,warm=0xebe4d2
 for(let i=-1;i<=1;i++){
  let x=i*8.42
  flat(x,17.349,1.58,6.12,3.87,0x304958,6,2,2)
  for(let v=-3;v<=3;v++)box(x+v*1.01,17.423,1.57,.057,.104,3.94,frame)
  for(let z of [1.6,4.68,5.48])box(x,17.416,z,6.18,.156,.1,frame)
  box(x,17.29,5.89,6.68,.52,.39,stone)
  box(x,17.325,8.17,6.13,.19,4.31,0x928d81)
  flat(x,17.438,6.39,5.77,3.75,0x536263,4,2,2)
  for(let k=-2;k<=2;k++)box(x+k*1.437,17.527,6.29,.137,.203,3.94,frame)
  box(x,17.49,8.82,5.91,.192,.142,frame)
  for(let z of [6.24,10.12])box(x,17.51,z,6.39,.53,.198,warm)
  for(let j=0;j<4;j++){
   let base=11.39+j*4.99
   let x0=i*8.9
   for(let k of [-1,1])box(x0+k*2.79,17.14,base+.94,.134,.386,3.17,warm)
   box(x0,17.09,base+4.11,5.67,.275,.159,0xaf5b47)
   for(let k of [-1,1])box(x0+k*.92,17.064,base+.96,.094,.24,3.14,frame)
  }
 }
 for(let x of [-12.65,-4.24,4.24,12.65]){
  for(let k=1;k<10;k++)box(x,20.54,1.94+k*.947,1.668,1.795,.024,0x898b85)
  for(let s of [-1,1])box(x+s*.756,21.442,2.12,.048,.057,8.53,clad)
  box(x,21.453,8.77,.484,.27,.38,0x62594c)
  box(x,21.663,8.754,.349,.536,.102,0x414844)
  for(let j of [-1,1])box(x+j*.152,21.909,8.86,.045,.052,.731,0x443b30)
  pitched(x,21.724,9.57,.52,.51,.224,0x4b453b)
 }
 for(let i=-3;i<=3;i++){
  const x=i*3.82
  for(let j of [18.35,20.69]){
   box(x,j,11.302,.491,.483,.084,0x726f63)
   box(x,j,11.252,.337,.332,.064,0xffefd5)
  }
  box(x,19.46,11.323,.131,5.89,.126,clad)
 }
 box(0,22.49,13.103,23.79,.123,2.447,0x923e26)
 for(let y of [13.055,15.563])box(0,22.606,y,24.051,.107,.106,0xdbbd81)
 for(let j=-7;j<=7;j++)box(j*2.1,22.686,.014,.026,.062,1.512,0x9f9a8f)
 for(let s of [-1,1]){
  for(let j=0;j<4;j++)box(s*16.209,20.73,.53+j*.491,.203,11.65,.066,0x888a86)
  for(let j=0;j<8;j++)box(s*17.65,15.79+j*1.42,2.551,3.199,.031,.011,0x8a8c85)
  for(let x of [s*111.24,s*97.13,s*21.17]){
   let faceY=abs(x)>95?13.78:15.21
   for(let j=0;j<14;j++)box(x,faceY,1.58+j*.654,.62,.31,.582,j%2===0?0xc1bfb4:0xcecabe)
  }
 }
}
function technologyDetails(p){
 frameOf(p)
 let {w,l}=p,metal=0x455765,white=0xeeeadd,shade=0x69787c
 for(let e of [-1,1]){
  let fy=e*(l/2+.68)
  stairs(0,fy,0,11.2,3,.137,.474,0xbcb9af,e)
  for(let j=-4;j<=4;j++){
   let xx=j*1.53
   box(xx,fy+e*1.01,4.89,.103,3.61,.133,metal)
   box(xx,fy+e*2.41,4.978,.21,.46,.173,shade)
  }
  for(let x of [-6.84,6.84])beam([x,fy,6.92],[x,fy+e*2.738,5.2],.067,metal)
  for(let x of [-.384,-.31,.31,.384]){
   box(x*w,fy-e*.213,.09,.35,.55,11.689,white)
   for(let j=0;j<=2;j++)box(x*w,fy+e*.088,1.352+3.822*j,.26,.184,1.643,0xa2a396)
  }
  for(let j=1;j<=2;j++)box(0,fy-e*.461,j*3.819+.74,w+.07,.37,.51,0xb7b8b3)
 }
}
function lakesideDetails(p){
 frameOf(p)
 const buff=0xe2ded3,ivory=0xf3f0e8,blue=0x3e5560,stone=0xaaa9a2
 for(let e of [-1,1]){
  let x=e*21.99
  for(let i=0;i<4;i++){
   let z=1.21+i*3.92
   strip(x,27.115,z+.536,8.663,2.889,6,2,blue)
   box(x,27.533,z+.101,8.91,1.363,.565,i%3===0?buff:stone)
  }
  for(let j=-2;j<=2;j++){
   const u=x+j*2.118
   let depth=j%3===0?1.98:1.04
   box(u,27.272,1.087,j===0?1.15:.57,depth,16.388,ivory)
   box(u,27.31,17.336,.87,depth+.33,.22,ivory)
  }
  for(let j=0;j<9;j++){
   let z=.3+1.997*j
   box(15.6*e,29.727,z+1.023,3.674,.087,.031,0xbebdb3)
  }
  for(let j=0;j<4;j++){
   const y=30.13+j*1.07
   box(0,y,5.526,20.61,.125,.14,0x6b7173)
  }
  let start=29.88
  for(let j of [-1,1]){
   let u=e*(9.13+j*.24)
   beam([u,start+1.23,2.042],[u,start+4.222,1.029],.087,0x737a7d)
   for(let i=0;i<4;i++)box(u,start+1.22+.997*i,1.083-.334*i,.069,.069,.986,0x737a7d)
  }
 }
 for(let i=-7;i<=7;i++){
  box(i*1.35,32.17,5.56,.073,4.83,.122,0x54636b)
  if(i%2===0)box(i*1.35,33.33,5.455,.287,.265,.109,0xffedd4)
 }
 for(let s of [-1,1]){
  box(s*9.71,32.407,0,.5,4.241,1.14,0xbbbab5)
  box(s*9.71,32.407,1.14,.622,4.333,.116,0xe9e5db)
 }
}
function finishElevationDetails(p,start){
 if(start===geometry.length)return
 if(ci===0&&p.id===0){mainDetails(p);mainNorthFront(p)}
 if(ci===0&&p.id===5)technologyDetails(p)
 if(ci===2&&p.id===7)lakesideDetails(p)
}

function portico(p){
 let {w,l,z:h}=p
 let hui=ci===2&&p.name==='东门'
 let white=hui?0xf7f5eb:0xcac4b4
 for(let i of [-.45,-.23,.23,.45]){
 box(w*i,0,0,w*.098,l+.44,.75,0x898d89)
 material(5,w*i,0,.75,w*.075,l*.72,h*.78,white)
 for(let j of [1.4,h*.64,h*.7])box(w*i,0,j,w*.083,l*.95,.38,0xb2a999)
 }
 for(let j of [-1,1]){
 box(w*.34*j,0,h*.69,w*.24,l*.6,h*.15,white)
 if(hui){
 for(let f=-2;f<=2;f++)box(w*.34*j+w*.042*f,0,h*.82,.76,l*.76,1.03,0x555c61)
 facadeRoof(w*.34*j,0,w*.315,l*.93,h*.88,0x4e555b)
 }}
 box(0,0,h*.73,w*.54,l*.83,h*.264,hui?white:0xa34d3e)
 if(hui){
 box(0,0,h*.97,w*.33,l*.64,2,white)
 facadeRoof(0,0,w*.59,l+.31,h+.73,0x555d61)
 }else box(0,0,h-.12,w*.595,l+1,.37,0xdbd6c3)
 for(let s of [-1,1]){
 sign(0,(l*.42+.15)*s,h*.756,w*.42,h*.183,p.id,s<0)
 for(let j of [-1,1])box(j*w*.46,s*l*.39,h*.37,w*.042,.12,h*.22,0x8a8064)
 }}
function pavilion(){
 const p=places.find(p=>p.name==='娘娘池')
 origin(586,178,0,p.id)
 // Descending rings at the island edge. The opposite openings to the
 // bridge and garden stay clear of the benches.
 for(let i=0;i<4;i++){
 let radius=6.89-.39*i,z=i*.16
 rod(0,0,z,radius,radius,.149,0x92948b,36)
 rod(0,0,z+.149,radius+.023,radius+.023,.011,i===3?0xe2d9be:0xd0ccb9,36)
 }
 function v(i,r,z){return [r*cos(i*pi/3+.18),r*sin(i*pi/3+.18),z]}
 for(let j=0;j<6;j++){
 let [x,y]=v(j,4.21,0)
 rod(x,y,.61,.376,.32,.44,0xb4b5a3)
 rod(x,y,1,.258,.233,3.41,0xf6f0e0,16)
 rod(x,y,3.98,.258,.31,.243,0xe9e4d3,12)
 for(let i=0;i<4;i++)box(x,y,4.06+.163*i,.61+.244*i,.61+.119*i,.17,i===0?0xc8c2b1:0xece4cc)
 beam(v(j,4.21,4.3),v(j+1,4.21,4.3),.37,0xe7ddc6)
 beam(v(j,4.21,4.52),v(j+1,4.21,4.52),.095,0xe2c893)
 if(j!==5&&j!==2){
 beam(v(j,4.21,1.08),v(j+1,4.21,1.08),.38,0xdcd8c7)
 beam(v(j,4.21,1.84),v(j+1,4.21,1.84),.136,0xece7d7)
 let p=v(j,4.21,0),q=v(j+1,4.21,0)
 for(let i=1;i<8;i++)box(p[0]+(q[0]-p[0])*i/8,p[1]+(q[1]-p[1])*i/8,1.19,.116,.116,.65,0xd2cfc0)
 }
 function roof(k,t,pad=0){
 let r=6.21*(1-t),f=k-Math.floor(k)
 let a=v(Math.floor(k),r,0),b=v(Math.floor(k)+1,r,0)
 return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,4.92+2.82*t*t+.96*(1-t)**5*(2*f-1)**2+pad]
 }
 for(let i=0;i<12;i++){
 let m=j+i/12,n=m+1/12
 for(let k=0;k<8;k++){
 let a=k/8,b=(k+1)/8
 face(world(...roof(m,a)),world(...roof(n,a)),world(...roof(n,b)),world(...roof(m,b)),0xd7742f,.98+.17*cos(j*pi/3)-.046*(i%2))
 beam(roof(m,a,.04),roof(m,b,.04),i===0?.187:.079,i===0?0x985227:0xf6973f)
 }
 beam(roof(m,0),roof(n,0),.187,0x9b4d26)
 beam(roof(m,0,-.17),roof(n,0,-.17),.126,0xf6eed9)
 const lintel=k=>v(j,4.2,4.49).map((u,o)=>u+(v(j+1,4.2,4.49)[o]-u)*(k-j))
 face(world(...roof(m,0,-.21)),world(...roof(n,0,-.21)),world(...lintel(n)),world(...lintel(m)),0xefe7d2,.91)
 if(i%2===0)beam(lintel(m),roof(m,0,-.22),.088,0xd8cfb8)
 }
 }
 rod(0,0,4.57,4.21,3.21,.32,0xc88653,6)
 for(let j=0;j<6;j++){
  let a=v(j,4.21,4.24),b=v(j+1,4.21,4.24)
  beam(a,[0,0,5.14],.161,0xc3b294)
  for(let t of [.075,.925]){
   let u=a[0]+t*(b[0]-a[0]),w=a[1]+t*(b[1]-a[1])
   beam([u,w,4.21],v(t<.5?j:j+1,4.21,3.66),.119,0xc9bd9f)
  }
  face(world(...v(j,4.26,4.62)),world(...v(j+1,4.26,4.62)),world(0,0,4.76),null,0xa87453)
 }
 rod(0,0,7.6,.61,.39,.253,0xb35b26,8)
 rod(0,0,7.82,.45,.33,.35,0xd28236)
 rod(0,0,8.17,.39,.14,.38,0xbd7231)
 rod(0,0,8.5,.174,.045,.37,0x925427)
 origin(0,0)
}
function footbridge(x,y,angle,w,l,arch){
 origin(x,y,angle,ci===3?places[31].id:-1)
 let height=t=>ci===3?lotusProfile(t):.052+arch*sin(t*pi),num=ci===3?32:max(8,Math.ceil(w/1.84))
 // The shorter stone bridge has an asymmetric landing on the pavilion side.
 const under=t=>ci===3?min(height(t)-.237,-.32+.942*sqrt(max(0,1-((t-.567)/.283)**2))):-.12
 for(let i=0;i<num;i++){
 let a=i/num,b=(i+1)/num,u=w*(a-.5),v=w*(b-.5),z=height(a),k=height(b)
 const c=under(a),d=under(b)
 if(ci===3)face(world(u,-l/2,c),world(u,l/2,c),world(v,l/2,d),world(v,-l/2,d),0x6f756f)
 face(world(u,-l/2,z),world(u,l/2,z),world(v,l/2,k),world(v,-l/2,k),i%2?0xcfc5b2:0xd5cbba)
 beam([u,-l/2,z],[u,l/2,z],.024,0x928c7f)
 for(let s of [-1,1]){
 let yy=s*l/2
 face(world(u,yy,c),world(u,yy,z),world(v,yy,k),world(v,yy,d),0xb8b3a8)
 if(ci===3){
  beam([u,yy,c],[v,yy,d],.139,0xe6dfcb)
  beam([u,yy,z-.05],[v,yy,k-.05],.166,0xd7d1c4)
  if(i%2===0&&z-c>.25)beam([u,yy+s*.009,c+.048],[u,yy+s*.009,z-.08],.032,0x8a8d83)
 }
 function post(t,d){
 box(t,yy,d-.09,.218,.218,1.31,0xe4e0d4)
 box(t,yy,d-.07,.325,.32,.24,0xd6d1c1)
 box(t,yy,d+1.2,.289,.29,.113,0xe9e5de)
 rod(t,yy,d+1.31,.14,.078,.147,0xbeb9b0)
 }
 if(ci===3){
   // Pale stone handrails and round balusters lead to the hexagonal pavilion.
   const landing=idx=>height(clamp(idx/num,0,1))
   const hand=idx=>{let from=Math.floor(idx/4)*4;return landing(from)+(landing(from+4)-landing(from))*(idx-from)/4+1.108}
   if(i%4===0){
    box(u,yy,z-.072,.246,.256,1.246,0xe8e8dd)
    box(u,yy,z+.014,.27,.278,.151,0xe7e4d9)
    box(u,yy,z+1.116,.284,.293,.123,0xd9d8c8)
    rod(u,yy,z+1.231,.151,.093,.132,0xe5e2d4,8)
   }
   if(i===num-1)box(v,yy,k-.056,.217,.252,1.231,0xe8e8dd)
   for(let j=0;j<2;j++){
    const x=u+(j+.5)*(v-u)/2,low=height((i+(j+.5)/2)/num)
    rod(x,yy,low+.1,.066,.059,hand(i+(j+.5)/2)-low-.13,0xe3e4df,6)
   }
   beam([u,yy,z+.127],[v,yy,k+.127],.154,0xe5e2d7)
   beam([u,yy,hand(i)-.115],[v,yy,hand(i+1)-.115],.104,0xe9e8e1)
   beam([u,yy,hand(i)],[v,yy,hand(i+1)],.175,0xecece1)
   continue
  }
 post(u,z);if(i===num-1)post(v,k)
 for(let j of [.22,.98,1.18])beam([u,yy,z+j],[v,yy,k+j],j>1?.161:.082,0xe6e2d4)
 for(let j=1;j<5;j++)box(u+j*(v-u)*.2,yy,z+(k-z)*j*.2+.21,.07,.071,.78,0xe0dfcb)
 }}
 for(let e of [-1,1]){
 let z=height(e===1?1:0)
 box(e*(w/2-.115),0,-.06,.23,l,z+.06,0xbeb7a2)
 }
}
function field(p){
 let {w,l}=p
 if(p.name==='东操场'&&ci===0)return
 for(let side of [-1,1]){
 const y=l*.307*side
 for(let s of [-1,1])box(w*.052*s,y,0,.24,.22,2.5,0xffffff)
 box(0,y,2.44,w*.106,.18,.2,0xffffff)
 for(let i=-5;i<=5;i++)beam([w*.01*i,y,2.48],[w*.01*i,y+side*1.86,.04],.052,0xedece5)
 }
 for(let s of [-1,1])for(let j of [-1,1]){
 let x=w*.447*s,y=l*.386*j
 rod(x,y,0,.23,.14,14,0x909e9d)
 box(x,y,13.4,3.35,.49,1.77,0x42565d)
 for(let k=-1;k<=1;k++)box(x+k*1.07,y-j*.27,13.6,.91,.13,1.19,0xf2f6ef)
 }}
// West field, looking east. All steps stay inside the original sport collider.
function westStand(p){
 frameOf(p,-90)
 const end=p.l/2,stone=0xa5a2a2,steel=0xf5f4eb,red=0xc94130,edge=14.8
 const chord=y=>13.77+.109*y
 const wall=(x,y,z,w,d,h)=>material(3,x,y,z,w,d,h,stone)
 // Thin rails and posts share the front plane of each flight.
 function rail(a,b,y,z,h,n){
  for(const u of [1.04,.46])beam([a,y,z+u],[b,y,h+u],u>1 ? .088 : .053,steel)
  for(let i=0;i<=n;i++)flat(a+(b-a)*i/n,y,z+(h-z)*i/n-.04,.084,1.09,steel)
 }
 wall(0,-6.05,0,p.l,.78,p.z)
 for(const s of [-1,1]){
  const m=(edge+end)*.5*s,len=end-edge
  wall(m,.285,0,len,11.89,2.78)
  rail(s*edge,s*(end-.1),6.14,2.78,2.78,29)
  for(let j=0;j<12;j++){
   const x=s*(17+j*4.62)
   flat(x,6.24,1.47,1.44,.26,0x554f49)
   flat(x,-5.64,7.62,2.83,.35,0x655f5b)
  }
  for(let i=0;i<9;i++){
   const y=4.87-i*1.17,z=2.78+i*.51,h=z+.51
   for(const [a,b,c] of [[edge,34,0xf9712a],[34,52,0x256dc3],[52,52.8,0xe7e1d4],[52.8,end,0x13835c]]){
    flat(s*(a+b)/2,y,z,b-a,.51,tint(c,i%2 ? .88 : .8))
    soffit(s*(a+b)/2,y-.585,h,b-a,1.17,c)
   }
   for(let x of [s*end,s*edge])face(world(x,y,z),world(x,-5.66,z),world(x,-5.66,h),world(x,y,h),stone,.83)
  }
  for(let j=0;j<2;j++)sign(s*(26+j*20),-5.61,7.86,20,2.06,248+(s>0?2+j:1-j))
 }
 // Twin recessed gates, a raised rostrum and switchback stairs.
 wall(0,-2.27,0,edge*2,6.78,5.36)
 for(let i=0;i<4;i++){
  const y=6.16-i*.53
  flat(0,y,.2*i,16.4,.2,tint(stone,.78))
  soffit(0,y-.265,.2*(i+1),16.4,.53,0xc8c4bb)
 }
 soffit(0,2.58,.8,16.4,2.92,stone)
 wall(0,2.55,.8,2.06,2.9,4.16)
 slab(0,2.51,4.96,19.2,2.78,.4,red,0xd28b75)
 rail(-9.6,9.6,3.81,5.36,5.36,17)
 for(const s of [-1,1]){
  wall(s*8.9,2.36,0,1.4,2.48,4.96)
  flat(4.62*s,1.16,.8,7.16,4.16,0x26282a)
  for(let i=0;i<14;i++)flat(s*(7.93-i*.33),1.29,.86,.072,3.99,0xb2a69a)
  for(let z of [.95,4.73])flat(s*5.83,1.32,z,4.58,.085,0x908d87)
  for(let x of [9.36,12.13])strip(s*x,-5.61,5.38,2.16,3.69,2,2,0x586160)
  wall(13.99*s,3.63,0,1.62,5.02,2.78)
  for(let j=0;j<2;j++){
   const a=j?13.18:8.2,b=j?9.6:13.18,y=j?3.63:6.14,d=2.51
   const z=j?2.78:.8,h=j?5.36:2.78
   for(let i=0;i<10;i++){
    const x=s*(a+(i+.5)*(b-a)/10),w=abs(b-a)/10,t=z+(i+1)*(h-z)/10
    flat(x,y,0,w,t-(j ? .25 : 0),stone)
    if(j)flat(x,y,t-.25,w,.25,red)
    soffit(x,y-d/2,t,w,d,j?red:0xbdb9b0)
    const u=x+s*(a-b)/20
    face(world(u,y,0),world(u,y-d,0),world(u,y-d,t),world(u,y,t),j?red:stone,.81)
   }
   rail(a*s,b*s,y-.043,z,h,8)
  }
  rail(s*13.18,s*14.79,6.097,2.78,2.78,2)
  for(let h of [3.24,3.82])beam([s*14.79,6.097,h],[s*14.79,3.587,h],.077,steel)
  for(let y of [-5,2.62]){
   box(s*13.84,y,2.78,.33,.33,13.22,0x888986)
   beam([s*13.84,y,10.45],[s*10.32,y,chord(y)],.177,steel)
  }
 }
 // Open steel web under the short cantilevered canopy.
 box(0,0,16,31.2,12.86,.32,0xb98d70,0xebe8e2)
 soffit(0,0,16,31.2,12.86,0xb86446)
 for(let y of [-5,2.62,6.06]){
  const h=chord(y)
  box(0,y,h-.078,29.6,.16,.156,steel)
  for(let j=0;j<16;j++){
   const x=(j-8)*1.85,z=j%2?16:h,b=j%2?h:16
   face(world(x-.084,y,z),world(x+.084,y,z),world(x+1.934,y,b),world(x+1.766,y,b),steel)
   if(y>5)face(world(x,y-.075,z),world(x,y+.075,z),world(x+1.85,y+.075,b),world(x+1.85,y-.075,b),steel,.78)
  }
 }
 for(let j=-2;j<=2;j++){
  const x=j*6.92
  beam([x,-5,chord(-5)],[x,6.06,chord(6.06)],.16,steel)
  for(let i=0;i<6;i++){
   const a=i*1.84-5,b=a+1.84,z=i%2?16:chord(a),h=i%2?chord(b):16
   face(world(x,a-.08,z),world(x,a+.08,z),world(x,b+.08,h),world(x,b-.08,h),steel,.91)
  }
 }
 frameOf(p)
}
function ordinary(p){
 let {w,l,z:h,t,name:n}=p
 if(ci===0&&p.id===17)return westStand(p)
 if(t==='sport'&&n.includes('看台')){
 for(let i=0;i<9;i++)box(-w*.43+i*w*.11,0,0,w*.117,l,h*(1-i*.098),0xf4f4f3,0,i%3===0?0x84b4ce:0x6c9cba)
 for(let i=-3;i<=3;i++)box(-w*.44,l*.137*i,0,.6,.58,16,0x9daca7)
 canopy(-w*.1,0,16,w*.96,l*.94,0xe4ecea)
 return
 }
 if(t==='sport'){
 glass(0,0,0,w,l,h*.81,round(w/2.9),4)
 for(let k=0;k<24;k++){
 let a=pi*k/24,b=pi*(k+1)/24
 const v=(u,s)=>world(s*w*.52,cos(u)*l*.53,h*(.79+.36*sin(u)))
 face(v(a,-1),v(b,-1),v(b,1),v(a,1),0xd0dcdf,.77+.25*cos(a-.8))
 for(let e of [-1,1])face(v(a,e),v(b,e),world(e*w*.52,0,h*.79),null,0x90b1b9)
 }
 for(let sign of [-1,1])for(let k=-7;k<=7;k++)box(k*w/15,l*.504*sign,.1,.47,1,h*.84,0xe8efeb)
 for(let k=-6;k<=6;k++)for(let j=0;j<9;j++){
 let v=t=>[w*k/12,l*.53*cos(pi*t/9),h*(.8+.36*sin(pi*t/9))]
 beam(v(j),v(j+1),.21,0xf0f4f1)
 }
 return
 }
 let old=ci===3||['西教学楼','东教学楼','斛兵礼堂','工会俱乐部'].includes(n)||t==='home'
 let dorm=t==='dorm'||t==='home',lab=t==='lab',art=n.includes('建筑艺术馆'),two=ci===1,lib=t==='lib'
 let mats=old?1:lab?3:dorm?6:t==='food'?3:0
 let tone=old?(ci===3?0xc2785a:0xcd795b):dorm?(two?0xe1d8c8:0xe6caad):t==='food'?0xe3af7b:lab?0xe2dfd1:t==='clinic'?0xeeeae1:art?0xe9e9df:lib?0xe8d8be:t==='hall'?0xe0b89c:0xebe2d2
 let roofCol=old?(ci===3?0x585f63:0x766863):two?0x687c8c:dorm?0x995f4e:t==='hall'?0x946c5c:0x878d87
 let ridge=old||two&&(dorm||t==='teach')&&!art||dorm&&ci===0&&h<27
 const floors=max(1,round((h-.6)/(dorm?4.05:4.56)))
 box(0,0,0,w+.54,l+.54,.76,0xa4a29a)
 box(0,0,.72,w+.66,l+.66,.16,0xd5d2c7)
 material(mats,0,0,.76,w,l,h-.88,tone,floors)
 if(h>=12&&w>=10&&l>=8)box(0,0,h-.62,w+.62,l+.62,.24,old?0xd8cab6:0xf0ece0)
 if(ridge)facadeRoof(0,0,w,l,h,roofCol)
 else{cap(0,0,h-.29,w,l,0xece9dc,art?0x9da6a6:lab?0xb4c0c0:0xbcbdb4);mechanical(0,0,w,l,h+.77)}
 if(w<8||l<6||h<5)return
 for(let i=1;i<floors;i++){
 let v=.76+i*(h-.88)/floors
 if(dorm&&t!=='home'){
 for(let j of [-1,1])box(0,j*(l/2+.26),v-.25,w*.946,.75,.26,0xd8d5c8)
 }else if(i===1||i===floors-1||lab)box(0,0,v-.12,w+.49,l+.5,.22,old?0xd3c4ae:0xeeeadd)
 }
 if(dorm){
 for(let e of [-1,1]){
 let extent=w>=l?w:l
 let count=max(2,round(extent/9))
 for(let k=0;k<=count;k++){
 let u=(k/count-.5)*extent*.95
 box(w>=l?u:w*.507*e,w>=l?l*.507*e:u,.2,w>=l?.39:.83,w>=l?.9:.39,h-.28,0xe3dacc)
 }}
 // Compact wall-mounted AC condenser units along dorm balconies for authentic Chinese campus character
 if(w>=16&&floors>=3){
  const acCols=min(5,max(2,round(w/12)))
  for(let f=1;f<floors;f+=2){
   const fz=.76+f*(h-.88)/floors+.32
   for(let k=0;k<acCols;k++){
    const ax=(k/(acCols-1)-.5)*(w*.76)
    box(ax,l*.5+.34,fz,.78,.34,.52,0xdfe2dd,0,0xebeee9)
   }
  }
 }
 }
 if(!dorm&&w>22){
 for(let s of [-1,1])for(let k of [-1,1])box(s*(w*.5-.73),k*l*.502,.4,.42,.48,h-.6,old?0xcfc0ab:0xb8bbb6)
 }
 if(!old&&!dorm&&h>=14&&w>=16&&floors>=3){
  for(let i=1;i<floors;i++){
   let v=.76+i*(h-.88)/floors-.18
   for(let s of [-1,1])box(0,s*(l*.5+.26),v,w*.88,.34,.11,0xd8ddd9)
  }
 }
 if(!n)return
 let span=min(w*.42,lib?24:t==='food'?15:9)
 if(!dorm){
 if(!old)glass(0,l*.5,.3,span,2,h*.86,round(span/2),max(floors-1,1))
 for(let e of [-1,1])box(e*(span/2+.3),l*.5,0,.78,2.42,h*.94,old?0xd7c7b8:0xdfd9cd)
 }
 let front=dorm?l*.5+.48:l*.5+1.17
 let canopyH=min(h*.58,4.15)
 doors(0,front,.33,span*.91,min(3.55,h*.46),max(1,round(span/3.7)))
 canopy(0,front+.47,canopyH,span+2.3,2.75,old?0xcfbeaa:0xe5e6dc)
 if(!dorm&&span>=6){
  for(let e of [-1,1]){
   box(e*(span*.5+.78),front+1.32,0,.40,.40,canopyH,old?0xd8cab6:0xe3e1d6)
   box(e*(span*.5+.78),front+1.32,0,.60,.60,.36,0xa5a49c)
   box(e*(span*.5+.78),front+1.32,canopyH-.26,.56,.56,.26,old?0xe7dcc9:0xf0eee5)
  }
 }
 stairs(0,front,0,span+1.6,2,.18,.39)
 // Sculpted entrance cheek walls + low stone planter boxes flanking the stairs
 for(let e of [-1,1]){
  box(e*(span*.5+.96),front+.44,0,.28,.94,.56,0xbab8af,0,0xdedbd0)
  box(e*(span*.5+1.72),front+.46,0,1.12,.88,.48,0xcbc7bc,0,0x61874a)
 }
 if(h>6.15)sign(0,front+.07,min(h*.625,4.61),min(w*.8,max(8,n.length*1.36)),min(1.87,w*.113),p.id)
}
// Multiple wings can represent one named site. Keep the map pick, sign and walking target in sync.
function parentSite(p){
 let i=p.id,group
 if(p.i===0&&(i===93||i===94))group=i===93?14:15
 if(p.i===1){
 if(i>=9&&i<=17)group=9
 if(i>=18&&i<=21)group=18
 if(i===26)group=22
 if(i>=58&&i<=65)group=[57,55,56,54,49,47,48,46][i-58]
 if(i>=66&&i<78)group=66+Math.floor((i-66)/3)*3
 if(i>=88&&i<=135)group=88+Math.floor((i-88)/4)*4
 if(i>=85&&i<88)group=85
 if(i===29)group=28
 if(i>=79&&i<=83)group=79
 }
 if(p.i===2){
 if(i>=7&&i<=11)group=7
 if(i>=12&&i<=14)group=12
 if(i>=15&&i<=18)group=15
 if(i>=19&&i<=23)group=19
 if(i>=24&&i<=30)group=24
 if(i===43||i===44)group=42
 if(i>=46&&i<76)group=46+Math.floor((i-46)/3)*3
 if(i>=79)group=79+Math.floor((i-79)/3)*3
 }
 if(p.i===3){
 if(i<6)group=0
 if(i>=6&&i<10)group=6
 if(i===11)group=10
 if(i===13)group=12
 if(i===15)group=14
 if(i===19||i===20)group=18
 if(i===22)group=21
 if(i===25||i===26)group=24
 if(i===29)group=28
 }
 return group===undefined?p:db[p.i][group]
}
let builtSolids=[],courtPatches=[]
function frameOf(p,r=0,x=0,y=0){
 let a=p.r*rad
 origin(p.x+x*cos(a)-y*sin(a),p.y+x*sin(a)+y*cos(a),p.r+r,parentSite(p).id)
}
function footprint(x,y,w,d,h,base=0){
 let [a,b]=world(x,y)
 builtSolids.push({x:a,y:b,w,l:d,r:Math.atan2(sinR,cosR)/rad,p:places[identity],base,z:base+h})
}
function mass(x,y,w,d,h,col,n=0,mat=0,z=0,roofColor=0xc9c6b8){
 if(h<.01||w<.01||d<.01)return
 material(mat,x,y,z,w,d,h,col,n,roofColor)
 if(z<2.4&&z+h>1.02)footprint(x,y,w,d,h,z)
 if(z>1.6)soffit(x,y,z,w,d,0x898882)
}
function soffit(x,y,z,w,l,c){
 face(world(x-w/2,y-l/2,z),world(x+w/2,y-l/2,z),world(x+w/2,y+l/2,z),world(x-w/2,y+l/2,z),c)
}
function slab(x,y,z,w,l,h,c,top=c){
 box(x,y,z,w,l,h,c,0,top)
 if(z>1.9)soffit(x,y,z,w,l,tint(c,.72))
}
function ridge(x,y,z,w,l,height,tiles=0x505961,edge=0xeee7d6,wall=0xc1b59c,pad=.56){
 const span=w*.5+pad,b=l*.5+pad
 slab(x,y,z-.22,w+pad*2,l+pad*2,.29,edge)
 for(let e of [-1,1]){
 let end=x+e*w*.5
 face(world(end,y-l*.5,z),world(end,y+l*.5,z),world(end,y,z+height),null,wall,e>0?.78:1)
 surface=4
 face(world(x-span,y+b*e,z+.07),world(x+span,y+b*e,z+.07),world(x+span,y,z+height),world(x-span,y,z+height),tiles,e<0?.71:1.07)
 surface=0
 for(let s of [-1,1])beam([x+span*s,y+b*e,z+.09],[x+span*s,y,z+height],.18,edge)
 }
 box(x,y,z+height-.055,w+pad*2+.32,.31,.21,tint(tiles,.76))
}
function strip(x,y,z,w,h,n,rows=1,color=0x436579,flip=false){
 flat(x,y,z,w,h,color,max(1,n),max(1,rows),2,flip)
}
function frontDoor(x,y,size,p,style=0,side=1,z=.34,letter=null){
 let k=style===1?0xa46c4a:style===2?0x444c52:style===3?0x895944:0xdadbd2
 let width=min(16,size),nt=clamp(round(width/3),1,5),ht=style===3?2.68:3.43
 let a=y+.16*side
 doors(x,a,z,width,ht,nt,side)
 for(let j of [-1,1])box(x+j*(width/2+.22),a,0,.43,.57,z+ht+.46,k)
 slab(x,y+1.08*side,z+ht+.02,width+1.95,2.87,.32,k,0x949b9d)
 let owner=parentSite(p)
 let lw=min(max(width*.93,5.9),max(6,owner.name.length*1.55))
 if(owner.name)sign(x,y+.44*side,z+ht+.55,lw,min(lw*.183,1.77),letter??owner.id,side<0)
 if(z>.08)stairs(x,y+.21*side,.02,width+1.19,max(1,round(z/.17)),z/max(1,round(z/.17)),.4,0xbbb8ad,side)
}
function balustrade(x,y,z,w,n,c,edge=0x4b5961){
 slab(x,y,z,w,.14,.46,c)
 box(x,y,z+.947,w,.094,.081,edge)
 for(let j=0;j<=n;j++)box(x+(j/n-.5)*w,y,z+.44,.103,.123,.52,edge)
}
function openLink(p,turn,levels,floorHeight,paint,trim=0xededde,spanAdjust=0,shade=0x50637b){
 frameOf(p,turn)
 let w=(turn?p.l:p.w)+spanAdjust,l=turn?p.w:p.l
 let count=max(2,Math.ceil(w/6))
 for(let i=0;i<=count;i++)for(let e of [-1,1]){
 let u=(i/count-.5)*(w-.92),v=(l/2-.34)*e
 mass(u,v,.4,.42,levels*floorHeight+.33,trim)
 }
 for(let j=1;j<=levels;j++){
 let z=j*floorHeight
 slab(0,0,z-.27,w+.31,l+.12,.28,paint)
 for(let e of [-1,1]){
 let v=e*(l/2+.01)
 if(j<levels)balustrade(0,v,z,w,count*4,paint,shade)
 else box(0,v,z,w+.32,.2,.29,trim)
 }
 }
}
function verticalBar(x,y,z,w,h,stone,mirror=1){
 box(x,y,z,w,.6,h,stone)
 flat(x,y+.314*mirror,z+h*.11,w*.56,h*.8,0x49545f,1,3,2,mirror<0)
}
function rowsOfBalconies(w,y,h,n,anchor,c,trim,facade,mirror=1){
 let cols=max(2,round(w/3.75)),pitch=(h-.61)/n,span=w/cols
 let depth=.97,faceY=y+mirror*depth
 for(let j=0;j<n;j++){
 let z=.46+j*pitch
 strip(anchor,y+.03*mirror,z+.32,w-.26,pitch*.796,cols*2,1,facade,mirror<0)
 slab(anchor,y+.5*mirror,z-.12,w+.18,1.19,.23,trim)
 box(anchor,faceY,z+.08,w,.21,.81,c,0,trim)
 box(anchor,faceY,z+1.135,w,.092,.085,0x595d5d)
 }
 for(let j=0;j<=cols;j++){
 let u=anchor-w*.5+j*span
 box(u,y+.51*mirror,.06,j%3===0?.36:.17,1.27,h-.06,j%3===0?trim:c)
 }
}
function monoRoof(x,y,z,w,l,tilt,deep,col=0x49565c,trim=0xf5f3ed){
 let a=x-w/2,b=x+w/2,d=y-l/2,f=y+l/2
 let v=(u,v,r=0)=>world(u,v,z+(u-x)*tilt/w+(v-y)*deep/l+r)
 surface=4;face(v(a,d),v(b,d),v(b,f),v(a,f),col);surface=0
 let q=[[a,d],[b,d],[b,f],[a,f]]
 for(let i=0;i<4;i++){
 let A=q[i],B=q[(i+1)%4]
 face(v(...A),v(...B),v(...B,-.42),v(...A,-.42),trim,.86)
 face(v(...A,-.42),v(...B,-.42),world(...B,z-abs(tilt)*.5-abs(deep)*.5-.55),world(...A,z-abs(tilt)*.5-abs(deep)*.5-.55),trim,.93)
 }
}
function segmentArc(cx,cy,xr,yr,a,b,bottom,top,mat,col,n,cols=1,rows=1,lid=false){
 let old=surface
 for(let i=0;i<n;i++){
 let u=a+(b-a)*i/n,v=a+(b-a)*(i+1)/n
 let pt=(ang,z)=>world(cx+xr*cos(ang),cy+yr*sin(ang),z)
 surface=mat
 face(pt(u,bottom),pt(v,bottom),pt(v,top),pt(u,top),col,.88+.17*sin(u-.65),mat===2?cols:0,mat===2?rows:0)
 surface=0
 if(lid)face(pt(u,top),pt(v,top),world(cx,cy,top),null,tint(col,.93))
 }
 surface=old
}
function steelGrid(x,y,z,w,h,steps,rows,c){
 for(let j=0;j<=steps;j++)box(x-w*.5+j*w/steps,y,z,.083,.13,h,c)
 for(let i=0;i<=rows;i++)box(x,y,z+i*h/rows,w,.16,.094,c)
}
function terrace(x,y,z,w,l,s,tile,wall,slabCol){
 box(x,y,z,w+.8,l+.8,.31,wall,0,slabCol)
 for(let e of [-1,1])box(x+w*.5*e,y,z+.3,.29,l+.52,.64,wall)
 if(s>0)ridge(x-w*.17,y,z+.4,w*.41,l*.62,s,tile,wall,wall,.17)
}
function overWindow(x,y,z,width,height,rounding,edge,panes=3){
 let h=height-rounding
 flat(x,y,z,width,h,0x304b51,panes,2,2)
 box(x,y+.069,z-.116,width+.46,.35,.16,edge)
 for(let j=0;j<12;j++){
 let pt=(k,r)=>[x+cos(k*pi/12)*(width*.5+r),y+.052,z+h+sin(k*pi/12)*(rounding+r)]
 face(world(...pt(j,0)),world(...pt(j+1,0)),world(x,y,z+h),null,0x354d55)
 beam(pt(j,.077),pt(j+1,.077),.151,edge)
 if(j&&j%3===0)beam([x,y+.09,z+h],pt(j,0),.061,edge)
 }
 box(x,y+.09,z+h,width,.09,.07,edge)
}

// Feicui Science and Education Building. Two main blocks, two lower wings
// and two glazed spans. The links have open undersides, with no ground mask.
// 2017 completion views https://zwb.hfut.edu.cn/info/1028/2215.htm
// Programme and 19 above-ground storeys https://news.hfut.edu.cn/info/1011/13769.htm
function scienceTower(p){
 const shell=0xcfc9bb,sill=0xe3dfd3,plinth=0xa7a398,metal=0x515d64,gray=0x757572
 const glassTone=0x223a47,dark=0x303b41,cream=0xe7e3d8
 const half=p.w*.5,depth=p.l*.5,base=9.72,roof=70.41,storey=(roof-base)/17
 const handed=p.id===22?1:-1
 frameOf(p)
 // Two recessed entrance levels. The remaining 17 rows start over the portico.
 mass(0,.65,p.w-.36,p.l-3.9,base,shell,0,3)
 box(0,.7,.02,p.w-.14,p.l-3.8,.48,plinth)
 mass(0,0,p.w-.45,p.l-.36,roof-base,0xb0aba0,0,3,base)
 for(let dir of [-1,1]){
  frameOf(p,dir===1?0:180)
  let south=dir===1,fy=depth+.04,gl=fy+.012,doorFace=south?14.4:13.1
  // Horizontal ribbon windows sit behind the piers. The fins split at the crown.
  for(let j=0;j<17;j++){
   let z=base+j*storey
   strip(0,gl,z+.08,p.w-.78,storey-.97,36,1,glassTone)
   box(0,fy+.043,z+storey-.94,p.w-.36,.56,.91,j%3===0?0xb3afa6:0xc4bfb4)
   box(0,fy+.281,z+storey-.984,p.w-.18,.205,.11,gray)
   if(j<5||j===16)box(0,fy+.168,z+1.99,p.w-.44,.08,.065,dark)
   else flat(0,gl+.062,z+1.99,p.w-.78,.071,metal)
  }
  for(let e of [-1,1]){
   material(3,e*(half-.77),fy-.17,base,1.67,1.42,roof-base+1.06,shell)
   material(3,e*14.6,fy+.215,base,.72,1.55,roof-base-.3,sill)
   material(3,e*7.33,fy+.18,base,.64,1.43,roof-base+.8,cream)
   for(let k=0;k<3;k++){
    let u=e*(2.21+k*7.23)
    for(let v of [0,1.57])box(u+v*e,fy+.456,base,.142,.622,roof-base,0xc7c6bb)
   }
   material(3,e*19.86,fy-.044,base,1.78,1.23,roof-base+.36,shell)
   box(e*18.88,fy+.59,base,.12,.188,roof-base-.18,gray)
   box(e*11.4,fy+.145,base,.33,.837,roof-base,sill)
  }
  material(3,0,fy+.22,base,.79,1.28,roof-base,shell)
  // Mirror the tall, uninterrupted stone returns towards the central gap.
  const inner=handed*dir
  material(3,inner*18.53,fy+.626,base,7.66,1.23,roof-base+1.08,shell)
  for(let u of [14.89,21.86])box(u*inner,fy+1.23,base,.15,.106,roof-base+1.08,sill)
  for(let j=0;j<16;j++)box(inner*18.54,fy+1.256,base+(j+1)*storey,7.63,.053,.03,plinth)
  // The slit is open behind the extended grid, just below the tall top band.
  slab(0,fy-.41,roof-.32,p.w+.58,2.27,1.12,shell)
  material(3,inner*18.53,fy+.626,roof+.72,7.66,1.23,4.98,shell)
  material(3,-inner*20.67,fy+.318,roof+.72,3.54,1.72,4.98,shell)
  for(let k=0;k<=12;k++){
   let u=inner*(14.51-2.78*k)
   box(u,fy+.1,roof+.64,k%3===0?.71:.27,1.09,4.96,k%3===0?sill:shell)
   if(k%3===0)beam([u,fy-.32,roof+3.01],[u,fy-3.3,roof+.52],.136,metal)
  }
  slab(0,fy-.11,roof+2.75,p.w+.53,2.08,2.84,shell)
  for(let k=-5;k<=5;k++)box(k*3.67,fy+.96,roof+2.78,.215,.32,2.86,sill)
  slab(0,fy+.52,roof+5.59,p.w+.65,1.86,.148,plinth)
  // Glazed lobby and full-height limestone columns. Support footprints are
  // independent, letting visitors walk right up to the doors between them.
  let front=doorFace+.07
  strip(0,front,.37,p.w-1.38,base-.52,25,2,glassTone)
  for(let i=-12;i<=12;i++)box(i*1.76,front+.088,.22,.098,.21,base-.34,metal)
  box(0,front+.087,4.6,p.w-.62,.31,.83,dark)
  for(let e of [-1,1]){
   for(let u of [3.6,10.88,18.16]){
    let x=u*e,v=fy+1.108,w=u===18.16?1.48:1.19
    mass(x,v,w,1.23,base+.27,shell,0,3)
    box(x,v,0,w+.16,1.39,.36,plinth)
    for(let k=1;k<=7;k++)box(x,v,k*1.154,w+.027,1.25,.024,0xaca89e)
    box(x,v,base-.36,w+.23,1.45,.39,sill)
   }
   material(3,e*(half-1.1),fy-.6,.02,2.28,3.21,base,shell)
   footprint(e*(half-1.1),fy-.6,2.28,3.21,base)
  }
  slab(0,fy-.1,base-.41,p.w+.2,5.3,.592,sill)
  slab(0,fy+1.97,base+.18,p.w-.05,.58,.309,plinth)
  for(let i=-3;i<=3;i++){
   box(i*6.2,fy-.24,base-.51,.64,.42,.114,0x4f5656)
   box(i*6.2,fy-.24,base-.553,.49,.28,.054,0xffedcb)
   soffit(i*6.2,fy-.24,base-.553,.49,.28,0xffedcb)
  }
  const sz=front+.2
  for(let j of [-1,0,1]){
   doors(j*7.24,sz,.33,5.01,3.7,2)
   for(let s of [-1,1])box(j*7.24+s*2.657,sz+.16,.29,.27,.485,4.16,metal)
  }
  // Projecting thin glass-and-metal canopy with paired suspension stays.
  let edge=fy+4.95
  slab(0,(front+edge)*.5,4.27,18.2,edge-front,.194,0x7e9396,0xadc3c4)
  for(let i=-6;i<=6;i++){
   box(i*1.49,(front+edge)*.5,4.103,.124,edge-front,.174,metal)
   if(abs(i)===2||abs(i)===5)beam([i*1.49,front+.25,7.36],[i*1.49,edge-.92,4.45],.069,metal)
  }
  box(0,edge,4.16,18.21,.23,.33,0x525b60)
  box(0,edge+.01,4.179,6.52,.271,1.16,metal)
  sign(0,edge+.16,4.214,6.37,1.074,p.id)
  let foot=fy+5.12
  box(0,(foot+front-.42)*.5,0,25.32,foot-front+.42,.34,0xb3ac9f,0,0xe1d9c9)
  stairs(0,foot,0,25.36,2,.17,.5,0xc8c3b6)
  for(let e of [-1,1]){
   let x=e*12.955
   box(x,(foot+front+.48)*.5,0,.59,foot-front+.65,.58,0xb2a995)
   box(x,(foot+front+.48)*.5,.58,.657,foot-front+.67,.097,sill)
   footprint(x,(foot+front+.48)*.5,.62,foot-front+.63,.72)
  }
 }
 // Compact side cores, paired inset curtain walls and narrow return fins.
 for(let dir of [-1,1]){
  frameOf(p,dir*90)
  let v=half+.015
  material(3,0,v-.46,0,30.9,1.42,roof+.76,shell)
  footprint(0,v-.46,30.9,1.42,base)
  for(let s of [-1,1]){
   let x=s*9.793
   strip(x,v+.305,.38,7.31,roof-.39,6,19,glassTone)
   for(let i=0;i<17;i++)box(x,v+.551,base+(i+1)*storey-.893,7.49,.547,.867,0xc3bfb5)
   for(let z of [4.47,9.21])box(x,v+.55,z,7.49,.56,.49,plinth)
   for(let k of [5.8,13.8])material(3,k*s,v+.33,.01,.893,1.47,roof+.55,sill)
   for(let k of [8.48,11.03])box(k*s,v+.53,base,.23,.77,roof-base,cream)
   for(let mid of [1.87,3.14])box(mid*s,v+.327,base,.112,.17,roof-base,0xcac7bf)
  }
  strip(0,v+.34,4.66,2.43,roof-4.8,2,18,0x324448)
  slab(0,v,roof-.04,32.61,2.01,1.28,shell)
  material(3,0,v-.06,roof+1.1,31.72,1.3,4.59,shell)
  for(let k=-4;k<=4;k++)box(k*3.76,v+.57,roof+1.12,.16,.164,4.53,sill)
 }
 frameOf(p)
 box(0,0,roof-.08,p.w-.35,p.l,1.041,plinth,0,0xbfbfbc)
 box(-handed*1.9,-.3,roof+.94,15.81,9.65,2.78,0xb2ae9e,0,0xd7d6cc)
 mechanical(handed*10.25,1.77,13,14,roof+.961)
}
function scienceAnnex(p){
 const {w,l,z}=p,wall=0xc7c2b6,capstone=0xe3e0d7,base=0x888880,gl=0x233c49
 frameOf(p)
 mass(0,0,w,l,z-.32,wall,0,3)
 box(0,0,0,w+.32,l+.28,.57,base)
 for(let turn of [0,90,-90]){
  frameOf(p,turn)
  const size=turn?l:w,d=(turn?w:l)*.5+.021,steps=turn?5:7
  // D is documented through level 6. C uses the same illustrative rhythm.
  // Leave the doors below the first sill and line up the deep fascia with the link.
  for(let [v,h] of [[.53,3.48],[4.73,2.76],[8.28,2.82],[13.23,2.06],[15.97,2.05],[18.68,2.09]]){
   strip(0,d,v,size-.84,h,steps*4,1,gl)
   box(0,d+.28,v+h,size+.53,.91,.235,capstone)
   flat(0,d+.742,v+h-.075,size+.53,.083,0x555d5f)
  }
  for(let j=0;j<=steps;j++){
   const u=(size-.68)*(j/steps-.5)
   material(3,u,d+.13,.03,(j===0||j===steps) ? .65 : .39,1.07,z,wall)
  }
  if(!turn){
   let inner=p.id===24?1:-1
   for(let u of [6.58,11.44]){
    material(3,inner*u,d+.21,11.33,4.87,1.74,10.44,0xb7978b)
    for(let j=0;j<3;j++)box(inner*u,d+1.106,13.1+2.71*j,4.8,.113,.064,0xd4b5a5)
   }
   slab(0,d+.77,11.65,size+.83,3.37,1.54,capstone)
   slab(0,d+.75,20.79,size+.79,3.32,1.63,wall)
   for(let h of [11.65,20.79]){
    flat(0,d+2.47,h+.1,size+.78,.115,0x847c73)
    flat(0,d+2.47,h+1.39,size+.78,.094,0xf4efe4)
   }
   material(3,inner*7.07,5.2,22.22,10.31,13.61,3.26,0xb29688)
   for(let k=-5;k<=5;k++)box(7.07*inner+k*.92,12.05,22.22,.055,.134,3.26,0xd9bfb0)
   doors(0,d+.45,.34,8.76,3.375,3)
   stairs(0,d+.47,0,11.32,2,.17,.4)
   slab(0,d+1.68,3.78,12.9,3.97,.25,0x7a888c)
   box(0,d+3.59,3.89,8.31,.18,1.43,0x465254)
   sign(0,d+3.7,3.98,8.05,1.25,p.id)
  }
 }
 frameOf(p)
 cap(0,0,z-.59,w+.69,l+.75,capstone,0xb8b7af)
 mechanical(0,0,w*.78,l*.77,z-.07)
}
function scienceCrossings(p){
 frameOf(p)
 // The glass bands follow the offset horizontal silhouettes in the photos.
 // Do not infer a floor count for the bridges from their window divisions.
 const light=0xd0cbc0,glassColor=0x243b49,steel=0x425158
 for(let [y,z,h,depth] of [[-6.7,6.14,7.98,10.4],[34.4,11.65,10.59,12.91]]){
  let w=y>0?33.26:31.62
  slab(0,y,z,w,depth,.42,light)
  glass(0,y,z+.41,w,depth-.35,h-.48,30,2,glassColor)
  for(let side of [-1,1]){
   const f=y+side*(depth*.5-.122)
   for(let k=-10;k<=10;k++)box(k*w/21,f+.148*side,z+.27,.117,.323,h-.32,steel)
   for(let j of [0,.5,1]){
    let ledge=z+.243+(h-.53)*j
    box(0,f+side*.089,ledge-.147,w+.112,.575,.495,j===1?light:0x999996)
    box(0,f+side*.237,ledge+.304,w+.098,.397,.084,0x8e999b)
   }
   for(let x of [-14.53,14.53])material(3,x,f+.083*side,z,.963,.78,h,light)
   for(let j=-4;j<=4;j++)material(3,j*3.11,f+.152*side,z+.51,.34,.44,h-.56,light)
   if(y>0){
    slab(0,f+.68*side,z,w+.74,3.82,1.586,light)
    slab(0,f+.66*side,z+h-1.444,w+.76,3.84,1.64,light)
    for(let s of [-1,1])material(3,s*15.12,f+.67*side,z+.16,3.17,2.88,h-.07,light)
   }
  }
  slab(0,y,z+h,w+.27,depth+.52,.369,light,0xbbbfbb)
  for(let j=-4;j<=4;j++){
   box(j*3.39,y,z-.148,.204,depth,.22,0x5c6261)
   for(let k of [-1,1]){
    let x=j*3.39+.33,v=y+k*2.57
    box(x,v,z-.087,.266,.523,.1,steel)
    soffit(x,v,z-.09,.206,.456,0xffedd1)
   }
  }
  // Narrow structural returns border the passage. Their masks follow each pier.
  for(let s of [-1,1]){
   let x=s*13.76
   for(let d of [-1,1]){
    mass(x,y+d*(depth*.5-.93),1.36,1.51,z,light,0,3)
    box(x,y+d*(depth*.5-.93),.02,1.55,1.72,.5,0x9e9c95)
   }
   slab(x,y,z-.52,2.36,depth,.529,0xa8a293)
  }
 }
}

function emeraldLibrary(p){
 const stone=0xd6d6ce,trim=0xeeeae0,metal=0x495b62
 const {id,w,l,z:h}=p
 frameOf(p)
 if(id===16){
 // Keep the original footprint and mast tip. A light round core remains
 // visible beside the offset rectangular bay, even from the lower crossing.
 const core=0xedece4,iron=0x354850,edge=0x728389
 frameOf(p,-21)
 surface=5
 rod(-1.81,.12,0,3.82,3.82,37.4,core,48)
 surface=0
 footprint(-1.81,.12,7.58,7.58,35.4)
 for(let i=1;i<=8;i++)rod(-1.81,.12,i*4.16,3.87,3.87,.073,0xc2c4be,48)
 // Convex lower curtain wall, then an orthogonal projecting window above it.
 const drum=(j,r,z)=>[2.82+r*cos(pi*(j/16-.5)),-.19+r*sin(pi*(j/16-.5)),z]
 glass(1.402,-.19,.57,2.83,6.44,18.99,3,8,0x5d8591)
 footprint(1.41,-.19,2.83,6.42,19.58)
 for(let j=0;j<16;j++){
  const a=(r,z)=>world(...drum(j,r,z)),b=(r,z)=>world(...drum(j+1,r,z))
  face(a(3.35,0),b(3.35,0),b(3.35,.557),a(3.35,.557),0x848a84)
  surface=2
  face(a(3.23,.549),b(3.23,.549),b(3.23,19.53),a(3.23,19.53),0x78a6ae,1,1,5)
  surface=0
  beam(drum(j,3.26,.52),drum(j,3.26,19.53),.072,metal)
  for(let k=0;k<14;k++){
   let z=.553+1.392*k
   beam(drum(j,3.263,z),drum(j+1,3.263,z),k%3===0?.146:.054,edge)
  }
 }
 for(let t of [-2,-1,0,1,2]){
  const r=sqrt(3.28**2-(t*1.113)**2)
  footprint(2.82+r*.5,-.19+t*1.113,r,1.38,19.53)
 }
 // Cap the curved glazing below the offset box. The box projects to
 // the lake on one side only, with slim mullions and a recessed sill.
 for(let j=0;j<16;j++)face(world(...drum(j,3.31,19.53)),world(...drum(j+1,3.31,19.53)),world(2.82,-.19,19.53),null,edge)
 const bay=-1.56
 slab(3.06,bay,19.47,6.78,5.07,.31,metal)
 glass(3.02,bay,19.77,6.36,4.74,9.79,4,4,0x86b5c2)
 for(let s of [-1,1]){
  box(6.217,bay+s*2.37,19.67,.17,.16,9.97,iron)
  box(.29,bay+s*2.38,19.74,.87,.24,9.86,edge)
  box(6.22,bay+s*1.185,19.79,.097,.092,9.77,metal)
 }
 box(6.22,bay,19.79,.097,.092,9.77,metal)
 for(let i=0;i<8;i++){
  const z=19.79+i*1.22
  box(6.235,bay,z,.142,4.84,i%2?.068:.139,metal)
  for(let s of [-1,1])box(3.04,bay+s*2.39,z,6.42,.118,.1,metal)
 }
 // Thin balcony noses, set-back glazing and an open top guard rail.
 const arc=(i,r,z)=>[1.32+r*cos(-pi/2+i*pi/24),-.67+r*sin(-pi/2+i*pi/24),z]
 for(let level=0;level<3;level++){
  const z=29.51+level*2.482,r=level===1?4.98:5.34
  for(let j=0;j<24;j++){
   const a=(u,h)=>world(...arc(j,u,z+h)),b=(u,h)=>world(...arc(j+1,u,z+h))
   face(a(r,0),b(r,0),b(r,.247),a(r,.247),0xb0babb,.83+.17*sin(j*.219))
   for(let h of [0,.247])face(a(r,h),b(r,h),world(1.32,-.67,z+h),null,h?edge:0x65777b)
   beam(arc(j,r,z+.019),arc(j+1,r,z+.019),.081,iron)
   if(level<2){
    surface=2
    face(a(4.18,.247),b(4.18,.247),b(4.18,2.482),a(4.18,2.482),0x81a8b5,1,1,1)
    surface=0
    beam(arc(j,4.21,z+.24),arc(j,4.21,z+2.482),.075,metal)
    if(j%6===0)beam(arc(j,r-.25,z+.24),arc(j,r-.25,z+2.482),.123,iron)
   }
   for(let h of [.68,1.096])beam(arc(j,r-.09,z+h),arc(j+1,r-.09,z+h),.052,metal)
   if(j%2===0)beam(arc(j,r-.09,z+.234),arc(j,r-.09,z+1.096),.058,metal)
  }
  slab(-.46,-.67,z,3.56,2*r,.247,0x93a3a7)
  for(let e of [-1,1]){
   if(level<2)strip(-.46,e*4.18-.67,z+.247,3.56,2.235,3,1,0x7798a0,e<0)
   rails([-2.24,e*(r-.09)-.67],[1.32,e*(r-.09)-.67],z+.247,.849,4,metal)
  }
 }
 rod(-1.81,.12,37.33,3.97,3.97,.248,trim,48)
 // Steel stair flights and small landings linking the reading room roof.
 for(let j=0;j<4;j++){
  const z=21.51+j*2,side=j%2?1:-1,q=side*1.59-.71
  slab(q,-4.43,z-.21,1.32,1.87,.207,metal)
  for(let n=0;n<10;n++)box(q-side*(.56+n*.239),-4.39+side*.434,z+.2*n,.262,.882,.101,edge)
  for(let y of [-5.287,-4.404]){
   for(let h of [-.034,.949])beam([q-.534*side,y,z+h],[q-2.99*side,y,z+2+h],.095,metal)
   for(let n=0;n<5;n++)box(q-(.538+.56*n)*side,y,z+.46*n,.052,.061,1.008,edge)
  }
 }
 rod(-2.27,0,37.5,.286,.159,5.36,iron,12)
 rod(-2.27,0,42.86,.163,.078,3.77,iron,12)
 for(let i=0;i<3;i++){
  const r=1.02-i*.154,z=42.14+i*.804
  rod(-2.27,0,z,r,r,.142,iron,20)
  rod(-2.27,0,z+.14,r*.97,r*.85,.112,trim,20)
 }
 for(let j=0;j<4;j++){
  const a=j*pi/2+.34
  beam([-2.27+2.62*cos(a),2.62*sin(a),37.57],[-2.27,0,42.26],.076,metal)
 }
 return
 }
 if(id===13||id===14){
 // Elliptical east reading-room front. Segments point along the actual arc.
 const a=id===13?-1.17:0,b=id===13?0:.844,n=id===13?16:10
 origin(357,575,0,9)
 for(let i=0;i<n;i++){
 let t0=a+(b-a)*i/n,t1=a+(b-a)*(i+1)/n,mid=(t0+t1)*.5
 let x=357+36*cos(mid),y=575+42*sin(mid)
 let turn=Math.atan2(42*cos(mid),-36*sin(mid))/rad
 let span=hypot(36*(cos(t1)-cos(t0)),42*(sin(t1)-sin(t0)))
 origin(x,y,turn,9)
 const z=20.43
 mass(0,7.31,span+.36,14.5,z-.35,stone)
 if(id===14){
  material(5,0,-.176,.18,span+.215,.563,19.95,stone)
  for(let k=0;k<4;k++){
   const s=2.18+k*4.29
   strip(0,-.49,s,span+.048,1.61,2,1,0x567887,true)
   box(0,-.52,s-.102,span+.192,.64,.118,trim)
   box(0,-.61,s+1.58,span+.193,.59,.124,0x899594)
   box(-span*.49,-.498,s,.136,.151,1.61,metal)
  }
  if(i%4===0)box(-span*.49,-.61,.25,.366,.753,19.91,trim)
  box(0,-.233,0,span+.225,.731,.588,0x808888)
  slab(0,-.322,19.85,span+.363,1.41,.477,trim)
  continue
 }
 // The glass sits back from the pale curved reveal, with a projecting
 // mullion at every other division and projecting stone spandrels at floor level.
 strip(0,-.066,.74,span+.055,12.98,2,3,0x70949f,true)
 for(let h of [.67,4.84,9.18,13.47]){
  material(5,0,-.185,h-.328,span+.184,.574,.769,stone)
  box(0,-.304,h+.403,span+.21,.616,.118,trim)
  if(h<13)box(0,-.149,h+3.27,span+.082,.24,.078,metal)
 }
 for(let x of [0,-.495*span])box(x,-.164,.689,.114,.369,12.96,0x536d74)
 if(i%2===0)box(-span/2,-.38,.22,.319,.977,13.97,trim)
 material(3,0,-.24,0,span+.193,.712,.71,0x979d95)
 box(0,-.252,.685,span+.205,.873,.144,0xd2cdbc)
 slab(0,-.33,13.659,span+.314,1.025,.446,trim)
 material(5,0,-.29,14.053,span+.22,.847,1.53,stone)
 slab(0,-.41,15.512,span+.217,1.113,.23,trim)
 strip(0,-.194,15.74,span+.14,2.36,3,1,0x698796,true)
 for(let x of [0,-.497*span])box(x,-.299,15.74,.124,.384,2.4,metal)
 for(let h of [16.51,17.397])box(0,-.31,h,span+.18,.297,.071,metal)
 material(5,0,-.26,18.052,span+.235,.831,1.92,trim)
 slab(0,-.373,19.928,span+.331,1.14,.351,stone)
 box(0,-.312,20.249,span+.43,1.371,.144,0x555e5f)
 if(id===13&&i<12){
  const y=-.73
  for(let k=0;k<4;k++)box(0,y,14.11+k*.34,span+.244,.143,.288,k%2?0xae826d:0x956e5b)
  if(i%4===0)box(-span/2,-.78,14.08,.217,.326,1.4,trim)
 }
 if(id===13&&i>1&&i<10){
  for(let h of [20.53,21.327])beam([-span*.51,.5,h],[span*.51,.5,h],.071,metal)
  for(let x of [-span/2,0])box(x,.5,20.072,.069,.094,1.261,metal)
 }
 }
 return
 }
 if(id===9){
 mass(-1,0,w-3,l-1,h,stone,0,5)
 for(let e of [-1,1]){
 for(let i=0;i<5;i++){
 let z=i*4.1+1.53
 strip(-.7,e*(l*.5-.42),z,w-5.84,2.62,26,1,0x486171,e<0)
 for(let j=-4;j<=4;j++)box(j*4.9-.77,e*(l*.5-.36),z,.46,.39,2.77,trim)
 }
 box(e*18,0,21.4,7,l+.48,4.51,stone)
 }
 cap(-1,0,23.65,w-3,l-.86,trim)
 box(-6,0,24.23,15,30,2.61,stone)
 box(-6,0,26.75,15.32,30.27,.27,0xbebeb1)
 mechanical(-6,0,14,17,27)
 return
 }
 if(id===15)jadeLibraryEntrance(p)
 else{
 mass(0,0,w,l,h,stone,0,5)
 for(let side of [-1,1]){
 for(let j=1;j<=3;j++)strip(0,side*(l*.5+.054),j*h/4-.26,w-.95,h*.081,max(2,round(w/1.56)),1,0x53636a,side<0)
 box(0,side*l*.5,h-1.26,w+.12,.68,1.44,trim)
 }
 cap(0,0,h,w,l,trim)
 }
}
function jadeLibraryEntrance(p){
 const cream=0xedeae1,warm=0xd7d5cb,metal=0x3d515a,blue=0x59818f,concrete=0xbabbb4
 // A stone blade projects past one end of the recessed glass arc. Four
 // horizontal galleries continue behind the steel and glass canopy.
 const start=.842,end=2.058,n=18,center=1.383
 const pt=(t,u,z)=>[357+(36+u)*cos(t),575+(42+u)*sin(t),z]
 const basis=t=>Math.atan2(-42*cos(t),36*sin(t))/rad
 for(let k=0;k<n;k++){
  const a=start+(end-start)*k/n,b=start+(end-start)*(k+1)/n,m=(a+b)/2
  const [x,y]=pt(m,0,0),w=hypot(36*(cos(a)-cos(b)),42*(sin(a)-sin(b)))
  origin(x,y,basis(m),9)
  mass(0,-5.93,w+.17,11.73,19.997,warm)
  const stone=k===0||k>15
  if(stone){
   material(5,0,0,.011,w+.09,.449,20.03,warm)
   for(let j=0;j<4;j++)strip(0,.23,2.31+j*4.34,w-.139,1.39,2,1,blue)
  }else{
   strip(0,.016,.512,w+.019,14.205,2,4,blue)
   for(let h of [.552,4.858,9.12,13.421]){
    box(0,.139,h,w+.116,.405,.477,0x657679)
    box(0,.171,h+.388,w+.19,.572,.217,0xd3d5ce)
   }
   for(let u of [-w/2,0]){
    box(u,.138,.443,.096,.282,14.28,metal)
    if(u!==0&&k%2===0)box(u,.39,.422,.241,.611,14.31,0x747c7c)
   }
   box(0,.22,0,w+.21,.591,.62,0x8d918c)
  }
  if(!stone){
   flat(0,.732,14.8,w+.207,4.74,0xabaaa1,0,0,5)
   box(0,.284,14.69,w+.26,1.14,.257,cream)
   box(0,.272,19.46,w+.19,1.06,.251,metal)
  }
  slab(0,-1.61,19.79,w+.4,4.31,.624,cream)
  box(0,.388,20.377,w+.241,.556,.148,metal)
 }
 // The two tall cheeks and the long upper beam frame the curtain wall.
 for(let [t,h] of [[.946,22.21],[1.915,20.41]]){
  let [x,y]=pt(t,0,0)
  origin(x,y,basis(t),9)
  mass(0,-2.3,2.41,12.3,h,cream,0,5)
  slab(0,-2.3,h,2.67,12.57,.34,cream)
  box(0,3.862,0,2.41,.313,.52,0x818788)
 }
 const [x,y]=pt(center,.14,0)
 origin(x,y,basis(center),9)
 slab(0,-.844,19.985,33.34,1.715,.823,cream)
 for(let j=-5;j<=5;j++)box(j*2.98,-.13,20.752,.183,1.2,.148,metal)
 // Glazed vestibule, brass-coloured pulls, low side walls and a gently
 // graded forecourt. Each step is shared with the first-person controller.
 mass(0,-.866,15.56,2.814,5.373,metal)
 strip(0,.56,.71,15.49,4.58,12,1,blue)
 doors(0,.61,.713,11.16,3.721,5)
 for(let s of [-1,1]){
  mass(s*8.242,2.346,.779,4.265,5.56,cream,0,5)
  material(5,s*7.97,4.12,.024,.616,7.26,.831,concrete)
  footprint(s*7.97,4.12,.616,7.26,.89)
  box(s*7.97,4.12,.824,.739,7.37,.09,cream)
 }
 // The existing opaque WebGL pass uses reflective panes with open
 // reveals. Keep the steelwork within the original canopy depth.
 const zinc=0x91a4a9
 for(let j=-6;j<=6;j++){
  const u=j*1.98
  beam([u,-1.51,5.481],[u,6.11,5.481],.14,metal)
  beam([u,-1.51,5.97],[u,6.11,5.97],.115,zinc)
  for(let i=0;i<8;i++){
   const node=k=>[u,-1.51+k*.95,k%2?5.97:5.481]
   beam(node(i),node(i+1),.081,0x788b91)
  }
  if(j<6){
   surface=2
   face(world(u+.052,-1.51,6.028),world(u+1.928,-1.51,6.028),world(u+1.928,6.09,6.028),world(u+.052,6.09,6.028),0xc4e5e4,1,1,4)
   surface=0
  }
 }
 for(let i=0;i<=4;i++){
  const v=-1.51+i*1.9
  beam([-12.58,v,5.956],[12.58,v,5.956],.148,metal)
  beam([-12.58,v,5.481],[12.58,v,5.481],.14,zinc)
  if(i>0&&i<4)for(let j=-6;j<6;j++){
   const a=j*1.98
   for(let s of [0,1])beam([a+s*1.98,v,5.481],[a+.99,v,5.956],.067,zinc)
   if(j%2)soffit(a+.99,v,5.41,.77,.11,0xfff2cc)
  }
 }
 for(let s of [-1,1]){
  slab(s*12.23,2.31,5.411,.84,7.71,.699,cream)
  for(let i=0;i<12;i++){
   const corner=k=>[s*k*.99,6.09,k%2?5.94:5.481]
   beam(corner(i),corner(i+1),.081,metal)
  }
 }
 slab(0,6.066,5.986,25.61,.334,.124,0x657c85)
 slab(0,2.498,.01,15.393,3.78,.66,concrete,0xdbd7c8)
 stairs(0,4.389,.015,15.31,5,.132,.528,0xb7b6ae)
 const [u,v]=world(0,4.384)
 jadeEntry={x:u,y:v,c:cosR,s:sinR}
 for(let j of [-1,1]){
  const q=j*6.957
  beam([q,1.14,1.68],[q,4.418,1.68],.083,metal)
  beam([q,4.418,1.68],[q,7.17,.997],.083,metal)
  for(let k=0;k<7;k++)box(q,1.4+k*.945,.672-max(0,k-3)*.197,.067,.077,1.01,metal)
  box(q,7.097,.011,.074,.071,1.019,metal)
 }
 sign(0,.813,15.61,19.6,2.62,230)
}
let jadeEntry
function jadeEntryLevel(x,y){
 if(!jadeEntry)return 0
 const {x:u,y:v,c,s}=jadeEntry
 const p=(x-u)*c+(y-v)*s,q=-(x-u)*s+(y-v)*c
 if(abs(p)>7.681||q<=-4.03||q>2.648)return 0
 return .015+.66*clamp(1-q/2.64,0,1)
}
function artGallery(p){
 const tall=p.l>p.w,q=p.id,owner=parentSite(p),w=tall?p.l:p.w,l=tall?p.w:p.l
 const wall=0xbabbb7,band=0xe0e0da,grid=0x757d7e
 frameOf(p,tall?90:0)
 let h=p.z,columns=Math.floor(w/1.48),ground=q===21?4.51:.56
 if(q===21){
 for(let e of [-1,1])mass(e*(w/4+2.92),0,w/2-5.84,l,h,wall)
 mass(0,0,12,l,h-ground,wall,0,0,ground)
 slab(0,0,ground-.23,13,l+.68,.38,grid)
 }else mass(0,0,w,l,h,wall)
 let edge=h-3
 for(let side of [-1,1]){
 let y=side*(l*.5+.09)
 for(let j=0;j<columns;j++){
 let x=((j+.5)/columns-.5)*w
 let gap=(j*7+q*5)%13
 let start=ground+(gap%4===0?2.44:0)
 let head=gap<3&&abs(x)>w*.27?h-.56:edge
 if(gap===9||gap===12){box(x,y,ground,.9,.44,h-ground,wall);continue}
 let le=head-start
 strip(x,y,start,gap===0?1.03:.706,le,1,max(2,round(le/2.27)),0x31474f,side<0)
 if(gap<6){
 box(x+.43,y+side*.16,start,.146,.654,le,band)
 if(gap===2)box(x,y+side*.27,head-.5,1.26,.76,.37,band)
 }
 if(gap%3===0)for(let k=0;k<=3;k++)box(x,y+side*.062,start+k*le*.25,1.19,.41,.145,grid)
 }
 for(let j=-3;j<=3;j++)if(j%2)box(j*w*.124,y+side*.51,4.98+(j+3)%3*3.6,1.49,1.31,.36,band)
 }
 cap(0,0,h-.24,w,l,wall,0x929a98)
 for(let s of [-1,1])box(w*.38*s,0,h+.46,w*.24,l*.99,2.26,wall)
 if(q===18){
 let y=l*.5
 frontDoor(0,-y-.24,10,p,2,-1)
 slab(0,-y-1.56,4.29,16.6,4.87,.23,0x585f60)
 }
 if(q===21){
 for(let e of [-1,1])mass(e*5.5,l*.5+.2,.84,1.24,5.38,grid)
 slab(0,l*.5+.85,4,13.72,3.78,.32,0x4a5253)
 sign(0,l*.5+.59,4.67,11.8,1.43,owner.id)
 }
}
function jadeTeaching(p){
 const {id,w,l,z:h}=p,white=0xefece0,slate=0x416676,shadow=0x899c9e
 if(!p.name){openLink(p,90,3,4.01,white,0xe6e6de,1.56);return}
 let number=parseInt(p.name),e=number%2?-1:1,phase=Math.floor((number-1)/2)
 let yFront=phase===2||phase===3?(number<7?-1:1):1
 const wing=clamp(w*.245,10,14.3),body=w-wing
 frameOf(p)
 mass(-e*wing*.5,0,body,l-.86,16.62,white,4)
 mass(e*body*.5,0,wing,l+(phase%2?1.6:.76),h-.23,white,0,5)
 for(let s of [-1,1]){
 let y=s*(l/2-.36)
 let cols=round(body/4.62)
 for(let i=0;i<4;i++){
 let z=.21+4.05*i
 strip(-e*wing*.5,y,z+.89,body-.98,2.49,cols*3,1,0x50798d,s<0)
 box(-e*wing*.5,y+s*.2,z+.42,body+.44,.62,.5,white)
 }
 for(let k=0;k<=cols;k++){
 let u=-e*wing*.5+body*(k/cols-.5)
 box(u,y+.33*s,0,k%3===0?1.16:.45,.98,16.59,white)
 }
 let t=e*body*.5
 strip(t,y+s*1.32,.92,wing*.64,14.43,6,4,0x48687c,s<0)
 for(let j=-1;j<=1;j++)box(t+j*wing*.31,y+s*1.48,.67,.39,.62,15.58,white)
 }
 let core=e*(body/2-wing*.37)
 frontDoor(core,(l/2+1.19)*yFront,6.67,p,0,yFront)
 for(let end of [-1,1]){
 frameOf(p,end*90,end*w*.5,0)
 for(let j=0;j<4;j++){
 let z=1.12+j*3.91
 for(let i=-2;i<=2;i++)strip(i*1.63,-.12,z,.86,2.04,1,1,0x3e6474,true)
 }
 }
 frameOf(p)
 facadeRoof(-e*wing*.5,0,body+.33,l-.65,16.62,slate)
 facadeRoof(e*body*.5,0,wing+.04,l+1.28,h,0x385967)
 if(phase>0&&phase<5){
 let tip=-e*(w*.5-3.64)
 mass(tip,0,6.92,l+.39,18.64,white,4)
 facadeRoof(tip,0,7.1,l+.75,18.72,slate)
 }
 for(let j=0;j<3;j++)box(e*body*.5,0,h+.26+j*.23,wing+.56,l+2.38,.105,shadow)
}
function jadeDorm(p){
 let k=(p.id-88)%4,{w,l}=p,wall=0xe1d7bf,rail=0xe8e2cd,tile=0x536979
 if(k===2){openLink(p,90,5,3.44,0xd8cebb,rail,1.5);return}
 frameOf(p)
 if(k===3){
 mass(0,0,w,l,6.9,wall,0,3)
 for(let s of [-1,1]){strip(0,s*(l*.5+.1),.47,w*.86,5.73,4,2,0x395766,s<0)}
 slab(0,0,6.92,w+.24,l+.42,.5,rail)
 return
 }
 const h=20.51
 mass(0,0,w,l-1.04,h,wall,6,6)
 rowsOfBalconies(w-.36,l/2-.45,h,6,0,0xdfd6bd,0xf0ead7,0x4b6067)
 for(let j=0;j<6;j++){
 box(0,-l/2+.05,.43+j*3.32,w,.92,.43,rail)
 for(let e of [-1,1])box(e*(w*.5-.72),-l/2,1+j*3.3,1.03,.76,.61,0xa7acaa)
 }
 facadeRoof(0,0,w+.11,l+.15,h,tile)
 for(let s of [-1,1]){
 frameOf(p,-s*90,s*w*.5,0)
 box(0,.08,0,l-.96,.26,h,wall)
 box(0,.32,.12,3.11,.35,h+.73,0xb7b6a5)
 for(let i=0;i<6;i++){
 let z=.42+i*3.35
 strip(0,.535,z+.32,2.37,2.78,2,1,0x536971)
 for(let j of [-1,1]){
 segmentArc(j*4.24,.08,1.203,1.37,.015,pi-.015,z+.14,z+.93,0,0xe8decc,8,0,0,true)
 segmentArc(j*4.24,.08,1.18,1.36,0,pi,z+.94,z+1.04,0,0x6c706d,8)
 }
 }
 for(let j of [-1,1]){
 box(j*1.57,.52,.09,.26,.86,h+2.06,rail)
 face(world(j*1.39,.36,h),world(j*5.62,.36,h),world(j*1.39,.36,h+2.85),null,wall)
 }
 }
 frameOf(p)
 if(k===0)frontDoor(-w*.304,l*.5+.83,5.23,p,1)
}
function jadeGate(p){
 if(p.id===0)return jadeNorthPlaza(p)
 if(p.id===2)return jadeSouthGate(p)
 let {w,l,z:h}=p,buff=0xd8cfba,navy=0x304d63
 for(let s of [-1,1]){
 mass(s*w*.444,0,w*.128,l,h,buff,0,5)
 mass(s*w*.221,0,w*.036,l*.65,h*.77,buff)
 slab(s*w*.221,0,h*.58,w*.075,l*.96,.47,0xe8e2d6)
 glass(s*w*.334,.01,.18,w*.172,l+.52,h*.463,4,3,0x345f87)
 footprint(s*w*.334,0,w*.172,l+.54,h*.49)
 for(let i=0;i<4;i++)box(s*w*.334,0,.13+i*.158*h,w*.178,l+.64,.126,navy)
 }
 slab(0,0,h*.671,w,l+.3,h*.292,buff)
 for(let s of [-1,1]){
 sign(0,s*(l*.5+.26),h*.704,w*.4,h*.19,242,s<0)
 }
}
function emeraldCampus(p){
 let {id,t}=p
 if(t==='lib')emeraldLibrary(p)
 else if(id>=18&&id<=21)artGallery(p)
 else if(id===22||id===23)scienceTower(p)
 else if(id===24||id===25)scienceAnnex(p)
 else if(id===26)scienceCrossings(p)
 else if(t==='teach')jadeTeaching(p)
 else if(t==='dorm')jadeDorm(p)
 else if(id===35)jadeGym(p)
 else if(id===38)jadeStand(p)
 else if(t==='gate')jadeGate(p)
 else if(t==='lab'&&id>65)jadeLab(p)
 else if(t==='food'||t==='hall'||t==='clinic')sharedServices(p)
 else return false
 return true
}
function jadeLab(p){
 let {w,l,z:h,id}=p
 const workshop=id>=79&&id<=83,training=id>=85
 let slate=0x46576a,cream=0xf0ebdc,beamCol=training?0xaf6c50:0x86a1ad
 frameOf(p)
 if(w<10){
 mass(0,0,w,l,h,cream,2)
 slab(0,0,h,w+.65,l+.59,.55,slate)
 return
 }
 mass(0,0,w,l,h,cream,0,3)
 for(let s of [-1,1]){
 let y=s*(l*.5+.14)
 let floors=workshop?2:4
 for(let i=0;i<floors;i++){
 let zz=.42+i*(h-.5)/floors
 strip(0,y,zz+.82,w-1.61,(h-.5)/floors*.61,Math.ceil(w/1.78),1,0x43616f,s<0)
 box(0,y,zz+.49,w+.34,.77,.27,beamCol)
 }
 let n=Math.ceil(w/6.2)
 for(let j=0;j<=n;j++)box((j/n-.5)*(w-.34),y+.14*s,.17,.51,.71,h+.25,cream)
 }
 if(workshop){
 let n=Math.ceil(w/14)
 for(let i=0;i<n;i++)monoRoof(((i+.5)/n-.5)*w,0,h+1.61,w/n+.02,l+.82,2.47,0,slate,0x9eb3b8)
 }else if(training){
 cap(0,0,h,w,l,slate)
 for(let s of [-1,1])box(s*w*.42,0,h,5.54,l+.38,1.55,beamCol)
 }else{
 cap(0,0,h,w,l,cream)
 for(let s of [-1,1])facadeRoof(s*w*.39,0,w*.21,l+.48,h+1.23,slate)
 mechanical(0,0,w*.52,l,h+.94)
 }
 if(p.name)frontDoor(0,l*.5+.62,7.4,p,2)
}

// Photo references are attached to the campus place records. Axes follow the
// plan, and the gate heights are estimated from the perspective photographs.
function jadeSouthGate(p){
 frameOf(p)
 const buff=0xc2b0a5,stone=0xd2c6b8,gray=0x6b7378,white=0xefece6,blue=0x244457
 // Viewed from outside, the end walls splay outwards to meet the eaves.
 // The structural beam is recessed behind a deep grid of projecting rafters.
 for(let s of [-1,1]){
  const x=21.15*s
  mass(x,0,5.79,8.64,11.79,buff,0,5)
  for(let z of [.27,2.12,3.52,4.92])slab(x,0,z,5.92,8.79,z<1?.53:.294,white)
  for(let h of [6.22,7.26,8.28,9.29,10.31]){
   box(21.93*s,4.353,h,1.16,.085,.153,stone)
  }
  const pt=(y,z)=>world(s*(15.13+.472*(y+2.3)),y,z)
  for(let j=0;j<8;j++){
   let a=-2.3+j*.831,b=a+.831
   face(pt(a,5),pt(b,5),pt(b,11.69),pt(a,11.69),stone,.875+.07*s)
   beam([s*(15.13+.472*(a+2.3)),a,5.01],[s*(15.13+.472*(a+2.3)),a,11.67],.019,0x99918a)
  }
  face(pt(-2.3,5),pt(4.348,5),world(18.36*s,-2.3,5),null,buff)
  mass(16.9*s,-3.26,3.39,2.22,11.785,buff,0,5)
  mass(11.83*s,1.12,8.53,6.229,4.922,blue)
  glass(11.83*s,1.12,.44,8.68,6.41,4.68,6,4,blue)
  for(let h of [.1,.53,1.51,2.58,3.64,4.76,5.11]){
   box(11.83*s,1.12,h,8.864,6.583,h===.1?.43:.137,h<1?white:gray)
  }
  for(let i=0;i<4;i++){
   let u=s*(7.55+i*2.866)
   for(let d of [-1,1])box(u,1.12+d*3.291,.343,.145,.22,4.94,gray)
   for(let d of [-1,1])box(u+.237*d,1.12+3.256,.443,.042,.133,4.557,0x557485)
  }
  for(let v of [-1.86,1.12,4.102])box(11.83*s,v,4.925,8.93,.176,.406,gray)
  slab(11.83*s,1.12,5.244,8.782,6.427,.126,0x557888)
  mass(6.34*s,-.52,1.49,5.414,8.028,buff,0,5)
  for(let u of [6.047,6.693])box(s*u,2.242,.541,.082,.11,7.481,stone)
  for(let z of [.121,.647,5.494,7.344])box(6.34*s,-.52,z,1.594,5.567,.199,white)
  mass(7.241*s,.318,.66,3.839,5.383,stone,0,5)
  slab(6.34*s,2.341,5.56,2.096,.523,.947,stone)
  // Short open leaves delineate the separate lanes and keep the centre free.
  mass(5.297*s,-.732,.274,2.21,1.055,gray)
  for(let j=0;j<7;j++)box(s*(5.294-j*.038),-.445,1.03+j*.448,.129,.147,.453,j%2===0?white:0xb74336)
  for(let t of [-1,1])for(let j=0;j<6;j++){
   box(s*16.91,t*1.69+j*.22,.051,.061,.076,1.46,gray)
  }
  for(let z of [.23,.86,1.37])box(s*16.91,.5,z,.075,4.918,.078,gray)
  footprint(16.91*s,.5,.19,4.989,1.47)
 }
 // The smaller lintel behind the two supports is independent of the roof.
 slab(0,-.96,5.628,16.344,3.499,.221,gray)
 slab(0,-.968,5.854,16.122,3.347,.821,stone)
 for(let s of [-1,1]){
  slab(0,-.96+1.706*s,5.851,16.33,.13,.073,white)
  for(let j=-4;j<=4;j++)box(j*1.673,-.96+1.694*s,5.932,.035,.125,.696,0x988f83)
 }
 slab(0,-2.972,7.742,31.19,2.551,.216,0x8b8279)
 material(5,0,-3.12,7.961,31.581,2.28,3.826,buff)
 for(let j of [-1,1])sign(0,-3.12+1.162*j,8.889,14.072,2.562,2,j<0)
 // Overhang and exposed soffit, accentuated at walking height.
 slab(0,.026,11.367,48.01,8.628,.474,buff)
 slab(0,.082,11.841,48.26,8.855,.159,gray)
 for(let i=-11;i<=11;i++){
  let x=i*1.913
  slab(x,1.757,10.871,.41,5.91,.576,stone)
  box(x,4.723,10.769,.451,.2,.78,white)
  if(i%2===0)soffit(x,.78,10.87,.261,.52,0xfff4d1)
 }
 for(let d of [-1,1])slab(0,d*4.262,11.652,47.979,.266,.191,white)
}
const northRailX=9.16,northRailStart=-13.5,northRailSpan=12.5
function jadeNorthRails(p){
 // Fit the rails to the finished slope without adding foundation locks.
 const start=geometry.length,white=0xf2f1e9
 frameOf(p)
 // Thin stone inlay follows the terrain. It does not create a step.
 const inlay=(x,y)=>world(x,y,terrainZ(p.x+x,p.y+y)+.018)
 for(let side of [-1,1]){
  const a=side*7.01,b=side*7.26
  for(let [l,r] of [[-7.45,-5.5],[-5.5,-.49]]){
   face(inlay(a,l),inlay(b,l),inlay(b,r),inlay(a,r),0x706d5f)
  }
  face(inlay(0,-7.49),inlay(a,-7.49),inlay(a,-7.34),inlay(0,-7.34),0x7a7568)
  const x=side*northRailX,step=northRailSpan/5
  const foot=y=>terrainZ(p.x+x,p.y+y)
  for(let j=0;j<=5;j++){
   const y=northRailStart+j*step,z=foot(y)
   box(x,y,z-.018,.36,.24,.087,0x43484a)
   box(x,y,z+.06,.093,.093,.827,white)
   box(x,y,z+.684,.098,.098,.088,0xc84933)
   if(!j)continue
   for(let h of [.193,.79])beam([x,y-step,foot(y-step)+h],[x,y,z+h],.071,white)
   for(let i=1;i<9;i++){
    const t=y-i*step/9,b=foot(t)
    beam([x,t,b+.21],[x,t,b+.776],.046,white)
   }
  }
 }
 captureBlock(p,start);origin(0,0)
}
function jadeNorthPlaza(p){
 const marble=0xf7f8f6,brick=0x772e27,gray=0xc7c4b9,night=0x303c43,trim=0xe2e2d9
 // Keep the central approach and its slightly offset landmark on separate
 // pads. The two pedestrian routes pass on either side of the inscription.
 frameOf(p)
 mass(0,.331,14.01,1.394,3.327,brick,0,3)
 flat(0,1.059,.106,13.992,3.21,0x722f28,0,0,3)
 sign(0,-.398,.115,13.992,3.202,0,true)
 slab(0,.331,3.316,14.086,1.478,.078,0x632820)
 box(0,.331,0,14.074,1.53,.121,0x492523)
 for(let side of [-1,1]){
  footprint(side*northRailX,northRailStart+northRailSpan/2,.16,northRailSpan,.89)
  mass(8.116*side,-.284,2.254,1.487,2.489,marble)
  // Pale marble returns with a pair of tapered mineral veins.
  const panel=8.116*side
  flat(panel,-1.034,.012,2.253,2.465,0xd4d7d5,0,0,0,true)
  for(let h of [.59,1.8]){
   const edge=(j,t)=>{
    const u=j/16,k=side*u*9+h*6
    const z=h+(.29+.074*side)*(u-.5)+.092*sin(k)+.046*sin(3.7*k)+.022*sin(6*k)
    return world(panel+2.251*(u-.5),-1.04,z+t*(.026+.018*sin(2.1*k)))
   }
   for(let j=0;j<16;j++)face(edge(j+1,0),edge(j,0),edge(j,1),edge(j+1,1),0xc0c4c3,1+.04*sin(j+side))
  }
  slab(8.116*side,-.284,2.476,2.296,1.566,.077,0xf4f2e9)
  const u=10.675*side,v=1.537
  mass(u,v,1.996,2.48,2.623,gray,0,3)
  glass(u,v,.811,2.086,2.569,1.558,3,1,0x517992)
  box(u,v,0,2.104,2.61,.19,night)
  for(let z of [.719,2.328])box(u,v,z,2.164,2.634,.127,trim)
  box(u,v,1.992,2.118,2.609,.052,trim)
  for(let a of [-1,1]){
   for(let b of [-1,1])box(u+a*1.008,v+b*1.256,.183,.135,.147,2.314,trim)
   box(u+a*.348,v-1.296,.834,.054,.047,1.521,trim)
  }
  for(let k of [-1,0,1])box(u+side*1.052,v+k*.642,.834,.052,.057,1.516,trim)
  for(let z of [.36,.554])box(u,v,z,2.016,2.5,.023,0x8b8a81)
  const door=u+side*.389
  flat(door,v+1.325,.173,.867,2.16,night)
  flat(door,v+1.333,.805,.726,1.426,0x52778b,1,1,2)
  for(let a of [-1,1])box(door+a*.437,v+1.34,.173,.052,.053,2.16,trim)
  box(door-side*.307,v+1.369,.91,.042,.053,.317,trim)
  slab(u,v,2.446,2.35,2.91,.09,trim)
  slab(u,v,2.53,2.49,3.026,.192,night)
  slab(u,v,2.718,2.52,3.052,.059,trim)
  for(let s of [-1,1]){
   box(u,v+s*1.521,2.586,2.37,.023,.046,trim)
   for(let a of [-1,0,1])box(u+a*1.092,v+s*1.528,2.511,.057,.061,.224,gray)
  }
  mass(side*12.064,.964,.542,.591,1.19,0xdd933c)
  flat(side*12.064,.659,.768,.365,.211,night,0,0,0,true)
  flat(side*12.064,.648,.819,.239,.072,0xf7ce70,0,0,0,true)
  for(let z of [.018,1.12])box(side*12.064,.964,z,.56,.61,.085,night)
  for(let j=0;j<8;j++){
   let x=side*(12.062+j*.047)
   box(x,.913,1.067+j*.326,.093,.171,.328,j%2===0?night:0xf0c340)
  }
  for(let n=0;n<=3;n++){
   const a=side*(18.7+n*2.485)
   mass(a,0,.342,.512,1.152,marble)
   if(n===3)break
   footprint(a+side*1.242,0,2.52,.119,.985)
   for(let j=1;j<12;j++)box(a+side*j*.208,0,.216,.061,.084,.661,0xe2e4db)
   for(let z of [.238,.85])box(a+side*1.24,0,z,2.497,.109,.074,0xe7e6db)
  }
 }
 frameOf(p,17,-.36,28.37)
 // The red loop is behind the wall, raised above a dark stone plinth.
 // Sweep a solid tapered rectangular ribbon along the curling centreline.
 mass(0,0,3.31,3.21,.736,0x8d473d)
 slab(0,0,.733,3.42,3.284,.126,0xc6b8a4)
 const path=[]
 function cubic(a,b,c,d,n){
  for(let k=0;k<n;k++){
   let t=k/n,s=1-t
   path.push(a.map((v,j)=>v*s*s*s+3*b[j]*s*s*t+3*c[j]*s*t*t+d[j]*t*t*t))
  }
 }
 cubic([.42,.014,.8,.63],[-.44,-.21,3.48,.521],[-2.32,-.24,5.09,.429],[-1.62,.162,6.093,.371],14)
 cubic([-1.62,.162,6.093,.371],[-.83,.35,7.47,.294],[1.423,.803,6.834,.359],[1.29,.719,5.436,.261],14)
 cubic([1.29,.719,5.436,.261],[1.18,.701,3.74,.324],[-1.37,.925,3.82,.327],[-1.93,.924,5.54,.406],17)
 cubic([-1.93,.924,5.54,.406],[-3.09,.983,9.389,.481],[1.538,.125,8.127,.593],[4.579,-.54,7.024,.47],21)
 path.push([4.579,-.54,7.024,.47])
 const rings=path.map(([x,y,z,w],i)=>{
  let a=path[max(0,i-1)],b=path[min(path.length-1,i+1)]
  let dx=b[0]-a[0],dz=b[2]-a[2],q=.5*w/hypot(dx,dz)
  return [[-1,-1],[-1,1],[1,1],[1,-1]].map(([s,t])=>world(-x-s*q*dz,y+t*.354,z-s*q*dx))
 })
 for(let i=1;i<rings.length;i++)for(let j=0;j<4;j++){
  const k=(j+1)%4
  face(rings[i-1][j],rings[i-1][k],rings[i][k],rings[i][j],j%2?0xbc2724:0x921f24,.87+.13*sin(i*.141+2.38*j))
 }
 face(...rings.at(-1),0x881e22)
 frameOf(p)
}

// The gym has two shallowly bowed roof shells. The outside edges, web
// members and the pale walls below the clerestory are separate meshes.
function jadeGym(p){
 frameOf(p)
 const shell=0xf1e6d9,cream=0xf4f0e6,steel=0x728592,glassTint=0x344d5b,plinth=0xb9938b
 const {w,l}=p,b=w*.5,a=l*.5
 function arch(u){return 15.64+2.58*(1-((abs(u)-.485*b)/(.53*b))**2)}
 mass(0,0,w,l,11.72,shell,0,5)
 for(let side of [-1,1]){
  const y=side*(a+.031)
  material(5,0,y,.035,w,.14,1.478,plinth)
  for(let i=-5;i<=5;i++){
   const x=i*w/11,bay=w/11
   const start=abs(i)<2?.96:1.503
   material(5,x,y+side*.064,start,bay-.27,.187,9.846-start,abs(i)<2?0xd3bdb2:shell)
   strip(x,y+side*.222,9.741,bay-.324,1.882,6,1,glassTint,side<0)
   for(let v of [9.585,11.62])box(x,y+side*.216,v,bay+.019,.294,.181,cream)
   if(abs(i)===5||abs(i)===2){
    for(let j of [2.037,5.83]){
     strip(x,y+side*.222,j,bay-.842,2.163,5,1,glassTint,side<0)
     box(x,y+side*.286,j-.2,bay-.661,.446,.198,cream)
    }
   }else if(abs(i)<2){
    strip(x,y+side*.211,.913,bay-.128,8.54,5,3,glassTint,side<0)
    for(let u of [-2.81,0,2.81])box(x+u,y+side*.267,.741,.11,.263,8.914,steel)
    for(let z of [4.21,7.67])box(x,y+side*.28,z,bay,.327,.159,steel)
   }else{
    for(let j=1;j<=9;j++)box(x,y+side*.185,1.54+j*.822,bay-.231,.041,.023,0xccc2b9)
   }
  }
  for(let i=-5.5;i<6;i++){
   const x=i*w/11
   box(x,y+side*.341,.118,.358,.965,arch(x)-1.479,cream)
   for(let z of [.19,.969,9.531,11.451])box(x,y+side*.361,z,.467,1.065,.189,0xe0dcd3)
  }
  // East and west returns.
  frameOf(p,-side*90,side*b,0)
  material(5,0,.123,0,l,.31,13.19,0xe7d8cb)
  for(let i=-2;i<=2;i++){
   let u=i*(l-1)/5
   for(let z of [5.21,9.72])strip(u,.284,z,l/5-.73,1.88,6,1,glassTint)
   box(u-3.47,.34,.16,.313,.813,13.29,cream)
  }
  slab(0,.29,13.146,l+.006,1.527,.41,cream)
  doors(0,.409,.31,6.973,3.31,3)
  slab(0,.931,3.724,8.35,2.66,.26,steel)
  stairs(0,.467,0,7.652,2,.155,.464,0xb7b4ad)
  frameOf(p)
 }
 // Separate, gently convex pages meet in a valley along the midline.
 const tail=a+3.199
 for(let s of [-1,1]){
  const n=24
  for(let j=0;j<n;j++){
   const u=i=>s*i/n*(b+1.49),w0=u(j),w1=u(j+1)
   const q=(i,y,dz=0)=>[u(i),y,arch(u(i))+dz]
   const at=(i,y,dz=0)=>world(...q(i,y,dz))
   face(at(j,-tail),at(j+1,-tail),at(j+1,tail),at(j,tail),0x72aada,.948+.084*cos(j*.111-.3))
   face(at(j,-tail,-.495),at(j+1,-tail,-.495),at(j+1,tail,-.495),at(j,tail,-.495),0x81939b)
   beam(q(j,-tail,.028),q(j,tail,.028),.062,0x98c4e1)
   for(let e of [-1,1]){
    const fy=e*(a+.29)
    if(j<n-1){
     face(world(w0,fy,11.59),world(w1,fy,11.59),at(j+1,fy,-1.31),at(j,fy,-1.31),shell,.91+.054*e)
     face(at(j,fy,-1.31),at(j+1,fy,-1.31),at(j+1,fy,-.482),at(j,fy,-.482),0x515e66)
    }
    beam(q(j,e*tail,-.235),q(j+1,e*tail,-.235),.541,0xe1ecf1)
    for(let dz of [-.03,-.437])beam(q(j,e*tail+e*.293,dz),q(j+1,e*tail+e*.293,dz),.06,0xb9cee2)
    beam(q(j,fy,-1.26),q(j+1,fy,-1.26),.119,cream)
    beam(q(j,e*(tail-.515),-1.159),q(j+1,e*(tail-.515),-1.159),.136,steel)
    beam(q(j,e*(tail-.515),j%2?-1.16:-.494),q(j+1,e*(tail-.515),j%2?-.494:-1.16),.09,cream)
    if(j%2===0){
     beam(q(j,fy,-1.284),q(j,e*(tail-.49),-.514),.15,cream)
     beam(q(j,e*(tail-.51),-1.16),q(j,fy,-1.16),.153,steel)
    }
   }
  }
  for(let d of [.049,-.379])beam([s*(b+1.49),-tail,arch(b+1.49)+d],[s*(b+1.49),tail,arch(b+1.49)+d],.213,cream)
 }
 // Steps, splayed side walls, rails, and canopy at the south entrance.
 for(let s of [-1,1]){
  mass(s*10.92,a+1.99,.521,4.72,1.027,plinth)
  slab(s*10.92,a+1.99,1.02,.619,4.812,.126,cream)
  beam([s*10.829,a+1.52,1.931],[s*10.829,a+4.279,1.126],.09,steel)
  for(let j=0;j<4;j++)box(s*10.829,a+1.539+j*.89,.966-j*.249,.08,.091,.98,steel)
 }
 slab(0,a+.86,.038,21.614,1.72,.79,0xbcb4af,0xe6dcd2)
 stairs(0,a+1.72,0,21.508,5,.166,.46,0xb99e93)
 for(let i of [-1,0,1])doors(i*6.138,a+.462,.845,5.428,3.828,3)
 slab(0,a+2.013,4.932,23.241,4.761,.273,steel)
 for(let k=-7;k<=7;k++){
  let u=k*1.575
  box(u,a+2.174,4.785,.094,4.275,.159,0x586674)
  if(k%2===0)beam([u,a+.41,6.396],[u,a+4.034,5.17],.054,steel)
 }
 sign(0,a+4.443,5.146,5.94,1.312,35)
 frameOf(p)
}
// Local v points towards the pitch. Use a continuous ramp on the stair
// aisles to avoid head jerk, flat terraces everywhere else.
const bleachers={front:11.78,back:1.7,top:3.36,bays:[-32,-19.2,-6.4,6.4,19.2,32]}
function spectatorHeight(x,y){
 const v=x-628.5,u=120-y
 if(abs(u)>40.22||v< -3.48||v>bleachers.front)return 0
 if(v<bleachers.back)return bleachers.top
 const t=(bleachers.front-v)/(bleachers.front-bleachers.back)*10
 if(bleachers.bays.some(a=>abs(u-a)<5.231)){
  let j=min(9,Math.floor(t)),seat=abs(t-j-.727)<.254
  return (j+1)*.336+(seat?.308:0)
 }
 return t*.336
}
function jadeStand(p){
 const gray=0x65727a,white=0xf3eee3,buff=0xdad2c6,roof=0x87a6b5
 frameOf(p,-90)
 mass(0,-5.281,95.76,4.582,7.37,buff,0,5)
 for(let s of [-1,1]){
  mass(s*44.116,.48,7.67,11.61,6.62,white,0,5)
  for(let z of [1.324,4.234])strip(s*44.116,6.315,z,6.31,1.614,5,1,0x466270)
  slab(s*44.09,.042,6.62,8.04,13.61,.253,buff)
  rails([s*40.141,6.518],[s*40.141,11.76],1.738,.89,6,gray)
  footprint(s*40.139,9.059,.184,5.386,2.6)
  sign(s*44.116,6.452,3.043,5.21,1.048,p.id)
 }
 strip(0,-7.604,1.15,94,5.238,54,2,0x354c58,true)
 for(let u=-45;u<=45;u+=5){
  material(5,u,-7.644,0,.475,.338,7.332,white)
  if(abs(u)<39.6)box(u,-2.944,3.29,.36,.47,3.974,white)
 }
 for(let z of [1.026,3.675,6.52])box(0,-7.685,z,95.67,.405,.243,buff)
 doors(0,-7.712,.16,7.17,3.32,3,-1)
 slab(0,-8.539,3.613,9.2,2.69,.241,gray)
 sign(0,-8.004,4.221,6.77,1.437,p.id,true)
 slab(0,-5.243,7.195,96.274,5.011,.423,white)
 strip(0,-2.91,4.19,79.23,2.44,52,1,0x496b78)
 slab(0,-.682,.016,80.526,4.854,3.344,0xb3afa6,white)
 const {front,back,bays}=bleachers
 for(let j=0;j<10;j++){
  const y=front-1.008*(j+.5),h=.336*(j+1)
  box(0,y-.25,0,80.687,.511,h,0xb19085,0xecd8c5)
  box(0,y+.252,0,80.687,.508,h-.168,0x998478,0xd6c8ba)
  for(let i=-3;i<=3;i++){
   box(i*12.8,y+.247,h-.169,2.342,.501,.009,gray,0xe5e0d7)
   box(i*12.8,y+.489,h-.205,2.248,.112,.039,white)
   box(i*12.8,y-.022,h-.019,2.248,.112,.025,white)
  }
  for(let u of bays){
   const tone=abs(u)<10?0xbd5842:0x6595bb
   box(u,y+.246,h-.181,10.421,.516,.179,0xab887d,0xe2cbbc)
   box(u,y-.209,h+.061,10.31,.227,.087,gray)
   for(let k=-8;k<=8;k++){
    const x=u+.606*k,t=tint(tone,.972+.066*sin(k*2.4+j*5.27))
    // Separate seat pans and sloped backs leave the mounting rail visible.
    const at=(s,v,z,r=1)=>world(x+s*.276*r,y+v,h+z)
    face(at(-1,.013,.244),at(1,.013,.244),at(1,-.349,.203),at(-1,-.349,.203),t,1.16)
    face(at(-1,.013,.244),at(1,.013,.244),at(1,.019,.127),at(-1,.019,.127),t,.82)
    face(at(-1,-.348,.181),at(1,-.348,.181),at(1,-.453,.491,.89),at(-1,-.453,.491,.89),t,.88)
    face(at(-1,-.453,.491,.89),at(1,-.453,.491,.89),at(1,-.501,.477,.89),at(-1,-.501,.477,.89),t,1.24)
    for(let side of [-1,1])face(at(side,-.354,.203),at(side,.013,.244),at(side,.019,.127),at(side,-.369,.107),t,.72)
    if(k%2===0)box(x,y-.212,h,.302,.19,.194,gray)
   }
  }
 }
 // Six stayed roof supports and a shallow dip in the centre of the roof.
 function height(v){return 11.18+.026*(v-2.2)**2}
 for(let k=0;k<22;k++){
  const a=k-8.2,b=a+1
  const node=(u,v,d=0)=>[u,v,height(v)+d]
  const panel=(v,d)=>world(...node(v[0],v[1],d))
  for(let d of [0,-.34])face(panel([-27,a],d),panel([27,a],d),panel([27,b],d),panel([-27,b],d),d?0x839093:roof,.89+.092*sin(k*.196))
  for(let s of [-1,1])beam(node(s*27,a,-.12),node(s*27,b,-.12),.451,white)
  beam(node(-27,b,-.36),node(27,b,-.36),.094,white)
  for(let j=-5;j<=5;j++){
   let u=j*5.187
   beam(node(u,a,-1.013),node(u,b,-1.013),.127,gray)
   beam(node(u,a,k%2?-.339:-1.013),node(u,b,k%2?-1.013:-.339),.093,white)
  }
 }
 for(let y of [-8.2,13.8])slab(0,y,height(y)-.409,54.389,.39,.469,white)
 for(let i=0;i<6;i++){
  const x=(i-2.5)*10.23
  box(x,-5.071,7.501,.622,.82,height(-5.07)-7.784,white)
  rod(x,-5.07,height(-5.07),.152,.058,5.373,gray,10)
  rod(x,-5.07,height(-5.07)+.693,.412,.173,.435,gray,8)
  for(let y of [-8.12,7.11,13.64])beam([x,-5.071,height(-5.07)+1.24],[x,y,height(y)+.066],.068,gray)
 }
 frameOf(p)
}

function huiGate(p){
 let {w,l,z:h}=p
 let white=0xedece6,ink=0x42484a,gray=0xb3b4ad
 if(p.id!==0){
 for(let s of [-1,1]){
 mass(s*w*.39,0,w*.125,l,h*.73,white)
 mass(s*w*.239,0,.8,l*.87,h*.72,gray)
 slab(s*w*.348,0,h*.73,w*.283,l+.18,.45,ink)
 }
 slab(0,0,h*.58,w*.54,l*.74,2.94,white)
 for(let s of [-1,1])sign(0,s*l*.38,h*.58+.39,13.4,2.2,242,s<0)
 return
 }
 // Broad stone lintels step back in depth on both sides of the carved memorial gate.
 const light=0xe3e0d6,shadow=0x918d84,relief=0xb3aea0
 for(let s of [-1,1]){
 for(let j=0;j<3;j++){
 let reach=26.5-j*3.08,high=10.74-j*1.35,y=2.31-j*2.37,d=2.42
 mass(s*(reach-1.38),y,2.77,d,high,light,0,5)
 let stop=9.77-j*2.41
 let length=reach-stop,mid=s*(reach+stop)/2
 slab(mid,y,high-2.38,length,d,2.46,light,0xbfbdb6)
 mass(s*(stop+.82),y,1.64,d,high-2.38,light,0,5)
 slab(s*(stop-1.03),y,high-2.38,2.12,d,1.46,light)
 for(let k=1;k<=3;k++){
 box(s*(reach-1.38),y+1.24,k*2.01,2.76,.054,.053,relief)
 box(mid,y+1.236,high-.8*k,length,.052,.042,relief)
 }
 for(let k=0;k<4;k++)box(s*(reach-1.4-k*3.78),y+1.249,high-2.37,.047,.046,2.4,relief)
 box(mid,y-.88,high-2.45,length,.41,.23,shadow)
 }
 for(let j=0;j<2;j++){
 let x=s*(j?10.32:4.96),height=j?10.91:14.22
 // Tall straight columns rise above the lintels and stop at square caps.
 mass(x,4.32,1.05,1.11,height,0xcbc5b7,0,5)
 box(x,4.32,.02,1.66,1.92,1.21,shadow)
 for(let z of [1.22,1.58,height-.68,height-.33]){
 box(x,4.32,z,1.27,1.36,.22,0xd6d0c2)
 }
 for(let e of [-1,1]){
 box(x,4.91+j*.02,1.79,.12,.091,height-2.63,0xc4bda8)
 box(x+e*.338,4.91,1.72,.063,.093,height-2.2,relief)
 let path=[[x,4.31,1.09],[x,4.32+2.29*e,.52],[x,4.32+2.21*e,.05]]
 beam(path[0],path[1],.58,0x9f9d91)
 beam(path[2],[x,4.3,.28],.62,0xb5ad9c)
 }
 }
 let x=s*7.65
 slab(x,4.3,6.39,5.43,.99,.6,0xb9b5a9)
 slab(x,4.3,7.16,5.47,.96,1.5,0xcac6b7)
 slab(x,4.3,8.64,5.53,1.27,.34,0x989489)
 for(let j=-2;j<=2;j++){
 box(x+j*.85,4.84,7.34,.64,.13,1.08,0x9c988d)
 box(x+j*.85,4.96,7.49,.42,.12,.79,0xe1dacb)
 }
 }
 for(let z of [7.82,8.53,11.83]){
 slab(0,4.32,z,10.4,1.14,.42,0xd5d0c2)
 slab(0,4.32,z+.39,10.62,1.34,.16,shadow)
 }
 slab(0,4.32,8.99,9.47,1.13,2.84,0xbdb7a9)
 for(let s of [-1,1]){
 let y=4.32+s*.66
 box(0,y,9.19,9.11,.19,2.34,0xded8ca)
 sign(0,y+s*.121,9.41,8.62,1.88,243,s<0)
 for(let d of [-1,1]){
 for(let k=0;k<4;k++){
 let x=d*(4.49-k*.43)
 box(x,y,6.07+k*.396,.46,.57,1.89-k*.38,0xb8b1a0)
 box(x,y,12.52,.32,.34,.32+.12*(k%2),0xc9c4b4)
 }
 }
 }
 for(let j=-5;j<=5;j++){
 let x=.79*j,b=12.32+.29*cos(j*1.28)
 box(x,4.3,b,.64,1.06,.43,0xb0ad9e)
 if(abs(j)<5)beam([x,4.35,b+.24],[x+.79,4.35,12.56+.29*cos((j+1)*1.28)],.23,0xd6d1c4)
 }
}
function academy(p){
 let {id}=p,jt=id<24,primary=id===19||id===24,white=0xf2f1e9,line=0xc4c6c4,slate=0x50545a,screen=0x8b6045
 if(id>=21&&id<=23||id>=26){
 let main=id===23||id===30,mid=id===22||id===28,n=mid?3:4
 if(main&&jt){
 let w=p.w
 mass(0,0,w,9.47,13.51,white,0,0,3.66)
 for(let k=-2;k<=2;k++)mass(k*3.14,4.41,.64,1.5,3.91,white)
 strip(0,4.78,4.07,w-.85,10.27,10,4,0x435868)
 for(let k=-4;k<=4;k++)box(k*1.54,5.08,3.5,k%2===0?.82:.48,1.16,11.78,white)
 slab(0,0,16.88,14.48,10.81,.65,white,slate)
 sign(0,5.74,15.03,8.43,1.62,234)
 stairs(0,5.09,0,13.25,9,.094,.566,0x999da0)
 slab(0,-.03,.01,13.1,10.14,.831,0xbdbbb1)
 stairs(0,-5.104,0,13.25,6,.14,.458,0xaeb0af,-1)
 for(let e of [-1,1])mass(e*6.63,7.61,.56,5.42,1.25,white)
 return
 }
 if(id===30||id===26){
 let side=id===30?1:-1,w=p.w,l=p.l,top=15.89
 openLink(p,0,4,3.99,white,white,.84,0x464749)
 for(let k=0;k<3;k++){
 let z=3.95+k*3.97
 strip(0,side*(l*.5+.11),z+.2,w-.3,3.61,14,1,0x475b68,side<0)
 box(0,side*(l*.5+.2),z,w,.42,.68,0xc3c8c7)
 }
 for(let k=-4;k<=4;k++)box(k*w*.12,side*(l*.5+.31),3.87,.35,.62,12.34,white)
 for(let e of [-1,1])mass(e*(w/2-.34),0,.78,l+.5,19.34,white)
 monoRoof(0,0,top+1.77,w,l+.61,0,-side*3.39,slate,white)
 }else if(mid)openLink(p,0,n,3.94,white,white,.82,0x404649)
 else{
 mass(0,0,p.w+.5,p.l,p.z-4.2,white,n-1,0,4.01)
 for(let e of [-1,1])for(let s of [-1,1])mass(e*(p.w/2-.67),s*(p.l/2-.73),.74,.65,4.43,white)
 ridge(0,0,p.z-.21,p.w+.38,p.l,2.37,slate,white,white,.15)
 }
 return
 }
 frameOf(p,90)
 let w=p.l,l=p.w,E=primary?1:-1,count=jt?4:5,rise=jt?3.98:3.92,hh=count*rise
 let q=jt?3:4
 // The gap through the first storey lines up with the middle court.
 let middle=jt?-1.7:1.42,pass=jt?5.68:7.13
 for(let s of [-1,1]){
 let span=w/2-pass*.5-s*middle
 mass(s*(w/2-span*.5),0,span,l-.68,hh,white,0,0)
 }
 mass(middle,0,pass+.13,l-.68,hh-4.1,white,0,0,4.1)
 for(let e of [-1,1]){
 let y=e*(l*.5-.28),n=jt?16:20
 for(let k=0;k<n;k++){
 let x=w*((k+.5)/n-.5),open=abs(x-middle)<pass*.5+w*.25/n,sz=w/n
 let from=open?1:0
 strip(x,y,.84+from*rise,sz-.51,(count-from)*rise-1.24,3,count-from,0x414f56,e<0)
 for(let j=from;j<count;j++)box(x,y+e*.14,j*rise+.25,sz+.03,.56,1.16,jt?0xc7ced0:0xd0d2cf)
 box(x+sz*.5-.28,y+e*.29,from*rise,.58,.82,(count-from)*rise,white)
 if(jt&&e===E&&k>=n-6){
 for(let j=-2;j<=2;j++)box(x+j*.72,y+e*.76,3.93,.116,.19,7.93,screen)
 for(let j=0;j<=6;j++)box(x,y+e*.77,4.07+j*1.27,sz,.21,.122,screen)
 }
 }
 }
 slab(0,0,hh-.29,w+.59,l+.56,.57,white)
 for(let k=0;k<q;k++){
 let len=w/q,x=(k+.5-q/2)*len
 if(jt){
 if(k===2){
 mass(x,-E*1.51,len-.3,l*.62,3.73,white,1,0,hh)
 strip(x,E*l*.194,hh+.45,len-.58,2.42,12,1,0x3f5567,E<0)
 slab(x,-E*1.51,hh+3.72,len+.23,l*.65,.31,white)
 }
 if(k!==1)monoRoof(x,E*(k===2?l*.284:0),hh+(k===2?1.87:1.26),len-.29,k===2?l*.51:l+.36,0,(k===2?-3.84:-2.46)*E,slate,white)
 else{slab(x,0,hh,len,l,.64,line,0xc6c4b6);mechanical(x,0,len,l,hh+.68)}
 }else{
 monoRoof(x,0,hh+1.36,len-.18,l+.38,0,-2.61*E,slate,white)
 if(primary&&k===1){
 mass(x,-l*.19,len*1.26,l*.55,4,white,0,0,hh)
 for(let j=0;j<8;j++)strip(x+(j-3.5)*2.54,l*.106,hh+1.5,1.17,1.36,2)
 }
 }
 }
 if(!jt&&primary){
 // Folded canopy and tall fins run along the long western front.
 let y=l*.5+5.33
 let folds=[14.2,13.58,12.96,12.34,11.72,11.1,10.48,12.15,13.82,16.24,14.21,12.06,9.91,11.6,13.32,15.09,13.46,11.83,10.2]
 function profile(t){return folds[t]}
 for(let i=0;i<18;i++){
 let u=w*(i/18-.5),v=u+w/18,h=profile(i),k=profile(i+1)
 let c=(x,y,z)=>world(x,y,z)
 surface=4
 face(c(u,y,h),c(v,y,k),c(v,y-5.74,k+1.94),c(u,y-5.74,h+1.94),slate,.88+.12*cos(i))
 surface=0
 face(c(u,y,h-.39),c(v,y,k-.39),c(v,y-5.74,k+1.55),c(u,y-5.74,h+1.55),0x929798,.87+.043*cos(i))
 beam([u,y,h],[v,y,k],.61,white)
 beam([u,y+.26,h+.14],[v,y+.26,k+.14],.161,0x46484b)
 beam([u,y-5.74,h+1.94],[u,y,h],.31,white)
 for(let v0=1;v0<7;v0++){
  const stepX=u+(v-u)*v0/7,riseZ=h+(k-h)*v0/7+.065
  beam([stepX,y-.04,riseZ],[stepX,y-5.71,riseZ+1.93],.071,0x4b4e55)
 }
 if(abs((u+v)/2)>5.03){
  const margin=.48,ht=min(k,h)-1.02
  for(let n=0;n<12;n++){
   const x=u+margin+(v-u-margin*2)*n/11
   box(x,y-.797,4.25,.112,.281,ht-3.97,0x77766b)
   box(x+.042,y-.624,4.25,.049,.12,ht-3.97,0x9a866a)
  }
  for(let z=4.25;z<ht;z+=2.31)box((u+v)/2,y-.835,z,v-u-.22,.21,.117,0x5b564c)
 }
 for(let j=0;j<2;j++){
 let t=u+(v-u)*j/2,ht=h+(k-h)*j/2
 if(abs(t)>4.06)mass(t,y-.21,j?.43:.69,.94,ht-.12,white)
 }
 }
 for(let e of [-1,1]){
 let x=e*w*.29
 slab(x,y+.45,4.74,9.14,4.71,.51,white)
 for(let j=0;j<24;j++){
  const z=j*.196,a=x+e*(5.54-j*.311)
  slab(a,y+1.65,z,.32,2.18,.21,0x9c9d9b,0xcacbc8)
  if(j%2===0)for(let s of [-1,1])box(a,y+1.65+s*1.02,z+.13,.061,.083,1.08,0x3c4242)
 }
 for(let side of [y+2.714,y+.58]){
  for(let [alt,thick,col] of [[-.056,.35,white],[.51,.042,0x424a48],[.825,.042,0x424a48],[1.239,.107,0x373d39]]){
   beam([x+e*5.54,side,alt],[x-e*1.76,side,4.617+alt],thick,col)
  }
  for(let j=0;j<4;j++)box(x-e*(1.89+j*.86),side,4.81,.075,.099,1.07,0x444949)
  for(let dz of [0,.38,.73])box(x-e*3.18,side,5.13+dz,2.89,.08,.089,0x484b49)
 }
 footprint(x+e*1.79,y+1.63,7.74,2.24,4.94)
 }
 sign(0,y+.57,6.43,9.54,1.8,235)
 slab(0,y-2.52,5.98,11.44,6.78,.45,white)
 box(0,y+.4,6.36,10.02,.25,1.99,white)
 for(let s of [-1,1]){
  const x=s*5.03
  box(x,y+.43,5.72,.463,.511,2.96,0xe1ded5)
  for(let k=0;k<7;k++)box(s*(5.66+k*.35),y-.067,6.49,.083,.543,4.28,0x897b6d)
  box(s*6.18,y-2.51,5.53,.238,5.63,.283,0xa7a9a9)
  for(let k=0;k<5;k++){
   box(s*2.41,y-1.09-k*1.412,5.92,.343,.47,.111,0x484e4e)
   box(s*2.41,y-1.09-k*1.412,5.866,.252,.378,.081,0xffedd1)
  }
 }
 for(let k=-3;k<=3;k++)box(k*1.31,y-2.45,5.907,.079,5.94,.121,0x99978f)
 // The front screen returns along the short ends of the covered gallery.
 for(let s of [-1,1]){
  for(let k=0;k<8;k++)box(s*(w/2-.08),y-1.18-k*.51,.42,.17,.124,9.21,0x877763)
  for(let k=0;k<3;k++)box(s*(w/2-.01),y-3.16,.46+k*4.56,.317,4.66,.23,0x606568)
 }
 }
 for(let s of [-1,1]){
 let end=s*(w*.5-1.1)
 box(end,0,.25,2.22,l+.121,hh,white)
 frameOf(p,s===1?0:180,0,s*w/2)
 for(let i=-1;i<=1;i++)strip(i*l*.23,.112,1.73,1.06,hh-3.44,1,count,0x395163)
 frameOf(p,90)
 box(end,-E*l*.29,0,2.38,1.69,hh+2.53,white)
 }
}
function xuanDorm(p){
 let {w,l,z:h,id}=p
 if(w<9){openLink(p,0,4,3.71,0xb2b5b1,0xe8e8de);return}
 let student=id>=46&&id<76,secondary=student&&(id-46)%3===1,unit=student?6:11
 let wall=0xf0f0e7,shade=0xb4b9bc,roof=0x52565c
 let size=student?w-6.51:w-4.8
 h=student?21.08:h
 mass(0,0,size,l-1.16,h,shade,unit,6)
 rowsOfBalconies(size-.09,l*.5-.56,h,unit,0,0xb3b9bd,0xe7e8df,0x49616b)
 for(let e of [-1,1]){
 let x=e*(size/2+(w-size)/4)
 mass(x,0,(w-size)/2,l,h+.81,wall)
 for(let j=0;j<unit;j++)strip(x,l*.5+.07,1+j*h/unit,.88,1.76,1,1,0x476476)
 box(x,0,h+.75,(w-size)/2+.24,l+.46,.22,roof)
 }
 if(student){
 ridge(0,0,h,size,l-.35,2.49,roof,wall,wall,.12)
 if(!secondary)frontDoor(-size*.27,l*.5+.61,4.2,p,2)
 }else{
 terrace(0,0,h,w,l,2.87,roof,wall,0xb8b7b0)
 for(let j of [-1,1])box(j*w*.23,-l*.47,0,2.37,3.43,h+1.89,wall)
 frontDoor(0,l*.5+.61,6.2,p,2)
 }
}
function xuanLab(p){
 let {w,l,z:h,id}=p,cream=0xebece5,gray=0xcacdcc
 let chemical=id>=82&&id<88
 mass(0,0,w,l,h,cream)
 for(let e of [-1,1]){
 let y=e*(l/2+.053)
 let n=max(2,round(w/3.8))
 strip(0,y,.73,w-1.09,h-1.45,n*2,round(h/4),0x354d59,e<0)
 for(let j=0;j<=n;j++)box((j/n-.5)*(w-.8),y+e*.34,.55,.55,.89,h-.51,cream)
 for(let i=0;i<round(h/4);i++)box(0,y+e*.122,i*h/round(h/4)+.36,w-.33,.42,1.16,gray)
 if(chemical&&id%3===1)for(let j=0;j<n;j++)box((j/n-.5)*(w-.8)+1.23,y+e*.55,.7,.19,.51,h-.52,0x8b6753)
 }
 if(p.name){
 frontDoor(0,-l*.5-.61,6.8,p,2,-1)
 cap(0,0,h,w,l,cream)
 if(chemical)for(let t=-3;t<4;t++)rod(t*3.91,0,h+.48,.32,.34,2.65,0x808988)
 else ridge(0,0,h,w*.68,l-.38,2.46,0x484b50,cream,cream,.18)
 }else monoRoof(0,0,h+.99,w+.29,l+.57,0,1.92,0x555457,cream)
}
function xuanCampus(p){
 let {id,t,w,l,z:h}=p
 if(t==='lib')return false
 frameOf(p)
 if(t==='teach')academy(p)
 else if(t==='gate')huiGate(p)
 else if(t==='dorm')xuanDorm(p)
 else if(t==='lab')xuanLab(p)
 else if(id===31){
 let wall=0xe8eae4
 mass(0,0,w,l,11.42,wall)
 for(let s of [-1,1]){
 let yy=s*l*.501
 strip(0,yy,.49,w-1,10.51,27,3,0x547888,s<0)
 for(let j=-9;j<=9;j++)box(j*w/19,yy+s*.31,.36,.51,1.08,13.1,wall)
 }
 for(let s of [-1,1]){
 monoRoof(s*w*.254,0,13.91,w*.51,l+.62,-s*4.46,0,0x54595b,wall)
 box(s*(w*.5-1.26),0,0,2.89,l+.77,12.63,wall)
 }
 frontDoor(0,l*.5+.96,11,p,2)
 }else if(id===33){
 for(let j=0;j<9;j++)box(-w*.44+j*w*.11,0,0,w*.123,l,7.62-j*.78,0xa39989,0,j%2?0x859eab:0xc6c9c3)
 monoRoof(0,0,11.41,w+2.71,l,1.68,0,0xbfc6cc,0xf4f3ed)
 for(let i=-3;i<=3;i++)box(-w*.42,l*.147*i,0,.25,.36,10.77,0x54595c)
 footprint(0,0,w,l,7.6)
 }else sharedServices(p)
 return true
}

// The museum aerial published on 7 October 2021 shows two open circular
// courts and roofed links. Positions and dimensions here fit the campus plan.
const pressPool={x:536.7,y:732.06,r:3.18}
function pressArcade(p,steel,stone){
 // Leave a continuous lane from the entrance, then turn around both courts.
 const rim=0x834830,beamCol=0x573a2c
 function run(x,y,w,turn,n,gap,ends=false){
  frameOf(p,turn,x,y)
  slab(0,0,4.63,w,gap,.358,stone,0xc0bfb7)
  for(let side of [-1,1]){
   let edge=side*(gap*.5-.12)
   box(0,edge,4.516,w,.142,.422,rim)
   box(0,edge,4.91,w,.204,.089,beamCol)
   box(0,side*(gap*.5-.205),.009,w,.096,.018,0x8d8779)
  }
  for(let j=ends?0:1;j<=(ends?n:n-1);j++){
   let u=w*(j/n-.5)
   slab(u,0,4.368,.175,gap-.18,.264,steel)
   box(u,0,4.316,.328,.322,.074,beamCol)
   soffit(u,0,4.313,.21,.21,0xffe9b9)
   for(let s of [-1,1]){
    const v=s*(gap/2-.343)
    rod(u,v,.008,.088,.088,4.39,steel,10)
    rod(u,v,.01,.166,.166,.09,beamCol,10)
    box(u,v,4.272,.32,.32,.11,beamCol)
    footprint(u,v,.175,.175,4.368)
   }
  }
 }
 run(-20.525,1.86,47.55,0,8,3.92)
 for(let u of [4.94,32.64])run(u,.53,17.64,90,4,3.38,true)
 for(let y of [-9.775,10.835])run(18.79,y,31.08,0,6,2.97)
 // Return gallery facing the garden in the older part of the works.
 run(-11.496,-9.775,29.49,0,6,2.97)
 run(-24.55,-4.19,8.23,90,2,3.38)
 frameOf(p)
}
function pressCourts(p){
 const x=13.02,y=1.06,cx=pressPool.x-p.x
 const iron=0x764433,cream=0xf0e9d5,red=0xa4553c
 function edge(a,b,r1,r2,lo,hi,color,mat=0,block=false,count=30){
  function v(i,r,z){
   const t=a+i/count*(b-a)
   return world(r*cos(t),r*sin(t),z)
  }
  for(let i=0;i<count;i++){
   const t=a+(i+.5)*(b-a)/count
   // Both faces have thickness. Expose the cut ends beside each opening.
   surface=mat
   face(v(i,r2,lo),v(i+1,r2,lo),v(i+1,r2,hi),v(i,r2,hi),color,.895+.161*sin(t-.9))
   face(v(i+1,r1,lo),v(i,r1,lo),v(i,r1,hi),v(i+1,r1,hi),color,.917-.135*sin(t-.94))
   surface=0
   face(v(i,r1,hi),v(i,r2,hi),v(i+1,r2,hi),v(i+1,r1,hi),color,1.062)
   if(lo>2)face(v(i,r1,lo),v(i,r2,lo),v(i+1,r2,lo),v(i+1,r1,lo),color,.73)
   if(block){
    const mid=(r2+r1)/2
    const [u,v]=world(mid*cos(t),mid*sin(t))
    builtSolids.push({x:u,y:v,r:Math.atan2(sinR,cosR)/rad+t/rad+90,w:mid*(b-a)/count+.064,l:r2-r1,z:hi,base:lo,p})
   }
  }
  for(let i of [0,count])face(v(i,r1,lo),v(i,r2,lo),v(i,r2,hi),v(i,r1,hi),color,.886)
 }
 // Tree court with a clear route between two offset arc screens.
 frameOf(p,0,x,y)
 rod(0,-1.74,0,1.29,1.29,.072,0x625343,36)
 frameOf(p,0,x,y-1.74)
 edge(0,2*pi,1.25,1.48,0,.145,0xbab0a1,0,false,48)
 frameOf(p,0,x,y)
 for(let i=0;i<2;i++){
  const start=i*pi+.456,end=(i+1)*pi-.455
  edge(start,end,4.95,5.26,.009,1.056,red,1,true)
  edge(start,end,4.91,5.31,1.046,1.16,0xc67752)
  edge(start-.052,end+.052,4.57,5.47,3.277,3.524,cream)
  edge(start-.052,end+.052,4.54,5.52,3.525,3.627,0xd6d0bf)
  for(let j=0;j<=31;j++){
   let t=start+(end-start)*j/31
   frameOf(p,t/rad,x+5.09*cos(t),y+5.09*sin(t))
   box(0,0,1.146,.34,j%5?.077:.105,2.141,iron)
  }
  frameOf(p,0,x,y)
  // Low curved brick seats backed by the screens.
  edge(start+.175,end-.175,4.432,4.99,.018,.412,0x9a482f,1)
  edge(start+.158,end-.158,4.393,4.99,.412,.481,0xd29b71)
 }
 frameOf(p,0,cx,y)
 // Brick screen with a staggered lattice, clear openings toward the gallery.
 for(const i of [0,1]){
  const a=pi*i+.511,b=pi*(i+1)-.51
  edge(a,b,4.985,5.336,.01,1.682,red,1,true)
  edge(a,b,4.937,5.37,1.68,1.799,0xbf694a)
  edge(a,b,4.93,5.39,3.413,3.549,red)
  for(let j=0;j<11;j++){
   let n=30,r=5.164
   for(let k=0;k<n;k++){
    const t=a+((j%2?.65:.35)+k)*(b-a)/n
    frameOf(p,t/rad,cx+r*cos(t),y+r*sin(t))
    box(0,0,1.798+j*.147,j%2?.34:.312,j%2?.185:.353,.147,(j*7+k)%3?0xaf5034:0xc66946)
   }
  }
  frameOf(p,0,cx,y)
 }
 edge(0,pi*2,pressPool.r-.078,pressPool.r+.129,0,.156,0x554f48,0,true,54)
 edge(0,pi*2,pressPool.r-.101,pressPool.r+.168,.156,.224,0xaaa79d,0,false,54)
 // A small strip garden bordered by bench-height masonry.
 frameOf(p)
 for(let s of [-1,1]){
  box(-10.46,-4.31+s*2.7,0,20.79,.22,.187,0x999280)
  box(-10.46+10.28*s,-4.31,0,.225,5.42,.187,0x999280)
 }
 for(let x of [-16.34,-5.1]){
  material(1,x,-1.51,0,5.37,.62,.389,red)
  box(x,-1.51,.39,5.57,.772,.105,0xad8465)
  // The top of these benches is a landing surface in floorZ.
  for(let j=-1;j<2;j++)box(x,-1.51+j*.198,.494,5.54,.014,.01,0x6d5a49)
 }
 for(let [a,b,w,side] of [[-16.9,-11.31,3.39,1],[-17.3,6.18,3.5,-1],[1.2,-11.21,3.42,1],[-2.52,5.92,3.42,-1]]){
  let v=b+side*.33
  doors(a,v,.092,w,3.66,2,side)
  for(let k of [-1,1])box(a+k*(w/2+.04),v,0,.09,.12,3.84,iron)
  slab(a,v+side*.71,3.82,w+.55,1.86,.13,iron)
  for(let k of [-1,1])beam([a+k*1.47,v,4.81],[a+k*1.47,v+1.42*side,3.96],.041,iron)
 }
 frameOf(p)
}

function historicPress(p){
 const zinc=0x59646a,steel=0x6d3b2c,brick=0xb36343,slabColor=0xbdb9ab
 // Nine separate single-storey volumes with recessed window frames and steel verandas.
 const buildings=[
  [-36.5,-13.24,15.6,17.84,5.3],[-16.9,-16.95,17,11.1,5.9],[1.2,-16.9,15.7,11.2,6.08],
  [22.5,-17,22.42,10.8,5.54],[40,-.12,10.19,43.46,5.39],
  [-36.7,14.22,14.8,14.88,5.1],[-17.3,13.86,15.1,15.17,5.7],[-2.52,13.81,10.35,15.54,5.64],
  [20.98,17.56,25.3,9.29,5.27]
 ]
 for(let [x,y,sw,sl,h] of buildings){
 const turn=sw>sl*1.42?-90:0,w=turn?sl:sw,l=turn?sw:sl
 frameOf(p,90+turn,x,y)
 mass(0,0,l,w,h,brick,0,1)
 ridge(0,0,h,l,w,2.56,zinc,0x4a4d4b,brick,.23)
 for(let s of [-1,1]){
 for(let i=-1;i<=1;i++){
 let a=l*i*.305
 box(a,s*(w/2+.116),1.28,l*.23,.38,3.32,steel)
 strip(a,s*(w/2+.32),1.44,l*.21,2.98,4,2,0x394c50,s<0)
 }
 for(let k=1;k<12;k++){
 let pos=(k/12-.5)*l
 beam([pos,0,h+2.61],[pos,s*(w/2+.18),h+.10],.067,0x92999b)
 }
 }
 frameOf(p,turn,x,y)
 for(let s of [-1,1]){
 let yy=s*(l/2+.09)
 box(0,yy,.35,w*.63,.53,4.18,steel)
 strip(0,yy+s*.28,.62,w*.61,3.61,6,2,0x3a535e,s<0)
 for(let j of [-1,1])box(j*w*.35,yy,.17,.51,.59,h,0x984a32)
 box(0,yy,h+.15,1.78,.32,.96,steel)
 for(let j=0;j<4;j++)box(0,yy+s*.18,h+.23+j*.18,1.69,.18,.041,0x323834)
 }
 }
 frameOf(p)
 pressArcade(p,steel,slabColor)
 frameOf(p,90)
 // The west porch is a deep concrete slab with a real circular oculus.
 // Rays and shadows pass through the opening, including from the path beneath it.
 const gray=0xc2c1bc,shadow=0x848986,top=0xc9c9c1
 const eave=5.06,capH=.737,mid=50.14,R=2.853,extent=5.88,ox=-2.63
 const left=-9.58,right=10.89,back=mid-extent,front=mid+extent
 // From the west the north side is open on circular concrete columns. The
 // south side is a solid return wall. The oculus is above the brick screen.
 for(const [a,b] of [[left,ox-extent],[ox+extent,right]]){
  slab((a+b)/2,mid,eave,b-a,extent*2,capH,gray,top)
 }
 for(const v of [46.13,53.78]){
  const x=-8.53
  rod(x,v,-.04,.33,.33,eave+.05,0xd1cec5,24)
  footprint(x,v,.62,.62,eave)
  for(const z of [.035,2.53,5.023])rod(x,v,z,.336,.336,.017,0xa5a6a2,24)
 }
 // Brick return and planted plinths within the existing wall and grille footprints.
 mass(right-.365,mid,.73,11.76,eave,0xbb583a,0,1)
 for(let x of [-10.68,14.6]){
  material(1,x,46.88,-.03,6.33,.233,.21,0x904938)
  material(1,x,47.085,.166,6.45,.52,.244,0xc55f3b)
  box(x,47.09,.41,6.52,.602,.069,0xb3aa9c,0,0x776c55)
 }
 material(1,-9.19,53.78,0,.51,1.08,.411,0xb95b3c)
 box(-9.19,53.78,.41,.56,1.14,.066,0x847966)
 material(1,11.13,51.61,-.032,.46,8.48,.432,0xc96341)
 box(11.13,51.61,.4,.5,8.54,.07,0xb4ada3)
 box(.19,56.016,.001,19.88,.314,.022,0xaaa59c)
 // Narrow bronze steel bars and open brickwork flank the two back gates.
 for(const [a,b] of [[-14.14,-5.88],[6.54,10.25]]){
   const count=round((b-a)/.24)
   for(let j=0;j<=count;j++)box(a+j*(b-a)/count,46.74,.036,.046,.153,3.62,0x765042)
   for(const z of [.14,2.83,3.61])box((a+b)/2,46.74,z,b-a+.14,.19,.073,0x59392e)
  footprint((a+b)/2,46.74,b-a,.22,3.72)
 }
 for(let d of [-1,1]){
  const a=d<0?14.13:10.9,b=21.28
  slab(d*(a+b)/2,46.72,3.39,b-a+.24,.54,.212,0xceccc0)
  footprint(d*(a+b)/2,46.72,b-a,.4,3.42)
  for(let n=0;n<21;n++){
   const count=round((b-a)/.49),step=(b-a)/count
   for(let j=0;j<count;j++){
    let v=(j+.5)*step
    box(d*(a+v),46.73,.161*n,n%2?.28:step-.013,n%2?.429:.358,.149,(j+n)%3===1?0xb86143:0xa54e35)
   }
  }
 }
 for(let i=0;i<64;i++){
  const q=(j,z,out=false)=>{
   const a=pi*2*j/64,r=out?extent/max(abs(sin(a)),abs(cos(a))):R
   return world(ox+r*cos(a),mid+r*sin(a),z)
  }
  for(let h of [0,capH]){
   const z=eave+h
   face(q(i,z),q(i+1,z),q(i+1,z,true),q(i,z,true),h?top:tint(gray,.72))
  }
  face(q(i,eave),q(i+1,eave),q(i+1,eave+capH),q(i,eave+capH),gray,.93+.21*cos(i*.098))
  const lip=j=>[ox+R*cos(j*pi/32),mid+R*sin(j*pi/32),eave+capH+.045]
  beam(lip(i),lip(i+1),.107,0x898984)
 }
 for(let y of [back,front])box(ox,y,eave,extent*2+.017,.033,capH,gray)
 box(.655,front+.035,eave,20.47,.051,capH,0xcac8bf)
 box(.655,front+.054,eave+capH-.043,20.54,.125,.071,0x8f9394)
 for(let j=1;j<9;j++)box(left+20.47*j/9,front+.067,eave,.017,.022,capH-.033,0xa6a59e)
 // Brick screen is offset from the centre, leaving a clear path to its right.
 const screen=-3.55,y=51.7
 mass(screen,y,9.01,.82,3.46,0xe3784d,0,1)
 box(screen,y,3.458,9.076,.884,.068,0xb5603f)
 // Projecting courses on the sign wall, kept behind the lettering.
 for(let j=0;j<29;j++){
  const u=screen-4.51+(j%2?.161:0)
  for(let k=0;k<27;k++){
   if((k*3+j*17)%11>2)continue
   box(u+.154+k*.327,y+.413,.036+.118*j,.311,.071,.104,(j+k)%5===0?0xa3553d:0xb96b49)
  }
 }
 // A plain circular placeholder, with no reproduction of the university emblem.
 sign(screen,52.196,2.245,1.16,1.16,226)
 sign(screen,52.196,1.426,5.89,.858,228)
 sign(screen,52.196,.815,2.21,.664,229)
 for(let x of [-8.2,1.44,5.79,9.03])for(let v of [46.43,54.12]){
  rod(x,v,eave-.047,.117,.117,.053,shadow,12)
  soffit(x,v,eave-.048,.137,.137,0xffedc8)
 }
 for(const x of [-5.89,6.54]){
  mass(x,46.72,.221,.299,4.93,0x483731)
  box(x,46.72,3.568,2.586,.352,.238,0x6b4d39)
 }
 // Light grey inner apron. Its border is flush with the covered lane.
 for(let j=0;j<16;j++){
  const z=.018,y=44.25+(j+.5)*.746
  box(.19,y,0,19.88,.742,z,j%4===0?0xb6b5ac:0xbcbab0)
  for(let i=-5;i<6;i++)box(1.82*i+.91*(j%2),y,z,.013,.737,.002,0x93948e)
 }
 frameOf(p)
 pressCourts(p)
}
function lectureHall(p){
 let {w,l}=p,cream=0xf4efdf,stone=0xb4af9f,roof=0x615d58
 frameOf(p,90)
 mass(0,0,l-2.5,w-8.2,12.5,cream)
 ridge(0,0,12.5,l-2.5,w-8.2,4.66,roof,cream,cream,.5)
 for(let side of [-1,1]){
 let front=w/2-1.04
 mass(0,side*(front-1.5),l-3.7,5.7,6.99,cream)
 slab(0,side*(front-1.5),6.98,l-3.28,6.18,.5,stone)
 for(let j=-5;j<=5;j++){
 let a=j*4.34
 box(a,side*(w/2-3.99),7.47,2.41,.47,4.61,stone)
 strip(a,side*(w/2-3.71),7.66,2.02,4.31,2,3,0x485860,side<0)
 if(abs(j)>1)strip(a,side*(front+1.41),1.4,2.09,3.39,2,2,0x4b6163,side<0)
 box(a+2.12,side*(front+1.28),0,.57,.51,6.87,cream)
 }
 }
 frontDoor(0,w/2+1,9.61,p,0)
 frameOf(p)
 let yy=l*.5
 mass(0,yy-1,w-3,4.33,12.36,cream)
 for(let s of [-1,1]){
 mass(s*(w*.5-2.73),yy-1.44,4.49,7,13.21,cream)
 slab(s*(w*.5-2.73),yy-1.44,13.18,4.96,7.54,.55,cream)
 }
 for(let j of [-1,0,1]){
 let x=j*6.3
 doors(x,yy+1.22,.58,5.42,3.8,2)
 overWindow(x,yy+1.36,5.27,4.13,5.31,1.85,stone,4)
 }
 for(let k of [-9.45,-3.15,3.15,9.45]){
 mass(k,yy+2.31,1.15,1.42,11.06,cream,0,5)
 box(k,yy+2.31,10.56,1.54,1.83,.41,stone)
 }
 slab(0,yy+2.01,11,20.55,3.46,1.87,cream)
 slab(0,yy+2,12.87,21.51,3.88,.49,stone)
 sign(0,yy+3.81,11.17,10.28,1.45,237)
 stairs(0,yy+1.25,0,20.45,4,.15,.62,0xb7b1aa)
}
function oldClassroom(p){
 let {w,l}=p,limestone=0xe0d8c8,red=0xc06a4f
 frameOf(p,p.id===14?-90:90)
 const a=l-1.28,d=w-1.52
 mass(0,0,a,d,1.12,0x9b9a92)
 mass(0,0,a,d,4.7,limestone,1,3,1.12)
 material(1,0,0,5.82,a,d,9.43,red,2)
 material(3,0,0,15.25,a,d,4.74,limestone,1)
 for(let s of [-1,1]){
 for(let z of [5.64,15.21,19.74])slab(0,0,z,a+.85,d+.78,.33,limestone)
 for(let y of [-1,1])box(s*a*.362,y*d*.5,.66,.71,.77,19.3,0xd4c4b3)
 }
 cap(0,0,20.23,a,d,limestone)
 for(let s of [-1,1])box(a*.44*s,0,20.74,6.63,d-2.48,1.14,0xb7b6aa)
 frontDoor(0,d*.5+.4,7.52,p,0,1,.5)
 frontDoor(0,-d*.5-.4,7.52,p,0,-1,.5)
}
function txLibrary(p){
 const west=p.id===19,w=p.w,l=p.l,wall=west?0xc9beaa:0xeadfce,light=0xf0ecdd,base=0x9c998f
 let ht=west?26.4:21.5
 frameOf(p)
 if(west){
 mass(-3.14,0,w-6.4,l,ht,wall,6,3)
 for(let s of [-1,1]){
 let y=s*(l*.5+.13)
 for(let j=-4;j<=4;j++){
 strip(j*4.17-3.12,y,.92,2.36,ht-1.84,2,6,0x59676a,s<0)
 box(j*4.17-4.65,y+s*.34,.61,.53,.91,ht-.64,light)
 }
 }
 cap(-3.1,0,ht,w-6.17,l,light)
 mass(-3.2,-3,w*.6,l*.76,3.81,wall,1,3,ht+.5)
 slab(-3.2,-3,ht+4.24,w*.63,l*.78,.61,light)
 frontDoor(-3,l*.5+.8,7.19,p,0)
 return
 }
 mass(0,-5.42,w,l-10.94,ht,wall,5,3)
 for(let s of [-1,1]){
 let d=(w-23)/2
 mass(s*(w*.5-d*.5),l*.5-6.85,d,11.93,ht-2.44,wall,4,3)
 slab(s*(w*.5-d*.5),l*.5-6.85,ht-2.44,d+.51,12.52,.48,light)
 for(let j=0;j<5;j++)box(s*(w*.5-j*4.22-2.5),l*.5-.82,.69,.37,.79,ht-3.26,light)
 }
 mass(0,l*.5-4.72,23,13.06,ht+.55,0xe3decf)
 for(let j=-2;j<=2;j++){
 let x=j*4.36
 strip(x,l*.5+1.87,6.1,3.1,13.62,3,4,0x395564)
 box(x-2.06,l*.5+2.22,5.89,.62,.99,14.1,light)
 }
 for(let s of [-1,1])mass(s*9.62,l*.5+2.12,1.18,2.15,5.78,base)
 slab(0,l*.5+1.8,5.51,22.53,5.86,.52,light)
 cap(0,-5.22,ht+.11,w,l-10,light)
 slab(0,l*.5-4.54,ht+.54,24.07,14.78,.45,light)
 doors(0,l*.5+1.91,.61,14.94,3.59,5)
 stairs(0,l*.5+1.98,0,18.71,4,.162,.5)
 sign(0,l*.5+4.82,5.81,10.08,1.97,p.id)
 box(0,l*.5+4.58,5.74,10.44,.29,2.12,0x20404a)
}
function oldHousing(p,luan){
 let sideways=p.l>p.w,w=sideways?p.l:p.w,l=sideways?p.w:p.l
 frameOf(p,sideways?90:0)
 let family=luan?(p.x>800?2:p.x<281?1:0):p.x<174?0:p.x<281?1:2
 let brick=[0xa16e55,0xb16a4f,0xc38662][family]
 let stucco=[0xd2c5a9,0xddcdb6,0xc7c7ba][family]
 let stories=max(2,round(p.z/3.68)),h=stories*3.41+.44
 let walls=family===2?stucco:brick
 mass(0,0,w,l,h,walls,stories,family===2?3:1)
 let units=max(1,round(w/(family===2?13:17)))
 let pitch=w/units
 for(let j=0;j<units;j++){
 let a=pitch*(j+.5)-w/2
 box(a,-l*.5-.22,0,2.48,.89,h+.37,stucco,stories)
 let pos=a+pitch*.22
 for(let n=1;n<stories;n++){
 let z=n*3.41+.18
 let ww=pitch*(family===1?.47:.36),vy=l*.5+.71
 box(pos,vy,z,ww,1.42,.19,0xd2caba)
 if((n+j+family)%4===1){
 strip(pos,vy+.735,z+.93,ww,2.31,4,1,0x536978)
 }else if(family===1){
 box(pos,vy+1.14,z+.39,ww*.52,.17,.51,0x979b96)
 }
 box(pos,vy+.64,z+.18,ww,.18,1,stucco)
 for(let s of [-1,1])box(pos+ww*.47*s,vy,z,.14,1.31,1.13,stucco)
 }
 if(family!==1)box(a-pitch*.401,l*.5+.11,0,.114,.17,h,0xa9aaa4)
 if(j%2===0){
 box(a-pitch*.29,l*.5+.06,.17,1.71,.35,2.72,0x584e3e)
 slab(a-pitch*.29,l*.5+.64,2.93,2.61,1.46,.22,0xe1dbcc)
 }
 }
 if(family===2&&luan){
 cap(0,0,h-.14,w,l,0xebead9)
 for(let k=0;k<units;k++)box((k+.5)*pitch-w/2,-l*.24,h+.37,2.85,l*.46,1.23,stucco)
 }else ridge(0,0,h,w,l,min(3.41,l*.21),luan?0x555659:family===1?0x6a5647:0x7f5141,0xbcb4a8,brick)
 if(p.name)sign(0,l*.5+1.72,3.28,min(11,w*.81),1.37,p.id)
}
function txDorm(p){
 const {w,l,id,z:h}=p,older=id>=76||id>=32&&id<=35,tall=id===25||id===66
 const plaster=older?0xe3d8c3:0xd1d3ca,body=older?0xc97555:tall?0xc3987a:0xe8d1b9,trim=0xeae6da
 const n=older?6:round(h/3.69)
 mass(0,0,w,l-1.23,h,body,n,older?1:6)
 let centers=w>60?[-.31,0,.31]:[-.244,.244]
 for(let e of centers){
 let u=e*w,a=w*(w>60?.252:.373)
 rowsOfBalconies(a,l/2-.57,h,n,u,plaster,trim,0x51666c)
 box(u,-l*.5+.14,.1,3.46,1.43,h+.83,plaster,n)
 }
 if(tall||!older){
 terrace(0,0,h,w,l,0,0x836055,trim,0xbab9b1)
 for(let v of centers)box(v*w,-l*.19,h+.22,4.5,6.1,2.2,plaster)
 }else ridge(0,0,h-.22,w,l,2.6,0x8a5444,trim,plaster)
 if(p.name)frontDoor(0,l*.5+.73,5.47,p,1)
}
function txResearch(p){
 let {w,l,z:h,id}=p
 let side=l>w
 if(side)[w,l]=[l,w]
 frameOf(p,side?90:0)
 let high=id>=41&&id<=43,block=id===7,large=id===52||id===53||id===54
 let cream=0xe7e3d7,blue=0x4b6a79,dark=0x6e7475
 if(high||block){
 let stem=block?15:11
 mass(0,0,w,l*.76,h-3.55,cream)
 for(let e of [-1,1]){
 let y=e*(l*.38+.076),floors=round(h/4.43)
 for(let i=0;i<floors;i++)strip(0,y,.93+i*(h-4)/floors,w-1.26,(h-4)*.67/floors,round(w/1.82),1,blue,e<0)
 for(let j=-4;j<=4;j++)box(w*j/9,y+e*.24,.17,.41,.78,h-3.47,0xcaccc8)
 mass(w*.38*e,0,stem*.84,l*.91,h-.86,block?0xb2886e:0xd8d5c9,floors,3)
 }
 let u=id===42?-w*.18:id===41?w*.2:0
 glass(u,l*.34,.22,stem,l*.29,h,8,Math.floor(h/4),blue)
 footprint(u,l*.34,stem,l*.29,h)
 for(let e of [-1,1])box(u+e*stem*.48,l*.314,0,1.54,l*.46,h+1,cream)
 cap(0,0,h-3.64,w,l*.78,cream)
 slab(u,l*.3,h+.32,stem+2,l*.48,.71,cream)
 mechanical(0,-l*.14,w*.51,l*.41,h-2.61)
 frontDoor(u,l*.49+.14,8.91,p,2)
 for(let e of [-1,1]){
 frameOf(p,(side?90:0)-90*e,side?0:e*w*.5,side?e*w*.5:0)
 for(let j=0;j<round(h/4.43);j++)strip(0,.084,.61+j*(h-4)/round(h/4.43),l*.63,(h-4)*.67/round(h/4.43),max(3,round(l/2.31)),1,blue)
 for(let z of [-1,1])box(z*l*.34,.08,.08,.72,.66,h-3.63,0xd9d9cb)
 }
 frameOf(p,side?90:0)
 }else if(large||id===107||id===108){
 mass(0,0,w,l,h-.57,0xd4cec0,2,3)
 const count=max(2,round(w/12))
 for(let i=0;i<count;i++)monoRoof((i+.5)*w/count-w/2,0,h+1.51,w/count,l+.34,3.56,0,0x637884,0xd4e1e2)
 if(p.name)frontDoor(0,l*.5+.24,8.4,p,2)
 }else{
 let classic=[39,40,44,45,46,47,48,49,51,56,57,58,95,96,97].includes(id)
 let n=max(1,round(h/4.36)),tintWall=classic?0xbd7559:id>=67&&id<=72?0xe3c3a0:0xe4ded0
 mass(0,0,w,l,h,tintWall,n,classic?1:3)
 if(classic){
 slab(0,0,h-.41,w+.65,l+.6,.63,cream)
 slab(0,0,3.87,w+.38,l+.27,.21,cream)
 if([44,45,47,49,95,97].includes(id))ridge(0,0,h+.27,w,l,2.13,0x66605b,cream,tintWall,.25)
 else cap(0,0,h+.11,w,l,cream)
 }else{
 cap(0,0,h,w,l,cream)
 if(w>17)mechanical(0,0,w,l,h+1.02)
 }
 if(p.name){
 let len=clamp(w*.22,4.5,9)
 if(!classic)glass(0,l*.5,0,len+.2,1.87,h-.32,4,n)
 frontDoor(0,l*.5+(classic?.26:1.04),len,p,classic?1:0)
 }
 }
}
function tunxiCampus(p){
 const {id,t}=p
 frameOf(p)
 if(id===11){tunxiNorthGate(p);return true}
 if(id===0||id===5||t==='gate'||t==='sport')return false
 if(id===4)historicPress(p)
 else if(id===8)lectureHall(p)
 else if(id===23)staffClub(p)
 else if(id===14||id===15)oldClassroom(p)
 else if(id===93||id===94)openLink(p,0,2,3.73,0xb97154,0xe2d7c5,id===93?13.38:7.35)
 else if(t==='lib')txLibrary(p)
 else if(t==='home')oldHousing(p,false)
 else if(t==='dorm')txDorm(p)
 else if(t==='food'||t==='clinic'||[21,23,24,71].includes(id))sharedServices(p)
 else txResearch(p)
 return true
}

// Four square stone piers, iron leaves, inscription and flanking stone lions.
// Reference: HFUT's 2025 campus views, first image, north gate seen from the street.
function tunxiNorthGate(p){
 frameOf(p)
 const stone=0xc9c9c4,lime=0xe2dfd5,dark=0x3a4144,brass=0xa68953
 // Recessed beds and staggered joints, all inside the original cap.
 function course(x,y,z,w,l,n,j){
  if(!j)box(x,y,z,w-.024,l-.024,(n===2?11:8)*.493-.032,0xa2988b)
  for(let d of [-1,1]){
   let a=x-w/2
   for(let i=0;i<n;i++){
    const b=i===n-1?x+w/2:x+w*((i+1+(j%2?.21:-.21))/n-.5)
    const col=tint(j===9?0xd2d4d1:stone,.937+.055*sin(15*x+7.13*j+4.82*i+i*j))
    const v=y+d*l/2,left=i?a+.009:a,right=i<n-1?b-.009:b
    flat((left+right)/2,v,z+.005,right-left,.461,col,0,0,0,d<0)
    // Darken the lower arris, preserving the existing close-range grain.
    const buf=geometry.a,end=geometry.length
    for(let k of [end-54,end-45,end-9])for(let c=3;c<6;c++)buf[k+c]*=.92+.037*sin(j*15+buf[k]*3)
    if(d<0){
     const y0=v-.004
     face(world(a+.009,y0,z+.005),world(b-.009,y0,z+.005),
       world(b-.009,y0,z+.036+.017*sin(17*b+j)),world(a+.009,y0,z+.039+.017*cos(21*a+j)),0xaa9e8d)
    }
    a=b
   }
   if(n===2){
    const u=x+d*w/2,cut=y+(j%2?.21:-.21)
    for(let [a,b] of [[y-l/2,cut-.011],[cut+.011,y+l/2]])
     face(world(u,a,z+.005),world(u,b,z+.005),world(u,b,z+.466),world(u,a,z+.466),stone,.804+.049*sin(a*13+j*7+x))
   }
  }
 }
 function stoneLion(x,y,s){
  const c=0x989d9a,light=0xc1c2b8,shade=0x505455
  function oval(u,v,z,w,l,h,col,n=6,m=3){
   const start=geometry.length,center=world(x+u,y+v,z)
   function pt(i,j){
    const a=2*pi*i/n,b=pi*(j/m-.5)
    return world(x+u+w*cos(a)*cos(b),y+v+l*sin(a)*cos(b),z+h*sin(b))
   }
   for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    const a=pt(i,j),b=pt(i+1,j),q=pt(i+1,j+1),t=pt(i,j+1)
    if(!j)face(a,q,t,null,col)
    else face(a,b,q,j<m-1?t:null,col)
   }
   // Continuous light across each carving, including the poles.
   const buf=geometry.a
   for(let i=start;i<geometry.length;i+=9){
    const lit=.904-.171*(buf[i]-center[0])/w+.11*(buf[i+1]-center[1])/l+.274*(buf[i+2]-z)/h
    for(let k=3;k<6;k++)buf[i+k]*=lit
   }
  }
  box(x,y,.017,1.19,.96,.19,c)
  box(x,y,.204,1.02,.815,.427,0x888c8b)
  box(x,y,.62,1.131,.89,.103,c)
  box(x,y,.71,1.21,.96,.117,light)
  oval(0,.08,1.29,.387,.402,.55,c,8,4)
  oval(0,-.18,1.898,.406,.38,.378,light,12,5)
  oval(0,-.506,1.675,.222,.132,.105,c)
  oval(0,-.577,1.749,.244,.1,.056,shade)
  oval(0,-.615,1.888,.125,.083,.067,shade,8,4)
  for(let d of [-1,1]){
   oval(d*.303,.15,1.043,.209,.307,.255,c)
   oval(d*.281,-.242,1.194,.14,.162,.41,light,7,4)
   oval(d*.29,-.349,.932,.183,.205,.12,c,7,4)
   oval(d*.125,-.535,1.82,.157,.14,.095,light,7)
   oval(d*.17,-.506,1.994,.054,.06,.051,shade,6,2)
   oval(d*.163,-.477,2.071,.177,.107,.067,c)
   oval(d*.132,-.286,1.479,.174,.18,.228,light,5)
   oval(d*.292,-.141,2.156,.157,.126,.13,c,6,3)
   for(let j=0;j<4;j++)oval(d*.35,-.24+.108*j,1.602+.127*j,.132,.161,.164,c,5)
  }
  oval(s*.115,-.416,.955,.161,.167,.163,light)
  footprint(x,y,1.16,1,2.25)
 }
 for(let e of [-1,1]){
  for(let x of [4.74*e,10.38*e]){
   mass(x,.72,1.79,2.12,5.46,stone,0,3)
   for(let j=0;j<11;j++)course(x,.72,j*.493+.064,1.846,2.181,2,j)
   slab(x,.72,5.465,1.936,2.25,.146,lime)
   box(x,.72,.01,1.907,2.236,.237,0x99998f)
   // Folded iron leaves are obstacles only where the leaves actually stand.
   let u=x-e*1.041,length=abs(x)>7?2.95:3.67
   for(let j=0;j<=15;j++){
    const v=.138+length*j/15
    box(u,v,.149,.07,.06,3.07,dark)
    if(j%3===0)rod(u,v,3.11,.087,.014,.21,brass,6)
   }
   for(let z of [.265,.769,2.764,3.126])box(u,.14+length/2,z,.12,length,.114,dark)
   for(let j=0;j<6;j++)for(let z of [.535,2.99]){
    let v=.188+(j+.5)*length/6
    for(let k=0;k<8;k++){
     let pt=a=>[u-e*.048,v+.168*cos(a*pi*.25),z+.137*sin(a*pi*.25)]
     beam(pt(k),pt(k+1),.032,brass)
    }
   }
   footprint(u,.14+length/2,.16,length,3.3)
  }
  mass(e*18.09,.771,13.83,1.02,4.02,stone,0,3)
  for(let i=0;i<8;i++)course(e*18.1,.771,.04+i*.493,13.82,1.105,7,i)
  slab(e*18.09,.73,3.986,13.84,1.23,.153,lime)
  stoneLion(12.53*e,-.756,e)
  for(let i=0;i<5;i++){
   const u=e*(25.2+i*3.36)
   mass(u,.77,.63,.82,2.368,stone,0,3)
   box(u,.77,2.356,.756,.916,.13,lime)
   if(i===4)break
   const t=u+1.68*e
   footprint(t,.77,3.38,.353,1.94)
   box(t,.77,0,3.38,.53,.483,stone)
   for(let j=1;j<14;j++)box(u+j*e*.24,.77,.435,.066,.09,1.57,dark)
   for(let z of [.61,1.782])box(t,.77,z,3.38,.16,.115,dark)
  }
 }
 // The plaque is on the right when looking south into the campus.
 box(-4.74,-.414,.626,.769,.086,3.47,0x726858)
 box(-4.74,-.47,.669,.698,.044,3.374,0xebe9df)
 flat(-4.74,-.495,.68,.685,3.35,0xf5f4ef)
 for(let i=0;i<6;i++){
  // Sample a square within the wide cell so small mip levels keep the strokes separate.
  let h=[.559,.542,.506,.547,.524,.574][i],start=geometry.length
  sign(-4.74,-.508,3.708-i*.542-h/2,i===0?.647:.558,h,220+i,true)
  for(let k=start+6;k<geometry.length;k+=9){
   geometry.a[k]=geometry.a[k]*.25-.375
   geometry.a[k+1]=geometry.a[k+1]*.84-.08
  }
 }
}
function mainNorthFront(p){
 frameOf(p,180)
 const brick=0xf57948,slate=0x465554,stone=0xd7d5ce,cream=0xf6f3e8,lime=0xe7e4db
 // A projecting centre bay with two tall lights at either side, three
 // entrances, stone piers on the first two levels and a red brick upper face.
 box(0,15.3,0,33.27,2.49,36.56,stone)
 // A single brick face with short returns against the stone backing.
 flat(0,16.645,11.39,33.22,20.08,0xe06238,0,0,1)
 for(let x of [-16.61,16.61])
  face(world(x,16.54,11.39),world(x,16.645,11.39),world(x,16.645,31.47),world(x,16.54,31.47),0xa7472c)
 material(3,0,15.39,31.41,33.44,2.66,5.04,lime)
 for(let j of [-1,0,1]){
  let x=j*8.28
  for(let k=0;k<5;k++){
   let z=12.42+4.955*k,v=16.69
   box(x,v,z-.191,5.97,.373,3.18,k===4?0xa6a59d:0x97402f)
   strip(x,v+.205,z,5.59,2.79,2,1,[0x809faf,0x354855,0xb7c7d3][(k+j+1)%3])
   for(let a=-2;a<=2;a++)box(x+1.394*a,v+.26,z-.07,.093,.15,2.97,cream)
   box(x,v+.265,z+2.076,5.59,.147,.089,cream)
   if(k<4)flat(x,16.677,z-.962,6.99,.693,(j+k)%2?0xd55b35:0xdd6038,0,0,1)
   box(x,v+.17,z-.25,6.04,.66,.178,cream)
   box(x,v+.16,z+2.942,5.97,.311,.12,k===4?cream:0xb46851)
  }
  const h=1.22
  doors(x,16.714,h,5.68,4.21,3)
  for(let e of [-1,1])box(x+2.964*e,16.799,h,.272,.41,4.23,0x9d9b8d)
  box(x,16.95,5.43,6.21,.72,.42,cream)
  strip(x,16.71,6.21,5.88,4,4,2,0x324d55)
  for(let k=-2;k<=2;k++)box(x+k*1.46,16.804,6.14,.115,.155,4.24,cream)
  box(x,16.86,8.88,5.93,.157,.109,cream)
  for(let z of [5.98,10.26])box(x,16.85,z,6.23,.52,.195,cream)
 }
 for(let d of [-1,1]){
  for(let k=0;k<2;k++){
   let x=(4.14+8.28*k)*d
   flat(x,17.6,11.46,1.21,19.34,0xe17040,0,0,1)
   for(let a of [-1,1]){
    let u=x+a*.605
    face(world(u,16.63,11.46),world(u,17.6,11.46),world(u,17.6,30.8),world(u,16.63,30.8),brick,a>0?.68:.79)
   }
   flat(x-.554,17.615,11.46,.097,19.34,0xb84e30,0,0,1)
   for(let j=0;j<4;j++)flat(x,17.608,11.59+j*4.94,1.21,.094,0xbf5433,0,0,1)
   box(x,16.88,30.8,1.58,1.69,.38,lime)
   material(5,x,19.05,1.16,1.57,1.81,10.1,stone)
   box(x,19.05,1.12,1.845,2.043,.57,0xa7a59f)
   for(let j=0;j<10;j++)flat(x,19.97,1.808+j*.924,1.57,.032,0x827f77)
   for(let a of [-1,1])flat(x+.721*a,19.967,1.72,.081,8.54,a>0?0xe3e2d9:0xb2b0aa)
   box(x,19.05,10.21,1.726,1.964,.157,0xb4b3ae)
   material(5,x,19.05,10.36,1.81,2.02,.52,lime)
   box(x,19.05,10.88,2.27,2.42,.298,cream)
   box(x,20.128,8.42,.368,.58,.962,0x504531)
   box(x,20.49,8.54,.333,.25,.686,0xffe6ac)
   for(let a of [-1,1])box(x+a*.134,20.64,8.51,.036,.068,.725,slate)
   pitched(x,20.38,9.23,.629,.72,.288,slate)
  }
  for(let k=0;k<7;k++){
   let x=d*15.21,z=2.31+4.948*k
   strip(x,16.787,z,1.788,2.945,2,2,0x364e59)
   box(x,16.8,z-.151,2.1,.627,.139,lime)
  }
  material(3,d*16.96,20.7,.074,2.34,10.75,1.963,0xaaa89e)
  box(d*16.96,20.7,2,2.54,10.92,.257,cream)
  for(let j=0;j<8;j++)box(d*16.96,16.05+1.34*j,2.244,2.57,.024,.025,0x8c8d87)
 }
 for(let z of [11.21,31.01,31.53,36.28,36.77])box(0,16.45,z,34.1,2.22,.351,z===31.01?stone:cream)
 slab(0,18.94,11.157,28.27,5.59,.516,cream)
 material(5,0,19.03,11.64,28.22,5.46,.89,0xd3d2ca)
 flat(0,21.775,12.367,28.22,.113,0x8c8b82)
 slab(0,19.07,12.5,28.93,5.83,.218,cream)
 for(let i=-7;i<=7;i++)box(i*1.89,21.47,12.63,.067,.11,2.15,0xbebbb1)
 for(let j=0;j<=6;j++)box(0,21.47,12.83+j*.32,26.6,.076,.062,0xe0dfd7)
 sign(0,21.63,12.65,24.96,2.41,240)
 for(let k=-3;k<=3;k++){
  let x=k*3.61
  box(x,18.78,11.066,.572,.42,.098,slate)
  soffit(x,18.78,11.059,.414,.31,0xffeec0)
 }
 box(0,19.67,0,31.62,7.34,1.24,stone,0,0xe0d9cf)
 stairs(0,23.34,0,31.66,7,1.24/7,.426,0xc8c5bb)
 for(let j=1;j<=7;j++)flat(0,23.356+j*.426,(8-j)*1.24/7-.104,31.63,.046,0xe6e3d8)
 // Crop individual characters from the shared roof panel; leave the south sign intact.
 for(let j=0;j<6;j++){
  let u=(j-2.5)*6.08,h=[5.42,4.58,3.6,5.2,4.47,5.37][j]
  for(let s of [-1,1]){
   let x=u+s*.732
   box(x,16.98,37,.077,.106,3.62,0x786f64)
   beam([x,16.98,39.79],[x,12.55,37.33],.087,0x908a80)
  }
  flat(u,17.058,38.4,2.92,.078,0x80786c)
  const start=geometry.length
  sign(u,17.11,40.42-h/2,[6.91,5.92,5.08,5.57,5.15,5.63][j],h,246)
  for(let i=start+6;i<geometry.length;i+=9)geometry.a[i]=(geometry.a[i]*42-2-j*42)/256
 }
}

function northCampus(p){
 const {id,t,z:h}=p
 let side=p.l>p.w,w=side?p.l:p.w,l=side?p.w:p.l
 const brick=0xa3634e,plaster=0xe0d3b8,slate=0x555960,earth=0xb0a58f
 frameOf(p,side?90:0)
 if(id===0){
 // Low side wings, sheltered gallery and central stair hall. Historical massing only.
 for(let s of [-1,1]){
 mass(s*25.26,-.99,35.46,12.23,17.51,0xc8bfa6,4,3)
 ridge(s*25.26,-.99,17.55,35.46,12.39,2.33,slate,plaster,0xb8aa90,.4)
 for(let j=0;j<5;j++)mass(s*(8.66+j*7.86),7.06,.64,.72,17.97,0xdac9ad)
 for(let j=0;j<=4;j++){
 let z=j*4.36
 slab(s*25.26,6.36,z,35.66,3.16,.27,plaster)
 if(j>0&&j<4)balustrade(s*25.26,7.93,z+.25,35.06,25,0xa9654e,0x4f5654)
 }
 for(let j=0;j<4;j++)box(s*25.26,5.18,1.81+j*4.36,35.4,.09,.13,0x9e8f79)
 }
 mass(0,0,15.51,16.86,21.12,0xb27c62,0,1)
 for(let j=-2;j<=2;j++){
 strip(j*2.61,8.5,5.38,1.64,14.44,2,5,0x4d636a)
 box(j*2.61+1.26,8.62,.27,.29,.67,20.76,plaster)
 }
 slab(0,0,20.84,16.1,17.79,.66,plaster)
 slab(0,0,21.48,16.44,18.13,.21,slate)
 frontDoor(0,8.83,9.71,p,3,1,.52)
 return true
 }
 if(id===10){
 mass(0,-3,w,l-6,11.83,0xc8b8a1,3,3)
 for(let s of [-1,1]){
 mass(s*14.76,l*.5-4.13,13.55,8,10.55,brick,2,1)
 ridge(s*14.76,l*.5-4.13,10.65,13.55,8,1.96,slate,plaster,brick)
 }
 mass(0,l*.5-3.4,15.85,8.53,15.14,plaster)
 for(let j=-3;j<=3;j++){
 strip(j*2.04,l*.5+.94,4.32,1.44,9.88,2,3,0x445964)
 box(j*2.04+.88,l*.5+1.08,4.18,.28,.54,10.27,earth)
 }
 slab(0,l*.5-3.4,15.06,16.26,9.18,.5,plaster)
 slab(0,-3,11.78,w+.51,l-5.4,.42,plaster)
 ridge(0,-3.81,12.23,31,15,2.89,slate,plaster,0xc6b99e)
 frontDoor(0,l*.5+1.19,8.57,p,3,1,.5)
 return true
 }
 if(id===12||id===14){
 let hall=id===12,wall=hall?0xc9b295:0xb97355
 let pitch=hall?4.09:3.16,ht=hall?9.36:6.24
 mass(0,0,w,l,ht,wall,0,hall?3:1)
 let n=hall?1:3
 for(let j=0;j<n;j++)ridge(0,(j+.5-n/2)*l/n,ht,w,l/n,pitch,slate,plaster,wall,.26)
 for(let j=-4;j<=4;j++){
 let a=w*j/9.38
 if(hall)overWindow(a,l*.5+.13,2.57,2.51,5.29,1.17,earth)
 else strip(a,l*.5+.1,1.27,2.89,3.56,3,2)
 }
 if(!hall)frontDoor(0,l*.5+.11,5.1,p,3)
 return true
 }
 if(id===13){
 mass(0,0,p.w,p.l,6.71,earth)
 slab(0,0,6.61,p.w+.73,p.l+.6,.39,plaster)
 frontDoor(0,p.l*.5+.17,7.11,p,3)
 return true
 }
 if(id===16){
 mass(0,0,w,l,6.44,0xa8684d,1,1)
 ridge(0,0,6.45,w,l,2.33,0x454c52,0xa49e8e,0xaa694f)
 rod(-5,-1,6.4,1.44,.79,19.87,0xa05c41,16)
 for(let k of [10,15,20,25.83])rod(-5,-1,k,1.47-.022*k,1.47-.022*k,.23,0x533f34,16)
 sign(0,l*.5+.21,3.73,6.62,1.32,p.id)
 return true
 }
 if(id===24||id===25||id===26){
 mass(0,-.65,w,l-1.34,h,0xb77859,5,1)
 for(let j=0;j<6;j++){
 let z=h*j/5
 slab(0,l*.5-.35,z,w+.23,1.79,.22,plaster)
 if(j&&j<5)balustrade(0,l*.5+.44,z+.22,w,round(w/1.68),0xd7c8ad)
 }
 for(let j=-3;j<=3;j++)box(j*w*.157,l/2+.36,.1,.29,.39,h,plaster)
 ridge(0,0,h,w,l,2.63,slate,plaster,brick)
 if(p.name)frontDoor(0,l*.5+.8,6,p,3)
 return true
 }
 if(t==='dorm'){oldHousing(p,true);return true}
 if(id===2||id===5){openLink(p,side?90:0,id===2?3:2,3.71,0xcdbda3,plaster,1.03);return true}
 let n=max(1,round((h-1)/4.12)),oldLab=id>=6&&id<=9||id===28||id===27
 let skin=t==='clinic'?0xe2ded0:oldLab?0xabaea6:0xb67855
 mass(0,0,w,l,h,skin,n,t==='clinic'||oldLab?3:1)
 if(oldLab){
 for(let j=0;j<n;j++){
 let z=h*j/n
 strip(0,l*.5+.036,z+1.04,w-1.73,2.24,max(2,round(w/1.51)),1,0x436066)
 box(0,l*.5+.14,z+.62,w+.03,.61,.39,plaster)
 }
 for(let j=0;j<=Math.floor(w/5);j++)box((j/Math.floor(w/5)-.5)*(w-.39),l*.5+.14,0,.36,.58,h,plaster)
 cap(0,0,h,w,l,plaster)
 }else ridge(0,0,h,w,l,min(l*.21,2.71),slate,plaster,skin)
 if(p.name)frontDoor(0,l*.5+.49,min(w*.42,6.3),p,3)
 return true
}
function sharedServices(p){
 const {t,w,l,id,z:h}=p
 const xuan=ci===2,green=ci===1,light=xuan?0xf1f0e8:green?0xebe8dc:0xe4daca
 let color=t==='clinic'?0xe6eee8:xuan?0xecebe3:green?0xd3c7ad:0xcc966e
 if(xuan&&id===12){
 mass(0,0,w,l,11.38,light)
 for(let s of [-1,1]){
 strip(0,s*(l*.5+.07),.38,w-2,10.57,29,3,0x355260,s<0)
 for(let j=-6;j<=6;j++)mass(w*j/13,s*(l*.5+.54),.51,1.39,8.02,light)
 slab(0,s*(l*.5+.16),7.89,w+.64,2.01,.57,light)
 }
 slab(0,0,11.31,w+.77,l+2.21,.71,light)
 for(let i=0;i<18;i++){
 function pt(k,side,z){let u=k/18;return world((u-.5)*w*.88,side*l*.45+1,z??(14+6.73*(1-Math.abs(2*u-1))**1.49))}
 for(let s of [-1,1])face(pt(i,s,11.78),pt(i+1,s,11.78),pt(i+1,s),pt(i,s),light,s===1?.93:.79)
 face(pt(i,-1),pt(i+1,-1),pt(i+1,1),pt(i,1),0x585c5e,i<9?.91:1)
 }
 frontDoor(0,-l*.5-.86,11.02,p,2,-1)
 return
 }
 if(xuan&&(id===43||id===44)){
 mass(0,0,w,l,h,0xc2c5c3,2)
 slab(0,0,h,w+.56,l+.64,.21,light)
 return
 }
 if(xuan&&id===18||green&&id===29){openLink(p,green?90:0,3,4.2,light,light,.74);return}
 if(t==='food'){
 let count=xuan&&id===45?2:3,ht=h/count,top=green?0x536b74:xuan?0x4c5254:0x98795e
 for(let i=0;i<count;i++){
 let wid=w-i*1.18,dep=l-i*1.11
 let z=i*ht
 mass(0,-i*.5,wid,dep,ht,color,0,3,z)
 slab(0,-i*.5,z+ht-.48,wid+1.04,dep+.86,.46,light)
 for(let s of [-1,1]){
 let front=-i*.5+s*(dep*.5+.31)
 strip(0,front,z+.89,wid-1.26,ht-1.68,round(wid/1.47),1,0x41616b,s<0)
 let n=round(wid/6.26)
 for(let j=0;j<=n;j++)box((j/n-.5)*(wid-.5),front,z,.46,1.08,ht,light)
 }
 }
 for(let s of [-1,1]){
 frameOf(p,-90*s,w*.5*s,0)
 for(let i=0;i<count;i++){
 let y=-.59*i+.06
 strip(i*.5*s,y,.82+ht*i,l-.96-i*1.2,ht-1.62,max(6,round(l/1.56)),1,0x456373)
 for(let j=-2;j<=2;j++)box(l*.174*j,y+.06,.44+ht*i,.64,.76,ht-.62,light)
 }
 }
 frameOf(p)
 if(green)facadeRoof(0,-1,w-2,l-2,h,top)
 else if(xuan){
 for(let s of [-1,1])monoRoof(s*w*.236,-.5,h+1.19,w*.471,l-1,-s*2.41,0,top,light)
 }else{
 cap(0,-1,h,w-2.1,l-1.93,light)
 for(let i=-2;i<=2;i++)box(i*4.2,-l*.25,h+.59,3.3,4.16,1.12,0x697679,0,0xbac4c2)
 }
 frontDoor(0,l*.5+.83,min(w*.39,13.41),p,green?0:2)
 return
 }
 const isAdmin=xuan&&id===15,k=round(h/4.36)
 mass(0,0,w,l,h,color,max(1,k),3)
 if(isAdmin){
 strip(0,l*.5+.061,1.28,w*.63,h-2.52,25,4,0x3e5862)
 for(let j=-9;j<=9;j++)box(w*.032*j,l*.5+.78,.31,.55,1.62,h,light)
 for(let s of [-1,1])monoRoof(s*w*.258,0,h+1.04,w*.48,l+.13,0,-2.09,0x51545c,light)
 }else if(xuan||green&&t!=='clinic')ridge(0,0,h,w,l,min(2.99,l*.23),green?0x4a6070:0x464c51,light,color)
 else{
 cap(0,0,h,w,l,light)
 if(t==='clinic'){
 box(0,l*.5+.1,h*.76,2.77,.36,.78,0xbf4336)
 box(0,l*.5+.1,h*.76-1,.78,.38,2.79,0xbf4336)
 for(let i=0;i<k;i++)box(0,l*.5+.14,i*h/k+.17,w,.48,.39,0x649497)
 }else{mechanical(0,0,w,l,h+1.05)}
 }
 if(p.name)frontDoor(0,l*.5+(isAdmin?1.61:.22),min(w*.36,9.81),p,0)
}
function customModel(p){
 const start=builtSolids.length
 p.crafted=[tunxiCampus,emeraldCampus,xuanCampus,northCampus][ci](p)
 if(!p.crafted){origin(p.x,p.y,p.r,p.id);return false}
 p.solids=builtSolids.slice(start)
 return true
}

// The low fringe facing Jingming Lake and the angular upper reading room
// are best seen from the boardwalk. Dimensions here are photographic estimates.
function lakesideBook(p){
 const ivory=0xeceae4,sill=0xd6dad6,grey=0x909796,blue=0x334c57
 const graphite=0x233238,zinc=0x525e63,darkGlass=0x1b3039,shade=0x939a98
 frameOf(p)
 box(0,1.52,0,54.9,55.07,1.08,0xaaa597,0,0xdfdcd1)
 // Outer reading floors flank a central, stepped stack. The roof slopes
 // gently down from the rear. Narrow, deep fins stand proud of the windows.
 const height=v=>24.18-.145*v
 for(let side of [-1,1]){
  const a=side*12.66,b=side*27.4
  const start=-27.2,end=27
  const pt=(x,y,dz=0)=>world(x,y,height(y)+dz)
  for(const x of [a,b]){
   surface=2
   face(world(x,start,.84),world(x,end,.84),pt(x,end),pt(x,start),darkGlass,.82,37,6)
   surface=0
  }
  for(const y of [start,end]){
   const z=height(y)
   face(world(a,y,.88),world(b,y,.88),world(b,y,z),world(a,y,z),ivory,.89,4,round(z/4))
   beam([a,y,z],[b,y,z],.52,ivory)
  }
  face(pt(a,start),pt(b,start),pt(b,end),pt(a,end),0x9d9f9b)
  for(let x of [a,b])beam([x,start,height(start)],[x,end,height(end)],.54,ivory)
  for(let j=0;j<10;j++){
   let y=24.6-5.35*j,z=height(y)
   box(side*(14.06+.24*j),y,1.06,3.19,5.36,z-.93,ivory)
   box(side*(14.06+.24*j),y,z+.10,3.43,5.41,.38,sill)
  }
  // Side elevation, with increasing u along the tree-lined edge of the lake.
  frameOf(p,-side*90)
  const s=-side
  function band(a,b,z,t,h,c){
   box(s*(a+b)*.5,27.44+t*.5,z,b-a,t,h,c)
  }
  const dx=54/39
  for(let j=0;j<=39;j++){
   const v=-27+dx*j,z=height(v)
   const lower=v<-9.1?11.66:v<10.5?9.67:5.38
   const depth=j%4===0?.97:.73
   material(3,v*s,27.42+depth*.5,lower,.225+(j%6===0?.144:0),depth,z-lower,ivory)
   soffit(v*s,27.42+depth*.5,lower,.235+(j%6===0?.144:0),depth,shade)
   for(let k=0;k<4;k++){
    const q=lower+k*3.9
    if(q>z-.8)break
    box(s*v,27.49,q+.03,dx,.16,.24,graphite)
    if(k)box(s*v,27.42+depth*.5,q,.242+(j%6===0?.144:0),depth+.044,.032,0x989b98)
   }
  }
  // A long, recessed belt of low windows emerges under a stepped stone shelf.
  for(const [u,v,z] of [[-27,-9,11.66],[-9,10.5,9.67],[10.5,27,5.38]]){
   band(u,v,z-.356,.88,.42,ivory)
   if(z>7){
    band(u,v,z-1.44,.49,1.167,ivory)
    for(let m=u+1.18;m<v;m+=1.18)band(m,m+.023,z-1.44,.504,1.08,0xb2b1aa)
    band(u,v,z-1.5,.51,.09,shade)
   }
  }
  band(-27.16,27,.32,.45,.39,0xb6b1a5)
  for(const [lo,hi] of [[-27.21,27.12]]){
   band(lo,hi,4.78,.814,.66,ivory)
   band(lo,hi,4.614,.816,.157,0xa5a7a4)
   for(let j=0;j<=48;j++){
    let u=s*(lo+(hi-lo)*j/48)
    box(u,27.53,.69,.097,.248,3.97,graphite)
    if(j%6===0)material(3,u,27.718,.099,.572,.829,4.668,ivory)
   }
   strip((hi+lo)*.5*s,27.468,.632,hi-lo,4.02,48,1,darkGlass)
   for(let h of [.69,3.71])band(lo,hi,h,.186,.092,zinc)
  }
  for(let j=0;j<=32;j++){
   let v=-27.18+j*1.687
   box(s*v,28.14,height(v)-.16,.047,.062,1.1,zinc)
  }
  for(let z of [.367,.901])beam([s*start,28.14,height(start)+z],[s*end,28.14,height(end)+z],.076,zinc)
  frameOf(p)
 }
 // Rear wing, slightly below the ridgeline of the folded roof.
 glass(0,-18.86,1,26.37,16.67,26.26,16,6,blue)
 cap(0,-18.86,27.24,26.42,16.64,ivory)
 for(let i=-8;i<=8;i++)box(i*1.67,-27.23,1.03,.55,.84,26.41,ivory)
 glass(0,-1,1,25.9,19.44,23.42,13,6,blue)
 // A continuous triangular reading room above a largely glazed link.
 // In the lake-facing frame the lantern is on the right-hand end.
 frameOf(p,90)
 const u0=-23.45,u1=9.4,u2=26.9
 const capZ=u=>u<=u1?28.54+(u-u0)*.374:40.83-(u-u1)*.173
 const footZ=u=>u<=u1?27.14-(u-u0)*.035:25.99-(u-u1)*.171
 function wedge(a,b,front,back,z,top,col){
  const A=(x,y)=>world(x,y,z(x)),B=(x,y)=>world(x,y,top(x))
  for(let y of [front,back])face(A(a,y),A(b,y),B(b,y),B(a,y),col,y===front?1:.81)
  for(let x of [a,b])face(A(x,back),A(x,front),B(x,front),B(x,back),col,x===b?.814:.9)
  face(B(a,front),B(b,front),B(b,back),B(a,back),tint(col,.92))
  face(A(a,front),A(b,front),A(b,back),A(a,back),0xa5a5a0)
 }
 // Horizontal dark glazing remains visible beneath the upper sleeve.
 glass(9.21,16.71,20.23,33.54,21.62,6.38,25,2,darkGlass)
 for(let j=0;j<=26;j++)box(-7.56+j*1.29,27.59,20.39,.091,.246,6.08,graphite)
 for(let h of [22.98,24.41])box(9.21,27.59,h,33.84,.23,.124,graphite)
 // Splayed return and high ridge, assembled from planar faces without
 // stacked boxes. Short horizontal joints continue under the long raking edge.
 wedge(u0,u1,25.63,-.92,footZ,capZ,ivory)
 wedge(u1,u2,30.38,-.92,footZ,capZ,0xe7e5de)
 for(let [lo,hi,d] of [[u0,u1,25.63],[u1,u2,30.38]]){
  for(let j=0;j<17;j++){
   let a=lo+(hi-lo)*j/17,b=lo+(hi-lo)*(j+1)/17
   beam([a,d+.033,footZ(a)],[a,d+.033,capZ(a)],.025,0xc1c1bb)
   beam([a,d+.025,capZ(a)-.085],[b,d+.025,capZ(b)-.085],.118,0xc5c5bf)
  }
 }
 for(let k=0;k<6;k++){
  const z=26.56+1.72*k
  beam([9.45,30.411,z],[26.84,30.411,z-2.91],.024,0xc4c3bc)
 }
 // Deep, off-centre viewing bay with a fine, dark aluminium frame.
 const cx=19.63
 slab(cx,31.484,24.84,8.74,2.228,11.17,graphite)
 strip(cx,32.611,25.09,8.21,10.61,6,4,0x19313e)
 for(let j=-3;j<=3;j++)box(cx+j*1.365,32.701,25.038,.111,.232,10.69,graphite)
 for(let j=0;j<5;j++)box(cx,32.711,25.067+j*2.663,8.3,.245,.103,graphite)
 for(const side of [-1,1]){
  box(cx+side*4.36,31.551,24.528,.328,2.63,11.728,ivory)
  material(3,cx+side*4.433,30.538,24.254,.533,.816,12.21,ivory)
 }
 for(let h of [24.324,35.994])slab(cx,31.489,h,9.091,2.96,.339,ivory)
 for(let j=0;j<12;j++){
  const u=-3.68+1.03*j
  strip(u,25.671,28.05,.38,capZ(u)-28.83,1,2,darkGlass)
 }
 // Larger strip windows look down over the entrance from the side of the lantern.
 frameOf(p)
 for(let j=0;j<6;j++){
  const xx=-27.78+j*3.88
  strip(xx,26.949,25.23,2.74,9.92,2,3,blue)
  box(xx-1.54,27.09,24.02,.343,.438,12.48,ivory)
 }
 box(4.37,-4.28,23.89,12.43,22.21,6.54,ivory,0,0xb9b9ad)
 for(let i=-3;i<=3;i++)strip(4.37+1.52*i,6.892,25.06,.64,4.82,1,2,blue)
 // Stepped central front, horizontal stone bands and the covered entrance.
 for(let i=0;i<5;i++){
 let y=19-i*2.1,z=1.08+i*4.01
 glass(0,y,z,28.1,18.64,4.01,15,2,0x46616e)
 slab(0,y,z+3.63,28.9,19.06,.61,ivory)
 for(let j=-7;j<=7;j++)box(j*1.827,y+9.47,z,.27,.52,3.91,ivory)
 }
 for(let e of [-1,1]){
 box(e*15.6,28.35,.92,3.67,2.73,17.83,ivory)
 box(e*10.21,29.35,.92,.95,1.25,12.88,sill)
 }
 glass(0,25.44,1.1,18.19,10.22,9.7,9,3)
 for(let i=-4;i<=4;i++)box(i*2.08,30.68,1,.31,.51,9.97,grey)
 doors(0,30.8,1.07,14,4.2,6)
 canopy(0,32.16,5.59,21,5.1,grey)
 for(let k of [-5.84,-2.12,2.12,5.84]){
  box(k,34.34,5.85,.136,.29,1.73,0x49575a)
  beam([k,34.31,7.29],[k,32.28,5.91],.109,0x505e62)
 }
 slab(0,34.52,5.754,12.63,.233,1.947,0x43545a)
 sign(0,34.657,5.802,12.51,1.85,p.id)
 stairs(0,30.9,0,19.8,6,.184,.54)
}

function staffClub(p){
 frameOf(p)
 let brick=0xa34b35,stone=0xdfd8c6,green=0x587369
 mass(0,2.6,37.4,41.3,10.45,brick,0,1)
 for(let e of [-1,1]){
 frameOf(p,e*90)
 for(let i=-4;i<5;i++){
 let x=i*4.36+2.6*e
 box(x,18.82,1.16,2.89,.36,7.49,0x7f422f)
 strip(x,19.04,1.37,2.38,7.04,3,4,0x354c58)
 box(x,19.12,1.11,2.98,.62,.23,stone)
 box(x+2.06,18.85,0,.64,.73,10.57,0x974531)
 }
 slab(2.6*e,18.91,10.38,42.1,1.32,.32,stone)
 }
 frameOf(p,90,0,2.6)
 ridge(0,0,10.44,41.5,37.5,4.12,0x555956,0x9d7358,brick,.32)
 frameOf(p)
 mass(0,-20.1,40.42,7.83,10.21,brick,0,1)
 for(let j=-4;j<=4;j++){
 let u=j*4.34
 strip(u,-24.09,5.13,2.27,3.62,3,2,green,true)
 box(u,-24.18,4.89,2.67,.62,.24,stone)
 if(abs(j)>1)strip(u,-24.09,.95,2.09,2.9,3,2,green,true)
 }
 for(let j of [-1,1])for(let k of [0,1])box(j*(6.4+12.88*k),-24.24,.1,.73,.7,10.12,0x874331)
 slab(0,-20.1,10.17,41.02,8.65,.51,stone)
 frontDoor(0,-24.33,10.9,p,1,-1,.46)
}

// Dongfeng Square: modelled after the tiered open-air theatre in the school's
// "Ten campus views". The number and dimensions of the treads are illustrative.
const windR=16.19,windRun=1.15,windRows=7,windRise=.211,windScale=.84
const windRim=windR+windRows*windRun
const windOuter=windRim+.97
function sailSpot(k,r,h){return [sin(k*.521)*r,-cos(k*.521)*windScale*r,h]}
const windSupports=[]
for(let j=-1.5;j<=1.5;j++)for(let e of [-1,1])windSupports.push(sailSpot(j+e*.19,22,13))
for(let i=-2;i<=2;i++)if(i)windSupports.push(sailSpot(i,13.3,4.79))
function windWeight(s){
 const t=clamp((.45-s)/.57,0,1)
 return t*t*(3-2*t)
}
function windFloor(x,y){
 const v=y/windScale,r=hypot(x,v)
 if(r>28.5)return 0
 let w=windWeight(v/max(.01,r))
 let k=clamp((r-windR)/windRun+.5,0,windRows)
 let height=places[7].ground+.053+w*k*windRise
 if(r<=windOuter)return height
 let last=terrainZ(places[7].x+x*28.5/r,places[7].y+y*28.5/r)-.041
 return height+(last-height)*(r-windOuter)/(28.5-windOuter)
}
function windStage(p){
 frameOf(p)
 const n=136,steel=0xe1e4e1,shadow=0x627577,trim=0xe7e2d9
 function v(i,r,z){let a=pi*2*i/n;return world(cos(a)*r,sin(a)*r*windScale,z)}
 // Fan-shaped rows around the north, east and west sides. The south is
 // left open, with a smooth transition towards the water.
 for(let i=0;i<n;i++){
  let a=windWeight(sin(2*pi*i/n)),b=windWeight(sin(2*pi*(i+1)/n))
  const ring=(r,u,ha,hb,ka,kb,c)=>face(v(i,r,ha),v(i+1,r,hb),v(i+1,u,kb),v(i,u,ka),c)
  const brick=0xba7376,rose=0xdba2a4
  face(v(i,14.93,.053),v(i+1,14.93,.053),world(0,0,.053),null,0xe9e6df,.974+.012*cos(i*1.75))
  for(let [r,q,col] of [[0,.88,brick],[.88,1.46,rose],[1.46,1.57,brick],[2.44,3.16,rose],[3.16,3.34,brick],[5.17,6.04,rose],[6.04,6.22,brick],[8.21,9.06,rose],[9.06,9.24,brick],[11.17,12.15,rose],[12.15,12.4,brick],[13.96,14.93,rose],[14.93,15.39,brick],[15.39,windR,trim]]){
   ring(r,q,.063,.063,.063,.063,col)
   if(r>14.9)ring(r,r,.022,.022,.063,.063,col)
  }
  // Slim joints run outwards from the centre of the concentric pavement.
  if(i%2===0){
   const major=i%17===0
   function stripe(d,r){return v(i+d*n/(2*pi*r),r,major?.077:.056)}
   const w=major?.159:.012
   face(stripe(-w,1.21),stripe(w,1.21),stripe(w,14.94),stripe(-w,14.94),major?brick:0xb4ada4)
  }
  if(i%17===0){
   const w=.135
   face(v(i-1.6,2.49,.08),v(i+1.6,2.49,.08),v(i,1.3,.08),null,0xc27274)
   face(v(i-w,2.43,.08),v(i+w,2.43,.08),v(i+w,14.91,.08),v(i-w,14.91,.08),0xc27274)
  }
  for(let j=0;j<windRows;j++){
   const r=windR+windRun*j,h=.053+a*windRise*j,k=.053+b*windRise*j
   const m=h+a*windRise,q=k+b*windRise
   const aisle=(i>=100&&i<104)||(i>=84&&i<87)||(i>=117&&i<120)
   const red=a+b>.21&&!aisle
   ring(r,r,h,k,m,q,red?0x9e4641:0xbfb9b0)
   ring(r,r+.138,m,q,m,q,red?0xe09687:0xf7f4e8)
   ring(r+.138,r+windRun,m,q,m,q,red?((i+j)%4?0xbf5953:0xc8635c):aisle?trim:0xded8ce)
   if(i%3===0&&a>.08)beam([r*cos(i*2*pi/n),r*sin(i*2*pi/n)*windScale,m+.001],[(r+windRun)*cos(i*2*pi/n),(r+windRun)*sin(i*2*pi/n)*windScale,m+.001],.018,0x9c766c)
  }
  let top=.053+a*windRows*windRise,top1=.053+b*windRows*windRise
  ring(windRim,windOuter,top,top1,top,top1,trim)
 }
 // The membrane follows the fan of spectator seats. The circular area in
 // front remains clear all the way to the lake. Masts fork on the top tread.
 for(let k=-1.5;k<=1.5;k++){
  let z=14.52-1.32*abs(k)
  const apex=sailSpot(k,17.44,z),nose=sailSpot(k,8.46,z*.594),back=sailSpot(k*1.104,24.12,6.63)
  const edge=(s,v)=>sailSpot((k+s*.5)*(1+.104*v+.049*sin(pi*v)),13.3+8.78*v,4.79-.17*v)
  const left=edge(-1,0),right=edge(1,0)
  for(let dir of [-1,1]){
   let foot=sailSpot(k+dir*.19,22,1.321)
   rod(foot[0],foot[1],.038,.335,.3,1.56,0x8f928b,10)
   const up=apex.slice();up[0]+=.27*dir;up[2]-=.67
   beam(foot,up,.178,steel)
   beam(foot,apex,.074,0x98a6a8)
   const mid=foot.map((v,i)=>v*.75+up[i]*.25)
   beam(mid,sailSpot(k+dir*.034,18.08,z-.19),.069,0xb6c2c1)
  }
  for(let j=4;j<12;j++){
   const pt=(t,d)=>sailSpot(k+d*.19*(1-t),22-4.56*t,1.321+(z-1.321)*t)
   beam(pt(j/12,1),pt(j/12,-1),.055,0x9fadaf)
   beam(pt(j/12,j%2?1:-1),pt((j+1)/12,j%2?-1:1),.061,0xc5cfcf)
  }
  for(let t of [nose,back,left,right,edge(-1,1),edge(1,1)])beam(apex,t,.044,shadow)
  // A double-curved tensile surface with common valley edges between bays.
  function pt(u,v){
   let t=abs(u),spine=nose.map((e,i)=>e+(back[i]-e)*v)
   let hem=edge(Math.sign(u),v),r=spine.map((e,i)=>e*(1-t)+hem[i]*t)
   // Round the ridge and tension the outer quarters, retaining the shared valleys.
   let fall=t*t*(2-t)
   r[2]=spine[2]+(hem[2]-spine[2])*fall+sin(pi*v)*((1-fall)*2.86-.42)-sin(pi*t)*.18
   return r
  }
  for(let m=-12;m<12;m++)for(let j=0;j<18;j++){
   let u=m/12,v=j/18,a=pt(u,v),b=pt(u+1/12,v),c=pt(u+1/12,v+1/18),d=pt(u,v+1/18)
   let light=.919+.061*cos(u*2.41+k*.39-.52)+.027*cos(v*5+1.3)
   face(world(...a),world(...b),world(...c),world(...d),0xfffcf0,light)
   if(j===0||j===17)beam(j===0?a:c,j===0?b:d,.098,0xc5cdcd)
   if((m+12)%6===0)beam(a,d,m===0?.115:.034,0xc9d1d3)
   if(m===11||m===-12&&k===-1.5)beam(m===11?b:a,m===11?c:d,.088,0xa8babb)
  }
  for(let t of [.23,.42,.61,.8]){
   let q=pt(0,t)
   box(q[0],q[1],q[2]-.21,.26,.5,.214,shadow)
   soffit(q[0],q[1],q[2]-.216,.21,.412,0xffebc0)
   beam(q,apex,.044,0x879898)
  }
 }
 for(let j=-2;j<=2;j++){
  let [x,y,z]=sailSpot(j,13.3,4.79)
  if(j===0){
   beam([x,y,z],sailSpot(j,22.08,4.62),.112,steel)
   continue
  }
  rod(x,y,.03,.32,.32,.23,0x6f7a7d,10)
  rod(x,y,.23,.119,.087,z,steel,10)
  rod(x,y,z-.16,.18,.18,.256,0x96a5a4,9)
  for(let a=0;a<8;a++){let t=pi*a/4;rod(x+.243*cos(t),y+.243*sin(t),.26,.036,.031,.046,0x555957,5)}
  beam(sailSpot(j,13.3,z),sailSpot(j*1.104,22.08,4.62),.099,steel)
 }
}
// Raise a continuous bank around the stepped seating. Its outer edge returns
// to the original DEM. Only the seating, not the lake margin, is raised.
function windEmbankment(x,y){
 let u=x-places[7].x,v=(y-places[7].y)/windScale,r=hypot(u,v)
 if(r<22||r>39)return 0
 let q=clamp((r-22)/6.5,0,1)*clamp((39-r)/10.5,0,1)
 return windWeight(v/r)*windRise*windRows*q
}
function finishWindRim(){
 let p=places[7],begin=geometry.length
 frameOf(p)
 function v(i,r){
  const theta=i*2*pi/136,x=r*cos(theta),y=r*sin(theta)*windScale
  const z=r>26?terrainZ(p.x+x,p.y+y)-.041:p.ground+.053+windWeight(sin(theta))*windRows*windRise
  return world(x,y,z)
 }
 for(let i=0;i<136;i++){
  let u=v(i,windOuter),w=v(i+1,windOuter),a=v(i+1,28.5),b=v(i,28.5)
  let color=i%7===0?0xcac4b9:0xe1dcd2
  face(u,w,a,b,color)
 }
 windHedges(p)
 captureBlock(p,begin)
 origin(0,0)
}
// The grass on the north approach slopes down to the road. The first
// two glyphs are on the east, read from the north looking towards the lake.
function windHedges(p){
 // Leave the stair aisles and the offset north approach open.
 for(let i=73;i<131;i++){
  if(i>=83&&i<88||i>=95&&i<105||i>=116&&i<121)continue
  function arc(j,r,h){
   let a=2*pi*j/136
   return world(r*cos(a),r*sin(a)*windScale,p.ground+.053+windWeight(sin(a))*windRows*windRise+h)
  }
  const strip=(r,h,s,k,c)=>face(arc(i,r,h),arc(i+1,r,h),arc(i+1,s,k),arc(i,s,k),c)
  strip(windRim,0,windRim,.32,0xd5b5ae)
  strip(windRim,.32,windRim+.29,.32,0xf5e6db)
  strip(windRim+.29,.32,windRim+.29,0,0xe5dbcc)
 }
 const spans=[[.558,.081],[-.27,-.747]]
 function bed(a,t,h){
  let r=29.3+7.04*t,x=p.x+sin(a)*r,y=p.y-cos(a)*r*windScale
  return [x,y,terrainZ(x,y)+h]
 }
 // Merge identical Canvas runs into clipped shrub tops and sides. Skip
 // missing glyphs instead of putting replacement boxes on the grass.
 const sheet=document.createElement('canvas')
 function glyphs(n){
  sheet.width=4*n;sheet.height=n
  const ctx=sheet.getContext('2d')
  ctx.font='900 '+(n-2)+'px "Microsoft YaHei","PingFang SC",sans-serif'
  ctx.textAlign='center';ctx.textBaseline='middle'
  Array.from('工业报国').forEach((ch,i)=>ctx.fillText(ch,(i+.5)*n,n*.52))
  const pix=ctx.getImageData(0,0,4*n,n).data
  return Array.from({length:4},(_,k)=>{
   const runs=[]
   for(let y=0;y<n;y++){
    const on=x=>x<n&&pix[4*((4*y+k)*n+x)+3]>127
    for(let x=0;x<n;x++)if(on(x)){
     const i=x
     while(on(x))x++
     let last=runs.find(q=>q[0]===i&&q[1]===x&&q[3]===y)
     if(last)last[3]++
     else runs.push([i,x,y,y+1])
    }
   }
   return runs
  })
 }
 let n=48,letters=glyphs(n)
 const count=()=>letters.reduce((s,runs)=>s+runs.length,0)
 if(count()>148){n=32;letters=glyphs(n)}
 if(count()>148||letters.some(q=>!q.length)||new Set(letters.map(q=>JSON.stringify(q))).size<4)return
 for(let k=0;k<4;k++){
  const [a,b]=spans[k>>1]
  const at=(x,y,h)=>bed(a+(b-a)*(.03+.49*(k%2)+.45*x/n),.036+.928*y/n,h)
  for(let [x,u,y,v] of letters[k]){
   const rect=h=>[at(x,y,h),at(u,y,h),at(u,v,h),at(x,v,h)]
   const top=rect(.52),bottom=rect(-.09)
   face(...top,0x4c7828,.98+.058*cos(k*4+x+y))
   for(let i of [1,3])face(top[i],top[(i+1)%4],bottom[(i+1)%4],bottom[i],0x2e5722,.96)
   // Neighbouring runs share a wall. Only emit the exposed intervals.
   for(let j of [y,v]){
    const outside=j===y?y-1:v
    const covered=i=>letters[k].some(([a,b,c,d])=>i>=a&&i<b&&outside>=c&&outside<d)
    for(let i=x;i<u;){
     if(covered(i)){i++;continue}
     let start=i++
     while(i<u&&!covered(i))i++
     face(at(start,j,.52),at(i,j,.52),at(i,j,-.09),at(start,j,-.09),0x2e5722,j===v?.78:.96)
    }
   }
  }
 }
}

function facadeCraft(){
 builtSolids=[];boardwalk=[]
 for(let p of places){
 const start=geometry.length
 try{
 origin(p.x,p.y,p.r,p.id)
 if(p.t==='track'){field(p);continue}
 if(p.t==='park'||p.t==='court'||p.t==='water')continue
 if(p.t==='plaza'){
 if(p.name==='东风广场')windStage(p)
 continue
 }
 if(customModel(p))continue
 if(p.name==='主教学楼')mainBuilding(p)
 
 else if(p.t==='gate')portico(p)
 else if(p.name==='产学研综合楼')labTower(p)
 else if(ci===2&&p.t==='lib'){if(p.name)lakesideBook(p)}
 
 else ordinary(p)
 }finally{finishElevationDetails(p,start);captureBlock(p,start)}
 }
 makeLakeCrossing()
 if(ci===0){let start=geometry.length;hubingGallery();captureBlock(places[1],start)}
 if(ci===1){let start=geometry.length;egretBridge();captureBlock(places.find(p=>p.name==="励人湖"),start)}
 if(ci===2){let start=geometry.length;jingmingPath();captureBlock(places[3],start)}
 if(ci===3){let start=geometry.length;pavilion();footbridge(597,174,-16,17,2.89,.73);captureBlock(places.find(p=>p.name==="娘娘池"),start)}
 origin(0,0)
}
// Exact surface hit testing for projecting wings, stepped roofs, staircases and recessed entrances.
function captureBlock(p,start){
 let a=geometry.a,end=geometry.length
 if(end===start)return
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
 for(let j=start;j<end;j+=9){
 x0=min(x0,a[j]);x1=max(x1,a[j]);y0=min(y0,a[j+1]);y1=max(y1,a[j+1]);z0=min(z0,a[j+2]);z1=max(z1,a[j+2])
 }
 let owner=parentSite(p)
 siteBounds.push({x0,y0,z0,x1,y1,z1,start,end,p:owner})
}
const _hitCands=[]
function surfaceHit(x,y,z,dx,dy,dz,dist=Infinity,mapOnly=false){
 let a=geometry,best=null,tx=1/(dx||1e-12),ty=1/(dy||1e-12),tz=1/(dz||1e-12)
 let nCands=0
 for(let bi=0;bi<siteBounds.length;bi++){
  let b=siteBounds[bi]
  if(b.destroyed)continue
  if(mapOnly&&!b.p.name&&!b.p.crafted)continue
  let ux=(b.x0-x)*tx,vx=(b.x1-x)*tx,uy=(b.y0-y)*ty,vy=(b.y1-y)*ty,uz=(b.z0-z)*tz,vz=(b.z1-z)*tz
  let tNear=max(0,min(ux,vx),min(uy,vy),min(uz,vz))
  let tFar=min(dist,max(ux,vx),max(uy,vy),max(uz,vz))
  if(tNear>tFar)continue
  if(nCands<_hitCands.length){_hitCands[nCands].b=b;_hitCands[nCands].t=tNear}
  else _hitCands.push({b,t:tNear})
  nCands++
 }
 // Insertion sort front-to-back (typically 1-8 AABB hits, zero allocations)
 for(let i=1;i<nCands;i++){
  let cur=_hitCands[i],ct=cur.t,j=i-1
  while(j>=0&&_hitCands[j].t>ct){_hitCands[j+1]=_hitCands[j];j--}
  _hitCands[j+1]=cur
 }
 for(let ci2=0;ci2<nCands;ci2++){
  if(_hitCands[ci2].t>=dist)break
  let b=_hitCands[ci2].b
  for(let i=b.start;i<b.end;i+=27){
   let X=a[i],Y=a[i+1],Z=a[i+2],ex=a[i+9]-X,ey=a[i+10]-Y,ez=a[i+11]-Z,fx=a[i+18]-X,fy=a[i+19]-Y,fz=a[i+20]-Z
   let hx=dy*fz-dz*fy,hy=dz*fx-dx*fz,hz=dx*fy-dy*fx,det=ex*hx+ey*hy+ez*hz
   if(abs(det)<1e-7)continue
   let rx=x-X,ry=y-Y,rz=z-Z,u=(rx*hx+ry*hy+rz*hz)/det
   if(u<0||u>1)continue
   let qx=ry*ez-rz*ey,qy=rz*ex-rx*ez,qz=rx*ey-ry*ex,v=(dx*qx+dy*qy+dz*qz)/det
   if(v<0||u+v>1)continue
   let t=(fx*qx+fy*qy+fz*qz)/det
   if(t>.02&&t<dist){dist=t;best=b.p}
  }
 }
 if(ci===1&&best?.id===22&&x+dx*dist>twinAxis)best=places[23]
 return best&&{p:best,d:dist}
}
const foliagePalette=[0x528551,0x48794c,0x608b41,0x518553,0x68994f,0x79a447,0x47835b,0x67984e,0x99b64e]
function treeColor(k){return foliagePalette[Math.floor(k*foliagePalette.length)]}
function canopyBlob(x,y,z,r,h,k,col,n=6){
 const a=k*38,top=[x+r*.11,y-r*.04,z+h],bottom=[x,y,z-h*.86]
 const pt=(j,level)=>{let t=a+j*2*pi/n+.18*level
 let d=r*(level===1?.77:1)*(.94+.11*sin(j*5+k*102))
 return [x+d*cos(t),y+d*sin(t),z+h*((level?.46:-.26)+.12*cos(j*2+k*39))]}
 for(let j=0;j<n;j++){
 let u=pt(j,0),v=pt(j+1,0),b=pt(j+1,1),c=pt(j,1),li=.9+.194*sin(a+(j+.45)*pi*2/n-.82)
 face(u,v,b,c,col,li);face(c,b,top,null,col,li+.183);face(u,v,bottom,null,col,li*.67)
 }}
function mapGreen(){
 for(let [x,y,s,k] of trees){
 let startTree=geometry.length,color=treeColor(k),cypress=k>.833&&k<.925
 origin(x,y)
 let z=1.13*s+1.9,sides=5
 for(let i=0;i<sides;i++){
 const a0=i*2*pi/sides,a1=(i+1)*2*pi/sides,li=.78+.22*sin(a0-.7)
 const pt=(a,zz,r)=>world(r*cos(a),r*sin(a),zz)
 face(pt(a0,0,.076*s),pt(a1,0,.076*s),pt(a1,z*.28,.048*s),pt(a0,z*.28,.048*s),0x6b4733,li*.92)
 face(pt(a0,z*.28,.048*s),pt(a1,z*.28,.048*s),pt(a1,z,.027*s),pt(a0,z,.027*s),0x7c533b,li)
 }
 if(cypress){
 for(let i=0;i<3;i++)canopyBlob(x,y,z+s*(.18+i*.74),s*(.78-i*.2),s*(.96-i*.12),k+i*.12,tint(0x356e59,.92+i*.08),6)
 }else{
 canopyBlob(x,y,z+s*.58,s*.96,s*(1.02+.14*k),k,color,7)
 canopyBlob(x+s*.16,y-s*.14,z+s*1.28,s*.58,s*.54,k+.37,tint(color,1.12),6)
 for(let i=0;i<2;i++){
 let a=k*43+i*2.46
 canopyBlob(x+s*.56*cos(a),y+s*.56*sin(a),z+s*(.36+i*.34),s*.62,s*.64,k+.14*i,tint(color,.87+.16*i),5)
 }
 }
 shiftRecent(startTree,terrainZ(x,y))
 }
 origin(0,0)
}
function mapFurniture(){
 const placed=[]
 function addLamp(x,y,ang){
  if(!inside(campus.outline,x,y))return
  if(campus.water.some(ps=>inside(ps,x,y)))return
  if(placed.some(([u,v])=>(x-u)*(x-u)+(y-v)*(y-v)<324))return
  for(let b of siteBounds)if(x>b.x0-1.4&&x<b.x1+1.4&&y>b.y0-1.4&&y<b.y1+1.4)return
  placed.push([x,y])
  let start=geometry.length
  origin(x,y,ang,-1)
  // Tapered cast-iron boulevard streetlamp with ornamental base collar, curved bracket arm & lantern hood
  box(0,0,0,.50,.50,.32,0x3f494f)
  box(0,0,.32,.34,.34,.42,0x2f383d)
  rod(0,0,.72,.13,.085,4.45,0x2a3338,6)
  box(0,0,4.96,.24,.24,.16,0x49555b)
  beam([0,0,4.95],[0,.92,5.16],.095,0x2f383d)
  beam([0,0,4.48],[0,.58,5.02],.055,0x3d484e)
  box(0,.92,4.72,.38,.38,.44,0xfff2cc)
  box(0,.92,5.16,.58,.58,.14,0x262e33)
  shiftRecent(start,terrainZ(x,y))
 }
 function addBench(x,y,ang){
  if(!inside(campus.outline,x,y))return
  if(campus.water.some(ps=>inside(ps,x,y)))return
  for(let b of siteBounds)if(x>b.x0-1.8&&x<b.x1+1.8&&y>b.y0-1.8&&y<b.y1+1.8)return
  let start=geometry.length
  origin(x,y,ang,-1)
  // Slatted warm timber courtyard bench with cast-iron frame & armrests
  for(let sx of [-.68,.68]){
   box(sx,0,0,.14,.54,.44,0x3a4246)
   box(sx,0,.44,.10,.52,.22,0x465055)
  }
  for(let sy of [-.14,.02,.18])box(0,sy,.44,1.68,.12,.06,0xa26f47)
  for(let sz of [.60,.78])box(0,-.23,sz,1.68,.07,.13,0x8f5f3c)
  shiftRecent(start,terrainZ(x,y))
 }
 function addPlanter(x,y,ang){
  if(!inside(campus.outline,x,y))return
  if(campus.water.some(ps=>inside(ps,x,y)))return
  for(let b of siteBounds)if(x>b.x0-2.0&&x<b.x1+2.0&&y>b.y0-2.0&&y<b.y1+2.0)return
  let start=geometry.length
  origin(x,y,ang,-1)
  box(0,0,0,2.15,1.08,.52,0xcac5b9,0,0x6e6a5f)
  box(0,0,.52,2.28,1.20,.10,0xe5e0d4)
  box(0,0,.58,1.84,.78,.42,0x4e7c44,0,0x5f9250)
  shiftRecent(start,terrainZ(x,y))
 }
 for(let [wd,...ps] of campus.roads){
  if(wd<8.5)continue
  let sideToggle=1,stepIdx=0
  for(let i=1;i<ps.length;i++){
   let [x0,y0]=ps[i-1],[x1,y1]=ps[i],dx=x1-x0,dy=y1-y0,len=hypot(dx,dy)
   if(len<18)continue
   let ang=Math.atan2(dy,dx)/rad
   for(let j=12;j<len-10;j+=30){
    sideToggle=-sideToggle;stepIdx++
    let off=sideToggle*(wd*.5+1.35)
    let lx=x0+(dx*j-dy*off)/len,ly=y0+(dy*j+dx*off)/len
    addLamp(lx,ly,ang+(sideToggle>0?0:180))
    if(stepIdx%2===0){
     let boff=sideToggle*(wd*.5+2.65)
     let bx=x0+(dx*(j+4)-dy*boff)/len,by=y0+(dy*(j+4)+dx*boff)/len
     addBench(bx,by,ang+(sideToggle>0?180:0))
    }else if(stepIdx%3===0){
     let poff=sideToggle*(wd*.5+2.55)
     let px=x0+(dx*(j+5)-dy*poff)/len,py=y0+(dy*(j+5)+dx*poff)/len
     addPlanter(px,py,ang)
    }
   }
  }
 }
 origin(0,0)
}
function makeMesh(){
 geometry=new Solid(4194304);siteBounds=[];surface=0;walkStairs=[]
 facadeCraft()
 prepareRelief()
 if(ci===1)finishWindRim()
 if(ci===1)jadeNorthRails(places[0])
 facadeEnd=geometry.length
 mapFurniture()
 mapGreen()
 geometry=geometry.take()
 siteSigns=drawSigns();bakeSun()
}


function drawSigns(){
 let atlas=document.createElement('canvas');atlas.width=atlas.height=2048
 let g=atlas.getContext('2d');g.textBaseline='middle';g.textAlign='center'
 function panel(slot,name,special){
 const j=largeSigns[ci].indexOf(slot)
 g.save()
 if(j>=0){
  g.translate((j%2)*1024+512,1088+(j>>1)*160+80);g.scale(4,2.5)
 }else g.translate((slot%8)*256+128,(slot>>3)*64+32)
 g.beginPath();g.rect(-128,-32,256,64);g.clip()
 if(ci===1&&slot===0){
  // Granite and lettering share the existing high-resolution north panel.
  let seed=971
  const grain=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)-.5
  const plate=g.createImageData(1024,160),a=plate.data
  const cloud=Float32Array.from({length:192*40},grain) // 178 x 38 samples plus interpolation margin
  function stone(x,y){
   const u=x|0,v=y|0,k=v*192+u,j=k+192
   x-=u;y-=v
   return (cloud[k]*(1-x)+cloud[k+1]*x)*(1-y)+(cloud[j]*(1-x)+cloud[j+1]*x)*y
  }
  for(let y=0,k=0;y<160;y++)for(let x=0;x<1024;x++){
   const v=grain()*34+stone(x*.173,y*.237)*21+stone(x*.051,y*.079)*20+stone(x*.013,y*.018)*16-y*.034
   a[k++]=101+v;a[k++]=39+.86*v;a[k++]=33+.74*v;a[k++]=255
  }
  const pos=g.getTransform()
  g.putImageData(plate,pos.e-512,pos.f-80)
  g.scale(.59,.92)
  const gold=g.createLinearGradient(0,-28,0,12)
  gold.addColorStop(0,'#ffe5a3');gold.addColorStop(.61,'#e3b456');gold.addColorStop(1,'#f7d47c')
  g.font='48px "STXingkai","STKaiti","KaiTi","Kaiti SC","Microsoft YaHei",sans-serif'
  g.lineJoin='round'
  for(let i=0;i<6;i++){
   const m=g.measureText(name[i]),x=m.actualBoundingBoxLeft,y=m.actualBoundingBoxAscent
   const w=x+m.actualBoundingBoxRight,h=y+m.actualBoundingBoxDescent
   g.save();g.translate((i-2.5)*57,[-8,-6,-5,-7,-6,-7][i])
   if(w&&h){
    g.scale([51,42,34,45,37,40][i]/w,[36,29,19,34,29,36][i]/h)
    g.translate(x-w/2,y-h/2)
   }
   g.lineWidth=1.55;g.strokeStyle='#431e12';g.strokeText(name[i],.52,1.1)
   g.lineWidth=.52;g.strokeStyle='#d4a24e';g.strokeText(name[i],0,0)
   g.fillStyle=gold;g.fillText(name[i],0,0);g.restore()
  }
  const en='HEFEI UNIVERSITY OF TECHNOLOGY'
  g.font='bold 11px Georgia,"Times New Roman",serif';g.letterSpacing='.91px'
  g.scale(285/g.measureText(en).width,1)
  g.fillStyle='#542414';g.fillText(en,0,22.9)
  g.fillStyle='#f2cf75';g.fillText(en,0,22)
  g.restore();return
 }
 if(ci===1&&slot===2){
  g.scale(.645,1);g.fillStyle='#b0231e'
  g.font='bold 57px "STKaiti","KaiTi","Microsoft YaHei",sans-serif'
  for(let i=0;i<6;i++)g.fillText(name[i],(i-2.5)*64,2)
  g.restore();return
 }
 if(ci===0&&special==='stand'){
  g.scale(.45,1);g.font='bold 43px "Microsoft YaHei",sans-serif'
  for(let i=0;i<4;i++){
   const x=(i-1.5)*142
   g.fillStyle='#ad4944';g.fillRect(x-27,-27,54,54)
   g.fillStyle='#fff6e8';g.fillText(name[i],x,1)
  }
  g.restore();return
 }
 if(ci===0&&slot===226){
  g.scale(4,1)
  for(let r of [30,27,24,23]){
   g.fillStyle=r===30||r===24?'#912e27':'#eee9dc'
   g.beginPath();g.arc(0,0,r,0,2*pi);g.fill()
  }
  g.restore();return
 }
 if(ci===0&&(slot===228||slot===229)){
  const title=slot===228
  g.scale(title ? .675 : 1.31,1)
  g.font=title?'54px "STXingkai","STKaiti","KaiTi",sans-serif':'bold 52px "Microsoft YaHei",sans-serif'
  for(let i=0;i<name.length;i++){
   const x=(i-(name.length-1)/2)*62
   g.fillStyle='#67392c';g.fillText(name[i],x+1.6,3)
   g.fillStyle='#fffdf5';g.fillText(name[i],x,0)
  }
  g.restore();return
 }
 if(ci===0&&(slot===240||special==='inscription')){
  const motto=slot===240,chars=name.replace(/ /g,'')
  g.scale(motto?.416:1,motto?1:.84);g.lineJoin='round'
  g.font='bold '+(motto?49:52)+'px "STKaiti","KaiTi","Kaiti SC","Microsoft YaHei",sans-serif'
  for(let i=0;i<chars.length;i++){
   const x=motto?(i-3.5)*66+((i>>1)-1.5)*16:0
   g.lineWidth=motto?2.3:.39;g.strokeStyle=motto?'#72421b':'#1c293c'
   g.strokeText(chars[i],x+.37,motto?1.65:.35)
   g.fillStyle=motto?'#ffdb65':'#172135';g.fillText(chars[i],x,.35)
  }
  g.restore();return
 }
 if(special==='cut'||special==='stone'||special==='gilt'||special==='white'){
 g.scale(.58,1);g.fillStyle=special==='white'?'#fff9eb':special==='gilt'?'#ffe088':special==='stone'?'#5d4630':'#b4251f';g.font='900 54px "STKaiti","KaiTi","Kaiti SC","Microsoft YaHei",sans-serif'
 g.fillText(name.split('').join(' '),0,1,422)
 }else if(special==='roof'){
 g.scale(.6,1)
 g.font='900 59px "STKaiti","KaiTi","Kaiti SC","Microsoft YaHei",sans-serif'
 g.lineWidth=3;g.strokeStyle='#862117';g.fillStyle='#de2419'
 for(let j=0;j<6;j++){
 const cx=(j-2.5)*70
 g.strokeText(name[j],cx+.55,1.1);g.fillText(name[j],cx,0)
 }
 }else{
 let red=special==='gate'||special==='motto'
 g.fillStyle=red?'#9e3025':'#1b4249';g.fillRect(-128,-32,256,64)
 g.lineWidth=1.3;g.strokeStyle='#e4cf97';g.strokeRect(-125,-28,250,56)
 g.fillStyle='#fff4d6';g.scale(special==="motto"?.5:.55,1)
 g.font='bold 45px "STKaiti","KaiTi","Microsoft YaHei",sans-serif'
 g.fillText(name.length<8?name.split('').join(' '):name,0,2,special==='motto'?482:432)
 }
 g.restore()
 }
 for(let p of places)if(p.name&&p.id<254)panel(p.id,p.t==='gate'?'合肥工业大学':p.name,p.t)
 panel(228,'合肥工业大学','white');panel(229,'校史馆','white');panel(234,'敬亭学堂','cut');panel(235,'新安学堂','cut');panel(237,'斛兵礼堂','cut');panel(240,'厚德 笃学 崇实 尚新','gilt');panel(242,'合肥工业大学','cut');panel(243,'合肥工业大学','stone');panel(246,'合肥工业大学','roof');panel(247,'厚德  笃学  崇实  尚新','motto')
 if(ci===0)Array.from('合肥工业大学').forEach((name,i)=>panel(220+i,name,'inscription'))
 if(ci===0){
  panel(226,'','ring')
  const words=['享受乐趣','增强体质','健全人格','锤炼意志']
  words.forEach((str,i)=>panel(248+i,str,'stand'))
 }
 if(ci===1)panel(230,'图书馆','gilt')
 return atlas
}

