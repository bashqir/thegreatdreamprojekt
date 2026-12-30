// KIRI OS • пиктограммы в палитре терминала
const cache=new Map();
export function art(id){
  const c=document.createElement('canvas'),g=c.getContext('2d');
  c.width=c.height=24;
  if(cache.has(id)){g.drawImage(cache.get(id),0,0);return c;}
  const ink='#161333',aqua='#8cf5ec',gold='#ffd084',white='#fff9ea',blue='#5559be';
  function r(x,y,w,h,color){g.fillStyle=color;g.fillRect(Math.floor(x),Math.floor(y),w,h);}
  function line(x,y,X,Y,color){
    const n=Math.max(Math.abs(X-x),Math.abs(Y-y),1);
    for(let i=0;i<=n;i++)r(x+(X-x)*i/n,y+(Y-y)*i/n,1,1,color);
  }
  function box(x,y,w,h,color){r(x,y,w,h,ink);r(x+1,y+1,w-2,h-2,color);r(x+1,y+1,w-2,1,white);}
  function pc(x,y){
    box(x,y,14,11,'#aba8cb');r(x+2,y+2,10,6,ink);r(x+3,y+3,8,4,blue);r(x+3,y+3,6,1,aqua);
    r(x+4,y+11,6,2,ink);r(x+2,y+13,10,1,ink);
  }
  if(id==='files'){
    box(1,4,10,8,gold);box(1,7,21,14,'#dc8143');box(4,8,16,10,white);
    for(let j=0;j<10;j++){r(4-j*.26,11+j,20,1,ink);if(j&&j<9)r(5-j*.26,11+j,18,1,j===1?white:gold);}
  }else if(id==='mail'){
    box(1,6,22,15,white);
    line(2,19,11,11,blue);line(21,19,12,11,blue);
    for(let i=0;i<8;i++)r(2+i,7+i,20-2*i,1,aqua);
    line(1,6,11,15,ink);line(22,6,12,15,ink);
    box(16,2,8,8,'#ff746f');r(19,4,2,4,white);
  }else if(id==='net'){
    pc(1,1);pc(10,9);r(3,16,2,6,aqua);r(4,20,5,2,aqua);r(17,4,5,2,gold);r(20,5,2,3,gold);
  }else if(id==='key'){
    box(9,5,11,9,blue);r(12,7,5,6,ink);box(5,11,18,11,gold);r(13,14,3,5,ink);
  }else if(id==='logo'){
    for(let i=0;i<3;i++)for(let y=0;y<14;y++)r(6+i*6-y*.44,5+y,4,1,[aqua,white,gold][i]);
  }
  cache.set(id,c);return c;
}
