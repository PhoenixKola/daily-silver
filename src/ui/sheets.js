// Dialog sheets: help, settings, archive, dossier/party, move details, lab. One <dialog>, focus restored on close.
import {pkmnColor,alive} from '../engine.js';
import {MOVES,effectiveness} from '../data.js';
import {spriteHTML} from '../sprites.js';
import {bestCounter} from '../matchups.js';
import {moveFacts,itemEffect,estimateAttack,describeEstimate,typeAdvantageLabel} from '../moveinfo.js';
import {conditionsOf,STATUS_LABEL,boostsOf} from '../pres/conditions.js';
import {isSoundOn,getMasterVolume,getMusicLevel,getEffectsLevel} from '../sound.js';
import {settings} from '../settings.js';
import {records,stats,hasReplay,loadRun,dailyKey} from '../store.js';
import {$,esc,icon,typeIcon,typeChip,catChip,pct,hpClass} from './dom.js';

let opener=null,onCloseCb=null,lockedOpen=false;
const sheet=()=>$('sheet');
export function openSheet(title,html,{onClose,locked=false,wide=false}={}){
 const el=sheet();el.classList.toggle('wide',wide);
 $('sheet-title').textContent=title;$('sheet-body').innerHTML=html;
 onCloseCb=onClose||null;lockedOpen=locked;
 $('sheet-close').hidden=locked;
 if(!el.open){opener=document.activeElement;el.showModal()}
 $('sheet-body').scrollTop=0;
 const target=$('sheet-body').querySelector('[data-autofocus]')||(locked?$('sheet-body').querySelector('button:not([disabled])'):$('sheet-close'));target?.focus?.({preventScroll:true});
 $('sheet-body').scrollTop=0;
}
export function closeSheet(){if(sheet().open&&!lockedOpen)sheet().close()}
export function forceClose(){lockedOpen=false;if(sheet().open)sheet().close()}
export const isSheetOpen=()=>sheet().open;
export function initSheet(){
 $('sheet-close').addEventListener('click',closeSheet);
 sheet().addEventListener('cancel',e=>{if(lockedOpen)e.preventDefault()});
 sheet().addEventListener('close',()=>{
  const cb=onCloseCb;onCloseCb=null;lockedOpen=false;$('sheet-body').innerHTML='';$('sheet-body').onclick=null;$('sheet-body').onkeydown=null;$('sheet-body').onchange=null;$('sheet-body').oninput=null;
  if(opener&&document.contains(opener)&&!opener.disabled&&!opener.hidden)opener.focus();opener=null;cb?.();
 });
 sheet().addEventListener('click',e=>{
  if(e.target!==sheet()||lockedOpen)return;
  const r=sheet().getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeSheet();
 });
}

// ---------- help ----------
export function helpSheet(){
 openSheet('How to play',`
 <p>Your six face Trainer Red's six on a moonlit summit. Everyone gets the same team each UTC day, with one official attempt.</p>
 <h3>On your turn</h3>
 <ul class="plain"><li>Pick a move, or open <b>Party</b> to switch. Red answers automatically.</li>
 <li>The tag on each card shows how the move matches up. Tap the <b>i</b> for its full effect and a damage estimate.</li>
 <li>While a turn plays you can tap your next move to queue it. It is cancelled if either side changes Pokémon.</li>
 <li>Hold anywhere on the scene to fast-forward, or press Skip.</li></ul>
 <h3>Keyboard</h3>
 <ul class="plain"><li><b>1–4</b> use a move, with <b>Shift</b> for its details</li><li><b>P</b> party, <b>J</b> journal</li><li>Hold <b>Space</b> to fast-forward, <b>Esc</b> to skip</li></ul>
 <h3>Rules of the era</h3>
 <p>Generation II rules: no abilities or Fairy type, and a move's type decides whether it is Physical or Special. This is a curated simulation, not a cartridge emulator.</p>
 <h3>Practice lab</h3>
 <p>Practice never changes your daily result. There you can undo, retry the same seed and compare moves from the same position.</p>
 <p class="fine">Everything is stored only in this browser. Export a backup from Settings before clearing site data.</p>`);
}

