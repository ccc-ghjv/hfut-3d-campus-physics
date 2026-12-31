'use strict';
const icons={
 search:'M20 20l-4.7-4.7M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
 close:'M6 6l12 12M18 6 6 18',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2c-2 1.5-2 1.5-2 3M12 17v.1',
 full:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',fold:'M13 6l-6 6 6 6m5-12v12',list:'M8 6h13M8 12h13M8 18h13M3 6h.4M3 12h.4M3 18h.4',
 plus:'M12 5v14M5 12h14',minus:'M5 12h14',home:'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 rotate:'M17 16c3-1 5-2.4 5-4 0-3-4.5-5.5-10-5.5S2 9 2 12s4.5 5.5 10 5.5m-3.3-3.4 3.3 3.4L9 21M12 3v8',
 tag:'M3 4h9l9 9-8 8-10-10zM9 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 move:'M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
 next:'M9 6l6 6-6 6',prev:'M15 6l-6 6 6 6',teach:'M2 9 12 4 22 9 12 14zM6 11v6q6 4 12 0v-6m4-2v7',lab:'M9 3h6M10 3v6l-6 9q-1 3 2 3h12q3 0 2-3l-6-9V3M7 14h10m-6 3h.3',
 lib:'M12 6q-5-3-10-1v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',food:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18m12 0V3q-5 3-4 11h4',dorm:'M3 19V5m0 10h18v5m0-5v-4a2 2 0 0 0-2-2h-7v6M9 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 sport:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M5 5l14 14M5 19 19 5M2 11a10 10 0 0 1 11 11M11 2a10 10 0 0 0 11 11',gate:'M2 6h20v3H2zM5 9v12m3-12v12m8-12v12m3-12v12M3 21h7m4 0h7M7 3h10',park:'M4 20q-2-9 5-12c4-2 8-1 12-5 1 10-3 18-14 15M3 22l11-11',hall:'M2 8 12 3 22 8H2m3 3v7m5-7v7m4-7v7m5-7v7M2 21h20',
 clinic:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',water:'M2 8q3-4 6 0t6 0 7 0M2 13q3-4 6 0t6 0 7 0M2 18q3-4 6 0t6 0 7 0',pin:'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
}
function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function icon(k){return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'}
for(let n of document.querySelectorAll('[data-icon]'))n.insertAdjacentHTML('afterbegin',icon(n.dataset.icon))
const groups=[
 ['教学科研','teach lab','#3f71bd'],['图书馆','lib','#8361af'],['食堂','food','#d08029'],['宿舍','dorm home','#bb5a48'],
 ['运动场馆','sport court track','#20947b'],['校园景观','park water plaza','#3697af'],['校门','gate','#677486'],['综合服务','hall clinic','#b24f76']
].map(([name,t,color])=>({name,types:t.split(' '),color}))
const kinds={teach:'教学楼',lab:'科研实验',hall:'综合服务',food:'餐饮',sport:'运动场馆',track:'运动场',court:'球场',dorm:'住宿',park:'校园景观',gate:'校门',water:'水景',lib:'图书馆',clinic:'医疗服务',plaza:'广场'}
const list=$('list'),side=$('side'),q=$('query'),info=$('info')
let anim=0,spinning=false,stamp=0,dirty=false
function button(host,content,fn,cls=''){let n=document.createElement('button');n.className=cls;n.innerHTML=content;n.onclick=fn;host.append(n);return n}

const officialViews='https://news.hfut.edu.cn/info/1011/74306.htm'
for(let d of campuses)if(!d.sources.some(s=>s[1]===officialViews))d.sources.push(['校园十景 · 地标建筑与景观沿革',officialViews])
campuses[0].sources.push(['国际处 · 主教学楼正立面','https://international.hfut.edu.cn/en/info/1051/1073.htm'],['教育基金会 · 主教学楼与校门','https://jjh.hfut.edu.cn/2022/0211/c13269a270667/page.htm'])
campuses[1].sources.push(['校区管委会 · 图书馆、建艺馆和东风广场实景','https://fchzhb.hfut.edu.cn/2200/'],['合工大新闻网 · 翡翠科教楼建筑组成','https://news.hfut.edu.cn/info/1011/13769.htm'])
campuses[2].sources.push(['宣城校区 · 图书馆水岸立面','https://xc.hfut.edu.cn/87/ee/c1983a34798/page.htm'],['国际教育学院 · 图书馆实景','https://iec.hfut.edu.cn/2023/0506/c11675a291862/page.htm'])
for(let p of campuses[2].places)if(p[0]==='图书馆'){p[6]=43.4;p[9]='景明湖畔的图书馆围绕内院层层升高，错落的竖向窗格仿佛书架上的书脊。它和湖面的倒影一同组成校园十景中的“湖韵书苑”。'}
for(let p of campuses[1].places)if(p[0]==='图书馆'){p[9]='图书馆沿励人湖西岸展开，塔楼面向水面。沿白鹭桥向东，可以步行到教学楼群。';p[10]+=' 白鹭桥'}
for(let p of campuses[3].places)if(p[0]==='娘娘池'){p[9]='水杉和雪松掩映着池边的六角亭。小拱桥通向水中小岛，曾是师生晨读、休憩的地方。';p[10]+=' 六角亭 亭池印月 拱桥'}

// Architectural notes distinguish records of the actual site from illustrative model details.
const buildingRefs={
 museumAerial:['学校新闻网 · 校史馆内院航拍与改造设计','https://news.hfut.edu.cn/info/1011/42160.htm'],
 museum:['校方图文 · 印刷厂旧址的改造','https://xyh.univs.cn/a/xyh_xyh_hfgydx/230526/1841101.shtml'],
 main:['学校新闻网 · 主教学楼保护沿革','https://news.hfut.edu.cn/info/1011/16297.htm'],
 mainGate:['教育基金会 · 屯溪路校门与主楼中轴线','https://jjh.hfut.edu.cn/2022/0211/c13269a270667/page.htm'],
 jade:['翡翠湖校区综合管理办公室 · 校园建筑与地标','https://fchzhb.hfut.edu.cn/2200/'],
 jadeNorth:['校区综合管理办公室 · 丹霞路北门实景','https://fchzhb.hfut.edu.cn/2018/1210/c2234a195050/page.htm'],
 jadeSouth:['外国语学院 · 南门入口照片及位置','https://wgyxy.hfut.edu.cn/_t540/2023/0419/c13311a291147/page.htm'],
 jadeSports:['学校新闻网 · 体育馆与运动场实景','https://news.hfut.edu.cn/info/1011/15075.htm'],
 jadeStands:['学校新闻网 · 翡翠湖校区西操场与看台','https://news.hfut.edu.cn/info/1012/50701.htm'],
 jadeAerial:['校总务部 · 励人湖周边改造与航拍','https://zwb.hfut.edu.cn/info/1029/4435.htm'],
 jadeMap:['校保卫部 · 翡翠湖校区交通图','https://bwzx.hfut.edu.cn/info/1003/3431.htm'],
 towers:['校新闻网 · 翡翠科教楼工程','https://news.hfut.edu.cn/info/1011/13769.htm'],
 twinPhotos:['总务部 · 翡翠科教楼竣工验收及实景照片','https://zwb.hfut.edu.cn/info/1028/2215.htm'],
 bookSite:['宣城校区 · 图书馆临湖实景','https://xc.hfut.edu.cn/_upload/article/images/e3/c5/c149c3ed4cb1ae3f27b65d6c4dfd/54830ba2-6bfc-45b6-9089-b820e51dea74.jpg'],
 bank:['宣城校区 · 景明湖畔图书馆与亲水步道','https://xc.hfut.edu.cn/87/ee/c1983a34798/page.htm'],
 college:['活在肥宣 · 学堂航拍与布局','https://survive-hfut.cc/campus/xc/colleges'],
 xinan:['宣城校区 · 新安学堂建筑实景与设计理念','https://xc.hfut.edu.cn/a4/a2/c1954a42146/page.htm'],
 campus:['学校新闻网 · 校园十景','https://news.hfut.edu.cn/info/1011/74306.htm'],
 original:['材料学院 · 六安路旧址走访','https://mse.hfut.edu.cn/info/1066/6906.htm'],
 map:['合肥工业大学 · 校园地图（六安路校区）','https://www.hfut.edu.cn/xydt.htm'],
 xu:['宣城校区 · 校园风光','https://xc.hfut.edu.cn/87/ee/c1983a34798/page.htm'],
 atlas:['合肥工业大学 · 校园平面图','https://www.hfut.edu.cn/xydt.htm']
}
const architecturalNotes=[
 {0:['中部七层，两翼六层。从屯溪路北门沿中轴线走来，可以看到红砖立面、石柱门廊和屋顶的红色校名。沿主楼两侧的低廊可到东、西教学楼。南侧入口细节为示意。','main','mainGate'],
 11:['北门正对主教学楼。四根浅色石柱之间是铁门，从校外望向主楼，右侧内柱上可见竖排校名。石狮、门扇和墙面参考校园十景照片简化绘制。','campus','mainGate'],
 1:['水边的曲廊用白柱支起红瓦屋面，转角连着临水平台。廊桥外形和荷叶参考校方航拍照片，位置、长度和上岸坡道按地图空间示意安排。','campus'],
 4:['校史馆由老印刷厂的九栋厂房改建。西入口的天窗下立着红砖景墙，左侧是圆柱和金属格栅，右侧是实墙。沿景墙右边的钢柱回廊向东走，可以看到树院和水院。环形院墙、格栅、树木与水池的位置和尺寸参照航拍图示意。','museumAerial','campus','museum'],
 8:['礼堂得名于旁边的斛兵塘。模型以浅色墙面和坡屋顶表现礼堂，入口朝向、门廊和高窗为示意。','campus'],
 23:['工会俱乐部建于1958年，红墙边的玉兰构成了校园十景中的“红墙玉兰”。墙身颜色参考校方照片，门窗和屋顶为示意。','campus'],
 14:['西教学楼与主楼之间是低矮的连廊。模型保留了廊下供人穿行的空间。','main'],
 15:['从主楼向东走，短廊把东教学楼和主楼连在一起。廊柱间距按比例示意。','main']},
 {5:['白鹭桥横跨励人湖。站在桥面朝南看，可以看到弧形的阅览区和圆塔。图书馆前另有一条跨水小径。两处桥面的高度和栏杆细节为示意。','jade','jadeMap','jadeAerial'],
 6:['学校利用原有低洼地形汇水成湖。沿东侧步道行走，可以看到缓坡、湖岸和垂柳。地形根据公开高程栅格和校方平面图近似还原。','campus','jade'],
 7:['东风广场在励人湖北端。沿弧形台阶走下去，穿过白色膜顶下的看台，可从圆形舞台望向湖面。北侧步道两旁的“工业报国”绿篱、红色看台和帆面参考校园十景航拍，尺寸为示意。','campus'],
 22:['翡翠科教楼主楼地上 19 层，由东、西两组主楼和副楼组成。从北侧广场向南走，可以穿过两塔之间的架空连廊。楼顶的矩形开口和入口柱廊参考竣工照片，连廊尺寸为示意。','twinPhotos','towers'],
 23:['主楼地上 19 层，浅色石材和深色横窗交替排列。沿门前高柱走到两塔之间，抬头可以看到高低错开的连接段。立面参考竣工照片，连廊和副楼的尺寸为示意。','twinPhotos','towers'],
 9:['从白鹭桥望向西南，弧形阅览区沿湖展开。走到图书馆前的小桥，可以看到圆塔下部的弧形玻璃和上部向外挑出的方窗。南侧入口宽檐下有台阶，门窗和平台尺寸根据校方照片估算。','jade','jadeAerial','jadeMap'],
 18:['灰白色外墙和高窄的竖窗围成内院。南翼底层有一条通往院内的通道。','jade'],
 0:['从丹霞路望向校内，中央是刻有金色校名的深红色石墙，两端接着浅色矮墙。沿两侧的通道走进校园，可以看到红色环形雕塑。门房、植被和雕塑的形状与间距为示意。','jadeNorth','jade'],
 2:['门楼两端是石材墙体和深色玻璃窗，屋檐下伸出一排横梁。红色校名在门洞上方，沿中间的通道可穿过门楼。背立面和通行设施为示意。','jadeSouth','jadeMap'],
 35:['体育馆位于两片运动场之间。远处可以看到像摊开的书页一样起伏的蓝色屋面。模型表现了屋顶的双弧线、檐下钢构和高窗。入口位置、窗格和台阶的尺寸为示意。','jade','jadeSports'],
 38:['西操场西侧的看台朝向跑道。走到座椅之间的浅色台阶，可以上到顶端俯瞰运动场。看台形状参考校方活动照片，座椅、楼层和顶棚支架按场地大小简化。','jadeStands','jade']},
 {3:['从图书馆对岸可以看到伸向水面的折线栈桥。模型按公开风光照片补充了木桥、护栏和转角平台，位置和长度为示意。','bank'],
 5:['沿西侧步道可以穿过几段起伏的林地。模型按公开高程栅格估算山坡，整条步道的最高点与最低点相差约 18 米。点击顶部海拔，可查看前方的高低变化。','atlas'],
 0:['门楼中央是四柱石牌坊。两侧厚实的白色矩形门框向里逐层收进。石雕花纹按外观简化。','xu'],
 19:['俯瞰是一个“日”字，两座院落由中间的连廊隔开。主入口有宽台阶，侧墙可见格栅。','college'],
 24:['新安学堂围合出四座庭院。沿西侧向入口走，可以看到起伏的深色檐口、白色立柱和竖向格栅。底层廊道可穿行，室外楼梯为外观模型。','xinan'],
 7:['在景明湖栈桥上朝东北看，图书馆的玻璃基座上立着细密的白色竖向构件。主楼屋檐向右降低，顶层却反向升起，右端的深色方窗挑向湖面。临湖立面和木栈桥参考校区实景照片，尺寸与背面细节为示意。','bookSite','xu']},
 {0:['参照原安徽工学院旧址记录和北区旧图。楼体位置沿用旧图，外廊、楼梯间和窗格为推定复原。','original'],
 10:['原图书馆位于娘娘池东侧。位置和朝向参考旧图，入口、屋面和开窗为推定复原。','map'],
 31:['娘娘池畔的六角亭是“亭池印月”的一部分。橙色瓦顶、浅色立柱和白色石栏参考校园十景照片绘制。亭内坐凳、桥洞尺度及桥下水道为示意。','campus']}]
function buildingNote(p){
 let note=architecturalNotes[p.i][p.id]
 if(note)return note
 if(p.i===3&&p.z>1)return ['按北区旧图展示当时的用途。砖墙与楼体组合参考旧址资料，具体立面、屋顶和楼层为示意。','original']
 if(p.i===1&&(p.t==='teach'||p.t==='dorm'))return ['这一带的建筑采用灰蓝色坡屋面。各栋的阳台、门窗和楼层按同组建筑的特点简化绘制。','jade']
 if(p.z>1&&p.t!=='gate')return ['位置参考校区平面图，立面和楼层按同类建筑示意。','atlas']
}
function insertDesign(host,p){
 let note=buildingNote(p)
 if(!note)return
 let details=document.createElement('details');details.className='architectureNote'
 let summary=document.createElement('summary')
 summary.textContent='建筑特点与参考资料'
 let txt=document.createElement('p');txt.textContent=note[0]
 details.append(summary,txt)
 for(const ref of note.slice(1)){
  let a=document.createElement('a'),[caption,href]=buildingRefs[ref]
  a.textContent=caption+' ↗';a.href=href;a.target='_blank';a.rel='noreferrer noopener'
  a.style.display='block';details.append(a)
 }
 host.appendChild(details)
}
for(let [k,keys] of [['0',['museumAerial','museum']],['1',['jade','twinPhotos']],['2',['college','xu','bookSite']],['3',['original','map']]]){
 for(let key of keys)if(!campuses[k].sources.some(e=>e[1]===buildingRefs[key][1]))campuses[k].sources.push(buildingRefs[key])
}
for(let p of campuses[0].places)if(p[0]==='东教学楼'||p[0]==='西教学楼')p[6]=21
for(let p of campuses[1].places)if(p[0]==='图书馆')p[10]+=' 圆塔 阅览室 图书馆南门 玻璃塔'
// Keep the plan, radar and footprint masks together. The towers' proportions
// come from the completion views. There is no published dimensioned elevation.
const twinAxis=590.25
// The old plan generalises the narrow channel by the hexagonal pavilion.
// Keep the two basins and the west footpath, opening the east channel below
// the bridge as it appears in the school's "亭池印月" photograph.
{
 const pond=campuses[3],bank=pond.water[0]
 const a=bank.findIndex(([x,y])=>x===604&&y===161),b=bank.findIndex(([x,y])=>x===574&&y===173)
 if(a>=0&&b>a)bank.splice(a,b-a,[604,161],[603.3,166],[603.2,171.6],[604,175.1],[601.7,177.6],[597.3,182.4],[594,186],[590.5,185.5],[588.6,181.5],[582,178.4],[579.6,172.2],[576.9,172])
 const path=pond.roads.find(v=>v[1][0]===564&&v[1][1]===217)
 if(path)path.splice(5,path.length-5,[580,183.5],[583,179.3],[586,178])
 pond.roads.push([3.2,[604.4,171.88],[611.4,169.85]])
}
campuses[0].places[11].splice(4,3,82,4.9,5.62)
campuses[0].places[11][10]+=' 北门中轴线 主楼北广场'
campuses[0].places[1][10]+=' 斛兵塘水廊 荷花 曲廊 水榭'
campuses[0].places[4][10]+=' 钢柱回廊 校史馆内院 树院 水院 印刷厂旧址'
campuses[1].places[7].splice(2,4,457.5,298.6,48.5,38.8)
campuses[1].places[7][10]+=' 下沉式广场 风帆广场 看台 工业报国绿篱'
campuses[1].places[0].splice(4,3,51.6,7.3,3.45)
campuses[1].places[0][10]+=' 丹霞路 校名石 北门 红色雕塑'
campuses[1].places[2].splice(4,3,48.3,9.4,12.02)
campuses[1].places[2][10]+=' 南大门 锦绣大道'
campuses[1].places[35][10]+=' 双拱屋顶'
campuses[1].places[38][6]=17.5
campuses[1].places[38][10]+=' 西操场看台 主席台 观众席'
for(let key of ['jadeNorth','jadeSouth','jadeSports','jadeStands'])if(!campuses[1].sources.some(item=>item[1]===buildingRefs[key][1]))campuses[1].sources.push(buildingRefs[key])
for(const s of [-1,1]){
 const id=s<0?22:23,p=campuses[1].places[id]
 p.splice(2,5,twinAxis+s*37.5,308,44.4,31.2,76)
 p[10]+=' 双塔 架空连廊 科教楼连廊'
 const annex=campuses[1].places[id+2],letter=s<0?'C':'D',side=s<0?'西':'东'
 annex.splice(2,5,twinAxis+s*34,335.8,35.6,25.8,22.4)
 annex[0]='翡翠科教楼'+letter+'座'
 annex[8]=5
 annex[9]='翡翠科教楼'+side+'附楼，位于楼群'+side+'南侧。'
 annex[10]='翡翠科教楼'+letter+'栋 双子楼'+letter+'座 双塔'+letter+'座 翡翠科教楼'+side+'附楼 科教楼'+side+'副楼 '+side+'南副楼 '+side+'南附楼 科教楼附楼 科教楼副楼'
 const record=campuses[1].chronicle.items.find(item=>item[0].includes(p[0]))
 if(record&&!record[0].includes(annex[0]))record[0].push(annex[0])
 architecturalNotes[1][id+2]=['南侧副楼的横向窗带与连廊相接。'+(s<0?'C 座的层数未核实，窗带按相邻 D 座示意。':'D 座参考校方消防演练记录表现 1–6 层，层高为示意。'),'jadeMap','twinPhotos']
}
campuses[1].places[26].splice(2,5,twinAxis,308,31.2,13,14.4)
for(let p of campuses[2].places){
 if(p[0]==='景明湖')p[10]+=' 栈桥 亲水步道'
 if(p[0]==='后山')p[10]+=' 上坡 下坡 山路 山坡'
}

const elevationSources=[
 ['Mapzen Terrain Tiles · 地形高程（2026 年 12 月 22 日获取）','https://registry.opendata.aws/terrain-tiles/'],
 ['高程数据来源及署名','https://github.com/tilezen/joerd/blob/master/docs/attribution.md'],
 ['© OpenStreetMap contributors · 地理参照（ODbL）','https://www.openstreetmap.org/copyright'],
 ['校方 · 翡翠湖生态谷与校园十景','https://news.hfut.edu.cn/info/1011/74306.htm']
]
for(let c of campuses)for(let item of elevationSources)if(!c.sources.some(r=>r[1]===item[1]))c.sources.push(item)
function appendTerrainSources(host){
 const line=storyElement(host,'div','altSources')
 for(let [label,url] of elevationSources.slice(0,3)){
  const a=storyElement(line,'a','',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer'
 }
}

const db=campuses.map((d,i)=>d.places.map(([name,t,x,y,w,l,z,r=0,pri=0,desc='',alt=''],id)=>({name,t,x,y,w,l,z,r,pri,desc,alt,id,i,group:groups.findIndex(g=>g.types.includes(t))})))
const named=db.flat().filter(p=>p.name)
const tabs=campuses.map((d,i)=>button($('nav'),d.name,()=>loadCampus(i)))
const filters=groups.map((g,i)=>button($('groups'),'<span class="iconbox" style="--color:'+g.color+'">'+icon(g.types[0])+'</span>'+g.name,()=>{category=i===category?-1:i;expanded=category!==-1;tags=true;setOn('tags',true);content();if(small)side.classList.remove('opened');resetCamera()},'filter'))
function setOn(id,on){let b=typeof id==='string'?$(id):id;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))}
function measure(){
 W=wrap.clientWidth;H=wrap.clientHeight;small=innerWidth<=800
 const perf=window.CAMPUS_PERF
 if(perf){
  const p=perf.preset
  dpi=perf.computeRenderDpr(W,H,window.devicePixelRatio||1,p.mapMaxDpr,p.mapMaxPx,1.0)
 }else{
  dpi=min(1.25,max(1.0,window.devicePixelRatio||1))
 }
 for(let c of [ground,worldCanvas]){let w=round(W*dpi),h=round(H*dpi);if(c.width!==w||c.height!==h){c.width=w;c.height=h}}
 let l=small?5:collapsed?28:side.offsetWidth+44,r=small?38:100
 ox=(W+l-r)/2;oy=small?(selected?H*.285:H*.53):H*.495
 if(typeof syncLabelLayout==='function')syncLabelLayout()
 return [W-l-r,H-(small?112:76)]
}
const defaultAngles=[-19,-12,-14,-7],defaultElev=[40,44,46,53]
function fit(){
 let [width,height]=measure()
 rotate()
 let pts=campus.outline.map(([x,y])=>[x*ca-y*sa,(x*sa+y*ca)*se])
 let u=pts.map(p=>p[0]),v=pts.map(p=>p[1])
 let tx=(max(...u)+min(...u))/2,ty=(max(...v)+min(...v))/2/se
 base=min(width/(max(...u)-min(...u)+40),height/(max(...v)-min(...v)+43))
 return [tx*ca+ty*sa,ty*ca-tx*sa,base]
}
let camGlideAnim=0,zoomAnim=0,zoomGoal=0,zoomPt=[0,0],velCx=0,velCy=0,velAng=0,velElev=0,lastDragT=0
function stop(){
 cancelAnimationFrame(anim);anim=0
 cancelAnimationFrame(camGlideAnim);camGlideAnim=0
 cancelAnimationFrame(zoomAnim);zoomAnim=0;zoomGoal=0
 velCx=velCy=velAng=velElev=0
 if(spinning){spinning=false;setOn('spin',false);$('spin').title='环绕浏览'}
}
let dirtyFull=false
function paint(physicsOnly=false){
 if(physicsOnly&&!dirty){draw(true);return}
 if(!physicsOnly)dirtyFull=true
 if(dirty)return
 dirty=true
 requestAnimationFrame(()=>{const full=dirtyFull;dirty=false;dirtyFull=false;draw(!full)})
}
function tween(a,b,c,d=angle,e=elev,time=460){
 stop()
 let start=performance.now(),from=[cx,cy,scale,angle,elev],deltas=[a-cx,b-cy,c-scale,((d-angle)%360+540)%360-180,e-elev]
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)time=0
 function loop(now){let t=time?clamp((now-start)/time,0,1):1,inv=1-t,t2=1-inv*inv*inv*inv
 ;[cx,cy,scale,angle,elev]=from.map((v,i)=>v+deltas[i]*t2)
 draw();if(t<1)anim=requestAnimationFrame(loop);else anim=0}
 anim=requestAnimationFrame(loop)
}
function resetCamera(){
 stop();angle=plan?0:small&&H>W?[-4,-13,14,82][ci]:defaultAngles[ci];elev=plan?90:small&&H>W?65:defaultElev[ci]
 ;[cx,cy,scale]=fit();draw()
}
function loadCampus(i){
 stop();ci=i;campusLoadSeq++;campus=campuses[ci];places=db[i];selected=hover=null;category=-1;expanded=false;collapsed=false
 side.hidden=false;$('expand').hidden=true;side.className='card';q.value='';q.blur()
 tabs.forEach((el,j)=>setOn(el,i===j))
 $('address').textContent=campus.address;$('name').textContent=campus.name
 $('notice').textContent=ci===3?'历史平面图 · 原用途示意':'校园示意图 · 非实测'
 topoSheet=null;if(typeof overviewSkinKey!=='undefined')overviewSkinKey='';lastMapCamKey='';resetProbe();if(window.campusLodCtrl)window.campusLodCtrl.resetCampus(campusLoadSeq);if(typeof syncMapInteriors==='function')syncMapInteriors(null);seed=234+i;makeGround();makeMesh();upload();if(physics)physics.initCampus();initLabels();content();resetCamera()
}
function glyph(p){let k=icons[p.t]?p.t:groups[p.group].types[0];return '<span class="iconbox" style="--color:'+escapeHtml(groups[p.group].color)+'">'+icon(k)+'</span>'}
function row(host,p,label){return button(host,glyph(p)+'<span>'+escapeHtml(p.name)+'</span><small>'+escapeHtml(label)+'</small>'+icon('next'),()=>focusPlace(p),'row')}
const coords=['北','东北','东','东南','南','西南','西','西北']
function bearing(a,b){return coords[(round(Math.atan2(b.x-a.x,a.y-b.y)*4/pi)+8)%8]}
function near(p){return places.filter(b=>b!==p&&b.name).sort((a,b)=>hypot(p.x-a.x,p.y-a.y)-hypot(p.x-b.x,p.y-b.y))}
// Use the same facade orientation in the map, search and history index.
const mapViews=[
 {0:[422,134,234,50,41,-9,33],2:[365,481,105,59,27,-22,33],4:[511,731,99,51,10,-38,40],8:[535,796,36,63,18,-29,31],14:[248,106,20,78,21,-63,34],23:[353,614,42,51,15,146,29],15:[588,106,21,78,21,65,34]},
 {7:[457.5,296,57,46,14.8,-23,31],9:[352,576,104,90,41,117,27],18:[318,426,51,69,24,24,40],22:[590.25,313,123,65,78,-162,21],23:[590.25,313,123,65,78,162,21],35:[759,81,88,43,19,-15,22]},
 {0:[590,549,56,14,15,29,17],7:[510,441,61,61,43,-29,24],12:[505,565,49,33,21,-138,31],19:[507,354,40,83,21,-2,49],24:[581,342,53,96,24,-39,40]},
 {0:[696,122,135,42,22,-13,33],10:[651,188,48,37,16,-22,31],31:[586,166,47,63,9,26,44]}]
