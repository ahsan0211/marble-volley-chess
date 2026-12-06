import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../docs/sky-volley/vendor/three.module.js';
import {preparePlayer,animatePlayer} from '../docs/sky-volley/presentation.js';
import {createMatch,step} from '../docs/sky-volley/physics.js';
import {movementPlan} from '../docs/sky-volley/movement.js';

// Reconstruct the exact exported pivot transforms, without a DOM/image decoder.
function exportedRig(index=0,file='sky-volley.glb'){
 const bytes=readFileSync(new URL('../docs/sky-volley/assets/'+file,import.meta.url));
 const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
 const build=n=>{const a=json.nodes[n],o=a.mesh===undefined?new T.Group():new T.Mesh();o.name=a.name||'';if(a.translation)o.position.fromArray(a.translation);if(a.rotation)o.quaternion.fromArray(a.rotation);if(a.scale)o.scale.fromArray(a.scale);for(const child of a.children||[])o.add(build(child));return o;};
 const names=['PLAYER_MINT','PLAYER_MINT_ALT','PLAYER_CORAL','PLAYER_CORAL_ALT'];
 const m=build(json.nodes.findIndex(n=>n.name===names[index]));m.scale.setScalar(index%2?.96:1);preparePlayer(m,index);return m;
}
function contactState(kind='bump',index=0,point={x:0,y:2.45,z:4.4}){
 const s=createMatch('local'),p=s.players[index];Object.assign(p,{x:0,y:0,z:index<2?5:-5,dx:0,dz:0,pose:.55,poseKind:kind});
 s.t=1;s.phase='rally';s.last=index;s.ball={...point,vx:0,vy:8,vz:index<2?-8:8};
 s.contact={id:1,player:index,kind,t:1,...point,vx:0,vy:8,vz:index<2?-8:8};return s;
}
function distance(m,name,point){m.updateMatrixWorld(true);return m.userData.rig[name].getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(point.x,point.y,point.z));}

