'use strict';
// Orthographic sunlight baked from the scene's actual triangles, shared by both cameras.
let shadeData,pendingShadowBox=null,shadowFlushRaf=0,shadowFlushTimer=0,lastShadowFlushAt=0,mapShadowDirty=false,_shadowExtraRanges=[],_shadowIndexGeom=null,_subShadowBuf=null
const sunSide=2048,sunRange=1152
function _buildShadowIndex(){
 const q=sunSide/sunRange,a=geometry
 _shadowExtraRanges=[]
 const covered=[]
 for(let i=0;i<siteBounds.length;i++){
  const b=siteBounds[i]
  b._sx0=Math.floor((b.x0+56+b.z0*.53)*q)-2
  b._sx1=Math.ceil((b.x1+56+b.z1*.53)*q)+2
  b._sy0=Math.floor((b.y0+93-b.z1*.81)*q)-2
  b._sy1=Math.ceil((b.y1+93-b.z0*.81)*q)+2
  if(b.start<facadeEnd)covered.push([b.start,min(b.end,facadeEnd)])
 }
 covered.sort((u,v)=>u[0]-v[0])
 let cur=0
 function addExtra(s,e){
  if(e<=s)return
  let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
  for(let j=s;j<e;j+=9){
   const vx=a[j],vy=a[j+1],vz=a[j+2]
   if(vx<x0)x0=vx;if(vx>x1)x1=vx
   if(vy<y0)y0=vy;if(vy>y1)y1=vy
   if(vz<z0)z0=vz;if(vz>z1)z1=vz
  }
  _shadowExtraRanges.push({
   start:s,end:e,
   sx0:Math.floor((x0+56+z0*.53)*q)-2,sx1:Math.ceil((x1+56+z1*.53)*q)+2,
   sy0:Math.floor((y0+93-z1*.81)*q)-2,sy1:Math.ceil((y1+93-z0*.81)*q)+2
  })
 }
 for(let i=0;i<covered.length;i++){
  const [s,e]=covered[i]
  if(s>cur)addExtra(cur,s)
  if(e>cur)cur=e
 }
 if(cur<facadeEnd)addExtra(cur,facadeEnd)
 _shadowIndexGeom=a
}
function bakeSun(clip=null){
 const n=sunSide,q=n/sunRange,a=geometry
 const buf=shadeData&&shadeData.length===n*n?shadeData:(shadeData=new Uint8Array(n*n))
 const cx0=clip?max(0,clip.x0|0):0,cy0=clip?max(0,clip.y0|0):0
 const cx1=clip?min(n,clip.x1|0):n,cy1=clip?min(n,clip.y1|0):n
 if(cx1<=cx0||cy1<=cy0)return
 if(!clip||_shadowIndexGeom!==a)_buildShadowIndex()
 if(!clip){
  if(shadowFlushRaf){cancelAnimationFrame(shadowFlushRaf);shadowFlushRaf=0}
  if(shadowFlushTimer){clearTimeout(shadowFlushTimer);shadowFlushTimer=0}
  pendingShadowBox=null
  buf.fill(0)
 }else{
  for(let y=cy0;y<cy1;y++)buf.fill(0,y*n+cx0,y*n+cx1)
 }
 function write(v,i){
 if(v[i]===v[i+9]&&v[i+1]===v[i+10]&&v[i+2]===v[i+11])return
 let X0=(v[i]+56+v[i+2]*.53)*q,Y0=(v[i+1]+93-v[i+2]*.81)*q,Z0=v[i+2]*2.5,
 X1=(v[i+9]+56+v[i+11]*.53)*q,Y1=(v[i+10]+93-v[i+11]*.81)*q,Z1=v[i+11]*2.5,
 X2=(v[i+18]+56+v[i+20]*.53)*q,Y2=(v[i+19]+93-v[i+20]*.81)*q,Z2=v[i+20]*2.5
 let det=(X1-X0)*(Y2-Y0)-(X2-X0)*(Y1-Y0)
 if(abs(det)<.09||max(Z0,Z1,Z2)<.35)return
 let x0=max(cx0,Math.floor(min(X0,X1,X2))),y0=max(cy0,Math.floor(min(Y0,Y1,Y2))),x1=min(cx1,Math.ceil(max(X0,X1,X2))),y1=min(cy1,Math.ceil(max(Y0,Y1,Y2)))
 if(x0>=x1||y0>=y1)return
 let u=(Y2-Y0)/det,w=(X0-X2)/det,s=(Y0-Y1)/det,k=(X1-X0)/det
 for(let y=y0;y<y1;y++){
 let A=(x0+.5-X0)*u+(y+.5-Y0)*w,B=(x0+.5-X0)*s+(y+.5-Y0)*k
 for(let j=y*n+x0,end=y*n+x1;j<end;j++,A+=u,B+=s){
 if(A<-.0001||B<-.0001||A+B>1.0001)continue
 let z=Z0+A*(Z1-Z0)+B*(Z2-Z0)
 if(z>buf[j])buf[j]=min(254,z+.49)
 }
 }}
 if(!clip){
  for(let i=0;i<facadeEnd;i+=27){
   if(a[i+15]<0||a[i+24]<0)continue
   write(a,i)
  }
 }else{
  for(let bi=0;bi<siteBounds.length;bi++){
   const b=siteBounds[bi]
   if(b.destroyed||b.start>=facadeEnd)continue
   if(b._sx1<=cx0||b._sx0>=cx1||b._sy1<=cy0||b._sy0>=cy1)continue
   const lim=min(b.end,facadeEnd)
   for(let i=b.start;i<lim;i+=27){
    if(a[i+15]<0||a[i+24]<0)continue
    write(a,i)
   }
  }
  for(let ei=0;ei<_shadowExtraRanges.length;ei++){
   const er=_shadowExtraRanges[ei]
   if(er.sx1<=cx0||er.sx0>=cx1||er.sy1<=cy0||er.sy0>=cy1)continue
   for(let i=er.start;i<er.end;i+=27){
    if(a[i+15]<0||a[i+24]<0)continue
    write(a,i)
   }
  }
 }
 for(let ti=0;ti<trees.length;ti++){
 let tr=trees[ti]
 if(tr[5])continue
 let x=tr[0],y=tr[1],r=tr[2],k=tr[3]
 let z=1.67*r+1.77+terrainZ(x,y),xx=(x+56+z*.53)*q,yy=(y+93-z*.81)*q,R=r*q,rad=1.39*R
 let j0=max(cy0,Math.floor(yy-rad)),j1=min(cy1,Math.ceil(yy+rad)),i0=max(cx0,Math.floor(xx-rad)),i1=min(cx1,Math.ceil(xx+rad))
 if(i0>=i1||j0>=j1)continue
 for(let j=j0;j<j1;j++){
  let v=(j-yy)/R,row=j*n
  for(let i=i0;i<i1;i++){
  let u=(i-xx)/R,d=(u-v)*(u-v)*.28+(u+v)*(u+v)*.55
  if(d<.83+sin(i*11+j*19+k*4)*.16){
  let p=row+i
  buf[p]=min(254,max(buf[p],(z+r*(.83-.6*d))*2.5))
  }
  }}
 }
}
function sunTexture(g,unit,old=null){
 let shadow=old||g.createTexture();g.activeTexture(g.TEXTURE0+unit);g.bindTexture(g.TEXTURE_2D,shadow)
 g.pixelStorei(g.UNPACK_ALIGNMENT,1)
 g.texImage2D(g.TEXTURE_2D,0,g.LUMINANCE,sunSide,sunSide,0,g.LUMINANCE,g.UNSIGNED_BYTE,shadeData)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST)
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST)
 return shadow
}
function syncMapShadowIfDirty(){
 if(!mapShadowDirty||!gl||!mapSun||!shadeData)return
 mapShadowDirty=false
 gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mapSun)
 gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
 gl.texImage2D(gl.TEXTURE_2D,0,g_LUMINANCE_SAFE(gl),sunSide,sunSide,0,g_LUMINANCE_SAFE(gl),gl.UNSIGNED_BYTE,shadeData)
 gl.activeTexture(gl.TEXTURE0)
}
function flushShadowUpdate(){
 shadowFlushRaf=0
 shadowFlushTimer=0
 const box=pendingShadowBox
 pendingShadowBox=null
 if(!box||!shadeData)return
 lastShadowFlushAt=performance.now()
 const rx0=max(0,box.x0|0),ry0=max(0,box.y0|0),rx1=min(sunSide,box.x1|0),ry1=min(sunSide,box.y1|0)
 const rw=rx1-rx0,rh=ry1-ry0
 if(rw<=0||rh<=0)return
 bakeSun({x0:rx0,y0:ry0,x1:rx1,y1:ry1})
 const need=rw*rh
 if(!_subShadowBuf||_subShadowBuf.length<need)_subShadowBuf=new Uint8Array(need)
 const sub=_subShadowBuf.subarray(0,need)
 for(let y=0;y<rh;y++)sub.set(shadeData.subarray((ry0+y)*sunSide+rx0,(ry0+y)*sunSide+rx1),y*rw)
 const inWalk=typeof walkBridge!=='undefined'&&walkBridge.active&&walkBridge.active()
 if(inWalk){
  mapShadowDirty=true
  if(walkBridge.updateShadowRect)walkBridge.updateShadowRect(rx0,ry0,rw,rh,sub)
  walkBridge.request()
 }else{
  if(gl&&mapSun){
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mapSun)
   gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
   gl.texSubImage2D(gl.TEXTURE_2D,0,rx0,ry0,rw,rh,gl.LUMINANCE,gl.UNSIGNED_BYTE,sub)
   gl.activeTexture(gl.TEXTURE0)
   mapShadowDirty=false
  }
  if(typeof walkBridge!=='undefined'&&walkBridge.updateShadowRect)walkBridge.updateShadowRect(rx0,ry0,rw,rh,sub)
  if(typeof paint==='function')paint()
 }
}
function queueShadowUpdate(wx0,wy0,wx1,wy1,wz0,wz1){
 const q=sunSide/sunRange
 const pad=8
 const sx0=Math.floor((wx0+56+wz0*.53)*q)-pad
 const sx1=Math.ceil((wx1+56+wz1*.53)*q)+pad
 const sy0=Math.floor((wy0+93-wz1*.81)*q)-pad
 const sy1=Math.ceil((wy1+93-wz0*.81)*q)+pad
 const x0=max(0,sx0),y0=max(0,sy0),x1=min(sunSide,sx1),y1=min(sunSide,sy1)
 if(x1<=x0||y1<=y0)return
 if(!pendingShadowBox)pendingShadowBox={x0,y0,x1,y1}
 else{
  if(x0<pendingShadowBox.x0)pendingShadowBox.x0=x0
  if(y0<pendingShadowBox.y0)pendingShadowBox.y0=y0
  if(x1>pendingShadowBox.x1)pendingShadowBox.x1=x1
  if(y1>pendingShadowBox.y1)pendingShadowBox.y1=y1
 }
 // Coalesce rapid multi-building / multi-tree shadow invalidations (220ms throttle prevents 60Hz 2048x2048 CPU raster stalls!)
 if(!shadowFlushRaf&&!shadowFlushTimer){
  const elapsed=performance.now()-lastShadowFlushAt
  const waitMs=elapsed>=220?0:Math.max(40,220-elapsed)
  if(waitMs<=0)shadowFlushRaf=requestAnimationFrame(flushShadowUpdate)
  else shadowFlushTimer=setTimeout(()=>{shadowFlushTimer=0;if(!shadowFlushRaf)shadowFlushRaf=requestAnimationFrame(flushShadowUpdate)},waitMs)
 }
}
function rebuildAllShadows(){
 if(shadowFlushRaf){cancelAnimationFrame(shadowFlushRaf);shadowFlushRaf=0}
 if(shadowFlushTimer){clearTimeout(shadowFlushTimer);shadowFlushTimer=0}
 pendingShadowBox=null
 mapShadowDirty=false
 for(let i=0;i<trees.length;i++)trees[i][5]=0
 bakeSun(null)
 if(gl&&mapSun){
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,mapSun)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
  gl.texImage2D(gl.TEXTURE_2D,0,g_LUMINANCE_SAFE(gl),sunSide,sunSide,0,g_LUMINANCE_SAFE(gl),gl.UNSIGNED_BYTE,shadeData)
  gl.activeTexture(gl.TEXTURE0)
 }
 if(typeof walkBridge!=='undefined'&&walkBridge.updateShadowFull)walkBridge.updateShadowFull(shadeData)
}
function g_LUMINANCE_SAFE(ctx){return ctx.LUMINANCE}
// Shared atmosphere & lighting mood presets across 3D overview map, first-person walk, and instanced physics shaders
const LIGHTING_PRESETS={
 day:{
  id:'day',label:'晴昼',short:'晴昼',
  keyTint:[1.08,1.03,0.94],
  fillTint:[0.56,0.67,0.80],
  fogCol:[0.855,0.908,0.935],
  sunCol:[1.0,0.88,0.56],
  skyMul:[1.0,1.0,1.0],
  night:0.0
 },
 sunset:{
  id:'sunset',label:'黄金日落',short:'日落',
  keyTint:[1.24,0.84,0.52],
  fillTint:[0.44,0.49,0.72],
  fogCol:[0.90,0.72,0.58],
  sunCol:[1.0,0.48,0.14],
  skyMul:[1.08,0.72,0.58],
  night:0.36
 },
 shibuya:{
  id:'shibuya',label:'涉谷夜战',short:'夜战',
  keyTint:[0.58,0.68,0.90],
  fillTint:[0.22,0.27,0.44],
  fogCol:[0.09,0.12,0.21],
  sunCol:[0.68,0.78,1.0],
  skyMul:[0.18,0.22,0.40],
  night:0.94
 }
}
const LIGHTING_ORDER=['day','sunset','shibuya']
window.CAMPUS_LIGHTING={
 presets:LIGHTING_PRESETS,
 order:LIGHTING_ORDER,
 key:'day',
 current:LIGHTING_PRESETS.day,
 set(id){
  if(!LIGHTING_PRESETS[id])return this.current
  this.key=id;this.current=LIGHTING_PRESETS[id]
  for(const b of document.querySelectorAll('[data-light-btn]')){
   b.textContent=b.dataset.lightBtn==='short'?this.current.short:`光影:${this.current.label}`
   b.classList.toggle('on',id!=='day')
  }
  if(typeof paint==='function')paint()
  if(typeof walk!=='undefined'&&walk&&walk.active&&walk.request)walk.request()
  return this.current
 },
 cycle(){
  const next=LIGHTING_ORDER[(LIGHTING_ORDER.indexOf(this.key)+1)%LIGHTING_ORDER.length]
  return this.set(next)
 }
}
const sunShader=`
uniform sampler2D caster;
uniform vec3 uKeyTint;
uniform vec3 uFillTint;
uniform float uShadowFast;
float sunCompare(vec2 q,float z){return smoothstep(1.28,1.95,texture2D(caster,q).r*102.-z);}
float sunShade(vec3 p){
 if(uShadowFast>1.5)return 0.;
 vec2 q=(p.xy+p.z*vec2(.53,-.81)+vec2(56.,93.))/1152.;
 if(uShadowFast>.5)return sunCompare(q,p.z);
 vec2 uv=q*2048.-.5,a=fract(uv);
 vec2 v=(floor(uv)+.5)/2048.;
 vec2 stepQ=vec2(.00048828125,0.);
 float left=mix(sunCompare(v,p.z),sunCompare(v+stepQ.xy,p.z),a.x);
 float right=mix(sunCompare(v+stepQ.yx,p.z),sunCompare(v+stepQ.xx,p.z),a.x);
 return mix(left,right,a.y);
}
vec3 sunLight(vec3 c,vec3 p){
 float sh=sunShade(p);
 return c*mix(uKeyTint,uFillTint,sh);
}
`