// ---------- settings ----------
const seg=(name,options,current)=>`<div class="seg" role="radiogroup">${options.map(([v,l])=>`<label><input type="radio" name="${name}" value="${esc(v)}" ${String(current)===String(v)?'checked':''}><span>${esc(l)}</span></label>`).join('')}</div>`;
export function settingsSheet(){
 const speeds=[['0.5','0.5×'],['1','1×'],['1.5','1.5×'],['2','2×'],['3','3×']];
 openSheet('Settings',`
 <h3>Motion and effects</h3>
 <div class="row"><span id="l-motion">Reduced motion</span>${seg('motion',[['auto','Auto'],['on','On'],['off','Off']],settings.motion)}</div>
 <div class="row"><span>Visual intensity</span>${seg('intensity',[['full','Full'],['reduced','Reduced'],['minimal','Minimal']],settings.intensity)}</div>
 <div class="row"><span>Battle speed</span>${seg('speed',speeds,settings.speed)}</div>
 <p class="fine">Reduced motion removes camera shake and idle movement. Speed only changes pacing.</p>
 <h3>Sound</h3>
 <div class="row"><label for="s-sound">Sound</label><span class="switch"><input id="s-sound" type="checkbox" ${isSoundOn()?'checked':''}><i></i></span></div>
 <div class="row"><label for="s-volume">Master volume</label><span class="range"><input id="s-volume" type="range" min="5" max="100" value="${Math.round(getMasterVolume()*100)}"><output id="o-volume">${Math.round(getMasterVolume()*100)}%</output></span></div>
 <div class="row"><label for="s-music">Music</label><span class="range"><input id="s-music" type="range" min="0" max="100" value="${Math.round(getMusicLevel()*100)}"><output id="o-music">${Math.round(getMusicLevel()*100)}%</output></span></div>
 <div class="row"><label for="s-fx">Effects</label><span class="range"><input id="s-fx" type="range" min="0" max="100" value="${Math.round(getEffectsLevel()*100)}"><output id="o-fx">${Math.round(getEffectsLevel()*100)}%</output></span></div>
 <h3>Display</h3>
 <div class="row"><label for="s-contrast">High contrast</label><span class="switch"><input id="s-contrast" type="checkbox" ${settings.contrast?'checked':''}><i></i></span></div>
 <h3>Your data</h3>
 <div class="actions"><button class="chip-btn" data-act="export" type="button">${icon('down')}Export backup</button><button class="chip-btn" data-act="import" type="button">Import backup</button><button class="chip-btn" data-act="archive" type="button">${icon('book')}Archive</button></div>`);
}