function featureView(p){
 let frame=ci===0&&p.id===11?[422,59,80,39,11,171,23]:mapViews[ci][p.id]
 if(ci===1&&p.id===0)frame=[592.5,46.64,53,42,9,166,22]
 if(ci===1&&p.id===2)frame=[582,768,51,12,13,32,17]
 if(ci===1&&p.id===38)frame=[632.9,120,28,102,20,76,29]
 if(!frame)return false
 let [x,y,w,l,h,a,e]=frame
 if(plan){a=angle;e=90}
 let s0=sin((a+p.r)*rad),c0=cos((a+p.r)*rad)
 let u=abs(w*c0)+abs(l*s0),v=(abs(w*s0)+abs(l*c0))*sin(e*rad)+h*cos(e*rad)
 let margin=small?W-84:W-side.offsetWidth-212
 let zoom=min(15,max(base*1.3,min(margin/(u*1.14),(small?H*.36:H*.67)/(v+5))))
 let f=(h*.47+p.ground)/Math.tan(e*rad)
 tween(x-f*sin(a*rad),y-f*cos(a*rad),zoom,a,e,555)
 return true
}

function focusPlace(p){
 if($("dlg").open)$("dlg").close()
 if(p.i!==ci)loadCampus(p.i)
 resetProbe();stop();hover=null;selected=p;side.hidden=false;collapsed=false;$('expand').hidden=true;side.classList.add('opened');q.blur();q.value='';measure();content()
 if(featureView(p))return
 const t=plan?90:clamp(elev,32,54)
 let s=min(small?4.2:7.8,max(base*1.5,min((small?W-67:W-side.offsetWidth-153)/(max(p.w,p.l)+55),(small?H*.41:H*.72)/(max(p.w,p.l)*.6+p.z+28))))
 let f=(p.z*.38+p.ground)/Math.tan(t*rad)
 tween(p.x-f*sin(angle*rad),p.y-f*cos(angle*rad),s,angle,t)
}
function normal(s){return s.toLowerCase().normalize('NFKC').replace(/\s|第|号|栋|校区|学生/g,'').replace(/宿舍/g,'公寓').replace(/餐厅/g,'食堂').replace(/十一|十二|十|[一二三四五六七八九]/g,s=>String(['零','一','二','三','四','五','六','七','八','九','十','十一','十二'].indexOf(s)))}
function findMatches(str){
 let bits=str.trim().split(/\s+/).map(normal),key=normal(str)
 let hits=[]
 for(let p of named){
 let own=normal(p.name),data=normal(campuses[p.i].name+' '+p.name+' '+p.alt+' '+groups[p.group].name+' '+kinds[p.t])
 if(p.i===0&&p.id===17)data+=' 风雨看台 西操场看台 西操场风雨看台'
 let num=p.name.match(/\d+/)?.[0]
 if(p.t==='dorm'&&num&&/\d/.test(key)&&!key.includes(num)&&!num.includes(key.match(/\d+/)?.[0]))continue
 if(num&&p.t==='dorm')data+=' '+normal('公寓'+num)+' '+normal(num+'号宿舍楼')
 if(num)data+=' '+normal(num+(p.t==='dorm'?'公寓':p.t==='teach'?'教学楼':'实验楼'))
 let local=normal(campuses[p.i].name)
 if(!bits.every(b=>{let token=b.startsWith(local)?b.slice(local.length):b
 return data.includes(b)||(b.startsWith(local)&&data.includes(token))||(b.endsWith('楼')&&b.length>1&&data.includes(b.slice(0,-1)))}))continue
 let score=(own===key?400:own.startsWith(key)?160:own.includes(key)?85:0)+(p.i===ci?30:0)+(num&&num===key.match(/\d+/)?.[0]?85:0)+p.pri
 hits.push({p,score})
 }return hits.sort((a,b)=>b.score-a.score).map(t=>t.p)
}

