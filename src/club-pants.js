// INSOMNIA. One turn around a leg is 64 texels. The extra half-turn on
// either side lets triangles cross the inseam without stretching the print.
const fabrics = [
  // Cloth, raised panels, signal, reflected light
  ['#282440','#544776','#ff438e','#fff2c6'],
  ['#122d39','#22556a','#29fbd5','#cdfaff'],
  ['#3b1a38','#802445','#ff6036','#ffdf69'],
  ['#392452','#704589','#da79ff','#ffe2fc'],
  ['#2b303d','#565e65','#caff32','#f6ffc9'],
  ['#20255a','#414490','#719fff','#fff5ff']
];

export function paintPants(ctx, luna, style, variant, srcImage, print) {
  const [base, panel, neon, light] = fabrics[variant];
  const ink='#0e0e1e', steel='#888da5';
  const box=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  ctx.save();
  box(base,0,0,128,128);
  for(let offset=0;offset<128;offset+=64) {
    ctx.save();
    ctx.translate(offset,0);
    ctx.beginPath();ctx.rect(0,0,64,128);ctx.clip();
    // Front at 16, outside at 32, rear at 48.
    const strap=(y,h)=>{
      box(ink,0,y,64,h);box(panel,0,y+1,64,1);
      box(steel,25,y,9,h);box(ink,27,y+1,5,h-2);
      box(neon,28,y+2,3,1);
    };
    const patch=(x,y,w,h)=>{
      box(ink,x,y,w,h);box(panel,x+1,y+1,w-2,h-3);
      box(ink,x+1,y+4,w-2,2);box(neon,x+2,y+2,w-5,1);
      box(light,x+w-5,y+7,2,2);
    };
    box(ink,0,0,6,128);box(panel,10,0,12,128);
    box(panel,38,0,17,128);box(ink,31,0,3,128);
    // Racing checks, PCB traces, exhaust flames, mesh, hazard tape, stars.
    if(print){
      ctx.save();
      ctx.imageSmoothingEnabled=true;
      ctx.globalAlpha=.78;
      for(let y=8;y<96;y+=48)
        ctx.drawImage(print,[0,1,2,4,3,5][variant]*64+1,style*64+1,62,62,0,y,64,48);
      ctx.restore();
    }else switch(variant) {
      case 0:
        for(let x=0;x<64;x+=4)for(let y=0;y<104;y+=4)
          if((x+y)%8===0)box(x>=20&&x<36?light:ink,x,y,4,4);
        box(neon,17,0,3,104);box(neon,36,0,2,104);
        break;
      case 1:
        for(let x=9;x<61;x+=16)for(let y=0;y<104;y+=24){
          box(neon,x,y,2,13);
          for(let k=0;k<6;k++)box(neon,x+k,y+12+k,2,1);
          box(neon,x+5,y+18,2,4);box(ink,x+3,y+20,6,5);
          box(light,x+5,y+21,2,2);box(steel,x+10,y+3,1,9);
        }
        break;
      case 2:
        for(let y of [42,91])for(let x=0;x<64;x++){
          const h=Math.round(6+22*Math.pow(.5+.5*Math.cos(x*Math.PI/8),2));
          for(let k=0;k<h;k++)
            box(k<h*.32?light:k<h*.73?neon:panel,
                (x+64+Math.round(3*Math.sin(k*.39)))%64,y-k,1,1);
        }
        break;
      case 3:
        for(let y=0;y<102;y++)for(let x=0;x<64;x+=8){
          box(neon,x+y%8,y,1,1);box(ink,x+7-y%8,y,1,1);
          if(y%8===0)box(light,x,y,2,2);
        }
        break;
      case 4:
        for(let y of [17,48,80]) {
          box(ink,0,y,64,13);
          for(let k=0;k<9;k++)for(let x=-16;x<64;x+=16)
            box(neon,x+k,y+2+k,8,1);
          box(light,0,y,64,1);
        }
        break;
      case 5:
        for(let y=0;y<104;y+=16)for(let i=0;i<4;i++){
          const x=8+i*16, r=(i+y/16)%2?6:3;
          for(let k=-r;k<=r;k++){
            const w=Math.floor((r-Math.abs(k))**2/r);
            box(neon,x-w,y+7+k,2*w+1,1);
          }
          box(light,x-2,y+7,5,1);box(light,x,y+4,1,7);
        }
        break;
    }

    let boot=100;
    switch(style) {
      case 0: // Slim vinyl, twin piping
        for(let x of [7,40]){box(ink,x,11,4,90);box(neon,x+1,11,1,90);}
        strap(39,5);boot=83;break;
      case 1: // Cargo pockets
        strap(24,6);strap(46,6);patch(22,21,21,23);patch(44,14,13,16);
        patch(8,63,15,14);boot=94;break;
      case 2: // Bell bottoms
        for(let k=0;k<47;k++){
          const w=1+Math.floor(k/4);
          box(ink,32-w,55+k,2*w,1);box(neon,32-w,55+k,2,1);
          box(panel,32,55+k,w,1);
        }
        strap(96,6);break;
      case 3: // Balloon trousers, cinched calves
        for(let x of [5,23,42,56])box('#10092280',x,12,3,54);
        strap(62,6);strap(70,5);boot=76;break;
      case 4: // Plated greaves
        strap(32,6);strap(44,6);boot=59;break;
      case 5: // Wide rave pants with segmented side rails
        box(ink,24,8,16,96);
        for(let y=14;y<100;y+=9){
          box(neon,26,y,12,5);box(light,26,y,4,2);box(panel,31,y+3,7,2);
        }
        strap(88,6);break;
    }
    // Boot shafts, tongues, ratchet buckles and a luminous sole.
    box(ink,0,boot,64,128-boot);
    box(panel,8,boot,17,58);box(panel,37,boot,13,58);
    box(base,11,boot,10,57);box(neon,34,boot,2,55);
    for(let y=boot;y<112;y+=9)strap(y,5);
    if(style===4){
      patch(5,48,22,18);
      for(let y=69;y<100;y+=8){
        box(steel,9,y,15,6);box(panel,11,y,13,5);box(neon,12,y+1,2,3);
      }
    }
    box(ink,0,115,64,13);box(panel,7,115,20,4);
    box(steel,10,115,12,1);box(neon,0,120,64,2);
    for(let x=0;x<64;x+=6)box(panel,x,124,4,4);
    // Belt, rivets and clasp. Waist heights differ on the two rigs.
    const belt=luna?6:8;
    box(ink,0,0,64,belt+6);box(panel,0,belt-4,64,2);
    for(let x=0;x<64;x+=8){
      box(steel,x,belt,2,2);box(neon,x+4,belt+3,3,1);
    }
    box(steel,10,belt-3,13,8);box(ink,12,belt-2,9,6);
    box(neon,13,belt,7,2);box(light,13,belt,2,1);
    ctx.restore();
  }
  ctx.restore();
}

