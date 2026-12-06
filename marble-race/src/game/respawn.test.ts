import {describe,expect,it} from 'vitest';
import * as CANNON from 'cannon-es';
import {StageRun,STEP} from './match';
import {IDENTITY,mulberry32} from './math';
import type {StageDef} from './types';

const stage=(patch:Partial<StageDef>={}):StageDef=>({id:'return-test',name:'Test',mode:'race',tagline:'Test',
 statics:[{kind:'box',pos:[0,-0.5,-20],size:[10,1,60],quat:IDENTITY,surface:'wood'}],kinematics:[],pads:[],
 path:[[0,0.5,10],[0,0.5,-50]],forks:[],checkpoints:[{at:0,pos:[0,0.6,7],across:[1,0,0],spread:0}],
 spawns:[[0,0.6,7]],killY:-5,timeLimit:100,qualify:0.7,sky:{top:'#fff',bottom:'#fff',fog:'#fff'},...patch});
const make=(def=stage())=>new StageRun(def,[{id:'me',name:'Test',skin:0,perk:'grip',bot:false}],mulberry32(1));
const settle=(run:StageRun,z:number,x=0)=>{const me=run.marble('me')!;me.body.position.set(x,0.55,z);me.body.velocity.set(0,0,0);me.body.aabbNeedsUpdate=true;for(let i=0;i<30;i++)run.step(STEP);return me;};
const fall=(run:StageRun)=>{const me=run.marble('me')!;me.body.position.set(12,-7,me.body.position.z);me.body.velocity.set(0,-10,0);run.step(STEP);return me;};

describe('authoritative nearby race fall recovery',()=>{
 it('returns near the last supported position rather than a distant checkpoint',()=>{
  const run=make();settle(run,-20);const me=fall(run);
  expect(me.body.position.z).toBeCloseTo(-20,1);expect(Math.abs(me.body.position.x)).toBeLessThan(0.1);
  expect(me.body.position.y).toBeGreaterThan(0.5);expect(me.body.velocity.length()).toBe(0);
  expect(me.checkpoint).toBe(0);expect(me.progress).toBeCloseTo(30,1);expect(me.finishedAt).toBeNull();
 });
 it('never saves a jump, an edge, a launch pad or an obstacle as a return location',()=>{
  const run=make();const me=settle(run,-10);const safe=[...me.safePositions[0]];
  me.body.position.set(0,3,-20);me.body.velocity.set(0,6,0);run.step(STEP);
  expect(me.safePositions[0]).toEqual(safe);
  settle(run,-30,4.8);expect(me.safePositions[0]).toEqual(safe);
  const withPad=make(stage({pads:[{type:'jump',pos:[0,0.03,-20],quat:IDENTITY,half:[2,2],dir:[0,0,-1]}]}));
  settle(withPad,-20);expect(withPad.marble('me')!.safePositions).toHaveLength(0);
  const withBlock=make(stage({statics:[...stage().statics,{kind:'box',pos:[0,0.5,-20],size:[3,1,3],quat:IDENTITY,surface:'block'}]}));
  const blocked=withBlock.marble('me')!;blocked.body.position.set(0,1.55,-20);for(let i=0;i<30;i++)withBlock.step(STEP);
  expect(blocked.safePositions).toHaveLength(0);
 });
 it('rechecks obstacles, consumes unsafe spots and falls back without a repeat loop',()=>{
  const run=make();settle(run,-10);const me=settle(run,-20);
  const gate=new CANNON.Body({type:CANNON.Body.KINEMATIC,shape:new CANNON.Box(new CANNON.Vec3(1,1,1)),position:new CANNON.Vec3(0,0.8,-20),collisionFilterGroup:4});
  run.world.addBody(gate);
  fall(run);expect(me.body.position.z).toBeCloseTo(-10,1);
  fall(run);expect(me.body.position.z).toBe(7);expect(me.safePositions).toHaveLength(0);
 });
 it('keeps explicit reset at the checkpoint and caps the safe history',()=>{
  const run=make();for(let z=0;z>-15;z--)settle(run,z);
  const me=run.marble('me')!;expect(me.safePositions.length).toBeLessThanOrEqual(8);
  run.respawn(me);expect(me.body.position.z).toBe(7);expect(me.safePositions).toHaveLength(0);
  fall(run);expect(me.body.position.z).toBe(7);
 });
 it('uses nearby recovery in the final but preserves live survival elimination',()=>{
  const final=make(stage({mode:'final'}));settle(final,-20);expect(fall(final).body.position.z).toBeCloseTo(-20,1);
  const survival=make(stage({mode:'survival'}));settle(survival,-20);const me=fall(survival);
  expect(me.eliminatedAt).not.toBeNull();expect(survival.active(me)).toBe(false);expect(me.safePositions).toHaveLength(0);
 });
});