function anonymousTitle(p){
 return ({home:'住宅楼',dorm:'住宿楼',lab:'科研配楼',teach:'教学配楼',hall:'综合配楼',food:'餐饮配楼',lib:'图书馆配楼',sport:'场馆配楼'})[p.t]||'校园配楼'
}
function storyOf(p){return campus.chronicle.items.find(a=>a[0].includes(p.name))}
const clockIcon='<svg viewBox="0 0 24 24"><path d="M3 5v5h5M3.5 10a9 9 0 1 1 1 7M12 7v5l3.5 2"/></svg>'
function panel(title){
 const d=$('dlg');d.classList.add('storyDlg');d.querySelector('h2').textContent=title
 const box=$('text');box.replaceChildren();return box
}
function reveal(){let d=$('dlg');d.showModal();d.scrollTop=0}
function storyElement(parent,type,cls,txt=''){
 const el=document.createElement(type);el.className=cls;el.textContent=txt;parent.append(el);return el
}
function showStory(p){
 const record=storyOf(p),a=campus.chronicle,events=record?record[2]:a.campus
 const root=storyElement(info,'section','story'),title=record?record[1]:'校区沿革'
 const bar=storyElement(root,'div','storyBar')
 const heading=storyElement(bar,'h3','storyHead',title)
 heading.insertAdjacentHTML('afterbegin',clockIcon)
 button(bar,'展开阅读'+icon('next'),()=>{
 const box=panel(p.name||anonymousTitle(p))
 storyElement(box,'p','storyLead',campus.name+'　·　'+title)
 box.append(root.querySelector('.entries').cloneNode(true))
 reveal()
 },'moreStory')
 const stream=storyElement(root,'div','entries')
 if(!record)storyElement(stream,'div','noArchive',(p.name?'暂未查到该地点的独立史料。':'暂无这座配楼的单独记录。')+'以下为'+campus.name+'的历史背景。')
 const list=storyElement(stream,'ol','storyLine')
 for(let [date,explain,key] of events){
 let [source,link]=a.sources[key],li=storyElement(list,'li','event'),head=storyElement(li,'div','stamp')
 storyElement(head,'b','year',date)
 let anchor=storyElement(head,'a','citation','出处 ↗')
 anchor.href=link;anchor.title=source;anchor.setAttribute('aria-label','查阅原文 '+source);anchor.target='_blank';anchor.rel='noopener noreferrer'
 storyElement(li,'div','eventText',explain)
 }
 if(!record){
 let nearby=near(p).find(b=>storyOf(b))
 if(nearby)button(root,icon('lib')+'附近的故事 · '+nearby.name+icon('next'),()=>focusPlace(nearby),'toStory')
 }
}
$('storyIndex').onclick=()=>{
 const box=panel('建筑故事')
 let entries=places.filter(p=>p.name&&storyOf(p)).sort((a,b)=>b.pri-a.pri)
 storyElement(box,'p','storyLead',campus.name+'　·　'+entries.length+' 个地点')
 for(let p of entries)row(box,p,storyOf(p)[1])
 reveal()
}


