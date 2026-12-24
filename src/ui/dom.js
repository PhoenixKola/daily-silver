import {pkmnColor} from '../engine.js';
export const $=id=>document.getElementById(id);
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const icon=name=>`<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const typeIcon=(type,cls='')=>`<svg class="type ${cls}" style="--mc:${pkmnColor(type)}" aria-hidden="true"><use href="#t-${esc(type)}"/></svg>`;
export const typeChip=type=>`<span class="type-chip" style="--mc:${pkmnColor(type)}">${typeIcon(type)}${esc(type)}</span>`;
export const catLabel=category=>category==='physical'?'Physical':category==='special'?'Special':'Status';
export const catChip=category=>`<span class="cat">${catLabel(category)}</span>`;
export const pct=(hp,max)=>Math.max(0,Math.min(100,Math.round(hp/Math.max(1,max)*100)));
export const hpClass=p=>p<24?'danger':p<51?'warn':'';
let toastTimer=0;
export function toast(text,ms=2400){const el=$('toast');el.textContent=text;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),ms)}
// Promise-based confirmation in the game's own style. Resolves false on Escape or Cancel.
export function ask(title,text,yes='Continue',no='Cancel'){
 const el=$('ask');$('ask-title').textContent=title;$('ask-text').textContent=text;$('ask-yes').textContent=yes;$('ask-no').textContent=no;$('ask-no').hidden=!no;
 return new Promise(resolve=>{
  let answer=false;
  $('ask-yes').onclick=()=>{answer=true;el.close()};$('ask-no').onclick=()=>el.close();
  el.onclose=()=>resolve(answer);
  el.showModal();$('ask-yes').focus({preventScroll:true});
 });
}
