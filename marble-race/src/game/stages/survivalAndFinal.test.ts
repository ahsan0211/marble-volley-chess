import { describe, expect, it } from "vitest";
import { STEP, StageRun } from "../match";
import { mulberry32 } from "../math";
import { fillWithBots } from "../roster";
import { crownRun } from "./crownRun";
import { spinCycle } from "./spinCycle";

const run = (mk: typeof spinCycle, n: number, seed: number) => {
  const r = new StageRun(mk(), fillWithBots([], n, mulberry32(seed)), mulberry32(seed));
  while (!r.isOver()) r.step(STEP);
  return r;
};

describe("redesigned survival and final", () => {
  it.each([1, 2, 3])("Spin Cycle knocks some but not all off (seed %i)", (seed) => {
    const r = run(spinCycle, 12, seed);
    console.log("spin", seed, r.time.toFixed(1), "alive", r.aliveCount());
    expect(r.aliveCount()).toBeGreaterThanOrEqual(2);
    expect(r.aliveCount()).toBeLessThan(12);
  });

  it.each([1, 2, 3])("Crown Run crowns a winner in a sensible time (seed %i)", (seed) => {
    const r = run(crownRun, 12, seed);
    console.log("crown", seed, r.time.toFixed(1));
    expect(r.finishedCount()).toBe(1);
    expect(r.time).toBeGreaterThan(15);
    expect(r.time).toBeLessThan(60);
  });
});
