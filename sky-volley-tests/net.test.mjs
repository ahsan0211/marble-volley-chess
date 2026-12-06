import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,MOVEMENT,landing} from '../docs/sky-volley/physics.js';
function scene(y=2,side=1){const s=createMatch('local',8);s.phase='rally';s.last=side===1?0:2;s.ball={x:5.8,y,z:side,vx:0,vy:0,vz:-12*side};return s;}
function toNet(s){for(let i=0;i<20;i++){s.players.forEach(p=>p.cool=1);step(s,1/120);if(s.netContact)return s;}return s;}
test('mesh rebounds on either side absorb speed without awarding a point',()=>{
 for(const side of [-1,1]){const s=toNet(scene(2,side));assert.equal(s.netContact.kind,'net');assert.ok(s.ball.vz*side>0);assert.ok(Math.abs(s.ball.vz)<4);assert.deepEqual(s.score,[0,0]);assert.equal(s.phase,'rally');}
});
test('a low tape clip falls back; a high graze continues over',()=>{
 for(const side of [-1,1]){const low=toNet(scene(3.12,side)),high=toNet(scene(3.46,side));assert.equal(low.netContact.kind,'tape');assert.equal(high.netContact.kind,'tape');assert.ok(low.ball.vz*side>0);assert.ok(high.ball.vz*side<0);assert.ok(high.ball.vy>0);assert.deepEqual(high.score,[0,0]);}
});
test('a ball cleanly above the tape crosses without a phantom hit',()=>{const s=toNet(scene(4));assert.equal(s.netContact,undefined);assert.ok(s.ball.z<0);});
test('a fast shot cannot tunnel through the woven net',()=>{const s=scene();s.ball.vz=-100;step(s,.035);assert.equal(s.netContact.kind,'net');assert.ok(s.ball.z>0&&s.ball.vz>0);});
test('teammate can rescue a net rebound while the last hitter cannot double-touch',()=>{
 const s=toNet(scene());s.players.forEach(p=>p.cool=0);s.players[1].x=s.ball.x;s.players[1].z=.9;s.players[1].aiReady=0;s.players[1].aiSeen=s.flight;
 step(s,1/120);assert.equal(s.last,1);assert.equal(s.phase,'rally');assert.ok(s.ball.vz<0);assert.deepEqual(s.score,[0,0]);
});
test('a net rebound that lands awards exactly one point',()=>{
 const s=toNet(scene());for(let i=0;i<120&&s.phase==='rally';i++){s.players.forEach(p=>p.cool=1);step(s,1/120);}
 assert.equal(s.phase,'point');assert.deepEqual(s.score,[0,1]);assert.equal(s.contact.kind,'floor');assert.ok(s.contact.vy<0);
 const id=s.contact.id;for(let i=0;i<30;i++)step(s,1/120);assert.deepEqual(s.score,[0,1]);assert.equal(s.contact.id,id);
});
test('contact events retain position and velocity across multiplayer serialization',()=>{
 const s=toNet(scene());const copy=JSON.parse(JSON.stringify(s));assert.deepEqual(copy.netContact,s.netContact);assert.ok(Object.values(s.netContact).every(v=>typeof v==='string'||Number.isFinite(v)));
 for(let i=0;i<30;i++){step(s,1/120);step(copy,1/120);}assert.deepEqual(copy,s);
});
test('running, diving and AI gain 20 percent; ball flight gains 21 percent without changing the clock',()=>{
 const s=createMatch('local');const x=s.players[0].x;step(s,.02,{0:{x:1}});assert.ok(Math.abs(s.players[0].x-x-8.25*1.08*1.2*.02)<1e-9);
 const before=s.players[0].x;step(s,.02,{0:{x:1,dive:true}});assert.ok(Math.abs(s.players[0].x-before-13.2*1.08*1.2*.02)<1e-9);
 s.timer=.01;step(s,.02);assert.ok(Math.abs(s.ball.gravity-13*(1.08*1.1*1.21)**2)<1e-9);assert.ok(Math.abs(MOVEMENT.ai-5.225*1.08*1.2)<1e-9);
 assert.ok(landing(s.ball).t>1);
});
test('a vertical ball rolls off the tape instead of balancing indefinitely',()=>{
 const s=scene(3.8);s.ball.z=0;s.ball.vz=0;s.ball.vy=-2;
 for(let i=0;i<120*4&&s.phase==='rally';i++){s.players.forEach(p=>p.cool=1);step(s,1/120);}
 assert.equal(s.netContact.kind,'tape');assert.equal(s.phase,'point');assert.equal(s.score[0]+s.score[1],1);
});
