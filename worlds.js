// Seeded scenery, independent of frame rate and visit order.
const TAU = Math.PI * 2, {sin, cos, sqrt, hypot, floor, abs, max, min} = Math;
const clamp = (v, a=0, b=1) => max(a, min(b,v));
const mix = (a,b,t) => a + (b-a)*t;
function randomSource(seed){
  return () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296);
}
const noise = (() => {
  const rand = randomSource(853), table = Float32Array.from({length:65536},rand);
  function at(i,x,y){
    return mix(mix(table[i&65535],table[(i+1)&65535],x),
      mix(table[(i+113)&65535],table[(i+114)&65535],x),y);
  }
  return (x,y,z=0) => {
    const i=floor(x),j=floor(y),k=floor(z),p=i+113*j+5743*k;
    x-=i;y-=j;z-=k;
    x*=x*(3-2*x); y*=y*(3-2*y); z*=z*(3-2*z);
    return mix(at(p,x,y),at(p+5743,x,y),z);
  };
})();
function fbm(x,y,z=0){
  let n=0;
  for(let i=0,w=.53;i<5;i++,w*=.49){
    n+=noise(x,y,z)*w;
    x=x*2.07+58; y=y*2.07+26; z=z*2.07+76;
  }
  return n;
}
const unit = v=>mul(v,1/(hypot(...v)||1));
const mul = (v,s)=>v.map(x=>x*s);
const add = (a,b)=>a.map((x,i)=>x+b[i]);
const sub = (a,b)=>a.map((x,i)=>x-b[i]);
const dot = (a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = ([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
function sphere(lod){
  const g=(1+sqrt(5))/2;
  const points=[[-1,g,0],[1,g,0],[-1,-g,0],[1,-g,0],[0,-1,g],[0,1,g],
    [0,-1,-g],[0,1,-g],[g,0,-1],[g,0,1],[-g,0,-1],[-g,0,1]].map(unit);
  let faces=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  for(let k=0;k<lod;k++){
    const cache=new Map(), next=[];
    function mid(a,b){
      const key=min(a,b)*100000+max(a,b);
      if(!cache.has(key))cache.set(key,points.push(unit(add(points[a],points[b])))-1);
      return cache.get(key);
    }
    for(const [a,b,c] of faces){
      const d=mid(a,b),e=mid(b,c),f=mid(c,a);
      next.push([a,d,f],[b,e,d],[c,f,e],[d,e,f]);
    }
    faces=next;
  }
  return {points,faces};
}
const topology = [sphere(3),sphere(4),sphere(5)];
function makeWorld(id,quality){
  const rng=randomSource(97+id*574);
  const direction=()=>unit([rng()-.5,rng()-.5,rng()-.5]);
  const geology=([x,y,z])=>fbm(x*3+id*7,y*3,z*3);
  const basins=[[.23,.19,1],[-1,.38,-.25],[.52,-.61,-.6],[.4,.9,-.4]].map(v=>unit(v));
  const distance=(a,b)=>hypot(...sub(a,b));
  const stormCenters=[[-.47,-.32,.82],[.54,.37,.75],[.33,-.73,-.5],[-.71,.58,-.4],[0,1,0]].map(v=>unit(v));
  const plates=Array.from({length:29},direction);
  const craters=Array.from({length:18},()=>[direction(),.06+.25*rng()]);
  function terrain(v){
    const [x,y,z]=v, n=geology(v), grain=noise(x*23,y*23,z*23);
    let r=1,c,emit=0;
    switch(id){
      case 1: // dusty sandstone dunes
        r=.973+.048*n+.013*sin(36*y+9*n);
        if(abs(y)<.12)r-=.055*(1-abs(y)/.12);
        c=[0x995134,0xcd7743,0xf29f54,0xffcc76,0xffdf94][clamp(floor(n*7+sin(y*29+n*7)*.7)-1,0,4)];
        if(abs(y+.05)<.055 && n<.43){r-=.045;c=0x704339}
        break;
      case 2: { // terraced canyon
        const gap=abs(y+.14*x+.07*sin(5*z));
        r=.94+.028*floor(n*5)-.085*floor(3.7*clamp((.22-gap)*7));
        c=gap<.15?0x672c27:[0x9c4027,0xcd532b,0xf07837,0xffab65][clamp(floor(n*6+sin(y*34)*.6)-1,0,3)];
        break;
      }
      case 3: { // ocean, green plateaus, snow line
        let h=.545+.67*(n-.5)+.052*sin(x*5+y*6);
        for(const p of basins){
          const d=distance(v,p);
          if(d<.46) h=mix(.448+.09*d+.19*Math.exp(-((d-.31)**2)/.0035),h,clamp((d-.35)*10));
        }
        r=h<.485?.944:.975+max(0,h-.53)*.6;
        c=h<.36?0x164885:h<.435?0x167ab8:h<.485?0x43c9d5:h<.502?0xe9cb91:
          h<.56?0x82b747:h<.625?0x358752:h<.676?0x447351:h<.718?0x907e6c:0xf6f5dd;
        return {r,c,h};
      }
      case 4: { // fractured basalt shell
        let first=-2,second=-2,group=0;
        for(let i=0;i<plates.length;i++){
          const d=dot(plates[i],v);
          if(d>first){second=first; first=d;group=i}else if(d>second)second=d;
        }
        const crack=first-second;
        r=.98+.12*(n-.5)+.05*sin(group*101);
        c=[0x54547c,0x70689a,0xa095bd,0x384163,0x706293][group%5];
        if(n>.65)c=0xccbbd6;
        if(abs(y)>.84+.09*n)c=0xbacadc;
        if(crack<.018){r-=.23*(1-crack/.018);c=crack<.006?0x120e22:0x443651;emit=.08}
        if(dot(v,unit([-.18,.21,1]))>.925){r=.49;c=0x03020a;emit=.06}
        break;
      }
      case 5: { // wind shears and spiralling storm eyes
        r=1+.018*n;
        let lat=y*18+n*7+2*noise(x*4,y*8,z*4),cloud=.46*n+.26*noise(lat,x*4,z*4)+.28*(.5+.5*sin(lat));
        for(const s of stormCenters){
          const d=hypot(x-s[0],y-s[1],z-s[2]);
          const width=s[1]===1?.56:.34;
          if(d<width){
            const u=unit(cross(s,[1,0,0])),t=Math.atan2(dot(v,cross(s,u)),dot(v,u));
            r+=.062*sin(Math.PI*d/width)**2-.12*clamp(1-d/.12);
            cloud=mix(cloud,.63+.25*sin(d*48-t*2+n*4),clamp((width-d)*9));
            if(d<.08) cloud=.06;
            else if(d<.12)cloud=.92;
          }
        }
        c=[0x063739,0x075652,0x0d7a68,0x169681,0x44ba91,0x89d9aa,0xb8efc7,0xe2ffe7][clamp(floor(cloud*9),0,7)];
        break;
      }
      case 6: // broken ice
        r=.81+(n-.45)*.55+grain*.08+.135*cos(5*Math.atan2(y,x)+z)*(1-z*z);
        c=n<.42?0x223146:n<.52?0x547694:n<.61?0xa6c9d6:0xe7f8ff;
        if(hypot(x+.09,y-.06)<.46){c=0x101220;r=.47}
        if(hypot(x+.09,y-.06)<.23){c=0xc9edff;emit=.94}
        break;
      case 7:
        r=.91+.29*(n-.5)+grain*.04+.26*max(0,-z)**3;
        if(z>.57&&abs(x+.08*sin(y*9)+.1*y)<.055){r-=.14;emit=.24;return {r,c:0x175071,emit}}
        c=n<.42?0x5b7487:n<.55?0x89cbe3:0xf1ffff;
        break;
      case 8:
        c=n<.43?0x808893:n<.54?0xb7b1a5:0xe3d9c0;
        r=.96+n*.07;
        for(const [p,size] of craters){
          const d=hypot(x-p[0],y-p[1],z-p[2])/size;
          if(d<1){r+=size*(.22*Math.exp(-((d-.82)**2)/.014)-.42*max(0,1-d*d*1.6));c=d<.72?0x666574:0xede3d5}
        }
        break;
      case 9:
        r=.96+n*.08+grain*.045;
        c=n<.43?0x482527:n<.54?0x892e19:n<.63?0xff5414:0xffc137;
        emit=n>.54?.9:.15;
        for(const p of basins){
          const d=distance(v,p);
          if(d<.39){r+=.24*sin(Math.PI*d/.39);c=d<.11?0xffdc67:0x41202a;emit=d<.11?1:.06}
        }
    }
    return {r,c,emit};
  }
  const base=topology[quality], vertices=base.points.map(v=>mul(v,terrain(v).r)), triangles=[];
  function face(a,b,c,color,emit=0,rough=.45){
    const A=vertices[a],B=vertices[b],C=vertices[c], center=unit(add(add(A,B),C));
    let normal=unit(cross(sub(B,A),sub(C,A)));
    if(dot(normal,center)<0)normal=mul(normal,-1);
    const [i,j,k]=unit(add(mul(normal,rough),mul(center,1-rough)));
    const shade=.91+rng()*.15;
    triangles.push(a,b,c,i,j,k,(color>>16)*shade,((color>>8)&255)*shade,(color&255)*shade,emit);
  }
  for(const [a,b,c] of base.faces){
    const v=unit(add(add(base.points[a],base.points[b]),base.points[c])),t=terrain(v);
    face(a,b,c,t.c,t.emit,id===5?.08:.53);
  }
  function cone(start,end,radius,tip,color,sides=5,emit=0){
    const d=unit(sub(end,start)),u=unit(cross(d,abs(d[0])>.9?[0,1,0]:[1,0,0])),w=cross(d,u);
    const offset=vertices.length;
    for(let j=0;j<sides;j++){
      const t=TAU*j/sides,v=add(mul(u,cos(t)),mul(w,sin(t)));
      vertices.push(add(start,mul(v,radius)),add(end,mul(v,tip)));
    }
    for(let j=0;j<sides;j++){
      const a=offset+2*j,b=offset+2*((j+1)%sides);
      face(a,b,a+1,color,emit,.66);
      if(tip){face(a+1,b,b+1,color,emit,.66);if(j>0&&j<sides-1)face(offset+1,a+1,b+1,color,emit)}
    }
  }
  // Build landmarks in local tangent frames at all three detail levels.
  if(id===1){
    for(let i=0;i<6;i++){
      const a=i*TAU/6,v=[cos(a),0,sin(a)],u=[-sin(a),0,cos(a)];
      for(const sign of [-1,1]){
        const foot=add(mul(v,.88),mul(u,.075*sign));
        cone(foot,add(foot,mul(v,.28)),.052,.04,0x564536,6);
      }
      cone(mul(v,1.14),mul(v,1.19),.137,.13,0xa57c4d,8);
      cone(mul(v,1.19),mul(v,1.24+.055*(i%3)),.116,.035,0x364451,8);
    }
  }
  if(id===2){
    for(const a of [.6,2.9,4.8]){
      const x=cos(a),z=sin(a),y=-.14*x-.07*sin(5*z);
      const point=t=>mul(unit([x,y+t,z]),.99+.065*cos(t*6));
      for(let j=-3;j<3;j++)cone(point(j*.1),point((j+1)*.1),.054,.054,0xb65f39);
      for(const t of [-.17,.17])cone(mul(point(t),.7),point(t),.084,.042,0x813a28);
    }
  }
  if(id===3){
    for(const v of basins.slice(0,2)){
      cone(mul(v,.92),mul(v,1.18),.021,.042,0x76dee8,6,.3);
      cone(mul(v,1.18),mul(v,1.22),.047,.008,0xe5ffff,6,.5);
    }
    for(let i=0;i<390;i++){
      const v=direction(),{r,h}=terrain(v);
      if(h<.525||h>.625)continue;
      const height=.046+rng()*.082;
      cone(mul(v,r-.035),mul(v,r+height),height*.35,0,i%2?0x103c31:0x175d3e);
      cone(mul(v,r+height*.33),mul(v,r+height*1.16),height*.27,0,0x267447);
    }
  }
  if(id===4||id===6||id===7){
    for(let i=0;i<(id===4?22:34);i++){
      let v=direction(),r=terrain(v).r;
      if(id===4){
        const p=mul(v,1.06+rng()*.21);
        cone(p,add(p,mul(direction(),.05+rng()*.09)),.015+rng()*.047,.018,0x8f7eb5,3);
      }else{
        if(id===6&&v[2]>.82) continue;
        if(id===7){v=unit([v[0]*.85,v[1]*.85,v[2]-.85]);r=terrain(v).r;}
        cone(mul(v,r-.15),mul(v,r+.08+rng()*(id===7?.19:.34)),.1+rng()*.16,0,i%2?0x9ccde2:0xe0f5ff,4);
      }
    }
  }
  if(id===6){
    function thorn(p,d,len,width,level){
      let q=add(p,mul(d,len)),c=level>2?0x665462:0x463c4a;
      cone(p,q,width,width*.54,c,6);
      cone(add(p,mul(d,len*.56)),add(q,mul(direction(),len*.65)),width*.65,0,0x6f5b62);
      if(level>0){
        thorn(q,unit(add(d,mul(direction(),.8))),len*.9,width*.76,level-1);
        if(level===2)thorn(q,unit(add(d,mul(direction(),1.7))),len*.6,width*.65,1);
      }
    }
    for(let i=0;i<13;i++){
      const a=i*2.4,v=unit([cos(a),sin(a),sin(a*3)*.88]);
      thorn(mul(v,.6),unit(add(v,mul(direction(),.65))),.32,.105,4);
    }
    for(let i=0;i<8;i++){
      const a=i*TAU/8;
      thorn([.35*cos(a),.35*sin(a),.57],[cos(a+.45)*.9,sin(a+.45)*.9,.36],.29,.096,3);
    }
  }
  return {vertices:new Float32Array(vertices.flat()),faces:new Float32Array(triangles),
    view:new Float32Array(vertices.length*3)};
}

// Software 3D rasterizer. Each body has a local depth buffer so trees, shards,
// far-side terrain and rotating branches occlude one another at every angle.
// Generate high-detail terrain off the UI thread while the overview runs.
const workerMode=typeof document==='undefined';
if(workerMode){
  self.onmessage=({data:id})=>{
    const mesh=makeWorld(id,2);
    self.postMessage({id,mesh},[mesh.vertices.buffer,mesh.faces.buffer,mesh.view.buffer]);
  };
}
const surface=workerMode?null:document.createElement('canvas'), sc=surface?.getContext('2d');
let pixels,depth,rgba;
function renderWorld(mesh,radius,spin,tilt,slope,light,tint,extent){
  const size=min(896,max(48,Math.ceil(radius*extent*2.6/16)*16)), half=size*.5;
  if(!pixels||surface.width<size){
    surface.width=surface.height=max(size,512);
    pixels=sc.createImageData(surface.width,surface.width);
    depth=new Float32Array(surface.width**2);
    rgba=new Uint32Array(pixels.data.buffer);
  }
  const stride=surface.width,scale=half/extent;
  depth.fill(-Infinity,0,size*stride);rgba.fill(0,0,size*stride);
  const {vertices:v,faces:f,view:w}=mesh;
  const ct=cos(spin),st=sin(spin),ca=cos(tilt),sa=sin(tilt),cs=cos(slope),ss=sin(slope);
  for(let i=0;i<v.length;i+=3){
    const x=v[i]*ct+v[i+2]*st,z=v[i+2]*ct-v[i]*st,y=v[i+1]*ca-z*sa;
    w[i]=(x*cs-y*ss)*scale+half;w[i+1]=(y*cs+x*ss)*scale+half;w[i+2]=z*ca+v[i+1]*sa;
  }
  const lx=light[0]*cs+light[1]*ss,ly=light[1]*cs-light[0]*ss,lz=light[2];
  for(let j=0;j<f.length;j+=10){
    const a=f[j]*3,b=f[j+1]*3,c=f[j+2]*3;
    if(w[a+2]<-.12&&w[b+2]<-.12&&w[c+2]<-.12)continue;
    const x=w[a],y=w[a+1],z=w[a+2],bx=w[b],by=w[b+1],cx=w[c],cy=w[c+1];
    const x0=max(0,Math.ceil(min(x,bx,cx))),x1=min(size-1,floor(max(x,bx,cx)));
    const y0=max(0,Math.ceil(min(y,by,cy))),y1=min(size-1,floor(max(y,by,cy)));
    if(x1<x0||y1<y0)continue;
    const det=(bx-x)*(cy-y)-(cx-x)*(by-y);
    if(abs(det)<.00001)continue;
    const ux=(cy-y)/det,uy=(x-cx)/det,vx=(y-by)/det,vy=(bx-x)/det;
    const nx=f[j+3]*ct+f[j+5]*st,nz=f[j+5]*ct-f[j+3]*st;
    const ny=f[j+4]*ca-nz*sa,front=nz*ca+f[j+4]*sa;
    const sun=nx*lx+ny*ly+front*lz;
    const lum=max(f[j+9],.25+.93*clamp(sun+.12)),rim=(1-abs(front))**3*(.24+.43*clamp(sun+.2));
    const R=min(255,f[j+6]*lum+rim*tint[0]+4);
    const G=min(255,f[j+7]*lum+rim*tint[1]+6);
    const B=min(255,f[j+8]*(lum*.91+.105)+rim*tint[2]+10);
    const color=0xff000000|(B<<16)|(G<<8)|R;
    for(let py=y0;py<=y1;py++){
      let u=(x0-x)*ux+(py-y)*uy,t=(x0-x)*vx+(py-y)*vy,k=py*stride+x0;
      for(let px=x0;px<=x1;px++,u+=ux,t+=vx,k++){
        if(u<-.00001||t<-.00001||u+t>1.00001)continue;
        const h=z+(w[b+2]-z)*u+(w[c+2]-z)*t;
        if(h>depth[k]){depth[k]=h;rgba[k]=color}
      }
    }
  }
  sc.putImageData(pixels,0,0,0,0,size,size);
  return size;
}
