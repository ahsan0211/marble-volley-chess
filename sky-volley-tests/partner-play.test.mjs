import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,landing,step} from '../docs/sky-volley/physics.js';

const setup=(mode='local')=>{
 const s=createMatch(mode,41);s.phase='rally';s.rally=2;s.last=2;s.side=1;s.touches=1;
 s.ball={x:2,y:2.3,z:5,vx:0,vy:-1,vz:0};return s;
};

test('lob control sets the first or second touch to the same-side partner',()=>{
 for(const play of [{side:1,touches:1,last:2,expected:1},{side:0,touches:1,last:1,expected:2}]){
  const s=setup();Object.assign(s,play);
  step(s,1/120,{0:{lob:true}});
  const land=landing(s.ball);
  assert.equal(s.shotKind,'set');assert.equal(s.last,0);assert.equal(s.touches,play.expected);
  assert.equal(s.receivers[0],1);assert.ok(land.z>1.5);assert.ok(Math.abs(land.x-s.players[1].x)<1e-8);
  assert.equal(s.event,'HIGH SET');
 }
});

test('AI teammate approaches a human set, jumps and attacks it across the net',()=>{
 const s=setup();step(s,1/120,{0:{lob:true}});
 for(let n=0;n<360&&s.last!==1;n++)step(s,1/120);
 assert.equal(s.last,1);assert.equal(s.shotKind,'spike');assert.equal(s.touches,2);
 assert.ok(landing(s.ball).z<0);assert.match(s.event,/POWER SPIKE/);
});

test('third touch goes over the net instead of creating an illegal partner set',()=>{
 const s=setup();s.side=0;s.touches=2;s.last=1;
 step(s,1/120,{0:{lob:true}});
 assert.equal(s.last,0);assert.equal(s.touches,3);assert.equal(s.shotKind,'lob');
 assert.ok(landing(s.ball).z<0);
});

test('AI uses partner sets sometimes while still returning other first touches',()=>{
 let sets=0,returns=0;
 for(let seed=1;seed<=48;seed++){
  const s=createMatch('solo',seed);s.phase='rally';s.rally=2;s.last=0;s.side=0;s.touches=1;
  s.ball={x:2,y:1.4,z:-5,vx:0,vy:-2,vz:0};step(s,1/120);
  if(s.shotKind==='set')sets++;else if(s.ball.vz>0)returns++;
 }
 assert.ok(sets>=8&&sets<=32,{sets,returns});assert.ok(returns>=12,{sets,returns});
});
