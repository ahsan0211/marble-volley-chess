import { UP, add, cross, dot, len, norm, quatAxisAngle, quatFromBasis, quatMul, rotate, scale, sub, type Quat, type Vec3 } from "./math";
import type { BoxDef, Checkpoint, KinematicDef, KinematicPart, Motion, PadDef, StaticDef, Surface } from "./types";

/** A sloped strip of track: origin a, unit axes r (across), u (up), f (forward), right-handed. */
export interface Frame {
  a: Vec3;
  r: Vec3;
  u: Vec3;
  f: Vec3;
  length: number;
  quat: Quat;
}

export function frame(a: Vec3, b: Vec3): Frame {
  const d = sub(b, a);
  const f = norm(d);
  const r = norm(cross(UP, f));
  const u = cross(f, r);
  return { a, r, u, f, length: len(d), quat: quatFromBasis(r, u, f) };
}

/** World point at distance s along, x across and h above the frame's surface. */
export function at(fr: Frame, s: number, x = 0, h = 0): Vec3 {
  return add(add(add(fr.a, scale(fr.f, s)), scale(fr.r, x)), scale(fr.u, h));
}

export const TOY_COLORS = ["#e8473c", "#f39a2b", "#f4cf3a", "#3fae5a", "#2f7fe0", "#7a4fd6", "#ec6fa8", "#f5f0e6"];

export class TrackBuilder {
  statics: StaticDef[] = [];
  kinematics: KinematicDef[] = [];
  pads: PadDef[] = [];
  private colorIx = 0;

  nextColor() {
    return TOY_COLORS[this.colorIx++ % TOY_COLORS.length];
  }

  box(pos: Vec3, size: Vec3, quat: Quat, surface: Surface, color?: string, ghost = false): BoxDef {
    const b: BoxDef = { kind: "box", pos, size, quat, surface, color, ghost };
    this.statics.push(b);
    return b;
  }

  cyl(pos: Vec3, radius: number, height: number, surface: Surface, color?: string, ghost = false) {
    this.statics.push({ kind: "cyl", pos, radius, height, surface, color, ghost });
  }

  /** Floor piece of a frame between s0..s1 along and x0..x1 across. */
  floor(fr: Frame, s0: number, s1: number, x0: number, x1: number, surface: Surface = "wood", thickness = 1) {
    const centre = at(fr, (s0 + s1) / 2, (x0 + x1) / 2, -thickness / 2);
    this.box(centre, [x1 - x0, thickness, s1 - s0], fr.quat, surface);
  }

  /** Toy-block guard rails either side of the strip. */
  rails(fr: Frame, s0: number, s1: number, width: number, height = 1.4, thickness = 1) {
    for (const side of [-1, 1]) {
      const x = side * (width / 2 + 0.5);
      this.box(at(fr, (s0 + s1) / 2, x, (height - thickness) / 2), [1, height + thickness, s1 - s0], fr.quat, "blocks");
    }
  }

  ramp(a: Vec3, b: Vec3, width: number, opts: { rails?: boolean; surface?: Surface } = {}) {
    const fr = frame(a, b);
    this.floor(fr, 0, fr.length, -width / 2, width / 2, opts.surface ?? "wood");
    if (opts.rails !== false) this.rails(fr, 0, fr.length, width);
    return fr;
  }

  /** A toy block resting on the frame surface. */
  block(fr: Frame, s: number, x: number, size: Vec3, color = this.nextColor()) {
    return this.box(at(fr, s, x, size[1] / 2), size, fr.quat, "block", color);
  }

  /** Upright pillar (spool / chalk stick) standing on the frame. */
  pillar(fr: Frame, s: number, x: number, radius: number, height: number, color = this.nextColor()) {
    const base = at(fr, s, x, 0);
    this.cyl([base[0], base[1] + height / 2 - 0.3, base[2]], radius, height, "pillar", color);
  }

  /** End wall across the frame at distance s. */
  wall(fr: Frame, s: number, width: number, height = 3) {
    this.box(at(fr, s, 0, height / 2 - 0.5), [width + 2, height + 1, 1], fr.quat, "blocks");
  }

  /**
   * Floor pad on the frame. `turnDeg` rotates its push direction away from straight
   * down the track (positive turns toward the frame's +x side).
   */
  pad(fr: Frame, type: PadDef["type"], s: number, x: number, halfX: number, halfZ: number, turnDeg = 0) {
    const pos = at(fr, s, x, 0.03);
    const quat = turnDeg ? quatMul(fr.quat, quatAxisAngle([0, 1, 0], (turnDeg * Math.PI) / 180)) : fr.quat;
    this.pads.push({ type, pos, quat, half: [halfX, halfZ], dir: rotate(quat, [0, 0, 1]) });
    this.box(pos, [halfX * 2, 0.06, halfZ * 2], quat, type, undefined, true);
  }

