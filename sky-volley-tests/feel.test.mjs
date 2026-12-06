import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,landing} from '../docs/sky-volley/physics.js';
import {receiveCue,humanPlacement} from '../docs/sky-volley/feel.js';
import {InputState} from '../docs/sky-volley/input.js';

function scene(index=0){
 const s=createMatch('local',41),p=s.players[index];
 Object.assign(s,{phase:'rally',rally:3,last:index===0?2:0,side:1-p.team,touches:1});
 s.players.forEach((q,i)=>{if(i!==index)q.cool=10;});
 s.ball={x:p.x,y:2.3,z:p.z,vx:0,vy:-1,vz:0};return s;
}
test('a fresh jump is not consumed by the first-frame automatic bump',()=>{
 const s=scene();step(s,1/120,{0:{jumpSeq:1}});
 assert.equal(s.last,2,'preserve the reachable ball while the jump rises');
 for(let n=0;n<16&&s.last!==0;n++)step(s,1/120,{0:{jumpSeq:1}});
 assert.equal(s.last,0);assert.equal(s.shotKind,'spike');
});
test('an actual ground-to-air jump earns a clean strike in solo, local and online play',()=>{
 for(const [mode,index] of [['solo',0],['local',0],['local',2],['online',2]]){
  const s=scene(index);s.mode=mode;s.ball.y=3.7;
  for(let n=0;n<80&&s.last!==index;n++)step(s,1/120,{[index]:{jumpSeq:1}});
  assert.equal(s.last,index);assert.equal(s.contact.feedback,'clean');assert.equal(s.highlights.clean[index===0?0:1],1);
  assert.ok(s.players[index].y>.45);assert.ok(s.t<.3);
 }
});
test('low balls and descending jumps keep immediate rescue contacts',()=>{
 const low=scene();low.ball.y=.7;step(low,1/120,{0:{jumpSeq:1}});
 assert.equal(low.last,0);assert.equal(low.contact.feedback,'save');assert.equal(low.highlights.saves[0],1);
 const falling=scene();Object.assign(falling.players[0],{y:.4,vy:-2,jumpAt:0});step(falling,1/120);
 assert.equal(falling.last,0);
 const fast=scene();fast.ball.vz=40;step(fast,1/120,{0:{jumpSeq:1}});
 assert.equal(fast.last,0,'do not wait for a ball that will leave jumping reach');
});
test('released keyboard and touch taps produce identical buffered attacks in both human slots',()=>{
 for(const index of [0,2]){
  const a=scene(index),b=scene(index),keys=new InputState(),touch=new InputState();
  keys.key(index===0?'Space':'Enter',true);keys.key(index===0?'Space':'Enter',false);
  touch.action('jump',true);touch.action('jump',false);
  for(let n=0;n<30;n++){step(a,1/120,{[index]:keys.sample(index===2)});step(b,1/120,{[index]:touch.sample()});}
  assert.deepEqual(a.players,b.players);assert.deepEqual(a.ball,b.ball);assert.equal(a.last,index);assert.equal(a.shotKind,'spike');
  const accepted=a.players[index].jumpAt;
  for(let n=0;n<120;n++)step(a,1/120,{[index]:keys.sample(index===2)});
  assert.equal(a.players[index].jumpAt,accepted,'sequence cannot retrigger');
 }
});
test('depth aiming mirrors the teams and short airborne attacks roll',()=>{
 for(const index of [0,2]){
  const side=index===0?1:-1,depths=[];
  for(const direction of [-1,0,1]){
   const s=scene(index);s.players[index].y=.8;
   step(s,1/120,{[index]:{z:direction*side}});
   depths.push(Math.abs(landing(s.ball).z));
   assert.equal(s.shotKind,direction===-1?'roll':'spike');
   assert.equal(s.contact.feedback,direction===-1?'roll':'spike');
  }
  assert.ok(Math.abs(depths[0]-3)<1e-8&&Math.abs(depths[1]-5.4)<1e-8&&Math.abs(depths[2]-8)<1e-8);
  const short=scene(index),deep=scene(index);
  step(short,1/120,{[index]:{z:-side}});step(deep,1/120,{[index]:{z:side}});
  assert.ok(Math.abs(landing(short.ball).z)<Math.abs(landing(deep.ball).z)-2.5);
 }
});
test('placement has no clock wobble and follows left/right intent',()=>{
 const a=scene(),b=scene();b.t=9;step(a,1/120);step(b,1/120);
 assert.deepEqual(a.ball,b.ball);
 const p=a.players[0];assert.ok(humanPlacement(p,-1).x<humanPlacement(p,0).x&&humanPlacement(p,0).x<humanPlacement(p,1).x);
});
function cleanScene(intent=true){
 const s=scene();s.t=.2;Object.assign(s.players[0],{y:1.05,vy:2,jumpAt:intent?.05:null});
 s.ball.y=3.3;return s;
}
test('centered intentional clean spikes add speed while preserving the chosen landing arc',()=>{
 const clean=cleanScene(),ordinary=cleanScene(false);step(clean,1/120);step(ordinary,1/120);
 assert.equal(clean.contact.feedback,'clean');assert.equal(clean.event,'CLEAN SPIKE');assert.equal(clean.highlights.clean[0],1);
 assert.equal(ordinary.contact.feedback,'spike');assert.equal(ordinary.highlights.clean[0],0);
 assert.ok(Math.abs(clean.ball.vz/ordinary.ball.vz-1.16)<1e-10);
 assert.ok(Math.abs(clean.ball.gravity/ordinary.ball.gravity-1.16**2)<1e-10);
 const a=landing(clean.ball),b=landing(ordinary.ball);assert.ok(Math.abs(a.x-b.x)<1e-8&&Math.abs(a.z-b.z)<1e-8);
 for(const change of [s=>s.ball.x+=1.1,s=>s.ball.y=2.9,s=>s.players[0].jumpAt=-1]){
  const s=cleanScene();change(s);step(s,1/120);assert.notEqual(s.contact.feedback,'clean');
 }
});
test('partner attacks record a combo and third-touch lobs still cross the net',()=>{
 const combo=cleanScene();Object.assign(combo,{last:1,side:0,touches:1,shotKind:'set'});step(combo,1/120);
 assert.equal(combo.contact.feedback,'combo');assert.equal(combo.highlights.combos[0],1);assert.equal(combo.highlights.clean[0],1);
 const third=scene();Object.assign(third,{last:1,side:0,touches:2});step(third,1/120,{0:{lob:true}});
 assert.equal(third.shotKind,'lob');assert.ok(landing(third.ball).z<0);
 assert.equal(third.highlights.bestRally,third.rally);
});
test('receive cue predicts playable-height crossing, remains read-only and survives snapshots',()=>{
 const s=scene();s.ball={x:0,y:5,z:-2,vx:1,vy:1,vz:8};
 const before=JSON.stringify(s),cue=receiveCue(s,0);assert.ok(cue&&cue.z>0&&cue.t>0);
 assert.ok(Math.abs(s.ball.y+s.ball.vy*cue.t-13*cue.t**2/2-2.3)<1e-8);
 assert.equal(JSON.stringify(s),before);assert.deepEqual(receiveCue(JSON.parse(before),0),cue);
 assert.ok(cue.t<landing(s.ball).t,'receiving point arrives before the floor');
 const low=scene();low.ball.y=1;assert.deepEqual(receiveCue(low,0),{x:2,z:5,t:0,ready:true,partner:false,urgent:false});
 low.ball.x=-5;assert.equal(receiveCue(low,0).urgent,true);
});
test('receive cues respect sides, ownership, set partners, pace and malformed input',()=>{
 const s=scene();assert.equal(receiveCue(s,0).ready,true);assert.equal(receiveCue(s,1),null);
 s.players[0].x=.4;s.ball.gravity=100;assert.equal(receiveCue(s,0).ready,false);
 Object.assign(s,{last:1,side:0,shotKind:'set',receivers:[0,2]});assert.equal(receiveCue(s,0).partner,true);
 s.receivers[0]=1;assert.equal(receiveCue(s,0),null);
 s.last=0;assert.equal(receiveCue(s,0),null);
 const away=scene();away.ball.z=-5;assert.equal(receiveCue(away,0),null);
 const invalid=scene();invalid.ball.vx=Infinity;assert.equal(receiveCue(invalid,0),null);
 const paused=scene();paused.phase='point';assert.equal(receiveCue(paused,0),null);
 const coral=scene(2);assert.ok(receiveCue(coral,2));coral.mode='solo';assert.equal(receiveCue(coral,2),null);
 const third=scene(1);third.mode='online';third.last=2;third.humanSlots=[0,2,1];
 assert.ok(receiveCue(third,1));third.humanSlots=[0,2];assert.equal(receiveCue(third,1),null);
 const fourth=scene(3);fourth.mode='online';fourth.humanSlots=[0,2,1,3];assert.ok(receiveCue(fourth,3));
});
test('highlight and jump state continue deterministically through a network snapshot',()=>{
 const a=cleanScene();a.mode='online';step(a,1/120);const b=JSON.parse(JSON.stringify(a));
 for(let n=0;n<180;n++){step(a,1/120);step(b,1/120);}assert.deepEqual(a,b);
});
