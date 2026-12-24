import {createRun,turn,active,alive,DAY_KEY,dailySeed,pkmnColor,battleScore,APP_ID} from './engine.js';
import {MOVES,SPECIAL} from './data.js';
import {spriteHTML,getSpriteImage,installSpriteImageFallback} from './sprites.js';
import {BOSS_ENTRANCES} from './entrances.js';
import {moveMatchup} from './matchups.js';
import {validateBackup} from './backup.js';
import {sfx,setSound,isSoundOn,isSoundReady,resumeSound,setMusicMode,setMasterVolume,setMusicLevel,setEffectsLevel,setEncounterState,setAmbience,playStinger} from './sound.js';
import {createStage} from './pres/stage.js';
import {preload,CRITICAL,DEFERRED,img} from './pres/assets.js';
import {buildBeats} from './pres/beats.js';
import {planSequence} from './pres/plan.js';
import {timingOf} from './pres/families.js';
import {createDirector} from './pres/director.js';
import {stageForFallen,STAGE_NAMES} from './pres/atmosphere.js';
import {conditionsOf,fieldOf,boostsOf} from './pres/conditions.js';
import {moveFacts} from './moveinfo.js';
import {startLab,createLabSession,remember,undo,canUndo,retry,compare,explainTurn,isLab,clone} from './lab.js';
import {startRecording,recordTurn,finishRecording,stateAt,knockoutMarkers,decisiveTurnIndex,replayId} from './recorder.js';
import {store,loadRun,dailyKey,saveRun,recordResult,stats,saveReplay,loadReplay} from './store.js';
import {settings,applySettings,reducedMotion} from './settings.js';
import {$,esc,icon,typeIcon,catChip,pct,hpClass,toast,ask} from './ui/dom.js';
import {initSheet,openSheet,closeSheet,forceClose,isSheetOpen,helpSheet,settingsSheet,dossierSheet,moveSheet,archiveSheet,labSheet,compareSheet} from './ui/sheets.js';
import {resultCard,cardBlob} from './ui/card.js';

let today=DAY_KEY(),view='home',run=null,preview=null,rec=null,busy=false,token=0,introduced=new Set(),lab=createLabSession(),focusIndex=0,openingSeen=false,replayBattle=false;
let queued=null,fast=false;
const director=createDirector();
const command=document.querySelector('.command');
const live=document.createElement('div');live.className='sr-only';live.setAttribute('aria-live','polite');live.setAttribute('role','status');document.body.append(live);
const announce=text=>{live.textContent='';setTimeout(()=>{live.textContent=text},40)};

// ---------------------------------------------------------------- stage
const hooks={
 sfx:(type,detail,opts)=>sfx(type,detail,opts),
 caption:c=>setOutcome(c.text,c.tone),
 hud:display=>renderHud(display),
 timing:timingOf,
 categoryOf:type=>SPECIAL.has(type)?'special':'physical',
 intro:c=>showIntro(c),
 popup:showPopup,
 impact:({side})=>{const el=$(side==='p'?'plate-ally':'plate-foe');el.classList.remove('hit');void el.offsetWidth;el.classList.add('hit')}
};
const stage=createStage($('stage-canvas'),hooks);
applySettings(stage);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>applySettings(stage));

const outcomeEl=()=>$(view==='replay'?'replay-outcome':'outcome');
function setOutcome(text,tone=''){
 const el=outcomeEl();if(el.textContent===text&&el.dataset.tone===tone)return;
 el.textContent=text||'';el.dataset.tone=tone;el.classList.remove('fresh');if(text){void el.offsetWidth;el.classList.add('fresh')}
}
function showPopup({x,y,text,kind,note,big}){
 const box=$('popups'),el=document.createElement('div');el.className=`pop ${kind}${big?' big':''}`;
 el.append(text);if(note){const s=document.createElement('small');s.textContent=note;el.append(s)}
 el.style.left=Math.max(56,Math.min(innerWidth-56,x))+'px';el.style.top=Math.max(110,y)+'px';
 const life=(reducedMotion()?1100:1200)/Math.min(2.5,rate());el.style.animationDuration=life+'ms';
 while(box.childElementCount>5)box.firstChild.remove();
 box.append(el);setTimeout(()=>el.remove(),life);
}
const names=(team,cur)=>(side,index)=>team[side][index??cur[side]]?.name||'';

// The scene is framed inside whatever the controls leave free, so it adapts to every screen.
const mqStack=matchMedia('(max-width:760px),(max-aspect-ratio:1/1)'),mqSide=matchMedia('(max-height:540px) and (orientation:landscape)');
function layout(snap=false){
 const W=innerWidth,H=innerHeight,bar=document.querySelector('.bar').offsetHeight;
 let safe={x:0,y:bar,w:W,h:H-bar};
 if(view==='home'){
  const copy=$('home-copy'),bottom=$('team-list').offsetTop+bar;
  if(mqStack.matches&&!mqSide.matches)safe.h=copy.offsetTop-6;
  else{const left=copy.offsetLeft+copy.offsetWidth*.86;safe={x:left,y:bar,w:W-left,h:bottom-bar-10}}
 }else if(view==='results'){
  const panel=$('panel-results');
  if(mqStack.matches&&!mqSide.matches)safe.h=panel.offsetTop;
  else{const left=panel.offsetLeft+panel.offsetWidth;safe={x:left,y:bar,w:W-left,h:H-bar}}
 }else{
  const dock=$(view==='replay'?'panel-replay':'panel-battle'),top=dock.offsetTop;
  if(dock.hidden);
  else if(mqSide.matches){safe.w=dock.offsetLeft;safe.side=true}
  else{safe.h=Math.max(120,top-44);$('main').style.setProperty('--dock-h',$('main').offsetHeight-top+'px')}
 }
 stage.layout({w:W,h:H},safe,{snap});
}
const watcher=new ResizeObserver(()=>layout());
for(const el of [$('app'),$('panel-battle'),$('panel-replay'),$('home-copy'),$('team-list'),$('panel-results')])watcher.observe(el);

// ---------------------------------------------------------------- pace
const rate=()=>(view==='replay'?rp.speed:settings.speed)*(fast?3.5:1);
function applyRate(){const r=rate();stage.setRate(r);director.setRate(r);$('app').classList.toggle('is-fast',fast)}
function setFast(on){if(fast===on)return;fast=on;applyRate();if(busy&&!$('skip-fab').hidden)$('skip-label').textContent=on?'Fast':'Skip'}
function playCues(cues){applyRate();return director.play(cues,stage.cues,{rate:rate()})}

