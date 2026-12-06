import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step} from '../docs/sky-volley/physics.js';
import {receiveCue} from '../docs/sky-volley/feel.js';
import {cameraBlend} from '../docs/sky-volley/render-policy.js';
import {readFileSync} from 'node:fs';
import * as THREE from '../docs/sky-volley/vendor/three.module.js';

test('camera matrices are current before player labels project in the same frame',()=>{
 const source=readFileSync(new URL('../docs/sky-volley/game.js',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('function updateCamera('),source.indexOf('new GLTFLoader().load'));
 const camera=new THREE.PerspectiveCamera(40,1,.1,200);
 new Function('THREE','innerWidth','started','camera','cameraBlend',body+';updateCamera(false,.2);')(THREE,1280,true,camera,cameraBlend);
 const expected=new THREE.Matrix4().compose(camera.position,camera.quaternion,camera.scale).invert();
 assert.ok(expected.elements.every((value,i)=>Math.abs(value-camera.matrixWorldInverse.elements[i])<1e-10));
});

test('camera transition covers the same distance across different frame rates',()=>{
 const residual=hz=>{let x=1;for(let n=0;n<hz;n++)x*=1-cameraBlend(1/hz);return x;};
 for(const hz of [10,15,30,120])assert.ok(Math.abs(residual(hz)-residual(60))<1e-12);
 assert.ok(residual(10)<.07);assert.equal(cameraBlend(0),0);assert.equal(cameraBlend(-1),0);
});

function scene(){
 const s=createMatch('local',41);Object.assign(s,{phase:'rally',rally:3,last:2,side:1,touches:1});
 s.players.forEach((p,i)=>p.cool=i===0?0:10);
 s.ball={x:2,y:1,z:5,vx:0,vy:-2,vz:0};return s;
}
test('floor contact precedes a late automatic save and preserves the OUT winner',()=>{
 const s=scene();Object.assign(s.players[0],{x:6.55,cool:.004});
 s.ball={x:7.1,y:.34,z:5,vx:0,vy:-4,vz:0};
 step(s,1/120);
 assert.deepEqual(s.score,[1,0]);assert.equal(s.last,2);assert.equal(s.contact.kind,'floor');
 assert.deepEqual(s.highlights,{bestRally:0,clean:[0,0],saves:[0,0],combos:[0,0]});
});
test('neutral missing online input does not replay an accepted action sequence',()=>{
 for(const jump of [false,true]){
  const s=createMatch('online',41),packet={jump,jumpSeq:1,epoch:1};
  for(let n=0;n<125;n++)step(s,1/120,{2:packet});
  const accepted=s.players[2].jumpAt;assert.equal(s.players[2].y,0);
  step(s,1/120,{2:{}});assert.equal(s.players[2].inputEpoch,1);assert.equal(s.players[2].jumpSeq,1);
  step(s,1/120,{2:packet});assert.equal(s.players[2].jumpAt,accepted);assert.equal(s.players[2].y,0);
  step(s,1/120,{2:{jump:false,jumpSeq:0,epoch:2}});
  step(s,1/120,{2:{jump:false,jumpSeq:1,epoch:2}});assert.ok(s.players[2].y>0,'explicit reset accepts a fresh tap');
 }
});
test('a low rising ball retains its immediate jump rescue contact',()=>{
 const s=scene();s.ball.y=.7;s.ball.vy=12;
 step(s,1/120,{0:{jump:true,jumpSeq:1}});
 assert.equal(s.last,0);assert.equal(s.contact.feedback,'save');
});
test('receive readiness accounts for cooldown at arrival without mutating the state',()=>{
 const s=scene();s.players[0].cool=.5;const before=JSON.stringify(s);
 assert.equal(receiveCue(s,0).ready,false);assert.equal(receiveCue(s,0).urgent,true);
 assert.equal(JSON.stringify(s),before);
 s.ball.y=5;s.ball.vy=0;
 assert.ok(receiveCue(s,0).t>.5);assert.equal(receiveCue(s,0).ready,true,'cooldown ends before a later reception');
});
test('receive readiness follows the actual dive reach and recovery restrictions',()=>{
 const s=scene();s.t=.4;
 s.players[0].motion={dive:{t:0,dx:0,dz:-1,direction:'forward',facing:Math.PI}};
 assert.equal(receiveCue(s,0).ready,false,'under-body recovery contacts are invalid');
 s.ball.z=4.5;
 assert.equal(receiveCue(s,0).ready,true,'a legal forward low recovery contact remains ready');
 s.ball.y=2.4;
 assert.equal(receiveCue(s,0).ready,false,'head-high recovery contacts are invalid');
 s.players[0].motion.dive.t=-1;assert.equal(receiveCue(s,0).ready,true,'fully recovered players receive normally');
});
test('normal airborne receiving readiness stays available',()=>{
 const s=scene();Object.assign(s.players[0],{y:.8,vy:2});s.ball.y=2.3;
 s.players[0].motion={dive:{t:0,dx:0,dz:-1,direction:'forward',facing:Math.PI}};
 assert.equal(receiveCue(s,0).ready,true,'a jump interrupts old dive recovery');
});
