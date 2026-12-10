/* Scene3D — 3D-рендер для «Симулятора ГАИшника» (Three.js r128, процедурные модели) */
(function(){
'use strict';
const T=THREE;
const ZS=0.11,XS=0.05,Z0=860;           // px -> метры
const S3={};S3.RADAR_X=200;
let renderer,scene,camera,canvas,sun,hemi,skyMat,snowPts,patrolLight,envRT;
let VIEW=0;                              // 0 — за спиной, 1 — от первого лица, 2 — обзор
const carMeshes=new Map(),pedMeshes=new Map();S3.carMeshes=carMeshes;
const paintCache={},paintMats=[],glassCache={};
const rndv=(a,b)=>a+Math.random()*(b-a);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
let seed=7;const sr=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646};
const srv=(a,b)=>a+sr()*(b-a);
S3.toWorld=(x,y)=>({x:(470-y)*XS,z:(x-Z0)*ZS});
S3.copSim=()=>S3.copS?{x:Z0+S3.copS.z/ZS,y:470-S3.copS.x/XS}:null;

/* ---------- текстуры ---------- */
function ctex(w,h,draw,rep){
  const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
  const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=8;
  if(rep){t.wrapS=t.wrapT=T.RepeatWrapping}
  return t;
}
function noise(g,w,h,n,a,col){for(let i=0;i<n;i++){g.fillStyle=col||(Math.random()<.5?`rgba(255,255,255,${a})`:`rgba(0,0,0,${a*2})`);g.fillRect(Math.random()*w,Math.random()*h,rndv(1,4),rndv(1,4))}}
function roadTex(){
  return ctex(1024,1024,(g,w,h)=>{
    g.clearRect(0,0,w,h);
    // колея
    for(const lx of [5.75,9.25,12.75,16.25]){const u=(lx-1)/17*w;for(const o of[-.85,.85]){const gr=g.createLinearGradient(u+o*60-30,0,u+o*60+30,0);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(.5,'rgba(10,10,12,.35)');gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.fillRect(u+o*60-30,0,60,h)}}
    // снег/каша у краёв
    for(const [x0,x1] of [[0,.9],[16.4,17]]){const a=x0/17*w,b=x1/17*w;for(let i=0;i<260;i++){g.fillStyle=`rgba(225,232,240,${rndv(.1,.45)})`;g.beginPath();g.ellipse(rndv(a,b),Math.random()*h,rndv(6,40),rndv(6,30),0,0,7);g.fill()}}
    const X=v=>(v-1)/17*w;
    g.fillStyle='#e8ecf0';g.fillRect(X(4.0)-5,0,10,h);                       // край обочины
    for(let k=0;k<4;k++){const y0=k*h/4;g.fillRect(X(7.5)-4,y0,8,h/4*.33);g.fillRect(X(14.5)-4,y0,8,h/4*.33)} // пунктир
    g.fillStyle='#e9b81d';g.fillRect(X(11)-9,0,5,h);g.fillRect(X(11)+4,0,5,h); // двойная
    g.fillStyle='#e8ecf0';g.fillRect(X(17.95)-5,0,10,h);
    // пятна снега на разметке
    for(let i=0;i<120;i++){g.fillStyle='rgba(60,64,70,.5)';g.fillRect(Math.random()*w,Math.random()*h,rndv(3,18),rndv(2,8))}
  },true);
}
function paveTex(){return ctex(512,512,(g,w,h)=>{g.fillStyle='#b9bfc7';g.fillRect(0,0,w,h);g.strokeStyle='rgba(0,0,0,.18)';g.lineWidth=2;for(let i=0;i<=8;i++){g.beginPath();g.moveTo(i*64,0);g.lineTo(i*64,h);g.stroke();g.beginPath();g.moveTo(0,i*64);g.lineTo(w,i*64);g.stroke()}
  noise(g,w,h,4000,.06);for(let i=0;i<70;i++){g.fillStyle=`rgba(250,252,255,${rndv(.5,.9)})`;g.beginPath();g.ellipse(Math.random()*w,Math.random()*h,rndv(20,80),rndv(10,40),Math.random()*3,0,7);g.fill()}},true)}
const wallImg=new Image();let wallReady=false;const facadeList=[];
wallImg.onload=()=>{wallReady=true;for(const f of facadeList){f.draw();f.map.needsUpdate=f.emis.needsUpdate=true;for(const c of f.clones)c.needsUpdate=true}};
wallImg.src='lib/tex/wall_diff.jpg';
function facadeTex(tint){
  // тайл = 12 м × 12 м: 4 окна × 4 этажа, панельный дом
  const cm=document.createElement('canvas'),ce=document.createElement('canvas');cm.width=cm.height=ce.width=ce.height=512;
  const gm=cm.getContext('2d'),ge=ce.getContext('2d');
  const rnds=[];for(let i=0;i<16;i++)rnds.push([Math.random(),Math.random(),Math.random()]);
  const draw=()=>{
    if(wallReady){gm.drawImage(wallImg,0,0,512,512)}else{gm.fillStyle='#bdb8ae';gm.fillRect(0,0,512,512)}
    gm.globalCompositeOperation='multiply';gm.globalAlpha=.9;gm.fillStyle=tint;gm.fillRect(0,0,512,512);gm.globalAlpha=1;gm.globalCompositeOperation='source-over';
    ge.fillStyle='#000';ge.fillRect(0,0,512,512);
    // стыки панелей
    gm.fillStyle='rgba(40,40,40,.35)';for(let i=0;i<4;i++){gm.fillRect(i*128-1,0,2,512);gm.fillRect(0,i*128-1,512,2)}
    for(let r=0;r<4;r++)for(let c=0;c<4;c++){
      const x=c*128,y=r*128,rr=rnds[r*4+c],lit=rr[0]<.45;
      // грязь под окном
      const gd=gm.createLinearGradient(0,y+88,0,y+128);gd.addColorStop(0,'rgba(30,25,20,0)');gd.addColorStop(1,'rgba(30,25,20,.28)');gm.fillStyle=gd;gm.fillRect(x+22,y+88,84,40);
      if(c%2===1){ // остеклённый балкон
        gm.fillStyle='#e8e8e4';gm.fillRect(x+10,y+30,108,80);
        const bg=gm.createLinearGradient(0,y+34,0,y+106);bg.addColorStop(0,'#7e93a8');bg.addColorStop(1,'#34414f');gm.fillStyle=bg;gm.fillRect(x+14,y+34,100,72);
        gm.fillStyle='#e8e8e4';for(let k=1;k<4;k++)gm.fillRect(x+14+k*25-1.5,y+34,3,72);
        gm.fillStyle='rgba(255,255,255,.14)';gm.fillRect(x+14,y+34,100,22);
        if(lit){ge.fillStyle=rr[1]<.5?'#ffd48a':'#fff0cc';ge.fillRect(x+14,y+34,100,72)}
      }else{ // обычное окно с белой рамой
        gm.fillStyle='#f2f2ee';gm.fillRect(x+28,y+26,72,88);
        const wg=gm.createLinearGradient(0,y+32,0,y+108);wg.addColorStop(0,'#8fa3b7');wg.addColorStop(1,'#2d3947');gm.fillStyle=wg;gm.fillRect(x+34,y+32,60,76);
        gm.fillStyle='#f2f2ee';gm.fillRect(x+62,y+32,4,76);gm.fillRect(x+34,y+66,60,4);
        gm.fillStyle='rgba(255,255,255,.18)';gm.fillRect(x+34,y+32,60,18);
        gm.fillStyle='rgba(255,255,255,.55)';gm.fillRect(x+24,y+112,80,5);
        if(lit){ge.fillStyle=rr[1]<.5?'#ffd48a':'#fff0cc';ge.fillRect(x+34,y+32,60,76)}
        if(rr[2]<.3){gm.fillStyle='rgba(220,200,170,.55)';gm.fillRect(x+34,y+32,28,76)} // занавеска
      }
    }
  };
  draw();
  const mk=c=>{const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=8;t.wrapS=t.wrapT=T.RepeatWrapping;return t};
  const f={map:mk(cm),emis:mk(ce),clones:[],draw};facadeList.push(f);return f;
}
function glowTex(){return ctex(128,128,(g,w,h)=>{const gr=g.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.25,'rgba(255,255,255,.5)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128)})}
const plateCache={};
function plateTex(str,dirty){
  const key=str+(dirty?'d':'');if(plateCache[key])return plateCache[key];
  const t=ctex(512,112,(g,w,h)=>{
    g.fillStyle='#f4f4f0';g.fillRect(0,0,w,h);g.strokeStyle='#111';g.lineWidth=7;g.strokeRect(5,5,w-10,h-10);
    const [main,reg]=str.split(' ');g.fillStyle='#111';g.font='bold 76px Arial, sans-serif';g.textBaseline='middle';g.textAlign='left';
    g.fillText(main.replace(/■/g,' '),22,h/2+4);g.font='bold 54px Arial';g.fillText(reg||'',w-120,h/2-6);
    g.font='bold 16px Arial';g.fillText('RUS',w-60,h-22);g.fillStyle='#0a4aa8';g.fillRect(w-30,h-26,16,6);g.fillStyle='#d52b1e';g.fillRect(w-30,h-20,16,6);
    if(dirty||str.indexOf('■')>=0){for(let i=0;i<260;i++){g.fillStyle=`rgba(${70+Math.random()*30|0},${52+Math.random()*20|0},38,${rndv(.5,.95)})`;g.beginPath();g.arc(Math.random()*w*.7+20,Math.random()*h,rndv(3,12),0,7);g.fill()}}
  });
  plateCache[key]=t;return t;
}
let GLOW;

/* ---------- материалы ---------- */
function paint(col){
  if(paintCache[col])return paintCache[col];
  const m=new T.MeshPhysicalMaterial({color:col,metalness:.4,roughness:.38,clearcoat:.8,clearcoatRoughness:.12,envMapIntensity:.7,side:T.DoubleSide});
  paintCache[col]=m;paintMats.push(m);return m;
}
function glass(tint){
  const k=tint?'t':'n';if(glassCache[k])return glassCache[k];
  const m=new T.MeshPhysicalMaterial({color:tint?0x020305:0x0c141c,metalness:.25,roughness:.12,envMapIntensity:.55,side:T.DoubleSide,transparent:true,opacity:tint?.98:.93});
  glassCache[k]=m;paintMats.push(m);return m;
}
const M=(c,r=.7,m=0)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:m});
const rubber=M(0x0e0f11,.9),dark=M(0x111317,.6),chrome=new T.MeshStandardMaterial({color:0xc8ccd2,roughness:.25,metalness:.9}),plastic=M(0x1b1d21,.55);

/* ---------- спецификации моделей ---------- */
// L,W,H — габариты, belt — линия окон, deck — багажник, hood — капот, rb/rr/rf/fb — доли длины (заднее стекло, крыша, ветровое), r — радиус колеса
const SP={
 'Lada Vesta':{k:'car',L:4.41,W:1.76,H:1.50,belt:.98,deck:.98,hood:.88,rb:.17,rr:.32,rf:.60,fb:.72,r:.33},
 'Lada Granta':{k:'car',L:4.26,W:1.70,H:1.50,belt:.96,deck:.97,hood:.88,rb:.18,rr:.30,rf:.58,fb:.70,r:.32},
 'Kia Rio':{k:'car',L:4.40,W:1.74,H:1.47,belt:.95,deck:.95,hood:.84,rb:.17,rr:.32,rf:.60,fb:.72,r:.32},
 'Hyundai Solaris':{k:'car',L:4.41,W:1.73,H:1.47,belt:.95,deck:.95,hood:.84,rb:.17,rr:.32,rf:.60,fb:.72,r:.32},
 'Skoda Octavia':{k:'car',L:4.69,W:1.83,H:1.47,belt:.96,deck:1.0,hood:.86,rb:.05,rr:.24,rf:.58,fb:.70,r:.34},
 'Toyota Camry':{k:'car',L:4.88,W:1.84,H:1.45,belt:.96,deck:.98,hood:.86,rb:.18,rr:.34,rf:.60,fb:.72,r:.34},
 'ВАЗ-2107':{k:'car',L:4.14,W:1.62,H:1.43,belt:.92,deck:.98,hood:.90,rb:.15,rr:.18,rf:.60,fb:.64,r:.30,boxy:1},
 'ГАЗ-31105 «Волга»':{k:'car',L:4.88,W:1.80,H:1.48,belt:.98,deck:1.0,hood:.92,rb:.16,rr:.22,rf:.60,fb:.67,r:.33,boxy:1},
 'Mercedes E200':{k:'car',L:4.95,W:1.85,H:1.45,belt:.96,deck:1.0,hood:.88,rb:.16,rr:.33,rf:.61,fb:.73,r:.35},
 'BMW 520d':{k:'car',L:4.95,W:1.87,H:1.47,belt:.98,deck:1.0,hood:.90,rb:.15,rr:.32,rf:.60,fb:.73,r:.35},
 'Skoda Rapid':{k:'car',L:4.48,W:1.71,H:1.46,belt:.95,deck:.97,hood:.86,rb:.06,rr:.24,rf:.58,fb:.70,r:.32},
 'Chery Arrizo 8':{k:'car',L:4.78,W:1.83,H:1.46,belt:.96,deck:.97,hood:.86,rb:.16,rr:.33,rf:.60,fb:.72,r:.33},
 'Lada Kalina':{k:'car',L:3.89,W:1.70,H:1.50,belt:.98,deck:1.0,hood:.88,rb:.03,rr:.12,rf:.58,fb:.70,r:.30},
 'Renault Sandero':{k:'car',L:4.06,W:1.75,H:1.55,belt:1.0,deck:1.0,hood:.88,rb:.03,rr:.10,rf:.60,fb:.72,r:.31},
 'VW Polo':{k:'car',L:4.07,W:1.75,H:1.47,belt:.96,deck:.98,hood:.86,rb:.03,rr:.12,rf:.60,fb:.72,r:.31},
 'Daewoo Matiz':{k:'car',L:3.5,W:1.5,H:1.5,belt:.98,deck:1.0,hood:.88,rb:.02,rr:.08,rf:.62,fb:.76,r:.27},
 'Ford Focus':{k:'car',L:4.36,W:1.82,H:1.48,belt:.96,deck:.98,hood:.86,rb:.03,rr:.14,rf:.60,fb:.72,r:.32},
 'Lada Priora':{k:'car',L:4.2,W:1.68,H:1.42,belt:.94,deck:.97,hood:.87,rb:.03,rr:.12,rf:.60,fb:.71,r:.31},
 'ВАЗ-2109':{k:'car',L:4.0,W:1.65,H:1.4,belt:.92,deck:.95,hood:.86,rb:.04,rr:.10,rf:.60,fb:.70,r:.29},
 'Haval Jolion':{k:'car',L:4.47,W:1.84,H:1.64,belt:1.02,deck:1.04,hood:.92,rb:.03,rr:.10,rf:.64,fb:.76,r:.36},
 'Lada Niva':{k:'car',L:3.74,W:1.68,H:1.64,belt:1.02,deck:1.04,hood:.96,rb:.04,rr:.06,rf:.66,fb:.70,r:.34,boxy:1},
 'УАЗ Патриот':{k:'car',L:4.13,W:1.90,H:1.92,belt:1.12,deck:1.14,hood:1.08,rb:.03,rr:.05,rf:.66,fb:.70,r:.40,boxy:1},
 'Toyota RAV4':{k:'car',L:4.6,W:1.855,H:1.69,belt:1.03,deck:1.05,hood:.95,rb:.03,rr:.10,rf:.65,fb:.77,r:.36},
 'Hyundai Creta':{k:'car',L:4.3,W:1.79,H:1.63,belt:1.02,deck:1.03,hood:.92,rb:.03,rr:.10,rf:.64,fb:.76,r:.35},
 'Kia Sportage':{k:'car',L:4.5,W:1.85,H:1.66,belt:1.02,deck:1.04,hood:.94,rb:.03,rr:.10,rf:.64,fb:.76,r:.36},
 'Nissan X-Trail':{k:'car',L:4.65,W:1.82,H:1.71,belt:1.03,deck:1.05,hood:.95,rb:.03,rr:.10,rf:.65,fb:.77,r:.36},
 'Toyota Land Cruiser':{k:'car',L:4.95,W:1.98,H:1.95,belt:1.18,deck:1.2,hood:1.12,rb:.03,rr:.07,rf:.68,fb:.73,r:.42,boxy:1},
 'Haval H6':{k:'car',L:4.65,W:1.89,H:1.7,belt:1.04,deck:1.06,hood:.95,rb:.03,rr:.10,rf:.65,fb:.77,r:.36},
 'ГАЗель Next':{k:'van',L:5.6,W:2.05,H:2.3,r:.37},'ГАЗель':{k:'van',L:5.5,W:2.0,H:2.2,r:.36},
 'Ford Transit':{k:'van',L:5.5,W:2.06,H:2.2,r:.36},'Mercedes Sprinter':{k:'van',L:5.9,W:2.0,H:2.5,r:.38},
 'КАМАЗ':{k:'truck',L:8.0,W:2.5,H:3.2,r:.52},'МАЗ':{k:'truck',L:8.2,W:2.5,H:3.3,r:.52},'Volvo FH':{k:'truck',L:9.0,W:2.55,H:3.4,r:.52},'ГАЗон Next':{k:'truck',L:6.8,W:2.35,H:2.9,r:.45},
 'ЛиАЗ':{k:'bus',L:11.5,W:2.55,H:3.0,r:.5},'ПАЗ':{k:'bus',L:7.6,W:2.4,H:2.9,r:.45},'МАЗ-103':{k:'bus',L:12.0,W:2.55,H:3.0,r:.5}
};
const DEFAULT={car:'Lada Vesta',van:'ГАЗель Next',truck:'КАМАЗ',bus:'ЛиАЗ'};
function specFor(c){
  const nm=c.model.replace('Такси · ','');
  let sp=SP[nm];
  if(!sp){const k=c.type==='van'?'van':c.type==='truck'?'truck':c.type==='bus'?'bus':'car';sp=SP[DEFAULT[k]]}
  return sp;
}

/* ---------- построение машин ---------- */
function extrude(shape,depth,bev){
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:bev,bevelSize:bev,bevelSegments:8,curveSegments:16});
  g.translate(0,0,-depth/2);g.rotateY(-Math.PI/2);return g;   // длина -> +Z, ширина -> X
}
function quadGeo(a,b,c,d){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c,...d],3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g}
function box(w,h,d,mat,x,y,z,parent){const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;if(parent)parent.add(m);return m}
/* ---- слияние геометрии (меньше draw-calls) ---- */
function mergeGeoms(list){
  let n=0;for(const g of list)n+=g.attributes.position.count;
  const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2);let o=0,hasUV=false;
  for(const g of list){const c=g.attributes.position.count;pos.set(g.attributes.position.array,o*3);nor.set(g.attributes.normal.array,o*3);if(g.attributes.uv){uv.set(g.attributes.uv.array,o*2);hasUV=true}o+=c}
  const m=new T.BufferGeometry();m.setAttribute('position',new T.BufferAttribute(pos,3));m.setAttribute('normal',new T.BufferAttribute(nor,3));if(hasUV)m.setAttribute('uv',new T.BufferAttribute(uv,2));return m;
}
function addGeo(arr,geo,x,y,z,s,sy,sz){const m=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(s,sy==null?s:sy,sz==null?s:sz));const g2=geo.index?geo.toNonIndexed():geo.clone();if(!g2.attributes.normal)g2.computeVertexNormals();g2.applyMatrix4(m);arr.push(g2)}
function bakeParent(parent){
  const buckets=new Map();
  for(const ch of parent.children.slice()){
    if(!ch.isMesh)continue;
    if(!ch.visible){parent.remove(ch);continue}
    if(ch.userData.side!==undefined||ch.userData.keep)continue;
    ch.updateMatrix();
    const g=ch.geometry.index?ch.geometry.toNonIndexed():ch.geometry.clone();if(!g.attributes.normal)g.computeVertexNormals();g.applyMatrix4(ch.matrix);
    const k=ch.material.uuid;if(!buckets.has(k))buckets.set(k,{mat:ch.material,list:[],meshes:[]});const b=buckets.get(k);b.list.push(g);b.meshes.push(ch);
  }
  for(const b of buckets.values()){
    if(b.meshes.length<2)continue;
    for(const m of b.meshes)parent.remove(m);
    parent.add(new T.Mesh(mergeGeoms(b.list),b.mat));
  }
}
function bakeVehicle(g){
  const u=g.userData;bakeParent(u.inner);for(const w of u.wheels)bakeParent(w);
  g.traverse(o=>{if(!o.isMesh)return;const m=o.material;let c=!!(m&&m.isMeshPhysicalMaterial&&!m.transparent);if(!c&&o.geometry){o.geometry.computeBoundingSphere();c=o.geometry.boundingSphere.radius>1.4&&!(m&&m.transparent)}o.castShadow=c});
}
const ARCH=new T.MeshBasicMaterial({color:0x050607,side:T.DoubleSide});
function addWheel(parent,x,y,z,r,wheels,side){
  const w=new T.Group();w.position.set(x,y,z);
  const tire=new T.Mesh(new T.CylinderGeometry(r,r,.23,24),rubber);tire.rotation.z=Math.PI/2;tire.castShadow=true;w.add(tire);
  const rim=new T.Mesh(new T.CylinderGeometry(r*.62,r*.62,.235,18),chrome);rim.rotation.z=Math.PI/2;w.add(rim);
  const hub=new T.Mesh(new T.CylinderGeometry(r*.2,r*.2,.25,10),dark);hub.rotation.z=Math.PI/2;w.add(hub);
  for(let i=0;i<5;i++){const sp=new T.Mesh(new T.BoxGeometry(.24,r*.1,r*1.1),dark);sp.rotation.x=i*Math.PI*2/5;w.add(sp)}
  parent.add(w);wheels.push(w);
  // арка
  const arch=new T.Mesh(new T.CircleGeometry(r*1.22,20),ARCH);
  arch.rotation.y=Math.PI/2;arch.position.set(x+(x>0?.115:-.115)*1.02-(x>0?.01:-.01),y,z);
  parent.add(arch);
}
function buildCarBody(c,sp,col,flags){
  const g=new T.Group(),inner=new T.Group();g.add(inner);
  const L=sp.L,W=sp.W,H=sp.H,cl=.17,belt=sp.belt,deck=sp.deck,hood=sp.hood;
  const P=u=>u-L/2;
  const pm=paint(col),gm=glass(flags.tint);
  const wheels=[];
  // нижняя часть кузова
  const sh=new T.Shape();
  sh.moveTo(P(.02),cl+.3);sh.lineTo(P(.02),deck-.14);sh.quadraticCurveTo(P(.02),deck,P(.14),deck);
  sh.lineTo(P(sp.rb*L),deck);sh.lineTo(P(sp.fb*L),belt);
  sh.lineTo(P(L*.82),hood+.02);sh.quadraticCurveTo(P(L-.25),hood,P(L-.08),hood-.12);sh.quadraticCurveTo(P(L-.02),hood-.18,P(L-.02),hood-.34);
  sh.lineTo(P(L-.02),cl+.42);sh.lineTo(P(L-.14),cl+.16);sh.lineTo(P(.2),cl+.13);sh.lineTo(P(.02),cl+.3);
  const body=new T.Mesh(extrude(sh,W-.36,.18),pm);body.castShadow=true;inner.add(body);
  // надстройка
  const gw=W*.8,A=[sp.rb*L+.02,belt],B=[sp.rr*L+.03,H-.04],C=[sp.rf*L-.03,H-.04],D=[sp.fb*L-.04,belt];
  const gs=new T.Shape();gs.moveTo(P(A[0]),A[1]);gs.lineTo(P(B[0]),B[1]);gs.lineTo(P(C[0]),C[1]);gs.lineTo(P(D[0]),D[1]);gs.closePath();
  const gh=new T.Mesh(extrude(gs,gw-.1,.04),pm);gh.castShadow=true;inner.add(gh);
  // крыша
  const roof=new T.Mesh(new T.BoxGeometry(gw+.02,.045,Math.max(.1,(sp.rf-sp.rr)*L)),pm);roof.position.set(0,H-.02,P((sp.rf+sp.rr)/2*L));roof.castShadow=true;inner.add(roof);
  // стёкла
  const hw=gw/2+.012;
  const topAt=u=>{const rb=sp.rb*L,rr=sp.rr*L,rf=sp.rf*L,fb=sp.fb*L;if(u<=rr)return belt+(H-.06-belt)*clamp((u-rb)/Math.max(.01,rr-rb),0,1);if(u<=rf)return H-.06;return H-.06-(H-.06-belt)*clamp((u-rf)/Math.max(.01,fb-rf),0,1)};
  const win=(u0,u1)=>{const pts=[[u0,belt+.06]];const mids=[sp.rr*L,sp.rf*L].filter(m=>m>u0+.05&&m<u1-.05);pts.push([u0,topAt(u0)-.03]);mids.forEach(m=>pts.push([m,H-.1]));pts.push([u1,topAt(u1)-.03]);pts.push([u1,belt+.06]);
    const s=new T.Shape();pts.forEach((p,i)=>i?s.lineTo(P(p[0]),p[1]):s.moveTo(P(p[0]),p[1]));s.closePath();
    for(const sd of[-1,1]){const geo=new T.ShapeGeometry(s);geo.rotateY(-Math.PI/2);const m=new T.Mesh(geo,gm);m.position.x=sd*hw;inner.add(m)}};
  const rbL=sp.rb*L+.12,fbL=sp.fb*L-.14,mid=(sp.rr+sp.rf)/2*L+.05;
  win(rbL+.05,mid-.04);win(mid+.04,fbL-.02);
  const q=(u1,y1,u2,y2,w2,off)=>{const m=new T.Mesh(quadGeo([-w2,y1,P(u1)],[w2,y1,P(u1)],[w2,y2,P(u2)],[-w2,y2,P(u2)]),gm);m.position.z=off;inner.add(m)};
  q(sp.fb*L-.01,belt+.02,sp.rf*L-.02,H-.07,hw-.05,.012);
  q(sp.rb*L+.03,belt+.02,sp.rr*L+.01,H-.07,hw-.05,-.012);
  // колёса
  const r=sp.r,wx=W/2-.115,az=[P(.95),P(L-.9)];
  for(const sd of[-1,1])for(const z of az)addWheel(inner,sd*wx,r,z,r,wheels);
  // свет
  const headM=new T.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb0,emissiveIntensity:.25});
  const headDark=new T.MeshStandardMaterial({color:0x2a2d31,roughness:.4});
  const tailM=new T.MeshStandardMaterial({color:0x8a0d0d,emissive:0xff1a1a,emissiveIntensity:.5});
  const hl=[];
  for(const sd of[-1,1]){
    const broken=flags.light&&sd===1;
    const h=box(.3,.1,.06,broken?headDark:headM,sd*(W*.34),hood-.2,P(L)+.0,inner);hl.push(h);
    box(.18,.05,.05,broken?headDark:headM,sd*(W*.34),hood-.3,P(L)-.01,inner);
    box(.28,.12,.05,tailM,sd*(W*.38),deck-.18,P(0)+.0,inner);
  }
  box(W*.5,.14,.05,dark,0,hood-.28,P(L)-.01,inner);                   // решётка
  box(W*.96,.1,.14,plastic,0,cl+.3,P(L)-.04,inner);box(W*.96,.1,.14,plastic,0,cl+.3,P(0)+.04,inner); // бамперы
  box(W*.9,.06,.06,chrome,0,cl+.2,P(L)+.0,inner);
  // зеркала
  for(const sd of[-1,1])box(.1,.1,.2,pm,sd*(W/2+.07),belt+.1,P(sp.fb*L)-.2,inner);
  // швы дверей, ручки, молдинг
  for(const sd of[-1,1]){for(const uu of[sp.rb*L+.55,(sp.rr+sp.rf)/2*L+.05,sp.fb*L-.12]){box(.006,belt-cl-.38,.012,dark,sd*(W/2+.002),(belt+cl)/2-.02,P(uu),inner)}
    box(.01,.03,.14,chrome,sd*(W/2+.006),belt-.1,P((sp.rr+sp.rf)/2*L-.25),inner);box(.01,.03,.14,chrome,sd*(W/2+.006),belt-.1,P(sp.fb*L-.55),inner);
    box(.008,.02,L*.7,chrome,sd*(W/2+.004),belt-.02,P(L*.5),inner);box(.012,.05,L*.55,plastic,sd*(W/2+.004),cl+.3,P(L*.5),inner)}
  // номера
  const pf=new T.Mesh(new T.PlaneGeometry(.52,.11),new T.MeshStandardMaterial({map:plateTex(flags.plateShown,flags.dirty),roughness:.5}));
  pf.position.set(0,cl+.42,P(L)+.015);inner.add(pf);
  const pr=pf.clone();pr.rotation.y=Math.PI;pr.position.set(0,deck-.35,P(0)-.015);inner.add(pr);
  // грязь
  if(flags.dirty){for(let i=0;i<14;i++){const m=new T.Mesh(new T.CircleGeometry(rndv(.04,.12),8),new T.MeshBasicMaterial({color:0x4a3828,transparent:true,opacity:.55,side:T.DoubleSide}));m.position.set(rndv(-W*.45,W*.45),rndv(.35,.6),P(0)-.012);inner.add(m)}}
  // поворотники
  const sig=[];
  const sigM=new T.MeshBasicMaterial({color:0xffb000});
  for(const sd of[-1,1])for(const e of[P(L)-.02,P(0)+.02]){const s=box(.16,.06,.06,sigM,sd*(W/2-.1),hood-.34,e,inner);s.visible=false;s.userData.side=sd;sig.push(s)}
  // дополнения по типу/виду
  if(flags.taxi){box(.5,.16,.22,M(0xfff3a0,.4),0,H+.1,P(.46*L),inner).material.emissive=new T.Color(0x665500);
    for(let i=0;i<10;i++)if(i%2===0)box(.18,.05,.01,dark,-W/2+.05+i*.0,hood-.65,P(L*.5),inner).visible=false;
    // шашечки по бокам
    for(const sd of[-1,1])for(let i=0;i<8;i++)box(.012,.07,.2,i%2?dark:M(0xffffff,.5),sd*(W/2+.0),belt-.18+(i%2)*.0,P(L*.30+i*.2),inner)}
  if(flags.light&&0){}
  if(flags.kind==='vip'){const b=box(.18,.1,.2,M(0x3b6cf0,.3),0,H+.07,P(.46*L),inner);b.userData.flash=1;flags.flash=[b]}
  if(flags.kind==='patrol'){
    // сине-белая ливрея
    const stripe=M(0x1d4ed8,.35);for(const sd of[-1,1]){box(.012,.28,L*.74,stripe,sd*(W/2+.003),belt-.28,P(L*.5),inner);box(.012,.05,L*.74,M(0xdc2626,.35),sd*(W/2+.004),belt-.12,P(L*.5),inner)}
    box(W*.9,.012,L*.2,stripe,0,hood+.018,P(L*.86),inner);
    const bar=box(1.0,.1,.28,M(0x222,.5),0,H+.06,P(.46*L),inner);
    const lr=box(.4,.12,.26,new T.MeshStandardMaterial({color:0xff2222,emissive:0xff2222,emissiveIntensity:2}),-.28,H+.1,P(.46*L),inner);
    const lb=box(.4,.12,.26,new T.MeshStandardMaterial({color:0x2255ff,emissive:0x2255ff,emissiveIntensity:2}),.28,H+.1,P(.46*L),inner);
    flags.lights=[lr,lb];
  }
  g.userData={inner,wheels,hl,tailM,headM,sig,sp,col,flags,pm};
  g.traverse(o=>{if(o.isMesh)o.receiveShadow=false});
  return g;
}
/* ---- плавный кузов легковых (лофт сечений) ---- */
function smoothArr(a,k){for(let it=0;it<k;it++){const b=a.slice();for(let i=1;i<a.length-1;i++)b[i]=(a[i-1]+a[i]*2+a[i+1])/4;a=b}return a}
function polyAt(pts,u){for(let i=0;i<pts.length-1;i++){if(u<=pts[i+1][0]){const t=(u-pts[i][0])/Math.max(1e-6,pts[i+1][0]-pts[i][0]);return pts[i][1]+(pts[i+1][1]-pts[i][1])*clamp(t,0,1)}}return pts[pts.length-1][1]}
function loft(st,N,opt){
  opt=opt||{};const a0=opt.a0!=null?opt.a0:0,a1=opt.a1!=null?opt.a1:Math.PI*2,closed=!opt.open,sc=opt.scale||1;
  const pos=[],idx=[],M=opt.open?N+1:N;
  for(const s of st){const ym=(s.yb+s.yt)/2,h=(s.yt-s.yb)/2,e=2/s.n;
    for(let i=0;i<M;i++){const th=a0+(a1-a0)*(opt.open?i/N:i/N),c=Math.cos(th),sn=Math.sin(th);
      pos.push(Math.sign(c)*Math.pow(Math.abs(c),e)*s.w*sc,ym+Math.sign(sn)*Math.pow(Math.abs(sn),e)*h*sc+(sc>1?.004:0),s.z)}}
  for(let k=0;k<st.length-1;k++)for(let i=0;i<(opt.open?N:M);i++){const a=k*M+i,b=k*M+(i+1)%M,c2=(k+1)*M+i,d2=(k+1)*M+(i+1)%M;idx.push(a,c2,b,b,c2,d2)}
  if(closed){for(const [k,flip] of [[0,0],[st.length-1,1]]){const s=st[k],ci=pos.length/3;pos.push(0,(s.yb+s.yt)/2,s.z);for(let i=0;i<M;i++){const a=k*M+i,b=k*M+(i+1)%M;flip?idx.push(a,ci,b):idx.push(a,b,ci)}}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
function bar(p1,p2,th,mat,parent){const a=new T.Vector3(...p1),b=new T.Vector3(...p2),len=a.distanceTo(b);const m=new T.Mesh(new T.BoxGeometry(th,th,len),mat);m.position.copy(a).add(b).multiplyScalar(.5);m.lookAt(b);m.castShadow=true;parent.add(m);return m}
function buildCarBody2(c,sp,col,flags){
  const g=new T.Group(),inner=new T.Group();g.add(inner);
  const L=sp.L,W=sp.W,H=sp.H,cl=.15,belt=sp.belt,deck=sp.deck,hood=sp.hood,P=u=>u-L/2;
  const pm=paint(col),gm=glass(flags.tint),wheels=[];
  const gp=gm.clone();gp.side=T.DoubleSide;
  // нижняя часть
  const top=[[0,deck-.14],[.15,deck-.03],[sp.rb*L,deck],[sp.fb*L,belt],[L*.8,hood+.01],[L-.35,hood-.04],[L-.08,hood-.1],[L,hood-.2]];
  const us=[];for(let i=0;i<=48;i++)us.push(L*(.5-.5*Math.cos(i/48*Math.PI)));
  const ys=smoothArr(us.map(u=>polyAt(top,u)),4);
  const lower=us.map((u,i)=>{const e=Math.min(u,L-u),k=clamp(e/.45,0,1),r2=Math.sqrt(1-Math.pow(1-k,2));
    const wf=u>L*.6?1-.1*clamp((u-L*.6)/(L*.4),0,1):1-.04*clamp((L*.4-u)/(L*.4),0,1);
    const yb=cl+.12+(1-k)*.1;return{z:P(u),w:W/2*wf*(.82+.18*r2),yb,yt:Math.max(ys[i]-(1-k)*.06,yb+.25),n:4.4}});
  const body=new T.Mesh(loft(lower,28),pm);body.castShadow=true;inner.add(body);
  // остекление
  const gu0=sp.rb*L+.06,gu1=sp.fb*L-.06;
  const rp=[[gu0,belt-.02],[sp.rr*L,H-.03],[sp.rf*L,H-.03],[gu1,belt-.02]];
  const gus=[];for(let i=0;i<=34;i++)gus.push(gu0+(gu1-gu0)*(.5-.5*Math.cos(i/34*Math.PI)));
  const gy=smoothArr(gus.map(u=>polyAt(rp,u)),3);
  const green=gus.map((u,i)=>{const e=Math.min(u-gu0,gu1-u),k=clamp(e/.3,0,1);return{z:P(u),w:W/2*.87*(.62+.38*Math.sqrt(k)),yb:belt-.05,yt:gy[i],n:2.7}});
  const gh=new T.Mesh(loft(green,28),gp);inner.add(gh);
  // крыша окрашенная
  const iR=gus.findIndex(u=>u>=sp.rr*L-.2),iF=gus.length-1-[...gus].reverse().findIndex(u=>u<=sp.rf*L+.2);
  const roof=new T.Mesh(loft(green.slice(iR,iF+1),28,{open:true,a0:Math.PI*.2,a1:Math.PI*.8,scale:1.012}),new T.MeshPhysicalMaterial({color:col,metalness:.4,roughness:.38,clearcoat:.8,side:T.DoubleSide}));roof.castShadow=true;inner.add(roof);paintMats.push(roof.material);
  // стойки
  const wb=W/2*.87*.99,wt=W/2*.87*.55,mid=(sp.rr+sp.rf)/2*L+.05;
  for(const sd of[-1,1]){
    bar([sd*wb,belt,P(gu1)],[sd*wt,H-.05,P(sp.rf*L+.02)],.07,pm,inner);
    bar([sd*wb,belt,P(gu0)],[sd*wt,H-.05,P(sp.rr*L-.02)],.14,pm,inner);
    bar([sd*wb,belt,P(mid)],[sd*wt*1.02,H-.06,P(mid)],.08,pm,inner);
    box(.04,.06,L*.5,plastic,sd*(W/2*.99),belt-.02,P(L*.5)+.1,inner); // нижний молдинг окон
  }
  // колёса
  const r=sp.r,wx=W/2-.11,az=[P(.95),P(L-.9)];
  for(const sd of[-1,1])for(const z of az){addWheel(inner,sd*wx,r,z,r,wheels);
    const ring=new T.Mesh(new T.RingGeometry(r*1.02,r*1.2,24),ARCH);ring.rotation.y=Math.PI/2;ring.position.set(sd*(W/2+.0)-sd*.02,r,z);inner.add(ring)}
  // фары, фонари
  const headM=new T.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb0,emissiveIntensity:.25,roughness:.2});
  const headDark=new T.MeshStandardMaterial({color:0x2a2d31,roughness:.4});
  const tailM=new T.MeshStandardMaterial({color:0x8a0d0d,emissive:0xff1a1a,emissiveIntensity:.5});
  const hl=[];
  for(const sd of[-1,1]){const broken=flags.light&&sd===1;
    hl.push(box(.3,.075,.05,broken?headDark:headM,sd*(W*.33),hood-.3,P(L)-.045,inner));
    box(.16,.035,.04,broken?headDark:headM,sd*(W*.33),hood-.39,P(L)-.045,inner);
    box(.28,.08,.05,tailM,sd*(W*.35),deck-.3,P(0)+.045,inner);
  }
  box(W*.4,.11,.04,dark,0,hood-.38,P(L)-.035,inner);box(W*.4,.012,.045,chrome,0,hood-.31,P(L)-.03,inner);
  box(W*.84,.09,.06,plastic,0,cl+.2,P(L)-.05,inner);box(W*.84,.09,.06,plastic,0,cl+.22,P(0)+.05,inner);
  box(W*.6,.04,.08,dark,0,cl+.12,P(L)+.0,inner);
  for(const sd of[-1,1])box(.12,.1,.2,pm,sd*(W/2+.07),belt+.08,P(sp.fb*L)-.25,inner);
  // швы, ручки
  for(const sd of[-1,1]){for(const uu of[sp.rb*L+.6,(sp.rr+sp.rf)/2*L+.05,sp.fb*L-.1])box(.006,belt-cl-.4,.012,dark,sd*(W/2*.99),(belt+cl)/2-.04,P(uu),inner);
    box(.012,.03,.14,chrome,sd*(W/2*.99),belt-.12,P((sp.rr+sp.rf)/2*L-.3),inner);box(.012,.03,.14,chrome,sd*(W/2*.99),belt-.12,P(sp.fb*L-.55),inner)}
  // номера
  const pf=new T.Mesh(new T.PlaneGeometry(.52,.11),new T.MeshStandardMaterial({map:plateTex(flags.plateShown,flags.dirty),roughness:.5}));
  pf.position.set(0,cl+.4,P(L)-.02);inner.add(pf);
  const pr=pf.clone();pr.rotation.y=Math.PI;pr.position.set(0,deck-.46,P(0)+.02);inner.add(pr);
  if(flags.dirty){for(let i=0;i<14;i++){const m=new T.Mesh(new T.CircleGeometry(rndv(.04,.12),8),new T.MeshBasicMaterial({color:0x4a3828,transparent:true,opacity:.55,side:T.DoubleSide}));m.position.set(rndv(-W*.4,W*.4),rndv(.4,.7),P(0)-.03);inner.add(m)}}
  // поворотники
  const sig=[],sigM=new T.MeshBasicMaterial({color:0xffb000});
  for(const sd of[-1,1])for(const e of[P(L)-.02,P(0)+.02]){const s=box(.16,.06,.06,sigM,sd*(W/2-.1),hood-.42,e,inner);s.visible=false;s.userData.side=sd;sig.push(s)}
  // особые
  if(flags.taxi){box(.5,.16,.22,new T.MeshStandardMaterial({color:0xfff3a0,emissive:0x887700,roughness:.4}),0,H+.1,P(.46*L),inner);
    for(const sd of[-1,1])for(let i=0;i<8;i++)box(.012,.07,.2,i%2?dark:M(0xffffff,.5),sd*(W/2*.99),belt-.3,P(L*.30+i*.2),inner)}
  if(flags.kind==='vip'){const b=box(.18,.1,.2,M(0x3b6cf0,.3),0,H+.07,P(.46*L),inner);flags.flash=[b]}
  if(flags.kind==='patrol'){
    const stripe=M(0x1d4ed8,.35);for(const sd of[-1,1]){box(.012,.28,L*.74,stripe,sd*(W/2*.99),belt-.34,P(L*.5),inner);box(.012,.05,L*.74,M(0xdc2626,.35),sd*(W/2*.99),belt-.16,P(L*.5),inner)}
    box(W*.8,.012,L*.2,stripe,0,hood+.02,P(L*.86),inner);
    const decT=ctex(512,128,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle="#1d4ed8";g.font="bold 92px Arial";g.textAlign="center";g.textBaseline="middle";g.fillText("ПОЛИЦИЯ",w/2,h/2+4)});decT.encoding=T.sRGBEncoding;
    for(const sd of[-1,1]){const dm=new T.Mesh(new T.PlaneGeometry(2.0,.5),new T.MeshBasicMaterial({map:decT,transparent:true,depthWrite:false,side:T.DoubleSide}));dm.rotation.y=sd*Math.PI/2;dm.position.set(sd*(W/2*.99+.006),belt-.3,P(L*.5));inner.add(dm)}
    const decH=ctex(256,128,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle="#1d4ed8";g.font="bold 84px Arial";g.textAlign="center";g.textBaseline="middle";g.fillText("ДПС",w/2,h/2+4)});decH.encoding=T.sRGBEncoding;
    const dh=new T.Mesh(new T.PlaneGeometry(.9,.45),new T.MeshBasicMaterial({map:decH,transparent:true,depthWrite:false,side:T.DoubleSide}));dh.rotation.x=-Math.PI/2;dh.position.set(0,hood+.035,P(L*.84));inner.add(dh);
    box(1.0,.1,.28,M(0x222,.5),0,H+.06,P(.46*L),inner);
    const lr=box(.4,.12,.26,new T.MeshStandardMaterial({color:0xff2222,emissive:0xff2222,emissiveIntensity:2}),-.28,H+.1,P(.46*L),inner);
    const lb=box(.4,.12,.26,new T.MeshStandardMaterial({color:0x2255ff,emissive:0x2255ff,emissiveIntensity:2}),.28,H+.1,P(.46*L),inner);
    flags.lights=[lr,lb];
  }
  g.userData={inner,wheels,hl,tailM,headM,sig,sp,col,flags,pm};
  return g;
}
function buildVan(c,sp,col,flags){
  const g=new T.Group(),inner=new T.Group();g.add(inner);
  const L=sp.L,W=sp.W,H=sp.H,cl=.2,P=u=>u-L/2;const wheels=[];
  const pm=flags.kind==='ambulance'?paint('#f4f5f7'):paint(col),gm=glass(flags.tint);
  const sh=new T.Shape();
  sh.moveTo(P(.02),cl+.3);sh.lineTo(P(.02),H-.1);sh.quadraticCurveTo(P(.02),H,P(.14),H);sh.lineTo(P(L*.66),H);
  sh.lineTo(P(L*.80),1.42);sh.lineTo(P(L*.93),1.1);sh.quadraticCurveTo(P(L-.02),1.06,P(L-.02),.92);sh.lineTo(P(L-.02),cl+.45);sh.lineTo(P(L-.15),cl+.18);sh.lineTo(P(.2),cl+.15);sh.closePath();
  const body=new T.Mesh(extrude(sh,W-.2,.1),pm);body.castShadow=true;inner.add(body);
  const hw=W/2+.01,gmw=gm;
  // ветровое
  const wsh=new T.Mesh(quadGeo([-W*.4,1.38,P(L*.81)],[W*.4,1.38,P(L*.81)],[W*.4,H-.18,P(L*.67)],[-W*.4,H-.18,P(L*.67)]),gmw);wsh.position.z=.0;inner.add(wsh);
  // боковые окна кабины
  for(const sd of[-1,1]){const s=new T.Shape();s.moveTo(P(L*.68),1.4);s.lineTo(P(L*.68),H-.28);s.lineTo(P(L*.78),H-.28);s.lineTo(P(L*.86),1.36);s.closePath();const geo=new T.ShapeGeometry(s);geo.rotateY(-Math.PI/2);const m=new T.Mesh(geo,gmw);m.position.x=sd*hw;inner.add(m)}
  if(flags.kind==='ambulance'){
    const red=M(0xd62828,.4);for(const sd of[-1,1]){box(.012,.18,L*.8,red,sd*(W/2+.01),1.1,P(L*.42),inner);box(.012,.5,.5,red,sd*(W/2+.012),1.55,P(L*.3),inner);box(.012,.14,.5,red,sd*(W/2+.012),1.55,P(L*.3),inner)}
    const l1=box(.6,.14,.28,new T.MeshStandardMaterial({color:0x2255ff,emissive:0x2255ff,emissiveIntensity:2}),-.4,H+.08,P(L*.62),inner),l2=box(.6,.14,.28,new T.MeshStandardMaterial({color:0xff2222,emissive:0xff2222,emissiveIntensity:2}),.4,H+.08,P(L*.62),inner);
    flags.lights=[l1,l2];
  }
  const r=sp.r,wx=W/2-.12,az=[P(1.0),P(L-1.1)];
  for(const sd of[-1,1])for(const z of az)addWheel(inner,sd*wx,r,z,r,wheels);
  const headM=new T.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb0,emissiveIntensity:.25}),tailM=new T.MeshStandardMaterial({color:0x8a0d0d,emissive:0xff1a1a,emissiveIntensity:.5});
  const hl=[];for(const sd of[-1,1]){hl.push(box(.3,.12,.06,headM,sd*(W*.36),.98,P(L),inner));box(.12,.5,.05,tailM,sd*(W*.46),1.0,P(0),inner)}
  box(W*.5,.16,.05,dark,0,.9,P(L)-.01,inner);box(W*.96,.12,.16,plastic,0,cl+.3,P(L)-.04,inner);box(W*.96,.12,.16,plastic,0,cl+.3,P(0)+.04,inner);
  for(const sd of[-1,1])box(.1,.22,.12,dark,sd*(W/2+.1),1.55,P(L*.8),inner);
  const pf=new T.Mesh(new T.PlaneGeometry(.52,.11),new T.MeshStandardMaterial({map:plateTex(flags.plateShown,flags.dirty),roughness:.5}));pf.position.set(0,cl+.45,P(L)+.015);inner.add(pf);
  const pr=pf.clone();pr.rotation.y=Math.PI;pr.position.set(0,.65,P(0)-.015);inner.add(pr);
  const sig=[];
  g.userData={inner,wheels,hl,tailM,headM,sig,sp,col,flags,pm};return g;
}
function buildTruck(c,sp,col,flags){
  const g=new T.Group(),inner=new T.Group();g.add(inner);
  const L=sp.L,W=sp.W,H=sp.H,P=u=>u-L/2;const wheels=[];
  const cab=paint(col),gm=glass(false);
  // рама
  box(W*.8,.3,L*.95,dark,0,.75,0,inner);
  // кабина
  const cl=L*.28,cz=P(L-cl/2-.1);
  const csh=new T.Shape();csh.moveTo(-cl/2,0);csh.lineTo(-cl/2,H-1.0);csh.lineTo(cl/2-.5,H-.7);csh.lineTo(cl/2,H-1.5);csh.lineTo(cl/2,0);csh.closePath();
  const cg=extrude(csh,W-.2,.1);const cabM=new T.Mesh(cg,cab);cabM.position.set(0,.95,cz);cabM.castShadow=true;inner.add(cabM);
  const ws=new T.Mesh(quadGeo([-W*.4,.95+H-1.35,cz+cl/2-.06],[W*.4,.95+H-1.35,cz+cl/2-.06],[W*.4,.95+H-.85,cz+cl/2-.46],[-W*.4,.95+H-.85,cz+cl/2-.46]),gm);inner.add(ws);
  for(const sd of[-1,1]){const s=new T.Shape();s.moveTo(-.5,0);s.lineTo(-.5,.5);s.lineTo(.4,.5);s.lineTo(.6,0);s.closePath();const geo=new T.ShapeGeometry(s);geo.rotateY(-Math.PI/2);const m=new T.Mesh(geo,gm);m.position.set(sd*(W/2+.012),.95+H-1.45,cz+cl/2-.5);inner.add(m)}
  // кузов
  const bodyL=L-cl-.3;const tarp=M(c.tarpCol||'#2c5aa0',.8);
  box(W,H-1.2,bodyL,tarp,0,1.05+(H-1.2)/2,P(.15+bodyL/2),inner).castShadow=true;
  box(W*1.02,.1,bodyL,dark,0,1.02,P(.15+bodyL/2),inner);
  for(let i=1;i<6;i++)for(const sd of[-1,1])box(.02,H-1.3,.04,M(0x111,.9),sd*(W/2+.012),1.05+(H-1.2)/2,P(.15+bodyL*i/6),inner);
  const r=sp.r,wx=W/2-.15;
  for(const sd of[-1,1]){addWheel(inner,sd*wx,r,P(L-1.2),r,wheels);addWheel(inner,sd*wx,r,P(2.0),r,wheels);addWheel(inner,sd*wx,r,P(.9),r,wheels)}
  const headM=new T.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb0,emissiveIntensity:.25}),tailM=new T.MeshStandardMaterial({color:0x8a0d0d,emissive:0xff1a1a,emissiveIntensity:.5});
  const hl=[];for(const sd of[-1,1]){hl.push(box(.34,.16,.06,headM,sd*(W*.36),1.15,P(L)-.1+.0,inner));box(.14,.2,.05,tailM,sd*(W*.42),1.15,P(0),inner)}
  box(W*.6,.5,.06,dark,0,1.25,P(L)-.09,inner);box(W*.96,.2,.25,plastic,0,.62,P(L)-.02,inner);
  const pf=new T.Mesh(new T.PlaneGeometry(.52,.11),new T.MeshStandardMaterial({map:plateTex(flags.plateShown,flags.dirty)}));pf.position.set(0,.55,P(L)+.12);inner.add(pf);
  const pr=pf.clone();pr.rotation.y=Math.PI;pr.position.set(0,.7,P(0)-.02);inner.add(pr);
  g.userData={inner,wheels,hl,tailM,headM,sig:[],sp,col,flags,pm:cab};return g;
}
function buildBus(c,sp,col,flags){
  const g=new T.Group(),inner=new T.Group();g.add(inner);
  const L=sp.L,W=sp.W,H=sp.H,P=u=>u-L/2;const wheels=[];
  const pm=paint(col),gm=glass(false);
  const sh=new T.Shape();sh.moveTo(P(.02),.3);sh.lineTo(P(.02),H-.15);sh.quadraticCurveTo(P(.02),H,P(.2),H);sh.lineTo(P(L-.4),H);sh.quadraticCurveTo(P(L-.02),H-.05,P(L-.02),H-.5);sh.lineTo(P(L-.02),.5);sh.lineTo(P(L-.15),.3);sh.closePath();
  const body=new T.Mesh(extrude(sh,W-.2,.1),pm);body.castShadow=true;inner.add(body);
  for(const sd of[-1,1]){const s=new T.Shape();s.moveTo(P(.5),1.15);s.lineTo(P(.5),H-.35);s.lineTo(P(L-.7),H-.35);s.lineTo(P(L-.7),1.15);s.closePath();const geo=new T.ShapeGeometry(s);geo.rotateY(-Math.PI/2);const m=new T.Mesh(geo,gm);m.position.x=sd*(W/2+.012);inner.add(m);
    for(let i=1;i<Math.floor(L/1.6);i++)box(.025,H-1.5,.08,pm,sd*(W/2+.02),(1.15+H-.35)/2,P(.5+i*1.5),inner)}
  const ws=new T.Mesh(quadGeo([-W*.45,.75,P(L)+.015],[W*.45,.75,P(L)+.015],[W*.45,H-.3,P(L)+.015],[-W*.45,H-.3,P(L)+.015]),gm);inner.add(ws);
  const sign=box(1.1,.22,.04,new T.MeshStandardMaterial({color:0x111,emissive:0xff9900,emissiveIntensity:.8}),0,H-.18,P(L)+.03,inner);
  const r=sp.r,wx=W/2-.1;
  for(const sd of[-1,1]){addWheel(inner,sd*wx,r,P(1.5),r,wheels);addWheel(inner,sd*wx,r,P(L-2.0),r,wheels)}
  const headM=new T.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb0,emissiveIntensity:.25}),tailM=new T.MeshStandardMaterial({color:0x8a0d0d,emissive:0xff1a1a,emissiveIntensity:.5});
  const hl=[];for(const sd of[-1,1]){hl.push(box(.3,.14,.06,headM,sd*(W*.38),.8,P(L),inner));box(.16,.4,.05,tailM,sd*(W*.44),1.0,P(0),inner)}
  const pf=new T.Mesh(new T.PlaneGeometry(.52,.11),new T.MeshStandardMaterial({map:plateTex(flags.plateShown,flags.dirty)}));pf.position.set(0,.5,P(L)+.02);inner.add(pf);
  const pr=pf.clone();pr.rotation.y=Math.PI;pr.position.set(0,.7,P(0)-.02);inner.add(pr);
  g.userData={inner,wheels,hl,tailM,headM,sig:[],sp,col,flags,pm};return g;
}
/* ---- пак «Русские машины» (CC0, MadMedicSoft): OBJ + пиксельные текстуры ---- */
S3.usePack=true;
const PACK={ready:false,failed:false,geo:{},tex:{},mat:{}};
const PACK_DEF={vaz:{file:'vaz/vaz_klassika.obj',L:4.1},vazpol:{file:'vaz/vaz_police.obj',L:4.1},bobik:{file:'bobik/bobik.obj',L:4.03},bobikm:{file:'bobik/bobik_migalka.obj',L:4.03},buh:{file:'buhanka/buhanka.obj',L:4.46},buhm:{file:'buhanka/buhanka_migalka.obj',L:4.46},bus:{file:'bus/bus.obj',L:10.5}};
const PACK_TEX={vaz_grey:'vaz/vaz2101_albedo_grey.png',vaz_yellow:'vaz/vaz2101_albedo_yellow.png',vaz_baklaj:'vaz/vaz2105_albedo_baklaj.png',vaz_green:'vaz/vaz2105_albedo_green.png',vaz_police:'vaz/vaz2105_albedo_police.png',vaz_blue:'vaz/vaz2106_albedo_blue.png',vaz_red:'vaz/vaz2106_albedo_red.png',
  bob:'bobik/bobik_albedo.png',bob_pol:'bobik/bobik_police_albedo.png',bob_yellow:'bobik/bobik_yellow_albedo.png',buh:'buhanka/buhanka_albedo.png',buh_grey:'buhanka/buhanka_grey_albedo.png',buh_pol:'buhanka/buhanka_police_albedo.png',buh_skoraya:'buhanka/buhanka_skoraya_albedo.png',bus_red:'bus/bus_red_albedo.png',bus_yellow:'bus/bus_yellow_albedo.png'};
