import { describe, expect, it } from 'vitest';
import { Match, STEP } from './match';
import { sortedHumanIds, validResultReport } from './results';
import type { Participant } from './roster';

const roster: Participant[] = [
  { id: 'p:b', name: 'Fictional guest', bot: false, skin: 0, perk: 'grip' },
  { id: 'bot0', name: 'Bot', bot: true, skin: 1, perk: 'grip' },
  { id: 'host', name: 'Fictional host', bot: false, skin: 2, perk: 'grip' },
];
const playing = (stage: number, single = true) => {
  const match = new Match(roster, 9, stage, single);
  while (match.phase !== 'play') match.tick(STEP);
  return match;
};
const timeout = (match: Match) => { match.run.time = match.run.def.timeLimit - STEP; match.tick(STEP); };

describe('frozen native scoreboard metrics', () => {
  it.each([0, 3])('captures stage %i finish milliseconds and null for unfinished humans', stage => {
    const match = playing(stage);
    expect(match.state().result).toBeUndefined();
    match.run.marble('p:b')!.finishedAt = 12.34567;
    match.tick(STEP);
    expect(match.state().result).toEqual({ version: 1, mode: stage, players: [{ id: 'host', score: null }, { id: 'p:b', score: 12346 }] });
    expect(match.run.marble('p:b')!.finishedAt).toBe(12.34567);
    expect(match.state().finishers).toContainEqual(['p:b', 12.3]);
  });

  it('captures gem counts independently of winners and keeps the captured snapshot immutable', () => {
    const match = playing(1);
    match.run.gems.splice(0);
    match.run.marble('p:b')!.gems = 17;
    match.run.marble('bot0')!.gems = 100;
    timeout(match);
    const expected = { version: 1, mode: 1, players: [{ id: 'host', score: 0 }, { id: 'p:b', score: 17 }] };
    expect(match.state().result).toEqual(expected);
    expect(match.champion).toBe('bot0');
    match.run.marble('p:b')!.gems = 99;
    match.state().result!.players[0].score = 999;
    for (let i = 0; i < 300; i++) match.tick(STEP);
    expect(match.state().result).toEqual(expected);
  });

  it('captures each eliminated duration and the survivor end time only once', () => {
    const match = playing(2);
    match.run.marble('p:b')!.eliminatedAt = 12.34567;
    match.run.marble('bot0')!.eliminatedAt = 20;
    match.run.time = 23.45;
    match.tick(STEP);
    const endedAt = Math.round(match.run.time * 1000);
    expect(match.state().result).toEqual({ version: 1, mode: 2, players: [{ id: 'host', score: endedAt }, { id: 'p:b', score: 12346 }] });
    for (let i = 0; i < 300; i++) match.tick(STEP);
    expect(match.state().result!.players[0].score).toBe(endedAt);
    expect(match.run.marble('p:b')!.eliminatedAt).toBe(12.34567);
  });

  it('uses the time limit for surviving humans without inventing winner points', () => {
    const match = playing(2);
    match.run.marbles.forEach(marble => marble.body.position.set(0, 5, 0));
    timeout(match);
    expect(match.state().result!.players.map(player => player.score)).toEqual([90000, 90000]);
  });

  it('does not report a game where a human left before completion', () => {
    const match = playing(0);
    match.dropPlayer('p:b');
    match.run.marble('host')!.finishedAt = 12;
    match.tick(STEP);
    expect(match.phase).toBe('podium');
    expect(match.state().result).toBeUndefined();
  });

  it('keeps an already completed report after a later disconnect', () => {
    const match = playing(3);
    match.run.marble('host')!.finishedAt = 12;
    match.tick(STEP);
    const result = match.state().result;
    match.dropPlayer('p:b');
    expect(match.state().result).toEqual(result);
  });

  it('never adds a legacy playlist report, including its final podium', () => {
    const match = playing(3, false);
    match.run.marble('host')!.finishedAt = 12;
    match.tick(STEP);
    expect(match.phase).toBe('podium');
    expect(match.state().result).toBeUndefined();
  });
});

describe('incoming human result validation', () => {
  const ids = sortedHumanIds(roster);
  const report = { version: 1, mode: 0, players: [{ id: 'host', score: 12345 }, { id: 'p:b', score: null }] };

  it('requires the exact sorted human roster, matching mode and native integer metrics', () => {
    expect(ids).toEqual(['host', 'p:b']);
    expect(validResultReport(report, 0, ids)).toBe(true);
    expect(validResultReport(report, 3, ids)).toBe(false);
    expect(validResultReport({ ...report, version: 2 }, 0, ids)).toBe(false);
    expect(validResultReport({ ...report, players: [...report.players].reverse() }, 0, ids)).toBe(false);
    expect(validResultReport({ ...report, players: [report.players[0], report.players[0]] }, 0, ids)).toBe(false);
    expect(validResultReport({ ...report, players: [report.players[0], { id: 'bot0', score: 12 }] }, 0, ids)).toBe(false);
    expect(validResultReport({ ...report, players: report.players.slice(0, 1) }, 0, ids)).toBe(false);
    expect(validResultReport({ ...report, mode: 1 }, 1, ids)).toBe(false);
    for (const score of [-1, 1.25, NaN, Infinity, '12']) {
      expect(validResultReport({ ...report, players: [{ id: 'host', score }, report.players[1]] }, 0, ids)).toBe(false);
    }
  });
});
