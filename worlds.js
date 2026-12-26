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
const topology = [sphere(3)];
function makeWorld(id,quality){
  const rng=randomSource(97+id*574);
  const direction=()=>unit([rng()-.5,rng()-.5,rng()-.5]);
  if(!topology[quality])topology[quality]=sphere(quality+3);
  if(id===6&&!topology[1])topology[1]=sphere(4);
  const base=topology[quality], vertices=[], triangles=[];
  const fine=quality===2, sides=fine?12:7;
  const variation=randomSource(933+id);
  const point=v=>vertices.push(v)-1;
  const between=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
  const dist=(a,b)=>hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  function blend(a,b,t){
    t=clamp(t);
    return (mix(a>>16,b>>16,t)<<16)|(mix((a>>8)&255,(b>>8)&255,t)<<8)|floor(mix(a&255,b&255,t));
  }
  function frame(v){
    const u=unit(cross(abs(v[1])>.95?[1,0,0]:[0,1,0],v)),w=cross(v,u);
    return (x,y,h)=>add(mul(v,h),add(mul(u,x),mul(w,y)));
  }
  function face(a,b,c,color,emit=0,rough=.45){
    const A=vertices[a],B=vertices[b],C=vertices[c], center=unit(add(add(A,B),C));
    let normal=unit(cross(sub(B,A),sub(C,A)));
    if(dot(normal,center)<0)normal=mul(normal,-1);
    const [i,j,k]=unit(add(mul(normal,rough),mul(center,1-rough)));
    const shade=.958+variation()*.075;
    triangles.push(a,b,c,i,j,k,(color>>16)*shade,((color>>8)&255)*shade,(color&255)*shade,emit);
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
  function strip(a,b,color,emit=0,rough=.68){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      const c=typeof color==='function'?color(i):color;
      face(a[i],b[i],b[j],c,emit,rough);
      face(a[i],b[j],a[j],c,emit,rough);
    }
  }
  function tube(path,radius,color,n=5,emit=0){
    let prev,u;
    for(let i=0;i<path.length;i++){
      const d=unit(sub(path[min(i+1,path.length-1)],path[max(0,i-1)]));
      if(!u)u=abs(d[0])>.9?[0,1,0]:[1,0,0];
      const w=unit(cross(d,u));u=cross(w,d);
      const r=typeof radius==='function'?radius(i/(path.length-1)):radius;
      const ring=Array.from({length:n},(_,k)=>{
        const a=k*TAU/n;
        return point(add(path[i],add(mul(u,r*cos(a)),mul(w,r*sin(a)))));
      });
      if(prev)strip(prev,ring,color,emit);
      prev=ring;
    }
  }
  function globe(sample){
    const start=vertices.length;
    for(const p of base.points)point(mul(p,sample(p)[0]));
    for(const [a,b,c] of base.faces){
      const v=unit(add(add(base.points[a],base.points[b]),base.points[c]));
      const [,color,emit,rough]=sample(v);
      face(start+a,start+b,start+c,color,emit,rough);
    }
  }
  function mast(v,r,h){
    const P=frame(v);
    for(const d of [-1,1]){
      cone(P(.05*d,0,r-.06),P(0,0,r+h),.012,.005,0xb68051);
      for(let j=0;j<4;j++)
        cone(P(d*.045*(1-j/4),0,r+j*h/4),P(-d*.045*(1-(j+1)/4),0,r+(j+1)*h/4),.004,.004,0xc59f77,4);
    }
    cone(P(0,0,r+h),P(0,0,r+h+.04),.008,.007,0xefd9b0);
    cone(P(0,0,r+h+.04),P(0,0,r+h+.06),.012,.006,0xff6428,6,1);
    cone(P(0,0,r+h*.76),P(.045,0,r+h*.84),.009,.06,0xe3d7c5,sides);
  }
  // Build both banks separately so the canyon walls have real shelves and overhangs.
  function twins(ash){
    const n=[26,62,160][quality], count=[6,13,38][quality];
    const here=(a,y,r)=>[sin(a)*r,y,cos(a)*r];
    const bend=a=>ash?0:.105*sin(a*2)+.04*cos(5*a);
    const rock=ash?[0x362f2d,0x42363a,0x4e3e41,0x866066]:[0x412f30,0x552a1d,0x893521,0xa54e36];
    for(const sign of [-1,1]){
      let prev;
      for(let j=-7;j<=count;j++){
        const ring=[],colors=[];
        for(let i=0;i<n;i++){
          const a=TAU*i/n, lip=ash?.225+.024*sin(a*6):.16+.042*cos(a*7+sign)+.024*sin(a*13);
          const lat=Math.asin(lip+sign*bend(a)),b=mix(lat,Math.PI/2,max(0,j)/count);
          const x=sin(a)*cos(b),z=cos(a)*cos(b),y=sign*sin(b);
          const f=fbm(x*4+12,y*5,z*4)-.5;
          const dunes=sin(y*21+f*5+sin(a*3)*cos(b));
          const r=ash?.998+.115*f+.014*dunes:.99+.28*f+.022*floor((f+.15)*5);
          if(j<0){
            const k=j+7,h=[0,.04,.09,.1,.15,.165,.19][k]*lip/.21;
            ring.push(point(here(a,bend(a)+sign*h,[.64,.67,.71,.8,.81,.9,.92][k]+f*.15)));
            colors.push(rock[[0,0,1,2,1,3,2][k]]);
          }else{
            ring.push(point(mul([x,y,z],r)));
            colors.push(j===0?rock[3]:ash?blend(0xad7356,0xffe4a3,.55+f*1.65+.17*dunes):
              blend(0x923525,0xf18b5f,.53+f*2+.12*sin(y*55+f*4)));
          }
        }
        if(j===count){
          prev.forEach((a,i)=>face(a,prev[(i+1)%n],ring[0],colors[i]));
        }else if(prev)strip(prev,ring,i=>colors[i],0,j<=0?.73:ash?.3:.58);
        prev=ring;
      }
    }
    if(ash){
      // Narrow causeways, paired pylons and distinct roof profiles.
      for(const y of [-.068,.068]){
        const arc=Array.from({length:n+1},(_,i)=>here(i*TAU/n,y,.945));
        tube(arc,.022,0xb99862,5);
        tube(arc.map(p=>mul(p,1.022)),.007,0x6cd4ce,4,.52);
      }
      for(let i=0;i<6;i++){
        const v=here(i*TAU/6,0,1),P=frame(v),top=1.12+.045*(i%3);
        const post=(x,y,a,b,r,s,c,e=0)=>cone(P(x,y,a),P(x,y,b),r,s,c,8,e);
        post(0,0,.6,.91,.18,.151,0x574137);
        post(0,0,.9,.955,.19,.19,0xb39874);
        for(let j=0;j<4;j++){
          const x=.105*cos(j*TAU/4+.785),y=.105*sin(j*TAU/4+.785);
          post(x,y,.94,top,.032,.023,0xd2b887);
          post(x,y,top-.04,top-.027,.034,.034,0x6ab9b3,.65);
        }
        post(0,0,top,top+.027,.154,.142,0xc79051);
        post(0,0,top+.027,top+.052,.14,.115,0x314550);
        if(i===0){
          for(let j=0;j<10;j++){
            const a=j*TAU/10;
            cone(P(.08*cos(a),.08*sin(a),top+.05),P(.18*cos(a),.18*sin(a),top+.08),.03,0,0xf3bd63);
          }
          post(0,0,top+.05,top+.12,.093,.043,0xd78e3c);
        }else if(i===1){
          for(const x of [-.06,.06])post(x,0,top+.05,top+.15,.055,.031,0x936646);
        }else post(0,0,top+.05,top+.145,.117,.014,0x577476);
      }
    }else{
      for(const a of [.63,2.8,4.66]){
        const arch=t=>here(a,bend(a)+.29*t,.77+.25*sqrt(max(0,1-t*t)));
        tube(Array.from({length:21},(_,i)=>arch(i/10-1)),t=>.042+.09*(2*t-1)**4,0xbe673a,7);
      }
      const P=frame(unit([-.48,-.59,.68]));
      for(let i=0;i<3;i++){
        const x=.085*cos(i*TAU/3),y=.085*sin(i*TAU/3);
        cone(P(x,y,.89),P(x*.6,y*.6,1.28),.033,.013,0x56413a,6);
        cone(P(x*.6,y*.6,1.28),P(x*.6,y*.6,1.3),.014,.009,0x64fbf4,6,1);
      }
      for(let i=0;i<30;i++){
        const a=rng()*TAU,y=bend(a)+(rng()<.5?-1:1)*(.09+.1*rng());
        cone(here(a,y,.65),here(a,y,.91+.2*rng()),.05,.015,0x953d2e,5);
      }
    }
  }
  function hearth(){
    const bowls=[[.07,-.22,1],[-.9,.15,.48],[.88,.28,-.4],[-.27,-.44,-1]].map(unit);
    const peak=unit([.52,-.8,.35]);
    function sample(v){
      const [x,y,z]=v;
      const n=fbm(3*x,3*y,3*z)-.5,g=noise(14*x,14*y,14*z)-.5;
      const river=min(abs(y-.27*sin(4*x+z*2)-.12-.35*n),
        abs(x+.46+.08*sin(y*10)+.22*n)+max(0,-y-.16));
      const lake=dist(v,unit([-.36,.65,.8]));
      const water=min(river,.52*(lake-.23))-.041;
      let r=.979+.107*n+.015*g;
      let c=blend(0x264736,0xabb53c,.55+2*n+.31*g);
      if(water<0){r=.937;c=blend(0x135073,0x57c5ca,1+water*12)}
      else if(water<.035){r=mix(.937,r,water/.035);c=water<.015?0xc9b986:0x5c7944}
      for(let i=0;i<bowls.length;i++){
        const d=dist(v,bowls[i])*(i===0?.84:1)+.045*n+.021*g;
        if(d>.414)continue;
        if(d<.204){
          const pond=i!==0&&d<.145;
          return [pond?.889:.914+.03*g,pond?0x2e91a3:i===0?0x717b2c:0x678340];
        }
        const h=1.067+.34*n+.034*g;
        const ridge=d<.284?mix(.914,h,clamp((d-.204)*12.5)):mix(h,r,clamp((d-.284)*7.7));
        return [ridge,d<.28||d>.32&&d<.38?blend(0x54413c,0xaa907e,.48+g+.2*sin(ridge*128)):0x829e48,0,.74];
      }
      const mountain=max(0,1-dist(v,peak)*2.5+.21*g);
      if(mountain>0){
        r+=mountain*.255;
        c=mountain>.54?0xd9e9e1:mountain>.17?0x806d5f:c;
      }
      return [r,c,0,water<0?.1:.47];
    }
    globe(sample);
    for(let i=0;i<(fine?1060:410);i++){
      const v=direction(),r=sample(v)[0];
      if(r<.952||r>1.04||bowls.some(p=>dist(v,p)<.35)||noise(...mul(v,5))<.41)continue;
      const h=.045+rng()*.105;
      if(fine)cone(mul(v,r-.025),mul(v,r+h*.54),.008,.004,0x473629,4);
      const c=i%2?0x103f35:0x1b5741;
      cone(mul(v,r+.06*h),mul(v,r+h*.86),.27*h,0,c);
      if(fine)cone(mul(v,r+h*.46),mul(v,r+h*1.12),.218*h,0,0x2e6b4a);
    }
    const P=frame(bowls[0]);
    for(let i=0;i<8;i++){
      const a=i*2.4,x=.164*cos(a),y=.164*sin(a);
      cone(P(x,y,.868),P(x,y,.952),.043,.042,0x885639,4);
      cone(P(x,y,.952),P(x,y,.995),.065,.012,i%2?0x455662:0xad5029,4);
      cone(P(x,y,.95),P(x,y,.958),.044,.044,0xffac46,4,1);
    }
    // Rock strata at the impact basin and the observatory rim.
    const rockRng=randomSource(2631);
    for(let i=0;i<(fine?105:31);i++){
      const a=i*2.4,r=.307+.027*rockRng();
      const v=unit(P(r*cos(a),r*sin(a),.94)),h=sample(v)[0];
      const size=.011+.024*rockRng();
      cone(mul(v,h-.09),mul(v,h+.042*rockRng()),size*1.25,size,
           blend(0x5a4c48,0x83746e,rockRng()),5);
    }
    // Timber supports, landing pad and observatory.
    for(let j=0;j<4;j++){
      const x=.055*cos(j*TAU/4),y=.055*sin(j*TAU/4);
      cone(P(x-.04,y,.88),P(x-.04,y,1.136),.012,.009,0x805338);
      cone(P(x-.04,y,.94),P(-x-.04,-y,1.1),.008,.008,0xcca26a);
    }
    cone(P(-.04,0,1.131),P(-.04,0,1.153),.094,.094,0xc58545,10);
    cone(P(-.04,0,1.153),P(-.04,0,1.157),.063,.062,0x55473b,10);
    cone(P(.16,-.22,.89),P(.16,-.22,1.098),.08,.073,0x87583b,10);
    cone(P(.16,-.22,1.098),P(.16,-.22,1.15),.081,.038,0x467176,10);
    cone(P(.16,-.22,1.14),P(.245,-.22,1.214),.014,.022,0xddbd89);
    mast(unit([-.86,-.43,.36]),.98,.22);
    for(const v of [bowls[1],bowls[3],peak]){
      const Q=frame(v),h=v===peak?1.142:.94;
      tube([Q(0,0,h-.095),Q(0,0,h+.06),Q(.014,0,h+.147)],t=>.012+.015*t,0x9deaff,7,.6);
      for(let j=0;j<15;j++){
        const p=add(Q(.014,0,h+.169),mul(direction(),.056*rng()));
        cone(p,add(p,mul(v,.017)),.009,.004,0xc8fbff,4,.8);
      }
    }
  }
  // Intersect a set of spherical half-spaces. Each resulting cell gets
  // its own rim, exposed rock strata, underside and surface relief.
  function fragments(ice){
    const N=ice?19:46;
    const seeds=Array.from({length:N},(_,i)=>{
      const y=(i+.5)*2/N-1,a=i*2.39996,s=sqrt(1-y*y);
      return unit(add([s*sin(a),y,s*cos(a)],mul(direction(),.13)));
    });
    const hole=unit([-.29,-.08,1]);
    for(const [i,v] of seeds.entries()){
      if(ice?abs(v[2])>.835:dist(v,hole)<.46||i===5||i===16||i===21)continue;
      const P=frame(v);
      let poly=[P(-2,-2,1),P(2,-2,1),P(2,2,1),P(-2,2,1)];
      for(const b of seeds){
        if(b===v)continue;
        const axis=sub(v,b),out=[];
        poly.forEach((p,j)=>{
          const q=poly[(j+1)%poly.length],a=dot(p,axis),c=dot(q,axis);
          if(a>=0)out.push(p);
          if((a>=0)!==(c>=0))out.push(between(p,q,a/(a-c)));
        });
        poly=out;
      }
      const edge=[],steps=[1,2,6][quality];
      for(let k=0;k<poly.length;k++)for(let j=0;j<steps;j++)
        edge.push(unit(between(poly[k],poly[(k+1)%poly.length],j/steps)));
      const radius=ice?.84+.23*rng():.956+.067*rng(),width=ice?.75:.938;
      const surfaceColor=ice?[0x639dac,0x94c6e1,0x60a79c]:[0x494764,0x514962,0x615373,0x464560];
      const tint=surfaceColor[i%surfaceColor.length],layers=[2,4,8][quality];
      const jag=edge.map(()=>1+(rng()-.5)*(ice?.18:.063));
      let prev;
      for(let j=0;j<=layers;j++){
        const t=j/layers,colors=[];
        const ring=edge.map((p,k)=>{
          const q=unit(between(v,p,t*width*jag[k]));
          const f=fbm(...mul(q,6))-.5;
          const r=radius+(ice?.41:.195)*f-(ice?.14:.036)*t**5;
          const latitude=abs(q[1])-.31*f;
          const snow=!ice&&latitude>.78;
          colors.push(snow?blend(0x4085ce,0xd9e9e1,(latitude-.78)*10):blend(tint,ice?0xf4fbff:0xd7bdd4,.19+f*1.35));
          return point(mul(q,r));
        });
        if(j===1)ring.forEach((a,k)=>face(prev[0],a,ring[(k+1)%ring.length],colors[k],0,.6));
        else if(prev)strip(prev,ring,k=>colors[k],0,.6);
        prev=ring;
      }
      for(const [h,w,c] of (ice?[[.68,.87,0x648797],[.42,.5,0x273745]]:
          [[.91,.99,0x292d3d],[.86,.94,0x455068],[.76,.85,0x271e36],[.71,.77,0x141426]])){
        const ring=edge.map((p,k)=>point(mul(unit(between(v,p,width*w*jag[k])),h+.03*rng())));
        strip(prev,ring,c);
        prev=ring;
      }
      const center=point(mul(v,ice?.31:.64));
      prev.forEach((a,k)=>face(a,prev[(k+1)%prev.length],center,0x1c162b));
      for(let j=0;j<(ice?4:3);j++){
        const q=unit(between(v,edge[floor(rng()*edge.length)],rng()*.62));
        if(ice)cone(mul(q,radius-.17),add(mul(q,radius+.045+rng()*.17),mul(direction(),.1)),.11,.012,0x94c6e1,4);
        else cone(mul(q,.76),mul(q,.49+.16*rng()),.061,.006,0x8852d3,5,.52);
      }
    }
  }
  function hollow(){
    fragments(false);
    for(const sign of [-1,1]){
      const v=[0,sign,0],P=frame(v);
      cone(P(0,0,.82),P(0,0,1.02),.208,.14,0xccd7df,10);
      if(sign===1){
        cone(P(0,0,1.02),P(0,0,1.13),.119,.093,0x7c7268,10);
        cone(P(0,0,1.13),P(0,0,1.185),.11,.052,0x557f8a,10);
      }
    }
    for(let i=0;i<19;i++){
      const v=direction(),p=mul(v,1.06+rng()*.18);
      cone(p,add(p,mul(direction(),.075)),.024+rng()*.042,.013,0x766586,4);
    }
    // Fields of ice hang below the polar crust.
    const frost=randomSource(5408);
    for(const pole of [-1,1]){
      for(let i=0;i<(fine?120:32);i++){
        const a=i*2.4,r=.16+.55*frost(),p=[r*cos(a),pole*sqrt(1-r*r),r*sin(a)];
        cone(mul(p,.83),mul(p,.43+.25*frost()),.026+.061*frost(),.003,
             i%3?0x3862a0:0x669fcc,4,.3);
      }
    }
    // Broken interior walkways.
    for(let i=0;i<3;i++){
      const path=Array.from({length:23},(_,k)=>{
        const a=k*.068+i*2.1-.38;
        return [.593*sin(a),.24+.055*cos(2*a),.593*cos(a)];
      });
      tube(path,.022,0xa99279);
      for(let k=0;k<23;k+=5)cone(path[k],add(path[k],[0,.16,0]),.019,.024,0x786453);
    }
  }
  function bramble(){
    fragments(true);
    const core=topology[min(quality,1)];
    for(const sign of [-1,1]){
      const P=frame([0,0,sign]);
      for(let j=0;j<4;j++){
        const path=Array.from({length:45},(_,i)=>{
          const a=i*TAU/44,r=.39+.037*sin(5*a+j)+j*.035;
          return P(r*cos(a),r*sin(a),.54+j*.058+.072*cos(4*a+j));
        });
        tube(path,.072,j%2?0x403642:0x292330,6);
      }
      for(let j=0;j<16;j++){
        const a=j*TAU/16,r=.34;
        cone(P(.45*cos(a),.45*sin(a),.6),P(r*cos(a+.17),r*sin(a+.17),.89+.12*rng()),.071,0,0x7f6f71);
      }
    }
    const off=vertices.length;
    for(const p of core.points)point(mul(p,.564));
    for(const [a,b,c] of core.faces){
      const p=core.points[a],f=clamp((abs(p[2])-.72)*3.5);
      face(off+a,off+b,off+c,blend(0x171927,0xa3c9db,f*f),.76,.06);
    }
    for(const sign of [-1,1]){
      const P=frame([0,0,sign]);
      for(let i=0;i<7;i++){
        const a=i*2.4,r=.055*sqrt(i);
        const x=r*cos(a),y=r*sin(a);
        cone(P(x,y,.54),P(x,y,.58),.028,.016,0xefffff,6,1);
      }
    }
    function vine(p,d,len,r,depth){
      const bend=mul(direction(),.32),path=[];
      const steps=fine?7:4;
      for(let i=0;i<=steps;i++){
        const t=i/steps;
        path.push(add(p,mul(add(mul(d,t),mul(bend,sin(t*Math.PI))),len)));
      }
      tube(path,t=>r*(1-.68*t),k=>[0x231e1f,0x403732,0x635047,0x514a35,0x231e1f,0x514137][k],6);
      for(let i=1;i<=steps;i++){
        const axis=unit(add(direction(),mul(d,.76)));
        cone(path[i],add(path[i],mul(axis,r*(1.2+2*rng()))),r*.48,0,0x302524,4);
      }
      if(depth){
        vine(path[steps],unit(add(d,mul(direction(),1.04))),len*.66,r*.56,depth-1);
        vine(path[Math.round(steps*.625)],unit(add(d,mul(direction(),1.63))),len*.56,r*.52,depth-1);
      }else cone(path[steps],add(path[steps],mul(d,.12)),r*.42,0,0x897777);
    }
    for(let i=0;i<12;i++){
      const a=i*2.4,v=unit([cos(a),sin(a),i%2?.86:-.86]);
      vine(mul(v,.62),unit([cos(a+.55),sin(a+.55),v[2]*.6]),.51,.125,quality===0?1:2);
    }
  }
  function deep(){
    const storms=[[-.52,-.34,.82],[.56,.36,.75],[.27,-.69,-.62],[-.7,.58,-.4],[0,-1,0]].map(unit);
    const fields=storms.map((v,i)=>{
      const u=frame(v)(1,0,0);
      return {v,u,w:cross(v,u),size:i===4?.64:.31+.06*(i%2)};
    });
    const colors=[0x072427,0x0b413d,0x125e4c,0x358159,0x6b9b61,0x99bf7b,0xcce39c,0xe4efc3];
    globe(v=>{
      const [x,y,z]=v;
      const n=fbm(x*5,y*5,z*5),b=y*17+n*7+sin(z*6+x*4);
      let cloud=.46*n+.32*noise(x*8,b,z*8)+.23*(.5+.5*sin(b)),r=.96+.074*cloud;
      for(const {v:p,u,w,size} of fields){
        const d=dist(v,p)/size;
        if(d>=1.23)continue;
        const a=Math.atan2(dot(v,w),dot(v,u));
        const swirl=sin(a*3+13*d+n*4);
        const wall=.43+.28*swirl+.18*sin(16*d+n*4)+.3*n;
        cloud=mix(cloud,d<.22?.04:wall,clamp((1.23-d)*2.6));
        r+=.08*Math.exp(-((d-.36)**2)/.032)-.17*clamp(1-d/.31);
      }
      const f=clamp(cloud*6.6,0,6.99);
      return [r,blend(colors[floor(f)],colors[floor(f)+1],f%1),.26,.14];
    });
    for(const {v,size} of fields){
      const P=frame(v);
      // The cloud wall rolls into a recessed funnel at the centre.
      const sections=fine?18:7,segments=fine?48:16;
      let last;
      for(let k=0;k<=sections;k++){
        const t=k/sections;
        const ring=Array.from({length:segments},(_,j)=>{
          const a=j*TAU/segments,r=size*(.065+.245*t*t+.009*sin(6*a-11*t));
          return point(P(r*cos(a),r*sin(a),.822+.244*t+.008*cos(3*a-8*t)));
        });
        if(last)strip(last,ring,j=>blend(0x0c3836,0xaacc80,.83*t*t+.14*sin(5*j*TAU/segments-14*t)),.22,.28);
        last=ring;
      }
      for(let i=0;i<3;i++){
        const path=Array.from({length:41},(_,j)=>{
          const t=j/40,a=t*5.1+i*TAU/3,r=size*(.27+.6*t);
          return P(r*cos(a),r*sin(a),sqrt(1-r*r)+.067*(1-t)+.008*sin(16*t));
        });
        tube(path,t=>size*(.063-.061*t),i===1?0xbad58f:0x9cc57c,5,.35);
      }
    }
  }
  function comet(){
    globe(v=>{
      const [x,y,z]=v,n=fbm(...mul(v,5))-.5;
      const split=min(abs(x+.048*sin(y*12)+n*.17),abs(x-.75*y-.1)+max(0,-y));
      const cap=clamp(z*2+.19+n*2);
      const r=.807+.22*n+.32*max(0,-z)**3-.128*cap*clamp(1-7*split);
      const rock=blend(0x302c32,0x796f68,.52+n*2);
      const ice=blend(0x215c71,0xd9e9e1,split*9+n);
      return [r,blend(rock,ice,max(cap,clamp(-z+n))),0,.54];
    });
    for(let i=0;i<39;i++){
      const a=2.4*i,r=.71*sqrt((i+.3)/39);
      const p=[r*sin(a),r*cos(a),-.53];
      const tip=[p[0]*.92,p[1]*.92,-1.67+.84*r+.31*rng()];
      cone(p,tip,.097+rng()*.079,.012,[0x99c8df,0xc7e4ef,0x6095b5,0xe7fffd][i%4],5);
    }
  }
  function moon(){
    const pits=[unit([-.22,-.37,.9]),...Array.from({length:53},direction)].map((v,i)=>[v,i?.07+.19*rng():.49]);
    globe(v=>{
      const f=fbm(...mul(v,5))-.5;
      let r=.97+.166*f,c=blend(0x40404b,0x999995,.55+f*2.6);
      for(const [p,size] of pits){
        const d=dist(v,p)/size;
        if(d>1.22)continue;
        const wall=Math.exp(-((d-.85)**2)/.029);
        r+=size*(.189*wall-.37*clamp(1-d*d*1.8));
        c=blend(c,0x504e50,.66*clamp(1.7-2*d));
        c=blend(c,0xbabac0,wall*.8);
      }
      return [r,c,0,.49];
    });
    mast(unit([.62,-.65,.32]),.986,.18);
    const P=frame([0,1,0]);
    for(let i=0;i<4;i++){
      const x=.17*sin(i*TAU/4),y=.17*cos(i*TAU/4);
      cone(P(x,y,.87),P(x,y,1.08),.037,.019,0x664e3d);
      cone(P(x,y,1.08),P(x,y,1.12),.019,.008,0x74dbc5,5,.85);
    }
    tube(Array.from({length:33},(_,k)=>P(.16*sin(k*TAU/32),.16*cos(k*TAU/32),1.041)),.012,0xd2a569);
  }
  function lantern(){
    globe(v=>{
      const f=fbm(...mul(v,5)),s=abs(f-.47);
      return [.894+.1*f,s>.125?blend(0x8a2a14,0x391719,(s-.125)*6):blend(0xffdf54,0xff3910,s*8),s>.125?.39:.99,.28];
    });
    for(const v of [[-.32,-.48,.82],[.89,.3,.35],[-.73,.65,-.29],[.12,-.42,-1]].map(unit)){
      const P=frame(v),n=fine?36:18,offset=Array.from({length:n},()=>rng()-.5);
      let prev;
      for(const [r,h,c] of [[.54,.72,0x34181a],[.42,.91,0x362f2d],[.355,1.004,0x291921],[.28,1.15,0x443738],[.21,1.182,0x713328],[.158,1.084,0xee4517],[.13,1.04,0xff9215]]){
        const ring=offset.map((f,i)=>{
          const a=i*TAU/n,s=r*(1+.29*f+.06*sin(5*a+h*6));
          return point(P(s*cos(a),s*sin(a),h+f*.065));
        });
        if(prev)strip(prev,ring,i=>offset[i]>.36&&r>.24?0xff4b0e:c,r<.21?.95:.22);
        prev=ring;
      }
      cone(P(0,0,.9),P(0,0,1.048),.15,.141,0xffdb43,24,1);
    }
  }
  switch(id){
    case 1: case 2: twins(id===1);break;
    case 3: hearth();break;
    case 4: hollow();break;
    case 5: deep();break;
    case 6: bramble();break;
    case 7: comet();break;
    case 8: moon();break;
    case 9: lantern();break;
  }
  return {id,vertices:new Float32Array(vertices.flat()),faces:new Float32Array(triangles),
    view:new Float32Array(vertices.length*3)};
}