function parseOBJ(txt,key){
  const v=[],vt=[],vn=[],faces=[];
  for(const line of txt.split('\n')){const p=line.trim().split(/\s+/);
    if(p[0]==='v')v.push([+p[1],+p[2],+p[3]]);else if(p[0]==='vt')vt.push([+p[1],+p[2]]);else if(p[0]==='vn')vn.push([+p[1],+p[2],+p[3]]);
    else if(p[0]==='f')faces.push(p.slice(1).map(s=>s.split('/').map(x=>x?+x-1:-1)))}
  let mnx=1e9,mxx=-1e9,mny=1e9,mxy=-1e9,mnz=1e9,mxz=-1e9;
  for(const q of v){mnx=Math.min(mnx,q[0]);mxx=Math.max(mxx,q[0]);mny=Math.min(mny,q[1]);mxy=Math.max(mxy,q[1]);mnz=Math.min(mnz,q[2]);mxz=Math.max(mxz,q[2])}
  // связные компоненты по общим вершинам: ищем блоки колёс
  const par=v.map((_,i)=>i),find=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x]}return x};
  for(const f of faces)for(let i=1;i<f.length;i++){const a=find(f[0][0]),b=find(f[i][0]);if(a!==b)par[a]=b}
  const comps=new Map();faces.forEach((f,i)=>{const r=find(f[0][0]);if(!comps.has(r))comps.set(r,[]);comps.get(r).push(i)});
  const maxAbsX=Math.max(Math.abs(mnx),Math.abs(mxx)),Hh=mxy-mny,skip=new Set(),wc=[];
  for(const fs of comps.values()){
    let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;
    for(const i of fs)for(const t of faces[i]){const q=v[t[0]];x0=Math.min(x0,q[0]);x1=Math.max(x1,q[0]);y0=Math.min(y0,q[1]);y1=Math.max(y1,q[1]);z0=Math.min(z0,q[2]);z1=Math.max(z1,q[2])}
    const xc=(x0+x1)/2,ze=z1-z0;let isW;
    if(key==='bus')isW=y0<=mny+.01&&y1<=mny+1.01&&Math.abs(xc)>1.0&&ze<=4;
    else isW=y0<=mny+.01&&(y1-y0)<=Hh*.45&&Math.abs(xc)>.6*maxAbsX&&ze>=7&&ze<=25;
    if(isW){fs.forEach(i=>skip.add(i));wc.push({x0,x1,y0,y1,z0,z1})}
  }
  const wheels=[];
  if(key==='bus'){
    const fr=wc.filter(c=>(c.z0+c.z1)/2>0),rr=wc.filter(c=>(c.z0+c.z1)/2<0);
    const zc=a=>a.length?{z:(Math.min(...a.map(c=>c.z0))+Math.max(...a.map(c=>c.z1)))/2,d:Math.max(...a.map(c=>c.z1))-Math.min(...a.map(c=>c.z0))}:null;
    const f=zc(fr),r=zc(rr);
    if(f)for(const x of[-3.5,3.5])wheels.push({x,z:f.z,d:f.d,w:1});
    if(r)for(const x of[-3.5,3.5,-2.1,2.1])wheels.push({x,z:r.z,d:r.d,w:1});
  }else{for(const c of wc)if(c.x1-c.x0>.5)wheels.push({x:(c.x0+c.x1)/2,z:(c.z0+c.z1)/2,d:c.z1-c.z0,w:c.x1-c.x0})}
  const pos=[],uv=[],nor=[];
  faces.forEach((f,fi)=>{if(skip.has(fi))return;for(let i=1;i<f.length-1;i++)for(const k of[0,i,i+1]){const a=f[k];pos.push(...v[a[0]]);uv.push(...(a[1]>=0?vt[a[1]]:[0,0]));nor.push(...(a[2]>=0?vn[a[2]]:[0,1,0]))}});
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
  return{g,bb:{mnx,mxx,mny,mxy,mnz,mxz},wheels};
}
function normPack(res,L){
  const {g,bb,wheels}=res,s=L/(bb.mxz-bb.mnz),cx=(bb.mnx+bb.mxx)/2,cz=(bb.mnz+bb.mxz)/2;
  g.translate(-cx,-bb.mny,-cz);g.scale(s,s,s);
  return{g,L:(bb.mxz-bb.mnz)*s,W:(bb.mxx-bb.mnx)*s,H:(bb.mxy-bb.mny)*s,wheels:wheels.map(w=>({x:(w.x-cx)*s,z:(w.z-cz)*s,w:w.w*s,d:w.d*s}))};
}
function loadPack(done){
  const R='lib/rv/',TL2=new T.TextureLoader();let pending=0,err=false;
  const fin=()=>{if(--pending===0){PACK.ready=!err;PACK.failed=err;done()}};
  for(const k in PACK_TEX){pending++;TL2.load(R+PACK_TEX[k],tex=>{tex.encoding=T.sRGBEncoding;tex.magFilter=T.NearestFilter;tex.anisotropy=4;PACK.tex[k]=tex;fin()},undefined,()=>{err=true;fin()})}
  for(const k in PACK_DEF){pending++;fetch(R+PACK_DEF[k].file).then(r=>{if(!r.ok)throw 0;return r.text()}).then(t=>{PACK.geo[k]=normPack(parseOBJ(t,k),PACK_DEF[k].L);fin()}).catch(()=>{err=true;fin()})}
}
const WH={vaz:{r:.29,f:.29,b:-.285},vazpol:{r:.29,f:.29,b:-.285},bobik:{r:.36,f:.28,b:-.31},bobikm:{r:.36,f:.28,b:-.31},buh:{r:.36,f:.27,b:-.25},buhm:{r:.36,f:.27,b:-.25},bus:{r:.5,f:.34,b:-.24}};
function packKey(c){
  const cn=c.colorName||'',t=c.type;
  if(c.kind==='patrol')return{obj:'vazpol',tex:'vaz_police'};
  if(c.kind==='ambulance')return{obj:'buhm',tex:'buh_skoraya'};
  if(t==='van')return{obj:'buh',tex:c.id%2?'buh':'buh_grey'};
  if(t==='suv')return{obj:'bobik',tex:c.id%2?'bob_yellow':'bob'};
  if(t==='bus')return{obj:'bus',tex:cn==='Красный'?'bus_red':'bus_yellow'};
  if(t==='truck')return null;
  const map={'Серый':'vaz_grey','Серебристый':'vaz_grey','Белый':'vaz_grey','Жёлтый':'vaz_yellow','Оранжевый':'vaz_yellow','Красный':'vaz_red','Вишнёвый':'vaz_red','Синий':'vaz_blue','Зелёный':'vaz_green','Бежевый':'vaz_green','Баклажановый':'vaz_baklaj','Чёрный':'vaz_baklaj'};
  return{obj:'vaz',tex:map[cn]||'vaz_grey'};
}
function buildPackVehicle(c){
  if(!PACK.ready)return null;const k=packKey(c);if(!k)return null;
  const gd=PACK.geo[k.obj],tex=PACK.tex[k.tex];if(!gd||!tex)return null;
  const g=new T.Group(),inner=new T.Group();g.add(inner);
  if(!PACK.mat[k.tex]){PACK.mat[k.tex]=new T.MeshStandardMaterial({map:tex,roughness:.85,metalness:.05,side:T.DoubleSide,envMapIntensity:.5});paintMats.push(PACK.mat[k.tex])}
  const mesh=new T.Mesh(gd.g,PACK.mat[k.tex]);mesh.castShadow=true;inner.add(mesh);
  const L=gd.L,W=gd.W,H=gd.H,f=c.vis||{};
  const headM=new T.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb0,emissiveIntensity:.25,roughness:.3}),headDark=new T.MeshStandardMaterial({color:0x2a2d31,roughness:.5});
  const tailM=new T.MeshStandardMaterial({color:0x8a0d0d,emissive:0xff1a1a,emissiveIntensity:.5});
  const hy=Math.min(.75,H*.36);
  for(const sd of[-1,1]){const br=f.light&&sd===1;
    box(.17,.1,.05,br?headDark:headM,sd*W*.3,hy,L/2+.01,inner);
    box(.17,.09,.05,tailM,sd*W*.34,hy+.05,-L/2-.01,inner)}
  const plate=c.info?c.info.plateShown:(c.plate||'А000АА 77');
  const pf=new T.Mesh(new T.PlaneGeometry(.52,.11),new T.MeshStandardMaterial({map:plateTex(plate,f.dirty),roughness:.5}));pf.position.set(0,.4,L/2+.03);inner.add(pf);
  const pr=pf.clone();pr.rotation.y=Math.PI;pr.position.set(0,.45,-L/2-.03);inner.add(pr);
  if(f.dirty){for(let i=0;i<12;i++){const m=new T.Mesh(new T.CircleGeometry(rndv(.04,.1),8),new T.MeshBasicMaterial({color:0x4a3828,transparent:true,opacity:.55,side:T.DoubleSide}));m.position.set(rndv(-W*.4,W*.4),rndv(.3,.7),-L/2-.035);inner.add(m)}}
  const sig=[],sigM=new T.MeshBasicMaterial({color:0xffb000});
  for(const sd of[-1,1])for(const e of[L/2+.01,-L/2-.01]){const s=box(.14,.06,.05,sigM,sd*(W/2-.12),hy-.06,e,inner);s.visible=false;s.userData.side=sd;sig.push(s)}
  const flags={kind:c.kind,tint:f.tint,dirty:f.dirty,light:f.light};
  if(c.kind==='ambulance'||c.kind==='patrol'){
    const a=box(.4,.12,.26,new T.MeshStandardMaterial({color:0x2255ff,emissive:0x2255ff,emissiveIntensity:2}),-W*.22,H+.02,L*.04,inner),b=box(.4,.12,.26,new T.MeshStandardMaterial({color:0xff2222,emissive:0xff2222,emissiveIntensity:2}),W*.22,H+.02,L*.04,inner);
    flags.lights=[a,b]}
  if(c.kind==='vip'){const b=box(.2,.1,.22,M(0x3b6cf0,.3),0,H+.05,0,inner);flags.flash=[b]}
  const PR={vaz:.31,vazpol:.31,bobik:.37,bobikm:.37,buh:.37,buhm:.37,bus:.5},rr=PR[k.obj]||.33,wheels=[];
  {const tireM=M(0x121212,.95),hubM=M(0x9aa0a8,.45,.35),spM=M(0x3d4147,.6);
    for(const ws of(gd.wheels||[])){const w=new T.Group(),wd=Math.max(.2,Math.min(.34,ws.w));w.position.set(ws.x,rr,ws.z);
      const tire=new T.Mesh(new T.CylinderGeometry(rr,rr,wd,12),tireM);tire.rotation.z=Math.PI/2;w.add(tire);
      const hub=new T.Mesh(new T.CylinderGeometry(rr*.58,rr*.58,wd+.015,10),hubM);hub.rotation.z=Math.PI/2;w.add(hub);
      for(let i=0;i<4;i++){const sp=new T.Mesh(new T.BoxGeometry(wd+.02,rr*.13,rr*1.05),spM);sp.rotation.x=i*Math.PI/4;w.add(sp)}
      inner.add(w);wheels.push(w)}}
  g.userData={inner,wheels,hl:[],tailM,headM,sig,sp:{r:rr},col:c.color,flags,pm:PACK.mat[k.tex]};
  g.userData.hit={L,W,H};
  const pool=new T.Mesh(new T.PlaneGeometry(7,11),new T.MeshBasicMaterial({map:GLOW,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false,color:0xffefc0}));
  pool.rotation.x=-Math.PI/2;pool.position.set(0,.05,L/2+4);g.add(pool);g.userData.pool=pool;
  return g;
}
function buildVehicle(c){
  if(S3.usePack){const pg=buildPackVehicle(c);if(pg)return pg}
  const sp=specFor(c);
  const f={tint:c.vis&&c.vis.tint,light:c.vis&&c.vis.light,dirty:c.vis&&c.vis.dirty,kind:c.kind,taxi:c.type==='taxi',plateShown:c.info?c.info.plateShown:(c.plate||'А000АА 77')};
  if(!c.plate&&!c.info)f.plateShown=['А','В','Е','К','М','Н','О','Р','С','Т','У','Х'][Math.floor(Math.random()*12)]+(100+Math.floor(Math.random()*899))+'ВС '+(Math.random()<.5?'77':'99');
  let g;
  if(sp.k==='van')g=buildVan(c,sp,c.color,f);else if(sp.k==='truck')g=buildTruck(c,sp,c.color,f);else if(sp.k==='bus')g=buildBus(c,sp,c.color,f);else g=buildCarBody2(c,sp,c.color,f);
  g.userData.hit={L:sp.L,W:sp.W,H:sp.H};
  bakeVehicle(g);
  // световое пятно фар
  const pool=new T.Mesh(new T.PlaneGeometry(7,11),new T.MeshBasicMaterial({map:GLOW,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false,color:0xffefc0}));
  pool.rotation.x=-Math.PI/2;pool.position.set(0,.05,sp.L/2+4);g.add(pool);g.userData.pool=pool;
  return g;
}

