import { describe, expect, it } from "vitest";
import { Match, STEP, StageRun } from "./match";
import { mulberry32 } from "./math";
import { fillWithBots } from "./roster";
import { STAGES, bookshelfDrop, crownRun, gemGrab, spinCycle } from "./stages";

const bots = (n: number, seed = 1) => fillWithBots([], n, mulberry32(seed));

function runStage(def: ReturnType<typeof bookshelfDrop>, n: number, seed: number) {
  const run = new StageRun(def, bots(n, seed), mulberry32(seed));
  while (!run.isOver()) run.step(STEP);
  return run;
}

describe("stages are playable by bots", () => {
  it.each([1, 2, 3])("Bookshelf Drop: quota finishes before the time limit (seed %i)", (seed) => {
    const run = runStage(bookshelfDrop(), 24, seed);
    expect(run.finishedCount()).toBeGreaterThanOrEqual(run.quota);
    expect(run.time).toBeLessThan(run.def.timeLimit);
  });

  it.each([1, 2])("Crown Run: someone grabs the crown (seed %i)", (seed) => {
    const run = runStage(crownRun(), 12, seed);
    expect(run.finishedCount()).toBe(1);
    expect(run.time).toBeLessThan(run.def.timeLimit);
  });

  it("Gem Grab: bots collect gems and the board ranks by gems", () => {
    const run = runStage(gemGrab(), 17, 4);
    const st = run.standings();
    expect(st[0].gems).toBeGreaterThan(3);
    for (let i = 1; i < st.length; i++) expect(st[i - 1].gems).toBeGreaterThanOrEqual(st[i].gems);
  });

  it("Spin Cycle: sweepers knock marbles off but not everyone", () => {
    const run = runStage(spinCycle(), 12, 5);
    expect(run.aliveCount()).toBeGreaterThanOrEqual(2);
    expect(run.aliveCount()).toBeLessThan(12);
  });
});

describe("match flow", () => {
  it("plays every stage and crowns a champion who reached the final", () => {
    const roster = bots(16, 9);
    const match = new Match(roster, 9);
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 60 * 8 && match.phase !== "podium"; i++) {
      match.tick(STEP);
      seen.add(match.run.def.id);
    }
    expect(match.phase).toBe("podium");
    expect([...seen]).toEqual(STAGES.map((s) => s().id));
    expect(match.champion).toBeDefined();
    expect(match.entrants.map((p) => p.id)).toContain(match.champion);
    const state = match.state();
    expect(state.podium?.[0]).toBe(match.champion);
  });

  it("human inputs drive a marble and jumps fire once per press", () => {
    const roster = fillWithBots([{ id: "me", name: "Me", skin: 0, perk: "grip", bot: false }], 8, mulberry32(3));
    const match = new Match(roster, 3);
    while (match.phase !== "play") match.tick(STEP);
    const me = match.run.marble("me")!;
    const z0 = me.body.position.z;
    for (let i = 0; i < 120; i++) {
      match.setInput("me", { t: "input", x: 0, z: -1, jump: 0, dash: 0, respawn: 0, emote: 0, emoteSeq: 0 });
      match.tick(STEP);
    }
    expect(me.body.position.z).toBeLessThan(z0 - 3);
    match.setInput("me", { t: "input", x: 0, z: -1, jump: 1, dash: 0, respawn: 0, emote: 0, emoteSeq: 0 });
    match.tick(STEP);
    expect(me.body.velocity.y).toBeGreaterThan(5);
  });

  it("freezes the leaderboard order once a stage ends", () => {
    const match = new Match(bots(12, 6), 6);
    while (match.phase !== "results") match.tick(STEP);
    const first = match.state().rows.map((r) => r.id);
    for (let i = 0; i < 120; i++) match.tick(STEP);
    expect(match.state().rows.map((r) => r.id)).toEqual(first);
    expect(match.state().rows.filter((r) => r.q).length).toBe(match.run.quota);
  });

  it("snapshots and state serialise compactly", () => {
    const match = new Match(bots(24, 2), 2);
    const snap = JSON.stringify(match.snapshot());
    const state = JSON.stringify(match.state());
    expect(snap.length).toBeLessThan(6000);
    expect(state.length).toBeLessThan(4000);
  });
});

describe("finishers and stage winners", () => {
  it("lists race finishers in crossing order with non-decreasing times", () => {
    const match = new Match(bots(16, 4), 4);
    while (match.phase !== "results") match.tick(STEP);
    const s = match.state();
    expect(s.finishers.length).toBe(match.run.quota);
    for (let i = 1; i < s.finishers.length; i++) expect(s.finishers[i][1]).toBeGreaterThanOrEqual(s.finishers[i - 1][1]);
    expect(s.finishers.map(([id]) => id)).toEqual(s.rows.slice(0, s.finishers.length).map((r) => r.id));
    expect(s.stageWinners[0]).toBe(s.finishers[0][0]);
  });

  it.each([
    ["race", 0],
    ["gems", 1],
    ["survival", 2],
  ] as const)("records a winner for a %s stage at its index", (mode, idx) => {
    const match = new Match(bots(12, 7), 7, idx);
    while (match.phase !== "results") match.tick(STEP);
    const s = match.state();
    expect(s.mode).toBe(mode);
    expect(s.stageWinners[idx]).toBe(s.rows[0].id);
    if (mode !== "race") expect(s.finishers).toEqual([]);
  });

  it("collects one winner per stage by the podium", () => {
    const match = new Match(bots(16, 9), 9);
    for (let i = 0; i < 60 * 60 * 8 && match.phase !== "podium"; i++) match.tick(STEP);
    const s = match.state();
    expect(s.stageWinners.length).toBe(4);
    expect(s.stageWinners.every(Boolean)).toBe(true);
    expect(s.stageWinners[3]).toBe(s.champion);
  });
});