function content(){
 let term=q.value.trim(),detail=!!selected&&!term
 if(small&&term)side.classList.add('opened')
 side.classList.toggle('details',detail);side.classList.toggle('searching',!!term)
 $('camp').hidden=$('groups').hidden=detail||!!term
 $('history').hidden=ci!==3||detail||!!term
 $('bar').hidden=list.hidden=detail;info.hidden=!detail
 $('shortcut').hidden=!!term;$('clear').hidden=!term
 $('storyIndex').hidden=detail||!!term||category!==-1;list.replaceChildren();info.replaceChildren();list.scrollTop=info.scrollTop=0
 if(detail){
 let p=selected,g=groups[p.group],adj=near(p),displayName=p.name||anonymousTitle(p)
 button(info,icon('prev')+(small?'返回地图':'返回地点列表'),()=>leaveDetails(!small)).id='back'
 let locator='位于'+campus.name+'，在'+adj[0].name+'的'+bearing(adj[0],p)+'侧，附近还有'+adj[1].name+'。'
 let d=document.createElement('div')
 d.innerHTML='<h2>'+escapeHtml(displayName)+'</h2><div class="badge"><span class="dot" style="--color:'+escapeHtml(g.color)+'"></span>'+escapeHtml(kinds[p.t]||'住宅')+'　·　'+escapeHtml(campus.name)+(ci===3?'（旧图）':'')+'</div><p class="desc">'+escapeHtml(p.name?(p.desc||locator):'这座配楼在图中没有独立名称。')+'</p>'
 const heightTag=document.createElement('span');heightTag.className='modelAltitude';heightTag.textContent='海拔约 '+round(p.ground+relief.datum)+' m';d.querySelector('.badge')?.append(heightTag)
 info.append(d);insertDesign(info,p);button(info,icon("pin")+"从这里漫游",()=>walk.enter(p),"walkNear");showStory(p);button(info,icon('pin')+'居中查看',()=>focusPlace(p),'primary')
 info.insertAdjacentHTML('beforeend','<span class="near">附近地点</span>');for(let n of adj.slice(0,4))row(info,n,bearing(p,n)+'侧')
 return
 }
 filters.forEach((el,i)=>setOn(el,i===category))
 let arr=term?findMatches(term):places.filter(p=>p.name&&(category===-1||p.group===category)).sort((a,b)=>b.pri-a.pri)
 const all=$('all')
 if(term){
 $('subtitle').textContent='全部校区 · '+arr.length+' 个结果';all.innerHTML='退出搜索'+icon('close');all.onclick=clearSearch
 }else{
 $('subtitle').textContent=category!==-1?groups[category].name+' · '+arr.length:expanded?'全部地点 · '+arr.length:'推荐地标'
 all.innerHTML=expanded?'返回推荐'+icon('prev'):'全部 '+arr.length+icon('next')
 all.onclick=()=>{expanded=!expanded;category=-1;content();draw()}
 if(!expanded)arr=arr.slice(0,6)
 }
 for(let p of arr)row(list,p,term?campuses[p.i].name:kinds[p.t])
 if(!arr.length)list.innerHTML='<p class="empty">'+(term?'没有匹配的地点<br>试试“图书馆”或“东门”':'当前校区未收录此类地点')+'</p>'
}
function clearSearch(){q.value='';q.blur();if(small)side.classList.remove('opened');content();paint()}
function leaveDetails(open=false){
 selected=hover=null;side.classList.toggle('opened',open);q.value='';content();measure();draw()
}
function home(){resetProbe();stop();q.blur();leaveDetails();category=-1;expanded=false;content();resetCamera()}
function fold(v){if(small&&v)q.blur();collapsed=v&&!small;side.hidden=collapsed;$('expand').hidden=!collapsed;side.classList.toggle('opened',!v);measure();draw()}
$('fold').onclick=()=>fold(true);$('expand').onclick=$('listBtn').onclick=()=>fold(false)
q.oninput=()=>{side.classList.add('opened');content()}
q.onfocus=()=>{side.classList.add('opened');if(selected){selected=null;content();measure();paint()}}
q.onkeydown=e=>{
 if(e.isComposing)return
 if(e.key==='Escape'){clearSearch();side.classList.remove('opened');e.stopPropagation();return}
 if(e.key==='Enter'){(list.querySelector('.hot')||list.querySelector('.row'))?.click();return}
 if(!['ArrowDown','ArrowUp'].includes(e.key))return
 e.preventDefault();let opts=[...list.querySelectorAll('.row')],i=opts.indexOf(list.querySelector('.hot'));if(!opts.length)return
 opts[i]?.classList.remove('hot');let item=opts[(i+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length];item.classList.add('hot');item.scrollIntoView({block:'nearest'})
}
$('clear').onclick=clearSearch
function setMode(v){
 stop();if(plan===v)return
 plan=v;setOn('mode3',!plan);setOn('mode2',plan)
 if(!selected&&scale/base<1.16){resetCamera();return}
 let targetAngle=v?0:defaultAngles[ci],targetE=v?90:defaultElev[ci]
 tween(selected?.x??cx,selected?.y??cy,scale,targetAngle,targetE)
}
$('mode2').onclick=()=>setMode(true);$('mode3').onclick=()=>setMode(false)
$('tags').onclick=()=>{tags=!tags;setOn('tags',tags);draw()}
$('compass').onclick=()=>tween(cx,cy,scale,-campus.north,elev)
$('home').onclick=home
function zoom(f,x=ox,y=oy){
 stop();let [a,b]=mapGroundPoint(x,y),anchorHeight=terrainZ(a,b);scale=clamp(scale*f,base*.52,max(base*18,19));let [c,d]=unproject(x,y,anchorHeight);cx+=a-c;cy+=b-d;limit();paint()
}
function smoothZoom(f,x=ox,y=oy){
 cancelAnimationFrame(anim);anim=0
 cancelAnimationFrame(camGlideAnim);camGlideAnim=0
 if(spinning){spinning=false;setOn('spin',false);$('spin').title='环绕浏览'}
 const minS=base*.52,maxS=max(base*18,19)
 zoomGoal=clamp((zoomAnim&&zoomGoal?zoomGoal:scale)*f,minS,maxS)
 zoomPt=[x,y]
 if(zoomAnim)return
 let prev=performance.now()
 function step(now){
  const dt=min(.05,max(.001,(now-prev)/1000));prev=now
  const alpha=1-Math.exp(-15*dt)
  const nextScale=scale+(zoomGoal-scale)*alpha
  const done=abs(zoomGoal-nextScale)<max(.0008,scale*.0012)
  const finalScale=done?zoomGoal:nextScale
  let [a,b]=mapGroundPoint(zoomPt[0],zoomPt[1]),anchorHeight=terrainZ(a,b)
  scale=finalScale
  let [c,d]=unproject(zoomPt[0],zoomPt[1],anchorHeight)
  cx+=a-c;cy+=b-d;limit();draw()
  if(done){zoomAnim=0;zoomGoal=0}else zoomAnim=requestAnimationFrame(step)
 }
 zoomAnim=requestAnimationFrame(step)
}
function startGlide(){
 if(abs(velCx)<2&&abs(velCy)<2&&abs(velAng)<2&&abs(velElev)<2)return
 cancelAnimationFrame(camGlideAnim)
 let prev=performance.now()
 function step(now){
  const dt=min(.04,max(.001,(now-prev)/1000));prev=now
  const decay=Math.exp(-8.5*dt)
  cx+=velCx*dt;cy+=velCy*dt
  angle+=velAng*dt
  if(!plan)elev=clamp(elev+velElev*dt,19,79)
  rotate();limit();draw()
  velCx*=decay;velCy*=decay;velAng*=decay;velElev*=decay
  if(abs(velCx)>1.2||abs(velCy)>1.2||abs(velAng)>1.5||abs(velElev)>1.2){
   camGlideAnim=requestAnimationFrame(step)
  }else{camGlideAnim=0;velCx=velCy=velAng=velElev=0}
 }
 camGlideAnim=requestAnimationFrame(step)
}
function limit(){cx=clamp(cx,-campus.w*.12,campus.w*1.12);cy=clamp(cy,-campus.h*.12,campus.h*1.12)}
$('up').onclick=()=>smoothZoom(1.36);$('down').onclick=()=>smoothZoom(1/1.36)
$('spin').onclick=()=>{
 if(spinning){stop();return}
 stop();spinning=true;setOn('spin',true);$('spin').title='停止环绕';stamp=performance.now()
 function frame(now){if(!spinning)return;angle+=min(now-stamp,70)*.009;stamp=now;draw();anim=requestAnimationFrame(frame)}
 anim=requestAnimationFrame(frame)
}
let pointers=new Map(),moving=false,right=false,startP,oldDist,oldAng,hoverRaf=0,hoverPt=null
function point(e){return [e.clientX,e.clientY-wrap.getBoundingClientRect().top]}
function pair(){let [[a,b],[c,d]]=[...pointers.values()];return [hypot(a-c,b-d),Math.atan2(d-b,c-a)/rad]}
wrap.oncontextmenu=e=>e.preventDefault()
wrap.onwheel=e=>{e.preventDefault();smoothZoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-210,210)*.0017),...point(e))}
wrap.ondblclick=e=>{
 if(e.target.closest('button')||(physics&&physics.mapModeActive))return
 const pt=point(e),p=pick(...pt)
 if(p&&p===selected){walk.enter(p);return}
 if(p){focusPlace(p);return}
 smoothZoom(1.65,...pt)
}
wrap.onpointerdown=e=>{
 if(e.target.closest('button'))return
 stop();q.blur();hover=null
 if((small&&!selected&&side.classList.contains('opened'))||q.value){q.value='';side.classList.remove('opened');content()}
 let p=point(e);pointers.set(e.pointerId,p);wrap.setPointerCapture(e.pointerId)
 if(pointers.size===1){moving=false;right=e.button!==0||e.shiftKey;startP=p;lastDragT=performance.now()}
 if(pointers.size===2){moving=true;[oldDist,oldAng]=pair()}
 wrap.style.cursor='grabbing'
}
wrap.onpointermove=e=>{
 let [x,y]=point(e),prev=pointers.get(e.pointerId)
 if(!prev){
 if(pointers.size||e.pointerType!=='mouse'||spinning)return
 const overBtn=!!e.target.closest('button')
 hoverPt=overBtn?null:[x,y]
 if(!hoverRaf){
  hoverRaf=requestAnimationFrame(()=>{
   hoverRaf=0
   if(pointers.size||spinning)return
   const p=hoverPt?pick(hoverPt[0],hoverPt[1]):null
   if(hover!==p){hover=p;wrap.style.cursor=p?'pointer':'grab';paint()}
  })
 }
 return}
 pointers.set(e.pointerId,[x,y])
 if(pointers.size>1){
 let [d,t]=pair();angle+=t-oldAng;rotate();zoom(clamp(d/max(oldDist,1),.5,2));oldDist=d;oldAng=t;return}
 if(!moving&&hypot(x-startP[0],y-startP[1])<5)return
 moving=true
 const now=performance.now(),dt=max(.008,min(.05,(now-lastDragT)/1000));lastDragT=now
 if(right){
  const da=(x-prev[0])*.32,de=plan?0:(y-prev[1])*.3
  angle+=da;if(!plan)elev=clamp(elev+de,19,79);rotate()
  velAng=velAng*.45+(da/dt)*.55;velElev=velElev*.45+(de/dt)*.55;velCx=velCy=0
 }else{
  let [a,b]=unproject(...prev),[u,v]=unproject(x,y),dcx=a-u,dcy=b-v
  cx+=dcx;cy+=dcy;limit()
  velCx=velCx*.45+(dcx/dt)*.55;velCy=velCy*.45+(dcy/dt)*.55;velAng=velElev=0
 }
 paint()
}
wrap.onpointerup=e=>{
 if(!pointers.delete(e.pointerId))return
 if(!pointers.size){wrap.style.cursor='grab'
 if(moving){
  if(performance.now()-lastDragT<85)startGlide()
  else velCx=velCy=velAng=velElev=0
 }else if(!right){
  const pt=point(e),p=pick(...pt)
  if(physics&&physics.mapModeActive){
   const pt3=mapTargetPoint(...pt)
   if(gameplay)gameplay.fireMapClick(pt3[0],pt3[1],pt3[2],p,[-sa*ce,-ca*ce,-se])
   return
  }
  if(p)focusPlace(p);else if(topoOn)markGround(e);else if(selected)leaveDetails();else paint()
 }}
}
wrap.onpointercancel=e=>{pointers.delete(e.pointerId);moving=true;velCx=velCy=velAng=velElev=0;paint()}
wrap.onpointerleave=()=>{hoverPt=null;if(hover){hover=null;paint()}}
function help(){
 $('dlg').querySelector('h2').textContent='地图说明';$('dlg').classList.remove('storyDlg');
 $('text').innerHTML='<p>选择右上角的「第一人称」可以在校园内步行。选中地点后，点击「从这里漫游」或双击已选建筑可在它附近出发。</p><p>电脑上拖动地图平滑惯性平移，滚轮以鼠标为中心平滑缩放，双击空地快速放大，按住右键左右旋转、上下调整俯角；也可使用方向键或 WASD 平滑漫游地图、Q/E 旋转视角。手机上单指拖动，双指缩放或旋转。</p><p>点击右侧的「地形」或按 H 可查看分层设色和等高线。选中校园内的空地后，点击图例上的「从这里漫游」可从附近出发。等高线按地面估算，不包含桥面和屋顶。</p><p><strong>原著咒术物理拆迁（大地图预览 + 第一人称双模式）：</strong>在 3D 大地图点击右侧「拆迁」或按 <strong>B</strong>，或进入「第一人称」后点击「术式拆迁」/ 按 <strong>B</strong>，均可按需加载物理引擎并任选<strong>自由沙盒 / 精准定向 / 60 秒狂潮</strong>三种玩法；左三为五条悟术式（<strong>1 顺转·苍、2 反转·赫、3 虚式·茈</strong>），右三为两面宿傩术式（<strong>4 世界斩、5 灶·开、6 伏魔御厨子</strong>），按 <strong>X</strong> 一键无损重建。</p><p>点击建筑或地名查看历史时间线。点击年份旁的“出处”，可以联网查阅校方原文。搜索覆盖四个校区，也可以按 / 开始搜索。按 Home 回到全景，按 Esc 退出当前操作。</p><h3>'+escapeHtml(campus.name)+' · '+places.filter(p=>p.name).length+' 个地点</h3><p>'+escapeHtml(campus.note)+'</p><p>这是一份根据公开资料制作的非官方校园导览图。地标参考学校公开照片、建筑介绍和航拍资料。点击建筑后，展开「建筑特点与参考资料」可以查看建模依据。六安路按历史平面图展示，旧楼立面为推定复原。地形参考公开高程栅格，湖面、场地和楼前平台按校区平面图调平。海拔为近似值，尺寸、楼栋细节和绿化为示意，校门通行及楼宇用途以学校公告和现场为准。</p><h3>参考资料</h3>'+campus.sources.map(([t,s])=>'<a target="_blank" rel="noopener noreferrer" href="'+escapeHtml(s)+'">'+escapeHtml(t)+' ↗</a>').join('')
 $('dlg').showModal();$('dlg').scrollTop=0
}
$('about').onclick=$('source').onclick=$('notice').onclick=help
$('closeDialog').onclick=()=>$('dlg').close()
$('screen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{$('screen').title='请按 F11 切换全屏'}}
const navKeys=new Set()
let navKeyRaf=0,navKeyPrev=0
function startNavKeyLoop(){
 if(navKeyRaf)return
 navKeyPrev=performance.now()
 function tick(now){
  if(!navKeys.size||walk.active||$('dlg').open||($('genieWorld')&&!$('genieWorld').hidden)){
   navKeys.clear();navKeyRaf=0;return
  }
  const dt=min(.05,max(.001,(now-navKeyPrev)/1000));navKeyPrev=now
  const boost=navKeys.has('ShiftLeft')||navKeys.has('ShiftRight')?2.1:1
  const panPx=340*boost*dt,rotDeg=62*boost*dt
  let dx=0,dy=0,da=0
  if(navKeys.has('ArrowRight')||navKeys.has('KeyD'))dx+=panPx
  if(navKeys.has('ArrowLeft')||navKeys.has('KeyA'))dx-=panPx
  if(navKeys.has('ArrowDown')||navKeys.has('KeyS'))dy+=panPx
  if(navKeys.has('ArrowUp')||navKeys.has('KeyW'))dy-=panPx
  if(navKeys.has('KeyQ'))da-=rotDeg
  if(navKeys.has('KeyE'))da+=rotDeg
  if(da){angle+=da;rotate()}
  if(dx||dy){[cx,cy]=unproject(ox+dx,oy+dy);limit()}
  if(dx||dy||da)draw()
  navKeyRaf=requestAnimationFrame(tick)
 }
 navKeyRaf=requestAnimationFrame(tick)
}
window.addEventListener('blur',()=>{navKeys.clear();if(navKeyRaf){cancelAnimationFrame(navKeyRaf);navKeyRaf=0}})
document.addEventListener('keyup',e=>{navKeys.delete(e.code)})
document.addEventListener('keydown',e=>{
 if($('genieWorld')&&!$('genieWorld').hidden)return
 if($('modeSelectModal')&&!$('modeSelectModal').hidden){
  if(e.key==='Escape'){e.preventDefault();closeModePicker()}
  return
 }
 const typing=!!e.target?.matches?.('input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="range"]),textarea,[contenteditable]')
 if(e.code==='KeyL'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!typing&&!$('dlg').open&&window.CAMPUS_LIGHTING){
  e.preventDefault()
  const p=window.CAMPUS_LIGHTING.cycle()
  if(walkBridge.active())walkBridge.toast(`光影氛围已切换：${p.label}`,1400)
  return
 }
 if(e.code==='KeyP'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!typing&&!$('dlg').open){
  e.preventDefault()
  togglePerfPanel()
  return
 }
 if(walk.active||$('dlg').open||e.target===q)return
 if(e.code==='F3'&&!e.repeat){e.preventDefault();togglePerfHud();return}
 if(e.code==='KeyB'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();$('mapPhysBtn')?.click();return}
 if(physics&&physics.mapModeActive&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  const mapTools={'1':'singularity','2':'c4','3':'cannon','4':'laser','5':'meteor','6':'domino'}
  if(mapTools[e.key]){physics.setTool(mapTools[e.key]);return}
  if(e.code==='KeyV'&&gameplay){gameplay.detonateAllC4();return}
  if(e.code==='KeyZ'&&gameplay){gameplay.cycleLaserAngle(1);return}
  if(e.code==='KeyX'){if(destruction)destruction.rebuildAll();if(gameplay)gameplay.onRebuild();return}
 }
 if(e.code==='KeyH'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();toggleSurface();return}
 if(e.key==='/'){e.preventDefault();fold(false);q.focus();return}
 if(e.key==='Escape'){if($('perfPanel')&&!$('perfPanel').hidden){e.preventDefault();closePerfPanel();return}if($('modeSelectModal')&&!$('modeSelectModal').hidden){e.preventDefault();closeModePicker();return}stop();if(selected)leaveDetails();else{clearSearch();side.classList.remove('opened')}return}
 if(e.key==='Home'){home();return}
 if(e.key==='+'||e.key==='='){smoothZoom(1.28);return}
 if(e.key==='-'){smoothZoom(1/1.28);return}
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight'].includes(e.code)){
  if(e.code.startsWith('Arrow'))e.preventDefault()
  stop();navKeys.add(e.code);startNavKeyLoop()
 }
})
window.onresize=()=>{stop();let k=scale/base,was=small;measure()
 if(small!==was){side.hidden=false;collapsed=false;$('expand').hidden=true;side.classList.toggle('opened',!!selected||!!q.value);initLabels()}
 if(!selected&&k<1.16)resetCamera();else{fit();scale=base*k;draw()}}