// ---------------------------------------------------------------- browser Back: one step inside the game before leaving it
const canGoBack=()=>$('ask').open||isSheetOpen()||view!=='home';
let guarded=false;
function guard(){if(!guarded&&canGoBack()){guarded=true;history.pushState({guard:true},'')}}
addEventListener('popstate',()=>{
 guarded=!!history.state?.guard;if(guarded)return;
 if($('ask').open)$('ask').close();
 else if(isSheetOpen()&&!run?.pendingSwitch)closeSheet();
 else if(view!=='home')showHome();
 else{history.back();return}
 guard();
});
if(history.state?.guard)guarded=true;
new MutationObserver(guard).observe($('sheet'),{attributes:true,attributeFilter:['open']});

// ---------------------------------------------------------------- day handling
function untilReset(){const m=Math.max(1,Math.ceil((Date.parse(today+'T00:00:00Z')+864e5-Date.now())/6e4));return m>=60?`${Math.floor(m/60)}\u00a0h\u00a0${m%60}\u00a0min`:`${m}\u00a0min`}
function homeState(){
 const saved=loadRun(dailyKey(today)),done=!!saved&&saved.phase!=='battle',won=saved?.phase==='won',{streak}=stats(today);
 const n=Math.max(1,Math.floor((Date.parse(today+'T00:00:00Z')-Date.parse('2026-01-01T00:00:00Z'))/864e5)+1);
 $('home-kicker').textContent=`Daily ${n}, ${new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(today+'T12:00:00Z'))}`;
 $('home-title').textContent=done?won?'The summit is yours':'The mountain endures':'The summit is waiting';
 $('daily-label').textContent=done?"View today's result":saved?'Resume battle':"Begin today's battle";
 $('daily-note').textContent=done?`${streak>1?`${streak} wins in a row. `:''}A new team arrives in ${untilReset()}.`
  :saved?`You are on turn ${saved.turn}. ${untilReset()} left today.`
  :`Six allies against Trainer Red. One official attempt, ${untilReset()} left today.${streak>0?` Your streak is ${streak}.`:''}`;
}
function refreshDay(){
 const now=DAY_KEY(),changed=now!==today;today=now;
 if(view==='home'){if(changed)showHome();else homeState()}
}

// ---------------------------------------------------------------- views
function setView(next){
 view=next;$('app').dataset.view=next;
 $('panel-home').hidden=next!=='home';$('panel-battle').hidden=next!=='game';$('panel-replay').hidden=next!=='replay';$('panel-results').hidden=next!=='results';
 $('hud').hidden=!(next==='game'||next==='replay');
 $('journal-button').hidden=!(next==='game'||next==='results');
 $('bar-title').textContent='';$('stage-canvas').style.cursor='';
 layout(true);guard();
}
function leaveBattle(){director.cancel();token++;rp.token++;rp.playing=false;busy=false;queued=null;fast=false;hideIntro();$('versus').hidden=true;skipUi(false);stage.clear();$('popups').textContent=''}
function showHome(){
 leaveBattle();run=null;rec=null;replayBattle=false;
 preview=createRun({mode:'daily',date:today});
 stage.setDisplay(preview,{mode:'home',snap:true});
 $('team-list').innerHTML=preview.player.map((p,i)=>`<li><button type="button" class="team-mon" data-i="${i}" style="--mc:${pkmnColor(p.types[0])}" aria-label="Inspect ${esc(p.name)}, ${esc(p.types.join(' and '))}">${typeIcon(p.types[0],)}<b>${esc(p.name)}</b><small>${esc(p.types.join(', '))}</small></button></li>`).join('');
 homeState();setView('home');setFocus(0);
 setMusicMode('home');setAmbience(0);
}
function setFocus(i){focusIndex=i;stage.setFocus(i);$('team-list').querySelectorAll('.team-mon').forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)))}
function inspect(i){setFocus(i);dossierSheet(preview,{openIndex:i,foe:preview.foe[0]})}

// ---------------------------------------------------------------- HUD
const TAGS={par:'Paralyzed',brn:'Burned',psn:'Poisoned',tox:'Toxic',slp:'Asleep',frz:'Frozen',confused:'Confused',seed:'Seeded',curse:'Cursed',trap:'Trapped',substitute:'Substitute'};
const STATS={atk:'Atk',def:'Def',spa:'Sp. Atk',spd:'Sp. Def',spe:'Speed',accuracy:'Accuracy'};
function tagsHTML(mon,field){
 const tags=conditionsOf(mon).map(c=>[TAGS[c]||c,'t-bad']);
 for(const b of boostsOf(mon))tags.push([`${STATS[b.stat]||b.stat} ${b.stage>0?'+':'−'}${Math.abs(b.stage)}`,b.stage>0?'t-good':'t-bad']);
 if(field.reflect>0)tags.push([`Reflect ${field.reflect}`,'t-field']);
 if(field.lightScreen>0)tags.push([`Light Screen ${field.lightScreen}`,'t-field']);
 if(field.spikes>0)tags.push(['Spikes','t-field']);
 return tags.map(([t,c])=>`<span class="tag ${c}">${esc(t)}</span>`).join('');
}
const tweens=new WeakMap();
function tweenNumber(el,from,to){
 cancelAnimationFrame(tweens.get(el)||0);
 if(from===to||reducedMotion()){el.textContent=to;return}
 const t0=performance.now(),dur=420/rate();
 const step=now=>{const k=Math.max(0,Math.min(1,(now-t0)/dur));el.textContent=Math.round(from+(to-from)*(1-Math.pow(1-k,3)));if(k<1)tweens.set(el,requestAnimationFrame(step))};
 tweens.set(el,requestAnimationFrame(step));
}
const put=(el,html)=>{if(el._html!==html){el.innerHTML=html;el._html=html}};
// Rebuilt only when a different Pokémon takes the slot; otherwise updated in place so HP drains smoothly.
function renderPlate(el,mon,team,idx,field,label){
 if(!mon)return;
 const key=`${label}:${mon.name}:${idx}`,p=mon.hp/Math.max(1,mon.maxHp);
 if(el.dataset.key!==key){
  el.dataset.key=key;el.dataset.hp=mon.hp;el.style.setProperty('--tc',pkmnColor(mon.types[0]));el.style.animation='none';void el.offsetWidth;el.style.animation='';
  el.innerHTML=`<div class="plate-top">${mon.types.map(t=>typeIcon(t)).join('')}<span class="plate-name">${esc(mon.name)}</span><span class="plate-lv">Lv. ${mon.level}</span></div>
  <div class="hp"><span class="hp-track"><span class="hp-ghost"></span><span class="hp-fill"></span></span><span class="hp-num"><b>${mon.hp}</b> <small>/ ${mon.maxHp}</small></span></div>
  <div class="tags"></div><div class="plate-side" role="img"></div>`;
 }
 const was=Number(el.dataset.hp);el.dataset.hp=mon.hp;
 el.style.setProperty('--hp',Math.max(0,Math.min(1,p)));
 el.querySelector('.hp-fill').className='hp-fill '+hpClass(pct(mon.hp,mon.maxHp));
 tweenNumber(el.querySelector('.hp-num b'),was,mon.hp);
 put(el.querySelector('.tags'),tagsHTML(mon,field));
 const side=el.querySelector('.plate-side');side.setAttribute('aria-label',`${label}: ${alive(team)} of 6 standing`);
 put(side,team.map((m,i)=>`<i class="pip ${m.hp<=0?'is-out':i===idx?'is-active':''}"></i>`).join(''));
}
function renderHud(d){
 if(!d)return;
 renderPlate($('plate-foe'),d.foe[d.eActive],d.foe,d.eActive,fieldOf(d,'e'),"Red's team");
 renderPlate($('plate-ally'),d.player[d.pActive],d.player,d.pActive,fieldOf(d,'p'),'Your team');
}

