import { hackOptions } from './raidinv.js';

export function labelHack(button,lock){
  const {profile,manual,tool}=hackOptions(lock);
  button.disabled=lock.sealed||(!manual&&!tool);
  const title=document.createElement('strong'),level=document.createElement('small');
  title.textContent=lock.sealed?'Взлом невозможен':'Взлом';
  level.textContent='УР. '+profile.level;
  button.replaceChildren(title);
  if(!lock.sealed)button.append(level);
  if(!manual&&!lock.sealed){
    const note=document.createElement('span');
    note.textContent=tool?'M-07':'Нужен навык или M-07';
    button.append(note);
  }
}
