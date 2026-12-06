import { TrackBuilder, at, frame, type Frame } from "../builder";
import { quatAxisAngle, quatMul, type Vec3 } from "../math";
import { Path } from "../path";
import type { StageDef } from "../types";
import { bookshelf, gridSpawns, withProgress } from "./common";

const SPOOL = "#f5f0e6";

/** Flipper paddle hinged at a rail that sweeps into the lane and bats marbles sideways. */
function flipper(b: TrackBuilder, fr: Frame, s: number, side: -1 | 1, width: number, len: number, period: number, phase = 0, color = "#ff8a00") {
  const hinge = at(fr, s, side * (width / 2 - 0.4), 0);
  b.kinematic(hinge, fr.quat, { type: "swing", axis: [0, 1, 0], amp: 0.75, period, phase }, [
    { offset: [-side * (len / 2), 0.5, 0], size: [len, 0.9, 0.55], color },
    { offset: [0, 0.6, 0], size: [0.9, 1.2, 0.9], color: SPOOL, shape: "cyl" },
  ]);
}

/** Toy-block piston that rises out of the shelf and sinks back in. */
function piston(b: TrackBuilder, fr: Frame, s: number, x: number, period: number, phase: number, color: string) {
  b.kinematic(at(fr, s, x, -0.3), fr.quat, { type: "slide", axis: fr.u, amp: 0.95, period, phase }, [
    { offset: [0, 0, 0], size: [2.2, 1.6, 1.6], color },
  ]);
}

/** Record-player turntable: grippy spinning disc with a fin that flings marbles off at an angle. */
function turntable(b: TrackBuilder, fr: Frame, s: number, x: number, diameter: number, speed: number, color: string) {
  b.kinematic(
    at(fr, s, x, -0.08),
    fr.quat,
    { type: "spin", speed },
    [
      { offset: [0, 0, 0], size: [diameter, 0.24, diameter], color, shape: "cyl" },
      { offset: [diameter / 4, 0.45, 0], size: [diameter / 2 - 0.4, 0.7, 0.5], color: "#2b2b33" },
      { offset: [0, 0.3, 0], size: [0.8, 0.6, 0.8], color: SPOOL, shape: "cyl" },
    ],
    "grip",
  );
}

const W = 14;
const R = 14;

const arc = (c: [number, number], a: number, y: number): Vec3 => [c[0] + R * Math.cos(a), y, c[1] + R * Math.sin(a)];

/**
 * Smooth banked bend built from single-segment curves whose banking eases in and out,
 * so the joins with the flat straights either side have no lip. Returns centre-line points.
 */
function bend(b: TrackBuilder, c: [number, number], a0: number, a1: number, y0: number, y1: number, wallColor: string, n = 6, maxBank = 6, bridge = false): Vec3[] {
  const path: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const piece = b.curve(c, R, a0 + (a1 - a0) * t0, a0 + (a1 - a0) * t1, y0 + (y1 - y0) * t0, y0 + (y1 - y0) * t1, W, {
      segments: 1,
      bankDeg: maxBank * Math.sin((Math.PI * (i + 0.5)) / n),
      wallColor,
      innerRail: false,
    });
    // Taller guard on the inside of the bend so marbles cutting the corner stay on.
    const fr = piece.frames[0];
    const inside = Math.sign((c[0] - fr.a[0]) * fr.r[0] + (c[1] - fr.a[2]) * fr.r[2]) || 1;
    b.box(at(fr, fr.length / 2, inside * (W / 2 + 0.5), bridge ? 1.3 : 0.9), [1, bridge ? 3.2 : 2.4, fr.length + 0.3], fr.quat, "blocks");
    if (bridge) {
      // Bridge structure stays outside or below the guarded driving surface.
      for (const side of [-1, 1]) {
        b.box(at(fr, fr.length / 2, side * (W / 2 + 1.15), 2.8), [0.25, 0.25, fr.length + 0.6], fr.quat, "metal", SPOOL, true);
        if (i % 2 === 0) b.box(at(fr, 0, side * (W / 2 + 1.15), 0.8), [0.3, 4.3, 0.3], fr.quat, "metal", SPOOL, true);
      }
      b.box(at(fr, fr.length / 2, 0, -1.3), [W + 2.6, 0.4, 0.4], fr.quat, "metal", "#9aa0a8", true);
      if (i === 0 || i === n - 1) {
        const s = i === 0 ? 0.7 : fr.length - 0.7;
        const colour = i === 0 ? "#f4cf3a" : "#3fae5a";
        for (const side of [-1, 1]) {
          b.box(at(fr, s, side * (W / 2 + 1.15), 3.8), [1.1, 1, 0.22], fr.quat, "block", colour, true);
          const arrow = quatMul(fr.quat, quatAxisAngle([0, 1, 0], -side * Math.PI / 4));
          b.box(at(fr, s - 0.35, side * 0.35, 0.07), [0.16, 0.025, 1], arrow, "block", SPOOL, true);
        }
      }
    }
    if (i === 0) path.push(piece.path[0]);
    path.push(piece.path[1]);
  }
  return path;
}

