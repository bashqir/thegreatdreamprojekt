/* INSOMNIA. Atlas rows 0..111: body (0..87), arm (88..127).
   The last strip holds solid swatches for the small separate hardware. */
const inks = [
  ['#201934','#47335f','#ec367c','#ffbe55','#fff2c6'],
  ['#101d32','#244463','#13bcba','#93ffdf','#e3ffff'],
  ['#291831','#703455','#ff563b','#ffe553','#fff0d6'],
  ['#191922','#47445b','#a1b733','#dbff53','#f5f4dd'],
  ['#261954','#553a96','#9274ff','#ff83de','#fff4ff'],
  ['#231c28','#564351','#ac263c','#ff4657','#e8ddce']
];
const stamps = [
  ['001111100','011000110','110010011','100111001','101111101','100111001','110010011','011000110','001111100'],
  ['100000001','110000011','011111110','010000010','110101011','110101011','010000010','001111100','000101000'],
  ['000011110','000111100','001111000','011111110','000111100','001111000','001110000','011000000','010000000'],
  ['001111100','011111110','111111111','100111001','100010001','011111110','001010100','001111100','001010100'],
  ['000010000','000111000','000111000','011101110','111000111','011101110','000111000','000111000','000010000'],
  ['000000000','001111100','011000110','110111011','100111001','110111011','011000110','001111100','000000000']
];

export function paintTop(ctx,luna,style,variant,srcImage,print) {
  const [ink,mid,hot,light,white]=inks[variant];
  const box=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  ctx.save();
  box(ink,0,0,128,128);
  // Two-pixel weave, repeated on sleeves. Draw motifs before the cut and seams.
  for(let y=0;y<112;y+=2)for(let x=0;x<128;x+=2){
    const u=x<88?x-44:x-108, d=Math.abs(u), i=x>>1,j=y>>1;
    let c=mid;
    switch(variant){
      case 0: // scanline sunset
        if(d*d+(y-38)**2<32**2 && y%8<6)c=y<30?light:hot;
        else if(y>66 && (y%12===0 || (d+2*y)%24===0))c=ink;
        break;
      case 1: // etched circuit board
        if((d+Math.max(0,40-y))%16===4)c=hot;
        if((d+Math.max(0,40-y))%16===6)c=ink;
        if((d%16===4 || d%16===6) && (j+i%2)%13<2)c=light;
        break;
      case 2: // slashed hazard bands
        if((x+y)%36<14)c=(x+y)%36<4?light:hot;
        if((x+y)%36>=30)c=ink;
        break;
      case 3: // acid checkerboard
        if(((i>>2)^(j>>2))&1)c=y<64?ink:hot;
        if(y%32===0)c=light;
        break;
      case 4: // overlapping wave crests
        if(Math.floor(Math.hypot((x+((j>>3)&1)*8)%16-8,y%16)/3)%2)c=y%16<8?hot:light;
        break;
      case 5: // red and bone racing livery
        c=d<10?ink:d<16?light:d<20?ink:d<26?white:hot;
        if(y%34<4)c=ink;
    }
    box(c,x,y,2,2);
  }

  for(const s of [-1,1]){
    const strip=(c,d,y,w,h)=>box(c,44+s*d-(s<0?w:0),y,w,h);
    for(let i=0;i<16;i++){
      const y=i*2;
      strip(ink,0,y,Math.max(1,16-i),2);
      switch(style){
        case 0: // angular bolero
          strip(ink,15+i,y,8,2);strip(light,16+i,y,2,2);
          strip(hot,29-i,52+y,5,2);break;
        case 1: // bell sleeves and crossed wrap
          strip(hot,16-i,y,6,2);strip(white,21-i,y,2,2);break;
        case 2: // padded bomber
          strip(ink,24,16+i*4,12,2);break;
        case 3: // diagonal harness
          strip(ink,10+i,40+y,7,2);strip(light,11+i,40+y,2,2);break;
        case 4: // ribbed corset
          strip(ink,18-(i>>1),48+y,6,2);strip(hot,20-(i>>1),48+y,2,2);break;
        case 5: // varsity yoke
          strip(white,17+i,y,5,2);strip(ink,22+i,y,4,2);
      }
    }
  }
  if(style===0 || style===4){
    box(ink,0,style===0?66:76,88,style===0?46:36);
    for(let y=78;y<106;y+=6)box(mid,18,y,52,2);
  }
  if(style===1 || style===3){
    for(let i=0;i<32;i++){
      const x=style===1?44-i:10+i*2;
      box(ink,x,30+i*2,9,2);box(light,x+1,30+i*2,2,2);
    }
  }
  if(style===2 || style===4){
    box(ink,41,16,6,82);
    for(let y=18;y<94;y+=4)box(white,43,y,2,2);
  }
  if(style===5){
    box(ink,88,50,40,62);
    for(const y of [42,48,90])box(white,88,y,40,3);
  }
  const hem=[64,82,86,94,74,96][style];
  box(ink,0,hem,88,7);box(hot,0,hem+1,88,2);
  for(let x=20;x<68;x+=8)box(white,x,hem+4,4,1);
  for(const y of [22,26,94,102])box(y===94?ink:light,88,y,40,y===94?8:2);
  // Embroidered patches with a pixel outline.
  const patch=(cx,cy,k)=>{
    for(const pad of [2,0])stamps[variant].forEach((row,j)=>{
      for(let i=0;i<9;i++)if(row[i]==='1')
        box(pad?ink:j<3?white:light,cx+(i-4)*k-pad,cy+(j-4)*k-pad,k+2*pad,k+2*pad);
    });
  };
  const small=style===2||style===4;
  if(print){
    const size=small?30:48;
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(print,variant*64+1,style*64+1,62,62,44-size/2,40-size/2,size,size);
  }else patch(small?56:42, style===3?32:39,small?2:4);
  patch(107,style===5?34:66,2);
  [ink,mid,hot,light,white].forEach((c,i)=>box(c,i*24,112,24,16));
  ctx.restore();
}