/* ---------- люди ---------- */
/* ---- люди: текстуры лица, ткани, жилета ---- */
const texCache={};
const shadeCss=(h,a)=>{const n=parseInt(h.slice(1),16);return `rgb(${clamp((n>>16)+a,0,255)},${clamp(((n>>8)&255)+a,0,255)},${clamp((n&255)+a,0,255)})`};
function fabricTex(col){
  const k='f'+col;if(texCache[k])return texCache[k];
  const t=ctex(128,128,(g,w,h)=>{g.fillStyle=col;g.fillRect(0,0,w,h);for(let i=0;i<2800;i++){g.fillStyle=Math.random()<.5?'rgba(255,255,255,.07)':'rgba(0,0,0,.1)';g.fillRect(Math.random()*w,Math.random()*h,1,1+Math.random()*2)}
    g.strokeStyle='rgba(0,0,0,.07)';g.lineWidth=1;for(let i=-h;i<w;i+=3){g.beginPath();g.moveTo(i,0);g.lineTo(i+h,h);g.stroke()}},true);
  t.repeat.set(2,2);texCache[k]=t;return t;
}
function furTex(){
  if(texCache.fur)return texCache.fur;
  const t=ctex(128,128,(g,w,h)=>{g.fillStyle='#a8adb3';g.fillRect(0,0,w,h);for(let i=0;i<1800;i++){g.strokeStyle=Math.random()<.5?'rgba(255,255,255,.35)':'rgba(70,75,82,.35)';g.lineWidth=1;const x=Math.random()*w,y=Math.random()*h;g.beginPath();g.moveTo(x,y);g.lineTo(x+rndv(-3,3),y+rndv(3,8));g.stroke()}},true);
  texCache.fur=t;return t;
}
function vestTex(){
  if(texCache.vest)return texCache.vest;
  const t=ctex(512,256,(g,w,h)=>{
    g.fillStyle='#b4e02a';g.fillRect(0,0,w,h);for(let i=0;i<3000;i++){g.fillStyle=Math.random()<.5?'rgba(255,255,255,.08)':'rgba(0,0,0,.08)';g.fillRect(Math.random()*w,Math.random()*h,1,2)}
    for(const y of[70,170]){const gr=g.createLinearGradient(0,y,0,y+22);gr.addColorStop(0,'#cfd3d8');gr.addColorStop(.5,'#ffffff');gr.addColorStop(1,'#aeb3ba');g.fillStyle=gr;g.fillRect(0,y,w,22)}
    // надпись на спине (u=.5)
    g.fillStyle='#10151c';g.font='bold 64px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText('ДПС',w/2,122);
    g.fillStyle='#10151c';g.font='bold 20px Arial';g.fillText('ГИБДД',w/2,150);
    // карманы на груди (u≈0/1)
    g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=2;g.strokeRect(34,96,44,56);g.strokeRect(w-78,96,44,56);
    g.fillStyle='rgba(0,0,0,.35)';g.fillRect(0,0,3,h);
  });
  texCache.vest=t;return t;
}
function cockadeTex(){
  if(texCache.cock)return texCache.cock;
  const t=ctex(64,64,(g)=>{g.clearRect(0,0,64,64);g.fillStyle='#e0b422';g.beginPath();g.arc(32,32,30,0,7);g.fill();g.fillStyle='#b81d1d';g.beginPath();g.arc(32,32,21,0,7);g.fill();g.fillStyle='#f6d34a';g.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?7:15;g.lineTo(32+Math.cos(a)*r,32+Math.sin(a)*r)}g.closePath();g.fill()});
  texCache.cock=t;return t;
}
function faceTex(skin,female,stub,eye,brow){
  const k=['face',skin,female,stub,eye,brow].join('|');if(texCache[k])return texCache[k];
  const t=ctex(1024,512,(g,w,h)=>{
    const gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,shadeCss(skin,8));gr.addColorStop(.6,skin);gr.addColorStop(1,shadeCss(skin,-22));g.fillStyle=gr;g.fillRect(0,0,w,h);
    const cx=256,blot=(x,y,r,col)=>{const rg=g.createRadialGradient(x,y,0,x,y,r);rg.addColorStop(0,col);rg.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=rg;g.fillRect(x-r,y-r,2*r,2*r)};
    blot(cx-78,296,46,'rgba(210,95,85,.26)');blot(cx+78,296,46,'rgba(210,95,85,.26)');
    blot(cx,150,70,'rgba(255,255,255,.08)');blot(cx,300,26,'rgba(130,70,50,.2)');blot(cx-60,222,28,'rgba(90,60,50,.18)');blot(cx+60,222,28,'rgba(90,60,50,.18)');
    // глаза
    for(const s of[-1,1]){const ex=cx+s*48,ey=232;
      g.fillStyle='#f3eee8';g.beginPath();g.ellipse(ex,ey,24,12,0,0,7);g.fill();
      g.fillStyle=eye;g.beginPath();g.arc(ex,ey,10.5,0,7);g.fill();g.fillStyle='#0a0a0a';g.beginPath();g.arc(ex,ey,5,0,7);g.fill();g.fillStyle='#fff';g.fillRect(ex-4,ey-6,3.5,3.5);
      g.strokeStyle='rgba(35,22,18,.95)';g.lineWidth=3.2;g.beginPath();g.ellipse(ex,ey,24,12,0,Math.PI*1.04,Math.PI*1.96);g.stroke();
      g.strokeStyle='rgba(60,35,28,.35)';g.lineWidth=2;g.beginPath();g.ellipse(ex,ey,24,12,0,Math.PI*.1,Math.PI*.9);g.stroke();
      g.strokeStyle=brow;g.lineWidth=female?5:10;g.lineCap='round';g.beginPath();g.moveTo(ex-28,201);g.quadraticCurveTo(ex,female?182:188,ex+28,203);g.stroke();
    }
    // нос
    g.strokeStyle='rgba(110,60,45,.45)';g.lineWidth=3;g.beginPath();g.moveTo(cx-12,262);g.quadraticCurveTo(cx-18,296,cx-14,304);g.moveTo(cx+12,262);g.quadraticCurveTo(cx+18,296,cx+14,304);g.stroke();
    g.fillStyle='rgba(60,30,25,.55)';g.beginPath();g.ellipse(cx-8,306,4,3,0,0,7);g.ellipse(cx+8,306,4,3,0,0,7);g.fill();
    blot(cx,296,16,'rgba(255,230,210,.16)');
    // рот
    const lip=female?'#b3303f':shadeCss(skin,-45);
    g.fillStyle=lip;g.beginPath();g.moveTo(cx-30,347);g.quadraticCurveTo(cx-14,334,cx,338);g.quadraticCurveTo(cx+14,334,cx+30,347);g.quadraticCurveTo(cx,372,cx-30,347);g.fill();
    g.strokeStyle='rgba(40,12,12,.85)';g.lineWidth=2.5;g.beginPath();g.moveTo(cx-30,347);g.quadraticCurveTo(cx,355,cx+30,347);g.stroke();
    if(female){g.fillStyle='rgba(255,255,255,.35)';g.beginPath();g.ellipse(cx,358,12,3,0,0,7);g.fill()}
    // щетина
    if(stub){for(let i=0;i<1400;i++){const x=cx+rndv(-95,95),y=rndv(318,415);if(Math.hypot((x-cx)/95,(y-365)/60)>1)continue;g.fillStyle=`rgba(40,30,25,${rndv(.1,.3)})`;g.fillRect(x,y,1.5,1.5)}}
  });
  texCache[k]=t;return t;
}
/* ---- плавные формы тела ---- */
function tubeGeo(sts,N,n,vr){
  const pos=[],uv=[],idx=[],M=N+1,e=2/(n||2.4);
  for(const s of sts){for(let i=0;i<=N;i++){const th=i/N*Math.PI*2,sn=Math.sin(th),cs=Math.cos(th);
    pos.push((s.cx||0)+Math.sign(sn)*Math.pow(Math.abs(sn),e)*s.rx,s.y,(s.cz||0)+Math.sign(cs)*Math.pow(Math.abs(cs),e)*s.rz);
    uv.push(i/N,vr?(s.y-vr[0])/(vr[1]-vr[0]):s.y*2)}}
  for(let k=0;k<sts.length-1;k++)for(let i=0;i<N;i++){const a=k*M+i,b=a+1,c2=(k+1)*M+i,d2=c2+1;idx.push(a,c2,b,b,c2,d2)}
  for(const [k,flip] of [[0,0],[sts.length-1,1]]){const s=sts[k],ci=pos.length/3;pos.push(s.cx||0,s.y,s.cz||0);uv.push(.5,vr?(s.y-vr[0])/(vr[1]-vr[0]):s.y*2);for(let i=0;i<N;i++){const a=k*M+i,b=a+1;flip?idx.push(a,b,ci):idx.push(a,ci,b)}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
function headGeo(){
  const R=.108,g=new T.SphereGeometry(R,44,32),p=g.attributes.position;
  for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i);const ny=y/R;
    if(ny<0){const jf=Math.min(1,-ny);x*=1-.22*jf*jf;z*=1-.1*jf;if(ny<-.7&&z>0)z+=.008*(-ny-.7)/.3}
    if(ny>.2&&z>0)z+=.004*ny;
    p.setXYZ(i,x*.92,y*1.12,z)}
  g.computeVertexNormals();return g;
}
function humanoid(o){
  const g=new T.Group(),body=new T.Group();g.add(body);
  const sc=o.scale||1;g.scale.setScalar(sc);
  const skin=o.skin||'#e0b08a',fem=!!(o.female||o.hairlong);
  const fab=(c,r)=>new T.MeshStandardMaterial({map:fabricTex(c),roughness:r||.9,side:T.DoubleSide});
  const coatM=fab(o.coat),pantsM=fab(o.pants),skinM=M(skin,.65),bootM=M('#0e0e0f',.3,.15),hairM=M(o.hair||'#3b2a1a',.85),gloveM=M('#17171a',.55);
  // ---- ноги: бедро → колено → икра → щиколотка + ботинок ----
  const legs=[];
  for(const s of[-1,1]){
    const p=new T.Group();p.position.set(s*(fem?.098:.092),.92,0);
    const sts=[{y:.02,rx:.098,rz:.095},{y:-.1,rx:.092,rz:.092},{y:-.3,rx:.075,rz:.077},{y:-.46,rx:.064,rz:.068},{y:-.55,rx:.066,rz:.07},{y:-.64,rx:.066,rz:.064},{y:-.8,rx:.05,rz:.05},{y:-.9,rx:.046,rz:.046}];
    const leg=new T.Mesh(tubeGeo(sts,22,2.2),o.skirt?skinM:pantsM);p.add(leg);
    const kn=new T.Mesh(new T.SphereGeometry(.068,14,10),o.skirt?skinM:pantsM);kn.position.set(0,-.46,.006);p.add(kn);
    // ботинок: голенище + стопа
    const bh=o.hboots?.4:.17,top=o.hboots?-.5:-.77;
    const shaft=new T.Mesh(tubeGeo([{y:top,rx:.066,rz:.066},{y:top-bh*.6,rx:.058,rz:.058},{y:-.9,rx:.052,rz:.052}],18,2.2),bootM);p.add(shaft);
    const foot=new T.Mesh(loft([{z:-.075,w:.04,yb:-.935,yt:-.86,n:2.6},{z:-.02,w:.048,yb:-.935,yt:-.865,n:2.6},{z:.06,w:.052,yb:-.935,yt:-.875,n:2.6},{z:.13,w:.05,yb:-.935,yt:-.9,n:2.4},{z:.185,w:.036,yb:-.932,yt:-.912,n:2.2}],18),bootM);foot.position.set(0,0,0);p.add(foot);
    const sole=new T.Mesh(new T.BoxGeometry(.1,.016,.275),M('#1b1b1b',.95));sole.position.set(0,-.938,.055);sole.scale.set(1,1,1);p.add(sole);
    if(o.cop&&!o.black){const st=new T.Mesh(new T.BoxGeometry(.012,.86,.024),M('#2f6fd6',.6));st.position.set(s*.074,-.44,0);p.add(st)}
    if(o.bands){const rm=new T.MeshStandardMaterial({color:0xe6e9ee,roughness:.3,metalness:.4,emissive:0x555a60});for(const yy of[-.72,-.55]){const bd=new T.Mesh(new T.CylinderGeometry(.0665,.0665,.035,16),rm);bd.position.y=yy;p.add(bd)}}
    g.add(p);legs.push(p);bakeParent(p);
  }
  // ---- туловище: таз → талия → грудная клетка → плечи → шея ----
  const hw=fem?.015:0,ww=fem?-.012:0;
  const tst=[{y:.8,rx:.178+hw,rz:.118},{y:.88,rx:.172+hw,rz:.108},{y:.96,rx:.163+hw*.6,rz:.1},{y:1.08,rx:.15+ww,rz:.095},{y:1.2,rx:.178,rz:.112+(fem?.012:0)},{y:1.34,rx:.205,rz:.108+(fem?.008:0)},{y:1.43,rx:.222,rz:.1},{y:1.49,rx:.2,rz:.085},{y:1.535,rx:.12,rz:.065},{y:1.575,rx:.058,rz:.052}];
  const tor=new T.Mesh(tubeGeo(tst,30,2.7),coatM);body.add(tor);
  if(o.long){const hem=new T.Mesh(new T.CylinderGeometry(.18,.3,.55,26,1,true),fab(o.skirtc||o.coat));hem.position.y=.62;hem.scale.z=.82;body.add(hem)}
  if(o.vest){const vm=new T.MeshStandardMaterial({map:vestTex(),roughness:.7,side:T.DoubleSide});
    const vs=tst.filter(s=>s.y>=.98&&s.y<=1.43).map(s=>({y:s.y,rx:s.rx+.013,rz:s.rz+.013}));vs.unshift({y:.98,rx:.163+hw*.6+.013,rz:.113});
    const v=new T.Mesh(tubeGeo(vs,36,2.7,[.98,1.43]),vm);body.add(v);
    for(const s of[-1,1]){const st=new T.Mesh(new T.BoxGeometry(.045,.3,.012),vm);st.position.set(s*.075,1.28,.12);st.visible=false}}
  const belt=new T.Mesh(tubeGeo([{y:.925,rx:.17+hw*.6,rz:.108},{y:.975,rx:.17+hw*.6,rz:.108}],28,2.7),M('#141414',.45));body.add(belt);
  const buckle=new T.Mesh(new T.BoxGeometry(.05,.045,.012),M('#d8b64a',.3,.8));buckle.position.set(0,.95,.113);body.add(buckle);
  if(o.holster){const hs=new T.Mesh(new T.BoxGeometry(.07,.17,.1),M('#0f0f10',.5));hs.position.set(.178,.86,.02);hs.rotation.z=-.05;body.add(hs);const cf=new T.Mesh(new T.BoxGeometry(.055,.045,.04),M('#c8ccd2',.3,.9));cf.position.set(-.16,.9,.06);body.add(cf)}
  if(o.cop){
    for(const s of[-1,1]){const pg=new T.Mesh(new T.BoxGeometry(.1,.014,.055),M('#2d3f5c',.6));pg.position.set(s*.19,1.465,.0);pg.rotation.z=-s*.28;body.add(pg);
      const gl=new T.Mesh(new T.BoxGeometry(.1,.016,.012),M('#d8b64a',.3,.8));gl.position.set(s*.19,1.468,0);gl.rotation.z=-s*.28;body.add(gl);
      for(let i=0;i<2;i++){const st=new T.Mesh(new T.SphereGeometry(.009,6,6),M('#f3d35a',.25,.9));st.position.set(s*.19+(i?.026:-.026)*Math.cos(.28),1.478,0);body.add(st)}}
    const rd=new T.Mesh(new T.BoxGeometry(.045,.09,.035),M('#101010',.5));rd.position.set(-.2,1.46,.05);body.add(rd);
  }
  // плечевые суставы и шея
  for(const s of[-1,1]){const sj=new T.Mesh(new T.SphereGeometry(.064,16,12),coatM);sj.position.set(s*.228,1.445,0);body.add(sj)}
  const nk=new T.Mesh(tubeGeo([{y:1.55,rx:.054,rz:.056},{y:1.6,rx:.049,rz:.052},{y:1.66,rx:.047,rz:.05}],16,2.2),skinM);body.add(nk);
  if(o.scarf){const s2=new T.Mesh(new T.TorusGeometry(.085,.04,10,20),M(o.scarf,.9));s2.rotation.x=Math.PI/2;s2.position.y=1.56;body.add(s2)}
  else if(o.cop&&!o.black){const col=new T.Mesh(new T.TorusGeometry(.098,.034,10,20),new T.MeshStandardMaterial({map:furTex(),roughness:1}));col.rotation.x=Math.PI/2;col.position.y=1.55;body.add(col)}
  else if(o.cop){const col=new T.Mesh(new T.TorusGeometry(.082,.026,10,20),coatM);col.rotation.x=Math.PI/2;col.position.y=1.555;body.add(col)}
  // ---- голова ----
  const head=new T.Group();head.position.y=1.68;body.add(head);
  const eyeC=pick2(['#4a6fa5','#6b4a2f','#5b7a4d','#7d8791']);const brow=o.hair||'#3b2a1a';
  const fm=new T.MeshStandardMaterial({map:faceTex(skin,fem,!!o.cop||(!fem&&!!o.stubble),eyeC,brow),roughness:.7});
  head.add(new T.Mesh(headGeo(),fm));
  const nose=new T.Mesh(new T.SphereGeometry(.016,12,10),skinM);nose.scale.set(.8,1.3,1.2);nose.position.set(0,-.012,.108);head.add(nose);
  for(const s of[-1,1]){const ear=new T.Mesh(new T.SphereGeometry(.027,12,10),skinM);ear.scale.set(.45,1,.75);ear.position.set(s*.098,-.006,-.004);head.add(ear)}
  if(o.hat==='ushanka'){
    const hc=o.hatc||'#5f6e7d',hm=fab(hc,.95),fur=new T.MeshStandardMaterial({map:furTex(),roughness:1});
    const c1=new T.Mesh(new T.CylinderGeometry(.122,.128,.1,24),hm);c1.position.y=.1;head.add(c1);
    const c2=new T.Mesh(new T.SphereGeometry(.122,20,10,0,Math.PI*2,0,Math.PI/2),hm);c2.position.y=.145;head.add(c2);
    const fr=new T.Mesh(new T.TorusGeometry(.118,.032,10,22),fur);fr.rotation.x=Math.PI/2;fr.position.y=.058;head.add(fr);
    for(const s of[-1,1]){const fl=new T.Mesh(new T.BoxGeometry(.045,.15,.1),fur);fl.position.set(s*.118,-.005,.0);head.add(fl)}
    const ck=new T.Mesh(new T.CircleGeometry(.026,20),new T.MeshBasicMaterial({map:cockadeTex(),transparent:true}));ck.position.set(0,.115,.131);ck.rotation.x=-.15;head.add(ck);
  }else if(o.hat==='peak'){
    const hm=fab(o.hatc||'#121316',.85);
    const b1=new T.Mesh(new T.CylinderGeometry(.117,.123,.075,26),hm);b1.position.y=.088;head.add(b1);
    const tp=new T.Mesh(new T.CylinderGeometry(.131,.117,.032,26),hm);tp.position.y=.142;head.add(tp);
    const br=new T.Mesh(new T.BoxGeometry(.15,.012,.085),M('#0b0b0c',.35));br.position.set(0,.062,.132);br.rotation.x=.12;head.add(br);
    const ck=new T.Mesh(new T.CircleGeometry(.024,20),new T.MeshBasicMaterial({map:cockadeTex(),transparent:true}));ck.position.set(0,.1,.124);ck.rotation.x=-.1;head.add(ck);
  }else if(o.hat==='cap'){
    const hm=M(o.hatc||'#2b5fb3',.8);
    const c1=new T.Mesh(new T.SphereGeometry(.114,18,10,0,Math.PI*2,0,Math.PI/2),hm);c1.position.y=.035;head.add(c1);
    const br=new T.Mesh(new T.BoxGeometry(.14,.01,.1),hm);br.position.set(0,.045,.14);head.add(br);
  }else if(o.hat==='babushka'){
    const c1=new T.Mesh(new T.SphereGeometry(.119,18,12),fab(o.hatc||'#9b2d4f',.9));c1.position.y=.035;c1.scale.set(1,.95,1.02);c1.position.z=-.012;head.add(c1);
    const kn=new T.Mesh(new T.SphereGeometry(.03,8,8),fab(o.hatc||'#9b2d4f',.9));kn.position.set(0,-.07,-.1);head.add(kn);
  }else if(o.hat==='fur'){
    const c1=new T.Mesh(new T.CylinderGeometry(.122,.126,.1,18),new T.MeshStandardMaterial({map:furTex(),roughness:1}));c1.position.y=.105;head.add(c1);
  }
  if(o.hairlong){const h=new T.Mesh(new T.SphereGeometry(.114,22,14,0,Math.PI*2,0,Math.PI*.62),hairM);h.position.set(0,.025,-.012);h.scale.set(1.0,1.12,1.04);head.add(h);const tail=new T.Mesh(tubeGeo([{y:.02,rx:.09,rz:.06},{y:-.12,rx:.08,rz:.05},{y:-.28,rx:.05,rz:.035}],16,2.2),hairM);tail.position.set(0,0,-.085);head.add(tail)}
  else if(!o.hat){const h=new T.Mesh(new T.SphereGeometry(.112,22,12,0,Math.PI*2,0,Math.PI*.48),hairM);h.position.set(0,.022,-.004);head.add(h)}
  // ---- руки: плечо → локоть → предплечье → кисть с пальцами ----
  const arms=[];
  for(const s of[-1,1]){
    const a=new T.Group();a.position.set(s*.235,1.445,0);
    const rest=new T.Group();rest.rotation.z=s*.07;a.add(rest);
    const up=new T.Mesh(tubeGeo([{y:.0,rx:.062,rz:.06},{y:-.1,rx:.058,rz:.057},{y:-.29,rx:.047,rz:.048}],18,2.2),coatM);rest.add(up);
    const el=new T.Mesh(new T.SphereGeometry(.049,14,10),coatM);el.position.y=-.29;rest.add(el);
    const fore=new T.Group();fore.position.y=-.29;fore.rotation.x=-.16;rest.add(fore);
    const fo=new T.Mesh(tubeGeo([{y:0,rx:.047,rz:.047},{y:-.1,rx:.046,rz:.045},{y:-.26,rx:.036,rz:.035},{y:-.3,rx:.034,rz:.033}],18,2.2),coatM);fore.add(fo);
    const palm=new T.Mesh(new T.SphereGeometry(.04,14,10),gloveM);palm.scale.set(1,1.15,.62);palm.position.set(0,-.34,0);fore.add(palm);
    for(let i=0;i<4;i++){const f=new T.Mesh(new T.CylinderGeometry(.0108,.0092,.07,8),gloveM);f.position.set(-.03+i*.02,-.4,.006);f.rotation.x=.14;fore.add(f)}
    const th=new T.Mesh(new T.CylinderGeometry(.0115,.0095,.05,8),gloveM);th.position.set(-s*.038,-.35,.018);th.rotation.z=s*.7;fore.add(th);
    if(o.bands){const rm=new T.MeshStandardMaterial({color:0xe6e9ee,roughness:.3,metalness:.4,emissive:0x555a60});for(const yy of[-.1,-.2]){const bd=new T.Mesh(new T.CylinderGeometry(.047,.047,.03,16),rm);bd.position.y=yy;fore.add(bd)}}
    else if(o.cop){const cf=new T.Mesh(new T.CylinderGeometry(.04,.04,.03,14),M('#d8d8d8',.5));cf.position.y=-.27;fore.add(cf)}
    body.add(a);arms.push(a);bakeParent(rest);bakeParent(fore);
  }
  bakeParent(head);bakeParent(body);
  g.userData={body,legs,armR:arms[1],armL:arms[0],head,opts:o};
  g.traverse(m=>{if(m.isMesh)m.castShadow=true});
  return g;
}
function pick2(a){return a[Math.floor(Math.random()*a.length)]}

