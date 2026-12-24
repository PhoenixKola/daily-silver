// Plays a planned cue timeline against a set of handlers.
// Guarantees: cues fire in order on one clock; skip() and cancel() resolve every pending wait
// immediately; handler errors never leave the caller hanging; nothing is queued after the end.
const defaultTimers={set:(fn,ms)=>setTimeout(fn,ms),clear:id=>clearTimeout(id),now:()=>(globalThis.performance?.now?.()??Date.now())};

export function createDirector(timers=defaultTimers){
 let session=0,current=null;
 const api={
  get active(){return !!current},
  // Change speed mid-sequence (hold to fast-forward) without losing the position on the timeline.
  setRate(rate){if(current)current.setSpeed(rate)},
  skip(){if(current){current.skipped=true;current.wake()}},
  cancel(){if(current){current.cancelled=true;current.wake()}},
  async play(cues,handlers,{rate=1}={}){
   if(current)api.cancel();
   const id=++session;
   const run={skipped:false,cancelled:false,wake:()=>{},setSpeed:()=>{}};
   current=run;
   const clampRate=r=>Math.max(.25,Math.min(8,r));
   let speed=clampRate(rate),origin=timers.now(),elapsed=0;
   const position=()=>elapsed+(timers.now()-origin)*speed;
   run.setSpeed=r=>{elapsed=position();origin=timers.now();speed=clampRate(r);run.wake()};
   const ordered=cues.map((cue,i)=>({cue,i})).sort((a,b)=>a.cue.t-b.cue.t||a.i-b.i);
   let fired=0;
   try{
    for(const {cue} of ordered){
     while(!run.skipped&&!run.cancelled){
      const wait=(cue.t-position())/speed;
      if(wait<=1)break;
      await new Promise(resolve=>{
       let timer=null;
       run.wake=()=>{if(timer!==null)timers.clear(timer);timer=null;resolve()};
       timer=timers.set(()=>{timer=null;resolve()},wait);
      });
     }
     if(run.skipped||run.cancelled||id!==session)break;
     try{handlers[cue.kind]?.(cue)}catch(error){console.error('presentation cue failed',cue.kind,error)}
     fired++;
    }
   }finally{
    if(current===run)current=null;
   }
   return {completed:!run.skipped&&!run.cancelled&&fired===ordered.length,skipped:run.skipped,cancelled:run.cancelled,fired,total:ordered.length};
  }
 };
 return api;
}