// ---------------------------------------------------------------- command dock
const SHORT_WARNING=[[/^Recoil/,'Recoil'],[/recharge/,'Recharge turn'],[/to charge/,'Charges first'],[/faints/,'User faints'],[/hurt if/,'Crash risk'],[/asleep/,'Sleeps after']];
function tacticalTag(slot,foe){
 const move=MOVES[slot.name],facts=moveFacts(slot.name),match=moveMatchup(slot,foe);
 if(slot.pp<=0)return ['No PP left','bad'];
 if(match.kind==='immune')return ['No effect','bad'];
 if(match.kind==='counter')return [`Super ×${match.multiplier}`,'good'];
 if(facts.warnings.length)return [SHORT_WARNING.find(([re])=>re.test(facts.warnings[0]))?.[1]||'Drawback','warn'];
 if(match.kind==='resisted')return [`Resisted ×${match.multiplier}`,'bad'];
 if(match.kind==='fixed')return ['Fixed damage',''];
 if(match.kind==='utility'){
  if(move.heal)return ['Heals','good'];if(move.boost)return ['Raises stats','good'];if(move.targetBoost)return ['Lowers stats','warn'];
  if(move.status)return ['Inflicts status','warn'];if(['reflect','lightScreen','protect','substitute'].includes(move.special))return ['Defends','good'];
  return ['Utility',''];
 }
 return ['Neutral',''];
}
function moveCard(slot,i,foe,depleted){
 const struggle=slot.pp===0&&depleted,name=struggle?'Struggle':slot.name,type=struggle?'Normal':MOVES[slot.name].type,f=moveFacts(slot.name),[tag,tone]=tacticalTag(slot,foe);
 const detail=f.power?`${f.power} power`:'',acc=`${f.accuracy}%`;
 return {type,html:`<button class="move-main" type="button" data-move="${i}" ${slot.pp===0&&!depleted?'disabled':''} aria-label="${esc(name)}, ${esc(type)}, ${f.category}, ${detail||'no direct damage'}, ${f.accuracy}% accuracy, ${slot.pp} of ${slot.maxPp} PP, ${esc(tag)}. Key ${i+1}.">
   ${typeIcon(type,'move-art')}<span class="move-name">${esc(name)}</span><kbd class="move-key" aria-hidden="true">${i+1}</kbd>
   <span class="move-meta"><span>${esc(type)}</span>${catChip(f.category)}<span>${f.power?`${f.power}<i> power</i>`:acc}</span></span>
   <span class="move-foot"><span class="move-tag ${tone}">${esc(tag)}</span><span class="move-pp ${slot.pp<=2?'low':''}">${slot.pp}<small>/${slot.maxPp}<i> PP</i></small></span></span>
  </button><button class="move-info" type="button" data-info="${i}" aria-label="Details for ${esc(name)}">${icon('info')}</button>`};
}
function renderMoves(){
 const p=active(run,'p'),e=active(run,'e'),depleted=p.moves.every(s=>s.pp<=0),box=$('moves'),had=box.contains(document.activeElement)?document.activeElement.closest('.move')?.dataset.i:null;
 while(box.childElementCount<p.moves.length){const el=document.createElement('div');el.className='move';el.dataset.i=box.childElementCount;box.append(el)}
 p.moves.forEach((slot,i)=>{const el=box.children[i],{type,html}=moveCard(slot,i,e,depleted);el.style.setProperty('--mc',pkmnColor(type));put(el,html);el.classList.remove('is-chosen','is-queued')});
 if(had!==null&&document.activeElement===document.body)box.children[had]?.querySelector('.move-main:not([disabled])')?.focus({preventScroll:true});
}
// While a turn plays the cards keep their old state, so they never reveal who comes next.
function renderCommand(){
 if(!run)return;
 command.dataset.busy=String(busy);command.setAttribute('aria-busy',String(busy));
 const labOn=isLab(run);$('lab-tools').hidden=!labOn;$('lab-notes').hidden=!labOn;
 if(labOn){$('lab-undo').disabled=busy||!canUndo(lab);$('lab-retry').disabled=busy;$('lab-compare').disabled=busy||run.pendingSwitch}
 if(!busy){
  renderMoves();
  $('party-pips').innerHTML=run.player.map(m=>`<i class="${m.hp<=0?'out':m.hp/m.maxHp<.35?'low':''}"></i>`).join('');
  $('bar-title').innerHTML=`Turn ${run.turn}<span>, ${STAGE_NAMES[stageForFallen(6-alive(run.foe))]}${run.mode==='practice'?labOn?' (lab)':' (practice)':''}</span>`;
 }
 renderPrompt();
}
function renderPrompt(){
 command.classList.toggle('is-queued',!!queued);
 [...$('moves').children].forEach((el,i)=>el.classList.toggle('is-queued',queued?.kind==='move'&&queued.index===i));
 $('command-state').textContent=queued?queued.kind==='party'?'Party opens after this turn':`${active(run,'p').moves[queued.index]?.name||'Move'} is next. Tap it again to cancel`
  :busy?'Tap a move to queue it':run.pendingSwitch?'Choose who comes next':`What will ${active(run,'p').name} do?`;
}
function syncAudio(){
 const fallen=6-alive(run.foe),p=active(run,'p');
 setEncounterState({stage:stageForFallen(fallen),foesDown:fallen,critical:p.hp/p.maxHp<.24&&p.hp>0});setAmbience(stageForFallen(fallen));
}
function renderAll(){renderHud(stage.display||run);renderCommand();syncAudio()}

