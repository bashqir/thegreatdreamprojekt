import * as T from 'three';


const ivory=0xc7c5b4, dark=0x26343d,cyan=0x65fff1;
export function registerTech({def,B,C}){
  function unit(id,w,d,h,build,opts={}){
    def(id,{w,d,h,mat:'metal',hp:75,tech:true,...opts},build);
  }
  const box=(w,h,d,x,y,z,col=dark)=>B(w,h,d,x,y,z,'metal',col);
  const strip=(w,h,d,x,y,z)=>B(w,h,d,x,y,z,null,cyan,{basic:true});
  unit('holo_desk',1.5,.8,.76,()=>{
    for(const s of [-1,1]){
      box(.17,.7,.66,s*.57,.35,0);box(.19,.47,.68,s*.57,.43,0,ivory);
    }
    box(1.5,.08,.8,0,.72,0,ivory);box(1.25,.025,.19,0,.77,-.21);
    strip(1.16,.012,.027,0,.788,-.21);box(.65,.012,.23,0,.769,.17);
    strip(.41,.02,.008,.39,.718,.403);
  },{top:.76});
  unit('holo_table',2.5,1.5,.76,()=>{
    box(1.7,.12,1,0,.06,0);box(1.3,.55,.7,0,.38,0,ivory);
    box(2.5,.11,1.5,0,.705,0);box(2.36,.018,1.38,0,.764,0,ivory);
    C(.61,.62,.03,0,.79,0,'metal_dark',dark);strip(2,.025,.01,0,.7,.755);
  },{top:.76});
  unit('smart_partition',1.6,.12,1.5,()=>{
    for(const s of [-1,1])box(.07,1.5,.12,.765*s,.75,0);
    box(1.54,.35,.11,0,.175,0,ivory);box(1.54,.05,.11,0,1.47,0);
    strip(1.52,.028,.122,0,.36,0);
  },{mat:'glass',hp:45});
  unit('cleaner_dock',.78,.42,.45,()=>{
    box(.78,.44,.25,0,.22,-.08,ivory);box(.65,.27,.07,0,.135,.065);
    strip(.24,.032,.025,0,.34,.053);box(.74,.035,.36,0,.018,.03);
  });
  unit('android_dock',1.24,.88,2.36,()=>{
    box(1.22,.14,.87,0,.07,0);box(1.16,2.31,.18,0,1.16,-.32);
    for(const s of [-1,1]){
      box(.16,2.26,.65,s*.53,1.13,-.04,ivory);
      strip(.03,1.78,.03,s*.43,1.21,.24);box(.26,.12,.35,s*.33,1.41,.03);
    }
    box(1.22,.16,.82,0,2.27,0);box(.27,1.25,.15,0,1.23,-.18,ivory);
  });
  unit('coffee_arm',1.36,.78,1.85,()=>{
    box(1.34,.92,.78,0,.46,0,ivory);box(1.3,.9,.2,0,1.36,-.28);
    box(1.36,.18,.76,0,1.75,0);strip(1.12,.034,.02,0,1.73,.38);
    box(.36,.25,.36,-.28,1.55,-.02,ivory);C(.044,.04,.1,-.28,1.395,.06,'metal',dark);
    box(1.14,.04,.44,0,.94,.1);
  });
  unit('window_cleaner',.76,.28,.54,()=>{
    box(.74,.47,.2,0,.27,0,ivory);box(.7,.09,.26,0,.08,0);
    strip(.38,.036,.22,0,.35,0);
  },{solid:false,hp:0});
}