// ---------- dossier / party ----------
function moveRow(slot,mon,foe,run,side,top){
 const f=moveFacts(slot.name),m=f.move,est=foe?estimateAttack(slot,mon,foe,run,side):null;
 const eff=foe&&m.power?effectiveness(m.type,foe.types):null;
 let estLine='';
 if(foe&&f.category!=='status'){
  estLine=`${eff!==null?`Type: ${typeAdvantageLabel(eff)}. `:''}${describeEstimate(est)}`;
 }
 return `<li class="mini-move" style="--mc:${pkmnColor(m.type)}">
  <b>${esc(slot.name)}${top?' <span class="tag t-good">Hits hardest</span>':''}</b><span class="move-pp ${slot.pp<=2?'low':''}">${slot.pp}/${slot.maxPp} PP</span>
  <span class="move-meta">${typeChip(m.type)}${catChip(f.category)}<span>${f.power?`${f.power} power, `:''}${f.accuracy}% accuracy</span></span>
  ${f.notes.length?`<span class="est">${esc(f.notes.join(' '))}</span>`:''}
  ${estLine?`<span class="est">${esc(estLine)}</span>`:''}
  ${f.warnings.map(w=>`<span class="warn">${esc(w)}</span>`).join('')}
 </li>`;
}
const CONDITION={seed:'Seeded',curse:'Cursed',trap:'Trapped',substitute:'Substitute'};
const sentence=t=>t.charAt(0)+t.slice(1).toLowerCase();
function rosterCard(mon,i,{run,foe,open,party}){
 const p=pct(mon.hp,mon.maxHp),dead=mon.hp<=0,inBattle=party&&i===run.pActive;
 const counter=foe&&!dead?bestCounter(mon,foe):null;
 const canSend=party&&!dead&&!inBattle;
 return `<li class="mon-card ${dead?'is-out':''}" data-index="${i}" data-open="${open}" style="--mc:${pkmnColor(mon.types[0])}">
  <button class="mon-head" type="button" data-toggle="${i}" aria-pressed="${open}" aria-label="${esc(mon.name)}, ${mon.hp} of ${mon.maxHp} HP${counter?`, strong against ${esc(foe.name)}`:''}. Show details">
   ${spriteHTML(mon,false)}<span class="mon-id"><b>${esc(mon.name)}</b><small>${counter?`<span class="tag t-good">Counter ×${counter.multiplier}</span>`:mon.types.map(esc).join(' / ')}</small></span>
   <span class="mon-hp"><span class="hp-track"><span class="hp-fill ${hpClass(p)}" style="--hp:${p/100}"></span></span>${dead?'Fainted':`${mon.hp}/${mon.maxHp}`}</span>
  </button>
  ${canSend?`<button class="quick-send" type="button" data-switch="${i}" aria-label="Send out ${esc(mon.name)}" ${trapReason(run)?'disabled':''}>Send</button>`:inBattle&&!dead?'<span class="in-battle">In battle</span>':''}
 </li>`;
}
const trapReason=run=>!run.pendingSwitch&&run.player[run.pActive]?.trapped?`${run.player[run.pActive].name} is trapped and cannot switch out.`:'';
function detailHTML(mon,i,{run,foe,party}){
 const est=foe&&mon.hp>0?mon.moves.map(s=>({s,e:estimateAttack(s,mon,foe,run,'p')})):[];
 const top=est.filter(x=>x.e&&x.e.known&&x.e.max>0&&x.s.name!=='Explosion'&&x.s.name!=='Selfdestruct').sort((a,b)=>b.e.max-a.e.max)[0]?.s;
 const conds=[...conditionsOf(mon).map(c=>CONDITION[c]||sentence(STATUS_LABEL[c]||c)),...boostsOf(mon).map(b=>`${b.stat.toUpperCase()} ${b.stage>0?'+':''}${b.stage}`)];
 return `<div class="mon-detail" id="mon-detail" style="--mc:${pkmnColor(mon.types[0])}" aria-live="polite">
  <div class="detail-top"><div><h3>${esc(mon.name)}</h3><div class="detail-types"><span>Lv. ${mon.level}</span>${mon.types.map(typeChip).join('')}</div></div>${spriteHTML(mon,false)}</div>
  ${conds.length?`<div class="tags">${conds.map(c=>`<span class="tag">${esc(c)}</span>`).join('')}</div>`:''}
  <p class="fact"><b>${esc(mon.item==='(used)'?'Item consumed':mon.item||'No item')}</b> ${esc(itemEffect(mon.item))}</p>
  <ul class="mini-moves">${mon.moves.map(s=>moveRow(s,mon,foe,run,'p',s===top)).join('')}</ul>
 </div>`;
}
export function dossierSheet(run,{openIndex=0,party=false,foe,mustSwitch=false,title,onSwitch}={}){
 const opponent=foe||(run.phase==='battle'?run.foe[run.eActive]:run.foe[0]);
 let open=openIndex>=0?openIndex:run.pActive;const trapped=party?trapReason(run):'';
 const view=()=>({run,foe:opponent,party});
 openSheet(title||(party?'Party':"Today's team"),`${trapped?`<p class="trap-note">${esc(trapped)}</p>`:''}
  <div class="party"><ul class="roster">${run.player.map((m,i)=>rosterCard(m,i,{...view(),open:i===open})).join('')}</ul>${detailHTML(run.player[open],open,view())}</div>
  <p class="fine">Damage estimates against ${esc(opponent.name)} leave out critical hits and whatever Red does next.</p>`,{locked:mustSwitch,wide:true});
 const body=$('sheet-body');
 const select=(i,scroll)=>{
  if(i===open)return;open=i;
  body.querySelectorAll('.mon-card').forEach(c=>{const on=Number(c.dataset.index)===i;c.dataset.open=String(on);c.querySelector('[data-toggle]').setAttribute('aria-pressed',String(on))});
  $('mon-detail').outerHTML=detailHTML(run.player[i],i,view());
  if(scroll&&matchMedia('(max-width:820px)').matches)$('mon-detail').scrollIntoView({block:'nearest',behavior:document.documentElement.dataset.motion==='reduced'?'auto':'smooth'});
 };
 body.onclick=e=>{
  const sw=e.target.closest('[data-switch]');if(sw){onSwitch?.(Number(sw.dataset.switch));return}
  const t=e.target.closest('[data-toggle]');if(t)select(Number(t.dataset.toggle),true);
 };
 body.onkeydown=e=>{
  const step={ArrowDown:1,ArrowRight:1,ArrowUp:-1,ArrowLeft:-1}[e.key];if(!step)return;
  const heads=[...body.querySelectorAll('[data-toggle]')],i=heads.indexOf(document.activeElement);
  if(i<0)return;e.preventDefault();const n=(i+step+heads.length)%heads.length;heads[n].focus();select(n);
 };
 const first=party?body.querySelector(`.mon-card[data-index="${open}"] [data-switch]:not([disabled])`):null;
 (first||body.querySelector(`.mon-card[data-index="${open}"] [data-toggle]`))?.focus({preventScroll:true});
}