// ---------------------------------------------------------------- intro card, skip control
let introTimer=0;
function showIntro(c){
 const mon=stage.display?.foe?.[c.index],card=BOSS_ENTRANCES[c.name];if(!mon)return;
 const el=$('intro-card'),title=card?card.title.charAt(0)+card.title.slice(1).toLowerCase():`${c.index+1} of 6`;
 el.style.setProperty('--tc',pkmnColor(mon.types[0]));el.innerHTML=`<em>${esc(title)}</em><strong>${esc(c.name)}</strong>${card?`<p>${esc(card.line)}</p>`:''}`;el.hidden=false;
 clearTimeout(introTimer);introTimer=setTimeout(hideIntro,Math.round(1900/rate()));
}
function hideIntro(){clearTimeout(introTimer);$('intro-card').hidden=true}
function skipUi(on){$('skip-fab').hidden=!on;$('skip-label').textContent=fast?'Fast':'Skip'}
function skip(){if(stage.cinematic)stage.skipCinematic();director.skip()}

// ---------------------------------------------------------------- starting battles
async function playOpening(){
 const my=++token,first=!openingSeen;openingSeen=true;
 busy=true;renderCommand();command.parentElement.hidden=true;$('hud').hidden=true;layout();skipUi(true);setMusicMode('cinematic');
 if(first){$('versus').innerHTML=`<strong>Red</strong><span>${run.mode==='daily'?"Today's official battle":'Practice battle'}</span>`;$('versus').hidden=false}
 await stage.playCinematic(first?'opening':'short');
 if(my!==token)return 0;
 $('versus').hidden=true;$('panel-battle').hidden=false;$('hud').hidden=false;layout();setMusicMode('battle');return my;
}
async function enterBattle({fresh}){
 queued=null;delete $('plate-foe').dataset.key;delete $('plate-ally').dataset.key;
 stage.setDisplay(run,{mode:'battle',snap:true});
 busy=false;explain([]);$('outcome').textContent='';
 if(fresh){stage.hide('p',true);stage.hide('e',true)}
 setView('game');renderAll();setMusicMode('battle');
 if(!fresh){setOutcome(`Turn ${run.turn}. Your ${active(run,'p').name} faces ${active(run,'e').name}.`);if(run.pendingSwitch)openParty();return}
 const my=await playOpening();if(!my)return;
 stage.setDisplay(run,{mode:'battle',snap:true});stage.hide('p',true);stage.hide('e',true);
 const beats=buildBeats([{kind:'switch',side:'e',index:run.eActive,name:active(run,'e').name,voluntary:true},{kind:'switch',side:'p',index:run.pActive,name:active(run,'p').name,voluntary:true}]);
 const plan=planSequence(beats,{names:names({p:run.player,e:run.foe},{p:run.pActive,e:run.eActive}),reduced:reducedMotion(),seenFoes:[...introduced]});
 introduced.add(run.eActive);run.introduced=[...introduced];saveRun(run);
 await playCues(plan.cues);
 if(my!==token)return;
 stage.settleTo(run);busy=false;skipUi(false);hideIntro();setOutcome(`Your ${active(run,'p').name} faces ${active(run,'e').name}.`);renderAll();
 flushQueue(run.pActive,run.eActive);
}
function inferIntroduced(b){
 const s=new Set(Array.isArray(b.introduced)?b.introduced:[]);
 b.foe.forEach((m,i)=>{if(m.hp<m.maxHp||i===b.eActive)s.add(i)});return s;
}
function resumeRecording(b){const r=loadReplay(replayId(b));return r&&r.seed===b.seed&&r.turns.length===Math.max(0,b.turn-1)?r:null}
function begin(next,{resume=false}={}){
 run=next;lab=createLabSession();
 if(resume){introduced=inferIntroduced(run);rec=resumeRecording(run)}
 else{saveRun(run);introduced=new Set();rec=startRecording(run)}
 enterBattle({fresh:!resume});
}
function launchDaily(){
 refreshDay();
 const saved=loadRun(dailyKey(today));
 if(saved&&saved.phase!=='battle'){run=saved;rec=null;recordResult(run);showResults();return}
 begin(saved||createRun({mode:'daily',date:today}),{resume:!!saved});
}
function launchPractice({resume,focus=0,assist=true,retryLast=false}){
 const saved=loadRun('practice');
 if(resume&&saved?.phase==='battle'){begin(saved,{resume:true});return}
 const next=retryLast&&saved?retry(saved.lab?saved:{...saved,lab:{v:1,undos:0,retries:0,focus:null}}):startLab({focus});
 if(!assist)delete next.lab;
 begin(next);
}

// ---------------------------------------------------------------- turn flow
const explain=notes=>{$('lab-notes').innerHTML=notes.length?notes.map(n=>`<span>${esc(n.text)}</span>`).join(''):'<span>Reasons appear here after each turn.</span>'};
const usable=i=>{const p=active(run,'p'),s=p.moves[i];return !!s&&(s.pp>0||p.moves.every(x=>x.pp<=0))};
// One press always does something: act now, or queue the next move while a turn is still playing.
function press(action){
 if(view!=='game'||!run||isSheetOpen())return;
 if(!busy){if(action.kind==='party')openParty();else act(action);return}
 if(run.phase!=='battle'||stage.cinematic)return;
 queued=queued&&queued.kind===action.kind&&queued.index===action.index?null:action;
 sfx(queued?'queue':'back');renderPrompt();
}
function flushQueue(ally,foe){
 const q=queued;queued=null;fast=false;applyRate();renderPrompt();
 if(!q||view!=='game'||run.phase!=='battle'||run.pendingSwitch){focusFirstMove();return}
 if(q.kind==='party'){openParty();return}
 if(run.pActive!==ally||run.eActive!==foe){toast('The matchup changed, so your queued move was cancelled');return}
 if(usable(q.index))act(q);
}
function focusFirstMove(){if(isSheetOpen()||matchMedia('(hover:none)').matches)return;if(document.activeElement===document.body)$('moves').querySelector('.move-main:not([disabled])')?.focus({preventScroll:true})}
async function act(action){
 if(busy||view!=='game'||!run||isSheetOpen()||stage.cinematic)return;
 if(run.pendingSwitch&&action.kind!=='switch'){openParty();return}
 const before=clone(run);
 if(isLab(run))remember(lab,run);
 if(!turn(run,action)){if(isLab(run))lab.stack.pop();return}
 const my=++token;busy=true;
 const beats=buildBeats(run.visualEvents||[]),seenFoes=[...introduced];
 for(const b of beats)if(b.type==='switch'&&b.side==='e')introduced.add(b.index);
 run.introduced=[...introduced];saveRun(run);
 if(run.phase!=='battle')recordResult(run);
 if(rec){recordTurn(rec,run,action);if(run.phase!=='battle')finishRecording(rec,run);saveReplay(rec)}
 const cur={p:before.pActive,e:before.eActive};
 const plan=planSequence(beats,{names:names({p:before.player,e:before.foe},cur),reduced:reducedMotion(),seenFoes,advance:b=>{if(b.type==='switch')cur[b.side]=b.index}});
 skipUi(true);renderCommand();
 if(action.kind==='move')$('moves').children[action.index]?.classList.add('is-chosen');
 stage.setDisplay(before,{mode:'battle',snap:false});
 await playCues(plan.cues);
 if(my!==token)return;
 hideIntro();stage.clear();stage.settleTo(run);
 setOutcome(plan.summary||'');announce(run.log.filter(l=>l.turn===before.turn).map(l=>l.text).slice(-4).join(' '));
 if(run.phase!=='battle'){renderHud(run);endBattle();return}
 busy=false;skipUi(false);renderAll();
 if(isLab(run))explain(explainTurn(before,run).slice(0,3));
 if(run.pendingSwitch){queued=null;renderPrompt();setFast(false);openParty()}
 else flushQueue(before.pActive,before.eActive);
}