const clamp=x=>Math.min(1,Math.max(0,x));

export function styleTop(geo,luna,style,uvMap,hide) {
  const p=geo.attributes.position;
  for(let f=168;f<(luna?764:1448);f++){
    const a=3*f;
    if((p.getY(a)+p.getY(a+1)+p.getY(a+2))/3<.84)continue;
    if(luna ? f<342 : (f>=1128&&f<1190)||(f>=1362&&f<1424))continue;
    const neck=luna?f>=418&&f<450:f<194;
    const body=luna?f<418:f>=194&&f<294;
    const arm=luna?f>=450:f>=956;
    const part=f>=1190&&f<1424?f-234:f;
    let chip=-1;
    if(!luna && !neck && !body && !arm){
      if(f>=478){
        // Keep the entire belt and split hip pouches aligned with pants.
        const pocket=f>=738?f-218:f;
        chip=f<520?0:pocket<546?1:pocket<572?2:3;
      }else if(style===2 && f<452){
        chip=f<320?0:f<328?4:f<354||f>=388&&f<414?1:3;
      }else if(style===3 && (f>=380&&f<388 || f>=440&&f<452)){
        chip=3;
      }else {hide(f);continue;}
    }
    if(!luna && arm && (part>=1068&&part<1112 || f>=1424)){
      if(style!==0 && style!==3){hide(f);continue;}
      chip=f>=1424?3:1;
    }
    for(let j=a;j<a+3;j++){
      const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
      let u=44,v=6;
      if(neck){
        const flare=[1.36,1.04,1.49,1.12,1.27,1][style];
        const k=1+(flare-1)*clamp((1.29-y)/.045);
        p.setXYZ(j,x*k,y,(z+.006)*k-.006);
        chip=(p.getY(a)+p.getY(a+1)+p.getY(a+2))/3>1.27?0:2;
      }else if(body){
        const waist=clamp((y-.89)/.1), chest=clamp((y-1.0)/.15);
        const k=1+waist*([-.06,.05,.13,0,-.09,.21][style]+
          chest*[.16,0,-.11,0,.07,-.15][style]);
        const depth=style===2||style===3?1:k;
        p.setXYZ(j,x*k,y,(z+.006)*depth-.006);
        u=44+40*x/(luna?.15:.193);
        v=3+(1.245-y)*243;
      }else if(arm){
        // Project along the bind-pose arm. Expand only across it so each
        // sleeve meets the original wrist and follows the existing skin.
        const dx=Math.abs(x)-(luna?.148:.154),dy=y-1.19;
        const t=.54*dx-.842*dy, r=.842*dx+.54*dy;
        const shoulder=clamp((.17-t)/.125);
        const cuff=clamp((t-.18)/.16);
        const puff=Math.sin(Math.PI*clamp((t+.04)/.41));
        const gain=[
          .64*shoulder-.06*cuff,
          -.08*shoulder+.91*cuff,
          .16+.42*puff,
          x>0?.58*shoulder+.42*puff:-.11,
          -.12+.22*cuff,
          .38*clamp((.21-t)/.05)-.1*cuff
        ][style];
        const center=.055*t-.006;
        p.setXYZ(j,x+Math.sign(x)*.842*r*gain,y+.54*r*gain,z+(z-center)*gain);
        u=108+17*Math.max(-1,Math.min(1,r/(luna?.055:.08)));
        v=17+230*t;
      }
      if(chip>=0){u=12+24*chip;v=120;}
      else v=Math.max(1,Math.min(110,v));
      uvMap(j,u/128,v/128);
    }
  }
}