// Widths around the local leg axis at thigh, knee, calf, cuff and shoe.
// Luna's split shorts cover separate thigh inserts and a mechanical left leg.
const cuts = [
  [.82,.88,.86,.89,.92],
  [1.13,1.15,1.04,1.03,1.08],
  [.94,.91,1.22,1.68,1.03],
  [1.27,1.36,1.24,.82,.96],
  [.91,1.06,1.39,1.26,1.21],
  [1.20,1.26,1.42,1.49,1.16]
];
const mix=(a,b,t)=>a+(b-a)*Math.max(0,Math.min(1,t));

export function stylePants(geo, luna, style, uvMap, hide) {
  const p=geo.attributes.position;
  const [hip,knee,calf,cuff,shoe]=cuts[style];
  const u=[0,0,0];
  for(let f=168;f<(luna?764:1448);f++){
    const i=3*f;
    if((p.getY(i)+p.getY(i+1)+p.getY(i+2))/3>=.84)continue;
    // Low fingers and Gvozd's belt pouches straddle the top partition.
    // Keep the entire pouch in its original material to avoid partial cuts.
    if(luna ? f>=260&&f<648 : f<580||(f>=738&&f<798)||f>=956)continue;


    const shorts=luna&&f<216;
    const foot=luna ? f>=216&&f<260 : (f>=678&&f<738)||f>=896;
    for(let k=0;k<3;k++){
      const j=i+k,x=p.getX(j),y=p.getY(j),z=p.getZ(j);
      const side=x<0?-1:1;
      const axis=foot ? .112 : mix(.112,luna ? .102 : .094,(y-.17)/.57);
      const dx=Math.abs(x)-axis;
      const center=foot?mix(.041,0,y/.17):0;
      const dz=z-center;
      u[k]=64+Math.atan2(dz,dx)*32/Math.PI;
      let width, height=y;
      if(foot){
        width=shoe;
        // Taller platforms without moving the contact points.
        height+= [0,.007,.003,0,.019,.012][style]*Math.sin(Math.PI*y/.17);
      }else if(shorts){
        const weight=Math.max(0,Math.min(1,(.78-y)/.17));
        width=mix(1,hip,weight);
        height-=[0,.049,.008,.087,.015,.111][style]*weight;
      }else{
        const joint=luna ? .46 : .52;
        width=y<.31?mix(cuff,calf,(y-.15)/.16):
          y<joint?mix(calf,knee,(y-.31)/(joint-.31)):
          y<.73?mix(knee,hip,(y-joint)/(.73-joint)):
          mix(hip,1,(y-.73)/.08);
        // The narrow exposed piston needs extra volume under wide cuffs.
        if(luna&&side<0&&y<.45)width*=mix(1,1.55,(cuff-1)/.5);
        if(!luna&&y<.30)height+= [0,.003,0,.045,.009,0][style]*
          Math.max(0,1-Math.abs(y-.25)/.07);
      }
      const absX=Math.abs(x)+dx*(width-1);
      p.setXYZ(j,side*(width===1?Math.abs(x):Math.max(.006,absX)),height,z+dz*(width-1));
    }
    // Unwrap across the inner seam before interpolating within each face.
    const wrap=Math.max(...u)-Math.min(...u)>32;
    for(let k=0;k<3;k++){
      const s=u[k]+(wrap&&u[k]<64?64:0);
      const t=2+(.86-p.getY(i+k))*143;
      uvMap(i+k,s/128,Math.max(.5,Math.min(127.5,t))/128);
    }
  }
  p.needsUpdate=true;
}