// ---------------------------------------------------------------- party
function openParty(){
 if(!run||busy)return;const forced=!!run.pendingSwitch;
 dossierSheet(run,{party:true,openIndex:forced?run.player.findIndex((m,i)=>m.hp>0&&i!==run.pActive):run.pActive,mustSwitch:forced,title:forced?`${active(run,'p').name} fainted. Who is next?`:'Party',onSwitch:i=>{forceClose();act({kind:'switch',index:i})}});
}
function openMoveInfo(i){const p=active(run,'p');moveSheet(p.moves[i],p,active(run,'e'),run)}

// ---------------------------------------------------------------- ending and results
const endingState=()=>({survivors:run.player.filter(m=>m.hp>0),fallen:run.player[run.pActive],victor:run.foe.find(m=>m.hp>0)||run.foe[run.eActive]});
async function endBattle(){
 const my=++token,won=run.phase==='won';busy=true;queued=null;setFast(false);
 $('panel-battle').hidden=true;$('panel-results').hidden=true;$('hud').hidden=true;layout();skipUi(true);
 setAmbience(null);setMusicMode(won?'victory':'defeat');playStinger(won?'victory':'defeat');
 await stage.playCinematic(won?'victory':'defeat',{state:endingState(),hold:true});
 if(my!==token)return;
 busy=false;skipUi(false);showResults();
}
function showResults(){
 hideIntro();stage.clear();busy=false;
 const won=run.phase==='won',daily=run.mode==='daily',hasRec=!!rec?.turns?.length||!!loadReplay(replayId(run)),m=run.moment;
 const moment=m?m.kind==='finisher'?`${m.actor} finished it with ${m.move}.`:`${m.target} fell on turn ${m.turn}.`:'';
 const body=$('result-body');body.className='result '+(won?'is-victory':'is-defeat');
 body.innerHTML=`<p class="result-day">${daily?`Daily, ${esc(run.date)}`:'Practice'}</p>
  <h2>${won?'The summit is yours':'The mountain endures'}</h2>
  <p class="lede">${esc(moment)} ${won?"Dawn breaks and Red's last light goes out.":'The wind returns. Another team climbs tomorrow.'}</p>
  <div class="stats"><div><b>${Math.max(0,run.turn-1)}</b><small>Turns</small></div><div><b>${alive(run.player)}/6</b><small>Survivors</small></div><div><b data-count="${battleScore(run)}">${battleScore(run).toLocaleString('en-US')}</b><small>Score</small></div></div>
  <ul class="party-row">${run.player.map(p=>`<li class="${p.hp<=0?'out':''}">${spriteHTML(p).replace(/alt="[^"]*"/,'alt=""')}<span>${esc(p.name)}</span></li>`).join('')}</ul>
  <div class="actions">${won?`<button class="btn btn-primary" data-r="share" type="button">Share result</button><button class="btn btn-glass" data-r="practice" type="button">${icon('flask')}Practice lab</button>`:`<button class="btn btn-primary" data-r="retry" type="button">Rematch in the lab</button><button class="btn btn-glass" data-r="share" type="button">Share result</button>`}
   ${hasRec?`<button class="btn btn-glass" data-r="replay" type="button">${icon('play')}Watch battle</button>`:''}<button class="btn btn-glass" data-r="home" type="button">Back to summit</button></div>
  <p class="note">${daily?`Your official result is locked in. A new team arrives in ${untilReset()}.`:'Practice never affects your daily record.'}</p>`;
 stage.showEnding(won?'victory':'defeat',endingState());
 setView('results');$('bar-title').textContent=won?'Victory':'Defeat';$('panel-results').scrollTop=0;
 setMusicMode(won?'victory':'defeat');setAmbience(null);
 const score=body.querySelector('[data-count]'),total=Number(score.dataset.count);
 if(!reducedMotion()&&total){const t0=performance.now(),tick=now=>{const k=Math.max(0,Math.min(1,(now-t0-250)/900));score.textContent=Math.round(total*(1-Math.pow(1-k,3))).toLocaleString('en-US');if(k<1&&score.isConnected)requestAnimationFrame(tick)};requestAnimationFrame(tick)}
}
$('result-body').addEventListener('click',e=>{
 const b=e.target.closest('[data-r]');if(!b||!run)return;
 const go={home:showHome,practice:openLab,share:openShare,replay:()=>startReplay(rec?.turns?.length?rec:replayId(run)),
  retry:()=>{const {date,seed,lab:l}=run;begin(retry({date,seed,lab:l||{v:1,undos:0,retries:0,focus:null}}))}};
 go[b.dataset.r]?.();
});
function shareText(){
 const marks=run.foe.map(x=>x.hp===0?'■':'□').join('');
 return `DAILY SILVER ${run.mode==='daily'?run.date:'PRACTICE'}\n${run.phase==='won'?'The summit is mine':'The mountain endures'}\nRed: ${marks}\nSurvivors ${alive(run.player)}/6 · Turns ${run.turn-1} · Score ${battleScore(run)}\n#DailySilver`;
}
function saveBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function openShare(){
 const result=run,text=shareText(),name=`daily-silver-${result.mode==='daily'?result.date:'practice'}.png`;
 openSheet('Share result',`<div class="card-frame" id="card-frame" role="img" aria-label="Result card"></div><div class="actions" id="card-actions"></div>`);
 try{
  const canvas=await resultCard(result),blob=await cardBlob(canvas),file=new File([blob],name,{type:'image/png'});
  if(!$('card-frame'))return;
  $('card-frame').append(canvas);
  const canShare=!!navigator.canShare?.({files:[file]});
  $('card-actions').innerHTML=`${canShare?'<button class="btn btn-primary" data-s="share" type="button">Share</button>':''}<button class="btn ${canShare?'btn-glass':'btn-primary'}" data-s="save" type="button">Save image</button><button class="btn btn-glass" data-s="copy" type="button">Copy as text</button>`;
  $('card-actions').onclick=async e=>{
   const s=e.target.closest('[data-s]')?.dataset.s;
   if(s==='save'){saveBlob(blob,name);toast('Result card saved')}
   if(s==='share')navigator.share({files:[file],text}).catch(()=>{});
   if(s==='copy')try{await navigator.clipboard.writeText(text);toast('Result copied')}catch{openSheet('Copy result',`<textarea class="copy-box" readonly data-autofocus>${esc(text)}</textarea>`);$('sheet-body').querySelector('textarea').select()}
  };
 }catch(err){console.error(err);toast('Could not draw the result card')}
}

// ---------------------------------------------------------------- replay viewer
const rp={playing:false,index:0,speed:1,token:0,rec:null};
function startReplay(source){
 const r=typeof source==='string'?loadReplay(source):source;if(!r){toast('No recording for this battle');return}
 forceClose();leaveBattle();
 Object.assign(rp,{index:0,speed:1,rec:r});$('rp-speed').value='1';replayBattle=!!run&&replayId(run)===r.id;
 delete $('plate-foe').dataset.key;delete $('plate-ally').dataset.key;
 stage.setMode('battle');setView('replay');
 const n=r.turns.length,kos=knockoutMarkers(r);
 $('rp-scrub').max=String(n);
 $('rp-marks').innerHTML=kos.map(k=>`<i class="${k.side==='p'?'ally':''}" style="left:${(k.turn+1)/Math.max(1,n)*100}%"></i>`).join('');
 $('rp-kos').innerHTML=kos.map(k=>`<li><button type="button" class="${k.side==='p'?'ally':'foe'}" data-ko="${k.turn}">Turn ${r.turns[k.turn].n}: ${esc(k.name)}</button></li>`).join('');
 $('bar-title').textContent=`Replay, ${r.mode==='daily'?r.date:'practice'}${r.truncated?' (shortened)':''}`;
 setMusicMode('battle');seekReplay(0);playReplay();
}
function markReplay(){const n=rp.rec.turns.length;$('rp-scrub').value=String(rp.index);$('rp-scrub').style.setProperty('--fill',rp.index/Math.max(1,n)*100+'%');$('rp-status').textContent=`Turn ${rp.index}/${n}`}
function setPlaying(on){rp.playing=on;$('rp-play').innerHTML=icon(on?'pause':'play');$('rp-play').setAttribute('aria-label',on?'Pause':'Play')}
function seekReplay(i){
 director.cancel();rp.token++;setPlaying(false);hideIntro();$('popups').textContent='';
 const r=rp.rec;rp.index=Math.max(0,Math.min(r.turns.length,i));
 stage.clear();stage.setDisplay(stateAt(r,rp.index),{mode:'battle',snap:true});renderHud(stage.display);markReplay();
 setOutcome(rp.index?`After turn ${r.turns[rp.index-1].n}`:'Start of the battle');
}
async function playReplayTurn(){
 const r=rp.rec,i=rp.index,my=rp.token,prev=stateAt(r,i),cur={p:prev.pActive,e:prev.eActive};
 const seen=new Set([r.eActive]);for(const t of r.turns.slice(0,i))seen.add(t.ea);
 const plan=planSequence(buildBeats(r.turns[i].ev),{names:names({p:r.player,e:r.foe},cur),reduced:reducedMotion(),seenFoes:[...seen],advance:b=>{if(b.type==='switch')cur[b.side]=b.index}});
 stage.setDisplay(prev,{mode:'battle',snap:false});
 await playCues(plan.cues);
 if(my!==rp.token)return false;
 rp.index=i+1;stage.clear();stage.setDisplay(stateAt(r,rp.index),{mode:'battle',snap:false});renderHud(stage.display);markReplay();return true;
}
async function playReplay({single=false}={}){
 if(rp.playing)return;if(rp.index>=rp.rec.turns.length)seekReplay(0);
 setPlaying(true);const my=rp.token;
 while(my===rp.token&&rp.index<rp.rec.turns.length){
  if(!await playReplayTurn()||single)break;
  await new Promise(r=>setTimeout(r,220/rate()));
 }
 if(my===rp.token)setPlaying(false);
}
const koStops=()=>knockoutMarkers(rp.rec).map(k=>k.turn);
$('rp-play').addEventListener('click',()=>rp.playing?seekReplay(rp.index):playReplay());
$('rp-scrub').addEventListener('input',e=>seekReplay(Number(e.target.value)));
$('rp-speed').addEventListener('change',e=>{rp.speed=Number(e.target.value);applyRate()});
$('rp-prev').addEventListener('click',()=>seekReplay(koStops().filter(t=>t<rp.index).pop()??0));
$('rp-next').addEventListener('click',()=>seekReplay(koStops().find(t=>t>rp.index)??rp.rec.turns.length));
$('rp-decisive').addEventListener('click',()=>{seekReplay(decisiveTurnIndex(rp.rec));playReplay({single:true})});
$('rp-kos').addEventListener('click',e=>{const b=e.target.closest('[data-ko]');if(b){seekReplay(Number(b.dataset.ko));playReplay({single:true})}});
$('rp-exit').addEventListener('click',()=>{
 leaveBattle();
 if(!replayBattle||!run)showHome();else if(run.phase!=='battle')showResults();else enterBattle({fresh:false});
});
$('rp-download').addEventListener('click',()=>saveBlob(new Blob([JSON.stringify({app:'daily-silver',replayVersion:2,replay:rp.rec},null,1)],{type:'application/json'}),`daily-silver-replay-${rp.rec.mode==='daily'?rp.rec.date:'practice'}.json`));

// ---------------------------------------------------------------- journal
function journalSheet(){
 if(!run)return;
 const groups=new Map();for(const e of run.log.slice(-80)){const t=Number.isInteger(e.turn)?e.turn:0;groups.set(t,[...(groups.get(t)||[]),e])}
 if(busy)groups.delete(run.turn-1);
 const has=!!rec?.turns.length||!!loadReplay(replayId(run));
 openSheet('Journal',`${has&&!busy?`<div class="actions"><button class="chip-btn" data-j="replay" type="button">${icon('play')}Watch from the start</button></div>`:''}
  ${[...groups].reverse().map(([t,es])=>`<h3>Turn ${t}</h3><ul class="recap">${es.map(e=>`<li>${esc(e.text)}</li>`).join('')}</ul>`).join('')}`);
 $('sheet-body').onclick=e=>{if(e.target.closest('[data-j]'))startReplay(rec?.turns.length?rec:replayId(run))};
}

// ---------------------------------------------------------------- lab
function openLab(){
 const practice=loadRun('practice');
 labSheet({practice,foeNames:(preview||createRun({mode:'daily',date:today})).foe.map(m=>m.name)});
 $('sheet-body').onclick=e=>{
  const a=e.target.closest('[data-act]')?.dataset.act;if(!a)return;
  const focus=Number($('lab-focus').dataset.value||0),assist=$('lab-assist').checked;
  forceClose();launchPractice({resume:a==='lab-resume',retryLast:a==='lab-retry-last',focus,assist});
 };
}
function labReset(message){
 stage.clear();stage.setDisplay(run,{mode:'battle',snap:true});setOutcome(message);explain([]);renderAll();
 if(run.pendingSwitch)openParty();
}
$('lab-undo').addEventListener('click',()=>{
 if(busy||!run)return;const prev=undo(lab,run);if(!prev)return;
 run=prev;saveRun(run);if(rec)rec.turns.splice(Math.max(0,run.turn-1));introduced=inferIntroduced(run);labReset('Undone. The same choice gives the same outcome.');
});
$('lab-retry').addEventListener('click',()=>{
 if(busy||!run)return;run=retry(run);introduced=new Set([run.eActive]);run.introduced=[...introduced];saveRun(run);rec=startRecording(run);lab=createLabSession();labReset('Back to turn 1 with the same team and seed.');
});
$('lab-compare').addEventListener('click',()=>{
 if(busy||!run)return;const options=active(run,'p').moves.map((s,i)=>({s,i})).filter(({s})=>s.pp>0);
 compareSheet(compare(run,options.map(({i})=>({kind:'move',index:i}))),options.map(({s})=>s.name));
});

// ---------------------------------------------------------------- data import and export
function exportSave(){
 const entries={};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(!key?.startsWith(APP_ID+':'))continue;const name=key.slice(APP_ID.length+1),v=store.get(name);if(v!==null)entries[name]=v}
 saveBlob(new Blob([JSON.stringify({app:'daily-silver',exportVersion:2,exportedAt:new Date().toISOString(),entries})],{type:'application/json'}),`daily-silver-backup-${today}.json`);toast('Backup exported');
}
const picker=document.createElement('input');picker.type='file';picker.accept='.json,application/json';picker.hidden=true;document.body.append(picker);
picker.addEventListener('change',async()=>{
 const file=picker.files?.[0];picker.value='';if(!file)return;
 try{
  if(file.size>2_500_000)throw Error('The file is larger than 2.5 MB.');
  const values=validateBackup(await file.text());
  if(!await ask('Restore this backup?',`${Object.keys(values).length} entries will be restored. Anything saved here under the same names is replaced.`,'Restore'))return;
  for(const [k,v] of Object.entries(values))store.set(k,v);
  if(Object.hasOwn(values,'volume'))setMasterVolume(values.volume);if(Object.hasOwn(values,'music-level'))setMusicLevel(values['music-level']);if(Object.hasOwn(values,'effects-level'))setEffectsLevel(values['effects-level']);
  if(Object.hasOwn(values,'sound-enabled'))setSound(values['sound-enabled']);
  applySettings(stage);syncSoundButton();forceClose();showHome();toast('Backup restored');
 }catch(err){ask('Backup not restored',err.message,'OK','')}
});

