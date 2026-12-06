import { TrackBuilder } from "../builder";
import { IDENTITY, type Vec3 } from "../math";
import type { StageDef } from "../types";
import { bookshelf } from "./common";

export function spinCycle(): StageDef {
  const b = new TrackBuilder();
  // The whole floor is a slow grippy turntable, so everyone is always drifting sideways.
  b.kinematic([0, 0, 0], IDENTITY, { type: "spin", speed: 0.28 }, [
    { offset: [0, -1, 0], size: [26, 2, 26], color: "#d9534f", shape: "cyl" },
    { offset: [0, 0.005, 0], size: [16, 0.02, 16], color: "#f4cf3a", shape: "cyl" },
    { offset: [0, 0.01, 0], size: [15.4, 0.02, 15.4], color: "#d9534f", shape: "cyl" },
  ], "grip");
  // Springy hub: hugging the middle gets you bounced back out.
  b.cyl([0, 1.4, 0], 1.2, 3.2, "bumper");
  const low = b.kinematic([0, 0, 0], IDENTITY, { type: "spin", speed: 0.75, ramp: 0.012 }, [
    { offset: [0, 0.42, 0], size: [27, 0.6, 0.8], color: "#f4cf3a" },
  ]);
  // The high bar ends in springy spools that fling jumpers outward.
  const high = b.kinematic([0, 0, 0], IDENTITY, { type: "spin", speed: -0.5, ramp: 0.012, phase: Math.PI / 2 }, [
    { offset: [0, 1.8, 0], size: [27, 1, 0.8], color: "#2f7fe0" },
    { offset: [12.6, 1.8, 0], size: [1.6, 1.6, 1.6], color: "#ff3d6e", shape: "cyl" },
    { offset: [-12.6, 1.8, 0], size: [1.6, 1.6, 1.6], color: "#ff3d6e", shape: "cyl" },
  ], "bouncy");
  // Bumper ring just outside the rim: bounce back in, or slip through a gap and fall.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    b.cyl([Math.cos(a) * 14.2, 0.2, Math.sin(a) * 14.2], 0.6, 1.6, "bumper");
  }
  bookshelf(b, -34, 34, -34, -24, 3, 31);
  bookshelf(b, 34, 34, -34, -24, 3, 32);

  const spawns: Vec3[] = [];
  for (let q = 0; q < 4; q++) {
    for (const [r, n] of [[4, 2], [6.5, 4], [9, 5], [11.5, 7]] as const) {
      for (let i = 0; i < n; i++) {
        const a = q * (Math.PI / 2) + ((20 + (50 * (i + 0.5)) / n) * Math.PI) / 180;
        spawns.push([Math.cos(a) * r, 0.6, Math.sin(a) * r]);
      }
    }
  }
  return {
    id: "spin-cycle",
    name: "Spin Cycle",
    mode: "survival",
    tagline: "The floor turns and the giant fan bars speed up. Jump the low bar, duck the high one. Last half standing go through.",
    statics: b.statics,
    kinematics: b.kinematics,
    pads: b.pads,
    path: [],
    forks: [],
    checkpoints: [],
    spawns,
    killY: -4,
    timeLimit: 90,
    qualify: 0.5,
    sweepers: [{ kin: low, height: "low" }, { kin: high, height: "high" }],
    sky: { top: "#f6e7d0", bottom: "#6d4a3a", fog: "#cfae8e" },
  };
}
