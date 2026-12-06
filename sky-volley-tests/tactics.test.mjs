import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatch,step,landing,MOVEMENT} from '../docs/sky-volley/physics.js';
import {receiverFor,receiverDecision,positionFor,isIncoming,diveFor,attackChoice,serveChoice} from '../docs/sky-volley/tactics.js';
import {contactPlan} from '../docs/sky-volley/contact-motion.js';
import {animatePlayer} from '../docs/sky-volley/presentation.js';
import {exportedRig,surfaceDistance} from './motion-fixture.mjs';

function reception(){
 const s=createMatch('demo',91);Object.assign(s,{phase:'rally',rally:3,last:2,side:1,touches:1,flight:10,shotKind:'bump',receivers:[0,2]});
 s.ball={x:0,y:2,z:5,vx:0,vy:-4,vz:0};
 for(const p of s.players)Object.assign(p,{aiSeen:10,aiReady:0,aiLandingT:.2,aiX:0,aiZ:p.team===0?5:-5,aiAttack:false,aiDiveAllowed:true});
 return s;
}

test('net rescue assigns the eligible teammate, never the last hitter',()=>{
 const s=createMatch('local',31);s.phase='rally';s.last=0;s.rally=3;s.side=0;s.touches=1;
 Object.assign(s.players[0],{x:0,z:.8,cool:10});Object.assign(s.players[1],{x:5,z:6,cool:10});
 s.ball={x:0,y:2,z:1,vx:0,vy:0,vz:-12};
 for(let n=0;n<12&&!s.netContact;n++)step(s,1/120);
 assert.ok(s.netContact);assert.equal(s.receivers[0],1);assert.equal(s.touches,1);
});

test('one receiver commits while the partner prepares the next touch',()=>{
 const s=reception();Object.assign(s.players[0],{x:0,z:6});Object.assign(s.players[1],{x:-4,z:6});
 const a=positionFor(s,s.players[0],0),b=positionFor(s,s.players[1],1);
 assert.equal(a.role,'receive');assert.equal(a.chase,true);assert.equal(b.role,'setup');assert.equal(b.chase,false);
 assert.ok(b.z<a.z,'partner prepares closer to the net');
 s.side=0;s.last=0;s.shotKind='set';s.receivers[0]=1;
 assert.equal(positionFor(s,s.players[1],1).role,'attack');assert.equal(positionFor(s,s.players[0],0).role,'cover');
});

test('late rescue transfers ownership once and the former receiver covers',()=>{
 const s=reception();s.receiverRead=[10,10];Object.assign(s.players[0],{x:5,z:7});Object.assign(s.players[1],{x:0,z:5.5});
 const choice=receiverDecision(s,0);assert.deepEqual(choice,{index:1,rescue:true});
 s.receivers[0]=choice.index;s.receiverRescue=[10,-1];
 assert.equal(positionFor(s,s.players[0],0).role,'cover');assert.equal(positionFor(s,s.players[0],0).chase,false);
 assert.equal(positionFor(s,s.players[1],1).role,'rescue');assert.equal(positionFor(s,s.players[1],1).chase,true);
 // Even a noisy observer update cannot swap the owner repeatedly this flight.
 s.players[1].aiX=5;s.players[1].aiZ=7;assert.equal(receiverDecision(s,0),null);
});

test('ownership waits for an imperfect read and gives humans a small seam priority',()=>{
 const s=reception();s.mode='local';Object.assign(s.players[0],{x:2,z:5,aiSeen:-1});Object.assign(s.players[1],{x:-2,z:5,aiX:-2,aiReady:.3});
 assert.equal(receiverFor(s,0,{x:0,z:5,t:1}),0);
 assert.equal(receiverDecision(s,0),null);
 s.t=.31;s.ball.x=6; // Actual ball is elsewhere: the cached, noisy estimate wins.
 assert.equal(receiverDecision(s,0).index,1);
 s.last=1;assert.equal(receiverFor(s,0,{x:-2,z:5,t:1}),0);
});

test('outgoing attacks recover to defense; a real net rebound reopens rescue',()=>{
 const s=reception();s.side=0;s.last=0;s.shotKind='bump';s.ball.z=3;s.ball.vz=-8;
 assert.equal(isIncoming(s,0),false);assert.equal(positionFor(s,s.players[1],1).role,'defend');
 s.contact={id:8,kind:'net'};s.netContact={...s.contact};s.ball.vz=2;
 assert.equal(isIncoming(s,0),true);s.receivers[0]=1;assert.equal(positionFor(s,s.players[1],1).role,'rescue');
});