// ---------------------------------------------------------------- sheets wiring
function openSettings(){
 settingsSheet();const body=$('sheet-body');
 body.querySelectorAll('input[type=range]').forEach(fillRange);
 body.onchange=e=>{
  const t=e.target;
  if(t.name==='motion')settings.motion=t.value;
  if(t.name==='intensity')settings.intensity=t.value;
  if(t.name==='speed')settings.speed=Number(t.value);
  if(t.id==='s-sound'){setSound(t.checked);syncSoundButton()}
  if(t.id==='s-contrast')settings.contrast=t.checked;
  if(t.type==='range')sfx('select');
  applySettings(stage);applyRate();
 };
 body.oninput=e=>{
  const t=e.target,set={'s-volume':setMasterVolume,'s-music':setMusicLevel,'s-fx':setEffectsLevel}[t.id];
  if(set){set(Number(t.value)/100);$(t.id.replace('s-','o-')).textContent=t.value+'%';fillRange(t)}
 };
 body.onclick=sheetAction;
}
const fillRange=t=>t.style.setProperty('--fill',(t.value-t.min)/(t.max-t.min)*100+'%');
async function sheetAction(e){
 const b=e.target.closest('[data-act]');if(!b)return;const {act:a,date,id}=b.dataset;
 if(a==='export')exportSave();
 else if(a==='import')picker.click();
 else if(a==='archive')openArchive();
 else if(a==='result'){const saved=loadRun(dailyKey(date));if(saved){forceClose();leaveBattle();run=saved;rec=null;showResults()}}
 else if(a==='replay'){run=null;startReplay(id)}
 else if(a==='archive-play'){
  if(loadRun('practice')?.phase==='battle'&&!await ask('Replace your saved practice?','Starting this day replaces the practice battle you have in progress.','Replace'))return;
  forceClose();leaveBattle();
  const next=createRun({mode:'practice',date,seed:dailySeed(date)});next.lab={v:1,undos:0,retries:0,focus:null};begin(next);
 }
}
function openArchive(){const handle=archiveSheet({today});$('sheet-body').onclick=e=>{if(!handle(e))sheetAction(e)}}
function syncSoundButton(){const on=isSoundOn(),b=$('sound-button');b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',on?'Sound on':'Sound off');b.innerHTML=icon(on?'sound':'mute')}

$('settings-button').addEventListener('click',openSettings);
$('help-button').addEventListener('click',helpSheet);
$('archive-button').addEventListener('click',openArchive);
$('journal-button').addEventListener('click',journalSheet);
$('sound-button').addEventListener('click',()=>{if(isSoundOn()&&!isSoundReady())resumeSound();else setSound(!isSoundOn());syncSoundButton();sfx('select')});
$('brand').addEventListener('click',()=>{if(view==='home')return;const mid=view==='game'&&run?.phase==='battle';showHome();if(mid)toast('Your battle is saved')});
$('daily-button').addEventListener('click',launchDaily);
$('practice-button').addEventListener('click',openLab);
$('skip-fab').addEventListener('click',skip);
$('party-button').addEventListener('click',()=>press({kind:'party'}));

// Home: the allies on the snow and the strip below are the same control.
$('team-list').addEventListener('click',e=>{const b=e.target.closest('.team-mon');if(b)inspect(Number(b.dataset.i))});
for(const ev of ['pointerover','focusin'])$('team-list').addEventListener(ev,e=>{const b=e.target.closest('.team-mon');if(b&&Number(b.dataset.i)!==focusIndex)setFocus(Number(b.dataset.i))});
const canvas=$('stage-canvas');
canvas.addEventListener('pointermove',e=>{if(view!=='home')return;const i=stage.pick(e.clientX,e.clientY);canvas.style.cursor=i>=0?'pointer':'';if(i>=0&&i!==focusIndex)setFocus(i)});
canvas.addEventListener('click',e=>{if(view!=='home')return;const i=stage.pick(e.clientX,e.clientY);if(i>=0)inspect(i)});
canvas.addEventListener('pointerdown',()=>{if(busy||rp.playing)setFast(true)});
for(const ev of ['pointerup','pointercancel','blur'])addEventListener(ev,()=>setFast(false));
canvas.addEventListener('contextmenu',e=>e.preventDefault());

$('moves').addEventListener('click',e=>{
 const info=e.target.closest('[data-info]');if(info){openMoveInfo(Number(info.dataset.info));return}
 const mv=e.target.closest('[data-move]');if(mv)press({kind:'move',index:Number(mv.dataset.move)});
});
if(matchMedia('(hover:hover)').matches){
 $('moves').addEventListener('pointermove',e=>{
  const card=e.target.closest('.move');if(!card||reducedMotion())return;
  const r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  card.style.setProperty('--ry',`${(x-.5)*11}deg`);card.style.setProperty('--rx',`${(.5-y)*9}deg`);card.style.setProperty('--px',x*100+'%');card.style.setProperty('--py',y*100+'%');
 });
 $('moves').addEventListener('pointerout',e=>{const card=e.target.closest('.move');if(card&&!card.contains(e.relatedTarget)){card.style.setProperty('--rx','0deg');card.style.setProperty('--ry','0deg')}});
 document.addEventListener('pointerover',e=>{const b=e.target.closest?.('button:not(:disabled)');if(b&&!b.contains(e.relatedTarget))sfx('hover')});
}
document.addEventListener('pointerdown',e=>{const b=e.target.closest?.('button:not(:disabled),label');if(b)sfx(b.id==='sheet-close'||b.id==='ask-no'?'back':b.matches('.btn-primary,.quick-send,.move-main')?'confirm':'select')},true);

document.addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||isSheetOpen()||$('ask').open||e.target.closest?.('input,textarea,select'))return;
 const playing=busy||view==='replay'&&rp.playing;
 if(playing&&e.key===' '&&view==='game'){e.preventDefault();setFast(true);return}
 if(busy&&e.key==='Escape'){e.preventDefault();skip();return}
 if(view==='replay'&&e.key===' '&&!e.target.closest('button')){e.preventDefault();$('rp-play').click();return}
 if(view!=='game'||e.repeat)return;
 const slot=/^Digit([1-4])$/.exec(e.code)||/^([1-4])$/.exec(e.key);
 if(slot){const i=slot[1]-1;e.preventDefault();if(e.shiftKey)openMoveInfo(i);else if(usable(i)){sfx('confirm');press({kind:'move',index:i})}}
 else if(e.key.toLowerCase()==='p'){e.preventDefault();press({kind:'party'})}
 else if(e.key.toLowerCase()==='j'){e.preventDefault();journalSheet()}
});
document.addEventListener('keyup',e=>{if(e.key===' '&&fast){e.preventDefault();setFast(false)}},true);

