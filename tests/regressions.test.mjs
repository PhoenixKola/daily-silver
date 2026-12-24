import test from 'node:test';
import assert from 'node:assert/strict';
import {createRun,turn,specimen} from '../src/engine.js';
import {buildBeats,compactEvent} from '../src/pres/beats.js';
import {planSequence} from '../src/pres/plan.js';
import {validateBackup} from '../src/backup.js';

const practice=seed=>createRun({mode:'practice',seed,date:'2026-12-01'});
const slot=name=>({name,pp:10,maxPp:10});

test('no move is ever aimed at a target that already fainted this turn',()=>{
 for(let seed=1;seed<=400;seed++){
  const b=practice(seed);
  for(let i=0;i<200&&b.phase==='battle';i++){
   const act=b.pendingSwitch||i%11===7?{kind:'switch',index:b.player.findIndex((m,k)=>m.hp>0&&k!==b.pActive)}:{kind:'move',index:(seed+i)%4};
   if(!turn(b,act))continue;
   const hp={p:1,e:1};
   for(const ev of b.visualEvents){
    if(ev.kind==='damage')hp[ev.side]=ev.hp;
    if(ev.kind==='switch')hp[ev.side]=1;
    if(ev.kind==='move')assert.ok(hp[ev.targetSide]>0,`seed ${seed} turn ${b.turn}: ${ev.move} hit a fainted target`);
   }
  }
 }
});

test('Explosion ends the exchange when the user goes down first',()=>{
 const b=practice(5);b.player[0]=specimen('Golem',81);b.player[0].stats.spe=999;b.player[0].moves[0]=slot('Explosion');b.foe[0].hp=b.foe[0].maxHp=5000;
 turn(b,{kind:'move',index:0});
 assert.equal(b.player[0].hp,0);
 assert.equal(b.visualEvents.some(e=>e.kind==='move'&&e.side==='e'),false);
 assert.equal(b.pendingSwitch,true);
});

test('Pain Split reports the new HP of both battlers',()=>{
 const b=practice(9);b.player[0].stats.spe=999;b.player[0].hp=20;b.player[0].moves[0]=slot('Pain Split');
 const foeBefore=b.foe[0].hp;turn(b,{kind:'move',index:0});
 const shares=b.visualEvents.filter(e=>e.kind==='share');
 assert.deepEqual(shares.map(e=>e.side),['p','e']);
 assert.ok(shares[0].amount>0);assert.ok(shares[1].amount<0);assert.equal(shares[1].hp,foeBefore+shares[1].amount);
 assert.equal(compactEvent(shares[1]).hp,shares[1].hp);
 const plan=planSequence(buildBeats(b.visualEvents),{names:()=>'MON'});
 assert.ok(plan.cues.some(c=>c.kind==='hp'&&c.side==='e'&&c.hp===shares[1].hp));
});

test('a trapped ally cannot be recalled, and the rule is exposed to the interface',()=>{
 const b=practice(4);b.player[0].trapped=true;
 assert.equal(turn(b,{kind:'switch',index:1}),false);assert.equal(b.turn,1);
});

test('the turn summary names the result, not only the move',()=>{
 const plan=planSequence(buildBeats([
  {kind:'move',side:'p',index:0,move:'Rock Slide',type:'Rock',power:75,offensive:true,outcome:'hit',targetSide:'e',effectiveness:2},
  {kind:'damage',side:'e',index:0,hp:0,amount:88,cause:'move'},{kind:'faint',side:'e',index:0,name:'Charizard'}
 ]),{names:s=>s==='p'?'Tyranitar':'Charizard'});
 assert.match(plan.summary,/Rock Slide/);assert.match(plan.summary,/88/);assert.match(plan.summary,/Charizard fainted/);
});

test('master volume is stored in the namespace that backups export, and old values migrate',async()=>{
 const saved=new Map([['daily-silver:volume','0.3']]);
 globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
 const audio=await import('../src/sound.js?volume-test');
 assert.equal(audio.getMasterVolume(),.3);
 audio.setMasterVolume(.7);assert.equal(saved.get('daily-silver-v1:volume'),'0.7');
 assert.deepEqual(validateBackup(JSON.stringify({app:'daily-silver',exportVersion:2,entries:{volume:.7}})),{volume:.7});
});

test('fast-forward changes speed mid-sequence without skipping or repeating cues',async()=>{
 const {createDirector}=await import('../src/pres/director.js');
 let time=0,id=0;const pending=new Map();
 const timers={now:()=>time,set:(fn,ms)=>{pending.set(++id,{at:time+ms,fn});return id},clear:k=>pending.delete(k)};
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve()};
 const advance=async ms=>{await flush();const end=time+ms;for(;;){const n=[...pending].sort((a,b)=>a[1].at-b[1].at)[0];if(!n||n[1].at>end)break;pending.delete(n[0]);time=n[1].at;n[1].fn();await flush()}time=end;await flush()};
 const d=createDirector(timers),log=[];
 const done=d.play([{t:0,kind:'a'},{t:1000,kind:'b'},{t:2000,kind:'c'}],{a:()=>log.push('a'),b:()=>log.push('b@'+Math.round(time)),c:()=>log.push('c@'+Math.round(time))});
 await advance(500);d.setRate(5);await advance(400);
 assert.deepEqual(log,['a','b@600','c@800']);assert.equal((await done).completed,true);
});
