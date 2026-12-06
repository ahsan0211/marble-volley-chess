import type { Quat, Vec3 } from "./math";

export type Surface =
  | "wood" | "blocks" | "block" | "felt" | "boost" | "jump" | "turn" | "conveyor" | "finish" | "metal" | "pillar"
  /** Springy: kicks marbles away on contact. */
  | "bumper";

export interface BoxDef {
  kind: "box";
  pos: Vec3;
  size: Vec3;
  quat: Quat;
  surface: Surface;
  color?: string;
  /** Visual only: no collider (background props). */
  ghost?: boolean;
}

export interface CylDef {
  kind: "cyl";
  pos: Vec3;
  radius: number;
  height: number;
  surface: Surface;
  color?: string;
  ghost?: boolean;
}

export type StaticDef = BoxDef | CylDef;

export interface KinematicPart {
  offset: Vec3;
  /** Box: full extents. Cylinder (upright in local space): [diameter, height, diameter]. */
  size: Vec3;
  color: string;
  shape?: "box" | "cyl";
  /** Rotation about the part's local up axis, radians (fan blades). */
  yaw?: number;
}

export type Motion =
  | { type: "spin"; speed: number; ramp?: number; phase?: number }
  | { type: "swing"; axis: Vec3; amp: number; period: number; phase?: number }
  | { type: "slide"; axis: Vec3; amp: number; period: number; phase?: number };

export interface KinematicDef {
  origin: Vec3;
  baseQuat: Quat;
  motion: Motion;
  parts: KinematicPart[];
  /** "grip": high friction so it carries marbles (turntables, lifts). "bouncy": springs them off. */
  feel?: "grip" | "bouncy";
}

export interface PadDef {
  /**
   * boost: launch along dir. jump: launch up and along dir.
   * turn: redirect horizontal motion to dir, keeping speed. conveyor: steady push along dir.
   */
  type: "boost" | "jump" | "turn" | "conveyor";
  pos: Vec3;
  quat: Quat;
  /** Half extents along the pad's local x (across) and z (along). */
  half: [number, number];
  /** Unit push direction: the pad's local +z. */
  dir: Vec3;
}

export interface Checkpoint {
  /** Progress distance at which this checkpoint unlocks. */
  at: number;
  pos: Vec3;
  /** Lateral direction used to spread respawns. */
  across: Vec3;
  spread: number;
}

export type StageMode = "race" | "gems" | "survival" | "final";

export interface StageDef {
  id: string;
  name: string;
  mode: StageMode;
  tagline: string;
  statics: StaticDef[];
  kinematics: KinematicDef[];
  pads: PadDef[];
  /** Centre line for progress, bots and the progress bar (race modes). */
  path: Vec3[];
  /** Ranges of progress where bots pick a lane either side of a divider. */
  forks: { from: number; to: number; minLane: number }[];
  checkpoints: Checkpoint[];
  spawns: Vec3[];
  killY: number;
  timeLimit: number;
  /** Fraction of entrants that qualify (race/gems/survival). */
  qualify: number;
  finish?: { kind: "plane"; z: number; minY: number } | { kind: "crown"; pos: Vec3; radius: number };
  gemArea?: { min: [number, number]; max: [number, number]; y: number; count: number };
  /** Survival: sweepers bots must watch for. */
  sweepers?: { kin: number; height: "low" | "high" }[];
  sky: { top: string; bottom: string; fog: string };
}