  /** Springy pillar standing on the frame that kicks marbles away. */
  bumper(fr: Frame, s: number, x: number, radius = 0.9, height = 1.6) {
    const base = at(fr, s, x, 0);
    this.cyl([base[0], base[1] + height / 2 - 0.3, base[2]], radius, height, "bumper", "#ff3d6e");
  }

  kinematic(origin: Vec3, baseQuat: Quat, motion: Motion, parts: KinematicPart[], feel?: KinematicDef["feel"]) {
    this.kinematics.push({ origin, baseQuat, motion, parts, feel });
    return this.kinematics.length - 1;
  }

  /**
   * Fan: a hub with `blades` arms sweeping round like a fan wing, standing on the frame.
   * Blades are low enough to hit rolling marbles, so you time it or jump.
   */
  fan(fr: Frame, s: number, x: number, opts: { blades?: number; length?: number; speed?: number; phase?: number; color?: string } = {}) {
    const blades = opts.blades ?? 3;
    const length = opts.length ?? 4.5;
    const color = opts.color ?? this.nextColor();
    const parts: KinematicPart[] = [{ offset: [0, 0.8, 0], size: [1.1, 1.6, 1.1], color: "#f5f0e6", shape: "cyl" }];
    for (let i = 0; i < blades; i++) {
      const yaw = (i / blades) * Math.PI * 2;
      const r = length / 2 + 0.3;
      parts.push({ offset: [Math.cos(yaw) * r, 0.5, -Math.sin(yaw) * r], size: [length, 0.8, 0.9], color, yaw });
    }
    return this.kinematic(at(fr, s, x, 0), fr.quat, { type: "spin", speed: opts.speed ?? 1.2, phase: opts.phase }, parts);
  }

  /**
   * Curved, banked section of track: a ring of short segments around centre `c` (x, z)
   * from angle a0 to a1 (radians, x = cos, z = sin), dropping from y0 to y1.
   * The floor tilts toward the inside of the bend and a tall curved wall wraps the outside,
   * so marbles can ride the wall round. Returns the segment frames plus centre-line points
   * (0.5 above the floor) to splice into the stage path.
   */
  curve(
    c: [number, number],
    radius: number,
    a0: number,
    a1: number,
    y0: number,
    y1: number,
    width: number,
    opts: { segments?: number; bankDeg?: number; wallColor?: string; innerRail?: boolean } = {},
  ): { frames: Frame[]; path: Vec3[] } {
    const n = opts.segments ?? Math.max(4, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 16)));
    const bank = ((opts.bankDeg ?? 8) * Math.PI) / 180;
    const wallColor = opts.wallColor ?? "#ec6fa8";
    const pt = (i: number): Vec3 => {
      const a = a0 + ((a1 - a0) * i) / n;
      return [c[0] + Math.cos(a) * radius, y0 + ((y1 - y0) * i) / n, c[1] + Math.sin(a) * radius];
    };
    const frames: Frame[] = [];
    const path: Vec3[] = [];
    // Each chord is lengthened so neighbouring segments overlap on the outside of the bend.
    const extra = width * Math.tan(Math.abs(a1 - a0) / n / 2) + 0.15;
    for (let i = 0; i < n; i++) {
      const base = frame(pt(i), pt(i + 1));
      const mid = at(base, base.length / 2);
      const toCentre: Vec3 = [c[0] - mid[0], 0, c[1] - mid[2]];
      const inside = Math.sign(dot(base.r, toCentre)) || 1;
      const cb = Math.cos(bank);
      const sb = Math.sin(bank) * inside;
      const r: Vec3 = sub(scale(base.r, cb), scale(base.u, sb));
      const u: Vec3 = add(scale(base.u, cb), scale(base.r, sb));
      const fr: Frame = { ...base, r, u, quat: quatFromBasis(r, u, base.f) };
      frames.push(fr);
      this.box(at(fr, fr.length / 2, 0, -0.5), [width, 1, fr.length + extra], fr.quat, "wood");
      const outer = -inside * (width / 2 + 0.5);
      this.box(at(fr, fr.length / 2, outer, 0.9), [1, 2.8, fr.length + extra], fr.quat, "block", wallColor);
      if (opts.innerRail !== false) {
        this.box(at(fr, fr.length / 2, -outer, 0.2), [1, 1.4, fr.length + extra * 0.2], fr.quat, "blocks");
      }
      path.push(add(pt(i), [0, 0.5, 0]));
    }
    path.push(add(pt(n), [0, 0.5, 0]));
    return { frames, path };
  }

  checkpoint(fr: Frame, s: number, at_: number, spread: number): Checkpoint {
    return { at: at_, pos: at(fr, s, 0, 0.6), across: fr.r, spread };
  }
}
