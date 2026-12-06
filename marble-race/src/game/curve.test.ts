import { describe, expect, it } from "vitest";
import { TrackBuilder } from "./builder";
import { STEP, StageRun } from "./match";
import { mulberry32 } from "./math";
import { Path } from "./path";
import type { StageDef } from "./types";

describe("curved track", () => {
  it("carries a rolling marble round a 180° banked bend without falling off", () => {
    const b = new TrackBuilder();
    const { path } = b.curve([0, 0], 12, 0, Math.PI, 10, 7, 9);
    const def: StageDef = {
      id: "t", name: "t", mode: "race", tagline: "", statics: b.statics, kinematics: [], pads: [], path,
      forks: [], checkpoints: [{ at: 0, pos: path[0], across: [1, 0, 0], spread: 0 }], spawns: [path[0]],
      killY: 0, timeLimit: 60, qualify: 1, sky: { top: "#fff", bottom: "#000", fog: "#888" },
    };
    const run = new StageRun(def, [{ id: "bot", name: "b", skin: 0, perk: "grip", bot: true }], mulberry32(1));
    let best = 0;
    for (let i = 0; i < 60 * 12; i++) {
      run.step(STEP);
      best = Math.max(best, run.marbles[0].progress);
    }
    const total = new Path(path).total;
    expect(best).toBeGreaterThan(total * 0.95);
    expect(run.marbles[0].body.position.y).toBeGreaterThan(5);
  });
});
