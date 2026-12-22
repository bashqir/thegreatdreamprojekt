// Служебный выход из депо. Локальная +Z объекта смотрит в комнату.
import * as T from 'three';
import {frame} from './prefabs.js';
import {mat} from './ps1.js';

export function metroTunnel(B,x,z,r,o={}){
  const F=frame(B,x,z,r-90), len=Math.min(48,Math.max(8,+o.len||12));
  const half=len/2,n=Math.max(2,Math.round(len/4)),step=len/n;
  const ceiling=B.indoor ? B.H-F.y : 5.8;
  const H=Math.min(5.6,ceiling-.12), rise=Math.max(.15,H-2.6);
  const steel=0x9ca6a5, teal=0x449e9b, amber=0xffac55;
  const trim={noCol:true,noNav:true};
  const block=(u,y,v,w,h,d,tex,col)=>F.box(u,y,v,w,h,d,tex,col,trim);
  const glow=(u,y,v,w,h,d,col)=>{
    F.geo(new T.BoxGeometry(w,h,d).translate(u,y,v),mat(null,col,{basic:true}));
  };
  const back=-half+.18;
  // Положение не зависит от порядка маркеров игрока в шаблоне.
  if(o.arrival!==false) B.depotExit={pt:F.pt(back+3.2,0), yaw:F.th+Math.PI/2, y:F.y+.03};
  F.box(0,.015,0,len,.03,8.35,'tiles_floor',0xc6ceca,{noNav:true});
  block(0,.036,0,len,.015,.33,'hazard',0xffcc53);
  for(const s of [-1,1]){
    block(0,.035,s*3.22,len,.016,.085,'metal',amber);
    F.box(0,1.3,s*4.32,len,2.6,.32,'tiles_metro_green',0xd3dbda);
    block(0,.5,s*4.12,len,.58,.1,'metal_dark',steel);
    block(0,2.28,s*4.13,len,.18,.09,'metal',teal);
  }
  // Фасетный свод. Коллизии из наклонённых плит, без коробки поперёк тоннеля.
  const profile=[];
  for(let i=0;i<=12;i++){
    const a= Math.PI*i/12;
    profile.push([4.32*Math.cos(a),2.6+rise*Math.sin(a)]);
  }
  function vault(u,w,rib){
    for(let i=0;i<12;i++){
      const [v0,y0]=profile[i],[v1,y1]=profile[i+1];
      const length=Math.hypot(v1-v0,y1-y0),angle=Math.atan2(y1-y0,v0-v1);
      const depth=rib ? .38 : .23,offset=rib?-.12:0;
      const y=(y0+y1)/2+offset*Math.cos(angle),v=(v0+v1)/2+offset*Math.sin(angle);
      const g=new T.BoxGeometry(w,depth,length+.08);
      const uv=g.attributes.uv;
      for(let j=0;j<uv.count;j++)uv.setX(j,uv.getX(j)*(rib?1:len/3));
      g.rotateX(angle);g.translate(u,y,v);
      F.geo(g,mat(rib?'metal_dark':'tunnel_panel',rib?steel:0xbfc6bf));
      if(!rib){
        const [px,pz]=F.pt(u,v);
        B.colliders.push([px,F.y+y,pz,w/2,depth/2,(length+.08)/2,F.th,angle,0]);
      }
    }
  }
  vault(0,len,false);
  // Торец повторяет свод. В центре закрытая створка с сигнальной полосой.
  const cap=new T.Shape();
  cap.moveTo(4.32,0);
  for(const [v,y] of profile) cap.lineTo(v,y);
  cap.lineTo(-4.32,0);cap.closePath();
  const g=new T.ExtrudeGeometry(cap,{depth:.23,bevelEnabled:false});
  g.rotateY(-Math.PI/2); g.translate(back+.06,0,0);
  F.geo(g,mat('tunnel_panel',steel));
  const [bx,bz]=F.pt(back,0);
  B.colliders.push([bx,F.y+H/2,bz,.12,H/2,4.32,F.th,0,0]);
  F.mark(back,0,.32,8.5);
  for(const s of [-1,1]){
    block(back+.105,1.4,s*1.25,.085,2.8,2.47,'metal_dark',0xa7bab9);
    block(back+.16,1.29,s*1.25,.025,.27,2.45,'hazard',amber);
    block(back+.19,1.42,s*2.58,.26,2.84,.18,'metal',steel);
    glow(back+.33,2.35,s*2.58,.035,.42,.09,0xff483a);
  }
  const header=Math.min(3.28,H-.8);
  for(const [u,dir,txt] of [[half-.32,-1,'出口   ↑   EXIT'],[half-.32,1,'車両基地   DEPOT'],[back+.3,1,'立入禁止   01']]){
    if(dir===1 || u<0) block(u,header,0,.28,.66,3.8,'metal_dark',steel);
    F.label(txt,u+dir*.15,header,0,dir*90,{w:320,h:48,size:29,pw:3.64,ph:.54,bg:u<0?'#57211c':'#103130',fg:'#fff9d6',border:'#71bdb5'});
  }
  for(const s of [-1,1]){
    block(half-.32,(header+H)/2,s*1.52,.1,H-header,.1,'metal_dark',steel);
    glow(half-.32,header-.34,s*.91,.15,.035,1.75,0xafffee);
  }
  // Трассы коммуникаций за рёбрами, три разных сечения.
  for(const s of [-1,1]){
    for(const [y,rad,col] of [[.98,.11,0x793f2c],[1.24,.074,steel],[1.42,.046,0x404a4b]]){
      const pipe=new T.CylinderGeometry(rad,rad,len,7,1,true);
      pipe.rotateZ(Math.PI/2);pipe.translate(0,y,s*3.98);
      F.geo(pipe,mat('metal',col));
    }
  }
  for(let i=0;i<=n;i++){
    const end=i===0||i===n,w=end ? .48 : .23,u=-half+i*step+(i===0?w/2:i===n?-w/2:0);
    vault(u,w,true);
    for(const s of [-1,1]){
      block(u,1.36,s*4,w,2.72,.47,'metal_dark',steel);
      block(u,.54,s*3.91,w+.16,.82,.59,'concrete',0xacafa9);
      block(u,1.69,s*3.74,w,.62,.045,'hazard',0xe8c571);
      if(end){
        block(u,2.19,s*3.68,.54,.73,.32,'metal_dark',0x828684);
        glow(u,2.34,s*3.67,.57,.16,.17,s<0?0xff4432:0x70eed3);
        glow(u,2.08,s*3.67,.57,.12,.17,0x573431);
      }
    }
    if(i===n)continue;
    const a=-half+(i+.5)*step,s=i%2?-1:1;
    block(a,2.03,3.98*s,1.84,.26,.23,'metal_dark',0x757b80);
    glow(a,2.03,3.85*s,1.63,.105,.055,i%4===2?amber:0xbde9e6);
    glow(a,.28,-s*3.76,.42,.045,.095,0x60b1ad);
    if(i%3===0){
      const sign={w:192,h:48,size:24,pw:1.55,ph:.41,bg:'#17353b',fg:'#e5ecd6',border:'#87b8ac'};
      F.label('保線  '+String(i+1).padStart(2,'0'),a,1.84,-s*4.06,s>0?0:180,sign);
    }
    if(i%4===1){
      F.box(a,1.25,s*3.78,.78,1.64,.51,'metal',0x93433a);
      glow(a,1.83,s*3.5,.4,.06,.035,amber);
      block(a,1.1,s*3.49,.46,.54,.05,'metal_dark',0x878779);
    }
  }
  // Ограничиваем число источников на длинных участках.
  F.light(half+.9,0,{y:3,i:4,d:10,col:0xffcf96});
  F.light(back+1.6,0,{y:2.6,i:3,d:8,col:0xff9876});
  const lights=Math.min(6,Math.ceil(len/5));
  for(let j=0;j<lights;j++){
    const i=Math.floor((j+.5)*n/lights),u=-half+(i+.5)*step;
    F.light(u,(i%2?-1:1)*2.65,{y:2.24,i:3.1,d:8.6,col:i%4===2?0xffb66a:0xb8e6e8});
  }
}
