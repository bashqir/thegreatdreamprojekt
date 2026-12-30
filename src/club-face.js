// Insomnia heads. Both atlases use (82,292) between the eyes, (82,310)
 // at the nose and (82,343) at the chin. Keep that projection on the front.
 // Jaw width, cheek width, chin drop, nose relief, lower plate projection (mm).
const profiles = [
  [[.86,.97,3,1,0], [1.32,1.02,6,5,6]],
  [[.96,1.04,-3,-9,2], [1.17,1.06,1,-7,4]],
  [[1.08,1.02,-4,3,1], [.94,.98,8,7,0]],
  [[.91,1.07,6,-3,6], [1.42,1.08,7,0,11]],
  [[1.12,1.03,-6,-12,4], [1.04,1.03,-4,-11,5]],
  [[.81,.95,7,2,2], [.91,.96,10,4,4]]
];

export function styleFace(geo,luna,style,uvMap,hide) {
  const {position:p,uv}=geo.attributes;
  const [jaw,cheek,drop,nose,plate]=profiles[style][luna?0:1];
  const strength=luna?1:.32;
  const unit=t=>Math.max(0,Math.min(1,t));
  for(let i=0;i<168*3;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const lower=unit((1.352-y)/.058), front=unit((z-.005)/.05);
    const tip=unit(1-Math.abs(y-1.332)/.022)*unit(1-Math.abs(x)/.022);
    const width=strength*((cheek-1)*(1-lower)+(jaw-1)*lower);
    // Use position alone for displacement, including duplicates at the UV seam.
    p.setXYZ(i,x*(1+width*unit((1.412-y)/.06)*unit((z+.035)/.064)),
      y-.001*strength*drop*unit((1.309-y)/.045)*front,
      z+.001*strength*front*(tip*nose+lower*plate));
    if(i<120*3) uvMap(i,(uv.getX(i)*512-18)/128,(uv.getY(i)*512-222)/128);
    else uvMap(i,4.5/128,4.5/128);
  }
  p.needsUpdate=true;
}

// Shell, bevel, highlight, phosphor, secondary light. The hair colour
// variant never changes the face or its light pattern.
const palettes=[
  ['#efcebb','#ae7481','#fff1d2','#36ffec','#ef3478'],
  ['#576082','#2b2949','#a3c7ef','#ff357d','#ffcb66'],
  ['#b67954','#6d3942','#ffc383','#ffb223','#4ffff1'],
  ['#da3047','#791b39','#ff7954','#ffed76','#fff4d1'],
  ['#242140','#100f26','#56458a','#61ff9a','#ff64dc'],
  ['#c7c9d8','#767393','#fffbe9','#bd81ff','#ffd35d']
];

