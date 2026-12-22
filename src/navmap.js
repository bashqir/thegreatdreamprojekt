import * as THREE from 'three';
import { PS1Post } from './ps1.js';

// Центр кадра, охват на глубине цели, высота метки, азимут и угол снижения в градусах.
const views = {
  metro:        [  0,-12.15, 4,    9.6, 1.46,  18, 34],
  town:         [  0,   1.65,-4,   12,   1.35,  18, 40],
  office:       [ -2,   2,   -2,    7.7, 2.55,  16, 24],
  skyscraper:   [  2,   3,   -6,   11,   3.8,   45, 28],
  forest:       [-10,    .6,  1,    8.6,  .55, -22, 38],
  bunker:       [-10.7,-12.4,-1.4,  5.4, 1.1,  -23, 31],
  highway:      [  8,   .16,  3,    7.4, .66,  32, 27],
  mall:         [  7.25, .8, -3,    7,   1.35, -14, 33],
  construction: [ -6,   1.5,  6,    9,   2.44,  34, 29],
  port:         [  4,    .4, 10,    9,   1.15,  27, 44],
};

// Две общие сетки. Цвет граней и ребра запекаются один раз при загрузке игры.
function survey(scene) {
  const pos=[], colors=[], lines=[], edges=[];
  // Отрезки буферов по зонам. При смене допуска меняется только цвет.
  const ranges=[];
  function district(zone) {
    ranges.push({zone, face:colors.length, edge:edges.length});
  }
  const cube=new THREE.BoxGeometry(), pine=new THREE.ConeGeometry(1,1,5);
  const rock=new THREE.IcosahedronGeometry(.58,0);
  const slope=new THREE.CylinderGeometry(.49,.707,1,4).rotateY(Math.PI/4);
  const shapes=[cube,pine,rock,slope].map(g=>[g.index?g.toNonIndexed():g,new THREE.EdgesGeometry(g)]);
  const m=new THREE.Matrix4(), p=new THREE.Vector3(), c=new THREE.Color();
  let level=0;
  const tilt=new THREE.Matrix4();
  function part(x,y,z,w,h,d,color,yaw=0,shape=0,outline=true,pitch=0) {
    const [solid,wire]=shapes[shape];
    m.makeRotationY(yaw);
    if(pitch) m.multiply(tilt.makeRotationX(pitch));
    m.scale(p.set(w,h,d)).setPosition(x,y+level,z);
    c.setHex(color);
    function push(g,a,b,k) {
      const v=g.attributes.position;
      for(let i=0;i<v.count;i++){
        p.fromBufferAttribute(v,i).applyMatrix4(m);
        // Один тон на треугольник, без сглаживания между соседними гранями.
        const tone=g===solid&&Math.max(w,h,d)<18 ? k*([.70,1.09,.91,1.22][Math.floor(i/3)%4]) : k;
        a.push(p.x,p.y,p.z); b.push(c.r*tone,c.g*tone,c.b*tone);
      }
    }
    push(solid,pos,colors,1);
    if(outline) push(wire,lines,edges,.84);
  }
  const sea=0x061924, land=0x103243, road=0x081d2b, wall=0x28738a, glass=0x14435c,
    steel=0x47969e, light=0x79f7ee, amber=0xffac41;
  const box=(x,y,z,w,h,d,col)=>part(x,y,z,w,h,d,col,0,0,false);
  box(0,-.55,0,160,.1,160,sea);
  part(0,-.3,-4,31,.56,25,land);
  part(4,-.3,9.5,10,.56,2,land);
  for(const z of [-9,-5,-1,2,7.8]) box(0,.01,z,29,.03,.49,road);
  for(const x of [-5,-1,3,9]) box(x,.02,-4,.49,.04,23,road);
  // Двадцать домов. У парковки и разрушенной башни собственные силуэты.
  for(let i=0;i<20;i++) {
    const x=i%5*2-4,z=Math.floor(i/5)*2-8;
    const office=x===-2&&z===-2, tower=x===2&&z===-6, club=x===0&&z===-4;
    district(office?'office':tower?'skyscraper':'town');
    const h=office?4:tower?5:club?2.45:.65+((i*17)%11)*.19;
    const w=office||tower?1.5:1.24;
    part(x,h/2,z,w,h,w,office?steel:i%2?wall:glass);
    const step=office ? .34:.44;
    for(let y=.4;y<h-.1;y+=step) {
      box(x,y,z+w/2,w*.91,.15,.025,office?road:glass);
      box(x+w/2,y,z,.025,.15,w*.91,glass);
      if(Math.round(y*10+i)%3===0) box(x+.23,y,z+w/2+.02,.32,.11,.02,light);
    }
    if(tower) {
      for(let j=0;j<4;j++) {
        const a=[1.2,.5,.9,.28][j];
        part(x+(j%2-.5)*.74,h+a/2,z+(j<2?-.37:.37),.72,a,.72,glass);
        box(x+(j%2-.5)*1.24,h+a+.21,z+(j<2?-.62:.62),.04,.5,.04,amber);
      }
    } else part(x,h+.18,z,w*.87,.36,w*.8,steel,0,3,false);
    if(!office&&!club&&!tower&&i%3===0) part(x,h+.44,z,.38,.28,.38,wall,i,3,false);
    if(office||club) {
      part(x,.22,z+w/2,.84,.44,.28,road);
      box(x,.47,z+w/2,.98,.08,.37,amber);
      if(office) for(const dx of [-.6,.6]) box(x+dx,2,z+.76,.055,4,.04,light);
    }
  }
  district('forest');
  part(-10,.46,1,2.3,.92,1.55,steel,0,3);
  part(-10,.35,1.78,1.43,.7,.14,road);
  box(-10,.76,1.89,1.57,.08,.12,amber);
  box(-10,.045,2.6,1.4,.05,1.55,glass);
  // Сто деревьев на одном треугольном рельефе. Просвет перед тоннелем оставляем свободным.
  let seed=317;
  function random() {
    seed=Math.imul(seed,1664525)+1013904223>>>0;
    return seed/4294967296;
  }
  const ridge=[];
  for(let j=0;j<=12;j++){
    const row=[];
    for(let i=0;i<=10;i++){
      const x=-15.3+i*.98, z=-8.6+j*1.07;
      const rise=Math.min(1,Math.max(0,(Math.hypot(x+10,z-1)-1.6)*.5));
      row.push([x,.04+rise*(.08+random()*.51+Math.max(0,-z-4)*.19),z]);
    }
    ridge.push(row);
  }
  function facet(a,b,d) {
    const tone=.62+random()*.95;
    c.setHex(0x195060).multiplyScalar(tone);
    for(const v of [a,b,d]){
      pos.push(...v); colors.push(c.r,c.g,c.b);
    }
  }
  const sites=[];
  for(let j=0;j<12;j++) for(let i=0;i<10;i++){
    const a=ridge[j][i], b=ridge[j+1][i], d=ridge[j][i+1], e=ridge[j+1][i+1];
    facet(a,b,d); facet(d,b,e);
    const u=.18+random()*.64, v=.18+random()*.64;
    const x=a[0]+u*.98, z=a[2]+v*1.07;
    if(Math.abs(x+10)<1.64&&z>-.45) continue;
    if(z>1&&Math.abs(x+10+(z-1)*.4)<1.12) continue;
    const y=u+v<=1 ? a[1]*(1-u-v)+b[1]*v+d[1]*u : e[1]*(u+v-1)+b[1]*(1-u)+d[1]*(1-v);
    sites.push([x,y,z]);
  }
  for(let i=sites.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [sites[i],sites[j]]=[sites[j],sites[i]];
  }
  for(const [x,y,z] of sites.slice(0,100)){
    const k=(.61+random()*.54)*(z>2?.77:1), yaw=random()*6.28;
    part(x,y+.36*k,z,.16*k,.82*k,.16*k,steel,yaw,3,false);
    if(random()<.57){
      part(x,y+.93*k,z,.57*k,1.22*k,.56*k,0x208592,yaw,1,false);
      part(x+.05*k,y+1.46*k,z,.42*k,1.17*k,.42*k,0x49b8b2,yaw+.63,1,false);
    } else {
      part(x,y+1.08*k,z,1.2*k,1.58*k,1.12*k,0x349eaa,yaw,2,false,.22);
      part(x+.28*k,y+1.39*k,z-.08*k,.74*k,.84*k,.8*k,0x54b8bf,yaw,2,false,-.31);
    }
  }
  district('highway');
  // Две узкие полосы с выходом вдоль города и поворотом над линией метро.
  function bridge(x,z,length,yaw,car) {
    const cs=Math.cos(yaw), sn=Math.sin(yaw);
    const slab=(a,y,b,w,h,d,c,shape=0)=>part(x+a*cs+b*sn,y,z+b*cs-a*sn,w,h,d,c,yaw,shape,false);
    slab(0,.51,0,1.08,.12,length,glass);
    for(const side of [-.51,.51]) slab(side,.61,0,.045,.09,length,steel);
    for(let i=.36;i<length;i+=.78) slab(0,.584,i-length/2,.045,.02,.4,light);
    for(let i=1;i<length;i+=2.1) slab(0,.225,i-length/2,.35,.45,.24,wall);
    for(const [a,b] of car){
      slab(a,.66,b,.23,.14,.45,amber);
      slab(a,.76,b,.21,.11,.29,steel,3);
    }
  }
  bridge(10,-5.5,19.3,0,[[-.24,-3],[.24,2],[-.24,8]]);
  bridge(8.7,5.3,4.1,-Math.PI/4,[[.24,0]]);
  bridge(2.1,6.6,10.9,Math.PI/2,[[.24,2],[-.24,-1.7]]);
  part(8,.15,3,.6,.3,.44,wall);
  for(const x of [7.86,8.14]) box(x,.11,3.225,.22,.22,.02,road);
  part(8,.315,3,.65,.065,.5,steel,0,3,false);
  box(8,.26,3.245,.61,.038,.06,light);
  district('mall');
  part(7.25,.78,-3,3.8,1.56,3,glass);
  part(7.25,1.59,-3,4,.16,3.2,steel);
  part(7.25,1.84,-3,1.5,.4,1.3,wall,0,3);
  for(let i=-3;i<=3;i++) box(7.25+i*.49,.65,-1.47,.36,1.25,.04,steel);
  box(7.25,1.32,-1.4,3.8,.08,.08,amber);
  district('construction');
  // Котлован и башенный кран
  part(-6,.04,6,3,.08,2.7,road);
  for(const x of [-7,-5]) for(const z of [5,7]) part(x,1,z,.16,2,.16,steel);
  for(const y of [.68,1.46]) part(-6,y,6,2.4,.12,2.4,wall);
  part(-7.65,1.73,5,.31,3.46,.31,amber);
  part(-6.62,3.35,5,4.35,.2,.26,amber);
  part(-8.48,3.09,5,.56,.45,.51,steel);
  box(-5.32,2.78,5,.04,1.14,.04,light);
  part(-5.32,2.2,5,.23,.23,.23,amber);
  district('port');
  // Причал
  part(4,0,11.9,6,.83,1.65,wall,0,3,true,Math.PI);
  part(6,.85,11.9,1,1.23,1.4,steel);
  box(6,1.18,12.62,.92,.22,.02,road);
  for(let i=0;i<5;i++){
    part(2+i*.68,.73,11.9,.61,.62,1.2,i%2?glass:amber);
    part(2+i*1.1,.35,9.3,.96,.7,.76,steel);
  }
  // Отдельный слой под сплошной поверхностью. Общие буферы, меняется только диапазон отрисовки.
  const split=[pos.length/3,lines.length/3];
  function stationFloor(x,z,w,d){
    level=-13;
    part(x,-.25,z,w,.5,d,wall);
    box(x,.88,z-d/2,w,1.76,.14,glass);
    for(const y of [.35,1.52]) box(x,y,z-d/2+.1,w,.075,.09,steel);
    for(const dx of [-1,1]) {
      box(x+dx*w/2,.33,z,.13,.66,d,glass);
      box(x+dx*w/2,.7,z,.14,.08,d,light);
    }
  }
  district('bunker');
  stationFloor(-10.7,-1.36,4.25,4.1);
  // Заглублённый шлюз, вентиляция и марш до поверхности.
  part(-11.25,.54,-2.51,2.52,1.08,1.35,steel,0,3);
  box(-11.25,.42,-1.82,1.72,.84,.14,road);
  for(const dx of [-.38,.38]) part(-11.25+dx,.39,-1.74,.71,.76,.08,glass);
  box(-11.25,.89,-1.75,1.74,.1,.11,amber);
  for(let j=0;j<4;j++) part(-11.8+j*.36,1.21,-2.55,.18,.38,.45,wall);
  part(-11.26,.08,-.9,1.76,.16,1.52,wall);
  for(let j=0;j<9;j++) part(-9.45,.073*(j+1),-1.6+j*.24,.85,.146*(j+1),.25,steel);
  level=0;
  district('metro');
  stationFloor(0,4.3,10.65,5.6);
  // Метро, состав и платформы
  for(const z of [3.15,4.85]) part(0,.14,z,7,.28,.8,wall);
  for(let i=-15;i<16;i++) box(i*.24,.06,4,.09,.07,.95,steel);
  for(const z of [3.71,4.29]) box(0,.12,z,8,.06,.05,light);
  for(let i=-1;i<=1;i++) {
    const x=i*2.08;
    part(x,.49,4,1.96,.72,.84,steel);
    part(x,.9,4,1.96,.22,.84,wall,0,3,false);
    box(x,.62,4.43,1.96,.29,.02,road);
    for(let j=-2;j<=2;j++) box(x+.36*j,.62,4.45,.25,.19,.02,light);
    box(x,.4,4.45,1.96,.08,.02,amber);
    box(x+.99,.65,4,.02,.28,.68,road);
  }
  // Арочные порталы тоннелей.
  for(const side of [-1,1]){
    const x=side*4.43;
    for(const dz of [-1,1]) {
      part(x,.58,4+dz,.99,1.16,.33,wall);
      part(x,1.41,4+dz*.74,1,.32,.94,steel,0,0,false,dz*.78);
    }
    part(x,1.73,4,1,.31,.94,wall);
    box(x+side*.44,.73,4,.1,1.48,1.7,0x03070b);
    for(const dz of [-.88,.88]) box(x-side*.51,.75,4+dz,.07,.35,.12,amber);
  }
  for(const x of [-3,-1,1,3]){
    part(x,.92,2.28,.19,1.8,.21,steel);
    box(x,1.58,2.3,1.5,.1,.22,light);
  }
  for(let i=0;i<12;i++) {
    const h=(i+1)*1.85/12;
    box(1.05+i*.23,h/2,5.98,.24,h,.82,steel);
  }
  level=0;
  for(const side of [-1,1]) for(const z of [3.7,4.3]){
    part(side*8,-12.86,z,6,.1,.08,steel);
  }
  const batches=[];
  function batch(a,b,wire) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(b,3));
    if(wire) scene.add(new THREE.LineSegments(g,new THREE.LineBasicMaterial({vertexColors:true})));
    else {
      g.computeVertexNormals();
      scene.add(new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1})));
    }
    batches.push(g);
    return g.attributes.color;
  }
  const faces=batch(pos,colors,false), wire=batch(lines,edges,true);
  district(null);
  const original=faces.array.slice(), outlines=wire.array.slice();
  let previous='';
  function layer(under){
    batches.forEach((g,i)=>g.setDrawRange(under?split[i]:0,under?g.attributes.position.count-split[i]:split[i]));
  }
  function access(open){
    const key=[...open].join(',');
    if(key===previous) return;
    previous=key;
    for(let i=0;i<ranges.length-1;i++){
      const a=ranges[i], b=ranges[i+1];
      if(open.has(a.zone)){
        faces.array.set(original.subarray(a.face,b.face),a.face);
        wire.array.set(outlines.subarray(a.edge,b.edge),a.edge);
      } else {
        // У крон нет каркаса. В тени оставляем видимыми только освещённые грани.
        if(a.zone==='forest') {
          for(let j=a.face;j<b.face;j++) faces.array[j]=original[j]*.052;
        } else faces.array.fill(0,a.face,b.face);
        const gain=a.zone==='bunker'||a.zone==='port' ? 1.65 : 1;
        for(let j=a.edge;j<b.edge;j+=3) {
          wire.array[j]=.018*gain; wire.array[j+1]=.13*gain; wire.array[j+2]=.16*gain;
        }
      }
    }
    faces.needsUpdate=wire.needsUpdate=true;
  }
  return {access,layer};
}

