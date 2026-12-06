import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step } from '../docs/sky-volley/physics.js';
const run=(s,n,input)=>{for(let i=0;i<n;i++)step(s,1/120,input);};
test('holding jump performs one jump, then requires release',()=>{
 const s=createMatch('local');run(s,150,{0:{jump:true}});assert.equal(s.players[0].y,0);
 step(s,1/120,{0:{jump:false}});step(s,1/120,{0:{jump:true}});assert.ok(s.players[0].y>0);
});
test('a stationary dive works immediately and moves toward the net',()=>{
 const s=createMatch('local');const z=s.players[0].z;run(s,15,{0:{dive:true}});assert.ok(s.players[0].z<z-1);
});
test('holding dive does not automatically repeat after cooldown',()=>{
 const s=createMatch('local');let starts=0,wasDiving=false;
 for(let n=0;n<360;n++){
  step(s,1/120,{0:{dive:true}});const diving=s.players[0].dive>0;
  if(diving&&!wasDiving)starts++;wasDiving=diving;
 }
 assert.equal(starts,1);assert.equal(s.players[0].dive,0);assert.equal(s.players[0].diveCooldown,0);
 step(s,1/120,{0:{dive:false}});step(s,1/120,{0:{dive:true}});assert.ok(s.players[0].dive>0);
});
test('diagonal movement has the same speed as straight movement',()=>{
 const a=createMatch('local'),b=createMatch('local');run(a,30,{0:{x:1,z:0}});run(b,30,{0:{x:1,z:1}});
 assert.ok(Math.abs((a.players[0].x-2)-Math.hypot(b.players[0].x-2,b.players[0].z-5))<1e-8);
});
test('lob takes priority over an airborne spike',()=>{
 const s=createMatch('local');s.phase='rally';s.last=2;s.players[0].y=.8;
 s.ball={x:2,y:2.3,z:5,vx:0,vy:-1,vz:0};step(s,1/120,{0:{lob:true}});assert.equal(s.event,'HIGH SET');
});
test('sequence numbers preserve a released tap between network frames',()=>{
 const s=createMatch('online');step(s,1/120,{2:{jump:false,jumpSeq:1}});assert.ok(s.players[2].y>0);
 run(s,150,{2:{jump:false,jumpSeq:1}});assert.equal(s.players[2].y,0);
 step(s,1/120,{2:{jump:false,jumpSeq:2}});assert.ok(s.players[2].y>0);
});

