import { IDENTITY, add, quatAxisAngle, quatMul, rotate, scale, type Quat, type Vec3 } from "./math";
import type { KinematicDef } from "./types";

export interface Pose {
  pos: Vec3;
  quat: Quat;
  vel: Vec3;
  angVel: Vec3;
}

/** Pose of a moving obstacle at stage time t. Pure, so host and clients agree. */
export function poseAt(k: KinematicDef, t: number): Pose {
  const m = k.motion;
  if (m.type === "spin") {
    const ramp = m.ramp ?? 0;
    const angle = (m.phase ?? 0) + m.speed * (t + (ramp * t * t) / 2);
    const w = m.speed * (1 + ramp * t);
    return {
      pos: k.origin,
      quat: quatMul(k.baseQuat, quatAxisAngle([0, 1, 0], angle)),
      vel: [0, 0, 0],
      angVel: rotate(k.baseQuat, [0, w, 0]),
    };
  }
  const omega = (Math.PI * 2) / m.period;
  const phase = omega * t + (m.phase ?? 0);
  if (m.type === "swing") {
    const angle = m.amp * Math.sin(phase);
    const w = m.amp * omega * Math.cos(phase);
    return {
      pos: k.origin,
      quat: quatMul(k.baseQuat, quatAxisAngle(m.axis, angle)),
      vel: [0, 0, 0],
      angVel: rotate(k.baseQuat, scale(m.axis, w)),
    };
  }
  return {
    pos: add(k.origin, scale(m.axis, m.amp * Math.sin(phase))),
    quat: k.baseQuat ?? IDENTITY,
    vel: scale(m.axis, m.amp * omega * Math.cos(phase)),
    angVel: [0, 0, 0],
  };
}
