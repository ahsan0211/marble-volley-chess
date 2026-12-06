import { TrackBuilder, at, frame } from "../builder";
import { Path } from "../path";
import type { StageDef } from "../types";
import { bookshelf, gridSpawns, withProgress } from "./common";

export function crownRun(): StageDef {
  const b = new TrackBuilder();
  const W = 12;
  const start = b.ramp([0, 44, 48], [0, 44, 36], W);
  b.wall(start, -0.5, W);

  // 0. S-bend off the start shelf: swing right, then back left onto the hammer alley.
  const sA = b.curve([14, 36], 14, Math.PI, Math.PI * 1.5, 44, 42, W, { wallColor: "#ec6fa8" });
  const sB = b.curve([14, 8], 14, Math.PI / 2, 0, 42, 40, W, { wallColor: "#2f7fe0" });
  // Four-blade fan on the short straight out of the S.
  const r0 = b.ramp([28, 40, 8], [28, 39, -4], W);
  b.fan(r0, 6, 0, { blades: 4, length: 4.2, speed: 1.4, color: "#3fae5a" });

  // 1. Hammer alley: swinging hammers with springy bumpers between them.
  const r1 = b.ramp([28, 39, -4], [28, 33, -54], W);
  for (const [s, period, phase, color] of [[12, 2.6, 0, "#e8473c"], [25, 2.2, 1.7, "#f39a2b"], [38, 2.9, 3.1, "#7a4fd6"]] as const) {
    b.kinematic(at(r1, s, 0, 7.5), r1.quat, { type: "swing", axis: [0, 0, 1], amp: 1.05, period, phase }, [
      { offset: [0, -3, 0], size: [0.35, 6, 0.35], color: "#9aa0a8" },
      { offset: [0, -6, 0], size: [2.4, 1.8, 1.8], color },
    ]);
    b.box(at(r1, s, 0, 7.8), [W + 3, 0.5, 0.5], r1.quat, "metal", undefined, true);
    for (const x of [-(W / 2 + 1.2), W / 2 + 1.2]) b.box(at(r1, s, x, 3.8), [0.5, 8.5, 0.5], r1.quat, "metal", undefined, true);
  }
  b.bumper(r1, 18.5, 3.2, 0.8);
  b.bumper(r1, 31.5, -3.2, 0.8);
  b.bumper(r1, 44, 2.5, 0.8);

  // 2. Big sweeping hairpin: ride the wall all the way round and head back.
  const hp = b.curve([16, -54], 12, 0, -Math.PI, 33, 31, W, { wallColor: "#f39a2b", bankDeg: 10 });

  // 3. Turntable crossing: grippy discs in the floor drag you sideways, then flipper paddles.
  const r2 = b.ramp([4, 31, -54], [4, 27, -14], W);
  for (const [s, speed, color] of [[8, 1.1, "#3fae5a"], [20, -1.3, "#2f7fe0"]] as const) {
    b.kinematic(at(r2, s, 0, 0), r2.quat, { type: "spin", speed }, [
      { offset: [0, -0.45, 0], size: [9, 1, 9], color, shape: "cyl" },
      { offset: [0, 0.06, 0], size: [1.4, 0.12, 1.4], color: "#f5f0e6", shape: "cyl" },
      { offset: [2.8, 0.06, 0], size: [1.2, 0.12, 0.35], color: "#f5f0e6" },
    ], "grip");
  }
  for (const [s, side, phase] of [[30, 1, 0], [35.5, -1, Math.PI]] as const) {
    b.kinematic(at(r2, s, side * 5.6, 0), r2.quat, { type: "swing", axis: [0, 1, 0], amp: 0.95, period: 1.7, phase }, [
      { offset: [-side * 2.6, 0.55, 0], size: [5.2, 1, 0.6], color: "#ec6fa8" },
      { offset: [0, 0.8, 0], size: [1, 1.6, 1], color: "#f5f0e6", shape: "cyl" },
    ], "bouncy");
  }

  // 4. Banked left-hander onto the factory shelf.
  const cD = b.curve([-6, -14], 10, 0, Math.PI / 2, 27, 26, W, { wallColor: "#7a4fd6" });

  // 5. Factory shelf: sideways conveyors toward rail gaps, then popping pistons.
  const r3 = frame([-6, 26, -4], [-56, 22, -4]);
  b.floor(r3, 0, r3.length, -W / 2, W / 2);
  b.rails(r3, 0, 6, W);
  b.rails(r3, 22, r3.length, W);
  for (const x of [-(W / 2 + 0.5), W / 2 + 0.5]) {
    // One rail survives along each conveyor, the other side is open.
    const s0 = x < 0 ? 6 : 14;
    b.box(at(r3, s0 + 4, x, 0.2), [1, 2.4, 8], r3.quat, "blocks");
  }
  b.pad(r3, "conveyor", 10, 0, W / 2, 1.6, 90);
  b.pad(r3, "conveyor", 18, 0, W / 2, 1.6, -90);
  for (const [s, x, phase] of [[27, -3.6, 0], [27, 0, 2.1], [27, 3.6, 4.2], [32, -1.8, 1], [32, 1.8, 3.1]] as const) {
    b.kinematic(at(r3, s, x, -0.15), r3.quat, { type: "slide", axis: r3.u, amp: 0.85, period: 2.2, phase }, [
      { offset: [0, 0, 0], size: [2, 1.6, 2], color: "#f39a2b" },
    ]);
  }
  b.fan(r3, 39.5, 0, { blades: 3, length: 4, speed: -1.6, color: "#e8473c" });
  b.pad(r3, "boost", 45, 0, 1.6, 1.4);

  // 6. Last curve round to the crown podium, behind a bumper gauntlet and a sliding gate.
  const cE = b.curve([-56, -14], 10, Math.PI / 2, Math.PI, 22, 22, W, { wallColor: "#ffcf33" });
  const climb = b.ramp([-66, 22, -14], [-66, 23.5, -23], W);
  const plat = b.ramp([-66, 23.5, -23], [-66, 23.5, -35], W);
  b.wall(plat, 12.5, W);
  b.bumper(climb, 4.5, -3, 0.7);
  b.bumper(climb, 4.5, 3, 0.7);
  b.kinematic(at(plat, 2.5, 0, 0.7), plat.quat, { type: "slide", axis: plat.r, amp: 3.6, period: 2.4 }, [
    { offset: [0, 0, 0], size: [2.6, 1.4, 1.2], color: "#ec6fa8" },
  ]);
  b.bumper(plat, 5, -4, 0.6);
  b.bumper(plat, 5, 4, 0.6);
  bookshelf(b, -84, 50, -60, -2, 4, 41);
  bookshelf(b, 52, 50, -75, -2, 4, 42);

  const path = new Path([
    [0, 44.5, 48],
    ...sA.path,
    ...sB.path.slice(1),
    [28, 39.5, -4],
    ...hp.path,
    ...cD.path,
    ...cE.path,
    [-66, 24, -23],
    [-66, 24, -29],
  ]);
  return {
    id: "crown-run",
    name: "Crown Run",
    mode: "final",
    tagline: "Final! An S-bend, hammers, a hairpin, turntables, flippers, conveyors and pistons. First marble to grab the crown wins.",
    statics: b.statics,
    kinematics: b.kinematics,
    pads: b.pads,
    path: path.pts,
    forks: [],
    checkpoints: withProgress(path, [
      { at: 0, pos: at(start, 7, 0, 0.6), across: start.r, spread: 4 },
      b.checkpoint(r0, 2, 0, 4),
      b.checkpoint(r1, 2, 0, 4),
      b.checkpoint(r1, 31.5, 0, 4),
      b.checkpoint(r2, 2, 0, 4),
      b.checkpoint(r3, 2, 0, 4),
      b.checkpoint(r3, 24, 0, 4),
      b.checkpoint(climb, 7, 0, 3),
    ]),
    spawns: gridSpawns(start, 1, 5, 2, 9),
    killY: 12,
    timeLimit: 150,
    qualify: 1,
    finish: { kind: "crown", pos: at(plat, 6, 0, 1.2), radius: 2 },
    sky: { top: "#f9e3b0", bottom: "#7a4a2e", fog: "#e2bb86" },
  };
}
