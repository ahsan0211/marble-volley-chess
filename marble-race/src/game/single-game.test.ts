import { describe, expect, it } from 'vitest';
import { Match, STEP } from './match';
import { mulberry32 } from './math';
import { gameStage, resultSummary } from './modes';
import { fillWithBots, type Participant } from './roster';

const humans: Participant[] = ['a','b','c','d'].map(id => ({id,name:id,skin:0,perk:'grip',bot:false}));
const ready = (stage: number, single = true) => {
  const match = new Match(humans, 7, stage, single);
  while (match.phase !== 'play') match.tick(STEP);
  return match;
};
const out = (match: Match, id: string, at: number) => {
  const marble = match.run.marble(id)!;
  marble.eliminatedAt = at;
  match.run.world.removeBody(marble.body);
};
const timeout = (match: Match) => { match.run.time = match.run.def.timeLimit - STEP; match.tick(STEP); };

describe('four independent Marble games', () => {
  it.each([0,3])('stage %i ends on the first finish and stays on its own podium', stage => {
    const match = ready(stage);
    match.run.marble('b')!.finishedAt = 12;
    match.tick(STEP);
    expect(match.phase).toBe('podium'); expect(match.champion).toBe('b'); expect(match.winners).toEqual(['b']);
    expect(match.run.finishedCount()).toBe(1); expect(match.state().stageCount).toBe(1);
    for (let i=0;i<400;i++) match.tick(STEP);
    expect(match.stageIdx).toBe(stage); expect(match.phase).toBe('podium'); expect(match.champion).toBe('b');
  });
  it('shares an exact finish tie instead of awarding an arbitrary first place', () => {
    const match = ready(0); match.run.marble('a')!.finishedAt = 12; match.run.marble('b')!.finishedAt = 12;
    match.tick(STEP);
    expect(match.champion).toBeUndefined(); expect(match.state().winners).toEqual(['a','b']);
    expect(resultSummary(match.state())).toContain('shared win');
  });
  it('uses actual track progress when a race times out without a finisher', () => {
    const match = ready(0);
    match.run.marbles.forEach((marble,index) => { const p=match.run.path.pointAt(20*(index+1)).pos; marble.body.position.set(p[0],p[1]+1,p[2]); });
    timeout(match);
    expect(match.phase).toBe('podium'); expect(match.champion).toBe('d'); expect(match.state().finishers).toEqual([]);
    expect(resultSummary(match.state())).toContain('Furthest along');
  });
  it('runs Gem Grab for 50 seconds and breaks score ties by earlier final collection', () => {
    const match = ready(1); match.run.gems.splice(0);
    Object.assign(match.run.marble('a')!,{gems:9,lastGemAt:10}); Object.assign(match.run.marble('b')!,{gems:9,lastGemAt:12});
    match.run.time=49; match.tick(STEP); expect(match.phase).toBe('play');
    timeout(match); expect(match.phase).toBe('podium'); expect(match.champion).toBe('a'); expect(match.stageIdx).toBe(1);
  });
  it('shares an exact Gem Grab tie, including a scoreless game', () => {
    const match=ready(1); match.run.gems.splice(0); timeout(match);
    expect(match.winners).toEqual(['a','b','c','d']); expect(match.champion).toBeUndefined();
  });
  it('does not stop Survival at the old qualification cut, then awards the last survivor', () => {
    const match=ready(2); out(match,'a',1); out(match,'b',2); match.tick(STEP);
    expect(match.run.aliveCount()).toBe(2); expect(match.phase).toBe('play');
    out(match,'c',3); match.tick(STEP); expect(match.phase).toBe('podium'); expect(match.champion).toBe('d');
    expect(resultSummary(match.state())).toBe('Last marble on the platform.');
  });
  it('uses closest surviving marble at the Survival time limit, with exact ties shared', () => {
    const match=ready(2); out(match,'c',1); out(match,'d',2);
    match.run.marble('a')!.body.position.set(4,5,0); match.run.marble('b')!.body.position.set(8,5,0);
    timeout(match); expect(match.champion).toBe('a'); expect(resultSummary(match.state())).toContain('closest to the centre');
    const tied=ready(2); out(tied,'c',1); out(tied,'d',2);
    tied.run.marble('a')!.body.position.set(4,5,0); tied.run.marble('b')!.body.position.set(-4,5,0);
    timeout(tied); expect(tied.winners).toEqual(['a','b']); expect(tied.champion).toBeUndefined();
  });
  it('uses the last fall when everybody falls, sharing simultaneous last falls', () => {
    const match=ready(2); out(match,'a',1); out(match,'b',2); out(match,'c',3); out(match,'d',3); match.tick(STEP);
    expect(match.winners).toEqual(['c','d']); expect(match.phase).toBe('podium');
  });
  it.each([0,1,2,3])('bots complete only selected stage %i and produce a valid result', stage => {
    const roster=fillWithBots([],24,mulberry32(3)); const match=new Match(roster,3,stage,true);
    for(let i=0;i<160*60 && match.phase!=='podium';i++)match.tick(STEP);
    expect(match.phase).toBe('podium'); expect(match.stageIdx).toBe(stage); expect(match.snapshot().stage).toBe(stage);
    expect(match.state().stageCount).toBe(1); expect(match.winners.length).toBeGreaterThan(0);
    expect(match.winners.every(id=>roster.some(p=>p.id===id))).toBe(true);
    expect(match.run.time).toBeLessThanOrEqual(match.run.def.timeLimit+STEP);
    if(stage===0 || stage===3)expect(match.run.finishedCount()).toBeGreaterThan(0);
    if(stage===1)expect(match.run.time).toBeCloseTo(50,1);
  },30000);
  it('keeps the original playlist and absolute stage indices when no single-game flag is supplied', () => {
    const match=ready(0,false); ['a','b','c'].forEach((id,i)=>{match.run.marble(id)!.finishedAt=i+1;});
    match.tick(STEP); expect(match.phase).toBe('results'); expect(match.stageCount).toBe(4);
    for(let i=0;i<301;i++)match.tick(STEP);
    expect(match.stageIdx).toBe(1); expect(match.phase).toBe('intro');
    for(const missing of [null,undefined,'3',-1,1.5,4])expect(gameStage(missing)).toBeNull();
    expect(gameStage(3)).toBe(3);
  });
});
