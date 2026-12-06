import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createFrameClock} from '../docs/sky-volley/frame-clock.js';

function clockFixture(compatibility=true,cost=0){
 let now=1,next=0,calls=0,visibilityHandler;const timers=new Map(),rafs=new Map(),visibility={hidden:false,addEventListener(_n,fn){visibilityHandler=fn;},removeEventListener(){visibilityHandler=null;}};
 const options={compatibility,visibility,now:()=>now,requestFrame:fn=>{rafs.set(++next,fn);return next;},cancelFrame:id=>rafs.delete(id),setTimer:(fn,delay)=>{timers.set(++next,{fn,at:now+delay});return next;},clearTimer:id=>timers.delete(id)};
 const clock=createFrameClock(()=>{calls++;now+=cost;},options);
 return {clock,timers,rafs,visibility,get calls(){return calls;},hide(value){visibility.hidden=value;visibilityHandler?.();},advance(ms){const until=now+ms;while(timers.size){const [id,item]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(item.at>until)break;timers.delete(id);now=item.at;item.fn();}now=Math.max(now,until);},frame(){const [id,fn]=rafs.entries().next().value;rafs.delete(id);now+=16.667;fn(now);}};
}
test('CPU clock progresses at bounded cadence without animation frames',()=>{const f=clockFixture();f.clock.start();f.clock.start();f.advance(12000);assert.ok(f.calls>=359&&f.calls<=361);assert.equal(f.timers.size,1);assert.equal(f.rafs.size,0);assert.equal(f.clock.stats().mode,'timer');f.clock.stop();assert.equal(f.timers.size,0);});
test('expensive CPU frames never overlap or queue a catch-up burst',()=>{const f=clockFixture(true,60);f.clock.start();f.advance(12000);assert.ok(f.calls>=190&&f.calls<=200);assert.equal(f.timers.size,1);assert.equal(f.clock.stats().maxCostMs,60);f.clock.stop();});
test('hidden pages suspend the loop; show and stop do not create duplicate chains',()=>{const f=clockFixture();f.clock.start();f.advance(100);const calls=f.calls;f.hide(true);f.advance(10000);assert.equal(f.calls,calls);assert.equal(f.timers.size,0);f.hide(false);f.hide(false);assert.equal(f.timers.size,1);f.advance(100);assert.ok(f.calls>calls);f.clock.stop();f.hide(false);assert.equal(f.timers.size,0);});
test('WebGL stays on animation frames and cancels cleanly',()=>{const f=clockFixture(false);f.clock.start();assert.equal(f.timers.size,0);f.frame();f.frame();assert.equal(f.calls,2);assert.equal(f.rafs.size,1);assert.equal(f.clock.stats().mode,'animation-frame');f.clock.stop();assert.equal(f.rafs.size,0);});
test('fallback raster budget preserves small-screen supersampling and caps large allocations',async()=>{
 const source=(await readFile(new URL('../docs/sky-volley/software-renderer.js',import.meta.url),'utf8')).replace("'three'",JSON.stringify(new URL('../docs/sky-volley/vendor/three.module.js',import.meta.url).href));
 const {SoftwareRenderer}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
 const canvas=()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})}),ownerDocument:{createElement:()=>canvas()}}),r=new SoftwareRenderer({canvas:canvas()});
 for(const [w,h,ratio] of [[64,64,1],[390,844,1.25],[1363,936,1],[3840,2160,1.25]]){r.setPixelRatio(ratio);r.setSize(w,h);assert.ok(r.rw*r.rh<=2000000);assert.ok(Math.abs(r.rw/r.rh-w/h)<.01);if(w===64)assert.equal(r.rw,128);}
});