// ---------- single move details ----------
export function moveSheet(slot,mon,foe,run){
 const f=moveFacts(slot.name),est=foe?estimateAttack(slot,mon,foe,run,'p'):null;
 const eff=foe&&f.move.power?effectiveness(f.move.type,foe.types):null;
 openSheet(slot.name,`
  <div class="move-meta">${typeChip(f.type)}${catChip(f.category)}<span>${f.power?`${f.power} power`:'No direct damage'} · ${f.accuracy}% accuracy · ${slot.pp}/${slot.maxPp} PP</span></div>
  <p>${esc(f.text)}</p>
  ${f.warnings.length?`<h3>Watch out</h3><ul class="plain">${f.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>`:''}
  ${foe?`<h3>Against ${esc(foe.name)}</h3><p>${eff!==null?`<b>${esc(typeAdvantageLabel(eff))}</b>. `:''}${esc(describeEstimate(est))}</p><p class="fine">The range includes same-type bonus, held items, stat stages and visible barriers. It leaves out critical hits.</p>`:''}`);
}

// ---------- archive ----------
const monthName=ym=>new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(ym+'-01T12:00:00Z'));
const longDay=d=>new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
const shiftMonth=(ym,n)=>{const d=new Date(ym+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)};
const FIRST_DAY='2026-01-01';
export function archiveSheet({today,day=today}){
 const s=stats(today),byDate=new Map(records().filter(x=>x.mode==='daily'&&typeof x.date==='string').map(r=>[r.date,r]));
 const oldest=[FIRST_DAY,...byDate.keys()].sort()[0].slice(0,7),newest=today.slice(0,7);
 let month=day.slice(0,7),picked=day;
 const calendar=()=>{
  const first=new Date(month+'-01T00:00:00Z'),lead=(first.getUTCDay()+6)%7,count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const cells=Array.from({length:count},(_,i)=>{
   const d=`${month}-${String(i+1).padStart(2,'0')}`,r=byDate.get(d),cls=[r?(r.won?'won':'lost'):'',d===today?'today':''].join(' ').trim();
   return `<button type="button" data-day="${d}" class="${cls}" ${i===0?`style="grid-column:${lead+1}"`:''} aria-pressed="${d===picked}" aria-label="${esc(longDay(d))}${r?r.won?', victory':', defeat':''}" ${d>today?'disabled':''}>${i+1}</button>`}).join('');
  return `<div class="cal-head"><button class="icon-btn" type="button" data-month="-1" aria-label="Earlier month" ${month<=oldest?'disabled':''}>${icon('chev')}</button><b>${esc(monthName(month))}</b><button class="icon-btn" type="button" data-month="1" aria-label="Later month" ${month>=newest?'disabled':''}>${icon('chev')}</button></div>
  <div class="cal">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=>`<span aria-hidden="true">${x}</span>`).join('')}${cells}</div>
  <div class="legend"><span><i></i>Victory</span><span><i class="l"></i>Defeat</span></div>`;
 };
 const detail=()=>{
  const r=byDate.get(picked),id=`daily:${picked}`,rec=hasReplay(id),save=loadRun(dailyKey(picked));
  const team=r&&Array.isArray(r.party)?r.party.slice(0,6).map(n=>{try{return spriteHTML(String(n))}catch{return ''}}).join(''):'';
  const facts=r?`${Number.isInteger(r.remaining)?r.remaining:'–'} of 6 survived, ${Number.isInteger(r.turns)?r.turns-1:'–'} turns, score ${Number.isFinite(r.score)?r.score.toLocaleString('en-US'):'–'}`:'';
  return `<h3>${esc(longDay(picked))}</h3>${r?`<p><b class="${r.won?'win':'loss'}">${r.won?'Victory':'Defeat'}</b><br>${facts}</p>${team?`<div class="mini-team">${team}</div>`:''}`
   :`<p>${picked===today?save?'Your official battle is in progress.':"Today's official battle is waiting on the summit.":'You did not finish this day.'}</p>`}
  <div class="actions">${r&&save?`<button class="chip-btn" type="button" data-act="result" data-date="${picked}">View result</button>`:''}
  ${rec&&r?`<button class="chip-btn" type="button" data-act="replay" data-id="${esc(id)}">${icon('play')}Watch battle</button>`:''}
  ${picked!==today||r?`<button class="chip-btn" type="button" data-act="archive-play" data-date="${picked}">${icon('flask')}Practise this day</button>`:''}</div>
  ${r&&!rec?'<p class="fine">No recording was kept for this battle.</p>':''}`;
 };
 openSheet('Archive',`<div class="stat-row"><div><b>${s.wins}</b><small>Victories</small></div><div><b>${s.played?Math.round(s.wins/s.played*100):0}%</b><small>Win rate</small></div><div><b>${s.streak}</b><small>Streak</small></div><div><b>${s.best}</b><small>Best streak</small></div></div>
  <div class="archive"><div id="cal">${calendar()}</div><div class="day" id="day">${detail()}</div></div>`,{wide:true});
 return e=>{
  const m=e.target.closest('[data-month]'),d=e.target.closest('[data-day]');
  if(m){month=shiftMonth(month,Number(m.dataset.month));$('cal').innerHTML=calendar();($('cal').querySelector(`[data-month="${m.dataset.month}"]:not([disabled])`)||$('cal').querySelector('[data-month]:not([disabled])'))?.focus();return true}
  if(d){picked=d.dataset.day;$('cal').querySelectorAll('[data-day]').forEach(b=>b.setAttribute('aria-pressed',String(b===d)));$('day').innerHTML=detail();return true}
  return false;
 };
}

