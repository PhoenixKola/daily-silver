// Short authored sequences for the lit stage: summit opening, victory dawn, defeat aftermath.
// Each returns what changes for progress p (camera, light, cast); the stage renders it.
const clamp01=x=>Math.max(0,Math.min(1,x));
const ease=t=>t*t*(3-2*t);
const glide=t=>1-Math.pow(1-t,3);
const seg=(p,a,b)=>clamp01((p-a)/(b-a));

export const DURATIONS={opening:[3000,500],short:[1100,250],victory:[4200,900],defeat:[3400,800]};
export function cinemaDuration(name,reduced){const d=DURATIONS[name]||[2400,600];return reduced?d[1]:d[0]}

// Where the survivors stand at dawn: a loose arc, back row first.
export function lineup(n,cx=380,spread=460){
 return Array.from({length:n},(_,i)=>{const u=n===1?.5:i/(n-1),back=n>3&&i%2===1;return {x:cx+(u-.5)*spread*(n<4?.72:1),y:back?300:362,s:back?2.5:3.1}});
}

export function cinematic(name,p,{reduced=false,state={},cast}){
 if(name==='opening'){
  const k=reduced?1:glide(seg(p,.06,.86));
  return {pan:{x:-26*(1-k),y:-235*(1-k)},zoom:1+.1*(1-k),bars:.1*(1-ease(seg(p,.84,1))),fade:ease(seg(p,0,.16)),rival:1,
   sprites:[cast.figure('challenger',{x:190-60*(1-k),foot:505+110*(1-k)+150*ease(seg(p,.84,1)),h:330,alpha:1-ease(seg(p,.88,1))})]};
 }
 if(name==='short')return {pan:{x:0,y:-40*(1-glide(p))},zoom:1,bars:.07*(1-ease(seg(p,.6,1))),fade:ease(seg(p,0,.5)),rival:1,sprites:[]};
 if(name==='victory'){
  const team=state.survivors||[],spots=lineup(team.length,state.center);
  return {dawn:ease(seg(p,reduced?0:.08,.62)),pan:{x:0,y:-46*(1-glide(seg(p,.1,.9)))},zoom:1.05-.05*glide(p),bars:.08*(1-ease(seg(p,.8,1))),rival:1-ease(seg(p,.15,.4)),sun:ease(seg(p,.15,.8)),
   sprites:team.map((m,i)=>{const a=seg(p,.34+i*.05,.5+i*.05);return cast.mon(m,false,{x:spots[i].x,foot:spots[i].y,scale:spots[i].s,alpha:ease(a),dy:-26*Math.pow(1-a,2),white:1-a,idle:i})})};
 }
 if(name==='defeat'){
  const v=ease(seg(p,.3,.75));
  return {after:ease(seg(p,0,.6)),pan:{x:14*ease(p),y:0},zoom:1.06-.1*ease(p),bars:.08*(1-ease(seg(p,.82,1))),rival:1,
   sprites:[state.fallen&&p<.7?cast.mon(state.fallen,true,{x:200,foot:352,scale:4.4,dissolve:ease(seg(p,.1,.66)),snowLine:3}):null,
    state.victor?cast.mon(state.victor,false,{x:548,foot:250,scale:3,alpha:v,idle:1}):null]};
 }
 return {sprites:[]};
}
