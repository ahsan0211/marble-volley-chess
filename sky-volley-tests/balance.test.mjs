import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../docs/sky-volley/physics.js';
import {batch} from './helpers/balance-sim.mjs';
const run=(s,n,input={})=>{for(let i=0;i<n;i++)api.step(s,1/120,input);return s;};
test('seeded AI produces repeatable matches',()=>{
 const a=run(api.createMatch('demo',731),3600),b=run(api.createMatch('demo',731),3600);assert.deepEqual(a,b);
});
test('new seeds produce different but in-bounds serve placements',()=>{
 const destinations=new Set();for(let seed=1;seed<=16;seed++){const s=run(api.createMatch('demo',seed),195),p=api.landing(s.ball);assert.ok(Math.abs(p.x)<2.1);assert.ok(Math.abs(p.z)<8);destinations.add(p.x.toFixed(2));}assert.ok(destinations.size>10);
});
test('AI does not reroll its receiving position every frame',()=>{
 const s=run(api.createMatch('demo',512),230),before=s.players.map(p=>[p.aiX,p.aiZ,p.aiReady]);run(s,4);assert.deepEqual(s.players.map(p=>[p.aiX,p.aiZ,p.aiReady]),before);
});
test('score does not change ball physics or AI ability',()=>{
 const a=run(api.createMatch('demo',921),215),b=structuredClone(a);b.score=[0,6];run(a,45);run(b,45);assert.deepEqual(a.players,b.players);assert.deepEqual(a.ball,b.ball);assert.equal(a.rng,b.rng);
});
test('AI bumps balls already within easy reach without a random forced miss',()=>{
 for(let seed=1;seed<=40;seed++){const s=api.createMatch('solo',seed);s.phase='rally';s.rally=2;s.last=0;s.ball={x:2,y:1.4,z:-5,vx:0,vy:-2,vz:0};api.step(s,1/120);assert.equal(s.last,2);assert.ok(s.ball.vz>0);}
});
test('local and online use identical gameplay rules',()=>{
 const a=api.createMatch('local',112),b=api.createMatch('online',112);for(let n=0;n<2400;n++){const input={0:{x:Math.sin(n/90),z:Math.cos(n/100)},2:{x:Math.cos(n/70),z:Math.sin(n/80)}};api.step(a,1/120,input);api.step(b,1/120,input);}assert.deepEqual(a.ball,b.ball);assert.deepEqual(a.players,b.players);assert.deepEqual(a.score,b.score);
});
test('AI rallies finish naturally while routine serves stay playable',{timeout:20000},()=>{
 const r=batch(api,'demo',Array.from({length:24},(_,i)=>5001+i));assert.equal(r.unfinished,0);assert.ok(r.returnsMedian>=2&&r.returnsMedian<=9,JSON.stringify(r));assert.ok(r.returnsP90<=18,JSON.stringify(r));assert.ok(r.zeroReturnPct<12,JSON.stringify(r));assert.ok(r.wins>2&&r.wins<22,JSON.stringify(r));
});
test('moving and placing shots earns more points than standing still',{timeout:20000},()=>{
 const seeds=Array.from({length:24},(_,i)=>6101+i),idle=batch(api,'idle',seeds),active=batch(api,'attacking',seeds),share=r=>r.points[0]/(r.points[0]+r.points[1]);assert.equal(active.unfinished,0);assert.ok(share(active)>share(idle)+.2);assert.ok(active.returnsMedian>=2&&active.returnsMedian<=10);assert.ok(active.wins>idle.wins);
});
