// The battlefield: displayed battle state, sprite poses, camera, light and effects, plus the
// director's cue handlers. Presentation only: it reads a battle snapshot and never mutates the
// real run or consumes battle RNG. The renderer draws whatever one frame describes.
import {getSpriteImage} from '../sprites.js';
import {hash} from '../engine.js';
import {environment,stageForFallen} from './atmosphere.js';
import {SHAPES,img,preload} from './assets.js';
import {POS,FEET,setFormation,spawnImpact,addShock,addMotes,addTravel,addEffect,drawEffects,drawParticles,clearEffects,busy as fxBusy,burst,spawn,seeded,rgbOf,TYPE_COLORS} from './fx.js';
import {drawCondition,drawField,conditionsOf,fieldOf,tintFor,idleSuppressed,slump} from './conditions.js';
import {isMelee} from './families.js';
import {cinematic,cinemaDuration} from './cinema.js';
import {createRenderer,FX_RECT} from './renderer.js';

const clamp01=x=>Math.max(0,Math.min(1,x));
const ease=t=>t*t*(3-2*t);
const dirOf=side=>side==='p'?1:-1;
const SCALE={p:4.6,e:3.1};
const PLATE={x0:-250,x1:930};
const HOME_SPOTS=[{x:356,y:398,s:3},{x:536,y:412,s:3},{x:716,y:396,s:3},{x:276,y:292,s:2.1},{x:446,y:284,s:2.1},{x:624,y:288,s:2.1}];
const HOME_TALL=[{x:238,y:400,s:2.7},{x:380,y:414,s:2.7},{x:522,y:400,s:2.7},{x:200,y:292,s:2},{x:336,y:284,s:2},{x:470,y:288,s:2}];
const FOCUS={
 battle:{wide:[66,-74,716,376],tall:[118,20,606,408]},
 home:{wide:[150,-120,850,436],tall:[128,20,632,436]},
 ending:{wide:[200,-60,830,388],tall:[120,20,640,392]}
};