// Gvozd's face island, 128 px. Keep the lid over the iris, even in a close-up.
export function paintMaleFace(ctx,style,panic=false){
  const [skin,shadow,iris,glint,hair,lift,smile]=[
    ['#e1c0ac','#ba8477','#704337','#d79459','#392635',2,1],
    ['#eed2c0','#ca9886','#37596b','#82ccd0','#302738',1,1],
    ['#c19478','#945c50','#51342e','#c38e55','#291c25',-1,3],
    ['#ddbaaa','#af7a72','#56506e','#aea0c9','#352734',3,0],
    ['#efccba','#c08d84','#3f6059','#7ac2a0','#392f32',0,3],
    ['#cda28e','#ab7364','#725132','#deae62','#30222a',1,1]
  ][style];
  const ink='#201923';
  const mature=style===0||style===3;
  const calm=mature&&!panic;
  function rect(c,x,y,w,h){ctx.fillStyle=c;ctx.fillRect(x,y,w,h);}
  ctx.save();
  rect(skin,0,0,128,128);
  // Ear swatch outside the face UV island.
  rect(shadow,10,2,6,6);
  ctx.translate(64,0);
  for(const s of [-1,1]){
    ctx.save();ctx.scale(s,1);
    const y=panic?63:65+lift;
    for(let x=8;x<36;x++){
      const d=(x-21)/14;
      const top=y+Math.round(calm?3*d*d:4*d*d-2*d);
      const bottom=(panic?79:76)-Math.round((panic?6:4)*d*d+d);
      const brow=panic?45+Math.floor((x-8)*.39):
        calm?56+Math.max(0,Math.floor((x-29)/3)):
        54+Math.round(3*d*d-d*1.6)+(s===1&&style===1?-2:0);
      rect(hair,x,brow,1,(x<29?3:2)+(calm?1:0));
      rect(shadow,x,top-3,1,3);
      rect('#fff2dc',x,top,1,bottom-top);
      if(panic && Math.abs(x-21)<=7){
        const h=Math.round(Math.sqrt(49-(x-21)**2));
        rect(ink,x,71-h,1,2*h+1);
        if(h>1)rect(iris,x,72-h,1,2*h-1);
        if(h>=6)rect(ink,x,67,1,8);
        if(h>5)rect(glint,x,75,1,1);
      }else if(!panic && Math.abs(x-21)<8){
        rect(ink,x,top,1,bottom-top+1);
        if(Math.abs(x-21)<6)rect(iris,x,top+2,1,bottom-top-2);
        if(Math.abs(x-21)<4)rect(ink,x,top,1,bottom-top-2);
        if(Math.abs(x-21)<5)rect(glint,x,bottom-2,1,2);
      }
      rect(ink,x,top-1,1,x>12?3:2);
      if(x>26)rect(shadow,x,bottom,1,1);
    }
    rect('#fff9ec',s>0?17:22,y+2,calm?2:3,calm?2:3);
    rect(ink,34,calm?y+2:y-1,3,2);
    if(panic)rect('#fff5da',35,83,2,6);
    if(style===2||style===4)for(const x of [18,25,30])rect(shadow,x,82+x%3,2,1);
    ctx.restore();
  }
  if(mature){
    // Stagger the short marks along the jaw, leaving the lips clear.
    ctx.save();
    for(let x=-37;x<=37;x++){
      const edge=114-Math.floor(Math.max(0,Math.abs(x)-8)*.84);
      ctx.globalAlpha=style===3?.15:.09;
      rect(hair,x,edge,1,124-edge);
      ctx.globalAlpha=style===3?.42:.32;
      for(let y=edge+1;y<124;y++)
        if((x*7+y*11+x*y)%19===0)rect(hair,x,y,1,2);
    }
    ctx.restore();
  }
  rect(shadow,-2,86,2,4);rect(shadow,0,89,3,1);
  rect('#ffe5c9',0,85,2,2);
  if(panic){
    rect(hair,-9,99,18,8);rect(hair,-6,97,12,11);
    rect('#ffeadc',-6,99,12,2);rect('#ac6264',-5,105,10,2);
  }else{
    for(let x=-11;x<=11;x++)rect('#673b40',x,101-Math.round(smile*x*x/121),1,2);
    rect(shadow,-4,105,8,1);
  }
  ctx.restore();
}

export function paintCivilianFace(ctx,luna,kind,srcImage){
  if(luna)ctx.drawImage(srcImage,18,222,128,128,0,0,128,128);
  else paintMaleFace(ctx,[0,3,2][kind]);
  paintCorruption(ctx,kind,luna);
}

export function paintCorruption(ctx,kind,luna=false){
  const ink='#191421',steel='#686579',edge='#c7c6ce',copper='#df7046';
  function box(c,x,y,w,h){
    ctx.fillStyle=c;
    ctx.fillRect(x,y,w,h);
  }
  // Trace fractures one pixel at a time, including the bends.
  function crack(x,y,...points){
    for(let i=0;i<points.length;i+=2){
      const dx=points[i]-x,dy=points[i+1]-y,n=Math.max(Math.abs(dx),Math.abs(dy));
      for(let j=0;j<=n;j++)box(ink,x+Math.round(dx*j/n),y+Math.round(dy*j/n),1,1);
      x+=dx;y+=dy;
    }
  }
  ctx.save();
  if(kind===0){
    // Broken cheek plate below Luna's lowered lid. Bevel the exposed edge.
    crack(90,81,95,78,94,75,102,71);
    crack(80,98,83,104,80,110);
    crack(76,89,71,86,69,87,66,82);
    for(const [x,y,w,h] of [[85,79,9,3],[80,82,17,4],[76,86,19,3],
      [78,89,20,4],[76,93,17,3],[79,96,11,3],[82,99,5,3]]){
      box(edge,x-1,y,w+2,h+1);
      box(steel,x-2,y,w+2,h);
      box(ink,x,y,w,h);
    }
    // Ribbed actuator, pivot and a pair of copper leads.
    for(let y=84;y<=94;y+=5){
      box(steel,82,y,6,4);box(edge,83,y,2,3);
    }
    box(steel,80,87,10,7);box(edge,81,87,8,1);
    box(ink,83,89,4,4);box(edge,84,90,2,2);
    box(copper,91,82,2,10);box(copper,88,92,5,2);
    box(copper,89,83,1,4);box(copper,93,89,3,1);
  }else if(kind===1){
    // The open eye is on the left of Luna's tile, including the low lashes.
    crack(33,65,30,58,33,55,31,47);
    crack(30,58,24,57,20,52);
    crack(44,78,47,85,44,89,49,98);
    crack(45,88,39,90,37,94);
    crack(27,72,21,76,22,80,17,84);
    box(steel,29,60,7,5);box(ink,31,61,4,5);
    box(edge,42,80,6,4);box(steel,41,79,7,4);
    box(ink,43,78,4,5);box(ink,50,82,3,2);
    box(ink,24,72,5,5);box(steel,24,79,3,2);
    for(const [x,y,w,h] of [[28,63,16,1],[25,64,22,1],[23,65,27,2],
      [23,67,30,2],[24,69,32,5],[26,74,28,2],[28,76,22,2],
      [30,78,18,2],[33,80,12,1]])box('#000000',x,y,w,h);
  }else if(kind===2){
    const skin=luna?'#e6d5d3':'#c19478',shade=luna?'#c1989c':'#945c50';
    for(const s of [-1,1]){
      ctx.save();
      ctx.translate(64,0);ctx.scale(s,1);
      box(skin,7,61,luna?35:30,20);
      for(let x=8;x<37;x++){
        const d=(x-20)/16,y=74-Math.round(5*d*d);
        box(shade,x,y-5,1,5);
        box(ink,x,y,1,x>27?3:2);
      }
      if(luna)box(ink,35,68,4,2);
      ctx.restore();
    }
    // A sheared lid seam continues down the cheek.
    crack(86,58,82,65,86,69,83,76,88,83,85,90,90,96);
    crack(87,82,93,82,98,78);
    box(steel,81,68,7,5);box(ink,83,69,4,10);
    box(ink,85,78,3,4);box(copper,84,71,1,5);
    box(steel,89,85,3,3);box(ink,90,85,2,2);
  }
  ctx.restore();
}

