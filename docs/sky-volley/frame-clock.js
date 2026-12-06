// WebGL follows display refresh. CPU compatibility mode uses a bounded timer:
// some software-only browsers throttle canvas rAF even while the page is visible.
export function createFrameClock(callback,{compatibility=false,hz=30,now=()=>performance.now(),requestFrame=fn=>requestAnimationFrame(fn),cancelFrame=id=>cancelAnimationFrame(id),setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),visibility=globalThis.document}={}){
 let running=false,pending=null,last=0,frames=0,gapMs=0,costMs=0,maxCostMs=0;
 const cancel=()=>{if(pending!==null)(compatibility?clearTimer:cancelFrame)(pending);pending=null;};
 const queue=(delay=0)=>{if(running&&!visibility?.hidden&&pending===null)pending=compatibility?setTimer(()=>tick(now()),delay):requestFrame(tick);};
 const tick=stamp=>{pending=null;if(!running||visibility?.hidden)return;const began=now();if(last)gapMs+=began-last;last=began;callback(stamp);const cost=now()-began;frames++;costMs+=cost;maxCostMs=Math.max(maxCostMs,cost);queue(Math.max(1,1000/hz-cost));};
 const visible=()=>{cancel();last=0;queue();};
 return {
  start(){if(running)return;running=true;visibility?.addEventListener('visibilitychange',visible);queue();},
  stop(){running=false;cancel();last=0;visibility?.removeEventListener('visibilitychange',visible);},
  stats(){return {mode:compatibility?'timer':'animation-frame',frames,gapMs,costMs,maxCostMs};}
 };
}
