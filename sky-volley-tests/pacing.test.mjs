import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../docs/sky-volley/physics.js';
import {pacingBatch} from './helpers/pacing-sim.mjs';
const setup=(rally=1)=>{
 const s=api.createMatch('local',17);s.phase='rally';s.rally=rally;s.last=2;
 s.ball={x:2,y:2.3,z:5,vx:0,vy:-1,vz:0};return s;
};
test('opening serve gives a short ready moment and launches within 1.06 seconds',()=>{
 const s=api.createMatch('local');
 for(let n=0;n<120;n++)api.step(s,1/120);
 assert.equal(s.phase,'serve');assert.deepEqual(s.score,[0,0]);
 for(let n=0;n<7;n++)api.step(s,1/120);
 assert.equal(s.phase,'rally');assert.equal(s.rally,1);
});
test('a point remains readable then the next serve launches in 1.6 seconds',()=>{
 const s=setup();s.ball={x:6,y:.34,z:9,vx:0,vy:-4,vz:0};api.step(s,1/120);
 assert.equal(s.phase,'point');const score=[...s.score];
 for(let n=0;n<108;n++)api.step(s,1/120);
 assert.equal(s.phase,'point');assert.deepEqual(s.score,score);
 for(let n=0;n<12;n++)api.step(s,1/120);
 assert.equal(s.phase,'serve');assert.match(s.event,/TO SERVE/);assert.deepEqual(s.score,score);
 for(let n=0;n<74;n++)api.step(s,1/120);
 assert.equal(s.phase,'rally');assert.equal(s.rally,1);assert.deepEqual(s.score,score);
});
test('either team can win the deciding point at 6–6',()=>{
 for(const team of [0,1]){
  const s=api.createMatch();s.phase='rally';s.score=[6,6];s.last=team*2;
  s.ball={x:6,y:.34,z:team===0?-9:9,vx:0,vy:-4,vz:0};api.step(s,1/60);
  assert.equal(s.phase,'over');assert.equal(s.score[team],7);assert.equal(s.score[1-team],6);
  const score=[...s.score];for(let n=0;n<300;n++)api.step(s,1/120);assert.deepEqual(s.score,score);
 }
});
test('elapsed time and rally count alone never end a match or award a point',()=>{
 const s=api.createMatch();s.phase='rally';s.score=[6,6];s.t=600;s.rally=1000;
 s.ball={x:0,y:8,z:5,vx:0,vy:0,vz:0};api.step(s,1/120);
 assert.equal(s.phase,'rally');assert.deepEqual(s.score,[6,6]);assert.ok(s.t>600);
});
test('faster late-rally returns preserve the landing target and clear the net',()=>{
 const early=setup(),late=setup(16);api.step(early,1/120);api.step(late,1/120);
 const a=api.landing(early.ball),b=api.landing(late.ball);
 assert.ok(b.t<a.t*.65);assert.ok(Math.abs(a.x-b.x)<1e-8&&Math.abs(a.z-b.z)<1e-8);
 const ball=late.ball,t=-ball.z/ball.vz;
 assert.ok(ball.y+ball.vy*t-ball.gravity*t*t/2>=3.6);
});
test('each serve resets the rally pace after a long exchange',()=>{
 const s=api.createMatch();s.phase='point';s.timer=.01;s.rally=30;s.ball.gravity=40;
 api.step(s,.02);assert.equal(s.phase,'rally');assert.equal(s.rally,1);assert.ok(Math.abs(s.ball.gravity-13*api.MOVEMENT.ball**2)<1e-10);
});
test('jumping and diving retain rescue reach as automatic bumps become more precise',()=>{
 for(const action of ['ground','jump','dive']){
  const s=setup(16);s.ball.x=3.5;s.ball.gravity=39.8125;
  if(action==='jump')s.players[0].y=.8;
  if(action==='dive')s.players[0].dive=.2;
  api.step(s,1/120);
  assert.equal(s.last===0,action!=='ground',action);
 }
});
test('long-rally lobs still buy more time than ordinary bumps',()=>{
 const bump=setup(14),lob=setup(14);api.step(bump,1/120);api.step(lob,1/120,{0:{lob:true}});
 assert.ok(api.landing(lob.ball).t>api.landing(bump.ball).t+.1);
});
test('evenly matched multiplayer controllers usually finish within a five-minute break',{timeout:20000},()=>{
 for(const kind of ['delayed','steady','attacking']){
  const r=pacingBatch(api,{mode:'local',kind},Array.from({length:24},(_,i)=>3001+i));
  assert.equal(r.unfinished,0);assert.ok(r.p95Seconds<=300,JSON.stringify({kind,...r}));
  assert.ok(r.medianReturns>=2&&r.medianReturns<=10,JSON.stringify({kind,...r}));
  assert.ok(r.zeroReturnPercent<5,JSON.stringify({kind,...r}));
 }
});