/* ---- готовая модель инспектора (GLB, пользовательская) ---- */
let COPT=null;
const COP_YAW=0,COP_H=1.8,COP_ARM=80;
/* опускаем руки из Т-позы: поворачиваем вершины рук вокруг плеч */
function poseArms(o){
  o.updateMatrix();const g=o.geometry,p=g.attributes.position,n=p.count,f=new Float32Array(n*3),v=new T.Vector3();
  let mnx=1e9,mxx=-1e9,mny=1e9,mxy=-1e9,raw=0;
  for(let i=0;i<n;i+=50)raw=Math.max(raw,Math.abs(p.getX(i)),Math.abs(p.getY(i)));
  const kq=raw>50?1/32767:1;   // квантованные int16 -> метры
  for(let i=0;i<n;i++){v.set(p.getX(i)*kq,p.getY(i)*kq,p.getZ(i)*kq).applyMatrix4(o.matrix);f[i*3]=v.x;f[i*3+1]=v.y;f[i*3+2]=v.z;mnx=Math.min(mnx,v.x);mxx=Math.max(mxx,v.x);mny=Math.min(mny,v.y);mxy=Math.max(mxy,v.y)}
  const cx=(mnx+mxx)/2,H=mxy-mny;
  // высота рук: среднее y у самых дальних по x вершин
  let sy=0,sc=0;for(let i=0;i<n;i++){if(Math.abs(f[i*3]-cx)>(mxx-mnx)*.36){sy+=f[i*3+1];sc++}}
  const py=sc?sy/sc:mny+H*.74,px=.19*H/1.775,ang=COP_ARM*Math.PI/180,ss=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  for(let i=0;i<n;i++){
    const x=f[i*3]-cx,y=f[i*3+1],ax=Math.abs(x),sg=x>=0?1:-1;
    const w=ss(px*1.05,px*1.75,ax)*ss(mny+H*.55,mny+H*.66,y);
    if(w<=0)continue;
    const phi=-sg*ang*w,c=Math.cos(phi),s=Math.sin(phi),dx=x-sg*px,dy=y-py;
    f[i*3]=cx+sg*px+dx*c-dy*s;f[i*3+1]=py+dx*s+dy*c;
  }
  g.setAttribute('position',new T.BufferAttribute(f,3));
  o.position.set(0,0,0);o.scale.set(1,1,1);o.quaternion.set(0,0,0,1);o.updateMatrix();
}
function loadCopGLB(done){
  fetch('lib/models/cop.glb').then(r=>r.arrayBuffer()).then(buf=>{
    const dv=new DataView(buf),jl=dv.getUint32(12,true);
    const j=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,jl)));
    (j.textures||[]).forEach(t=>{if(t.extensions&&t.extensions.EXT_texture_webp){t.source=t.extensions.EXT_texture_webp.source;delete t.extensions.EXT_texture_webp;if(!Object.keys(t.extensions).length)delete t.extensions}});
    j.extensionsUsed=(j.extensionsUsed||[]).filter(x=>x!=='EXT_texture_webp');j.extensionsRequired=(j.extensionsRequired||[]).filter(x=>x!=='EXT_texture_webp');
    const enc=new TextEncoder().encode(JSON.stringify(j)),padded=Math.ceil(enc.length/4)*4,jb=new Uint8Array(padded).fill(32);jb.set(enc);
    const rest=new Uint8Array(buf,20+jl),out=new Uint8Array(20+padded+rest.length),odv=new DataView(out.buffer);
    out.set(new Uint8Array(buf,0,12));odv.setUint32(8,out.length,true);odv.setUint32(12,padded,true);odv.setUint32(16,0x4E4F534A,true);out.set(jb,20);out.set(rest,20+padded);
    const loader=new T.GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
    loader.parse(out.buffer,'',gltf=>{
      S3.dbgGltf=gltf;const root=gltf.scene;let mesh=null;
      root.traverse(o=>{if(o.isMesh){if(COP_ARM)poseArms(o);o.geometry.computeVertexNormals();o.castShadow=true;o.material.side=T.DoubleSide;o.material.skinning=true;o.material.envMapIntensity=.6;paintMats.push(o.material);mesh=o}});
      const b1=new T.Box3().setFromObject(root),sz=b1.getSize(new T.Vector3()),s=COP_H/sz.y;
      root.scale.multiplyScalar(s);root.updateMatrix();
      const b2=new T.Box3().setFromObject(root),ct=b2.getCenter(new T.Vector3());root.position.set(-ct.x,-b2.min.y,-ct.z);root.updateMatrix();
      mesh.geometry.applyMatrix4(root.matrix);mesh.geometry.computeBoundingBox();mesh.geometry.computeBoundingSphere();
      S3.copGeo=mesh.geometry;
      const fin=px=>{addSkin(mesh.geometry,px);done({geo:mesh.geometry,mat:mesh.material},{size:sz.toArray(),scale:s,px:!!px})};
      fin(null);
    },err=>{console.warn('cop glb',err);done(null)});
  }).catch(e=>{console.warn('cop glb',e);done(null)});
}
/* ---- скелет и анимация для цельной модели ---- */
S3.batonSide=1;           // 1: жезл в руке со стороны +x, -1: со стороны -x
const RIG={hipY:.62,thX:.09,thY:.6,kneeY:.3,shX:.2,shY:1.15,elX:.27,elY:.83};
function addSkin(g,px){
  const p=g.attributes.position,n=p.count,si=new Uint16Array(n*4),sw=new Float32Array(n*4),uvA=g.attributes.uv,grp=new Uint8Array(n);
  let uvk=1;if(uvA){let mx=0;for(let i=0;i<n;i+=40)mx=Math.max(mx,uvA.getX(i),uvA.getY(i));uvk=mx>1.5?1/65535:1}
  const dark=i=>{if(!px||!uvA)return false;const u=uvA.getX(i)*uvk,v=uvA.getY(i)*uvk,xx=Math.min(px.width-1,Math.max(0,Math.floor(u*px.width))),yy=Math.min(px.height-1,Math.max(0,Math.floor(v*px.height))),o=(yy*px.width+xx)*4,d=px.data;return (d[o]*.3+d[o+1]*.59+d[o+2]*.11)/255<.2};
  const ss=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
  for(let i=0;i<n;i++){
    const x=p.getX(i),y=p.getY(i),ax=Math.abs(x);
    // рука = капсула вокруг оси плечо→локоть→запястье (а не просто порог по x)
    const dseg=(ax1,ay1,ax2,ay2)=>{const vx=ax2-ax1,vy=ay2-ay1,wx=ax-ax1,wy=y-ay1,tt=Math.max(0,Math.min(1,(wx*vx+wy*vy)/(vx*vx+vy*vy))),dx=ax-(ax1+vx*tt),dy=y-(ay1+vy*tt);return Math.sqrt(dx*dx+dy*dy+z0*z0)};
    const z0=p.getZ(i)*.7,dArm=Math.min(dseg(.2,1.16,.255,.86),dseg(.255,.86,.27,.55),dseg(.27,.55,.285,.26));
    // у пояса (y<1.0) рука начинается только снаружи от бедра: кобура/жезл у бедра остаются на корпусе
    const gate=1-ss(1.02,.92,y)*(1-ss(.215,.245,ax));
    let armA=(1-ss(.055,.092,dArm))*ss(1.3,1.2,y)*gate;const foreA=ss(.9,.76,y);
    if(y<1.14)armA=armA>.5?1:0;     // ниже плеча граница рука/корпус жёсткая
    grp[i]=y<1.14&&armA>.5?(x>0?2:3):1;
    const legA=ss(RIG.hipY,RIG.hipY-.12,y)*(1-armA),side=ss(-.025,.025,x),lowA=ss(RIG.kneeY+.08,RIG.kneeY-.06,y);
    const W=[[1,Math.max(0,1-armA-legA)]];
    if(armA>0){const b0=x>0?6:8;W.push([b0,armA*(1-foreA)],[b0+1,armA*foreA])}
    if(legA>0){W.push([2,legA*side*(1-lowA)],[3,legA*side*lowA],[4,legA*(1-side)*(1-lowA)],[5,legA*(1-side)*lowA])}
    // жезл (чёрный предмет на поясе со стороны жезла) -> жёстко к предплечью; кобура с другой стороны -> к бёдрам
    if(ax>.15&&y>.28&&y<.93&&dark(i)){const batSide=S3.batonSide>0?x>0:x<0;
      if(batSide){W.length=0;W.push([x>0?7:9,1])}else{W.length=0;W.push([1,1])}}
    W.sort((a,b)=>b[1]-a[1]);let sum=0;for(let k=0;k<4;k++)sum+=(W[k]?W[k][1]:0);
    for(let k=0;k<4;k++){si[i*4+k]=W[k]?W[k][0]:0;sw[i*4+k]=W[k]?W[k][1]/(sum||1):0}
    if(!sum){si[i*4]=1;sw[i*4]=1}
  }
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4));
  // убираем «мостики» между рукой и корпусом под плечом: именно они растягивались в чёрный лоскут
  if(g.index){const ia=g.index.array,keep=[];
    for(let t=0;t<ia.length;t+=3){const a=ia[t],b=ia[t+1],c=ia[t+2];
      const cy=(p.getY(a)+p.getY(b)+p.getY(c))/3,cax=(Math.abs(p.getX(a))+Math.abs(p.getX(b))+Math.abs(p.getX(c)))/3;
      const mixed=!(grp[a]===grp[b]&&grp[b]===grp[c]);
      if(mixed&&cy<1.14&&cy>.55&&cax>.1&&cax<.33)continue;
      keep.push(a,b,c)}
    g.setIndex(keep.length<65536?new T.Uint16BufferAttribute(keep,1):new T.Uint32BufferAttribute(keep,1))}
}
function buildCopRig(){
  const bones=[],mk=(nm,w,parent,pw)=>{const b=new T.Bone();b.name=nm;b.position.set(w[0]-(pw?pw[0]:0),w[1]-(pw?pw[1]:0),w[2]-(pw?pw[2]:0));if(parent)parent.add(b);bones.push(b);return b};
  const R=RIG,z=[0,0,0];
  const root=mk('root',z),hips=mk('hips',[0,R.hipY,0],root,z);
  const thP=mk('thP',[R.thX,R.thY,0],hips,[0,R.hipY,0]),shP=mk('shP',[R.thX,R.kneeY,0],thP,[R.thX,R.thY,0]);
  const thN=mk('thN',[-R.thX,R.thY,0],hips,[0,R.hipY,0]),shN=mk('shN',[-R.thX,R.kneeY,0],thN,[-R.thX,R.thY,0]);
  const arP=mk('arP',[R.shX,R.shY,0],hips,[0,R.hipY,0]),faP=mk('faP',[R.elX,R.elY,0],arP,[R.shX,R.shY,0]);
  const arN=mk('arN',[-R.shX,R.shY,0],hips,[0,R.hipY,0]),faN=mk('faN',[-R.elX,R.elY,0],arN,[-R.shX,R.shY,0]);
  arP.rotation.order=arN.rotation.order='YXZ';
  return{bones,root,hips,thP,shP,thN,shN,arP,faP,arN,faN};
}
function animCop(u,o){
  const r=u.rig,t=o.t,k=Math.min(1,(o.dt||.016)*14),tg=(b,x,y,zz)=>{b.rotation.x+=(x-b.rotation.x)*k;b.rotation.y+=(y-b.rotation.y)*k;b.rotation.z+=(zz-b.rotation.z)*k};
  let thP=0,shP=0,thN=0,shN=0,arP=0,arN=0,faP=-.12,faN=-.12,azP=.07,azN=-.07,ayP=0,ayN=0,hy=Math.sin(t*1.6)*.004,lean=0,twist=0;
  if(o.mv){const s=Math.sin(o.walk),c=Math.cos(o.walk);
    thP=-s*.75;thN=s*.75;shP=.15+.7*Math.max(0,s);shN=.15+.7*Math.max(0,-s);
    arP=s*.6;arN=-s*.6;faP=-.3-.3*Math.max(0,-s);faN=-.3-.3*Math.max(0,s);azP=.1;azN=-.1;hy=Math.abs(c)*.04;lean=.07;twist=s*.12}
  else{azP+=Math.sin(t*1.3)*.02;azN-=Math.sin(t*1.3+1)*.02}
  const P=S3.batonSide>0;
  if(r.baton){r.baton.visible=P&&(o.mode==='wave'||o.mode==='aim');r.batonN.visible=!P&&(o.mode==='wave'||o.mode==='aim')}
  const raise=(ax,fa,sweep)=>{if(P){arP=ax;faP=fa;azP=.25;ayP=sweep}else{arN=ax;faN=fa;azN=-.25;ayN=sweep}};
  if(o.mode==='wave')raise(-1.4,-.05,Math.sin(t*9)*.4*(P?-1:1));
  else if(o.mode==='aim')raise(-1.2,-.08,0);
  else if(o.mode==='talk'){const g=Math.sin(t*2.2)*.12;if(P){arN=-.55+g;faN=-1.0}else{arP=-.55+g;faP=-1.0}if(!P){arN=-.2;}else{arP=-.2}}
  tg(r.thP,thP,0,0);tg(r.shP,shP,0,0);tg(r.thN,thN,0,0);tg(r.shN,shN,0,0);
  tg(r.arP,arP,ayP,azP);tg(r.faP,faP,0,0);tg(r.arN,arN,ayN,azN);tg(r.faN,faN,0,0);
  r.hips.position.y+=(RIG.hipY+hy-r.hips.position.y)*k;
  r.hips.rotation.x+=(lean-r.hips.rotation.x)*k;r.hips.rotation.y+=(twist-r.hips.rotation.y)*k;
}
function makeCopMesh(){
  if(!COPT)return buildCop();
  const g=new T.Group(),body=new T.Group();g.add(body);
  const rig=buildCopRig();
  {const bat=new T.Group(),bm1=M(0x151515,.5),bm2=M(0xf2f2f2,.45);
    for(let i=0;i<8;i++){const sg=new T.Mesh(new T.CylinderGeometry(.021,.021,.07,10),i%2?bm2:bm1);sg.position.y=-.035-i*.07;bat.add(sg)}
    const tip=new T.Mesh(new T.SphereGeometry(.021,10,8),bm1);tip.position.y=-.575;bat.add(tip);
    bat.position.set(.012,-.06,0.0);bat.visible=false;rig.baton=bat;rig.faP.add(bat);rig.faN.add(bat.clone());rig.batonN=rig.faN.children[rig.faN.children.length-1];rig.batonN.visible=false}
  const sm=new T.SkinnedMesh(COPT.geo,COPT.mat);sm.add(rig.root);sm.updateMatrixWorld(true);sm.bind(new T.Skeleton(rig.bones));sm.castShadow=true;sm.frustumCulled=false;body.add(sm);
  const d=()=>new T.Group();
  g.userData={body,legs:[d(),d()],armR:d(),armL:d(),head:d(),gun:d(),baton:d(),opts:{},glb:true,rig};
  return g;
}
function swapCops(){
  if(S3.cop){const o=S3.cop,n=makeCopMesh();n.position.copy(o.position);n.rotation.copy(o.rotation);scene.remove(o);scene.add(n);S3.cop=n}
  if(S3.colMeshes){for(const m of S3.colMeshes.values())scene.remove(m);S3.colMeshes.clear()}
}
function buildCop(){
  const g=humanoid({coat:'#17191d',pants:'#17191d',vest:'#b4e02a',hat:'peak',hatc:'#121316',holster:1,cop:1,black:1,bands:1,scale:1.03});
  const u=g.userData;
  // жезл
  const bat=new T.Group();for(let i=0;i<7;i++){const s=new T.Mesh(new T.CylinderGeometry(.016,.016,.08,8),M(i%2?0xffffff:0x111111,.5));s.position.y=-i*.08;bat.add(s)}
  bat.position.set(0,-.62,0);bat.rotation.x=Math.PI/2;u.armR.add(bat);u.baton=bat;
  // радар
  const gun=new T.Group();box(.07,.1,.26,dark,0,0,.1,gun);box(.075,.04,.06,M(0xf97316,.4),0,.01,.25,gun);
  const lcd=new T.Mesh(new T.PlaneGeometry(.05,.03),new T.MeshBasicMaterial({color:0x4ade80}));lcd.position.set(0,.052,.05);lcd.rotation.x=-Math.PI/2;gun.add(lcd);
  gun.position.set(0,-.6,.02);gun.rotation.x=Math.PI/2.2;u.armL.add(gun);u.gun=gun;
  // рация на плече
  box(.05,.09,.04,dark,-.2,1.5,.05,u.body);
  g.userData.fpHide=[];
  return g;
}
function pedOpts(kind){
  switch(kind){
    case 'hooker':return{coat:'#c9b29a',pants:'#d0b9a2',skirt:1,hboots:1,hairlong:1,hair:'#e8c46a',hat:null,scale:1.0,scarf:'#e11d48'};
    case 'drunk':return{coat:'#3a3f44',pants:'#2a2e33',hat:'fur',scale:1.0,hair:'#444'};
    case 'vendor':return{coat:'#7a5c3a',pants:'#33291f',hat:'babushka',hatc:'#2f6f4f',long:1,skirtc:'#4a3828',scale:.95};
    case 'granny':return{coat:'#6e3a4d',pants:'#333',hat:'babushka',hatc:'#c9a227',long:1,skirtc:'#4b3a49',scale:.92};
    case 'tourist':return{coat:'#f97316',pants:'#2b4a7a',hat:'cap',hatc:'#e5e7eb',scale:1.02,hair:'#d9b36b'};
    case 'dealer':return{coat:'#1c2030',pants:'#15171f',hat:'fur',hatc:'#1c2030',scale:1.0,hair:'#222'};
    case 'racer':return{coat:'#7c2d12',pants:'#1c1917',hat:null,hair:'#3a2a1a',scale:1.02};
    case 'fight':return{coat:'#3f3f46',pants:'#27272a',hat:null,hair:'#2a1c10',scale:1.05};
    case 'jaywalker':return{coat:'#26324a',pants:'#1c2230',hat:null,hair:'#2a1c10',scale:1.04};
  }
  return{coat:'#555',pants:'#222'};
}
function buildPed(kind){
  const g=humanoid(pedOpts(kind));
  if(kind==='vendor'){const t=box(.9,.7,.5,M(0x6b4f3a,.8),0,.35,.7,g);box(.8,.02,.4,M(0xf1f5f9,.8),0,.72,.7,g);for(let i=0;i<5;i++){const p=new T.Mesh(new T.SphereGeometry(.07,8,6),M(0xd9a05b,.8));p.scale.y=.6;p.position.set(-.3+i*.15,.78,.7);g.add(p)}}
  if(kind==='tourist'){box(.34,.46,.18,M(0x2e5f3b,.8),0,1.2,-.22,g.userData.body)}
  if(kind==='granny'){for(const s of[-1,1])box(.2,.28,.12,M(s>0?0x2f4f9b:0x9b2f2f,.9),s*.26,.72,.0,g)}
  if(kind==='jaywalker')box(.34,.26,.08,M(0x222,.6),.32,.72,0,g);
  if(kind==='hooker')box(.18,.14,.06,M(0xb91c1c,.5),-.3,.9,.0,g);
  g.userData.kind=kind;return g;
}