export function paintFace(ctx,luna,style,variant,srcImage) {
  if(!luna)return paintMaleFace(ctx,style);
  const [shell,shade,hi,a,b]=palettes[style];
  const ink='#100e20', glass='#272643', white='#fffdeb';
  const light=luna?a:b;
  ctx.save();
  // Integer scanlines keep even the slanted markings crisp at nearest filtering.
  function box(c,x,y,w,h){
    ctx.fillStyle=c;
    ctx.fillRect(x,y,w,h);
  }
  function poly(c,...v){
    const ys=v.filter((_,i)=>i%2), end=Math.max(...ys);
    for(let y=Math.min(...ys);y<end;y++){
      const cuts=[];
      for(let i=0,j=v.length-2;i<v.length;j=i,i+=2){
        const y0=v[j+1],y1=v[i+1];
        if((y0>y)===(y1>y))continue;
        cuts.push(Math.round(v[j]+(v[i]-v[j])*(y+.5-y0)/(y1-y0)));
      }
      cuts.sort((x,y)=>x-y);
      for(let k=0;k<cuts.length;k+=2)box(c,cuts[k],y,cuts[k+1]-cuts[k],1);
    }
  }
  function sides(draw){
    for(const s of [-1,1]){
      ctx.save();ctx.scale(s,1);draw(s);ctx.restore();
    }
  }
  function lens(x,y,r,c){
    const d=Math.round(r*.45);
    poly(c,x-d,y-r,x+d,y-r,x+r,y-d,x+r,y+d,x+d,y+r,x-d,y+r,x-r,y+d,x-r,y-d);
  }
  function eye(c){
    if(luna){
      poly(ink,6,71,16,63,29,63,40,58,33,69,26,76,13,76);
      poly(white,9,71,18,66,30,66,25,74,14,74);
      poly(ink,7,61,23,54,34,56,23,57,9,63);
    }else{
      poly(ink,5,68,31,64,35,67,28,75,12,75);
      poly(white,10,70,30,68,26,73,14,73);
      poly(ink,5,60,28,55,36,60,29,59,7,66);
    }
    box(c,16,67,9,7);box(ink,19,67,4,5);box(white,16,67,3,2);
  }
  box(shade,0,0,128,128);
  ctx.translate(64,0);
  sides(()=>{
    poly(shell,0,8,37,8,46,71,34,94,15,120,0,123);
    poly(hi,12,83,36,77,29,84);
    poly(ink,49,62,43,78,43,88,27,105,24,105,41,87,41,77);
    box(ink,39,86,5,5);box(light,40,87,3,2);
    poly(shade,0,76,7,89,0,92);
    box(ink,2,89,4,2);
    poly(ink,7,111,12,111,24,101,14,114,7,114);
  });
  box(hi,-2,80,4,8);

  switch(style){
    case 0: // Ceramic doll / club host
      sides(()=>{
        eye(light);
        poly(shade,35,50,37,51,39,68,29,80,27,80,37,67);
        for(let i=0;i<3;i++)box(luna?b:a,22+i*5,81-i,3,3);
        if(!luna)poly(shade,0,110,12,108,31,94,14,116,0,123);
      });
      if(luna){
        poly('#8c224a',-16,101,-5,98,0,100,6,98,16,101,6,106,-6,106);
        box(b,-7,103,13,2);box(white,-4,103,4,1);
      }else{
        poly(ink,-16,102,7,101,17,98,11,103,-13,104);
        box(hi,-6,105,12,2);box(a,-31,56,4,8);
      }
      break;
    case 1: // Wraparound racing visor
      sides(()=>{
        poly(ink,0,55,49,49,47,77,23,86,0,80);
        poly(glass,0,58,46,53,43,72,22,80,0,75);
        poly(hi,12,57,27,55,14,69,5,69);
        poly(light,0,69,44,luna?59:66,42,72,0,74);
        box(white,0,70,19,2);
        for(let i=0;i<3;i++)box(ink,20+i*5,89-i*2,3,6);
        if(!luna)poly(ink,0,95,13,95,24,104,12,118,0,119);
      });
      if(luna){
        box(ink,-12,100,24,4);box(b,-6,103,12,3);
      }else for(let x=-12;x<=12;x+=6)box(a,x,100,3,9);
      break;
    case 2: { // Salvaged rangefinder
      const dir=luna?1:-1;
      ctx.scale(dir,1);
      ctx.save();ctx.scale(-1,1);eye(light);ctx.restore();
      poly(ink,8,34,32,31,41,67,30,88,14,99,10,95,19,81,5,65);
      box(shade,12,37,16,21);
      for(let y=39;y<55;y+=5)box(ink,14,y,12,2);
      lens(22,69,20,ink);lens(22,69,17,hi);lens(22,69,15,glass);
      lens(22,69,luna?11:8,light);lens(22,69,5,ink);
      box(white,20,61,4,16);box(white,14,67,16,4);
      box(b,-36,80,16,3);box(b,-30,85,10,2);
      poly(ink,-18,98,-8,101,14,101,10,104,-10,104);
      box(hi,-10,105,12,2);
      for(let x=3;x<14;x+=5)box(ink,x,99,2,7);
      break;
    }
    case 3: // Lacquered fox / oni
      sides(()=>{
        poly(ink,3,74,13,61,28,59,43,44,36,70,24,80,11,79);
        poly(a,7,73,34,62,25,74,14,76);
        box(ink,19,66,4,10);
        poly(b,4,62,16,44,34,41,19,50);
        poly(ink,11,85,34,77,21,89,11,92);
        poly(ink,0,97,15,96,31,90,16,110,0,111);
        poly(b,11,97,23,94,13,luna?108:115);
        box(b,1,99,7,4);
      });
      lens(0,52,6,a);box(ink,-4,86,8,5);
      break;
    case 4: // LED dance floor emotes
      sides(()=>{
        poly(ink,0,33,41,42,46,77,21,108,10,114,0,114);
        for(let y=46;y<95;y+=4)box(glass,0,y,y<80?39:28,1);
        if(luna){
          for(let i=0;i<4;i++)box(a,7+i*5,72-i*4,6,6);
          box(a,27,64,5,6);box(a,32,68,5,6);
          box(b,21,80,13,4);
        }else{
          for(let i=-2;i<=2;i++){
            box(b,18+i*5,67+i*5,6,6);box(b,18+i*5,67-i*5,6,6);
          }
        }
        box(light,0,101,10,4);box(light,9,97,6,5);box(light,14,91,5,7);
      });
      if(!luna)box(a,2,100,8,11);
      break;
    case 5: // Split porcelain death mask
      ctx.scale(luna?1:-1,1);
      poly(ink,-52,25,3,25,3,57,-4,79,2,95,2,121,-51,121);
      sides(s=>{
        const edge=s<0?b:ink;
        poly(edge,5,67,16,56,32,57,38,70,29,83,12,80);
        lens(21,69,10,s<0?ink:a);
        lens(21,69,luna?5:3,white);
        poly(edge,10,91,34,83,18,97,18,105,14,105);
        box(s<0?b:ink,0,101,16,3);
        for(let x=3;x<16;x+=5)box(edge,x,98,2,luna?8:12);
      });
      poly(b,-3,40,3,40,3,58,-4,79,2,95,-7,80,-1,56);
      break;
  }
  ctx.restore();
}
