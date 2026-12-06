import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../docs/sky-volley/vendor/three.module.js';
import {fallDirection,movementPlan,ACTIONS} from '../docs/sky-volley/movement.js';
import {createMatch,step} from '../docs/sky-volley/physics.js';
import {animatePlayer} from '../docs/sky-volley/presentation.js';
import {exportedRig,motionFrames,surfaceDistance,soleHeights} from './motion-fixture.mjs';

test('real dive inputs select distinct body-local directions for both teams',()=>{
 for(const i of [0,2])for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
  const s=createMatch('local'),p=s.players[i];step(s,1/120,{[i]:{x:dx,z:dz,dive:true}});
  assert.equal(p.motion.dive.direction,fallDirection(dx,dz,p.team));assert.equal(p.dive>0,true);
  const serialized=JSON.parse(JSON.stringify(s));assert.deepEqual(movementPlan(s,p),movementPlan(serialized,serialized.players[i]));
 }
});
test('four falls have signed distinct body tilt, five phases and complete recovery',()=>{
 for(let i=0;i<4;i++)for(const direction of ['left','right','forward','backward']){
  const frames=motionFrames('fall-'+direction,i),at=frames.reduce((a,b)=>Math.abs(a.t-.36)<Math.abs(b.t-.36)?a:b),end=frames.at(-1);
  const phases=new Set(frames.map(f=>f.phase));for(const p of ['drive','reach','absorb','gather','recover'])assert.ok(phases.has(p),direction+' '+p);
  if(direction==='left')assert.ok(at.model.rotation.z>.9);
  if(direction==='right')assert.ok(at.model.rotation.z<-.9);
  if(direction==='forward')assert.ok(at.model.rotation.x>1);
  if(direction==='backward')assert.ok(at.model.rotation.x<-.9);
  assert.ok(Math.abs(end.model.rotation.x)<.04&&Math.abs(end.model.rotation.z)<.04,direction+' returns upright');
 }
});
test('directional saves reach with the leading hand and keep shoes above the floor',()=>{
 for(let i=0;i<4;i++)for(const direction of ['left','right','forward','backward']){
  const frames=motionFrames('fall-'+direction,i),contact=frames.find(f=>Math.abs(f.t-.15)<.001),side=direction==='left'?'L':'R';
  assert.ok(surfaceDistance(contact.model,'PalmContact'+side,contact.state.contact)<.46,`${i} ${direction} palm distance ${surfaceDistance(contact.model,'PalmContact'+side,contact.state.contact)}`);
  const min=Math.min(...frames.flatMap(f=>soleHeights(f.model)));assert.ok(min>-.045,`${i} ${direction} sole ${min}`);
 }
});
test('set extends both hands upward with knee release and a different path from bump',()=>{
 const set=motionFrames('set'),bump=motionFrames('bump'),nearest=(frames,t)=>frames.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b);
 const height=f=>['L','R'].reduce((sum,side)=>sum+f.model.userData.rig['PalmContact'+side].getWorldPosition(new T.Vector3()).y,0)/2;
 const rise=height(nearest(set,.20))-height(nearest(set,0));assert.ok(rise>.18,'visible upward extension: '+rise);
 const knee=f=>Math.abs(f.model.userData.rig.ShinL.rotation.x);
 assert.ok(knee(nearest(set,0))>knee(nearest(set,.2))+.05,'knees straighten through release');
 assert.ok(height(nearest(set,.2))>height(nearest(bump,.2))+.25,'different set vs forearm trajectory');
});
test('recovery never disables steering and a new jump interrupts the floor pose',()=>{
 const s=createMatch('local'),p=s.players[0];step(s,1/120,{0:{x:1,dive:true}});
 for(let n=0;n<38;n++)step(s,1/120);const before=p.x;
 step(s,1/120,{0:{x:-1,jump:true}});assert.ok(p.x<before);assert.ok(p.y>0);
 assert.equal(movementPlan(s,p),null);
});
test('persistent contact event includes incoming/outgoing motion and survives a net event',()=>{
 const s=createMatch('demo',3);for(let n=0;n<2000&&!s.contact;n++)step(s,1/120);
 const i=s.contact.player,p=s.players[i],c=p.motion.stroke;assert.ok(c.incoming);assert.ok(c.origin);assert.equal(c.player,i);
 s.contact={id:c.id+1,kind:'net',player:-1,t:s.t};s.t+=.03;
 const m=exportedRig(i);animatePlayer(m,p,JSON.parse(JSON.stringify(s)),1/60,i);assert.equal(m.userData.stroke.id,c.id);
});
test('complete directional clips remain finite, state-pure and frozen on pause',()=>{
 const s=createMatch(),p=s.players[0],m=exportedRig();p.motion={dive:{t:0,direction:'left',facing:Math.PI}};
 for(let n=0;n<100;n++){s.t=n/120;const json=JSON.stringify(s);animatePlayer(m,p,s,1/120,0);assert.equal(JSON.stringify(s),json);m.updateMatrixWorld(true);assert.ok(Object.values(m.userData.rig).every(o=>o.matrixWorld.elements.every(Number.isFinite)));}
 const before=m.quaternion.toArray();animatePlayer(m,p,s,0,0);assert.deepEqual(m.quaternion.toArray(),before);
 assert.ok(ACTIONS['fall-backward'].duration<1);
});