worldCanvas.onwebglcontextlost=e=>e.preventDefault()
worldCanvas.onwebglcontextrestored=()=>{setupGL();upload();draw()}
let openModePicker=()=>{},closeModePicker=()=>{}
const walkBridge={active:()=>false,request:()=>{},resize:()=>{},toast:()=>{},syncBuildings:()=>{},updateShadowRect:()=>{},updateShadowFull:()=>{},destroyPropsInArea:()=>{},getPos:()=>null,raycast:()=>null,raycastSurface:()=>null,onCellsCleared:()=>{},onDestroyed:()=>{},onRebuilt:()=>{},getPerfStats:()=>null,resetDrs:()=>{},warmPhysicsRenderer:()=>{}}
let audioV2=null,physics=null,destruction=null,gameplay=null
let physicsLoadPromise=null,physicsWired=false
const PHYSICS_SCRIPTS=[
 'lib/rapier3d.umd.js',
 'lib/voronoi-shapes.js',
 'lib/campus-models.js',
 'lib/instanced-renderer.js',
 'lib/campus-voices.js',
 'lib/campus-audio-v2.js',
 'lib/campus-physics-v2.js',
 'lib/campus-destruction-v2.js',
 'lib/campus-gameplay.js'
]
let animeCutTimer=0,animeImpactTimer=0,animeShrineTimer=0,animeFugaTimer=0,animeCrackTimer=0,voidDomainActive=false
function syncDomainOverlay(){
 const dom=$('animeDomain')
 if(!dom)return
 dom.classList.toggle('void',voidDomainActive&&!dom.classList.contains('shrine')&&!dom.classList.contains('fuga'))
}
function triggerAnimeFx(kind,title,sub,color='#c24dff'){
 const cut=$('skillCutIn'),ct=$('cutTitle'),cs=$('cutSub')
 if(cut&&ct&&cs&&title){
  cut.style.setProperty('--cut-col',color)
  ct.textContent=title;cs.textContent=sub||''
  cut.classList.add('show')
  clearTimeout(animeCutTimer)
  animeCutTimer=setTimeout(()=>cut.classList.remove('show'),1350)
 }
 if(kind==='impact-slash'||kind==='impact-purple'||kind==='impact-fuga'){
  const imp=$('animeImpact')
  if(imp){
   imp.className=kind==='impact-slash'?'slash':kind==='impact-fuga'?'fuga':'purple'
   clearTimeout(animeImpactTimer)
   animeImpactTimer=setTimeout(()=>{imp.className=''},kind==='impact-fuga'?110:kind==='impact-slash'?68:65)
  }
  if(kind==='impact-fuga'){
   const dom=$('animeDomain')
   if(dom){
    dom.classList.remove('void');dom.classList.add('fuga')
    clearTimeout(animeFugaTimer)
    animeFugaTimer=setTimeout(()=>{dom.classList.remove('fuga');syncDomainOverlay()},5200)
   }
  }
 }else if(kind==='domain-shrine'){
  const dom=$('animeDomain')
  if(dom){
   dom.classList.remove('void');dom.classList.add('shrine')
   clearTimeout(animeShrineTimer)
   animeShrineTimer=setTimeout(()=>{dom.classList.remove('shrine');syncDomainOverlay()},12000)
  }
 }else if(kind==='clear-shrine'){
  const dom=$('animeDomain')
  if(dom){clearTimeout(animeShrineTimer);clearTimeout(animeFugaTimer);dom.classList.remove('shrine','fuga');syncDomainOverlay()}
 }else if(kind==='air-crack'){
  const cr=$('animeAirCrack')
  if(cr){
   cr.classList.add('show')
   clearTimeout(animeCrackTimer)
   animeCrackTimer=setTimeout(()=>cr.classList.remove('show'),680)
  }
 }
}
function loadScriptOnce(src){
 const existing=document.querySelector(`script[data-lazy-src="${src}"]`)
 if(existing&&existing.dataset.loaded==='1')return Promise.resolve()
 return new Promise((resolve,reject)=>{
  const s=document.createElement('script')
  s.src=src
  s.dataset.lazySrc=src
  s.async=false
  s.onload=()=>{s.dataset.loaded='1';resolve()}
  s.onerror=()=>{s.remove();reject(new Error(`加载模块失败：${src}`))}
  document.head.appendChild(s)
 })
}
function wirePhysicsUI(){
 if(physicsWired||!physics)return
 physicsWired=true
 try{if(audioV2&&localStorage.getItem('hfut3d_sound_muted')==='1')audioV2.setMuted(true)}catch{}
 const syncMuteLabels=()=>{
  if(!audioV2)return
  const m=audioV2.muted
  $('mapPhysMute').textContent=m?'音:关':'音:开'
  $('walkPhysMute').textContent=m?'音:关':'音:开'
  const bar=$('msSoundBar'),sub=$('msSoundSub')
  if(bar)bar.classList.toggle('isMuted',m)
  if(sub)sub.textContent=m?'已设为静音，仅保留视觉特效与物理破坏（进入后可随时开启）':'开启原声动漫台词与多材质破坏音效（进入后也可随时切换）'
  for(const b of document.querySelectorAll('[data-sound-opt]')){
   const active=(b.dataset.soundOpt==='off')===m
   b.classList.toggle('on',active)
   b.setAttribute('aria-pressed',String(active))
  }
 }
 const setSoundMuted=(m)=>{
  if(!audioV2)return
  audioV2.setMuted(m)
  try{localStorage.setItem('hfut3d_sound_muted',m?'1':'0')}catch{}
  syncMuteLabels()
 }
 syncMuteLabels()
 for(const b of document.querySelectorAll('[data-sound-opt]')){
  b.onclick=()=>setSoundMuted(b.dataset.soundOpt==='off')
 }
 const modeModal=$('modeSelectModal')
 let modePickerTarget='walk'
 closeModePicker=()=>{
  if(modeModal)modeModal.hidden=true
 }
 openModePicker=(target='walk')=>{
  modePickerTarget=target
  if(document.pointerLockElement){try{document.exitPointerLock()}catch{}}
  if(gameplay){
   const s=gameplay.scoreState
   const pm=gameplay.getPrecisionMissionInfo()
   const sb=$('msSandboxRule'),pr=$('msPrecRule'),rm=$('msRampageRule')
   if(sb)sb.textContent=`最高纪录：${s.bestSandbox.toLocaleString()} 分`
   if(pr)pr.textContent=`本校区：拆「${pm.targetName}」≥${pm.targetPct}%，保护「${pm.protectNames.join('、')}」（最高 ${s.bestPrecision.toLocaleString()} 分）`
   if(rm)rm.textContent=`最高纪录：${s.bestRampage.toLocaleString()} 分`
  }
  if(modeModal){
   syncMuteLabels()
   const rot=$('walk')?.classList.contains('landscapeFallback')&&target==='walk'
   modeModal.classList.toggle('rotatedModal',!!rot)
   modeModal.hidden=false
  }
 }
 function enterDemolitionWithMode(mode){
  closeModePicker()
  if(modePickerTarget==='map'){
   if(plan){plan=false;setOn('mode3',true);setOn('mode2',false);elev=defaultElev[ci]}
   if(!physics.mapModeActive)physics.toggleMapMode(true)
   if(gameplay)gameplay.setGameMode(mode)
   paint()
  }else{
   if(!physics.modeActive)physics.toggleWalkMode(true)
   if(gameplay)gameplay.setGameMode(mode)
   if(destruction)destruction.updateTargetHud(null)
   walkBridge.request()
  }
 }
 if($('msCloseBtn'))$('msCloseBtn').onclick=closeModePicker
 if(modeModal)modeModal.onclick=e=>{if(e.target===modeModal)closeModePicker()}
 for(const card of document.querySelectorAll('[data-pick-mode]')){
  card.onclick=()=>enterDemolitionWithMode(card.dataset.pickMode)
 }
 if($('gmSwitchBtn'))$('gmSwitchBtn').onclick=()=>openModePicker(walkBridge.active()?'walk':'map')
 if($('gmReplayBtn'))$('gmReplayBtn').onclick=()=>{if(destruction)destruction.rebuildAll();if(gameplay)gameplay.onRebuild()}
 $('mapPhysClear').onclick=()=>{if(destruction)destruction.rebuildAll();if(gameplay)gameplay.onRebuild()}
 $('mapPhysMute').onclick=()=>{if(audioV2){setSoundMuted(!audioV2.muted)}}
 $('walkPhysClear').onclick=()=>{if(destruction)destruction.rebuildAll();if(gameplay)gameplay.onRebuild()}
 $('walkPhysMute').onclick=()=>{if(audioV2){const m=setSoundMuted(!audioV2.muted)||audioV2.muted;walkBridge.toast(m?'已静音物理音效':'已开启多材质物理音效',1200)}}
 for(const btn of document.querySelectorAll('[data-phys-tool]')){
  btn.onclick=()=>{
   physics.setTool(btn.dataset.physTool)
   btn.blur()
   const meta=gameplay?.TOOL_META?.[btn.dataset.physTool]
   if(meta&&walkBridge.active())walkBridge.toast(`${meta.key}/6 ${meta.name} · ${meta.tip}`,2100)
  }
 }
 for(const btn of document.querySelectorAll('[data-plant-red]'))btn.onclick=()=>{if(walkBridge.plantRed)walkBridge.plantRed()}
 for(const btn of document.querySelectorAll('[data-detonate-btn]'))btn.onclick=()=>{if(gameplay)gameplay.detonateAllC4()}
 for(const btn of document.querySelectorAll('[data-laser-rot]'))btn.onclick=()=>{if(gameplay)gameplay.cycleLaserAngle(1)}
 for(const btn of document.querySelectorAll('[data-quake-btn]'))btn.onclick=()=>{if(gameplay)gameplay.triggerQuake()}
 for(const btn of document.querySelectorAll('[data-time-btn]'))btn.onclick=()=>{if(gameplay)gameplay.toggleBulletTime()}
 if(window.CAMPUS_PERF)physics.setQuality(window.CAMPUS_PERF.tier)
 for(const btn of document.querySelectorAll('[data-qual-btn]'))btn.onclick=()=>{
  btn.blur()
  if(window.CAMPUS_PERF){
   const p=window.CAMPUS_PERF.cycleTier()
   if(walkBridge.active())walkBridge.toast(`性能档位已切换为：${p.title}`,1400)
  }else{
   const k=physics.cycleQuality()
   walkBridge.resize()
   if(!walkBridge.active()){measure();draw()}
   walkBridge.toast(`性能档位已切换为：${k}`,1400)
  }
 }
 for(const btn of document.querySelectorAll('[data-perf-btn]'))btn.onclick=togglePerfHud
 for(const btn of document.querySelectorAll('[data-game-mode]'))btn.onclick=()=>{if(gameplay)gameplay.setGameMode(btn.dataset.gameMode)}
 syncPerfUI()
}
function initPhysicsStack(){
 if(physics&&destruction&&gameplay)return true
 audioV2=window.CampusAudioV2?window.CampusAudioV2.create():null
 physics=(window.CampusPhysicsV2&&window.VoronoiShapes)?window.CampusPhysicsV2.create({
  getCampusIndex:()=>ci,
  getCampus:()=>campus,
  getPlaces:()=>places,
  getRelief:()=>relief,
  getTrees:()=>trees,
  getGeometry:()=>geometry,
  getFacadeEnd:()=>facadeEnd,
  getSiteBounds:()=>siteBounds,
  terrainZ,
  parentSite,
  paintMap:paint,
  syncMapSlice:syncMapGeometrySlice,
  isWalkActive:()=>walkBridge.active(),
  requestWalk:()=>walkBridge.request(),
  toastWalk:(msg,ms)=>walkBridge.toast(msg,ms),
  syncWalkBuildings:(s,e)=>walkBridge.syncBuildings(s,e)
 }):null
 destruction=(physics&&audioV2&&window.CampusDestructionV2)?window.CampusDestructionV2.create(physics,audioV2,{
  getGeometry:()=>geometry,
  getFacadeEnd:()=>facadeEnd,
  getSiteBounds:()=>siteBounds,
  terrainZ,
  parentSite,
  paintMap:paint,
  syncMapSlice:syncMapGeometrySlice,
  syncWalkBuildings:(s,e)=>walkBridge.syncBuildings(s,e),
  queueShadowUpdate:(x0,y0,x1,y1,z0,z1)=>{if(typeof queueShadowUpdate==='function')queueShadowUpdate(x0,y0,x1,y1,z0,z1)},
  rebuildAllShadows:()=>{if(typeof rebuildAllShadows==='function')rebuildAllShadows()},
  isWalkActive:()=>walkBridge.active(),
  requestWalk:()=>walkBridge.request(),
  toastWalk:(msg,ms)=>walkBridge.toast(msg,ms),
  getPlayerPos:()=>walkBridge.getPos(),
  destroyPropsInArea:(...a)=>walkBridge.destroyPropsInArea(...a),
  triggerAnimeFx:(...a)=>triggerAnimeFx(...a),
  onCellsCleared:(place,cells)=>walkBridge.onCellsCleared(place,cells),
  onBuildingDestroyed:(place,rec)=>walkBridge.onDestroyed(place,rec),
  onCampusRebuilt:()=>walkBridge.onRebuilt()
 }):null
 gameplay=(physics&&destruction&&audioV2&&window.CampusGameplay)?window.CampusGameplay.create(physics,destruction,audioV2,{
  getCampusIndex:()=>ci,
  getCampus:()=>campus,
  terrainZ,
  parentSite,
  isWalkActive:()=>walkBridge.active(),
  requestWalk:()=>walkBridge.request(),
  toastWalk:(msg,ms)=>walkBridge.toast(msg,ms),
  getPlayerPos:()=>walkBridge.getPos(),
  raycastWalk:(o,d)=>walkBridge.raycast(o,d),
  raycastSurface:(o,d,maxD)=>walkBridge.raycastSurface(o,d,maxD),
  triggerAnimeFx,
  setVoidDomain:(on)=>{voidDomainActive=!!on;syncDomainOverlay()}
 }):null
 if(!physics)return false
 wirePhysicsUI()
 if(typeof places!=='undefined'&&places&&places.length)physics.initCampus()
 return true
}
function ensurePhysicsStack(){
 if(physics&&destruction&&gameplay){
  return physics.readyPromise?physics.readyPromise.then(()=>true):Promise.resolve(true)
 }
 if(physicsLoadPromise)return physicsLoadPromise
 physicsLoadPromise=(async()=>{
  for(const src of PHYSICS_SCRIPTS){
   await loadScriptOnce(src)
  }
  const ok=initPhysicsStack()
  if(!ok)throw new Error('物理拆迁模块初始化失败')
  if(physics&&physics.readyPromise)await physics.readyPromise
  if(walkBridge.warmPhysicsRenderer)walkBridge.warmPhysicsRenderer()
  return true
 })().catch(err=>{
  physicsLoadPromise=null
  throw err
 })
 return physicsLoadPromise
}
if(window.CampusPhysicsV2&&window.VoronoiShapes)initPhysicsStack()
if($('mapPhysBtn'))$('mapPhysBtn').onclick=async()=>{
 const btn=$('mapPhysBtn')
 btn.blur()
 if(physics&&physics.mapModeActive){
  physics.toggleMapMode(false)
  if(destruction)destruction.updateTargetHud(null)
  draw()
  return
 }
 if(!physics){
  if(btn.disabled)return
  const prevNodes=[...btn.childNodes]
  btn.disabled=true
  btn.textContent='加载引擎…'
  try{
   await ensurePhysicsStack()
  }catch(err){
   console.error(err)
   return
  }finally{
   btn.disabled=false
   btn.replaceChildren(...prevNodes)
  }
 }
 if(walkBridge.active())return
 openModePicker('map')
}
$('walkPhysBtn').onclick=async()=>{
 const btn=$('walkPhysBtn')
 btn.blur()
 if(physics&&physics.modeActive){
  physics.toggleWalkMode(false)
  walkBridge.toast('已切换回漫游浏览模式',2000)
  if(destruction)destruction.updateTargetHud(null)
  walkBridge.request()
  return
 }
 if(!physics){
  if(btn.disabled)return
  const prevNodes=[...btn.childNodes]
  btn.disabled=true
  btn.textContent='加载引擎…'
  walkBridge.toast('首次进入正在按需加载物理与音效引擎…',2600)
  try{
   await ensurePhysicsStack()
  }catch(err){
   walkBridge.toast(err instanceof Error?err.message:'物理引擎加载失败，请重试',2800)
   return
  }finally{
   btn.disabled=false
   btn.replaceChildren(...prevNodes)
  }
 }
 if(!walkBridge.active())return
 openModePicker('walk')
}
for(const btn of document.querySelectorAll('[data-light-btn]')){
 btn.onclick=()=>{
  btn.blur()
  if(!window.CAMPUS_LIGHTING)return
  const p=window.CAMPUS_LIGHTING.cycle()
  if(walkBridge.active())walkBridge.toast(`光影氛围已切换：${p.label}`,1400)
 }
}