// Один пиксельный дисплей для всех рабочих мест.
let display;
function panel(){
  if(display)return display;
  const c=document.createElement('canvas');c.width=128;c.height=64;
  const a=c.getContext('2d');
  a.fillStyle='#06314ad0';a.fillRect(0,0,128,64);
  a.fillStyle='#6affee';a.fillRect(0,0,128,2);a.fillRect(3,5,24,3);
  a.font='8px monospace';a.fillText('KAI  /  05',71,9);
  for(let i=0;i<10;i++){
    a.fillStyle=i===6?'#ffb369':'#74e5df';a.fillRect(5,15+i*4,12+(i*13)%35,1);
    a.fillRect(58+6*i,51-(i*17)%31,4,3+(i*17)%31);
  }
  for(let i=0;i<64;i+=2){a.fillStyle='#031b323d';a.fillRect(0,i,128,1);}
  const map=new T.CanvasTexture(c);map.magFilter=map.minFilter=T.NearestFilter;map.colorSpace=T.SRGBColorSpace;
  return display=new T.MeshBasicMaterial({map,transparent:true,opacity:.86,side:T.DoubleSide,depthWrite:false});
}
const cube=new T.BoxGeometry(),plane=new T.PlaneGeometry(),disc=new T.CylinderGeometry(1,1,1,14);
const tower=cube.clone(),facets=[];
for(const shade of [.46,.46,1,.25,.72,.72]){
  for(let i=0;i<4;i++)facets.push(shade,shade,shade);
}
tower.setAttribute('color',new T.Float32BufferAttribute(facets,3));
const cityMat=new T.MeshBasicMaterial({vertexColors:true});
const black=new T.MeshLambertMaterial({color:dark}),shell=new T.MeshLambertMaterial({color:ivory});
const glow=new T.MeshBasicMaterial({color:cyan});
const glass=new T.MeshBasicMaterial({color:0x73bfbf,transparent:true,opacity:.28,side:T.DoubleSide,depthWrite:false});
function add(parent,geo,mat,x,y,z,w,h,d=1){
  const obj=new T.Mesh(geo,mat);obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj;
}
export function techDetails(id,obj){
  if(id==='holo_desk'||id==='android_dock'){
    const desk=id==='holo_desk';
    const screen=add(obj,plane,panel(),desk?-.13:0,desk?1.14:1.85,desk?-.215:.27,desk?.91:.6,desk?.46:.3);
    screen.name='screen';screen.rotation.x=-.1;
    if(desk)add(obj,plane,panel(),.51,1.1,-.12,.31,.4).rotation.y=-.6;
  }
  if(id==='smart_partition')add(obj,plane,glass,0,.9,0,1.5,1.1).name='tint';
  if(id==='holo_table'){
    const city=new T.InstancedMesh(tower,cityMat,16),m=new T.Matrix4();
    for(let i=0;i<16;i++){
      const h=.06+.036*((i*13)%11);
      city.setColorAt(i,new T.Color([0x24949a,0x54dbca,0x218197,0x48b6c2,0x84f4da][i%5]));
      city.setMatrixAt(i,m.makeScale(.098,h,.098).setPosition((i%4-1.5)*.19,h/2,(Math.floor(i/4)-1.5)*.19));
    }
    city.position.y=.87;city.name='city';obj.add(city);
  }
  if(id==='coffee_arm'){
    add(obj,cube,black,0,1.36,-.12,1.18,.06,.06);
    const claw=new T.Group();obj.add(claw);claw.name='claw';claw.position.set(-.28,1.07,.08);
    add(claw,cube,shell,0,.16,-.15,.065,.32,.065);
    add(claw,cube,black,0,0,-.085,.18,.055,.12);
    add(claw,disc,shell,0,0,.02,.067,.17,.067);
  }
  if(id==='cleaner_dock'){
    const bot=new T.Group();bot.name='cleaner';obj.add(bot);bot.position.z=.42;
    add(bot,disc,black,0,.055,0,.265,.09,.265);
    add(bot,disc,shell,0,.118,0,.25,.054,.25);
    add(bot,disc,black,0,.16,-.07,.072,.045,.072);
    add(bot,cube,glow,0,.088,.262,.12,.024,.01);
  }
}