document.addEventListener('visibilitychange',()=>{setFast(false);if(!document.hidden)refreshDay()});
addEventListener('focus',refreshDay);setInterval(refreshDay,30000);
// A second tab playing the same battle wins; this one steps back instead of overwriting it.
addEventListener('storage',e=>{
 if(!run||run.phase!=='battle'||e.key!==`${APP_ID}:${run.mode==='daily'?dailyKey(run.date):'practice'}`)return;
 forceClose();showHome();toast('This battle continued in another tab',4000);
});

// ---------------------------------------------------------------- boot
async function boot(){
 installSpriteImageFallback();initSheet();syncSoundButton();showHome();
 const splash=$('boot'),fronts=preview.player.map(m=>getSpriteImage(m,false).promise),total=CRITICAL.length+fronts.length+1;let n=0;
 const step=()=>splash.style.setProperty('--p',Math.max(.06,++n/total));
 fronts.forEach(p=>p.then(step));
 const font=Promise.race([document.fonts.load('700 16px Saira').catch(()=>{}),new Promise(r=>setTimeout(r,2500))]).then(step);
 await Promise.all([preload(CRITICAL,12000,step),Promise.race([Promise.all(fronts),new Promise(r=>setTimeout(r,8000))]),font]);
 layout(true);requestAnimationFrame(()=>requestAnimationFrame(()=>{splash.classList.add('done');document.documentElement.dataset.ready='1';setTimeout(()=>splash.remove(),600)}));
 await preload(DEFERRED,30000);
 const idle=globalThis.requestIdleCallback||(f=>setTimeout(f,60));
 idle(()=>stage.prime(DEFERRED.map(img)));
 for(const mon of [...preview.player.map(m=>[m,true]),...preview.foe.map(m=>[m,false])]){const s=getSpriteImage(...mon);if(await s.promise)idle(()=>stage.primeSprite(s.renderSource||s.image))}
}
boot();
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./service-worker.js').then(reg=>{reg.addEventListener('updatefound',()=>{reg.installing?.addEventListener('statechange',function(){if(this.state==='installed'&&navigator.serviceWorker.controller)toast('A new version is ready. Reload to use it.',6000)})})}).catch(()=>{});
// QA hook (only with ?qa in the URL): lets automated review drive effects directly.
if(new URLSearchParams(location.search).has('qa'))window.__qa={stage,hooks,director,createRun,startLab,buildBeats,planSequence,setView,renderHud,skip,showResults,setRun:r=>{run=r},state:()=>({run,view,busy,queued,fast})};