test('opponent set prompts defensive shading, never a partner-set attack read',()=>{
 const s=createMatch('demo',19);Object.assign(s,{phase:'rally',rally:3,last:2,side:1,touches:1,flight:8,shotKind:'set'});
 s.ball={x:3,y:5,z:-4,vx:0,vy:2,vz:-1};step(s,1/120);
 for(const p of s.players.slice(0,2)){assert.equal(p.tactic,'defend');assert.ok(p.aiReady-s.t>=.16);}
});

test('open short space invites a roll; forward defenders and low contacts do not',()=>{
 const s=reception(),p=s.players[2];p.x=0;p.z=-3.4;s.ball.y=3.5;p.aiOpponents=[{x:-3,z:8},{x:3,z:8}];
 const soft=attackChoice(s,p,true,.1,.5);assert.equal(soft.kind,'roll');assert.ok(soft.z>0&&soft.z<4);
 p.aiOpponents=[{x:-3,z:3},{x:3,z:3}];assert.equal(attackChoice(s,p,true,.1,.5).kind,'spike');
 assert.equal(attackChoice(s,p,false,.1,.5).kind,'bump');
 p.aiOpponents=[{x:-3,z:8},{x:3,z:8}];s.ball.y=2.2;assert.notEqual(attackChoice(s,p,true,.1,.5).kind,'roll');
});

test('placement attacks space from the last visible defender sample',()=>{
 const s=reception(),p=s.players[2];p.aiOpponents=[{x:-4,z:4},{x:-4,z:7}];
 const a=attackChoice(s,p,false,.1,.5);assert.ok(a.x>3);
 Object.assign(s.players[0],{x:5,z:5});Object.assign(s.players[1],{x:5,z:8});
 assert.deepEqual(attackChoice(s,p,false,.1,.5),a,'no instant target change from unsampled motion');
 p.aiOpponents=[{x:4,z:4},{x:4,z:7}];assert.ok(attackChoice(s,p,false,.1,.5).x< -3);
});

test('wide defensive spacing invites a varied, playable seam serve',()=>{
 const s=reception(),p=s.players[0];Object.assign(s.players[2],{x:-5,z:-6});Object.assign(s.players[3],{x:5,z:-6});
 const a=serveChoice(s,p,.1),b=serveChoice(s,p,.9);assert.equal(a.kind,'seam');assert.ok(a.x<0&&b.x>0);
 assert.ok(Math.abs(a.x)<2&&a.depth<8);
});

test('a low third touch becomes a high free ball and retains the touch count',()=>{
 const s=createMatch('local',32);Object.assign(s,{phase:'rally',rally:5,last:1,side:0,touches:2});
 Object.assign(s.players[0],{x:0,z:4});s.players.slice(1).forEach(p=>p.cool=3);
 s.ball={x:.2,y:.7,z:4,vx:0,vy:-2,vz:0};step(s,1/120);
 assert.equal(s.last,0);assert.equal(s.touches,3);assert.equal(s.shotKind,'free');assert.equal(s.contact.kind,'bump');assert.equal(s.contact.tactic,'emergency-return');
 assert.ok(landing(s.ball).z<0);assert.ok(s.ball.y+s.ball.vy**2/(2*s.ball.gravity)>7);
});

test('a stretched partner set changes the approach while staying playable',()=>{
 function make(x){const s=createMatch('local',17);Object.assign(s,{phase:'rally',rally:4,last:2,side:1,touches:1});Object.assign(s.players[0],{x:0,z:5});Object.assign(s.players[1],{x:-2,z:4,cool:1});s.ball={x,y:.8,z:5,vx:0,vy:-2,vz:0};step(s,1/120,{0:{lob:true}});return s;}
 const clean=make(.05),stretched=make(1.7);assert.equal(stretched.shotKind,'set');assert.equal(stretched.receivers[0],1);
 assert.ok(stretched.contact.difficulty>clean.contact.difficulty);assert.ok(Math.abs(landing(stretched.ball).x-landing(clean.ball).x)>.2);
 assert.ok(landing(stretched.ball).z>0);assert.match(stretched.event,/SCRAMBLE/);
});

function diveScene(distance=3.5){
 const s=reception();s.mode='solo';s.receivers[0]=1;s.receiverRead=[10,10];s.receiverRescue=[10,-1];
 Object.assign(s.players[0],{x:-6,z:9,cool:5});Object.assign(s.players[1],{x:0,z:5,aiX:distance});
 s.players[2].cool=s.players[3].cool=5;s.ball={x:distance,y:1.2,z:5,vx:0,vy:-3.05,vz:0};return s;
}