test('all four full/lite Blender players bind articulated hands and contact sockets',()=>{
 for(const file of ['sky-volley.glb','sky-volley-lite.glb'])for(let i=0;i<4;i++){
  const m=exportedRig(i,file),r=m.userData.rig;
  for(const side of ['L','R']){
   assert.ok(r['Hand'+side],file+' hand pivot');assert.equal(r['Hand'+side].parent,r['Forearm'+side]);
   assert.equal(r['Fingers'+side].parent,r['Hand'+side]);assert.equal(r['PalmContact'+side].parent,r['Hand'+side]);
   assert.equal(r['BumpContact'+side].parent,r['Forearm'+side]);
  }
 }
});
test('bump forearms actually meet the ball surface, including assisted lateral reaches',()=>{
 for(const x of [0,1.3,-1.3]){const m=exportedRig(),s=contactState('bump',0,{x,y:2.45,z:4.4});
  animatePlayer(m,s.players[0],s,1/60,0);
  for(const side of ['L','R'])assert.ok(distance(m,'BumpContact'+side,s.contact)<.39,'forearm-ball gap at x '+x);
  assert.ok(Math.hypot(m.position.x-s.players[0].x,m.position.z-s.players[0].z)<=1.21,'bounded visual lunge');
 }
});
test('both palms cup a high set on either team, including smaller partner models',()=>{
 for(let i=0;i<4;i++){const m=exportedRig(i),s=contactState('set',i,{x:.25,y:2.6,z:i<2?4.6:-4.6});
  animatePlayer(m,s.players[i],s,1/60,i);
  for(const side of ['L','R'])assert.ok(distance(m,'PalmContact'+side,s.contact)<.4,'set hand gap for player '+i);
 }
});
test('spike connects the hitting palm before its follow-through',()=>{
 const m=exportedRig(),s=contactState('spike',0,{x:.3,y:3.4,z:4.65});s.players[0].y=.85;
 animatePlayer(m,s.players[0],s,1/60,0);assert.ok(distance(m,'PalmContactR',s.contact)<.39);
 const at=m.userData.rig.HandR.getWorldPosition(new T.Vector3());
 for(let n=0;n<18;n++){s.t+=1/60;animatePlayer(m,s.players[0],s,1/60,0);}
 const after=m.userData.rig.HandR.getWorldPosition(new T.Vector3());assert.ok(after.distanceTo(at)>.15,'visible follow-through');
});
test('high contacts stay clear of the face and setting palms face the ball',()=>{
 for(const kind of ['bump','set','spike','serve']){const m=exportedRig(),s=contactState(kind,0,{x:.1,y:2.6,z:4.6});
  animatePlayer(m,s.players[0],s,1/60,0);m.updateMatrixWorld(true);
  assert.ok(distance(m,'Head',s.contact)>.71,kind+' must not intersect the head');
  if(kind==='set')for(const side of ['L','R']){const r=m.userData.rig,at=r['PalmContact'+side].getWorldPosition(new T.Vector3());
   const normal=new T.Vector3(0,0,1).transformDirection(r['Hand'+side].matrixWorld),toward=new T.Vector3(s.contact.x,s.contact.y,s.contact.z).sub(at).normalize();
   assert.ok(normal.dot(toward)>.7,'palm faces the ball, not the back of the hand');
  }
 }
});
test('a receiver prepares before a descending ball makes contact',()=>{
 const m=exportedRig(),s=contactState();s.contact=null;s.last=2;s.players[0].pose=0;s.ball={x:0,y:3.3,z:4.6,vx:0,vy:-6,vz:0};
 const before=m.userData.rig.ArmL.quaternion.clone();animatePlayer(m,s.players[0],s,.05,0);
 assert.ok(before.angleTo(m.userData.rig.ArmL.quaternion)>.2,'anticipatory arm lift');
});
test('contact animation is state-pure, finite at low contacts, and safe while paused',()=>{
 for(const y of [.35,1,2.6]){const m=exportedRig(),s=contactState('bump',0,{x:1.7,y,z:4.6});s.players[0].dive=y<1?.2:0;
  const before=JSON.stringify(s);animatePlayer(m,s.players[0],s,.016,0);assert.equal(JSON.stringify(s),before);
  assert.ok(Object.values(m.userData.rig).every(o=>o.matrix.elements.every(Number.isFinite)));
  const transforms=()=>JSON.stringify([m.position.toArray(),m.quaternion.toArray(),...Object.values(m.userData.rig).map(o=>o.quaternion.toArray())]);
  const paused=transforms();animatePlayer(m,s.players[0],s,0,0);assert.equal(transforms(),paused);
 }
});
test('extended-hand diving saves reach low balls without clipping the head or court',()=>{
 for(const y of [.4,.8,1.1]){const m=exportedRig(),s=contactState('bump',0,{x:.5,y,z:3.45});s.players[0].dive=.2;
  animatePlayer(m,s.players[0],s,1/60,0);m.updateMatrixWorld(true);
  for(const side of ['L','R']){
   assert.ok(distance(m,'PalmContact'+side,s.contact)<.44,'diving hand contact at '+y);
   const sole=m.userData.rig['Shin'+side].localToWorld(new T.Vector3(0,-.562,.08));assert.ok(sole.y>-.04,'sole above court');
  }
  assert.ok(distance(m,'Head',s.contact)>.71,'diving ball stays clear of face');
 }
});
test('a subsequent net event does not erase the hitter follow-through; a new match does',()=>{
 const m=exportedRig(),s=contactState('spike');animatePlayer(m,s.players[0],s,.016,0);
 s.t+=.05;s.contact={...s.contact,id:2,player:-1,kind:'net'};animatePlayer(m,s.players[0],s,.016,0);
 assert.equal(m.userData.stroke.kind,'spike');
 const fresh=createMatch('solo');animatePlayer(m,fresh.players[0],fresh,.016,0);assert.equal(m.userData.stroke,null);
});
test('real seeded rallies keep ordinary contact surfaces connected',()=>{
 const models=Array.from({length:4},(_,i)=>exportedRig(i));let hits=0,standing=0,dives=0,maxGap=0,worst;
 for(let seed=1;seed<=11;seed++){
  const s=createMatch('demo',seed);let id=0;
  for(let n=0;n<40000&&s.phase!=='over';n++){
   step(s,1/120);
   // Include locomotion/turning at the actual 20 Hz snapshot cadence. Sampling
   // only contacts would start a dive from an unrelated, stale body direction.
   if(n%6===0)for(let j=0;j<4;j++)animatePlayer(models[j],s.players[j],s,.05,j);
   const c=s.contact;if(c?.id===id||!(c?.player>=0))continue;id=c.id;
   const i=c.player,m=models[i],p=s.players[i];if(m.userData.time!==s.t)animatePlayer(m,p,s,Math.min(.05,s.t-m.userData.time),i);m.updateMatrixWorld(true);
   const fall=movementPlan(s,p),diving=p.dive>0||!!fall;
   const sides=fall&&fall.direction!=='forward'?[fall.lead]:c.kind==='spike'||c.kind==='serve'?['R']:['L','R'],socket=c.kind==='bump'&&!diving?'BumpContact':'PalmContact';
   if(diving)dives++;else standing++;
   const gap=Math.max(...sides.map(side=>distance(m,socket+side,c)-.335));if(gap>maxGap){maxGap=gap;worst={kind:c.kind,height:c.y-p.y,player:i,gap,fall:fall?.direction,age:fall?.age,distance:Math.hypot(c.x-p.x,c.z-p.z)};}hits++;
  }
 }
 assert.ok(hits>350);assert.ok(standing>300);assert.ok(dives>0,'seeded matches exercise new AI saves');assert.ok(maxGap<.12,JSON.stringify({hits,standing,dives,maxGap,worst}));
});
