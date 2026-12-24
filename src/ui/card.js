// The shareable result card, drawn from same-origin art only.
import {alive,battleScore,pkmnColor} from '../engine.js';
import {getSpriteImage} from '../sprites.js';
import {preload,img} from '../pres/assets.js';

const W=1200,H=630;
export async function resultCard(run){
 const won=run.phase==='won',plate=won?'terrain-dawn':'terrain';
 const sprites=run.player.map(m=>getSpriteImage(m,false));
 await Promise.all([preload([plate,'moon'],8000),document.fonts.load('800 80px Saira').catch(()=>{}),...sprites.map(s=>s.promise)]);
 const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
 const text=(t,x,y,size,weight,color,stretch='normal',align='left')=>{g.font=`${weight} ${size}px Saira, system-ui, sans-serif`;if('fontStretch'in g)g.fontStretch=stretch;g.textAlign=align;g.fillStyle=color;g.fillText(t,x,y)};
 const sky=g.createLinearGradient(0,0,0,360);(won?['#20407c','#7f86b4','#ffc58a']:['#060b1c','#142a5e','#3f63a4']).forEach((s,i)=>sky.addColorStop(i/2,s));g.fillStyle=sky;g.fillRect(0,0,W,H);
 if(!won&&img('moon')){g.imageSmoothingEnabled=false;g.drawImage(img('moon'),940,46,120,120)}
 const land=img(plate);if(land){g.imageSmoothingEnabled=true;const h=W*land.height/land.width;g.drawImage(land,0,H-h*.86,W,h)}
 const shade=g.createLinearGradient(0,0,W,0);shade.addColorStop(0,'rgba(6,11,28,.86)');shade.addColorStop(.62,'rgba(6,11,28,.34)');shade.addColorStop(1,'rgba(6,11,28,.05)');g.fillStyle=shade;g.fillRect(0,0,W,H);
 const floor=g.createLinearGradient(0,330,0,H);floor.addColorStop(0,'rgba(6,11,28,0)');floor.addColorStop(1,'rgba(6,11,28,.86)');g.fillStyle=floor;g.fillRect(0,330,W,H-330);
 text(`Daily Silver, ${run.mode==='daily'?run.date:'practice'}`,60,82,28,650,'#ffdf96');
 text(won?'The summit is mine':'The mountain endures',56,186,108,850,'#ffffff','extra-condensed');
 g.imageSmoothingEnabled=false;
 sprites.forEach((s,i)=>{
  const mon=run.player[i],x=60+i*182,down=mon.hp<=0,src=s.renderSource||s.image;
  g.globalAlpha=down?.55:1;g.fillStyle=down?'#17213fd9':pkmnColor(mon.types[0]);g.beginPath();g.roundRect(x,226,168,204,16);g.fill();g.globalAlpha=1;
  if(!down){g.fillStyle='rgba(8,16,42,.62)';g.beginPath();g.roundRect(x+3,229,162,198,14);g.fill()}
  if(s.loaded){const k=Math.min(3,Math.min(140/src.width,140/src.height)),dw=src.width*k,dh=src.height*k;g.filter=down?'grayscale(1) brightness(.6)':'none';g.drawImage(src,x+84-dw/2,378-dh,dw,dh);g.filter='none'}
  text(mon.name,x+84,412,21,700,down?'#8d9cc4':'#ffffff','semi-condensed','center');
 });
 [[Math.round(battleScore(run)).toLocaleString('en-US'),'Score'],[`${alive(run.player)}/6`,'Survivors'],[String(Math.max(0,run.turn-1)),'Turns'],[`${6-alive(run.foe)}/6`,'Red defeated']].reduce((x,[v,l])=>{text(v,x,546,82,820,'#ffffff','condensed');const w=g.measureText(v).width;text(l,x+2,584,24,600,'#b9c8e6');return x+Math.max(w,g.measureText(l).width)+64},60);
 return c;
}
export const cardBlob=canvas=>new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('No image')),'image/png'));