// ---------- practice lab ----------
export function labSheet({practice,foeNames}){
 const resume=practice&&practice.phase==='battle';
 openSheet('Practice lab',`
  <p>Practice never touches your daily result. <b>Laboratory assist</b> adds undo, retry, move comparison and plain-language explanations. Official daily play never has them.</p>
  ${resume?`<h3>Saved practice</h3><p>Turn ${practice.turn}, ${alive(practice.player)}/6 allies, Red ${alive(practice.foe)}/6.${practice.lab?' (Laboratory)':''}</p><div class="actions"><button class="btn btn-primary" data-act="lab-resume" data-autofocus type="button">Resume practice</button></div>`:''}
  <h3>${resume?'Or start new (replaces the saved practice)':'Start practice'}</h3>
  <div class="row"><span id="l-focus">Opponent</span><div class="dd" id="lab-focus" data-value="0"><button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="l-focus"><span class="dd-label">Full battle</span><svg aria-hidden="true"><use href="#i-chev"/></svg></button><ul class="dd-list" role="listbox" tabindex="-1" hidden><li role="option" data-v="0" aria-selected="true">Full battle</li>${foeNames.map((n,i)=>i?`<li role="option" data-v="${i}" aria-selected="false">Start vs ${esc(n)}</li>`:'').join('')}</ul></div></div>
  <div class="row"><label for="lab-assist">Laboratory assist (undo, compare, explain)</label><span class="switch"><input id="lab-assist" type="checkbox" checked><i></i></span></div>
  <div class="actions"><button class="btn ${resume?'btn-glass':'btn-primary'}" data-act="lab-new" ${resume?'':'data-autofocus'} type="button">${resume?'Replace and start new':'Start practice'}</button>
  ${practice?`<button class="btn btn-glass" data-act="lab-retry-last" type="button">Retry the same team and seed</button>`:''}</div>`);
 bindDropdowns($('sheet-body'));
}