export function bookshelfDrop(): StageDef {
  const b = new TrackBuilder();
  const start = b.ramp([0, 30, 12], [0, 30, -2], W);
  b.wall(start, -0.5, W);

  // Top shelf: flippers, a bumper gate, a turntable, zig-zag arrows and pistons.
  const r1 = b.ramp([0, 30, -2], [0, 25, -46], W);
  flipper(b, r1, 6, -1, W, 4.6, 2.4, 0, "#ff8a00");
  flipper(b, r1, 6, 1, W, 4.6, 2.4, Math.PI, "#2f7fe0");
  b.pillar(r1, 13, 0, 0.7, 2.6, SPOOL);
  b.bumper(r1, 13, -4, 0.8);
  b.bumper(r1, 13, 4, 0.8);
  turntable(b, r1, 21, 0, 6, 1.7, "#e8473c");
  b.pad(r1, "turn", 28, -4, 1.4, 1.2, 35);
  b.pad(r1, "turn", 32, 4, 1.4, 1.2, -35);
  piston(b, r1, 37, -4.2, 2.2, 0, "#f4cf3a");
  piston(b, r1, 37, 0, 2.2, 2.1, "#3fae5a");
  piston(b, r1, 37, 4.2, 2.2, 4.2, "#7a4fd6");
  b.block(r1, 41.5, -5.2, [1.4, 1.2, 1.2]);
  b.block(r1, 41.5, 5.2, [1.4, 1.2, 1.2]);

  // The drop: r1 ends in mid-air above the lower shelf.
  const r2 = frame([0, 19, -42], [0, 13, -122]);
  b.floor(r2, 0, 30, -W / 2, W / 2);
  b.floor(r2, 30, 34, -W / 2, -0.6);
  b.floor(r2, 34, r2.length, -W / 2, W / 2);
  b.rails(r2, 0, r2.length, W);
  b.box(at(r2, 30, 0, 0.8), [1.2, 1.6, 32], r2.quat, "blocks");
  // Safe lane (x < 0): revolving door, sideways conveyor and a flipper.
  b.kinematic(at(r2, 20, -3.8, 0), r2.quat, { type: "spin", speed: 1.3 }, [
    { offset: [0, 0.55, 0], size: [5.2, 1, 0.5], color: "#ec6fa8" },
    { offset: [0, 0.6, 0], size: [0.7, 1.2, 0.7], color: SPOOL, shape: "cyl" },
  ]);
  b.pad(r2, "conveyor", 28, -3.8, 2.6, 2.2, -90);
  flipper(b, r2, 36, -1, W, 4.2, 2.8, 0.8, "#3fae5a");
  b.kinematic(at(r2, 42, -3.8, 0.7), r2.quat, { type: "slide", axis: r2.r, amp: 2.3, period: 3, phase: 1.6 }, [
    { offset: [0, 0, 0], size: [1.4, 1.4, 1.4], color: "#7a4fd6" },
  ]);
  // Risky lane (x > 0): boost + jump pad over a gap, bumper on landing.
  b.pad(r2, "boost", 23, 3.8, 1.5, 1.4);
  b.pad(r2, "jump", 28.2, 3.8, 1.8, 0.7);
  b.bumper(r2, 44, 4.6, 0.7);
  // Pinball field after the lanes rejoin.
  for (const [s, x] of [[52, -3], [52, 3], [62, -4.6], [62, 4.6], [67, -1.6], [67, 2]] as const) b.bumper(r2, s, x, 0.8);
  b.fan(r2, 57, 0, { blades: 2, length: 2.4, speed: -2, color: "#e8473c" });
  flipper(b, r2, 74, -1, W, 4.6, 2.2, 0, "#ff8a00");
  flipper(b, r2, 74, 1, W, 4.6, 2.2, Math.PI, "#2f7fe0");

  // Bend A: sweep left off the lower shelf onto the long plank.
  const cA: [number, number] = [-R, -122];
  const pathA = bend(b, cA, 0, -Math.PI / 2, 13, 12, "#ec6fa8");
  const r3a = arc(cA, -Math.PI / 2, 12);
  const r3 = b.ramp(r3a, [r3a[0] - 42, 8, r3a[2]], W);
  turntable(b, r3, 9, 0, 6.5, -1.5, "#2f7fe0");
  b.pad(r3, "conveyor", 18, 2.5, 4, 2.4, 90);
  b.kinematic(at(r3, 27, 0, 0), r3.quat, { type: "swing", axis: [0, 1, 0], amp: 1.1, period: 3.2 }, [
    { offset: [0, 0.55, 0], size: [9, 1, 0.5], color: "#f39a2b" },
    { offset: [0, 0.7, 0], size: [0.9, 1.4, 0.9], color: SPOOL, shape: "cyl" },
  ]);
  b.fan(r3, 33, 0, { blades: 3, length: 4.6, speed: 1.2, color: "#7a4fd6" });
  piston(b, r3, 39.5, -4.5, 1.8, 0, "#3fae5a");
  piston(b, r3, 39.5, 0, 1.8, 2, "#f4cf3a");
  piston(b, r3, 39.5, 4.5, 1.8, 4, "#ec6fa8");

  // A guarded curved bridge follows the existing 180° route, with gold entry and green exit flags.
  const r3end = at(r3, r3.length);
  const cB: [number, number] = [r3end[0], r3end[2] - R];
  const pathB = bend(b, cB, Math.PI / 2, (3 * Math.PI) / 2, 8, 6.5, "#f4cf3a", 12, 8, true);
  const r4a = arc(cB, (3 * Math.PI) / 2, 6.5);
  const r4 = b.ramp(r4a, [r4a[0] + 24, 5, r4a[2]], W);
  b.bumper(r4, 7, -3.2, 0.8);
  b.bumper(r4, 7, 3.2, 0.8);
  flipper(b, r4, 15, -1, W, 4.4, 2.1, 0, "#e8473c");
  flipper(b, r4, 15, 1, W, 4.4, 2.1, Math.PI, "#2f7fe0");

  // Bend C: swing left again, heading for the second drop.
  const r4end = at(r4, r4.length);
  const cC: [number, number] = [r4end[0], r4end[2] - R];
  const pathC = bend(b, cC, Math.PI / 2, 0, 5, 4.2, "#3fae5a");
  const r5a = arc(cC, 0, 4.2);
  const r5 = b.ramp(r5a, [r5a[0], 2.5, r5a[2] - 24], W);
  turntable(b, r5, 8, 0, 6, 1.9, "#7a4fd6");
  b.kinematic(at(r5, 17, 0, 0.7), r5.quat, { type: "slide", axis: r5.r, amp: 3.6, period: 3.4 }, [
    { offset: [0, 0, 0], size: [2.4, 1.4, 1.4], color: "#3fae5a" },
  ]);

  // Second drop onto the bottom shelf.
  const r5end = at(r5, r5.length);
  const r6 = b.ramp([r5end[0], -4, r5end[2] + 4], [r5end[0], -5.5, r5end[2] - 20], W);
  b.bumper(r6, 8, -3.2, 0.8);
  b.bumper(r6, 8, 3.2, 0.8);
  b.pad(r6, "turn", 13, -3.5, 1.5, 1.2, 30);
  b.pad(r6, "turn", 16.5, 3.5, 1.5, 1.2, -30);

  // S-bend: right then left, into the home straight.
  const r6end = at(r6, r6.length);
  const cD: [number, number] = [r6end[0] + R, r6end[2]];
  const pathD = bend(b, cD, Math.PI, (5 * Math.PI) / 4, -5.5, -6, "#ec6fa8", 4, 5);
  const dEnd = arc(cD, (5 * Math.PI) / 4, -6);
  const cE: [number, number] = [dEnd[0] - R * Math.SQRT1_2, dEnd[2] - R * Math.SQRT1_2];
  const pathE = bend(b, cE, Math.PI / 4, 0, -6, -6.5, "#2f7fe0", 4, 5);
  const r7a = arc(cE, 0, -6.5);
  const r7 = b.ramp(r7a, [r7a[0], -8.5, r7a[2] - 28], W);
  b.fan(r7, 8, 0, { blades: 3, length: 4, speed: -1.4, color: "#f39a2b" });
  piston(b, r7, 18, -2.4, 2, 0, "#e8473c");
  piston(b, r7, 18, 2.4, 2, 2, "#2f7fe0");
  const r7end = at(r7, r7.length);
  const fin = b.ramp(r7end, [r7end[0], r7end[1], r7end[2] - 14], W);
  b.wall(fin, 14.5, W);
  b.box(at(fin, 2, 0, 0.04), [W, 0.06, 1.2], fin.quat, "finish", undefined, true);
  for (const x of [-8.6, 8.6]) b.cyl(at(fin, 2, x, 3), 0.6, 7, "pillar", "#f4cf3a", true);
  b.box(at(fin, 2, 0, 6.8), [18, 1.4, 1.2], fin.quat, "finish", undefined, true);

  bookshelf(b, 26, 20, -130, -14, 4, 11);
  bookshelf(b, -100, -110, -200, -22, 4, 12);
  bookshelf(b, 24, -160, -310, -26, 4, 13);

  const lift = (p: Vec3): Vec3 => [p[0], p[1] + 0.5, p[2]];
  const r6drop = at(r6, 8, 0, 0.5);
  const path = new Path([
    [0, 30.5, 12], [0, 30.5, -2], [0, 25.5, -46], [0, 18.9, -50], [0, 13.5, -122],
    ...pathA.slice(1), lift(r3end),
    ...pathB.slice(1), lift(r4end),
    ...pathC.slice(1), lift(r5end),
    r6drop, lift(r6end),
    ...pathD.slice(1), ...pathE.slice(1), lift(r7end), lift(at(fin, 12)),
  ]);
  return {
    id: "bookshelf-drop",
    name: "The Bookshelf Drop",
    mode: "race",
    tagline: "Follow the arrow through the drops and curved bridge. Gold flags mark the bridge entry, green flags the exit. At the fork, keep left for the safe lane.",
    statics: b.statics,
    kinematics: b.kinematics,
    pads: b.pads,
    path: path.pts,
    forks: [{ from: path.project(at(r2, 12, 0, 0.5)), to: path.project(at(r2, 47, 0, 0.5)), minLane: 3.2 }],
    checkpoints: withProgress(path, [
      { at: 0, pos: at(start, 8, 0, 0.6), across: start.r, spread: 5 },
      b.checkpoint(r2, 8, 0, 4.5),
      b.checkpoint(r2, 48, 0, 4.5),
      b.checkpoint(r3, 3, 0, 4.5),
      b.checkpoint(r4, 3, 0, 4.5),
      b.checkpoint(r5, 3, 0, 4.5),
      b.checkpoint(r6, 3, 0, 4.5),
      b.checkpoint(r7, 3, 0, 4.5),
    ]),
    spawns: gridSpawns(start, 1, 6, 2, 9),
    killY: -26,
    timeLimit: 150,
    qualify: 0.7,
    finish: { kind: "plane", z: at(fin, 2)[2], minY: r7end[1] - 4 },
    sky: { top: "#f3d9b1", bottom: "#8a5a3c", fog: "#d9b48f" },
  };
}
