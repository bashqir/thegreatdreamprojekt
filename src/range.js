// Депо. Один прямоугольник включает огневой рубеж и его мишени.
const targets = new Set(['can','beer_can','tin','bottle','liquor','range_target']);

export function rangeAt(room,p){
  return room?.ranges?.find(r => Math.abs(p.x-r.x)<=r.w/2 && Math.abs(p.z-r.z)<=r.d/2 &&
    p.y>=r.y-.35 && p.y<r.y+r.h);
}

export function setupRanges(room,ranges){
  if(!room.cell.hub || !ranges?.length)return;
  room.ranges=ranges.map(r=>({...r,targets:[]}));
  room.rangeButtons=[];
  for(const pr of room.props){
    if(pr.id==='range_button'){
      // Пульт можно поставить и сразу за линией огня.
      pr.lane=rangeAt(room,pr) || room.ranges.reduce((a,b)=>distance(pr,a)<=distance(pr,b)?a:b);
      room.rangeButtons.push(pr);
    }else if(targets.has(pr.id) && !pr.o.nobreak){
      const lane=rangeAt(room,pr);
      if(!lane)continue;
      pr.rangeTarget=true;
      lane.targets.push(pr);
    }
  }
}
function distance(p,r){
  return Math.hypot(Math.max(0,Math.abs(p.x-r.x)-r.w/2),p.y-r.y,Math.max(0,Math.abs(p.z-r.z)-r.d/2));
}

// Не создаём новые тела при каждом нажатии и не пишем уничтожение в сохранение.
export function setTarget(pr,up){
  (pr.rec || pr.fixed).collider.setEnabled(up);
  pr.alive=pr.obj.visible=up;
  pr.hp=up?pr.def.hp:0;
}
export function resetRange(button){
  for(const pr of button.lane.targets)if(!pr.alive)setTarget(pr,true);
}