/* ---------- мир ---------- */
function buildWorld(){
  // небо
  skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms:{top:{value:new T.Color('#aab6c4')},mid:{value:new T.Color('#d8dee6')},glow:{value:new T.Color('#ffffff')},gdir:{value:new T.Vector3(0,0,-1)}},
    vertexShader:'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 vP;uniform vec3 top;uniform vec3 mid;uniform vec3 glow;uniform vec3 gdir;void main(){vec3 d=normalize(vP);float h=clamp(d.y,0.,1.);vec3 c=mix(mid,top,pow(h,.55));float gl=pow(max(dot(d,normalize(gdir)),0.),6.)*(1.-h);c+=glow*gl*.55;gl_FragColor=vec4(c,1.);}'});
  const sky=new T.Mesh(new T.SphereGeometry(380,24,16),skyMat);scene.add(sky);
  // ---- реальные текстуры (Poly Haven, CC0) ----
  const TL=new T.TextureLoader();
  const ptex=(url,rx,ry,srgb)=>{const t=TL.load(url);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rx,ry);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());if(srgb)t.encoding=T.sRGBEncoding;return t};
  // дорога: фото асфальта + прозрачная разметка поверх
  const rx=17/2.6,ry=420/2.6;
  const road=new T.Mesh(new T.PlaneGeometry(17,420),new T.MeshStandardMaterial({map:ptex('lib/tex/asphalt_diff.jpg',rx,ry,true),normalMap:ptex('lib/tex/asphalt_nor.jpg',rx,ry,false),roughnessMap:ptex('lib/tex/asphalt_rough.jpg',rx,ry,false),normalScale:new T.Vector2(1.1,1.1),color:0x8c9097,roughness:1,envMapIntensity:.35}));
  road.rotation.x=-Math.PI/2;road.position.set(9.5,0,-150);road.receiveShadow=true;scene.add(road);
  const mk=roadTex();mk.repeat.set(1,420/17);
  const marks=new T.Mesh(new T.PlaneGeometry(17,420),new T.MeshStandardMaterial({map:mk,transparent:true,depthWrite:false,roughness:.85,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,envMapIntensity:.3}));
  marks.rotation.x=-Math.PI/2;marks.position.set(9.5,.008,-150);marks.receiveShadow=true;scene.add(marks);
  // снег: пятнистая маска
  const blot=(seedN)=>ctex(512,512,(g,w,h)=>{g.fillStyle='#000';g.fillRect(0,0,w,h);for(let i=0;i<seedN;i++){const x=Math.random()*w,y=Math.random()*h,r=rndv(14,70);const gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(.6,'rgba(255,255,255,.7)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill()}},true);
  // тротуары: плитка + снег пятнами
  for(const [x0,w] of [[-5.4,12],[22.6,10]]){
    const px=w/2.4,py=420/2.4;
    const m=new T.Mesh(new T.PlaneGeometry(w,420),new T.MeshStandardMaterial({map:ptex('lib/tex/pave_diff.jpg',px,py,true),normalMap:ptex('lib/tex/pave_nor.jpg',px,py,false),color:0xaab0b8,roughness:.95}));
    m.rotation.x=-Math.PI/2;m.position.set(x0,.14,-150);m.receiveShadow=true;scene.add(m);
    const sx=w/7,sy=420/7,bl=blot(46);bl.repeat.set(sx,sy);
    const sm=new T.Mesh(new T.PlaneGeometry(w,420),new T.MeshStandardMaterial({map:ptex('lib/tex/snow_diff.jpg',sx,sy,true),normalMap:ptex('lib/tex/snow_nor.jpg',sx,sy,false),alphaMap:bl,transparent:true,depthWrite:false,color:0xdfe5ec,roughness:.95,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
    sm.rotation.x=-Math.PI/2;sm.position.set(x0,.16,-150);sm.receiveShadow=true;scene.add(sm)}
  // бордюр
  const curbTex=ptex('lib/tex/curb_diff.jpg',140,1,true);
  for(const x of[1.05,18.0]){const c=new T.Mesh(new T.BoxGeometry(.3,.16,420),new T.MeshStandardMaterial({map:curbTex,color:0xb5bac2,roughness:.85}));c.position.set(x,.08,-150);c.receiveShadow=true;scene.add(c)}
  // снежный грунт за домами
  const gnd=new T.Mesh(new T.PlaneGeometry(600,600),new T.MeshStandardMaterial({map:ptex('lib/tex/snow_diff.jpg',120,120,true),normalMap:ptex('lib/tex/snow_nor.jpg',120,120,false),color:0xb4bdc8,roughness:1}));gnd.rotation.x=-Math.PI/2;gnd.position.set(0,-.02,-150);scene.add(gnd);
  // сугробы
  const snowM=new T.MeshStandardMaterial({map:ptex('lib/tex/snow_diff.jpg',1.5,1.5,true),normalMap:ptex('lib/tex/snow_nor.jpg',1.5,1.5,false),color:0xdde4ec,roughness:.95});
  {const bk=[];for(let i=0;i<120;i++){const side=sr()<.5;addGeo(bk,new T.SphereGeometry(srv(.5,1.0),10,6),side?srv(1.15,1.3):srv(18.1,19.2),.14,srv(-230,40),side?srv(.3,.5):srv(.8,1.4),srv(.2,.32),srv(1.2,3))}
   const bmx=new T.Mesh(mergeGeoms(bk),snowM);bmx.receiveShadow=true;scene.add(bmx)}
  // здания: панельные дома с окнами и остеклёнными балконами
  const tints=['#cdbfa0','#b9c4cf','#c9a08a','#d6d2c2','#a9b7a0','#bfb6c9'];
  const fac=tints.map(c=>facadeTex(c));
  const bm=fac.map(f=>new T.MeshStandardMaterial({map:f.map,emissiveMap:f.emis,emissive:0xffffff,emissiveIntensity:0,roughness:.9}));
  const roofG=[];
  for(const side of[-1,1]){let z=40;while(z>-230){
    const w=srv(18,34),h=srv(15,45),d=srv(14,22),vi=Math.floor(sr()*fac.length);
    const geo=new T.BoxGeometry(d,h,w),uv=geo.attributes.uv,rw=Math.max(1,Math.round(w/12)),rh=Math.max(1,Math.round(h/12)),rd=Math.max(1,Math.round(d/12));
    for(let i=0;i<uv.count;i++){let sx,sy;if(i<8){sx=rw;sy=rh}else if(i<16){sx=rd;sy=rw}else{sx=rd;sy=rh}uv.setXY(i,uv.getX(i)*sx,uv.getY(i)*sy)}
    const bx=side<0?-16-d/2:29+d/2,bz=z-w/2;
    const b=new T.Mesh(geo,bm[vi]);b.position.set(bx,h/2,bz);b.castShadow=z>-80;b.receiveShadow=true;scene.add(b);
    addGeo(roofG,new T.BoxGeometry(d+.4,.5,w+.4),bx,h+.2,bz,1);
    z-=w+srv(1,6);
  }}
  {const rm=new T.Mesh(mergeGeoms(roofG),snowM);scene.add(rm)}
  S3.bldMats=bm;
  // ---- стационарный радар («Стрелка»/камера на опоре) ----
  const rz=S3.toWorld(S3.RADAR_X,0).z;
  const polM=new T.MeshStandardMaterial({color:0x8e949c,roughness:.5,metalness:.7});
  const rp=new T.Mesh(new T.CylinderGeometry(.09,.12,6.2,10),polM);rp.position.set(.6,3.1,rz);rp.castShadow=true;scene.add(rp);
  const ra=new T.Mesh(new T.BoxGeometry(7,.14,.14),polM);ra.position.set(4.1,6.0,rz);ra.castShadow=true;scene.add(ra);
  const camB=new T.Mesh(new T.BoxGeometry(.5,.32,.8),new T.MeshStandardMaterial({color:0x1e2228,roughness:.4,metalness:.5}));camB.position.set(7.2,5.7,rz+.1);camB.castShadow=true;scene.add(camB);
  const lens=new T.Mesh(new T.CircleGeometry(.1,16),new T.MeshStandardMaterial({color:0x5588ff,emissive:0x2244aa,emissiveIntensity:.6,roughness:.1}));lens.position.set(7.2,5.7,rz+.51);scene.add(lens);
  const rsign=new T.Mesh(new T.PlaneGeometry(.9,.9),new T.MeshBasicMaterial({map:ctex(128,128,(g)=>{g.fillStyle='#1d5fc4';g.fillRect(0,0,128,128);g.strokeStyle='#fff';g.lineWidth=5;g.strokeRect(5,5,118,118);g.fillStyle='#fff';g.fillRect(28,48,72,44);g.fillStyle='#1d5fc4';g.beginPath();g.arc(64,70,16,0,7);g.fill();g.fillStyle='#fff';g.fillRect(44,38,22,10)})}));rsign.position.set(.6,4.4,rz+.14);scene.add(rsign);
  const bk=new T.Mesh(new T.PlaneGeometry(.95,.95),M(0x888,.5));bk.position.set(.6,4.4,rz+.12);scene.add(bk);
  S3.radarFlash=new T.Sprite(new T.SpriteMaterial({map:GLOW,color:0xffffff,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}));S3.radarFlash.scale.set(6,6,1);S3.radarFlash.position.set(7.2,5.6,rz+.7);scene.add(S3.radarFlash);
  // ели
  const gM=M(0x234a31,.9),sM=M(0xf1f5f9,.95),tM=M(0x4a3524,.9);
  const tg=[],sg2=[],trg=[];
  const tree=(x,z,s)=>{
    addGeo(trg,new T.CylinderGeometry(.12,.16,1.2,6),x,.14+.6*s,z,s);
    for(let i=0;i<4;i++){const r=1.5-i*.3,h=1.9;addGeo(tg,new T.ConeGeometry(r,h,9),x,.14+(1.5+i*1.05)*s,z,s);addGeo(sg2,new T.ConeGeometry(r*.8,h*.45,9),x,.14+(1.5+i*1.05+h*.28)*s,z,s)}};
  for(let z=30;z>-230;z-=srv(12,20)){tree(srv(-6.2,-5),z,srv(.9,1.25));tree(srv(23.3,25),z+srv(-4,4),srv(.9,1.3))}
  for(const [arr,mat,cast] of [[tg,gM,true],[sg2,sM,false],[trg,tM,false]]){const mm=new T.Mesh(mergeGeoms(arr),mat);mm.castShadow=cast;scene.add(mm)}
  // фонари
  S3.lamps=[];
  const poleM=M(0x3a3f45,.6,.6);
  const pG=[],hG=[];
  const headM2=new T.MeshStandardMaterial({color:0x888888,emissive:0xffd9a0,emissiveIntensity:0});
  const glowM=new T.SpriteMaterial({map:GLOW,color:0xffd9a0,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false});
  const poolM=new T.MeshBasicMaterial({map:GLOW,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false,color:0xffd9a0});
  const poolGeo=new T.PlaneGeometry(14,14);
  for(const side of[0,1])for(let z=-17;z>-230;z-=34){
    const x=side?18.4:.4,dir=side?-1:1;
    addGeo(pG,new T.CylinderGeometry(.07,.1,8,8),x,4.1,z,1);addGeo(pG,new T.BoxGeometry(2.6,.08,.08),x+dir*1.3,8,z,1);addGeo(hG,new T.BoxGeometry(.6,.12,.3),x+dir*2.5,7.95,z,1);
    const glow=new T.Sprite(glowM);glow.scale.set(5,5,1);glow.position.set(x+dir*2.5,7.7,z);scene.add(glow);
    const pool=new T.Mesh(poolGeo,poolM);pool.rotation.x=-Math.PI/2;pool.position.set(x+dir*2.5,.06,z);scene.add(pool);
    S3.lamps.push({head:{material:headM2},glow,pool});
  }
  {const pm1=new T.Mesh(mergeGeoms(pG),poleM);pm1.castShadow=true;scene.add(pm1);scene.add(new T.Mesh(mergeGeoms(hG),headM2))}
  // знак 60 и ДПС
  const signTex=ctex(256,256,(g,w,h)=>{g.fillStyle='#fff';g.beginPath();g.arc(128,128,124,0,7);g.fill();g.strokeStyle='#d62828';g.lineWidth=26;g.beginPath();g.arc(128,128,108,0,7);g.stroke();g.fillStyle='#111';g.font='bold 120px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText('60',128,138)});
  for(const z of[-22,-95]){const p=new T.Mesh(new T.CylinderGeometry(.04,.04,3,6),poleM);p.position.set(.3,1.6,z);scene.add(p);const s=new T.Mesh(new T.CircleGeometry(.4,24),new T.MeshBasicMaterial({map:signTex}));s.position.set(.3,3.2,z+.06);scene.add(s);const bk=new T.Mesh(new T.CircleGeometry(.42,24),M(0x888,.5));bk.position.set(.3,3.2,z+.03);scene.add(bk)}
  const dps=ctex(256,128,(g)=>{g.fillStyle='#1d4ed8';g.fillRect(0,0,256,128);g.fillStyle='#fff';g.font='bold 62px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText('ДПС',128,66);g.strokeStyle='#fff';g.lineWidth=6;g.strokeRect(6,6,244,116)});
  const bd=new T.Mesh(new T.PlaneGeometry(1.8,.9),new T.MeshBasicMaterial({map:dps}));bd.position.set(-7.5,2.6,-24);scene.add(bd);
  const bp=new T.Mesh(new T.CylinderGeometry(.05,.05,2.6,6),poleM);bp.position.set(-7.5,1.3,-24.05);scene.add(bp);
  // снег
  const N=3200,pos=new Float32Array(N*3);for(let i=0;i<N;i++){pos[i*3]=srv(-30,50);pos[i*3+1]=srv(0,26);pos[i*3+2]=srv(-70,20)}
  const sg=new T.BufferGeometry();sg.setAttribute('position',new T.BufferAttribute(pos,3));
  snowPts=new T.Points(sg,new T.PointsMaterial({color:0xffffff,size:.16,map:GLOW,transparent:true,opacity:.9,depthWrite:false,sizeAttenuation:true}));snowPts.frustumCulled=false;scene.add(snowPts);
}

/* ---------- инициализация ---------- */
S3.init=function(cv){
  canvas=cv;
  renderer=new T.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
  S3.prMax=Math.min(window.devicePixelRatio||1,1.5);renderer.setPixelRatio(S3.prMax);
  renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.82;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  scene=new T.Scene();scene.fog=new T.FogExp2(0xa9b6c6,.0068);
  camera=new T.PerspectiveCamera(52,16/9,.1,500);
  GLOW=glowTex();
  // окружение для бликов
  const ec=document.createElement('canvas');ec.width=512;ec.height=256;const eg=ec.getContext('2d');
  const gr=eg.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#c5d2e2');gr.addColorStop(.48,'#eef2f7');gr.addColorStop(.5,'#8a93a0');gr.addColorStop(1,'#343a42');eg.fillStyle=gr;eg.fillRect(0,0,512,256);
  eg.fillStyle='rgba(255,255,255,.9)';eg.fillRect(60,30,120,26);eg.fillRect(300,50,150,18);
  const et=new T.CanvasTexture(ec);et.mapping=T.EquirectangularReflectionMapping;et.encoding=T.sRGBEncoding;
  const pm=new T.PMREMGenerator(renderer);envRT=pm.fromEquirectangular(et);scene.environment=envRT.texture;pm.dispose();
  try{new T.RGBELoader().setDataType(T.UnsignedByteType).load("lib/hdr/sky.hdr?v=1",tex=>{tex.mapping=T.EquirectangularReflectionMapping;const p2=new T.PMREMGenerator(renderer);envRT=p2.fromEquirectangular(tex);scene.environment=envRT.texture;p2.dispose();tex.dispose()})}catch(e){}
  hemi=new T.HemisphereLight(0xdfe8f5,0x8a94a0,.7);scene.add(hemi);
  sun=new T.DirectionalLight(0xfff0dd,2.2);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);
  const sc=sun.shadow.camera;sc.left=-22;sc.right=22;sc.top=22;sc.bottom=-22;sc.near=1;sc.far=120;sun.shadow.bias=-.0004;sun.shadow.normalBias=.04;
  scene.add(sun);scene.add(sun.target);
  patrolLight=new T.PointLight(0xff2222,0,9,2);scene.add(patrolLight);
  buildWorld();
  // патрульная машина
  const makePatrol=()=>{const pc={model:'Lada Vesta',color:'#f2f4f7',type:'sedan',kind:'patrol',plate:'А001АА 77',vis:{}};
    const pg=buildVehicle(Object.assign(pc,{info:{plateShown:'Н012ВВ 77'}}));
    pg.position.set(-4.3,.14,-11);pg.rotation.y=Math.PI*.97;scene.add(pg);S3.patrol=pg};
  if(S3.usePack)loadPack(makePatrol);else makePatrol();
  loadCopGLB((m,info)=>{if(m){COPT=m;S3.copInfo=info;swapCops()}});
  // инспектор
  S3.cop=buildCop();scene.add(S3.cop);S3.cop.position.set(.4,.14,-4);S3.cop.rotation.y=Math.PI;
  S3.copS={x:.4,z:-4,yaw:Math.PI,walk:0,arm:0,swing:0};
  S3.cam={x:-1.2,y:2.6,z:2,lx:3,ly:1.4,lz:-14};
  S3.resize();
  window.addEventListener('resize',S3.resize);
};
S3.resize=function(){
  const st=canvas.parentElement;const w=st.clientWidth;const mob=document.documentElement.classList.contains('m')&&!(document.body&&document.body.classList.contains('norot')&&window.innerHeight>window.innerWidth);
  const h=mob?Math.max(120,st.clientHeight):Math.round(w*(window.innerHeight<720?.5:.5625));
  renderer.setSize(w,h,false);canvas.style.height=h+'px';camera.aspect=w/h;camera.updateProjectionMatrix();
};
S3.info=()=>renderer.info;S3.setView=v=>{VIEW=v};S3.getView=()=>VIEW;

/* ---------- синхронизация ---------- */
function ensureCar(c){
  let m=carMeshes.get(c.id);
  if(!m){if(S3.usePack&&!PACK.ready&&!PACK.failed)return null;m=buildVehicle(c);m.userData.cid=c.id;m.userData.prev=null;scene.add(m);carMeshes.set(c.id,m)}
  return m;
}
const _v=new T.Vector3();
const scrBox=(obj,L,W,H)=>{ // экранный bbox объекта
  const pts=[];for(const a of[-1,1])for(const b of[-1,1])for(const h of[0,1])pts.push(new T.Vector3(a*W/2,h*H,b*L/2));
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,depth=1e9;const w=canvas.clientWidth,hh=canvas.clientHeight;
  let vis=0;for(const p of pts){p.applyMatrix4(obj.matrixWorld);depth=Math.min(depth,camera.position.distanceTo(p));p.project(camera);if(p.z>1)continue;vis++;const sx=(p.x+1)/2*w,sy=(1-p.y)/2*hh;x0=Math.min(x0,sx);x1=Math.max(x1,sx);y0=Math.min(y0,sy);y1=Math.max(y1,sy)}
  if(!vis)return null;return{x0,y0,x1,y1,depth};
};
S3.screenOf=function(simX,simY,height){
  const p=S3.toWorld(simX,simY);_v.set(p.x,height||1.6,p.z).project(camera);
  if(_v.z>1)return null;return{x:(_v.x+1)/2*canvas.clientWidth,y:(1-_v.y)/2*canvas.clientHeight};
};
S3.carScreen=function(c){const m=carMeshes.get(c.id);if(!m)return null;const h=m.userData.hit;const b=scrBox(m,h.L,h.W,h.H);if(!b)return null;return{x:(b.x0+b.x1)/2,top:b.y0,bottom:b.y1,w:b.x1-b.x0,depth:b.depth}};
S3.pedScreen=function(p){const m=pedMeshes.get(p.id);if(!m)return null;const b=scrBox(m,.7,.7,1.9);if(!b)return null;return{x:(b.x0+b.x1)/2,top:b.y0,bottom:b.y1,depth:b.depth}};
S3.pickCar=function(px,py,cars,filter){
  let best=null,bd=1e9;
  for(const c of cars){if(filter&&!filter(c))continue;const m=carMeshes.get(c.id);if(!m)continue;const h=m.userData.hit;const b=scrBox(m,h.L,h.W,h.H);if(!b)continue;
    const pad=Math.max(8,14-b.depth*.06);
    if(px>=b.x0-pad&&px<=b.x1+pad&&py>=b.y0-pad&&py<=b.y1+pad){const sc=Math.hypot((px-(b.x0+b.x1)/2)/((b.x1-b.x0)/2+2),(py-(b.y0+b.y1)/2)/((b.y1-b.y0)/2+2))+b.depth*.002;if(sc<bd){bd=sc;best=c}}}
  return best;
};
S3.pickPed=function(px,py,peds){
  let best=null,bd=1e9;
  for(const p of peds){const m=pedMeshes.get(p.id);if(!m)continue;const b=scrBox(m,.8,.8,1.9);if(!b)continue;
    if(px>=b.x0-12&&px<=b.x1+12&&py>=b.y0-14&&py<=b.y1+10&&b.depth<bd){bd=b.depth;best=p}}
  return best;
};
const lerpAng=(a,b,t)=>{let d=b-a;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;return a+d*t};
let ringH,ringS;
function ring(col){const m=new T.Mesh(new T.RingGeometry(1.0,1.18,36),new T.MeshBasicMaterial({color:col,transparent:true,opacity:.9,side:T.DoubleSide,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.y=.2;m.visible=false;scene.add(m);return m}

S3.update=function(S,G,dt,mouse){
  if(!ringH){ringH=ring(0xffb703);ringS=ring(0x86efac)}
  const t=S.anim;
  // ---- время суток ----
  const clk=S.night?520:(S.clock||0);
  const night=clamp((clk-290)/210,0,1);               // 0 — день, 1 — ночь
  const early=clamp(1-clk/60,0,1)*.4;                  // утренние сумерки
  const dusk=Math.sin(clamp((clk-250)/260,0,1)*Math.PI);
  const dayTop=new T.Color('#7f93ab'),dayMid=new T.Color('#bcc7d4'),nightTop=new T.Color('#050a1a'),nightMid=new T.Color('#16213d'),duskMid=new T.Color('#e9a27a');
  const top=dayTop.clone().lerp(nightTop,night),mid=dayMid.clone().lerp(duskMid,dusk*.7).lerp(nightMid,night);
  skyMat.uniforms.top.value.copy(top);skyMat.uniforms.mid.value.copy(mid);skyMat.uniforms.glow.value.set('#ff9a5a').multiplyScalar(dusk*(1-night*.6));
  scene.fog.color.copy(mid);scene.fog.density=(G.day===3?.02:.0075)+night*.002;
  hemi.intensity=lerp(.7,.2,night);hemi.color.set('#dfe8f5').lerp(new T.Color('#1a2a55'),night);
  sun.intensity=lerp(2.2,.18,night);sun.color.set('#fff0dd').lerp(new T.Color(dusk>.2?'#ff9d62':'#8fa8ff'),Math.max(night,dusk*.6));
  renderer.toneMappingExposure=lerp(.82,1.1,night);
  const sunEl=lerp(.55,.12,clamp(clk/540,0,1));
  const cs=S3.copS;
  sun.position.set(cs.x-30*Math.cos(sunEl)*.6,40*Math.sin(sunEl)+8,cs.z-22);sun.target.position.set(cs.x,0,cs.z);
  for(const m of paintMats)m.envMapIntensity=lerp(.75,.1,night);
  scene.environment&&(scene.environment=envRT.texture);
  for(const m of S3.bldMats)m.emissiveIntensity=night*1.1;
  if(S3.radarFlash)S3.radarFlash.material.opacity=clamp((S.radarFlash||0)*4,0,1);
  for(const l of S3.lamps){l.head.material.emissiveIntensity=night*3;l.glow.material.opacity=night*.9;l.pool.material.opacity=night*.55}

  // ---- машины ----
  const alive=new Set();
  for(const c of S.cars){
    alive.add(c.id);const m=ensureCar(c);if(!m)continue;
    const p=S3.toWorld(c.x,c.y+(c.wob||0));
    const prev=m.userData.prev;
    let yaw=m.userData.yaw!=null?m.userData.yaw:(c.dir>0?0:Math.PI);
    if(prev){const dx=p.x-prev.x,dz=p.z-prev.z;if(Math.hypot(dx,dz)>.004){const tgt=Math.atan2(dx,dz);yaw=lerpAng(yaw,tgt,.25)}}
    if(c.vis&&c.vis.drunk)yaw+=(c.rot||0)*.4;
    m.userData.prev={x:p.x,z:p.z};m.userData.yaw=yaw;
    m.position.set(p.x,.14*0,p.z);m.rotation.y=yaw;
    m.visible=true;
    // качка при торможении
    const ud=m.userData;ud.pitch=lerp(ud.pitch||0,c.braking?.03:(c.state==='leaving'?-.02:0),.15);ud.inner.rotation.x=ud.pitch;
    const ds=c.v*ZS*dt;for(const w of ud.wheels)w.rotation.x+=ds/(ud.sp.r||.33);
    ud.tailM.emissiveIntensity=c.braking?3:.5+night*1.2;ud.headM.emissiveIntensity=.25+night*3.2;
    ud.pool.material.opacity=night*.55*(c.alpha??1);
    // поворотники
    const on=c.signal&&Math.floor(t*3)%2===0;
    for(const s of ud.sig){s.visible=!!on&&(c.signal==='H'||(c.signal==='R'&&s.userData.side<0)||(c.signal==='L'&&s.userData.side>0))}
    // мигалки
    if(ud.flags.lights){const ph=Math.floor(t*6)%2;ud.flags.lights[0].material.emissiveIntensity=ph?3:.2;ud.flags.lights[1].material.emissiveIntensity=ph?.2:3}
    if(ud.flags.flash){ud.flags.flash[0].material.emissive=ud.flags.flash[0].material.emissive||new T.Color();ud.flags.flash[0].material.emissive.set(Math.floor(t*8)%2?0x3b6cf0:0x000000)}
    // исчезновение при задержании
    if(c.alpha<1){ud.inner.traverse(o=>{if(o.material&&!o.material._fade){o.material=o.material.clone();o.material._fade=1}if(o.material){o.material.transparent=true;o.material.opacity=Math.max(0,c.alpha)}})}
  }
  for(const [id,m] of carMeshes)if(!alive.has(id)){scene.remove(m);carMeshes.delete(id)}

  // ---- пешеходы ----
  const palive=new Set();
  for(const p of (S.peds||[])){
    palive.add(p.id);let m=pedMeshes.get(p.id);
    if(!m){m=buildPed(p.kind);scene.add(m);pedMeshes.set(p.id,m)}
    m.position.set(p.x,.14,p.z);
    m.rotation.y=lerpAng(m.rotation.y,p.yaw,.2);
    const u=m.userData,sp=Math.abs(p.vz||0)>.05?1:0;p.ph=(p.ph||0)+dt*(sp?7:0);
    u.legs[0].rotation.x=Math.sin(p.ph)*.55*sp;u.legs[1].rotation.x=-Math.sin(p.ph)*.55*sp;
    u.armL.rotation.x=-Math.sin(p.ph)*.4*sp;u.armR.rotation.x=Math.sin(p.ph)*.4*sp;
    if(p.kind==='drunk'){m.rotation.z=Math.sin(t*1.8+p.id)*.1;u.body.rotation.z=Math.sin(t*2.3+p.id)*.08}
    if(p.kind==='hooker'){u.body.rotation.z=Math.sin(t*.9+p.id)*.025}
    if(p.kind==='granny'||p.kind==='vendor'){u.body.rotation.x=.08}
    if(p.kind==='jaywalker'){u.armL.rotation.x=-1.2;u.armL.rotation.z=.2;u.head.rotation.y=Math.sin(t*1.5)*.5}
  }
  for(const [id,m] of pedMeshes)if(!palive.has(id)){scene.remove(m);pedMeshes.delete(id)}

  // ---- инспектор ----
  const car=S.pulling||(S.cur&&S.cur.car);
  const cop=S3.cop,u=cop.userData;let tx,tz,tyaw,aimCar=null;
  const hover=S.hover,sel=S.sel;
  if(S.cur&&S.cur.ped){const pm=S.cur.ped;tx=pm.x-.9;tz=pm.z;tyaw=Math.PI/2}
  else if(car&&(S.pulling||G.state==='inspect')){const p=S3.toWorld(car.x,car.y);tx=.45;tz=p.z+.1;tyaw=Math.PI/2;if(S.pulling&&car.state==='pulling'){tx=.45;tz=Math.min(-3.2,p.z+3.5);tyaw=Math.atan2(p.x-tx,p.z-tz)}}
  else{tx=.45;tz=-4;tyaw=Math.PI;aimCar=sel||hover;if(aimCar&&aimCar.dir>0&&aimCar.state==='drive'){const p=S3.toWorld(aimCar.x,aimCar.y);tyaw=Math.atan2(p.x-cs.x,p.z-cs.z)}}
  const dx=tx-cs.x,dz=tz-cs.z,dist=Math.hypot(dx,dz);
  const spd=Math.min(dist*5,9);
  if(dist>.02){const st=Math.min(dist,spd*dt);cs.x+=dx/dist*st;cs.z+=dz/dist*st}
  const moving=dist>.25;cs.walk+=dt*(moving?9:0);
  if(moving){cs.yaw=lerpAng(cs.yaw,Math.atan2(dx,dz),Math.min(1,dt*10))}else cs.yaw=lerpAng(cs.yaw,tyaw,Math.min(1,dt*6));
  cop.position.set(cs.x,.14,cs.z);cop.rotation.y=cs.yaw;
  const sw=moving?Math.sin(cs.walk)*.6:0;u.legs[0].rotation.x=sw;u.legs[1].rotation.x=-sw;u.armL.rotation.x=-sw*.5;
  u.body.position.y=Math.abs(Math.sin(cs.walk))*(moving?.03:0)+Math.sin(t*1.5)*.004;
  if(u.glb){const wv=S.pulling&&S.pulling.state==='pulling';
    const mode=wv?'wave':(sel&&sel.state==='drive'&&!moving?'aim':((G.state==='inspect'&&S.cur&&!S.pulling)?'talk':'idle'));
    animCop(u,{mv:moving,walk:cs.walk,mode,t,dt})}
  // правая рука: жезл
  let armTarget=0,wave=0;
  if(S.pulling&&S.pulling.state==='pulling'){armTarget=-1.45;wave=Math.sin(t*9)*.45}
  else if(sel&&sel.state==='drive'&&sel.dir>0){armTarget=-1.2}      // тянется целиться
  cs.arm=lerp(cs.arm,armTarget,Math.min(1,dt*10));
  u.armR.rotation.x=moving?sw*.5:cs.arm;u.armR.rotation.z=-wave-(cs.arm<-1?.25:0);
  u.armL.rotation.z=0;
  if(sel&&sel.state==='drive'&&!moving){u.armL.rotation.x=-1.3;u.gun.visible=true}else if(u.gun)u.gun.visible=true;
  u.head.rotation.y=Math.sin(t*.6)*.08;

  // ---- камера ----
  let cx,cy,cz,lx,ly,lz;
  if(VIEW===0){
    const talk=(S.pulling||(S.cur&&G.state==='inspect'));
    cx=cs.x-1.7;cy=2.35;cz=cs.z+(talk?4.6:5.4);
    lx=cs.x+(talk?3.2:3.0);ly=1.35;lz=cs.z-(talk?3:14);
    if(talk&&car){const p=S3.toWorld(car.x,car.y);lx=p.x*.6+cs.x*.4+.6;lz=p.z-1.5;}
  }else if(VIEW===1){
    cx=cs.x;cy=1.68;cz=cs.z-.15;
    const cw2=canvas.clientWidth||1,ch2=canvas.clientHeight||1;
    const nx=mouse&&mouse.x>0?clamp((mouse.x/cw2-.5)*2,-1,1):0,ny=mouse&&mouse.x>0?clamp((mouse.y/ch2-.5)*2,-1,1):0;
    const car2=S.pulling||(S.cur&&S.cur.car);
    if(car2&&(G.state==="inspect"||S.pulling)){const p=S3.toWorld(car2.x,car2.y);lx=p.x;lz=p.z;ly=1.1}
    else{S3.fpYaw=lerp(S3.fpYaw||0,-nx*.75,Math.min(1,dt*6));S3.fpPitch=lerp(S3.fpPitch||0,-ny*.3,Math.min(1,dt*6));
      const a=S3.fpYaw;lx=cx+Math.sin(a)*30+3;lz=cz-Math.cos(a)*30;ly=cy+Math.tan(S3.fpPitch)*30}
  }else{cx=-11;cy=17;cz=cs.z+26;lx=8;ly=0;lz=cs.z-26}
  if(S3.dbgCam){const q=S3.dbgCam;cx=q.x;cy=q.y;cz=q.z;lx=q.lx;ly=q.ly;lz=q.lz;S3.cam.x=cx;S3.cam.y=cy;S3.cam.z=cz;S3.cam.lx=lx;S3.cam.ly=ly;S3.cam.lz=lz}
  const k=Math.min(1,dt*4.5);
  S3.cam.x=lerp(S3.cam.x,cx,k);S3.cam.y=lerp(S3.cam.y,cy,k);S3.cam.z=lerp(S3.cam.z,cz,k);
  const kl=VIEW===1?Math.min(1,dt*14):k*1.4;
  if(VIEW===1){S3.cam.x=cx;S3.cam.y=cy;S3.cam.z=cz}
  S3.cam.lx=lerp(S3.cam.lx,lx,kl);S3.cam.ly=lerp(S3.cam.ly,ly,kl);S3.cam.lz=lerp(S3.cam.lz,lz,kl);
  camera.position.set(S3.cam.x+Math.sin(t*.4)*.02,S3.cam.y,S3.cam.z);camera.lookAt(S3.cam.lx,S3.cam.ly,S3.cam.lz);
  const fpv=VIEW===1;u.body.visible=!fpv;u.legs.forEach(l=>l.visible=!fpv);
  if(fpv){u.armR.visible=true}
  // ---- коллеги на посту ----
  if(!S3.colMeshes)S3.colMeshes=new Map();
  for(const col of (S.col||[])){
    let cm=S3.colMeshes.get(col.id);
    if(!cm){cm=makeCopMesh();cm.userData.cs={x:col.x,z:col.z,yaw:col.yaw,walk:0};cm.scale.setScalar(.98+col.id*.02);scene.add(cm);S3.colMeshes.set(col.id,cm)}
    const cs2=cm.userData.cs,cu=cm.userData;
    const ddx=col.tx-cs2.x,ddz=col.tz-cs2.z,dd=Math.hypot(ddx,ddz);
    if(dd>.03){const st=Math.min(dd,Math.min(dd*4,7)*dt);cs2.x+=ddx/dd*st;cs2.z+=ddz/dd*st}
    const mv=dd>.4;cs2.walk+=dt*(mv?9:0);
    let ty=Math.PI;if(col.mode==="talk")ty=Math.PI/2;else if(col.mode==="wave")ty=Math.PI/2;
    if(mv)cs2.yaw=lerpAng(cs2.yaw,Math.atan2(ddx,ddz),Math.min(1,dt*10));else cs2.yaw=lerpAng(cs2.yaw,ty,Math.min(1,dt*6));
    cm.position.set(cs2.x,.14,cs2.z);cm.rotation.y=cs2.yaw;
    const swc=mv?Math.sin(cs2.walk)*.6:0;cu.legs[0].rotation.x=swc;cu.legs[1].rotation.x=-swc;cu.armL.rotation.x=-swc*.5;
    cu.armR.rotation.x=col.mode==="wave"?-1.45:(mv?swc*.5:-.2);cu.armR.rotation.z=col.mode==="wave"?-Math.sin(t*9)*.45-.25:0;
    cu.body.position.y=Math.sin(t*1.5+col.id)*.004;
    if(cu.glb)animCop(cu,{mv,walk:cs2.walk,mode:col.mode==='wave'?'wave':col.mode==='talk'?'talk':'idle',t:t+col.id*1.7,dt});
  }
  // ---- кольца выбора ----
  const setRing=(r,c2,scale)=>{if(!c2||c2.state!=='drive'){r.visible=false;return}const m=carMeshes.get(c2.id);if(!m){r.visible=false;return}const h=m.userData.hit;r.visible=true;r.position.set(m.position.x,.2,m.position.z);r.scale.set(h.W*.75+.3,h.W*.75+.3,1);r.rotation.z=0;r.scale.y=h.L*.62;r.rotation.x=-Math.PI/2;r.rotation.y=0;r.rotation.order='XYZ';r.quaternion.setFromEuler(new T.Euler(-Math.PI/2,0,m.rotation.y,'YXZ'))};
  setRing(ringS,sel);setRing(ringH,(hover&&hover!==sel&&hover.dir>0)?hover:null);
  // ---- патруль ----
  const pl=S3.patrol&&S3.patrol.userData.flags.lights;if(pl){const ph=Math.floor(t*5)%2;pl[0].material.emissiveIntensity=ph?3:.2;pl[1].material.emissiveIntensity=ph?.2:3;patrolLight.color.set(ph?0xff2222:0x2255ff);patrolLight.intensity=5+night*8;patrolLight.position.set(-4.3,3.2,-11)}
  // ---- снег ----
  const sp=snowPts.geometry.attributes.position,fall=(G.day===3?7:3.2);
  for(let i=0;i<sp.count;i++){let y=sp.getY(i)-(fall+(i%7)*.3)*dt,x=sp.getX(i)+Math.sin(t*.7+i)*.4*dt-.4*dt;if(y<0){y=26;x=srv(-30,50)}sp.setXYZ(i,x,y,sp.getZ(i))}
  sp.needsUpdate=true;snowPts.position.set(cs.x*.0,0,cs.z);snowPts.material.opacity=.85;
  if(dt>0){S3.ema=(S3.ema||.016)*.97+Math.min(dt,.1)*.03;S3.adT=(S3.adT||0)+dt;
    if(S3.adT>3){S3.adT=0;const pr=renderer.getPixelRatio();
      if(S3.ema>.03&&pr>1){renderer.setPixelRatio(Math.max(1,pr-.25));S3.resize()}
      else if(S3.ema<.0175&&pr<S3.prMax){renderer.setPixelRatio(Math.min(S3.prMax,pr+.25));S3.resize()}
      else if(S3.ema>.045&&pr<=1&&sun.castShadow){sun.castShadow=false}}}
  renderer.render(scene,camera);
};
window.Scene3D=S3;
})();