const wallShader=`
uniform sampler2D signage;
float wRand(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 surfacePaint(vec3 c,vec3 P,vec2 uv,float index,float density,vec3 sight){
 float type=floor((index+1.5)/256.);
 float key=floor(index-256.*type+.5);
 float res=smoothstep(3.,18.,density);
 if(uv.x<-.00001||uv.y<-.00001){
 if(key==144.&&!gl_FrontFacing)discard;
 vec2 q=vec2(mod(key,8.),floor(key/8.))+vec2(.006-uv.x*.988,.989+uv.y*.978);
 vec2 at=q/vec2(8.,32.);
 if(key>=144.&&key<152.){
  at=(vec2(mod(key,2.)*1024.+3.,1088.+floor((key-144.)*.5)*160.+158.)+vec2(-1018.,156.)*uv)/2048.;
 }
 vec4 plate=texture2D(signage,at,-.34);
 if(plate.a<.42)discard;
 if(key==144.)return mix(vec3(.81,.09,.06),plate.rgb,min(1.,plate.a*1.3));
 return plate.rgb;
 }
 if(key<-.5)return c;
 vec2 st=fract(uv);
 vec2 v=abs(st-.5);
 float ax=P.x+P.y;
 #ifdef WALK_MATERIALS
 vec3 n=vNormal*inversesqrt(max(.00001,dot(vNormal,vNormal)));
 vec2 tangent=vec2(-n.y,n.x);
 if(abs(n.z)<.08)ax=dot(P.xy,tangent);
 // Give stone landings and step treads a surface at walking distance.
 if(abs(n.z)>.998&&type<.1&&uv.y==0.&&density>9.&&abs(c.g-c.r)<.078&&c.g>.402){
  float detail=smoothstep(9.,41.,density);
  vec2 tile=P.xy*vec2(1.129,1.507);
#ifdef WALK_DERIVATIVES
  float seam=jointsAA(tile,vec2(.011),surfacePx*vec2(1.129,1.507));
#else
  float seam=smoothstep(.48,.498,max(abs(fract(tile.x)-.5),abs(fract(tile.y)-.5)));
#endif
#ifdef WALK_DETAIL
  c+=detail*((wRand(floor(tile))-.5)*.035+grain.r*.136-seam*.051);
#else
  c+=detail*((wRand(floor(tile))-.5)*.035+(wRand(floor(P.xy*27.))-.5)*.032-seam*.051);
#endif
 }
  // Flat concrete roof membrane seams, gravel grain & parapet weathering in Walk mode.
  if(abs(n.z)>.88&&type<.1&&uv.y==0.&&c.g<=.402||abs(n.z)>.88&&type<.1&&uv.y==0.&&P.z>4.5){
   float roofFade=smoothstep(2.,16.,density);
   vec2 rGrid=P.xy*vec2(.32,.32);
#ifdef WALK_DERIVATIVES
   float rSeam=jointsAA(rGrid,vec2(.012),surfacePx*vec2(.32,.32));
#else
   vec2 rCell=abs(fract(rGrid)-.5);
   float rSeam=smoothstep(.475,.496,max(rCell.x,rCell.y));
#endif
   float patchVar=(wRand(floor(rGrid))-.5)*.065;
   c*=1.+roofFade*(patchVar-rSeam*.075);
#ifdef WALK_DETAIL
   c+=roofFade*.085*grain.b;
#endif
  }
  #endif
 if(type==4.){
 vec2 roof=vec2(ax*4.2,P.z*3.6);
 float scallop=pow(1.-abs(fract(roof.x)-.5)*2.,2.4);
 float course=fract(roof.y);
 float eaveLip=smoothstep(.82,.96,course);
 float tileVar=wRand(floor(roof));
 vec3 kilnTint=mix(vec3(.92,.95,1.02),vec3(1.09,.96,.88),tileVar);
 float ridgeSheen=smoothstep(.65,.98,scallop)*(1.-eaveLip)*.16;
 c*=mix(vec3(1.),kilnTint,res*.85);
 c*=1.+(ridgeSheen-.21*eaveLip+.11*(tileVar-.45))*res;
 return c;
 }
 float br=type==1.?1.:0.;
 float panel=type==2.?1.:0.;
 float flatStone=(type==3.||type==5.)?1.:0.;
 // Subtle architectural stone plinth & vertical micro-weathering patina
 float plinthMask=1.-smoothstep(.4,2.1,P.z);
 float weatherStreak=(wRand(vec2(floor(ax*.42),floor(key))) -.5)*.055;
 c*=mix(1.,.90,plinthMask*.65)+weatherStreak*res*.6;
 if(res>0.&&br+flatStone>0.){
 vec2 pat=vec2(ax,P.z)*(br>.5?vec2(3.46,8.66):vec2(.88,1.73));
 if(br>.5)pat.x+=mod(floor(pat.y),2.)*.5;
 vec2 b=fract(pat);
#ifdef WALK_DERIVATIVES
 vec2 pitch=br>.5?vec2(3.46,8.66):vec2(.88,1.73);
 vec2 radius=vec2(.019,.031);
 float join=jointsAA(pat+radius,radius,surfacePx*pitch);
#else
 float join=max(smoothstep(.936,.989,b.x),smoothstep(.899,.978,b.y));
#endif
 float noise=wRand(floor(pat));
 float fade=br>.5?smoothstep(5.,26.,density):res;
 // Richer kiln-fired brick chromatic variation & natural travertine/granite block variance
 vec3 blockTint=br>.5?mix(vec3(.88,.93,1.02),vec3(1.12,.97,.90),noise):mix(vec3(.94,.95,.98),vec3(1.05,1.02,.96),noise);
 c*=mix(vec3(1.),blockTint,fade*.72);
 c*=1.+fade*(noise-.52)*mix(.095,.235,br);
 c=mix(c,mix(c*.50,vec3(.82,.69,.59),br),fade*join*.56);
 float recess=(smoothstep(.815,.906,b.y)-smoothstep(.894,.938,b.y))*.118;
 float lip=(1.-smoothstep(.004,.068,b.y))*.092;
#ifdef WALK_DERIVATIVES
 lip*=1.-smoothstep(.027,.155,surfacePx.y*pitch.y);
 recess*=1.-smoothstep(.068,.235,surfacePx.y*pitch.y);
#endif
 c*=1.+fade*(lip-recess)*(.48+.52*br);
#ifdef WALK_DETAIL
 vec3 finish=br>.5?vec3(.165,.124,.092)*grain.g+vec3(.042,.012,-.008)*(noise-.5):vec3(.162,.152,.132)*grain.r;
 c+=finish*smoothstep(10.,48.,density);
#else
 c*=1.+(wRand(floor(vec2(ax,P.z)*56.))-.5)*.085*res;
#endif
 }
#ifdef WALK_DETAIL
 if(type==0.&&abs(n.z)<.998&&abs(c.g-c.r)<.085){
  float plasterFade=smoothstep(10.,50.,density);
  // Architectural plaster panel expansion joints + fine mineral stucco texture
  float bandSeam=smoothstep(.955,.995,fract(P.z*.31))*.065;
  c+=plasterFade*(.155*grain.b-bandSeam);
 }
#endif
 if(uv.y>.000001){
 vec2 halfSize=panel>.5?vec2(.5):type==6.?vec2(.36,.325):vec2(.306,.308);
 float edge=max(v.x/halfSize.x,v.y/halfSize.y);
#ifdef WALK_DERIVATIVES
 vec2 span=windowPx/halfSize;
 float aa=clamp(.55*(v.x/halfSize.x>v.y/halfSize.y?span.x:span.y),.0005,.19);
 vec3 surround=c;
 if(edge<1.+aa){
#else
 if(edge<=1.){
#endif
 float seed=wRand(floor(uv)+vec2(key,3.2*key));
 float seed2=wRand(floor(uv)+vec2(key*1.7+11.3,5.1));
 float band=clamp((sight.z+.035)*2.1,.0,1.);
 float sun=.49+.25*sin(sight.x*9.+sight.y*9.)+.1*sin(P.z*.9+ax*.03);
 vec3 dark=vec3(.085,.152,.188);
 vec3 blue=vec3(.41,.65,.79);
 vec3 glass=mix(dark,blue,clamp(.09+sun*.19+seed*.24+band*.49+st.y*.09,0.,1.));
 // Pseudo-3D interior room depth: ceiling brightness, mid-room shadow & warm/cool room tone
 float roomCeil=smoothstep(.64,.95,st.y)*(.22+.26*seed2);
 float roomFloor=(1.-smoothstep(.04,.30,st.y))*.14;
 vec3 roomTone=mix(vec3(.24,.30,.36),vec3(.68,.58,.44),step(.52,seed2));
 glass=mix(glass,roomTone*(.52+roomCeil*1.15-roomFloor),.26*(1.-panel*.38));
 if(panel>.5){
  // Curtain wall spandrel floor-slab band vs glossy architectural vision glass
  float spandrel=smoothstep(.76,.83,st.y)+1.-smoothstep(.07,.13,st.y);
  glass=mix(glass,c*.64+vec3(.08,.11,.14),clamp(spandrel,0.,1.)*.58);
  glass=mix(glass,c*.76,.22);
 }else glass*=vec3(.995,.942,.905);
 float glance=clamp(sight.x*.63-sight.y*.37+P.z*.013,.0,1.);
 float horizon=smoothstep(-.075,.12,sight.z+.034*sin(P.x*.66+P.y*.32)+.017*sin(ax*1.41));
 vec3 reflectedLight=mix(vec3(.135,.239,.191),vec3(.58,.77,.89),horizon);
 glass=mix(glass,reflectedLight,res*(.135+.16*glance));
 #ifdef WALK_MATERIALS
 if(res>.035&&abs(n.z)<.28&&mirrorZ>0.){
  float incidence=clamp(abs(dot(sight,n)),.03,1.);
  float fresnel=.24+.36*pow(1.-incidence,2.2);
  vec3 outside=reflectedScene(P,n,sight,res);
  glass=mix(glass,outside*vec3(.75,.88,.97),fresnel*res);
  vec3 rSun=reflect(sight,n);
  float sunGlint=pow(max(0.,dot(rSun,normalize(vec3(-.53,.81,1.)))),52.);
  glass+=vec3(1.,.96,.86)*sunGlint*(.42+.24*panel)*res;
 }
 #endif
 float vis=smoothstep(1.,10.,density);
 if(seed<.24&&panel<.5){
 float width=.18+.22*seed;
 if(abs(st.x-.5)>width)glass=mix(glass,vec3(.88,.82,.69)*(0.92+0.08*sin(st.x*42.)),.62);
 }else if(seed>.76){
 float blindLim=.76-(seed-.76)*1.65;
 if(st.y>blindLim){
  float slats=.90+.10*sin(st.y*96.);
  glass=mix(glass,vec3(.84,.82,.73)*slats,.66);
 }
 }
 if(panel<.5)glass*=1.-vis*.34*max(smoothstep(.70,.78,st.y),1.-smoothstep(.185,.253,st.x));
 float thick=panel>.5?.041:.064;
#ifdef WALK_DERIVATIVES
 float w=max(.0105,aa);
 float casing=smoothstep(.9895-thick-w,.9895-thick+w,edge);
 vec2 px=max(windowPx,vec2(.007));
 float midX=stripAA(v.x,.012,px.x);
 float cross=stripAA(abs(st.y-(panel>.5?.752:.625)),.0105,px.y);
 if(panel<.5){
  midX=max(midX,stripAA(abs(v.x-.146),.009,px.x));
  cross=max(cross,stripAA(abs(st.y-.356),.0095,px.y));
 }
#else
 float casing=smoothstep(1.-thick-.021,1.-thick,edge);
 float midX=1.-smoothstep(.008,.016,v.x);
 float cross=1.-smoothstep(.007,.014,abs(st.y-(panel>.5?.752:.625)));
 if(panel<.5){
 midX=max(midX,1.-smoothstep(.006,.012,abs(v.x-.146)));
 cross=max(cross,1.-smoothstep(.006,.013,abs(st.y-.356)));
 }
#endif
 vec3 frame=panel>.5?vec3(.56,.61,.63)*(0.94+0.14*glance):vec3(.84,.85,.81);
 float bars=max(midX,cross);
 float depthRim=max(v.x/halfSize.x,v.y/halfSize.y);
 glass*=1.-.26*vis*max(smoothstep(.82,.97,depthRim),1.-smoothstep(.01,.075,abs(st.x-.473)));
 if(seed<.15&&panel>.5)glass*=.92+.065*smoothstep(.22,.59,fract(st.y*20.));
 float pane=clamp(smoothstep(.1,.6,st.y)+seed*.45,0.,1.);
 glass*=1.+(pane-.63)*.095;
 c=mix(glass,frame,vis*max(casing,bars*.94));
#ifdef WALK_DERIVATIVES
 c=mix(c,vec3(.125,.152,.155),vis*max(smoothstep(.9775-w,.9775+w,edge),casing*.25));
#else
 c=mix(c,vec3(.125,.152,.155),vis*max(smoothstep(.968,.987,edge),casing*.25));
#endif
 #ifdef WALK_MATERIALS
 if(panel<.5&&res>.1){
  // A reveal around ordinary inset windows, with a bright lower sill.
  vec2 shift=vec2(dot(sight.xy,tangent),sight.z)*(.036/max(.22,abs(dot(sight,n))));
  vec2 inner=abs(st-.5+shift)/halfSize;
  float reveal=smoothstep(.964,1.006,max(inner.x,inner.y));
  vec3 lining=mix(vec3(.40,.405,.375),vec3(.83,.825,.77),1.-smoothstep(.16,.33,st.y));
  c=mix(c,lining,reveal*res*.95);
 }
 #endif
 if(type==6.&&st.y<.413&&res>.08){
 float guard=max(1.-smoothstep(.019,.03,abs(st.y-.383)),1.-smoothstep(.036,.071,abs(fract(st.x*13.)-.5)));
 c=mix(c,vec3(.656,.666,.629),guard*res);
 }
#ifdef WALK_DERIVATIVES
 if(panel<.5)c=mix(surround,c,1.-smoothstep(1.-aa,1.+aa,edge));
#endif
 }else{
 if(v.x<halfSize.x+.038&&abs(st.y-(.48-halfSize.y))<.022)c=mix(c,vec3(.90,.87,.80),.78);
 float overhang=smoothstep(.78,.999,st.y);
 c*=1.-.115*overhang;
 if(v.x<.34&&st.y<.18)c*=1.-.145*smoothstep(.018,.18,st.y);
 }
 }
 c*=.83+.17*smoothstep(.0,3.2,P.z);
 return c;
}
`

