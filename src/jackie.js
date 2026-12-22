// Только Джеки. Единица здесь равна одной десятой отношения.
// В старых сохранениях buy_jackie считал чеки, точного числа банок там нет.
export function jackieScore(m) {
  const s=m.story || {}, f=s.flags || {}, c=s.cnt || {};
  const base=f.jackie_eloquent ? 5 : f.jackie_sorry ? 0 : -10;
  const score=base+(c.jackie_drinks ?? c.buy_jackie ?? 0)+(s.jackieTopics?.length || 0);
  return f.jackie_warm ? Math.max(10,score) : score;
}
export function jackiePrice(m,price) {
  return Math.max(1,Math.round(price*(90-Math.min(10,jackieScore(m)))/100));
}
export function jackieAct(m,event) {
  const s=m.story, flags=s.flags ||= {};
  if(event==='sorry') flags.jackie_sorry=true;
  else if(event==='eloquent') flags.jackie_eloquent=flags.jackie_sorry=true;
  else if(event.startsWith('topic:')){
    const id=event.slice(6), topics=s.jackieTopics ||= [];
    if(id && !topics.includes(id))topics.push(id);
  } else if(/^drinks:[1-9]\d*$/.test(event)){
    const c=s.cnt ||= {};
    c.jackie_drinks=(c.jackie_drinks ?? c.buy_jackie ?? 0)+Number(event.slice(7));
  }
  if(jackieScore(m)>=10)flags.jackie_warm=true;
}