test('early saves triggered through real controls still connect after motion smoothing',()=>{
 for(const index of [0,2])for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
  const s=createMatch('local'),p=s.players[index],m=exportedRig(index);Object.assign(p,{x:0,z:index===0?(dz>0?3:7):(dz<0?-3:-7)});
  s.phase='rally';s.rally=2;s.last=index===0?2:0;s.side=1-p.team;s.ball={x:p.x+dx*3.2,y:1.5,z:p.z+dz*3.2,vx:0,vy:-3,vz:0};let hit=false;
  for(let n=0;n<50;n++){
   s.players.forEach((q,j)=>{if(j!==index)q.cool=5;});step(s,1/120,{[index]:{x:dx,z:dz,dive:n===0}});animatePlayer(m,p,s,1/120,index);
   if(s.contact?.player===index){hit=true;const side=p.motion.dive.direction==='left'?'L':'R';assert.ok(Math.abs(surfaceDistance(m,'PalmContact'+side,s.contact)-.335)<.10);break;}
  }assert.ok(hit,'the input-driven save must actually occur');
 }
});
test('full clips have bounded visual root motion and no shoe penetration',()=>{
 for(const kind of ['fall-left','fall-right','fall-forward','fall-backward','set','bump','spike']){
  const frames=motionFrames(kind,0,120);
  assert.ok(Math.min(...frames.flatMap(f=>soleHeights(f.model)))>-.01,kind+' shoes');
  for(let j=1;j<frames.length;j++){const a=frames[j-1],b=frames[j],p=b.state.players[0],q=a.state.players[0];
   const delta=b.model.position.clone().sub(a.model.position).sub(new T.Vector3(p.x-q.x,p.y-q.y,p.z-q.z));assert.ok(delta.length()<.10,kind+' body jump at '+b.t);
  }
 }
});
test('lateral low receptions use a wider planted lunge on the correct side',()=>{
 for(const x of [-1.25,1.25]){const s=createMatch('local'),p=s.players[2],m=exportedRig(2);Object.assign(p,{x:0,z:-5,pose:.55});
  s.t=1;s.phase='rally';s.last=2;s.contact={id:1,player:2,t:1,kind:'bump',x,y:1.8,z:-4.5,vx:0,vy:9,vz:7};s.ball={...s.contact};
  animatePlayer(m,p,s,1/60,2);assert.equal(m.userData.action.kind,x<0?'lunge-left':'lunge-right');assert.ok(Math.min(...soleHeights(m))>-.01);
  for(const side of ['L','R'])assert.ok(Math.abs(surfaceDistance(m,'BumpContact'+side,s.contact)-.335)<.12);
 }
});
test('20 Hz snapshots retain a bounded continuous pose clock without modifying state',()=>{
 const s=createMatch(),p=s.players[0],m=exportedRig();p.motion={dive:{t:0,direction:'forward',facing:Math.PI}};s.t=.1;
 animatePlayer(m,p,s,1/60,0);const first=m.rotation.x,before=JSON.stringify(s);
 animatePlayer(m,p,s,1/60,0);assert.ok(m.rotation.x>first);for(let n=0;n<9;n++)animatePlayer(m,p,s,1/60,0);
 assert.ok(Math.abs(m.userData.renderTime-.15)<1e-9);assert.equal(JSON.stringify(s),before);
});

test('turning into a directional dive does not snap the body yaw',()=>{
 const s=createMatch(),p=s.players[0],m=exportedRig();m.rotation.y=.8;p.motion={dive:{t:0,direction:'left',facing:Math.PI}};s.t=.03;
 const before=m.rotation.y;animatePlayer(m,p,s,1/60,0);assert.ok(Math.abs(m.rotation.y-before)<.5);assert.ok(m.rotation.y>before);
});