test('AI emergency dive uses the player burst, records direction, and can save',()=>{
 const s=diveScene(),p=s.players[1];step(s,1/120);
 assert.ok(p.dive>0);assert.ok(p.diveCooldown>1);assert.equal(p.motion.dive.direction,'left');assert.equal(p.call,'GOT IT!');
 assert.ok(Math.abs(p.x-MOVEMENT.dive/120)<1e-8,'same physical burst as the human');
 for(let n=0;n<60&&s.last!==1&&s.phase==='rally';n++)step(s,1/120);
 assert.equal(s.last,1);assert.equal(s.shotKind,'free');assert.equal(s.phase,'rally');
 const start=p.motion.dive.t;for(let n=0;n<25;n++)step(s,1/120);assert.equal(p.motion.dive.t,start,'cooldown prevents another dive');
});

test('dive decisions respect walking reach, airborne state, serve and unreachable balls',()=>{
 const s=diveScene(),p=s.players[1],plan={chase:true};assert.ok(diveFor(s,p,1,plan));
 for(const [key,value] of [['diveCooldown',.2],['y',.1],['vy',1],['cool',.2]]){const old=p[key];p[key]=value;assert.equal(diveFor(s,p,1,plan),null,key);p[key]=old;}
 p.aiX=1;assert.equal(diveFor(s,p,1,plan),null);p.aiX=7;assert.equal(diveFor(s,p,1,plan),null);
 p.aiX=3.5;s.shotKind='serve';assert.equal(diveFor(s,p,1,plan),null);
 const miss=diveScene(6.5);for(let n=0;n<100&&miss.phase==='rally';n++)step(miss,1/120);
 assert.equal(miss.last,2);assert.deepEqual(miss.score,[0,1]);
});

test('a prone player cannot collect a high ball behind them when the dive burst expires',()=>{
 function scene(age){const s=createMatch('local',12),p=s.players[0];Object.assign(s,{t:age,phase:'rally',rally:4,last:2,side:1,touches:1,shotKind:'bump'});Object.assign(p,{x:0,z:5,dive:Math.max(0,.28-age),diveX:0,diveZ:-1,diveCooldown:1.1-age,motion:{dive:{t:0,dx:0,dz:-1,direction:'forward',facing:Math.PI}}});s.players.slice(1).forEach(p=>p.cool=5);s.ball={x:0,y:2.4,z:6,vx:0,vy:-1,vz:0};return s;}
 for(const age of [.27,.30,.50,.70]){const s=scene(age);step(s,1/120);assert.equal(s.last,2,'no phantom contact at '+age);}
 const recovered=scene(.95);step(recovered,1/120);assert.equal(recovered.last,0,'ordinary reception resumes after standing');
 const jump=scene(.35);step(jump,1/120,{0:{jump:true}});assert.ok(jump.players[0].y>0);assert.equal(jump.last,0,'jump can interrupt recovery and reach the ball');
});

test('a third-touch net rebound cannot grant an extra touch',()=>{
 const s=createMatch('local',9);Object.assign(s,{phase:'rally',rally:5,last:0,side:0,touches:3});
 s.ball={x:0,y:1.9,z:.8,vx:0,vy:0,vz:-12};s.players.forEach(p=>p.cool=2);
 for(let n=0;n<20&&!s.netContact;n++)step(s,1/120);
 const p=s.players[1];Object.assign(p,{x:s.ball.x,z:.9,cool:0,aiSeen:s.flight,aiReady:0});
 step(s,1/120);assert.equal(s.phase,'point');assert.deepEqual(s.score,[0,1]);assert.match(s.event,/FOUR TOUCHES/);
});

test('roll contacts use a connected Blender palm and a softer release than spikes',()=>{
 for(let i=0;i<4;i++){
  const s=createMatch('local'),p=s.players[i];Object.assign(p,{x:0,z:i<2?4:-4,y:.8,pose:.55,poseKind:'roll'});s.t=1;s.phase='rally';s.last=i;
  const c={id:1,player:i,kind:'spike',action:'roll',t:1,x:.2,y:3.3,z:p.z+(i<2?-.5:.5),vx:1,vy:6,vz:i<2?-7:7};
  s.contact=c;s.ball={...c};p.motion={stroke:{...c}};const m=exportedRig(i);animatePlayer(m,p,s,1/60,i);m.updateMatrixWorld(true);
  assert.ok(Math.abs(surfaceDistance(m,'PalmContactR',c)-.335)<.06,'roll palm for player '+i);assert.equal(m.userData.action.kind,'roll');
  s.t+=.2;const roll=contactPlan(s,p,i,c),spike=contactPlan(s,p,i,{...c,action:'spike'});assert.ok(roll.point.y>spike.point.y+.5);
 }
});

test('tactical ownership, calls and motion survive a network snapshot deterministically',()=>{
 const a=diveScene();for(let n=0;n<15;n++)step(a,1/120);const b=JSON.parse(JSON.stringify(a));
 for(let n=0;n<300;n++){step(a,1/120);step(b,1/120);}assert.deepEqual(b,a);
});
