import { TrackBuilder, frame } from "../builder";
import { IDENTITY, type Vec3 } from "../math";
import type { StageDef } from "../types";
import { bookshelf } from "./common";

export function gemGrab(): StageDef {
  const b = new TrackBuilder();
  b.box([0, -0.5, 0], [32, 1, 32], IDENTITY, "felt", "#2e8b6e");
  for (const s of [-1, 1]) {
    b.box([0, 1, s * 16.5], [34, 4, 1], IDENTITY, "blocks");
    b.box([s * 16.5, 1, 0], [1, 4, 32], IDENTITY, "blocks");
  }
  // Centre record-player turntable that carries marbles round and flings them off.
  b.kinematic([0, -0.08, 0], IDENTITY, { type: "spin", speed: 1.2 }, [
    { offset: [0, 0, 0], size: [8, 0.24, 8], color: "#2b2b33", shape: "cyl" },
    { offset: [0, 0.12, 0], size: [2.4, 0.06, 2.4], color: "#f4cf3a", shape: "cyl" },
  ], "grip");
  // Fans either side, spinning opposite ways: jump the blades or get batted across the arena.
  const flat = frame([0, 0, 0], [0, 0, -1]);
  b.fan(flat, 0, 7, { blades: 3, length: 3.9, speed: 1.4, color: "#e8473c" });
  b.fan(flat, 0, -7, { blades: 4, length: 3.7, speed: -0.9, phase: 0.4, color: "#2f7fe0" });
  // Wiper paddles swinging out from the north and south walls.
  for (const [z, dir, phase, color] of [[-15.6, 1, 0, "#ff8a00"], [15.6, -1, Math.PI, "#3fae5a"]] as const) {
    b.kinematic([0, 0, z], IDENTITY, { type: "swing", axis: [0, 1, 0], amp: 1.0, period: 3.2, phase }, [
      { offset: [0, 0.5, dir * 2.25], size: [0.7, 1, 4.5], color },
      { offset: [0, 0.6, 0], size: [1, 1.2, 1], color: "#f5f0e6", shape: "cyl" },
    ]);
  }
  // Conveyor belts down the east and west edges make the gems circulate.
  const fr = flat;
  b.pad(fr, "conveyor", 0, 13.6, 1.6, 11, 0);
  b.pad(fr, "conveyor", 0, -13.6, 1.6, 11, 180);
  // Pinball bumpers and turn arrows that fling marbles into new directions.
  for (const [x, z] of [[-12, -12], [12, -12], [-12, 12], [12, 12], [-5, -11], [5, 11]]) b.bumper(fr, -z, -x, 1.1, 1.8);
  for (const [x, z, deg] of [[-8, -7, 120], [8, 7, -60], [-8, 7, 45], [8, -7, -135]] as const) b.pad(fr, "turn", -z, -x, 1.3, 1.3, deg);
  bookshelf(b, -30, 30, -30, -14, 3, 21);
  bookshelf(b, 30, 30, -30, -14, 3, 22);

  const spawns: Vec3[] = [];
  for (let r = 0; r < 17; r++) for (const x of [-1.2, 0, 1.2]) spawns.push([x, 0.6, -10 + r * 1.25]);
  return {
    id: "gem-grab",
    name: "Gem Grab",
    mode: "gems",
    tagline: "Grab the most gems. Ride the turntable, hop the fans, dodge the wipers. Gold = 3.",
    statics: b.statics,
    kinematics: b.kinematics,
    pads: b.pads,
    path: [],
    forks: [],
    checkpoints: [{ at: 0, pos: [0, 0.6, 0], across: [1, 0, 0], spread: 3 }],
    spawns,
    killY: -6,
    timeLimit: 50,
    qualify: 0.7,
    gemArea: { min: [-14.5, -14.5], max: [14.5, 14.5], y: 0.7, count: 18 },
    sky: { top: "#cfe3f0", bottom: "#5c6f7d", fog: "#a9bccb" },
  };
}
