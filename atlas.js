'use strict';
const $=s=>document.querySelector(s);
const canvas=$('#space'),ctx=canvas.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let W,H,dpr,scale,sky,stars;
const worlds=[
  ['太阳','Sun',66,[255,148,54]],
  ['灰烬双星','Ash Twin',21,[255,191,108]],
  ['余烬双星','Ember Twin',23,[255,119,62]],
  ['木炉星','Timber Hearth',34,[112,210,255]],
  ['碎空星','Brittle Hollow',39,[172,145,250]],
  ['深巨星',"Giant’s Deep",61,[92,248,196]],
  ['黑棘星','Dark Bramble',39,[188,225,255]],
  ['闯入者','The Interloper',16,[157,224,255]],
  ['废岩星','The Attlerock',10,[212,205,186]],
  ['空心灯',"Hollow’s Lantern",11,[255,108,45]]
].map(([name,en,r,tint],id)=>({id,name,en,r,tint,meshes:[],extent:id===6?2:id===7?1.7:1.4}));
const ringR=[202,320,432,540,636];
// Distances and periods are scaled for browsing. Angles are in radians.
const periods=[108,174,242,325,417,295], phases=[3.7,.92,2.25,5.4,3.03,.3];
const portrait=()=>H>W*1.28;
const defaultPitch=()=>portrait()?clamp(W/H*1.15,.4,.9):mix(1.06,.54,clamp((W/H-.6)/.95));
let yaw=0, pitch, zoom=1, goalZoom=1, goalPitch,goalYaw=0, turn=0, tilt=0;
let elapsed=0,speed=1,paused=reduced,focus=null,opening=false,progress=0,detailZoom=1,goalDetail=1;
let hits=[],hover=null,pointer=null,dragged=false,lastDistance=0;
const fingers=new Map();
function bitmap(w,h=w){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function glow(c,x,y,r,color,stops){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  for(const [p,a] of stops)g.addColorStop(p,'rgba('+color+','+a+')');
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
}
function dotAt(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
}
function flare(c,x,y,r,brightness){
  c.globalAlpha=brightness;
  glow(c,x,y,r*8,'94,175,255',[[0,.95],[.12,.52],[.38,.13],[1,0]]);
  c.fillStyle='#c2eaff';
  c.beginPath();
  for(let i=0;i<8;i++){
    const a=i*TAU/8,s=i%2?r*.4:r*(i%4?4:2.9);
    c.lineTo(x+s*cos(a),y+s*sin(a));
  }
  c.fill();dotAt(c,x,y,r*.57,'#fff');c.globalAlpha=1;
}
function background(){
  const rand=randomSource(42);
  sky=$('#sky');
  sky.width=Math.ceil(W*dpr);sky.height=Math.ceil(H*dpr);
  const c=sky.getContext('2d'),mist=bitmap(Math.ceil(W/3),Math.ceil(H/3)),m=mist.getContext('2d');
  const map=m.createImageData(mist.width,mist.height);
  for(let i=0;i<map.data.length;i+=4){
    const x=(i/4%mist.width)/mist.width,y=floor(i/4/mist.width)/mist.height;
    const v=y+.61*x-.78+.18*(noise(x*4,2*y)-.5);
    const n=fbm(x*8,y*6,9),n2=fbm(14*x+n,18*y,5);
    const cloud=(n*.65+n2*.35)**3*(.12+.88*Math.exp(-v*v*29));
    map.data[i]=2+cloud*34;map.data[i+1]=4+cloud*62;map.data[i+2]=8+cloud*99;map.data[i+3]=255;
  }
  m.putImageData(map,0,0);c.drawImage(mist,0,0,sky.width,sky.height);c.scale(dpr,dpr);
  for(let i=0;i<W*H/215;i++){
    const x=rand()*W,y=rand()*H;
    if(i%3===0&&abs(y/H+.61*x/W-.78)>.22)continue;
    const alpha=.14+.79*rand()**2,r=.22+.92*rand()**4;
    c.globalAlpha=alpha;
    dotAt(c,x,y,r,i%9===0?'#ffdfb9':i%3===0?'#a1ccff':'#f2f8ff');
  }
  stars=Array.from({length:Math.ceil(W*H/9800)+19},()=>[rand()*W,rand()*H,.38+rand()**3*1.56,rand()*TAU,.55+rand()*.94]);
}
function resize(){
  W=innerWidth;H=innerHeight;dpr=min(devicePixelRatio||1,2);
  canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingQuality='low';
  pitch=goalPitch=defaultPitch();
  scale=portrait()?min((H-139)/1520,W/(1520*sin(pitch)+130)):min(W/1450,(H-100)/(1460*sin(pitch)+130));
  background();
}
function makeSun(){
  const img=bitmap(768),c=img.getContext('2d'),p=c.createImageData(768,768);
  for(let i=0;i<p.data.length;i+=4){
    const x=(i/4%768-384)/255,y=(floor(i/3072)-384)/255,d=sqrt(x*x+y*y);
    if(d>1.45)continue;
    const a=Math.atan2(y,x),n=fbm(x*8,y*8,2),cells=fbm(x*37+n*4,y*37+n*4,0);
    if(d<1){
      const v=clamp(1.14-.76*d*d+(n-.55)*1.15+(cells-.5)*.7+.18*sin(23*n+cells*6));
      p.data[i]=255;p.data[i+1]=115+134*v;p.data[i+2]=12+166*v**2;p.data[i+3]=255;
    }else{
      const ray=fbm(cos(a)*21,sin(a)*21,d*5),wave=noise(x*25,y*25,1);
      p.data[i]=255;p.data[i+1]=90+100*n;p.data[i+2]=26;
      p.data[i+3]=255*clamp((ray*1.6+n*.57+wave*.5-.69)*Math.exp(-(d-1)*12));
    }
  }
  c.putImageData(p,0,0);return img;
}
const sun=makeSun(),smallSun=bitmap(312);
smallSun.getContext('2d').drawImage(sun,0,0,312,312);
const glint=bitmap(64);
flare(glint.getContext('2d'),32,32,4,1);
function drawSun(t,r){
  const texture=r*dpr>105?sun:smallSun;
  ctx.save();
  ctx.rotate(.025*t);
  ctx.drawImage(texture,-1.51,-1.51,3.02,3.02);
  ctx.globalCompositeOperation='lighter';
  const alpha=ctx.globalAlpha;
  ctx.rotate(-.06*t);ctx.globalAlpha*=.16;
  ctx.drawImage(texture,-1.51,-1.51,3.02,3.02);ctx.globalAlpha=alpha;
  const rng=randomSource(22);
  for(let j=0;j<46;j++){
    ctx.rotate(rng()*TAU);
    const h=.04+rng()**3*.28*(.72+.27*sin(t*1.35+j)),w=.018+rng()*.09;
    ctx.strokeStyle='rgba(255,108,23,'+(.15+rng()*.53)+')';
    ctx.lineWidth=.004+rng()*.012;
    ctx.beginPath();ctx.moveTo(.986,-w);
    ctx.bezierCurveTo(1+h,-w*2,1+h,w,1,w);ctx.stroke();
  }
  for(let j=0;j<250;j++){
    const a=rng()*TAU,s=(rng()+t*(.09+.16*rng()))%1,d=1+.52*s*rng();
    dotAt(ctx,d*cos(a),d*sin(a),.002+.011*rng(),'rgba(255,151,55,'+(1-s)+')');
  }
  ctx.restore();
}
function tail(t){
  const rand=randomSource(158);
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(let i=0;i<100;i++){
    const len=2+rand()**2*9,w=.06+rand()*.71,y=(rand()-.5)*len*.42;
    const g=ctx.createLinearGradient(0,0,len,0);
    g.addColorStop(0,'rgba(100,194,255,'+(.017+.07*rand())+')');g.addColorStop(1,'rgba(65,148,255,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,-w);
    ctx.quadraticCurveTo(len*.3,y*.23-w,len,y);ctx.lineTo(0,w);ctx.fill();
    const s=(rand()+t*.17)%1;
    dotAt(ctx,s*len,s*y,.015+rand()*.033,'rgba(190,231,255,'+(.6-.6*s)+')');
  }
  ctx.restore();
}
let loader=null;
function prepareMeshes(){
  if(typeof Worker==='undefined')return;
  try{
    loader=new Worker('worlds.js?v=terrain-3d-4203db7-v3');
    let remaining=worlds.length-1;
    loader.onmessage=({data:{id,mesh}})=>{
      worlds[id].meshes[2]=mesh;
      if(--remaining===0){loader.terminate();loader=null}
    };
    loader.onerror=()=>{loader?.terminate();loader=null};
    for(const id of [3,5,4,6,1,2,7,9,8])loader.postMessage(id);
  }catch{loader=null}
}
function body(b,x,y,r,light,detail){
  const {id,tint,extent}=b;
  ctx.save();ctx.translate(x,y);ctx.scale(r,r);
  if(id===0){
    ctx.rotate(detail*(turn+tilt));drawSun(elapsed,r);
  }else{
    if(id===7){ctx.save();ctx.rotate(Math.atan2(-light[1],-light[0]));tail(elapsed);ctx.restore()}
    glow(ctx,0,0,id===9?2.4:1.7,tint,[[0,.25],[.52,.17],[.63,.085],[1,0]]);
    const quality=(r>88||detail>.75)&&(b.meshes[2]||!loader)?2:(r<23?0:1);
    const mesh=b.meshes[quality]??=makeWorld(id,quality);
    // Keep positions at display refresh rate. For tiny bodies only redraw
    // the surface once its projected rotation or lighting has changed.
    const spin=.09*id+elapsed*(.042+.005*id)+(turn+entrySpin)*detail;
    const rot=.14*sin(id)+(tilt+entryTilt)*detail;
    const prev=b.cache;
    if(!prev||mesh!==prev.mesh||abs(spin-prev.spin)*r>.34||rot!==prev.rot||
       dot(prev.light,light)<.9995||abs(prev.r-r)>max(3,r*.06)){
      const size=renderWorld(mesh,r*dpr,spin,rot,.33*cos(id*1.7),light,tint,extent);
      const tile=prev?.tile??bitmap(size);
      if(tile.width!==size)tile.width=tile.height=size;
      const c=tile.getContext('2d');
      c.clearRect(0,0,size,size);
      c.drawImage(surface,0,0,size,size,0,0,size,size);
      b.cache={tile,mesh,spin,rot,light,r};
    }
    ctx.drawImage(b.cache.tile,-extent,-extent,extent*2,extent*2);
  }
  ctx.restore();
}
function position(orbit,angle){
  const x=orbit===5?385*cos(angle)+265:ringR[orbit]*cos(angle);
  const z=(orbit===5?274:ringR[orbit])*sin(angle);
  const y=orbit===5?-x*.24+z*.34:0;
  return [x,y,z];
}
function project([x,y,z]){
  const u=x*cos(yaw)-z*sin(yaw),v=z*cos(yaw)+x*sin(yaw);
  const dist=v*cos(pitch)-y*sin(pitch),k=scale*zoom/(1-dist/3600);
  const h=v*sin(pitch)+y*cos(pitch);
  return {x:W*.5+k*(portrait()?-h:u),y:H*.49+k*(portrait()?u:h),z:dist,k};
}
function layout(){
  const list=[];
  function place(id,p){
    const s=project(p);
    const r=worlds[id].r*s.k;
    list[id]={...s,id,r,light:unit([(W*.5-s.x)/scale/zoom,(H*.49-s.y)/scale/zoom,180-s.z*.48])};
  }
  place(0,[0,0,0]);
  for(let i=0;i<6;i++){
    const p=position(i,phases[i]+elapsed*TAU/periods[i]);
    if(i===0){
      const a=elapsed*.118+.43,d=[40*cos(a),-31*sin(a),-22*sin(a)];
      place(1,sub(p,d));place(2,add(p,d));
    }else{
      place(i+2,p);
      if(i<=2){
        const a=elapsed*(i===1?.143:.105)+(i===1?-.78:3.9);
        place(i+7,add(p,[69*cos(a),33*sin(a),51*sin(a)]));
      }
    }
  }
  return list;
}
function paths(){
  ctx.lineWidth=clamp(scale,.7,1.35);
  ctx.setLineDash([5,6]);
  for(let i=0;i<6;i++){
    ctx.strokeStyle=i===5?'#81c9ff55':'#c2d4e080';
    ctx.beginPath();
    for(let j=0;j<=256;j++){
      const {x,y}=project(position(i,j*TAU/256));
      ctx.lineTo(x,y);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
function sand(p,q){
  const len=hypot(q.y-p.y,q.x-p.x);
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));
  const rng=randomSource(2);
  for(let i=0;i<175;i++){
    const a=(rng()+elapsed*.52)%1;
    dotAt(ctx,len*a,(rng()-.5)*p.r*(.24+1.3*(a-.5)**2),.25+rng()*p.r*.055,'#ffb55c95');
  }
  ctx.restore();
}
function labels(list){
  const small=W<660,fs=small?12:clamp(W/98,13,17);
  ctx.font='500 '+fs+'px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  ctx.textBaseline='middle';
  const taken=[];
  hits=[];
  const targets=[3,4,5,6,7,1,0,8,9];
  for(let id of targets){
    const b=list[id];
    if(id>=8&&id!==hover)continue;
    const twin=id===1&&hover!==2&&!(hover===1&&pointer&&hypot(pointer.x-b.x,pointer.y-b.y)<b.r*1.2);
    const selected=twin?1:hover===2&&id===1?2:id;
    let {x,y,r}=list[selected];
    if(twin){
      x=(x+list[2].x)/2;y=(y+list[2].y)/2;
      r+=hypot(x-b.x,y-b.y)*.58;
    }
    if(x<0||x>W||y<0||y>H)continue;
    const name=twin?'沙漏双星':worlds[selected].name,active=selected===hover;
    const length=ctx.measureText(name).width+8;
    let best=null,score=Infinity;
    const side=x<W*.49?-1:1,up=(id===3||id===4||id===7||id===0)?1:-1;
    for(let sign of [side,-side])for(let dir of [up,-up])for(let extra of [0,21,42]){
      const offset=(small?12:25)+r*.8+extra;
      const ax=x+sign*(r*.76+(small?7:17)),ay=y+dir*offset;
      const tx=ax+sign*(small?8:17),left=sign>0?tx:tx-length,right=left+length;
      if(left<6||right>W-6||ay<60||ay>H-62)continue;
      let cost=extra+(side===sign?0:8)+(up===dir?0:11);
      for(const p of list){
        const d=hypot(clamp(p.x,left,right)-p.x,ay-p.y);
        if(d<p.r+fs)cost+=150;
      }
      for(const box of taken)if(box.left<right+9&&box.right>left-9&&abs(box.y-ay)<fs+10)cost+=400;
      if(cost<score){best={ax,ay,tx,left,right,sign};score=cost}
    }
    if(!best||(score>=150&&!active))continue;
    const {ax,ay,tx,left,right,sign}=best;
    taken.push({left,right,y:ay});
    hits.push({x:left-4,y:ay-fs*.8,w:length+8,h:fs*1.6,id:selected});
    const angle=Math.atan2(ay-y,ax-x),sx=x+(r+4)*cos(angle),sy=y+(r+4)*sin(angle);
    ctx.strokeStyle=active?'#ffb15e':'#a4b4c49c';ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(ax,ay);ctx.lineTo(tx,ay);ctx.stroke();
    dotAt(ctx,tx,ay,active?3:2,'#ffb16d');
    ctx.textAlign=sign>0?'left':'right';
    ctx.fillStyle=active?'#ffb16d':'#eeeef0';
    ctx.shadowBlur=5;ctx.shadowColor='#000';ctx.fillText(name,tx+sign*7,ay);ctx.shadowBlur=0;
  }
}
let projected=[];
function paint(t){
  const f=progress**3*(10+progress*(-15+6*progress));
  ctx.clearRect(0,0,W,H);
  for(const [x,y,r,a,s] of stars){
    const lum=(.5+.5*sin((reduced?0:t)*s+a))**3;
    if(lum>.035){
      ctx.globalAlpha=lum;ctx.drawImage(glint,x-r*8,y-r*8,r*16,r*16);
    }
  }
  ctx.globalAlpha=1;
  projected=layout();
  if(f<1){
    ctx.save();ctx.globalAlpha=(1-f)**2;
    paths();
    const sun=projected[0];
    if(focus!==0){
      glow(ctx,sun.x,sun.y,sun.r*4.6,'255,87,10',[[0,.82],[.2,.57],[.28,.26],[.48,.077],[1,0]]);
      glow(ctx,sun.x,sun.y,sun.r*1.6,'255,160,33',[[0,1],[.61,.88],[.69,.32],[.8,.12],[1,0]]);
    }
    sand(projected[1],projected[2]);
    for(const p of projected.slice().sort((a,b)=>a.z-b.z)){
      if(p.id===focus||p.x < -2*p.r||p.x>W+2*p.r||p.y < -2*p.r||p.y>H+2*p.r)continue;
      body(worlds[p.id],p.x,p.y,p.r,p.light,0);
    }
    if(!opening&&pending===null&&f<.3){
      ctx.globalAlpha=1-f/.3;
      labels(projected);
    }
    ctx.restore();
  }
  if(focus!==null){
    const p=projected[focus],b=worlds[focus],x=mix(p.x,W*(W<600?.274:.29),f),y=mix(p.y,H*.5,f);
    const closeRadius=min(W*.188,H*.294)*detailZoom/(focus===6?1.31:focus===7?1.12:1);
    const r=mix(p.r,closeRadius,f);
    const light=unit(p.light.map((n,i)=>mix(n,[-.54,-.5,.68][i],f)));
    if(!focus)glow(ctx,x,y,r*3.3,'255,96,12',[[0,1],[.3,.68],[.42,.2],[.64,.05],[1,0]]);
    body(b,x,y,r,light,f);
  }
}
const menu=$('#catalog'),indexButton=$('#index'),panel=$('#detail');
function toggleMenu(show){
  menu.hidden=!show;
  indexButton.setAttribute('aria-expanded',String(show));
}
let pending=null,entrySpin=0,entryTilt=0;
function frameLandmark(id){
  const front=[0,.13,.24,-.23,.32,.53,.02,1.17,.43,.79][id];
  const angle=front-.09*id-elapsed*(.042+.005*id);
  entrySpin=Math.atan2(sin(angle),cos(angle));
  entryTilt=[0,-.16,.07,-.12,-.08,-.33,.09,.16,-.18,.06][id]-.14*sin(id);
}
function select(id){
  toggleMenu(false);
  if(opening&&id===focus)return;
  if(focus!==null&&focus!==id){
    back();pending=id;return;
  }
  pending=null;
  focus=id;frameLandmark(id);opening=true;turn=tilt=0;detailZoom=goalDetail=1;
  $('#detail h2').textContent=worlds[id].name;
  $('#english').textContent=worlds[id].en;
  document.body.classList.add('focused');
  for(const [i,el] of Array.from(menu.children).entries())el.setAttribute('aria-current',String(i===id));
  hover=null;canvas.style.cursor='grab';
}
function back(){
  pending=null;opening=false;
  toggleMenu(false);panel.setAttribute('aria-hidden','true');
  document.body.classList.remove('focused');
  for(const el of menu.children)el.removeAttribute('aria-current');
}
function reset(){
  if(opening){frameLandmark(focus);turn=tilt=0;goalDetail=1;return}
  goalZoom=1;goalPitch=defaultPitch();goalYaw=Math.round(yaw/TAU)*TAU;
}
for(const {id,name,tint} of worlds){
  const button=document.createElement('button');
  const chip=document.createElement('em');chip.style.setProperty('--dot','rgb('+tint+')');
  button.append(chip,name);button.onclick=()=>select(id);menu.append(button);
}
indexButton.onclick=()=>toggleMenu(menu.hidden);
$('#back').onclick=back;$('#home').onclick=reset;
document.addEventListener('pointerdown',e=>{
  if(!menu.hidden&&!menu.contains(e.target)&&!indexButton.contains(e.target))toggleMenu(false);
});
function clockButton(){
  $('#play path').setAttribute('d',paused?'M6 4v16l13-8Z':'M7 5h3.5v14H7zm6.5 0H17v14h-3.5z');
  $('#play').title=paused?'继续运行':'暂停运行';
  $('#play').setAttribute('aria-label',$('#play').title);
}
$('#play').onclick=()=>{paused=!paused;clockButton()};
$('#rate').onclick=()=>{
  speed=({1:2,2:5,5:10,10:1})[speed];
  $('#rate span').textContent=speed+'×';
};
const full=$('#fullscreen');
if(!document.fullscreenEnabled){full.style.display='none';$('.tools i').style.display='none'}
full.onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{full.title='当前浏览器限制全屏'}
};
document.addEventListener('fullscreenchange',()=>{
  full.title=document.fullscreenElement?'退出全屏':'进入全屏';
  full.setAttribute('aria-label',full.title);
  $('#fullscreen path').setAttribute('d',document.fullscreenElement?'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3':'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6');
});
function magnify(amount){
  if(opening)goalDetail=clamp(goalDetail*amount,.48,1.31);
  else goalZoom=clamp(goalZoom*amount,.45,4);
}
$('#in').onclick=()=>magnify(1.22);
$('#out').onclick=()=>magnify(1/1.22);
canvas.addEventListener('wheel',e=>{
  e.preventDefault();magnify(Math.exp(-clamp(e.deltaY*(e.deltaMode?18:1),-200,200)*.0017));
},{passive:false});
function pick(x,y,touch=false){
  if(focus!==null)return null;
  let best=null,ratio=Infinity;
  for(const p of projected){
    const d=hypot(x-p.x,y-p.y)/max(touch?18:11,p.r*1.14);
    if(d<=1&&d<ratio){best=p.id;ratio=d}
  }
  if(best!==null)return best;
  return hits.find(h=>x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h)?.id??null;
}
function distance(){
  const [a,b]=fingers.values();
  return hypot(a.x-b.x,a.y-b.y);
}
canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  const x=e.clientX,y=e.clientY;
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId,{x,y,x0:x,y0:y,id:pick(x,y,e.pointerType==='touch')});
  dragged=fingers.size>1;
  if(dragged)lastDistance=distance();
  pointer=null;hover=null;canvas.style.cursor='grabbing';
};
canvas.onpointermove=e=>{
  const x=e.clientX,y=e.clientY,p=fingers.get(e.pointerId);
  if(!p){if(!fingers.size)pointer={x,y};return}
  const dx=x-p.x,dy=y-p.y;p.x=x;p.y=y;
  if(fingers.size>1){
    const d=distance();if(lastDistance>0)magnify(d/lastDistance);
    lastDistance=d;return;
  }
  if(!dragged&&hypot(x-p.x0,y-p.y0)<4)return;
  dragged=true;
  if(!opening&&portrait()){goalYaw+=dy*.006;goalPitch=clamp(goalPitch-dx*.005,-1.55,1.55)}
  else if(opening){turn+=dx*.009;tilt=clamp(tilt-dy*.009,-1.55,1.55)}
  else{goalYaw+=dx*.006;goalPitch=clamp(goalPitch+dy*.005,-1.55,1.55)}
};
canvas.onpointerup=e=>{
  const p=fingers.get(e.pointerId);
  fingers.delete(e.pointerId);canvas.style.cursor='grab';
  if(p&&!dragged&&p.id!==null)select(p.id);
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{fingers.delete(e.pointerId)};
canvas.onpointerleave=()=>{pointer=null;hover=null};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(!menu.hidden){toggleMenu(false);indexButton.focus()}else back();
  }
  if(e.key==='+'||e.key==='=')magnify(1.2);
  if(e.key==='-')magnify(1/1.2);
  if(e.key==='0')reset();
  if(e.key===' '&&e.target===document.body){e.preventDefault();$('#play').click()}
});
let previous=0;
function frame(now){
  const dt=previous?max(0,(now-previous)/1000):0;previous=now;
  if(!paused)elapsed+=dt*speed;
  const ease=reduced?1:1-Math.exp(-dt*(fingers.size?25:9));
  yaw=mix(yaw,goalYaw,ease);pitch=mix(pitch,goalPitch,ease);
  zoom=mix(zoom,goalZoom,ease);detailZoom=mix(detailZoom,goalDetail,ease);
  if(focus!==null){
    progress=clamp(progress+(opening?1:-1)*(reduced?1:dt/1.22));
    if(!opening&&!progress){
      focus=null;
      if(pending!==null)select(pending);
    }
    if(opening&&progress>.66)panel.setAttribute('aria-hidden','false');
  }
  if(pointer&&!fingers.size){
    hover=pick(pointer.x,pointer.y);
    canvas.style.cursor=hover===null?'grab':'pointer';
  }
  const time=[floor(elapsed/3600),floor(elapsed/60)%60,floor(elapsed)%60].map(n=>String(n).padStart(2,'0')).join(':');
  if($('time').textContent!==time)$('time').textContent=time;
  paint(now/1000);requestAnimationFrame(frame);
}
window.addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>previous=0);
resize();clockButton();prepareMeshes();requestAnimationFrame(frame);