// Software 3D rasterizer. Each body has a local depth buffer so trees, shards,
// far-side terrain and rotating branches occlude one another at every angle.
// Both workers and the fallback use the same rasterizer. Only the visible
// tile crosses the worker boundary; geometry and scratch space stay local.
const workerMode=typeof document==='undefined';
if(workerMode){
  const meshes=new Map();
  self.onmessage=({data:job})=>{
    const {id,quality,radius,spin,rot,light,tint,extent}=job;
    const key=id*3+quality;
    if(!meshes.has(key))meshes.set(key,makeWorld(id,quality));
    const size=renderWorld(meshes.get(key),radius,spin,rot,.33*cos(id*1.7),light,tint,extent);
    const bytes=size*size*4;
    const data=job.buffer?.byteLength>=bytes?new Uint8ClampedArray(job.buffer,0,bytes):new Uint8ClampedArray(bytes);
    data.set(pixels.data.subarray(0,bytes));
    self.postMessage({size,data},[data.buffer]);
  };
}
let pixels,depth,rgba;
// A small repeating grain field generated once, independent of game data.
let grainField;
function prepareGrain(){
  grainField=new Float32Array(128**3);
  const rand=randomSource(4813),values=Float32Array.from({length:32**3},rand);
  for(let z=0,k=0;z<128;z++)for(let y=0;y<128;y++)for(let x=0;x<128;x++,k++){
    const x0=x>>2,y0=(y>>2)<<5,z0=(z>>2)<<10;
    const x1=(x0+1)&31,y1=(y0+32)&992,z1=(z0+1024)&31744;
    const a=(x&3)*.25,b=(y&3)*.25,c=(z&3)*.25;
    const l=mix(mix(values[x0+y0+z0],values[x1+y0+z0],a),mix(values[x0+y1+z0],values[x1+y1+z0],a),b);
    const h=mix(mix(values[x0+y0+z1],values[x1+y0+z1],a),mix(values[x0+y1+z1],values[x1+y1+z1],a),b);
    grainField[k]=mix(l,h,c)+.24*rand()-.62;
  }
}
function renderWorld(mesh,radius,spin,tilt,slope,light,tint,extent){
  const size=min(704,max(48,Math.ceil(radius*extent*2.12/16)*16)), half=size*.5;
  if(!pixels||depth.length<size*size){
    const capacity=max(256,size)**2;
    pixels={data:new Uint8ClampedArray(capacity*4)};
    depth=new Float32Array(capacity);
    rgba=new Uint32Array(pixels.data.buffer);
  }
  const stride=size,scale=half/extent;
  depth.fill(-Infinity,0,size*stride);rgba.fill(0,0,size*stride);
  const {vertices:v,faces:f,view:w}=mesh;
  const ct=cos(spin),st=sin(spin),ca=cos(tilt),sa=sin(tilt),cs=cos(slope),ss=sin(slope);
  for(let i=0;i<v.length;i+=3){
    const x=v[i]*ct+v[i+2]*st,z=v[i+2]*ct-v[i]*st,y=v[i+1]*ca-z*sa;
    w[i]=(x*cs-y*ss)*scale+half;w[i+1]=(y*cs+x*ss)*scale+half;w[i+2]=z*ca+v[i+1]*sa;
  }
  const back=[0,-.96,-.98,-1.14,-2,-.58,-2,-1.36,-.9,-.96][mesh.id];
  const lx=light[0]*cs+light[1]*ss,ly=light[1]*cs-light[0]*ss,lz=light[2];
  for(let j=0;j<f.length;j+=10){
    const a=f[j]*3,b=f[j+1]*3,c=f[j+2]*3;
    if(w[a+2]<back&&w[b+2]<back&&w[c+2]<back)continue;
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
    const lum=max(f[j+9],.27+.86*clamp(sun+.095)),rim=(1-abs(front))**3*(.09+.21*clamp(sun+.2));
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
  // Inverse-project the visible samples into model space. This gives
  // continuous grain across disjoint mesh islands, even without UVs.
  if(scale>92){
    if(!grainField)prepareGrain();
    const strength=[0,.17,.31,.26,.31,.23,.24,.19,.35,.29][mesh.id];
    const hz=[0,47,34,56,43,32,44,38,54,33][mesh.id];
    const step=max(1,Math.round(scale*.018)),dy=step*stride;
    const inv=hz/scale,stretch=mesh.id===2||mesh.id===1?6.2:4;
    const pad=max(step,floor(half-scale*(mesh.id===6?1.73:mesh.id===7?1.55:1.4)));
    for(let row=pad;row<size-pad;row++){
      const sy=(row-half)*inv;
      for(let col=pad,k=row*stride+pad;col<size-pad;col++,k++){
        const dz=depth[k];
        if(dz===-Infinity)continue;
        const sx=(col-half)*inv,x=sx*cs+sy*ss,y=sy*cs-sx*ss,z=dz*hz;
        const d=z*ca-y*sa,u=x*ct-d*st,v=y*ca+z*sa,w=x*st+d*ct;
        const j=((u*4+2048)&127)|(((v*stretch+2048)&127)<<7)|(((w*4+2048)&127)<<14);
        const threshold=dz+2.6/scale;
        const shade=(depth[k-step]>threshold)+(depth[k+step]>threshold)
          +(depth[k-dy]>threshold)+(depth[k+dy]>threshold);
        const f=1+strength*grainField[j]-.073*shade;
        const value=rgba[k];
        rgba[k]=0xff000000|(Math.min(255,((value>>16)&255)*f)<<16)
          |(Math.min(255,((value>>8)&255)*f)<<8)|Math.min(255,(value&255)*f);
      }
    }
  }
  // The central singularity is spherical. Depth-test its projected disc
  // against the near crust so that it appears only through actual gaps.
  if(mesh.id===4){
    const radius=scale*.338, reach=Math.ceil(radius*1.45);
    for(let dy=-reach;dy<=reach;dy++)for(let dx=-reach;dx<=reach;dx++){
      const k=(dy+half)*stride+dx+half;
      if(depth[k]>.36)continue;
      const r=sqrt(dx*dx+dy*dy)/radius;
      if(r<1)rgba[k]=0xff090305;
      else if(r<1.45){
        const g=1/(1+36*(r-1));
        const c=rgba[k];
        rgba[k]=0xff000000|(min(255,((c>>16)&255)+450*g)<<16)|(min(255,((c>>8)&255)+230*g)<<8)|min(255,(c&255)+332*g);
      }
    }
  }
  return size;
}
