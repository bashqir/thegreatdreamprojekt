// Варианты двух клубных моделей. Номера граней относятся к assets/npc, исходные
// геометрия, текстуры и материалы остаются у посетителей клуба.
import { maleEars } from './club-hair.js';
import { paintMaleFace } from './club-face.js';
import * as T from 'three';
import { ASSETS } from './assets.js';
import { Rig } from './character.js';
import { makeRng } from './util.js';

const uniforms = new Map();
function paint(src, luna, panic) {
  const c=document.createElement('canvas'); c.width=c.height=512;
  const g=c.getContext('2d'), rng=makeRng(2051);
  g.drawImage(src.image,0,0);
  const rect=(col,x,y,w,h)=>{g.fillStyle=col;g.fillRect(x,y,w,h);};
  function poly(col,...p) {
    g.fillStyle=col;g.beginPath();for(let i=0;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);g.closePath();g.fill();
  }
  // Перед пиджака, лацканы, воротник, бейдж и галстук.
  g.save();g.translate(260,12);
  const base=luna?'#343449':'#2e3945', lapel=luna?'#59576a':'#505c66';
  rect(base,0,0,240,240);
  for(let i=0;i<240;i+=6)rect('#ffffff09',i,0,1,240);
  poly('#191f2a',55,0,185,0,120,164);
  poly('#e3dfce',75,0,165,0,120,119);
  for(let s of [-1,1]){
    g.save();g.translate(120,0);g.scale(s,1);
    poly(lapel,36,0,70,26,48,38,61,44,0,150);
    poly('#737886',36,0,40,0,0,150);
    poly('#fff6de',0,18,28,0,35,9,20,43);
    rect('#1a1b26',32,165,42,4);rect(lapel,32,169,42,3);
    g.restore();
  }
  const tie=luna?'#b04951':'#467f8a';
  poly(tie,110,23,130,23,126,37,114,37);
  poly(tie,115,37,125,37,132,86,120,117,108,86);
  if(luna)poly('#dc6961',93,30,120,39,148,30,144,53,120,43,96,53);
  rect('#1a1b26',119,144,2,74);
  for(let y of [145,174,203])rect('#beb699',115,y,5,5);
  rect('#9eaaae',172,73,11,8);rect('#ece6cf',162,80,31,20);
  rect(tie,162,80,31,4);rect('#53616d',165,87,9,10);
  rect('#626268',177,88,13,2);rect('#626268',177,92,9,2);
  g.restore();
  // Ткань и светлые пряди с тёмными корнями.
  rect(base,250,250,205,136);
  for(let i=0;i<2000;i++)rect('#ffffff0c',260+Math.floor(rng()*186),265+Math.floor(rng()*110),2,1);
  rect('#242836',250,386,205,69);rect('#211f28',250,455,205,53);
  rect('#e3dfce',454,268,42,45);
  for(let x=151;x<234;x+=2) {
    const k=rng(), col=k<.2?'#998368':k<.6?'#bea989':'#d5c09b';
    rect(col,x,135,2,82);rect('#e3d3b5',x,151+Math.floor(k*14),2,7);
    rect('#907a61',x,200+Math.floor(k*12),2,9);
  }
  if(!luna){
    g.save();g.translate(18,222);paintMaleFace(g,1,panic);g.restore();
  }else if(panic){
    const dark='#332536';
    // Растушёвка до цвета щеки конкретной модели, без прямоугольной заплатки.
    function blend(cx,cy,w,h) {
      const area=g.getImageData(cx-w,cy-h,w*2,h*2), data=area.data;
      const skin=g.getImageData(71,311,1,1).data;
      for(let y=-h;y<h;y++)for(let x=-w;x<w;x++){
        const a=Math.max(0,Math.min(1,(1-Math.hypot(x/w,y/h))*5));
        const i=((y+h)*w*2+x+w)*4;
        for(let j=0;j<3;j++)data[i+j]+=(skin[j]-data[i+j])*a;
      }
      g.putImageData(area,cx-w,cy-h);
    }
    blend(59,290,24,21);blend(105,290,24,21);blend(83,325,24,12);
    for(let s of [-1,1]) {
      g.save();g.translate(82,0);g.scale(s,1);
      if(luna)g.translate(0,2);
      poly(dark,7,277,12,272,18,273,36,282,18,277,12,276);
      poly(dark,8,290,13,282,26,281,34,287,35,296,29,301,15,301,9,296);
      poly('#fff6de',10,291,15,285,26,284,32,288,33,295,28,300,16,300,11,296);
      rect(luna?'#43606e':'#586265',17,287,8,10);rect('#171522',19,288,4,8);rect('#ffffff',17,287,3,3);
      rect('#f8ece1',34,304,2,5);rect('#928586',36,307,1,3);
      g.restore();
    }

    poly(dark,68,328,72,320,78,317,87,317,94,321,96,328,89,331,75,331);
    rect('#fff1d9',76,320,13,2);rect('#c46e73',76,327,13,3);
  }
  const m=new T.CanvasTexture(c);m.flipY=false;m.colorSpace=src.colorSpace;
  m.magFilter=m.minFilter=T.NearestFilter;m.generateMipmaps=false;return m;
}

