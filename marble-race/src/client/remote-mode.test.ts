import {describe,expect,it,vi} from 'vitest';
vi.mock('../platform',()=>({embedded:false,platformRequest:vi.fn()}));
import {RemoteSource} from './game';
import {Match} from '../game/match';
import type {SnapMsg} from '../net/protocol';

const roster=[{id:'me',name:'Test',skin:0,perk:'grip' as const,bot:false}];
const snap=(stage:number):SnapMsg=>({t:'snap',stage,st:0,ids:['me'],m:[0,1,0,0,0,0,1]});
describe('room mode in incoming game state',()=>{
  it('keeps Crown Race at original stage3 and ignores frames for other games',()=>{
    const source=new RemoteSource(3,['me']);source.pushSnap(snap(0));expect(source.sample(0)).toBeNull();
    source.pushSnap(snap(3));expect(source.sample(0)?.stage).toBe(3);
    source.pushState(new Match(roster,1,0,true).state());expect(source.state()).toBeNull();
    const right=new Match(roster,1,3,true).state();source.pushState(right);expect(source.state()).toBe(right);
    source.pushState({...right,winners:['unknown']});expect(source.state()).toBe(right);
    source.pushState({...right,winners:['me','me']});expect(source.state()).toBe(right);
    source.pushState({...right,stageCount:4});expect(source.state()).toBe(right);
  });
  it('accepts legacy playlist stage transitions when no room mode exists',()=>{
    const source=new RemoteSource();source.pushState(new Match(roster,1,0).state());expect(source.state()?.stageCount).toBe(4);
    source.pushState(new Match(roster,1,1).state());source.pushSnap(snap(1));expect(source.state()?.stage).toBe(1);expect(source.sample(0)?.stage).toBe(1);
    source.pushSnap(snap(99));expect(source.sample(0)?.stage).toBe(1);
  });
});
