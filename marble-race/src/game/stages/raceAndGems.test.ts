import { describe, expect, it } from "vitest";
import { STEP, StageRun } from "../match";
import { mulberry32 } from "../math";
import { fillWithBots } from "../roster";
import { bookshelfDrop } from "./bookshelfDrop";
import { gemGrab } from "./gemGrab";

const field = (n: number, seed: number) => fillWithBots([], n, mulberry32(seed));

describe("redesigned race and gem stages", () => {
  it.each([1, 2, 3])("Bookshelf Drop qualifies its quota in 25–60s (seed %i)", (seed) => {
    const run = new StageRun(bookshelfDrop(), field(24, seed), mulberry32(seed));
    while (!run.isOver()) run.step(STEP);
    expect(run.finishedCount()).toBeGreaterThanOrEqual(run.quota);
    expect(run.time).toBeGreaterThan(25);
    expect(run.time).toBeLessThan(60);
  }, 30000);

  it("has plenty of moving and redirecting obstacles", () => {
    const race = bookshelfDrop();
    expect(race.kinematics.length).toBeGreaterThanOrEqual(15);
    expect(race.pads.filter((p) => p.type === "turn" || p.type === "conveyor").length).toBeGreaterThanOrEqual(5);
    expect(race.statics.filter((s) => s.surface === "bumper").length).toBeGreaterThanOrEqual(8);
    const gems = gemGrab();
    expect(gems.kinematics.length).toBeGreaterThanOrEqual(5);
    expect(gems.pads.length).toBeGreaterThanOrEqual(6);
  });

  it.each([4, 7])("Gem Grab: bots still collect and rank (seed %i)", (seed) => {
    const run = new StageRun(gemGrab(), field(17, seed), mulberry32(seed));
    while (!run.isOver()) run.step(STEP);
    const st = run.standings();
    expect(st[0].gems).toBeGreaterThan(3);
    for (let i = 1; i < st.length; i++) expect(st[i - 1].gems).toBeGreaterThanOrEqual(st[i].gems);
  });
});
