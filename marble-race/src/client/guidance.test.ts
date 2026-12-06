import {describe,expect,it} from 'vitest';
import {Path} from '../game/path';
import {bookshelfDrop} from '../game/stages/bookshelfDrop';
import {gemGrab} from '../game/stages/gemGrab';
import {spinCycle} from '../game/stages/spinCycle';
import type {StateMsg} from '../net/protocol';
import {screenDirection,stageGuidance} from './guidance';

const state=(patch:Partial<StateMsg>={}):StateMsg=>({t:'state',stage:0,stageCount:4,mode:'race',phase:'play',phaseLeft:0,timeLeft:100,quota:1,done:0,
 rows:[{id:'me',status:'run',p:0}],gems:[],emotes:[],cooldowns:{},finishers:[],stageWinners:[],...patch});

describe('top direction cue',()=>{
 it('points ahead/right/behind relative to camera orientation',()=>{
  expect(screenDirection([0,0,0],[0,0,-5],0)).toBe(0);
  expect(screenDirection([0,0,0],[5,0,0],0)).toBe(90);
  expect(Math.abs(screenDirection([0,0,0],[0,0,5],0)!)).toBe(180);
  expect(screenDirection([0,0,0],[-5,0,0],Math.PI/2)).toBeCloseTo(0);
 });
 it('follows the next piece of a hairpin, not the finish across its gap',()=>{
  const stage=bookshelfDrop();const path=new Path([[0,0,10],[0,0,0],[10,0,0],[10,0,10]]);
  const cue=stageGuidance({...stage,path:path.pts,forks:[]},path,[0,0,6],0,state(),0,'me');
  expect(cue?.angle).toBe(0);
  expect(stageGuidance({...stage,path:path.pts,forks:[]},path,[0,0,1],0,state(),0,'me')!.angle).toBeGreaterThan(45);
 });
 it('keeps the same lane instead of directing a player into a fork divider',()=>{
  const stage=bookshelfDrop();const path=new Path([[0,0,10],[0,0,-30]]);
  const cue=stageGuidance({...stage,forks:[{from:0,to:30,minLane:3.2}]},path,[-3.2,0,0],0,state(),0,'me');
  expect(cue?.angle).toBe(0);
 });
 it('updates the gem target from the latest host state and gives survival its own rule',()=>{
  const gems=gemGrab();const empty=new Path([]);
  expect(stageGuidance(gems,empty,[0,0,0],0,state({mode:'gems',gems:[[5,0,1]]}),0,'me')?.angle).toBe(90);
  expect(stageGuidance(gems,empty,[0,0,0],0,state({mode:'gems',gems:[[0,-5,1]]}),0,'me')?.angle).toBe(0);
  expect(stageGuidance(spinCycle(),empty,[0,0,0],0,state({mode:'survival'}),0,'me')).toEqual({label:'Stay on · falling eliminates',angle:null});
 });
 it('never keeps a stale arrow after a stage change, finish, elimination or lost player pose',()=>{
  const stage=bookshelfDrop();const path=new Path(stage.path);
  for(const patch of [{stage:1},{phase:'results' as const},{rows:[{id:'me',status:'fin' as const,p:1}]},{rows:[]}])
   expect(stageGuidance(stage,path,[0,30,0],0,state(patch),0,'me')).toBeNull();
  expect(stageGuidance(stage,path,undefined,0,state(),0,'me')).toBeNull();
 });
});