export function navigationMap(renderer,pin,sidebar) {
  const canvas=renderer.domElement;
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(49,1,.08,115);
  scene.background=new THREE.Color(0x05131e);
  scene.add(new THREE.AmbientLight(0xbdeaff,1.45));
  const sun=new THREE.DirectionalLight(0xffffff,2.4);
  sun.position.set(-5,9,4); scene.add(sun);
  const {access,layer}=survey(scene);
  // Отдельное разрешение и эффекты, общий контекст и шейдер игры.
  const post=new PS1Post(renderer);
  post.quad.material.defines.NAV_HOLO=1;
  post.uniforms.tDepot={value:null};
  post.uniforms.uSurface={value:1};
  post.uniforms.uDither.value=1.5;
  function fit(w,h){
    const scale=Math.max(1,Math.round(h/240));
    pin.style.setProperty('--map-px',scale+'px');
    const rw=Math.round(w/scale), rh=Math.round(h/scale);
    post.rt.setSize(rw,rh);
    post.uniforms.uRes.value.set(rw,rh);
  }
  fit(innerWidth,innerHeight);
  // Прогрев геометрии и обеих программ под заставкой.
  camera.position.set(0,0,40);
  post.render(scene,camera);
  let pose, move, dirty=true, w,h,left;
  new ResizeObserver(()=>{dirty=true;}).observe(sidebar);
  window.addEventListener('resize',()=>{dirty=true;});
  function draw(now,background) {
    if(!pose||(!dirty&&!move&&background===post.uniforms.tDepot.value)) return;
    post.uniforms.tDepot.value=background;
    if(dirty){
      w=canvas.clientWidth; h=canvas.clientHeight; left=sidebar.getBoundingClientRect().right;
      if(!w||!h||left>=w) return;
      fit(w,h);
      dirty=false;
    }
    if(move){
      const {start,end,t0,duration,lift,swing}=move;
      const t=THREE.MathUtils.clamp((now-t0)/duration,0,1);
      const u=t*t*(3-2*t), arc=4*u*(1-u);
      pose=end.map((v,i)=>THREE.MathUtils.lerp(start[i],v,u));
      // Разворот по дуге, с запасом высоты над крышами между районами.
      pose[3]+=lift*arc;
      pose[5]+=swing*arc;
      pose[6]+=arc*Math.min(15,lift*2);
      pin.style.opacity=String(THREE.MathUtils.smoothstep(t,.68,.94));
      if(t>=1) move=null;
    }
    const [x,y,z,span,dy,yaw,pitch]=pose;
    const rad=Math.PI/180;
    const distance=span*Math.min(1.6,Math.max(1,h/(w-left)*.96))/(2*Math.tan(camera.fov*rad/2));
    const radius=distance*Math.cos(pitch*rad);
    camera.position.set(x+Math.sin(yaw*rad)*radius,y+distance*Math.sin(pitch*rad),z+Math.cos(yaw*rad)*radius);
    // Скрываем смену слоя коротким затуханием у самой плоскости земли.
    layer(camera.position.y<0);
    post.uniforms.uSurface.value=THREE.MathUtils.smoothstep(Math.abs(camera.position.y),0,1.35);
    camera.lookAt(x,y,z);
    // Внеосевая проекция сохраняет перспективу и оставляет место для списка.
    camera.setViewOffset(w,h,-left/2,0,w,h);
    post.render(scene,camera);
    const markerX = x < -9 && y < -6 ? -11.25 : x;
    const v=new THREE.Vector3(markerX,y+dy,z+(x < -9 ? (y < -6 ? -.36 : .68) : 0)).project(camera);
    pin.style.left=(1+v.x)*50+'%'; pin.style.top=Math.max((1-v.y)*h*.5, h*.106)+'px';
  }
  function focus(zone,opening) {
    const end=views[zone]||views.metro;
    dirty=true;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pose=end; move=null; pin.style.opacity='1'; return;
    }
    // Первый заход из общего плана. При быстром выборе продолжаем из текущего положения.
    const start=opening||!pose ? [0,1,1,23,1,end[5]-32,57] : pose;
    const gap=Math.hypot(start[0]-end[0],start[2]-end[2]);
    const below=start[1]<-6&&end[1]<-6;
    const duration=Math.abs(start[1]-end[1])>6 ? 1300 : Math.min(1260,720+gap*30);
    const lift=opening||below?0:Math.min(10,1.3+gap*.5);
    const swing=opening?0:Math.sign(end[0]-start[0]||1)*Math.min(15,gap*1.6);
    pose=start; pin.style.opacity='0';
    move={start,end,lift,swing,duration,t0:performance.now()};
  }
  return {focus,draw,access};
}