import { InputState,bindKeyboard } from '../docs/sky-volley/input.js';
test('both keyboard mappings and simultaneous buttons are independent',()=>{
 const c=new InputState();for(const code of ['KeyA','KeyW','ArrowRight','ArrowDown','Space','Enter','KeyQ','Slash','KeyE','ShiftRight'])c.key(code,true);
 assert.deepEqual([c.sample().x,c.sample().z,c.sample(true).x,c.sample(true).z],[-1,-1,1,1]);
 for(const input of [c.sample(),c.sample(true)])for(const action of ['jump','lob','dive'])assert.equal(input[action],true);
});
test('auto-repeat cannot create extra jumps and released quick taps are retained',()=>{
 const c=new InputState();c.key('Space',true);c.key('Space',true);c.key('Space',false);
 assert.equal(c.sample().jump,false);assert.equal(c.sample().jumpSeq,1);
 const s=createMatch();step(s,1/120,{0:c.sample()});assert.ok(s.players[0].y>0);
});
test('blur/pause reset clears every keyboard and touch action including dive',()=>{
 const c=new InputState();c.key('KeyD',true);c.action('dive',true);c.action('jump',true);c.action('lob',true);c.move(1,1);c.reset();
 const i=c.sample();assert.equal(i.x,0);assert.equal(i.z,0);for(const action of ['jump','lob','dive']){assert.equal(i[action],false);assert.equal(i[action+'Seq'],0);}
});
test('input reset epochs do not replay stale actions and accept a fresh tap',()=>{
 const c=new InputState(),s=createMatch();c.key('Space',true);c.key('Space',false);c.reset();step(s,1/120,{0:c.sample()});assert.equal(s.players[0].y,0);
 c.key('Space',true);step(s,1/120,{0:c.sample()});assert.ok(s.players[0].y>0);
});
test('lobby, typing, and browser shortcuts keep normal keyboard behavior',()=>{
 const target=new EventTarget(),c=new InputState();let active=false,typing=false;
 const doc={activeElement:{matches:()=>typing}};bindKeyboard(target,doc,c,{active:()=>active,pause:()=>{},reset:()=>c.reset()});
 const event=(code,ctrlKey=false)=>Object.assign(new Event('keydown',{cancelable:true}),{code,ctrlKey});
 let e=event('Space');target.dispatchEvent(e);assert.equal(e.defaultPrevented,false);assert.equal(c.sample().jumpSeq,0);
 active=true;typing=true;e=event('Space');target.dispatchEvent(e);assert.equal(e.defaultPrevented,false);
 typing=false;e=event('KeyW',true);target.dispatchEvent(e);assert.equal(e.defaultPrevented,false);
 e=event('ArrowDown');target.dispatchEvent(e);assert.equal(e.defaultPrevented,true);assert.equal(c.sample(true).z,1);
 target.dispatchEvent(new Event('blur'));assert.equal(c.sample(true).z,0);
});
test('touch joystick is circular and a quick touch jump survives release',()=>{
 const c=new InputState();c.move(1,1);assert.ok(Math.abs(Math.hypot(c.sample().x,c.sample().z)-1)<1e-10);
 c.action('jump',true);c.action('jump',false);const s=createMatch();step(s,1/120,{0:c.sample()});assert.ok(s.players[0].y>0);
});
test('airborne jump buffer only triggers close to landing',()=>{
 const s=createMatch();s.players[0].y=.03;s.players[0].vy=-4;step(s,1/120,{0:{jumpSeq:1}});step(s,1/120,{0:{jumpSeq:1}});assert.ok(s.players[0].vy>0);
});
test('airborne contact spikes and grounded contact auto-bumps',()=>{
 for(const [height,event] of [[.8,'POWER SPIKE'],[0,'NICE RETURN']]){const s=createMatch('local');s.phase='rally';s.last=2;s.players[0].y=height;s.ball={x:2,y:2.3,z:5,vx:0,vy:-1,vz:0};step(s,1/120);assert.equal(s.event,event);assert.ok(s.ball.vz<0);}
});
test('left and right movement aim returns to different court positions',()=>{
 const velocities=[];for(const aim of [-1,1]){const s=createMatch('local');s.phase='rally';s.last=2;s.ball={x:2,y:2.3,z:5,vx:0,vy:-1,vz:0};step(s,1/120,{0:{x:aim}});assert.equal(s.last,0);velocities.push(s.ball.vx);}assert.ok(velocities[0]<0&&velocities[1]>0);
});
test('simultaneous jump and dive gives jump priority without an air dash',()=>{
 const s=createMatch();step(s,1/120,{0:{jump:true,dive:true}});assert.ok(s.players[0].y>0);assert.equal(s.players[0].dive,0);
});
test('Mac and Windows arrow controls steer the human in solo/online, without stealing local P2 keys',()=>{
 for(const code of ['ArrowRight','ArrowLeft','ArrowUp','ArrowDown']) {
  const c=new InputState();c.key(code,true);
  const solo=c.sample(false,true),localP1=c.sample(false,false),localP2=c.sample(true);
  assert.deepEqual([solo.x,solo.z],[localP2.x,localP2.z]);assert.deepEqual([localP1.x,localP1.z],[0,0]);
  c.key('Space',true);assert.equal(c.sample(false,true).jump,true);assert.equal(c.sample(true).jump,false);
  c.key(code,false);assert.deepEqual([c.sample(false,true).x,c.sample(false,true).z],[0,0]);
 }
});
test('releasing WASD while its arrow is held does not stop movement',()=>{
 const c=new InputState();c.key('KeyW',true);c.key('ArrowUp',true);c.key('KeyW',false);assert.equal(c.sample(false,true).z,-1);
});