const _mapGLOpts={antialias:true,alpha:true,premultipliedAlpha:true,powerPreference:'high-performance'}
const ground=$('terrain'),worldCanvas=$('scene'),wrap=$('map'),gc=ground.getContext('2d'),gl=worldCanvas.getContext('webgl2',_mapGLOpts)||worldCanvas.getContext('webgl',_mapGLOpts),isMapGL2=typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext,fallback=!gl&&worldCanvas.getContext('2d')

let prog,buffer,mapVao=null,mapVaoExt=null,mapInstanced=null,mapAttribs=[],transU,focusU,mapSigns,mapScaleU,mapViewU,mapTimeU,mapSun,mapGround,mapSkin,skinCount,mapKeyU,mapFillU,mapNightU,mapDynPosU,mapDynColU,mapShadowFastU,mapPerfDetailU
let mapInteriorBuf=null,mapInteriorVao=null,mapInteriorCount=0,mapInteriorCap=0
let pendingMapSlices=[],pendingMapInteriorVerts=null,pendingMapInteriorDirty=false
function bindMapVao(v){
 if(isMapGL2)gl.bindVertexArray(v)
 else if(mapVaoExt)mapVaoExt.bindVertexArrayOES(v)
}
function bindMapBuffer(buf){
 if(mapVao&&buf===buffer){bindMapVao(mapVao);return}
 if(mapInteriorVao&&buf===mapInteriorBuf){bindMapVao(mapInteriorVao);return}
 bindMapVao(null)
 gl.bindBuffer(gl.ARRAY_BUFFER,buf)
 for(let [loc,size,index] of mapAttribs){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,36,index*4)}
}
function syncMapGeometrySlice(startFloat,endFloat){
 if(!gl||!buffer||!geometry||endFloat<=startFloat)return
 pendingMapSlices.push([startFloat,endFloat])
}
function syncMapInteriors(verts){
 pendingMapInteriorVerts=(verts&&verts.length)?verts:null
 pendingMapInteriorDirty=true
}
function flushMapBufferUploads(){
 if(!gl)return
 if(pendingMapSlices.length&&buffer&&geometry){
  if(pendingMapSlices.length>1)pendingMapSlices.sort((a,b)=>a[0]-b[0])
  bindMapVao(null)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  let curLo=max(0,pendingMapSlices[0][0]),curHi=min(geometry.length,pendingMapSlices[0][1])
  for(let i=1;i<pendingMapSlices.length;i++){
   const lo=max(0,pendingMapSlices[i][0]),hi=min(geometry.length,pendingMapSlices[i][1])
   if(hi<=lo)continue
   if(lo<=curHi+4096){
    if(hi>curHi)curHi=hi
   }else{
    if(curHi>curLo)gl.bufferSubData(gl.ARRAY_BUFFER,curLo*4,geometry.subarray(curLo,curHi))
    curLo=lo;curHi=hi
   }
  }
  if(curHi>curLo)gl.bufferSubData(gl.ARRAY_BUFFER,curLo*4,geometry.subarray(curLo,curHi))
  pendingMapSlices.length=0
 }
 if(pendingMapInteriorDirty){
  pendingMapInteriorDirty=false
  const verts=pendingMapInteriorVerts
  if(!verts||!verts.length){
   mapInteriorCount=0
   return
  }
  if(!mapInteriorBuf){
   mapInteriorBuf=gl.createBuffer()
   mapInteriorVao=isMapGL2?gl.createVertexArray():(mapVaoExt?mapVaoExt.createVertexArrayOES():null)
   if(mapInteriorVao){
    bindMapVao(mapInteriorVao)
    gl.bindBuffer(gl.ARRAY_BUFFER,mapInteriorBuf)
    for(let [loc,size,index] of mapAttribs){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,36,index*4)}
    bindMapVao(null)
   }
  }
  bindMapVao(null)
  gl.bindBuffer(gl.ARRAY_BUFFER,mapInteriorBuf)
  if(verts.byteLength>mapInteriorCap){
   mapInteriorCap=max(verts.byteLength,65536)
   gl.bufferData(gl.ARRAY_BUFFER,mapInteriorCap,gl.DYNAMIC_DRAW)
  }
  gl.bufferSubData(gl.ARRAY_BUFFER,0,verts)
  mapInteriorCount=verts.length/9
 }
}
function setupGL(){
 if(!gl)return
 if(typeof physics!=='undefined'&&physics&&physics.perf)physics.perf.webglVer=isMapGL2?'GL2':'GL1'
 mapVaoExt=!isMapGL2?gl.getExtension('OES_vertex_array_object'):null
 const derivExt=!isMapGL2&&gl.getExtension('OES_standard_derivatives')
 const hasDeriv=isMapGL2||!!derivExt
 prog=gl.createProgram()
 function shader(t,s){
  if(isMapGL2){
   if(t===gl.VERTEX_SHADER){
    s='#version 300 es\n'+s.replace(/\battribute\b/g,'in').replace(/\bvarying\b/g,'out')
   }else{
    s='#version 300 es\nprecision highp float;\n#define texture2D texture\n#define gl_FragColor _mapFragColor\nout vec4 _mapFragColor;\n'+s.replace(/precision\s+highp\s+float;/g,'').replace(/\bvarying\b/g,'in')
   }
  }
  let sh=gl.createShader(t);gl.shaderSource(sh,s);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));gl.attachShader(prog,sh);gl.deleteShader(sh)
 }
 shader(gl.VERTEX_SHADER,`
 attribute vec3 pos,clr;
 attribute vec2 st;
 attribute float id;
 uniform mat4 trans;
 uniform vec2 focus;
 varying vec3 vPos,vCol;
 varying vec2 uv;
 varying float idx,glow;
 void main(){
 gl_Position=trans*vec4(pos,1.);
 uv=st;vPos=pos;vCol=clr;idx=id;
 float owner=id-256.*floor((id+1.)/256.);
 glow=(abs(owner-focus.x)<.1)?1.:((abs(owner-focus.y)<.1)?.56:0.);
 }`)
 shader(gl.FRAGMENT_SHADER,(derivExt?'#extension GL_OES_standard_derivatives : enable\n':'')+(hasDeriv?'#define MAP_DERIVATIVES\n':'')+`precision highp float;
 varying vec3 vPos,vCol;
 varying vec2 uv;
 varying float idx,glow;
 uniform float units;
 uniform vec3 viewDir;
 uniform float time;
 uniform float uNight;
 uniform float uPerfDetail;
 uniform vec4 uDynLightPos;
 uniform vec4 uDynLightCol;
 uniform sampler2D reliefTex;
 uniform vec2 reliefExtent;
 `+sunShader+wallShader+`
 void main(){
 vec3 V=normalize(viewDir);
 if(idx< -99.){
 if(idx< -200.){gl_FragColor=vec4(vCol*mix(vec3(1.),uFillTint*1.25,uNight*.75),1.);return;}
 vec4 tile=texture2D(reliefTex,(vPos.xy+40.)/reliefExtent);
 if(tile.a<.51)discard;
 vec3 gc=tile.rgb*vCol;
 if(uPerfDetail>.5){
  float isWater=smoothstep(.04,.15,tile.b-tile.r)*smoothstep(.02,.10,tile.g-tile.r);
  if(isWater>.05){
   float w1=sin(vPos.x*.36+vPos.y*.24+time*1.45);
   float w2=cos(vPos.x*.21-vPos.y*.43-time*1.12);
   float w3=sin((vPos.x-vPos.y)*.55+time*1.85);
   float spec=pow(max(0.,w1*w2*.42+w3*.18+.52),5.5)*.26;
   float fres=pow(1.-clamp(V.z,.15,1.),2.0)*.28;
   vec3 waterRef=mix(vec3(.76,.95,1.),uKeyTint*vec3(.92,.78,.62),uNight*.65);
   gc=mix(gc,waterRef,isWater*(fres+spec));
  }else{
   // Subtle sunlit lawn/stone micro-texture contrast when zoomed into the overview map
   float micro=(wRand(floor(vPos.xy*.85))-.5)*.042;
   float isGrass=smoothstep(.04,.11,tile.g-tile.r);
   gc+=vec3(micro*(.65+.55*isGrass))*smoothstep(1.2,4.5,units);
  }
 }
 gc=mix(gc,sunLight(gc,vPos),.76+uNight*.20);
 if(uDynLightCol.a>.01){
  float dd=length(uDynLightPos.xyz-vPos);
  float att=clamp(1.-dd/max(1.,uDynLightPos.w),0.,1.);
  gc+=tile.rgb*uDynLightCol.rgb*(uDynLightCol.a*att*att*.85);
 }
 gl_FragColor=vec4(clamp(gc,0.,1.),1.);
 return;
 }
 vec3 c=surfacePaint(vCol,vPos,uv,idx,units,V);
 float rimFactor=0.;
 vec3 N=vec3(0.,0.,1.);
 #ifdef MAP_DERIVATIVES
 vec3 dpdx=dFdx(vPos),dpdy=dFdy(vPos);
 vec3 crN=cross(dpdx,dpdy);
 float nLen=dot(crN,crN);
 N=nLen>1e-8?crN*inversesqrt(nLen):vec3(0.,0.,1.);
 if(dot(N,V)<0.)N=-N;
 vec3 sunDir=normalize(vec3(-.53,.81,1.));
 float ndl=dot(N,sunDir);
 float hemi=N.z*.5+.5;
 vec3 envTint=mix(uFillTint*.90+vec3(.24),uKeyTint*.98+vec3(.06),hemi);
 float keyBoost=1.+.16*max(0.,ndl)-.12*max(0.,-ndl);
 if(idx>=0.&&uv.x>=0.){
  // Flat rooftop membrane panel seams & subtle gravel variation in 3D overview
  if(N.z>.86&&uv.y<=.001&&vPos.z>4.5){
   vec2 rGrid=vPos.xy*.28;
   vec2 rCell=abs(fract(rGrid)-.5);
   float rSeam=smoothstep(.47,.496,max(rCell.x,rCell.y));
   float rVar=(wRand(floor(rGrid))-.5)*.06;
   float rFade=smoothstep(.9,3.2,units);
   c*=1.+rFade*(rVar-rSeam*.065);
  }
  c*=envTint*keyBoost;
  if(uPerfDetail>.5){
   rimFactor=pow(1.-clamp(abs(dot(N,V)),0.,1.),2.4);
   vec3 H=normalize(sunDir+V);
   float roofSpec=smoothstep(.75,.98,N.z)*pow(max(0.,dot(N,H)),20.)*.11;
   float glassSpec=step(.005,uv.y)*pow(max(0.,dot(N,H)),36.)*.22;
   c+=uKeyTint*(roofSpec+glassSpec)+uFillTint*(rimFactor*.065);
  }
 }
 #endif
 if(idx>=0.&&uv.x>=0.){
  float contactAO=.84+.16*smoothstep(.0,3.2,vPos.z);
  c=mix(c,sunLight(c,vPos),.82)*contactAO;
  // Warm interior architectural window glow during Golden Sunset & Shibuya Night!
  if(uNight>.08&&uv.y>.005){
   vec2 wCell=abs(fract(uv)-.5);
   float isWin=step(wCell.x,.32)*step(wCell.y,.32);
   float litSeed=wRand(floor(uv)+vec2(floor(idx),7.3));
   float lit=step(.34,litSeed)*isWin;
   vec3 winGlow=mix(vec3(1.,.78,.42),vec3(.78,.90,1.),step(.84,litSeed));
   c+=winGlow*(lit*uNight*.58);
  }
  if(uDynLightCol.a>.01){
   vec3 toL=uDynLightPos.xyz-vPos;
   float dd=length(toL);
   float att=clamp(1.-dd/max(1.,uDynLightPos.w),0.,1.);
   float dndl=max(.20,dot(N,toL/max(.1,dd)));
   c+=vCol*uDynLightCol.rgb*(uDynLightCol.a*att*att*dndl*1.25);
  }
  float heightLift=smoothstep(4.,52.,vPos.z)*.055*(1.-uNight*.7);
  c=mix(c,vec3(.96,.985,1.),heightLift);
 }
 if(glow>0.&&uv.x>=0.){
  float isSel=step(.8,glow);
  float pulse=.88+.12*sin(time*4.2);
  float edgeBoost=.45+.85*rimFactor;
  vec3 accent=mix(vec3(1.,.74,.26),vec3(1.,.44,.18),isSel);
  c=mix(c,accent,(.09+.08*isSel)*glow*edgeBoost*pulse)+accent*(.032+.035*isSel)*glow*rimFactor;
 }
 // Crisp ACES-style filmic contrast & subtle color vibrancy lift
 float luma=dot(c,vec3(.299,.587,.114));
 c=mix(vec3(luma),c,1.08);
 c=clamp(c*(c*.22+.92)/(c*.22+.86),0.,1.);
 gl_FragColor=vec4(c,1.);
 }`)
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog))
 gl.useProgram(prog);buffer=gl.createBuffer()
 if(mapInstanced){try{mapInstanced.dispose()}catch{}mapInstanced=null}
 if(window.InstancedRenderer&&physics)mapInstanced=window.InstancedRenderer.createRenderer(gl,'map',physics.shapes)
 mapAttribs=[['pos',3,0],['clr',3,3],['st',2,6],['id',1,8]].map(([name,size,index])=>[gl.getAttribLocation(prog,name),size,index])
 mapVao=isMapGL2?gl.createVertexArray():(mapVaoExt?mapVaoExt.createVertexArrayOES():null)
 if(mapVao){
  bindMapVao(mapVao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  for(let [loc,size,index] of mapAttribs){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,36,index*4)}
  bindMapVao(null)
 }else bindMapBuffer(buffer)
 transU=gl.getUniformLocation(prog,'trans');focusU=gl.getUniformLocation(prog,'focus');mapScaleU=gl.getUniformLocation(prog,'units')
 mapViewU=gl.getUniformLocation(prog,'viewDir');mapTimeU=gl.getUniformLocation(prog,'time')
 mapKeyU=gl.getUniformLocation(prog,'uKeyTint');mapFillU=gl.getUniformLocation(prog,'uFillTint');mapNightU=gl.getUniformLocation(prog,'uNight')
 mapDynPosU=gl.getUniformLocation(prog,'uDynLightPos');mapDynColU=gl.getUniformLocation(prog,'uDynLightCol')
 mapShadowFastU=gl.getUniformLocation(prog,'uShadowFast');mapPerfDetailU=gl.getUniformLocation(prog,'uPerfDetail')
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL)
 mapSun=null;gl.uniform1i(gl.getUniformLocation(prog,'caster'),1);
 mapSigns=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,mapSigns)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.uniform1i(gl.getUniformLocation(prog,'signage'),0)
 gl.uniform1i(gl.getUniformLocation(prog,'reliefTex'),2)
 mapGround=gl.createTexture()
}
// The map and the walk radar draw their lines from the same triangle edges.
function contourLines(g,interval,thickness,ink){
 const {mesh,cols,rows,datum}=relief
 function triangle(a,b,c){
  const x=mesh[a+2]+datum,y=mesh[b+2]+datum,z=mesh[c+2]+datum
  for(let h=(Math.floor(min(x,y,z)/interval)+1)*interval;h<=max(x,y,z);h+=interval){
   let seen=false
   function intersect(i,j,m,n){
    if((m<h)===(n<h))return
    const d=(h-m)/(n-m),u=mesh[i]+(mesh[j]-mesh[i])*d,v=mesh[i+1]+(mesh[j+1]-mesh[i+1])*d
    if(seen)g.lineTo(u,v);else g.moveTo(u,v)
    seen=true
   }
   intersect(a,b,x,y);intersect(b,c,y,z);intersect(c,a,z,x)
  }
 }
 g.beginPath()
 for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
  let a=(j*cols+i)*4,b=a+4,c=a+cols*4,d=c+4
  triangle(a,b,c);triangle(d,c,b)
 }
 g.lineWidth=thickness;g.strokeStyle=ink;g.stroke()
}
let topoOn=false,probe=null,topoSheet=null
const topoColors=[[67,140,137],[136,188,141],[222,214,146],[229,167,103],[175,99,67]]
const topoLegend=$('topoLegend'),probeMarker=$('probeMarker')
function altitudeLabel(x,y){
 return '海拔约 '+round(terrainZ(x,y)+relief.datum)+' m'
}
function resetProbe(){
 probe=null
 probeMarker.hidden=true
 $('hereStart').hidden=true
 $('topoStatus').textContent='点空地选漫游起点'
}
let overviewSkinCanvas=null,overviewSkinKey=''
function campusSkin(){
 if(!topoOn){
  const tier=window.CAMPUS_PERF?window.CAMPUS_PERF.tier:'balanced'
  // Power-of-two widths keep trilinear mipmaps + anisotropic filtering valid on both WebGL2 and WebGL1
  const targetSize=tier==='eco'?512:tier==='ultra'?2048:1024
  if(isMapGL2&&land.width<=targetSize&&land.height<=targetSize)return land
  const key=`${ci}_${campusLoadSeq}_${targetSize}_${isMapGL2?2:1}`
  if(overviewSkinCanvas&&overviewSkinKey===key)return overviewSkinCanvas
  if(!overviewSkinCanvas)overviewSkinCanvas=document.createElement('canvas')
  const ratio=land.height/max(1,land.width)
  overviewSkinCanvas.width=targetSize
  overviewSkinCanvas.height=isMapGL2?max(256,round(targetSize*ratio)):targetSize
  const g=overviewSkinCanvas.getContext('2d')
  g.imageSmoothingEnabled=true
  g.imageSmoothingQuality='high'
  g.clearRect(0,0,overviewSkinCanvas.width,overviewSkinCanvas.height)
  g.drawImage(land,0,0,overviewSkinCanvas.width,overviewSkinCanvas.height)
  overviewSkinKey=key
  return overviewSkinCanvas
 }
 if(topoSheet)return topoSheet
 const {cols,rows,step,offset,mesh,datum}=relief
 const out=document.createElement('canvas'),m=document.createElement('canvas')
 out.width=land.width;out.height=land.height;m.width=cols;m.height=rows
 const g=out.getContext('2d'),k=m.getContext('2d'),pixels=k.createImageData(cols,rows),ink=pixels.data
 let low=Infinity,high=-Infinity
 for(let i=0;i<mesh.length;i+=4)if(inside(campus.outline,mesh[i],mesh[i+1])){
  let h=mesh[i+2]+datum
  low=min(low,h);high=max(high,h)
 }
 low=Math.floor(low);high=Math.ceil(high)
 for(let i=0;i<mesh.length;i+=4){
  const f=clamp((mesh[i+2]+datum-low)*4/max(1,high-low),0,3.9999),t=Math.floor(f)
  for(let n=0;n<3;n++)ink[i+n]=topoColors[t][n]+(topoColors[t+1][n]-topoColors[t][n])*(f-t)
  ink[i+3]=255
 }
 k.putImageData(pixels,0,0)
 g.drawImage(land,0,0);g.scale(3,3);g.translate(land.offset,land.offset)
 function path(pts){g.beginPath();for(const [x,y] of pts)g.lineTo(x,y)}
 path(campus.outline);g.closePath();g.clip()
 g.globalAlpha=.75
 g.drawImage(m,-offset-step/2,-offset-step/2,cols*step,rows*step)
 g.globalAlpha=1
 const interval=ci===2?2:1
 contourLines(g,interval,.83,'#25493a9c')
 contourLines(g,interval*5,1.14,'#21402ba6')
 for(const pts of campus.water){
  path(pts);g.closePath()
  g.fillStyle='#78bcd3';g.fill();g.strokeStyle='#e5f4eb';g.lineWidth=1.08;g.stroke()
 }
 g.lineJoin=g.lineCap='round'
 for(const [width,...pts] of campus.roads){
  path(pts);g.lineWidth=max(1.16,width*.7);g.strokeStyle='#fffcf0ac';g.stroke()
 }
 $('heightLow').textContent=low+' m'
 $('heightHigh').textContent=high+' m'
 $('contourPitch').textContent='等高距约 '+interval+' m'
 const buffer=document.createElement('canvas')
 buffer.width=buffer.height=2048
 const context=buffer.getContext('2d')
 context.imageSmoothingQuality='high';context.drawImage(out,0,0,2048,2048)
 topoSheet=buffer
 return buffer
}
function updateTopoMarker(){
 if(!topoOn||!probe){probeMarker.hidden=true;return}
 let [x,y]=project(probe.x,probe.y)
 probeMarker.hidden=x<0||x>W||y<0||y>H
 probeMarker.style.transform='translate('+round(x)+'px,'+round(y)+'px)'
}
function markGround(e){
 const [x,y]=mapGroundPoint(...point(e))
 if(selected)leaveDetails()
 resetProbe()
 if(!inside(campus.outline,x,y)||campus.water.some(ps=>inside(ps,x,y))){paint();return}
 probe={x,y}
 $('hereStart').hidden=false
 $('topoStatus').textContent=altitudeLabel(x,y)
 updateTopoMarker()
 paint()
}
function toggleSurface(){
 topoOn=!topoOn;topoLegend.hidden=!topoOn
 setOn('topo',topoOn)
 $('topo').title=topoOn?'收起地形图（H）':'显示地形图（H）'
 resetProbe()
 if(gl)mapTexture();else prepareSoftLand()
 paint()
}
$('topo').onclick=toggleSurface
$('hereStart').onclick=()=>{
 if(probe)walk.enter(null,{point:[probe.x,probe.y],yaw:-angle*rad})
}