function tailor(mesh,luna) {
  const src=mesh.geometry, kept=[];
  if(src.index.count!==(luna?2997:4866)) return null;
  const geo=src.toNonIndexed(), {position:p,uv}=geo.attributes;
  for(let i=0;i<p.count;i+=3) {
    const f=i/3;
    // Пучки, ремень сумки, ремонтная накладка, карманы и инструменты.
    if(luna ? (f>=785&&f<847)||f>=883 :
      (f>=294&&f<478)||(f>=520&&f<580)||(f>=738&&f<798)||f>=1506)continue;
    kept.push(i,i+1,i+2);
    if(f<168)continue;
    if(f>=(luna?764:1448)){
      for(let j=i;j<i+3;j++){
        // У мужской стрижки боковые грани ссылались на одноцветный тёмный шов.
        if(uv.getX(j)*512<151)uv.setXY(j,(188+250*p.getX(j))/512,(200-430*(p.getY(j)-1.4))/512);
        if(luna&&f>=847&&f<871&&p.getY(j)<1.43)p.setY(j,p.getY(j)+.009);
      }
      continue;
    }
    const front=(luna?f>=342&&f<418:f>=194&&f<294) && p.getZ(i)+p.getZ(i+1)+p.getZ(i+2)>.045;
    for(let j=i;j<i+3;j++){
      const x=p.getX(j),y=p.getY(j);
      if(front)uv.setXY(j,(380+x*(luna?650:550))/512,(12+(1.25-y)*505)/512);
      else {
        const collar=luna?f>=418&&f<450:f<194;
        const hand=luna?f>=260&&f<342:(f>=1128&&f<1190)||(f>=1362&&f<1448);
        const row=hand||y<.17?478:y<.865?417:315;
        uv.setXY(j,(collar?470:350+x*200)/512,(collar?290:row+12*Math.sin(20*y))/512);
      }
    }
  }
  if(!luna){
    // Reuse the discarded temple blocks' vertex space in the office mesh.
    const ears=maleEars(geo),base=1506*3;
    for(let i=0;i<ears.attributes.position.count;i++){
      for(const key of ['position','normal','skinIndex','skinWeight'])
        geo.attributes[key].copyAt(base+i,ears.attributes[key],i);
      uv.setXY(base+i,(18+ears.attributes.uv.getX(i)*128)/512,(222+ears.attributes.uv.getY(i)*128)/512);
      kept.push(base+i);
    }
  }
  geo.setIndex(kept);geo.userData.shared=true;
  const maps=[false,true].map(fear=>paint(mesh.material.map,luna,fear));
  const mats=maps.map(map=>{const m=mesh.material.clone();m.onBeforeCompile=mesh.material.onBeforeCompile;m.customProgramCacheKey=mesh.material.customProgramCacheKey;m.map=map;return m;});
  return {geo,mats};
}
export function officeRig(model) {
  const rig=new Rig(ASSETS.residents[model]);
  rig.root.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    if(!uniforms.has(model))uniforms.set(model,tailor(o,model==='Luna'));
    const kit=uniforms.get(model);if(!kit)return;
    o.geometry=kit.geo;
    rig.fear=active=>{o.material=kit.mats[active?1:0];};
    rig.fear(false);
  });
  return rig;
}