function bindDropdowns(root){
 for(const dd of root.querySelectorAll('.dd')){
  const btn=dd.querySelector('.dd-btn'),list=dd.querySelector('.dd-list'),items=[...list.querySelectorAll('[role=option]')];
  const close=()=>{list.hidden=true;btn.setAttribute('aria-expanded','false')};
  const place=()=>{const r=btn.getBoundingClientRect(),h=list.offsetHeight,below=innerHeight-r.bottom-12,up=below<h&&r.top>below;Object.assign(list.style,{position:'fixed',left:r.left+'px',width:r.width+'px',top:up?'auto':(r.bottom+6)+'px',bottom:up?(innerHeight-r.top+6)+'px':'auto',maxHeight:Math.max(160,(up?r.top:below)-8)+'px',overflow:'auto'})};
  const open=()=>{list.hidden=false;place();addEventListener('resize',close,{once:true});$('sheet-body').addEventListener('scroll',close,{once:true});btn.setAttribute('aria-expanded','true');(items.find(i=>i.getAttribute('aria-selected')==='true')||items[0]).focus()};
  const pick=li=>{dd.dataset.value=li.dataset.v;dd.querySelector('.dd-label').textContent=li.textContent;items.forEach(i=>i.setAttribute('aria-selected',String(i===li)));close();btn.focus()};
  items.forEach(i=>i.tabIndex=-1);
  btn.addEventListener('click',()=>list.hidden?open():close());
  list.addEventListener('click',e=>{const li=e.target.closest('[role=option]');if(li)pick(li)});
  list.addEventListener('keydown',e=>{const i=items.indexOf(document.activeElement);
   if(e.key==='ArrowDown'){e.preventDefault();items[Math.min(items.length-1,i+1)].focus()}
   else if(e.key==='ArrowUp'){e.preventDefault();items[Math.max(0,i-1)].focus()}
   else if(e.key==='Enter'||e.key===' '){e.preventDefault();if(items[i])pick(items[i])}
   else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();btn.focus()}
   else if(e.key==='Tab')close()});
  document.addEventListener('click',e=>{if(!dd.contains(e.target)&&!list.hidden)close()},{capture:true});
 }
}
export function compareSheet(results,names){
 const rows=results.map((r,i)=>r.ok?`<li class="record"><header><b>${esc(names[i]||'Option '+(i+1))}</b><span>${r.first==='p'?'You move first':r.first==='e'?'Red moves first':''}</span></header>
  <small>Deals ${r.dealt} to ${esc(r.before.foe.name)}${r.foeFainted>0?' (knockout)':''} · takes ${r.taken}${r.allyFainted>0?' (your ally faints)':''}</small>
  <small>${r.notes.slice(0,5).map(esc).join(' · ')}</small></li>`:`<li class="record"><b>${esc(names[i]||'Option '+(i+1))}</b><small>Not available</small></li>`).join('');
 openSheet('Compare from this position',`<p>Every option below starts from the same position and the same random state, so differences come from your choice alone. Nothing here changes your battle.</p><ul class="records">${rows}</ul>`);
}