function mapLandscape(){
 let {strips}=relief
 let a=new Solid(Math.ceil(strips.length/4)*9+32768)
 for(let i=0;i<strips.length;i+=4){
  const shade=.2+.8*strips[i+3]
  a.push(strips[i],strips[i+1],strips[i+2],shade,shade,shade,0,0,-150)
 }
 const start=a.length/9
 const polygon=campus.outline
 function v(x,y,z,light){
  a.push(x,y,z,.67*light,.784*light,.683*light,0,0,-260)
 }
 for(let i=0;i<polygon.length;i++){
  let [x,y]=polygon[i],[u,w]=polygon[(i+1)%polygon.length]
  let dx=u-x,dy=w-y,len=hypot(dx,dy),div=Math.ceil(len/2),light=.955+.07*(dy-dx)/max(len,1)
  for(let j=0;j<div;j++){
   let x0=x+dx*j/div,y0=y+dy*j/div,x1=x+dx*(j+1)/div,y1=y+dy*(j+1)/div
   let z0=terrainZ(x0,y0)-.1,z1=terrainZ(x1,y1)-.1
   v(x0,y0,-.8,light*.93);v(x1,y1,-.8,light*.93);v(x1,y1,z1,light)
   v(x1,y1,z1,light);v(x0,y0,z0,light);v(x0,y0,-.8,light*.93)
  }
 }
 return {a:a.take(),start}
}
function upload(){
 if(!gl){prepareSoftLand();return}
 const landform=mapLandscape()
 mapSkin=landform.start;skinCount=landform.a.length/9-mapSkin
 bindMapVao(null)
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
 gl.bufferData(gl.ARRAY_BUFFER,geometry.byteLength+landform.a.byteLength,gl.DYNAMIC_DRAW)
 gl.bufferSubData(gl.ARRAY_BUFFER,0,geometry)
 gl.bufferSubData(gl.ARRAY_BUFFER,geometry.byteLength,landform.a)
 mapTexture()
 gl.uniform2f(gl.getUniformLocation(prog,'reliefExtent'),land.width/3,land.height/3)
 mapSun=sunTexture(gl,1,mapSun);gl.activeTexture(gl.TEXTURE0)
 gl.bindTexture(gl.TEXTURE_2D,mapSigns)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,siteSigns);gl.generateMipmap(gl.TEXTURE_2D)
}
function mapTexture(){
 const sheet=campusSkin()
 gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,mapGround)
 for(let param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE)
 const canMip=isMapGL2||((sheet.width&(sheet.width-1))===0&&(sheet.height&(sheet.height-1))===0)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,canMip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR)
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet)
 if(canMip){
  gl.generateMipmap(gl.TEXTURE_2D)
  const aniso=gl.getExtension('EXT_texture_filter_anisotropic')
  if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,min(8,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
 }
 gl.activeTexture(gl.TEXTURE0)
}
function mapFaces(transMat){
 flushMapBufferUploads()
 gl.uniform1f(mapScaleU,scale*dpi)
 bindMapBuffer(buffer)
 gl.drawArrays(gl.TRIANGLE_STRIP,geometry.length/9,mapSkin)
 if(ce>.00001)gl.drawArrays(gl.TRIANGLES,geometry.length/9+mapSkin,skinCount)
 gl.drawArrays(gl.TRIANGLES,0,(topoOn?facadeEnd:geometry.length)/9)
 let baseDc=3
 if(mapInteriorBuf&&mapInteriorCount>0&&!topoOn){
  bindMapBuffer(mapInteriorBuf)
  gl.drawArrays(gl.TRIANGLES,0,mapInteriorCount)
  bindMapBuffer(buffer)
  baseDc=4
 }
 if(!mapInstanced&&gl&&window.InstancedRenderer&&typeof physics!=='undefined'&&physics){
  mapInstanced=window.InstancedRenderer.createRenderer(gl,'map',physics.shapes)
 }
 if(mapInstanced&&physics&&transMat){
  const fd=physics.getFrameData()
  if(fd.totalInstances>0||fd.bakedVertCount>0||fd.particleCount>0||fd.fxVertCount>0||fd.fxAddVertCount>0||(fd.fallingChunks&&fd.fallingChunks.length>0)||(fd.customModels&&fd.customModels.length>0)){
   bindMapVao(null)
   const dc=mapInstanced.draw(fd,{
    trans:transMat,
    eyeX:cx+sa*ce*600,eyeY:cy+ca*ce*600,eyeZ:se*600,
    rightX:ca,rightY:-sa,rightZ:0,
    upX:-sa*se,upY:-ca*se,upZ:ce
   },false,false)
   physics.perf.drawCalls=baseDc+dc
   gl.useProgram(prog)
   bindMapBuffer(buffer)
  }else{
   physics.perf.drawCalls=baseDc
  }
 }
}