let perfPanelTimer=0,perfHudTimer=0
function refreshPerfReadout(){
 const perf=window.CAMPUS_PERF
 const live=$('perfPanelLive')
 const ph=$('perfHud')
 const inWalk=walkBridge.active()
 const stats=inWalk?walkBridge.getPerfStats():null
 const label=perf?perf.preset.label:'均衡'
 const dprStr=(Number(dpi)||1).toFixed(2)
 if(live){
  if(stats&&stats.width){
   live.textContent=`${stats.fps} FPS · ${stats.width}×${stats.height}${stats.drs<100?' · DRS '+stats.drs+'%':''}`
  }else{
   live.textContent=`${worldCanvas.width}×${worldCanvas.height} · ${dprStr}x`
  }
 }
 if(ph&&!ph.hidden&&!physics){
  if(stats&&stats.width){
   ph.textContent=`${stats.fps} FPS · 档位:${label} · 画面:${stats.width}×${stats.height} · DRS:${stats.drs}%`
  }else{
   ph.textContent=`俯视地图 · 档位:${label} · 画面:${worldCanvas.width}×${worldCanvas.height} (${dprStr}x)`
  }
 }
}
function syncPerfUI(){
 const perf=window.CAMPUS_PERF
 if(!perf)return
 const p=perf.preset
 for(const b of document.querySelectorAll('[data-perf-panel-btn]')){
  if(b.dataset.perfPanelBtn==='short'){
   b.textContent=p.label
  }else{
   const lbl=b.querySelector('.perfTierLbl')
   if(lbl)lbl.textContent=p.label
   else b.textContent=`性能:${p.label}`
  }
 }
 for(const b of document.querySelectorAll('[data-qual-btn]'))b.textContent=`画质:${p.label}`
 for(const b of document.querySelectorAll('#perfPanel button[data-perf-tier]')){
  const active=b.dataset.perfTier===perf.tier
  b.classList.toggle('on',active)
  b.setAttribute('aria-checked',String(active))
 }
 const desc=$('perfTierDesc')
 if(desc)desc.textContent=p.desc
 for(const inp of document.querySelectorAll('#perfPanel input[data-perf-opt]')){
  const k=inp.dataset.perfOpt
  if(k in perf.options)inp.checked=!!perf.options[k]
 }
 const hudBtn=$('perfToggleHud')
 const ph=$('perfHud')
 if(hudBtn&&ph)hudBtn.classList.toggle('on',!ph.hidden)
 refreshPerfReadout()
}
function openPerfPanel(){
 const panel=$('perfPanel')
 if(!panel)return
 if(document.pointerLockElement){try{document.exitPointerLock()}catch{}}
 panel.inert=false
 panel.hidden=false
 for(const b of document.querySelectorAll('[data-perf-panel-btn]')){
  b.classList.add('on')
  b.setAttribute('aria-expanded','true')
 }
 syncPerfUI()
 clearInterval(perfPanelTimer)
 perfPanelTimer=setInterval(refreshPerfReadout,600)
}
function closePerfPanel(){
 const panel=$('perfPanel')
 if(!panel||panel.hidden)return
 panel.hidden=true
 for(const b of document.querySelectorAll('[data-perf-panel-btn]')){
  b.classList.remove('on')
  b.setAttribute('aria-expanded','false')
 }
 clearInterval(perfPanelTimer)
 perfPanelTimer=0
}
function togglePerfPanel(){
 const panel=$('perfPanel')
 if(!panel)return
 if(panel.hidden)openPerfPanel()
 else closePerfPanel()
}
function togglePerfHud(){
 const ph=$('perfHud')
 if(!ph)return
 ph.hidden=!ph.hidden
 for(const b of document.querySelectorAll('[data-perf-btn]'))b.classList.toggle('on',!ph.hidden)
 const hudBtn=$('perfToggleHud')
 if(hudBtn)hudBtn.classList.toggle('on',!ph.hidden)
 clearInterval(perfHudTimer)
 perfHudTimer=0
 if(!ph.hidden){
  if(physics)physics.updateHud()
  else{
   refreshPerfReadout()
   perfHudTimer=setInterval(refreshPerfReadout,650)
  }
 }
}
for(const btn of document.querySelectorAll('[data-perf-panel-btn]')){
 btn.onclick=e=>{e.stopPropagation();btn.blur();togglePerfPanel()}
}
if($('perfPanelClose'))$('perfPanelClose').onclick=closePerfPanel
for(const btn of document.querySelectorAll('#perfPanel button[data-perf-tier]')){
 btn.onclick=()=>{
  if(!window.CAMPUS_PERF)return
  const p=window.CAMPUS_PERF.setTier(btn.dataset.perfTier,true)
  if(walkBridge.active())walkBridge.toast(`性能档位已切换为：${p.title}`,1400)
 }
}
for(const inp of document.querySelectorAll('#perfPanel input[data-perf-opt]')){
 inp.onchange=()=>{
  if(!window.CAMPUS_PERF)return
  window.CAMPUS_PERF.setOption(inp.dataset.perfOpt,inp.checked)
 }
}
if($('perfToggleHud'))$('perfToggleHud').onclick=togglePerfHud
if($('perfResetAuto'))$('perfResetAuto').onclick=()=>{
 if(!window.CAMPUS_PERF)return
 const p=window.CAMPUS_PERF.resetRecommended()
 if(walkBridge.active())walkBridge.toast(`已恢复设备推荐档位：${p.title}`,1400)
}
document.addEventListener('pointerdown',e=>{
 const panel=$('perfPanel')
 if(!panel||panel.hidden)return
 if(panel.contains(e.target))return
 if(e.target?.closest?.('[data-perf-panel-btn]'))return
 closePerfPanel()
})
if(window.CAMPUS_PERF){
 window.CAMPUS_PERF.applyBodyClasses()
 window.CAMPUS_PERF.subscribe((perf)=>{
  if(physics)physics.setQuality(perf.tier)
  walkBridge.resetDrs()
  if(walkBridge.active()){
   walkBridge.resize()
   walkBridge.request()
  }else if(campus){
   if(gl&&typeof mapTexture==='function')mapTexture()
   measure()
   draw()
  }
  syncPerfUI()
 })
}
setupGL();loadCampus(0)
if(window.CAMPUS_PERF)syncPerfUI()