export function createStage(canvas,hooks={}){
 const renderer=createRenderer(canvas,{force2d:hooks.force2d});
 const layer=document.createElement('canvas');layer.width=FX_RECT.w;layer.height=FX_RECT.h;const ctx=layer.getContext('2d');ctx.imageSmoothingEnabled=false;
 const S={
  mode:'home',run:null,display:null,focus:0,focusAt:-9999,blend:0,target:0,time:0,last:0,frozenUntil:0,rate:1,
  settings:{reduced:false,intensity:1},hidden:{p:false,e:false},anims:{p:[],e:[]},lights:[],
  shake:null,push:null,dim:null,flash:null,sky:null,aberration:null,
  cinema:null,ending:null,raf:0,running:true,rand:seeded(hash('stage')),fxDrawn:false,
  size:{w:0,h:0},safe:null,tall:false,view:null,viewTarget:null,scale:1,slow:0,fast:0
 };
 const reduced=()=>S.settings.reduced;
 const intensity=()=>S.settings.intensity;

 function setStageTarget(n,snap=false){S.target=n;if(snap)S.blend=n}
 function setDisplay(run,{mode,snap=true}={}){
  S.ending=null;
  S.run=run;S.display=run?structuredClone({player:run.player,foe:run.foe,pActive:run.pActive,eActive:run.eActive,screens:run.screens,spikes:run.spikes}):null;
  S.hidden.p=false;S.hidden.e=false;S.anims.p.length=0;S.anims.e.length=0;
  if(mode)setMode(mode);
  setStageTarget(run?stageForFallen(run.foe.filter(m=>m.hp<=0).length):0,snap);
  clearEffects();
 }
 function setMode(m){S.cinema=null;S.ending=null;if(S.mode!==m){S.mode=m;retarget()}}
 const mon=(side,index)=>{const d=S.display;if(!d)return null;return side==='p'?d.player[index??d.pActive]:d.foe[index??d.eActive]};
 const names=(side,index)=>mon(side,index)?.name||'';

 // ---- layout: fit the action into the part of the screen the interface leaves free ----
 function layout(size,safe,{snap=false}={}){
  S.size=size;S.safe=safe;S.tall=size.w<size.h;S.side=!!safe.side;setFormation(S.side?'side':S.tall?'tall':'wide');retarget(snap||!S.view);
 }
 function retarget(snap=false){
  if(!S.safe||!S.size.w)return;
  const key=S.cinema||S.ending?((S.cinema||S.ending).name==='opening'||(S.cinema||S.ending).name==='short'?'battle':'ending'):S.mode==='home'?'home':'battle';
  const [x0,y0,x1,y1]=S.side&&key==='battle'?[156,70,560,390]:FOCUS[key][S.tall?'tall':'wide'],{safe,size}=S;
  const s=Math.max(Math.min(safe.w/(x1-x0),safe.h/(y1-y0),3.4),size.w/(PLATE.x1-PLATE.x0),key==='battle'?(size.w-safe.x-safe.w/2)/(PLATE.x1-(x0+x1)/2):0);
  S.viewTarget={x:(x0+x1)/2-(safe.x+safe.w/2)/s,y:(y1-y0)*s>safe.h?y1-(safe.y+safe.h)/s:(y0+y1)/2-(safe.y+safe.h*.53)/s,u:1/s};
  S.viewTarget.x=Math.max(PLATE.x0,Math.min(PLATE.x1-size.w/s,S.viewTarget.x));
  if(snap||reduced())S.view={...S.viewTarget};
 }

 // ---- anims ----
 function addAnim(side,a){S.anims[side].push({t0:S.time,...a})}
 function clearAnims(side){S.anims[side].length=0}
 function poseOf(side,now){
  const P={dx:0,dy:0,sy:0,flash:0,alpha:1,dissolve:0,white:0,scale:1,jitter:0};
  const dir=dirOf(side),list=S.anims[side],other=side==='p'?'e':'p';
  const dist=Math.abs(POS[other].x-POS[side].x),rise=(FEET[other].y-FEET[side].y);
  for(let i=list.length-1;i>=0;i--){
   const a=list[i],age=now-a.t0,p=a.dur?age/a.dur:1;
   if(p>=1&&!a.hold){list.splice(i,1);continue}
   const q=clamp01(p);
   switch(a.kind){
    case 'brace':{const lean=ease(clamp01(age/a.A)),rel=clamp01((age-a.A-a.F*.4)/(a.dur-a.A-a.F*.4));P.dx+=-dir*11*lean*(1-rel);P.sy-=9*lean*(1-rel);break}
    case 'lunge':{
     const back=ease(clamp01(age/a.A)),dash=Math.pow(clamp01((age-a.A)/a.F),1.6),ret=ease(clamp01((age-a.A-a.F)/a.R)),k=dash*(1-ret);
     P.dx+=(-dir*20*back*(1-dash))+dir*(dist-112)*k;P.dy+=rise*.62*k-Math.sin(Math.PI*k)*14;P.sy-=8*back*(1-dash);break}
    case 'slam':{
     const crouch=ease(clamp01(age/(a.A*.5))),up=clamp01((age-a.A*.5)/(a.A*.5)),fall=Math.pow(clamp01((age-a.A)/a.F),2),land=clamp01((age-a.A-a.F)/a.R),go=ease(clamp01((age-a.A*.5)/(a.A*.5+a.F)))*(1-ease(land));
     P.dy+=-104*Math.sin(Math.PI*.5*up)*(1-fall)+rise*.7*go;P.dx+=dir*(dist-104)*go;
     P.sy-=(16*crouch*(1-up))+(18*Math.sin(Math.PI*land)*(age>a.A+a.F?1:0));break}
    case 'recoil':{const k=Math.pow(1-q,2.4);P.dx+=-dir*a.mag*k;P.flash=Math.max(P.flash,age<a.flashMs?.95:0);P.sy-=9*Math.sin(Math.PI*Math.min(1,q*2))*(a.mag/14);P.jitter=Math.max(P.jitter,k*a.mag*.16);break}
    case 'dodge':{const k=Math.sin(Math.PI*q);P.dx+=-dir*34*k;P.dy+=-16*k;break}
    case 'shrug':P.dy+=-Math.sin(Math.PI*q)*7;break;
    case 'jitter':P.jitter=Math.max(P.jitter,(1-q)*a.amp);break;
    case 'faint':P.dissolve=Math.max(P.dissolve,ease(clamp01((q-.18)/.82)));P.dy+=ease(q)*30;P.sy-=16*ease(q);P.white=Math.max(P.white,Math.sin(Math.PI*Math.min(1,q*3.2))*.85);break;
    case 'out':P.white=1;P.scale*=1-ease(q)*.9;P.dy-=ease(q)*46;P.alpha=Math.min(P.alpha,1-Math.pow(q,3));break;
    case 'in':{
     const drop=Math.pow(clamp01(q/.55),2),land=clamp01((q-.55)/.45);
     P.dy+=-(1-drop)*92;P.white=Math.max(P.white,1-clamp01((q-.3)/.4));P.alpha=Math.min(P.alpha,clamp01(q*5));P.sy-=20*Math.sin(Math.PI*land)*Math.pow(1-land,.7)*(q>.55?1:0);break}
    case 'pulse':P.flash=Math.max(P.flash,Math.sin(Math.PI*q)*.6);break;
    case 'buffpop':P.dy+=-Math.sin(Math.PI*q)*12;P.sy+=8*Math.sin(Math.PI*q);break;
    case 'step':P.dy+=-Math.abs(Math.sin(Math.PI*q))*22*(1-q*.3);P.sy-=8*Math.sin(Math.PI*clamp01((q-.7)/.3));break;
    default:break;
   }
  }
  return P;
 }

 // ---- cast ----
 const NONE={dx:0,dy:0,sy:0,flash:0,alpha:1,dissolve:0,white:0,scale:1,jitter:0};
 function monSprite(m,back,{x,foot,scale,pose=NONE,idle,alpha=1,white=0,dissolve=0,dy=0,snowLine}={}){
  const st=getSpriteImage(m,back);if(!st.loaded)return null;
  const image=st.renderSource||st.image,iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height,still=reduced()||idleSuppressed(m);
  const t=S.time*.0022+(idle??hash(m.id||m.name)%50),breath=still?0:Math.sin(t)*.013;
  const w=iw*scale*pose.scale*(1-breath*.6),h=Math.max(4,(ih*scale+pose.sy)*pose.scale*(1+breath));
  const jx=pose.jitter?(S.rand()-.5)*2*pose.jitter:0,cx=x+pose.dx+jx,bottom=foot+pose.dy+dy+slump(m)+(back?7:3);
  const tint=tintFor(m);
  return {image,x:cx-w/2,y:bottom-h,w,h,footY:foot,white:Math.min(1,Math.max(white,pose.white,pose.flash)),alpha:alpha*pose.alpha*(m.status==='slp'?.92:1),
   dissolve:Math.max(dissolve,pose.dissolve),shadow:alpha*pose.alpha*(1-Math.max(dissolve,pose.dissolve)),tint:tint?[...rgbOf(tint.color),tint.alpha]:null,snowLine:snowLine??(back?2.4:1),clipY:pose.dy>0?foot+9:undefined};
 }
 function figure(name,{x,foot,h,alpha=1,gain}){const image=img(name);if(!image)return null;const w=h*image.width/image.height,sway=reduced()?0:Math.sin(S.time*.0014)*.8;return {image,x:x-w/2+sway*.4,y:foot-h,w,h:h+sway,footY:foot,alpha,shadow:alpha*.8,unlit:true,gain}}
 const cast={mon:monSprite,figure};
 const rivalAt=(alpha,E)=>alpha>.01?figure('rival',{x:S.tall?598:704,foot:S.tall?214:226,h:S.tall?84:104,alpha,gain:E.uAmb.map((v,i)=>v*.62+E.uKey[i]*.5)}):null;

 function battleSprites(now){
  const d=S.display,out=[];if(!d)return out;
  for(const side of ['e','p']){
   if(S.hidden[side])continue;const m=mon(side);if(!m)continue;
   if(m.hp<=0&&!S.anims[side].some(a=>a.kind==='faint'))continue;
   const s=monSprite(m,side==='p',{x:FEET[side].x,foot:FEET[side].y,scale:SCALE[side]*(S.side?.74:1),pose:poseOf(side,now)});
   if(s){s.side=side;s.mon=m;out.push(s)}
  }
  return out;
 }
 function homeSprites(now){
  const team=S.run?.player||[],spots=S.tall?HOME_TALL:HOME_SPOTS;
  return team.map((m,i)=>{
   const c=spots[i],on=i===S.focus,q=clamp01((now-S.focusAt)/420),hop=on&&!reduced()?-Math.abs(Math.sin(Math.PI*q))*26*(1-q):0;
   return monSprite(m,false,{x:c.x,foot:c.y,scale:c.s*(on?1.08:1),dy:hop});
  });
 }

 // ---- light helpers ----
 function addLight(o){S.lights.push({t0:S.time,...o});if(S.lights.length>14)S.lights.shift()}
 const typeLight=type=>rgbOf(TYPE_COLORS[type]||'#fff4c6').map(v=>Math.pow(v,2.1));
 function lightsAt(now){
  const out=[];
  for(let i=S.lights.length-1;i>=0;i--){
   const l=S.lights[i],p=(now-l.t0)/l.dur;if(p>=1){S.lights.splice(i,1);continue}if(p<0)continue;
   const u=ease(p),env=l.swell?Math.sin(Math.PI*Math.min(1,p*1.1)):Math.pow(1-p,1.5);
   out.push({x:l.to?l.x+(l.to.x-l.x)*u:l.x,y:l.to?l.y+(l.to.y-l.y)*u:l.y,r:l.r,c:l.c,a:l.a*env*(l.flicker&&!reduced()?.72+.28*Math.sin(now*.06):1)*(.4+.6*intensity())});
  }
  if(S.mode==='home'&&!S.cinema&&!S.ending){const c=(S.tall?HOME_TALL:HOME_SPOTS)[S.focus],m=S.run?.player?.[S.focus];if(m)out.push({x:c.x,y:c.y-60,r:105,c:typeLight(m.types[0]),a:.55})}
  const d=S.display;
  if(d&&S.mode==='battle'&&!S.cinema&&!S.ending)for(const side of ['p','e'])if(mon(side)?.status==='brn')out.push({x:POS[side].x,y:POS[side].y+30,r:70,c:[1,.45,.2],a:.35+(reduced()?0:.1*Math.sin(now*.02))});
  return out.slice(0,8);
 }
 const pulse=(o,now)=>{if(!o)return 0;const p=(now-o.t0)/o.dur;return p>=1||p<0?0:(o.swell?Math.sin(Math.PI*p):1-p)*o.amp};

 // ---- frame ----
 function drawFx(now,sprites){
  const d=S.display,show=d&&S.mode==='battle'&&!S.cinema&&!S.ending;
  const fields=show?['p','e'].map(k=>[k,fieldOf(d,k)]).filter(([,f])=>f.reflect>0||f.lightScreen>0||f.spikes>0):[];
  const cond=show?sprites.filter(s=>s.mon&&s.mon.hp>0&&s.alpha>.5&&conditionsOf(s.mon).length):[];
  if(!fields.length&&!cond.length&&!fxBusy(now)){if(!S.fxDrawn)return false;S.fxDrawn=false;return false}
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,layer.width,layer.height);ctx.setTransform(1,0,0,1,-FX_RECT.x,-FX_RECT.y);
  for(const [side,f] of fields)drawField(ctx,side,f,now,{reduced:reduced(),intensity:intensity()});
  for(const s of cond)drawCondition(ctx,s.side,s.mon,now,{reduced:reduced(),intensity:intensity(),spriteH:s.h});
  drawParticles(ctx,now);drawEffects(ctx,now,intensity());
  S.fxDrawn=true;return true;
 }
 function renderFrame(ts,dt){
  const now=S.time,{w,h}=S.size;if(!w||!S.view)return;
  const k=reduced()?1:1-Math.exp(-dt/170);for(const a of ['x','y','u'])S.view[a]+=(S.viewTarget[a]-S.view[a])*k;
  if(S.blend!==S.target){const step=(reduced()?2:.5)*dt/1000;S.blend+=Math.max(-step,Math.min(step,S.target-S.blend))}
  let C=null;
  const film=S.cinema||S.ending;
  if(film)C=cinematic(film.name,S.cinema?clamp01((ts-film.start)/film.duration):1,{reduced:reduced(),state:{center:S.tall?380:S.size.h<540?600:520,...film.state},cast});
  const E=environment(S.blend,{dawn:C?.dawn||0,after:C?.after||0});
  const sprites=(C?C.sprites:S.mode==='home'?homeSprites(now):battleSprites(now)).filter(Boolean);
  const rival=rivalAt(C?C.rival??0:1,E);if(rival)sprites.push(rival);
  const hasFx=drawFx(now,sprites);
  // camera: pan and zoom in world space, shake on top
  let unit=S.view.u,ox=S.view.x,oy=S.view.y;
  if(C){const z=1/(C.zoom||1),cx=ox+w*unit/2,cy=oy+h*unit/2;ox=cx-(cx-ox)*z+(C.pan?.x||0);oy=cy-(cy-oy)*z+(C.pan?.y||0);unit*=z}
  if(S.push&&!reduced()){const p=(now-S.push.t0)/S.push.dur;if(p>=1)S.push=null;else if(p>0){const u=p<.4?ease(p/.4):1-ease((p-.4)/.6),z=1-S.push.z*u*intensity();ox=S.push.x-(S.push.x-ox)*z;oy=S.push.y-(S.push.y-oy)*z;unit*=z}}
  const cam={x:reduced()?0:Math.sin(ts*.00021)*5,y:reduced()?0:Math.sin(ts*.00017)*2.4};
  if(S.shake&&!reduced()){const p=(now-S.shake.t0)/S.shake.dur;if(p>=1)S.shake=null;else{const m=Math.pow(1-p,2)*S.shake.amp*intensity();cam.x+=Math.sin(p*46)*m;cam.y+=Math.cos(p*37)*m*.7}}
  if(C?.pan)cam.x+=C.pan.x*.3;
  S.screen={ox:ox+cam.x,oy:oy+cam.y,unit};
  const px=canvas.width/w,vw=w*unit;
  const flash=S.flash?Math.max(0,pulse(S.flash,now)):0,pm=S.display&&S.mode==='battle'&&!C?mon('p'):null;
  const low=pm&&pm.hp>0&&pm.hp/pm.maxHp<.24;
  const moonAt={x:Math.min(676,ox+vw-Math.max(64,vw*.09)),y:Math.max(-150,Math.min(-12,oy+(S.safe.y+34)*unit+34)),r:S.tall?34:40};
  if(C?.sun||C?.dawn){const s=C.sun??C.dawn;moonAt.y+=(-6-moonAt.y)*s;moonAt.x+=(Math.min(640,ox+vw-90)-moonAt.x)*s;moonAt.r+=8*s}
  renderer.draw({
   W:canvas.width,H:canvas.height,time:reduced()?40:ts*.001,unit:unit/px,origin:{x:ox,y:oy},cam,env:E,sprites,lights:C?[]:lightsAt(now),
   terrain:img('terrain'),dawnImage:C?.dawn>0?img('terrain-dawn'):null,moon:img('moon'),foreground:img('foreground'),foreAlpha:S.tall||S.size.h<520?0:1,moonAt,
   fx:hasFx?layer:null,fxDirty:true,dim:pulse(S.dim,now),skyFlash:pulse(S.sky,now)*intensity(),snow:E.snow*(.4+.6*intensity())*(reduced()?.5:1),fogScale:.4+.6*intensity(),
   bloom:.85*(.45+.55*intensity()),bars:C?.bars||0,fade:C?.fade??1,danger:low?(reduced()?.3:.32+Math.sin(ts*.005)*.12):0,aberration:reduced()?0:pulse(S.aberration,now)*intensity(),
   flash:S.flash?[...S.flash.c,flash*(.3+.7*intensity())]:null
  });
 }
 function frameLoop(ts){
  S.raf=requestAnimationFrame(frameLoop);
  if(!S.running||document.hidden){S.last=0;return}
  if(!S.last)S.last=ts;
  const gap=ts-S.last,dt=Math.min(64,gap);S.last=ts;
  adapt(gap);
  if(ts>=S.frozenUntil)S.time+=dt*S.rate;
  const c=S.cinema,over=c&&(c.skip||ts-c.start>=c.duration);
  if(over){S.cinema=null;if(c.hold)S.ending={name:c.name,state:c.state};retarget();c.done?.(c.skip?'skipped':'finished')}
  renderFrame(ts,dt);
 }
 // Trade resolution for smoothness when a device cannot keep up.
 function adapt(gap){
  if(gap>250)return;
  if(gap>24)S.slow++;else S.fast++;
  if(S.slow+S.fast<50)return;
  if(S.slow>30&&S.scale>.4){S.scale=Math.max(.4,S.scale*.78);fit()}
  S.slow=S.fast=0;
 }
 function fit(){
  const {w,h}=S.size;if(!w)return;
  const dpr=Math.min(globalThis.devicePixelRatio||1,2),cap=Math.min(1,Math.sqrt(2.6e6/(w*h*dpr*dpr))),k=dpr*cap*S.scale;
  const cw=Math.max(2,Math.round(w*k)),ch=Math.max(2,Math.round(h*k));if(canvas.width!==cw)canvas.width=cw;if(canvas.height!==ch)canvas.height=ch;
 }
 S.raf=requestAnimationFrame(frameLoop);

 function toScreen(x,y){const s=S.screen;return s?{x:(x-s.ox)/s.unit,y:(y-s.oy)/s.unit}:{x:0,y:0}}
 const popup=(side,text,kind,extra={})=>{const P=POS[side],at=toScreen(P.x+(extra.dx||0),P.y-(side==='p'?96:84));hooks.popup?.({...at,text,kind,...extra})};

 // ---- cue handlers (called by the director) ----
 const sfx=(type,detail,opts)=>hooks.sfx?.(type,detail,opts);
 const point=side=>POS[side];
 const cues={
  caption(c){hooks.caption?.(c)},
  anticipate(c){
   const fam=c.family,A=c.ms,time=S.time,F=hooks.timing?.(fam)?.flight||200,R=340,P=POS[c.side];
   if(isMelee(fam)&&fam!=='bodyslam'){addAnim(c.side,{kind:'lunge',A,F,R,dur:A+F+R});sfx('whoosh',null,{delay:A/1000/S.rate})}
   else if(fam==='bodyslam')addAnim(c.side,{kind:'slam',A,F,R,dur:A+F+R});
   else if(fam==='barrier'||fam==='recovery'||fam==='stat')addAnim(c.side,{kind:'buffpop',dur:A+F});
   else addAnim(c.side,{kind:'brace',A,F,dur:A+F+120});
   sfx('cast',c.type);
   const col=typeLight(c.type);
   addLight({dur:A+F*.6,swell:true,x:P.x,y:P.y,r:120,c:col,a:.7});
   if(!isMelee(fam)&&!reduced())for(let i=0;i<14*intensity();i++){const ang=S.rand()*6.28,r=50+S.rand()*46,life=A*1.1;spawn(time+i*(A/22),P.x+Math.cos(ang)*r,P.y+Math.sin(ang)*r,{vx:-Math.cos(ang)*r/life*1000,vy:-Math.sin(ang)*r/life*1000,life,size:3,color:i%3?TYPE_COLORS[c.type]||'#fff':'#ffffff'})}
   if(fam==='fireblast')addEffect({kind:'frame',t0:time,dur:A+120,sheet:'fire',index:SHAPES.fire.small,x:P.x+dirOf(c.side)*50,y:P.y,s0:.2,s1:.6,blend:'lighter',fade:false});
   if(fam==='psychic')addEffect({kind:'frame',t0:time,dur:A,sheet:'psychic',index:SHAPES.psychic.ring,x:P.x,y:P.y,s0:1.6,s1:.8,blend:'lighter'});
   if(['thunderbolt','psychic','shadowball','fireblast','sacredfire','aeroblast','explosion'].includes(fam)||c.strong)S.dim={t0:time,dur:A+F+220,amp:c.strong?.46:.34,swell:true};
   if(c.strong)S.push={t0:time,dur:A+F+420,x:P.x+dirOf(c.side)*80,y:P.y,z:.12};
  },
  release(c){
   const time=S.time;if(c.outcome==='charge')return;
   const a=point(c.side),b=point(c.targetSide),dur=Math.max(60,c.ms),col=typeLight(c.type);
   addTravel(time,{dur,family:c.family,type:c.type,move:c.move,from:{...a},to:{...b},side:c.side,targetSide:c.targetSide,outcome:c.outcome});
   if(!isMelee(c.family)&&!['recovery','barrier','stat'].includes(c.family)){
    addLight({dur:dur*1.15,x:a.x,y:a.y,to:c.family==='area'||c.family==='thunderbolt'?null:{...b},r:150,c:col,a:1.1,swell:true,flicker:c.type==='Fire'||c.type==='Electric'});
    if(!reduced())for(let i=0;i<16*intensity();i++){const u=i/16;spawn(time+u*dur*.9,a.x+(b.x-a.x)*u+(S.rand()-.5)*22,a.y+(b.y-a.y)*u+(S.rand()-.5)*22,{vx:(S.rand()-.5)*50,vy:-20-S.rand()*40,life:420+S.rand()*260,size:2+Math.round(S.rand()*2),color:i%3?TYPE_COLORS[c.type]||'#fff':'#ffffff'})}
   }
   if(c.family==='thunderbolt'||c.type==='Electric'&&c.family==='area')S.sky={t0:time+dur*.3,dur:260,amp:.7};
   if(!isMelee(c.family))sfx('whoosh',c.type);
  },
  contact(c){
   const time=S.time,T=c.targetSide,P=point(T),big=c.finisher?1.7:c.critical?1.35:c.effectiveness>=2?1.18:1,col=typeLight(c.type);
   addAnim(T,{kind:'recoil',dur:c.finisher?640:440,mag:(c.finisher?38:c.critical?28:c.effectiveness>=2?22:15)*(reduced()?.3:1),flashMs:c.critical?130:75});
   spawnImpact(time,c,S.rand,intensity());
   burst(time,P.x,P.y,Math.round(18*big*intensity()),{speed:210*big,life:480,size:3,g:260,drag:1.4,colors:[TYPE_COLORS[c.type]||'#fff4c6','#ffffff'],rand:S.rand});
   addLight({dur:420*big,x:P.x,y:P.y,r:150+40*big,c:col,a:.75+.45*big});
   if(c.amount)popup(T,String(c.amount),c.critical?'crit':c.effectiveness>=2?'super':c.effectiveness<1?'resist':'hit',{note:c.critical?'Critical':c.effectiveness>=2?'Super effective':c.effectiveness>0&&c.effectiveness<1?'Resisted':'',big:c.finisher});
   if(!reduced()){
    S.shake={t0:time,dur:c.finisher?560:c.critical?380:260,amp:c.finisher?15:c.critical?10:c.effectiveness>=2?7:4.2};
    if(c.hitstop)S.frozenUntil=performance.now()+c.hitstop/S.rate;
    S.aberration={t0:time,dur:c.finisher?420:240,amp:c.finisher?.02:c.critical?.013:c.effectiveness>=2?.007:.003};
    if(c.finisher){S.dim={t0:time,dur:1000,amp:.5,swell:true};S.push={t0:time,dur:1100,x:P.x,y:P.y,z:.2}}
   }
   if(c.finisher||c.critical)S.flash={t0:time,dur:180,c:c.finisher?[1,.94,.78]:[1,1,1],amp:c.finisher?.24:.16};
   sfx('impact',{amount:c.amount,type:c.type,category:hooks.categoryOf?.(c.type),critical:c.critical,effectiveness:c.effectiveness});
   if(c.critical)sfx('critical');else if(c.effectiveness>=2)sfx('super');else if(c.effectiveness>0&&c.effectiveness<1)sfx('resist');
   if(c.screened)addEffect({kind:'frame',t0:time,dur:380,sheet:'ice-barrier',index:c.screened==='reflect'?SHAPES['ice-barrier'].reflect:SHAPES['ice-barrier'].lightScreen,x:P.x-dirOf(T)*-40,y:P.y,s0:.7,s1:.9,blend:'source-over',flip:T==='e'});
   if(c.family==='bodyslam')sfx('impact',{amount:c.amount+40,category:'physical',type:'Ground'});
   hooks.impact?.({side:T,big});
  },
  deflect(c){
   const T=c.targetSide,P=point(T),time=S.time;
   if(c.outcome==='miss'){addAnim(T,{kind:'dodge',dur:440});popup(T,'Miss','note');sfx('miss')}
   else if(c.outcome==='immune'){addAnim(T,{kind:'shrug',dur:440});popup(T,'No effect','note');addEffect({kind:'shock',t0:time,dur:420,x:P.x,y:P.y,r:70,color:'#ffbad0'});sfx('immune')}
   else{addEffect({kind:'frame',t0:time,dur:520,sheet:'ice-barrier',index:SHAPES['ice-barrier'].lightScreen,x:P.x,y:P.y,s0:.8,s1:1,blend:'source-over'});addLight({dur:420,x:P.x,y:P.y,r:140,c:[.6,.85,1],a:1.2});popup(T,'Blocked','note');sfx('blocked')}
  },
  hp(c){const m=mon(c.side,c.index);if(m)m.hp=c.hp;hooks.hud?.(S.display)},
  selfHit(c){addAnim(c.side,{kind:'recoil',dur:280,mag:9,flashMs:70});if(c.amount)popup(c.side,String(c.amount),'self');sfx('impact',{amount:c.amount,category:'physical',type:'Normal'})},
  selfHeal(c){
   const time=S.time,P=point(c.side);popup(c.side,`+${c.amount}`,'heal');
   addLight({dur:700,swell:true,x:P.x,y:P.y,r:130,c:[.45,1,.66],a:.9});
   for(let i=0;i<16;i++)spawn(time+i*24,P.x+(S.rand()-.5)*110,P.y+70,{vx:0,vy:-60-S.rand()*60,life:800,size:i%4?3:5,color:i%2?'#9fffcd':'#eafff0'});
   if(c.cause==='drain'||c.cause==='recover')addAnim(c.side,{kind:'buffpop',dur:300});sfx('heal');
  },
  status(c){
   const m=mon(c.side,c.index);if(m){if(c.status==='confused')m.confused=2;else m.status=c.status}
   const P=point(c.side),time=S.time,sheet={psn:'poison',tox:'poison',slp:'sleep',brn:'burn',par:'par',confused:'confused',frz:'poison'}[c.status];
   if(c.status==='frz')addEffect({kind:'frame',t0:time,dur:520,sheet:'ice-barrier',index:SHAPES['ice-barrier'].shell,x:P.x,y:P.y+8,s0:1.3,s1:.95,blend:'source-over',fade:false});
   else addEffect({kind:'frame',t0:time,dur:560,sheet:'status',index:SHAPES.status[sheet]??0,x:P.x,y:P.y-40,s0:.2,s1:.7,blend:c.status==='psn'||c.status==='tox'?'source-over':'lighter'});
   addLight({dur:520,swell:true,x:P.x,y:P.y,r:120,c:{brn:[1,.45,.2],par:[1,.9,.35],frz:[.55,.9,1],slp:[.5,.6,1]}[c.status]||[.8,.45,1],a:1});
   addAnim(c.side,{kind:'pulse',dur:360});hooks.hud?.(S.display);sfx('status',c.status);
  },
  cure(c){const m=mon(c.side,c.index);if(m)m.status='';const P=point(c.side);addShock(S.time,P.x,P.y,70,'#aefad0');addAnim(c.side,{kind:'pulse',dur:320});hooks.hud?.(S.display);sfx('heal')},
  buff(c){
   const m=mon(c.side,c.index),P=point(c.side),time=S.time;
   if(m&&c.boosts)for(const [k,v] of Object.entries(c.boosts))m.boost[k]=Math.max(-6,Math.min(6,(m.boost[k]||0)+v));
   for(let i=0;i<22*intensity();i++)spawn(time+i*14,P.x+(S.rand()-.5)*120,P.y+(c.rising?80:-70),{vy:(c.rising?-1:1)*(110+S.rand()*90),life:620,size:i%3?3:5,color:c.rising?i%2?'#ffd98a':'#fff6dc':i%2?'#7f9cff':'#c4cfff'});
   addLight({dur:560,swell:true,x:P.x,y:P.y,r:130,c:c.rising?[1,.8,.4]:[.4,.5,1],a:1});
   addAnim(c.side,{kind:c.rising?'buffpop':'jitter',dur:300,amp:3});hooks.hud?.(S.display);sfx(c.rising?'buff':'debuff');
  },
  field(c){
   const d=S.display,P=point(c.side),time=S.time;
   if(c.what==='reflect'||c.what==='lightScreen'){const s=d.screens[c.side];if(typeof s==='object')s[c.what]=5}
   if(c.what==='spikes')d.spikes[c.side]=1;
   if(c.what==='seed'){const m=mon(c.side);if(m)m.seeded=true}
   if(c.what==='curse'){const m=mon(c.side);if(m)m.cursed=true}
   if(c.what==='trap'){const m=mon(c.side);if(m)m.trapped=true}
   addShock(time,FEET[c.side].x,FEET[c.side].y,120,'#c9ddf0');addLight({dur:520,swell:true,x:P.x,y:P.y,r:140,c:[.55,.8,1],a:1});
   if(c.what==='spikes')for(let i=0;i<10;i++)spawn(time+i*18,P.x+(S.rand()-.5)*140,FEET[c.side].y-80-S.rand()*30,{vy:120,g:400,life:460,size:4,color:'#b8c8d8'});
   hooks.hud?.(S.display);sfx('barrier');
  },
  denied(c){addAnim(c.side,{kind:'jitter',dur:360,amp:c.why==='par'?6:3});const P=point(c.side);if(c.why==='slp')addEffect({kind:'frame',t0:S.time,dur:620,sheet:'status',index:SHAPES.status.sleep,x:P.x,y:P.y-50,dy:-30,s0:.2,s1:.4,blend:'source-over'});if(c.why==='par'){addEffect({kind:'frame',t0:S.time,dur:420,sheet:'status',index:SHAPES.status.par,x:P.x,y:P.y,s0:.3,s1:.6,blend:'lighter'});addLight({dur:360,x:P.x,y:P.y,r:120,c:[1,.9,.4],a:1.2,flicker:true})}if(c.why==='frz')addShock(S.time,P.x,P.y,60,'#9fe8ff');sfx('blocked')},
  tick(c){addAnim(c.side,{kind:'jitter',dur:220,amp:2.4});const P=point(c.side);if(c.cause==='status'||c.cause==='curse')for(let i=0;i<8;i++)spawn(S.time,P.x+(S.rand()-.5)*70,P.y+20,{vy:-50,life:500,size:3,color:c.cause==='curse'?'#b89cf0':'#c991f7'});if(c.cause==='seed')for(let i=0;i<8;i++)spawn(S.time+i*24,P.x,P.y+20,{vx:(S.rand()-.5)*50,vy:-30,life:500,size:3,color:'#bfff8a'})},
  faint(c){
   const P=point(c.side),F=FEET[c.side],time=S.time,m=mon(c.side,c.index);
   addAnim(c.side,{kind:'faint',dur:700,hold:true});
   burst(time+120,F.x,F.y-10,Math.round(34*intensity()),{speed:120,angle:-Math.PI/2,spread:2.8,life:1000,size:3,g:120,colors:['#dee1f5','#c9ddf0','#ffffff'],rand:S.rand});
   for(let i=0;i<26*intensity();i++)spawn(time+140+i*13,P.x+(S.rand()-.5)*110,F.y-20-S.rand()*130,{vx:(S.rand()-.5)*30,vy:-50-S.rand()*70,life:900,size:i%3?3:4,color:i%2?'#cfe4ff':'#ffffff'});
   addShock(time,F.x,F.y-2,150,'#c9ddf0');addLight({dur:620,x:P.x,y:P.y,r:180,c:[.8,.88,1],a:1.4});
   if(m)m.hp=0;hooks.hud?.(S.display);sfx('ko');sfx('faint');
   if(!reduced()){S.dim={t0:time,dur:760,amp:.3,swell:true};S.push={t0:time,dur:700,x:P.x,y:P.y,z:.07}}
  },
  switchOut(c){
   const P=point(c.side);addAnim(c.side,{kind:'out',dur:c.ms,hold:true});addMotes(S.time,P.x,P.y,'in',c.index);addLight({dur:c.ms,swell:true,x:P.x,y:P.y,r:130,c:[1,.95,.78],a:1.4});sfx('switchout');
  },
  switchIn(c){
   const d=S.display,P=point(c.side),F=FEET[c.side],time=S.time;
   clearAnims(c.side);if(c.side==='p')d.pActive=c.index;else d.eActive=c.index;S.hidden[c.side]=false;
   const col=typeLight(mon(c.side)?.types?.[0]);
   addAnim(c.side,{kind:'in',dur:c.ms});
   addEffect({kind:'frame',t0:time,dur:c.ms*.8,sheet:'light',index:SHAPES.light.column,x:P.x,y:P.y-20,s0:.8,s1:1.25,blend:'lighter'});
   addLight({dur:c.ms+260,x:P.x,y:P.y,r:180,c:[1,.95,.8],a:2});
   const landAt=time+c.ms*.55;
   addEffect({kind:'shock',t0:landAt,dur:480,x:F.x,y:F.y-2,r:c.first?210:150,color:'#eef5fb'});addLight({t0:landAt,dur:420,x:F.x,y:F.y-30,r:190,c:col,a:1.6});
   burst(landAt,F.x,F.y-6,Math.round((c.first?34:22)*intensity()),{speed:130,angle:-Math.PI/2,spread:2.9,life:820,size:3,g:210,colors:['#eef5fb','#c9ddf0','#ffffff'],rand:S.rand});
   if(!reduced()&&c.first)S.shake={t0:landAt,dur:260,amp:6};
   hooks.hud?.(S.display);sfx('switchin');
  },
  hazard(c){addAnim(c.side,{kind:'recoil',dur:260,mag:7,flashMs:60});popup(c.side,String(c.amount),'self');sfx('impact',{amount:c.amount,category:'physical',type:'Steel'})},
  intro(c){hooks.intro?.(c)},
  settle(c){hooks.settle?.(c)}
 };

 // ---- public ----
 return {
  cues,kind:renderer.kind,
  get display(){return S.display},
  setDisplay,setStageTarget,setMode,
  layout(size,safe,opts){layout(size,safe,opts);fit()},
  setFocus(i){const n=Math.max(0,Math.min(5,Number(i)||0));if(n!==S.focus){S.focus=n;S.focusAt=S.time}},
  setSettings(o){Object.assign(S.settings,o);retarget()},
  setRate(r){S.rate=Math.max(.25,Math.min(8,r))},
  clear(){clearEffects();S.anims.p.length=0;S.anims.e.length=0;S.hidden.p=false;S.hidden.e=false;S.lights.length=0;S.flash=S.dim=S.shake=S.push=S.sky=S.aberration=null;S.frozenUntil=0},
  // Settle to the real battle state immediately (used after skip/cancel and on resume).
  settleTo(run){setDisplay(run,{snap:false})},
  playCinematic(name,{state={},duration,onDone,hold=false}={}){
   return new Promise(resolve=>{
    S.ending=null;
    S.cinema={name,hold,start:performance.now(),duration:duration||cinemaDuration(name,S.settings.reduced),state,skip:false,done:why=>{onDone?.(why);resolve(why)}};
    retarget(name==='opening'||name==='short');
   });
  },
  skipCinematic(){if(S.cinema)S.cinema.skip=true},
  showEnding(name,state){S.cinema=null;S.ending={name,state};retarget()},
  hide(side,flag){S.hidden[side]=!!flag},
  get cinematic(){return !!S.cinema},
  // Which home ally is under this point, if any (screen coordinates).
  pick(x,y){if(S.mode!=='home'||S.cinema||!S.screen)return -1;const wx=x*S.screen.unit+S.screen.ox,wy=y*S.screen.unit+S.screen.oy;return (S.tall?HOME_TALL:HOME_SPOTS).findIndex(c=>Math.abs(wx-c.x)<c.s*25&&wy<c.y+8&&wy>c.y-c.s*50)},
  toScreen,blend:()=>S.blend,pause(){S.running=false},resume(){S.running=true;S.last=0},
  destroy(){cancelAnimationFrame(S.raf)},names,preload,prime:renderer.prime,primeSprite:renderer.primeSprite,debug:S
 };
}