function project(x,y,z=0){return projectWorld(x,y,z+terrainZ(x,y))}
function projectWorld(x,y,z=0){return [ox+scale*((x-cx)*ca-(y-cy)*sa),oy+scale*(((x-cx)*sa+(y-cy)*ca)*se-z*ce)]}
function unproject(x,y,z=0){let dx=(x-ox)/scale,dy=((y-oy)/scale+z*ce)/se;return [cx+dx*ca+dy*sa,cy-dx*sa+dy*ca]}
function rotate(){ca=cos(angle*rad);sa=sin(angle*rad);ce=cos(elev*rad);se=sin(elev*rad)}
let lastMapCamKey='',_cachedOutlineKey=-1,_cachedOutlinePath=null
const _transMat=new Float32Array(16)
function getOutlinePath(){
 if(_cachedOutlineKey===ci&&_cachedOutlinePath)return _cachedOutlinePath
 const p=new Path2D()
 const pts=campus.outline
 if(pts.length){p.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)p.lineTo(pts[i][0],pts[i][1]);p.closePath()}
 _cachedOutlineKey=ci;_cachedOutlinePath=p
 return p
}
function draw(physicsOnly=false){
 rotate()
 let x=scale*ca,y=scale*sa,[u,v]=projectWorld(0,0)
 const camKey=`${cx.toFixed(2)},${cy.toFixed(2)},${scale.toFixed(3)},${angle.toFixed(2)},${elev.toFixed(2)},${selected?.id??-9},${hover?.id??-9},${W},${H}`
 const fastGlOnly=physicsOnly&&gl&&camKey===lastMapCamKey
 if(!fastGlOnly){
  lastMapCamKey=camKey
  const outlinePath=getOutlinePath()
  gc.setTransform(dpi,0,0,dpi,0,0);gc.clearRect(0,0,W,H)
  gc.save();gc.transform(x,y*se,-y,x*se,u,v)
  gc.lineJoin='round'
  let depth=clamp(ce*18/scale,0,16)
  if(window.CAMPUS_PERF&&window.CAMPUS_PERF.options.lowFx){
   gc.translate(0,depth*.45)
   gc.fillStyle='#b3cbbd';gc.fill(outlinePath)
  }else{
   // Soft grounded drop shadow + crisp 3-pass beveled plinth
   gc.save()
   gc.translate(9/max(.4,scale),depth+10/max(.4,scale))
   gc.fillStyle='rgba(46,84,93,0.16)';gc.fill(outlinePath)
   gc.restore()
   gc.translate(0,depth)
   gc.lineWidth=6
   gc.fillStyle='#99b8ad';gc.strokeStyle='#99b8ad';gc.stroke(outlinePath);gc.fill(outlinePath)
   gc.translate(0,-depth*.5)
   gc.fillStyle='#aec8bc';gc.strokeStyle='#aec8bc';gc.stroke(outlinePath);gc.fill(outlinePath)
   gc.translate(0,-depth*.5)
   gc.fillStyle='#c1d4c6';gc.strokeStyle='#c1d4c6';gc.stroke(outlinePath);gc.fill(outlinePath)
  }
  gc.restore()
 }
 if(gl){
 gl.viewport(0,0,worldCanvas.width,worldCanvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
 _transMat[0]=2*x/W;_transMat[1]=-2*y*se/H;_transMat[2]=-ce*sa/2500;_transMat[3]=0
 _transMat[4]=-2*y/W;_transMat[5]=-2*x*se/H;_transMat[6]=-ce*ca/2500;_transMat[7]=0
 _transMat[8]=0;_transMat[9]=2*ce*scale/H;_transMat[10]=-se/2500;_transMat[11]=0
 _transMat[12]=2*u/W-1;_transMat[13]=1-2*v/H;_transMat[14]=0;_transMat[15]=1
 gl.useProgram(prog)
 gl.uniformMatrix4fv(transU,false,_transMat)
 gl.uniform2f(focusU,selected?.id??-9,hover?.id??-9)
 if(mapViewU)gl.uniform3f(mapViewU,sa*ce,ca*ce,se)
 if(mapTimeU)gl.uniform1f(mapTimeU,performance.now()*.001)
 const lm=window.CAMPUS_LIGHTING.current
 if(mapKeyU)gl.uniform3f(mapKeyU,lm.keyTint[0],lm.keyTint[1],lm.keyTint[2])
 if(mapFillU)gl.uniform3f(mapFillU,lm.fillTint[0],lm.fillTint[1],lm.fillTint[2])
 if(mapNightU)gl.uniform1f(mapNightU,lm.night)
 const perfCfg=window.CAMPUS_PERF
 const zoomRatio=base>0?scale/base:1
 const inMapDemo=!!(typeof physics!=='undefined'&&physics&&physics.mapModeActive)
 const mapDetail=(perfCfg?perfCfg.detailUniform:1)*(zoomRatio<1.85||inMapDemo?0:1)
 if(mapShadowFastU)gl.uniform1f(mapShadowFastU,perfCfg?perfCfg.shadowFastUniform:0)
 if(mapPerfDetailU)gl.uniform1f(mapPerfDetailU,mapDetail)
 if(window.campusLodCtrl&&typeof places!=='undefined'&&places&&places.length){
  const nowLod=performance.now()
  const hasDmg=window.campusLodCtrl.hasPendingDamage()
  const lodGap=hasDmg?(inMapDemo&&physics&&physics.hasCataclysmFx?160:110):320
  if(!draw._lastLodAt||nowLod-draw._lastLodAt>=lodGap){
   draw._lastLodAt=nowLod
   window._inMapDraw=true
   try{
    window.campusLodCtrl.update(cx,cy,places,terrainZ,perfCfg?perfCfg.tier:'balanced',{overview:true,damagedOnly:true})
    if(window.campusLodCtrl.flushPendingPack)window.campusLodCtrl.flushPendingPack()
   }finally{
    window._inMapDraw=false
   }
  }
 }
 const dl=(physics&&physics.getDynamicLight)?physics.getDynamicLight():null
 if(mapDynPosU)gl.uniform4f(mapDynPosU,dl&&dl.intensity>.01?dl.x:0,dl&&dl.intensity>.01?dl.y:0,dl&&dl.intensity>.01?dl.z:0,dl&&dl.intensity>.01?dl.radius:1)
 if(mapDynColU)gl.uniform4f(mapDynColU,dl&&dl.intensity>.01?dl.r:0,dl&&dl.intensity>.01?dl.g:0,dl&&dl.intensity>.01?dl.b:0,dl&&dl.intensity>.01?dl.intensity:0)
 mapFaces(_transMat)
 }else drawSoft()
 if(!fastGlOnly){
  $('needle').style.transform='rotate('+angle+'deg)'
  showLabels();updateTopoMarker()
 }
}
// Software projection for browsers with WebGL disabled. Uses the same walls, roofs and openings.
let depthTiles,softPixels,softPaper
function drawSoft(){
 const ctx=fallback
 const f=min(dpi,1.12,Math.sqrt(1560000/(W*H))),w=round(W*f),h=round(H*f),n=w*h
 if(!softPaper||softPaper.width!==w||softPaper.height!==h){
 softPaper=document.createElement('canvas');softPaper.width=w;softPaper.height=h
 softPixels=softPaper.getContext('2d').createImageData(w,h)
 depthTiles=new Float32Array(n)
 }
 const im=softPixels.data,dep=depthTiles
 im.fill(0);dep.fill(-Infinity)
 softTerrain(w,h,new Uint32Array(im.buffer),dep,softLand,f)
 const k=scale*f,rx=ox*f-(cx*ca-cy*sa)*k,ry=oy*f-(cx*sa+cy*ca)*k*se
 function rasterSoft(v,limit){
 for(let i=0;i<limit;i+=27){
 let s=v[i]*sa+v[i+1]*ca,t=v[i+9]*sa+v[i+10]*ca,r=v[i+18]*sa+v[i+19]*ca
 let x=rx+(v[i]*ca-v[i+1]*sa)*k,y=ry+(s*se-v[i+2]*ce)*k
 let b=rx+(v[i+9]*ca-v[i+10]*sa)*k,c=ry+(t*se-v[i+11]*ce)*k
 let d=rx+(v[i+18]*ca-v[i+19]*sa)*k,e=ry+(r*se-v[i+20]*ce)*k
 let x1=max(0,Math.floor(min(x,b,d))),x2=min(w-1,Math.floor(max(x,b,d)))
 if(x2<x1)continue
 let y1=max(0,Math.floor(min(y,c,e))),y2=min(h-1,Math.floor(max(y,c,e)))
 if(y2<y1)continue
 let det=(b-x)*(e-y)-(d-x)*(c-y)
 if(abs(det)<.034)continue
 let heightOffset=(cx*sa+cy*ca)*ce
 let z=s*ce+v[i+2]*se-heightOffset,zz=t*ce+v[i+11]*se-z-heightOffset,zzz=r*ce+v[i+20]*se-z-heightOffset
 let a1=(e-y)/det,a2=(x-d)/det,b1=(y-c)/det,b2=(b-x)/det
 let type=Math.floor((v[i+8]+1.5)/256),owner=v[i+8]-type*256
 let heat=owner===(selected?.id??-9)?.11:owner===(hover?.id??-9)?.08:0
 let R=v[i+3]*255+heat*64,G=v[i+4]*255-heat*128,B=v[i+5]*255-heat*158
 let u=v[i+6],v0=v[i+7],du=v[i+15]-u,dv=v[i+16]-v0,eu=v[i+24]-u,ev=v[i+25]-v0
 if(u<0||v0<0||v[i+15]<0||v[i+16]<0)continue
 let windows=v0>0||dv>0||ev>0
 for(let j=y1;j<=y2;j++){
 let A=(x1+.5-x)*a1+(j+.5-y)*a2,C=(x1+.5-x)*b1+(j+.5-y)*b2
 for(let idx=j*w+x1,end=j*w+x2;idx<=end;idx++,A+=a1,C+=b1){
 if(A<-.00001||C<-.00001||A+C>1.00001)continue
 let height=z+A*zz+C*zzz
 if(height<dep[idx]-.00001)continue
 dep[idx]=height
 let pixel=idx*4,red=R,green=G,blue=B
 if(windows){
 let U=u+A*du+C*eu,V=v0+A*dv+C*ev,dx=abs(U-Math.floor(U)-.5),dy=abs(V-Math.floor(V)-.5)
 if(type===2||dx<.306&&dy<.31){
 let light=(V-Math.floor(V))*.22+(Math.floor(U*1.7+V*.1)%3)*.047
 if(type===2&&(dx>.47||dy>.47))light+=.4
 red=45+146*light;green=77+140*light;blue=93+141*light
 }
 }
 im[pixel]=red;im[pixel+1]=green;im[pixel+2]=blue;im[pixel+3]=255
 }
 }
 }
 }
 rasterSoft(geometry,topoOn?facadeEnd:geometry.length)
 softPaper.getContext('2d').putImageData(softPixels,0,0)
 ctx.setTransform(1,0,0,1,0,0)
 ctx.clearRect(0,0,worldCanvas.width,worldCanvas.height)
 ctx.drawImage(softPaper,0,0,worldCanvas.width,worldCanvas.height)
}

function pick(x,y){
 if(geometry){
 let [u,v]=unproject(x,y,140),hit=surfaceHit(u,v,140,-sa*ce,-ca*ce,-se,140/se+1,true)
 if(hit&&hitTerrain(u,v,140,-sa*ce,-ca*ce,-se,hit.d-.04)==null)return hit.p
 }

 let best=null,dist=-Infinity
 for(let p of places){
 if(!p.name&&(!p.z||['park','court','track','plaza','water'].includes(p.t)))continue
 if(typeof destruction!=='undefined'&&destruction&&destruction.isDestroyed(p))continue
 if(geometry&&p.crafted)continue
 if(p.t==='water'&&campus.water.length===1){if(inside(campus.water[0],...mapGroundPoint(x,y))&&dist<-2){best=p;dist=-2}continue}
 let [a,b]=p.z?unproject(x,y,p.z+p.ground):mapGroundPoint(x,y),A=p.r*rad,dx=a-p.x,dy=b-p.y,rx=dx*cos(A)+dy*sin(A),ry=-dx*sin(A)+dy*cos(A)
 let vx=sin(angle*rad+A)*ce/se,vy=cos(angle*rad+A)*ce/se
 let lo=0,hi=p.z,pad=p.t==='gate'?4:1.1
 for(let [c,d,h] of [[rx,vx,p.w/2+pad],[ry,vy,p.l/2+pad]]){
 if(abs(d)<.00001){if(abs(c)>h)lo=Infinity;continue}
 let j=(c-h)/d,k=(c+h)/d;lo=max(lo,min(j,k));hi=min(hi,max(j,k))
 }
 if(hi<lo)continue
 let rank=p.ground+p.z-lo+(p.t==='water'?-2:0);if(rank>dist){dist=rank;best=p}
 }
 if(!best&&campus.water.some(ps=>inside(ps,...mapGroundPoint(x,y)))){
 let [u,v]=mapGroundPoint(x,y);best=places.filter(p=>p.t==='water'&&p.name).sort((a,b)=>hypot(a.x-u,a.y-v)-hypot(b.x-u,b.y-v))[0]||null}
 return best
}
let domLabels=[],_labelLayout={mapTop:0,sideRight:0,sideTop:0,sideBottom:0,valid:false}
function syncLabelLayout(){
 const mapTop=wrap.offsetTop
 _labelLayout.mapTop=mapTop
 if(!small&&!side.hidden){
  _labelLayout.sideRight=side.offsetLeft+side.offsetWidth+5
  _labelLayout.sideTop=side.offsetTop-mapTop-5
  _labelLayout.sideBottom=side.offsetTop+side.offsetHeight-mapTop+4
 }else _labelLayout.sideRight=0
 _labelLayout.valid=true
}
function initLabels(){
 const root=$('labels');root.replaceChildren()
 domLabels=places.filter(p=>p.name).map(p=>{
 const el=document.createElement('button')
 el.className='label';el.style.setProperty('--color',groups[p.group].color)
 el.textContent=p.name;el.title=p.name;el.onclick=()=>focusPlace(p)
 root.append(el)
 return {p,el,vis:false,lx:NaN,ly:NaN,cls:'label'}
 })
 for(let o of domLabels){o.width=o.el.offsetWidth+8;o.el.hidden=true}
 syncLabelLayout()
}
function showLabels(){
 if(!_labelLayout.valid)syncLabelLayout()
 const accepted=[],ratio=scale/base,threshold=ratio<1.28?8:ratio<1.75?7:ratio<2.3?5:ratio<3.1?4:0
 if(!small&&!side.hidden&&_labelLayout.sideRight>0)accepted.push([0,_labelLayout.sideRight,_labelLayout.sideTop,_labelLayout.sideBottom])
 if(small)accepted.push([0,W,0,50])
 accepted.push([W-(small?58:94),W,0,small?429:456])
 const hasDest=typeof destruction!=='undefined'&&destruction
 const opts=[]
 for(let i=0;i<domLabels.length;i++){
  const o=domLabels[i],p=o.p
  const can=p===selected||p===hover||tags&&(category===-1?p.pri>=threshold:p.group===category)
  if(!can){
   if(o.vis){o.el.hidden=true;o.vis=false}
   continue
  }
  opts.push(o)
 }
 opts.sort((a,b)=>(b.p===selected?100:b.p===hover?80:b.p.pri)-(a.p===selected?100:a.p===hover?80:a.p.pri))
 for(let i=0;i<opts.length;i++){
 const o=opts[i],{p,el,width}=o,active=p===selected,hot=p===hover,ruined=!!(hasDest&&destruction.isDestroyed(p))
 let [x,y]=projectWorld(p.x,p.y,p.ground+(ruined?2.5:p.z+(p.name==='主教学楼'?10:2)));y-=plan?8:11
 x=round(x);y=round(y)
 let left=x-width/2,right=x+width/2,top=y-32,bottom=y+9
 let blocked=left<0||right>W||top<0||y>H-34
 if(!blocked&&!active&&!hot){
  for(let k=0;k<accepted.length;k++){
   const r=accepted[k]
   if(r[0]<right&&r[1]>left&&r[2]<bottom&&r[3]>top){blocked=true;break}
  }
 }
 if(blocked){
  if(o.vis){el.hidden=true;o.vis=false}
  continue
 }
 accepted.push([left,right,top,bottom])
 const cls='label'+(active?' current':hot?' warm':'')+(ruined?' ruined':'')
 if(!o.vis){el.hidden=false;o.vis=true}
 if(o.cls!==cls){el.className=cls;o.cls=cls}
 if(o.lx!==x||o.ly!==y){el.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-100%)';o.lx=x;o.ly=y}
 }
}



