import * as CANNON from "cannon-es";
import { poseAt } from "./kinematics";
import { rotate, type Vec3 } from "./math";
import type { MarbleState, StageRun } from "./match";

export interface Intent {
  x: number;
  z: number;
  jump: boolean;
  dash: boolean;
  respawn: boolean;
}

const ray = new CANNON.RaycastResult();
const from = new CANNON.Vec3();
const to = new CANNON.Vec3();

/** A simple steering AI. Imperfect on purpose so people can beat it. */
export class BotBrain {
  readonly skill: number;
  lane: number;
  private stuckT = 0;
  private stuckCount = 0;
  private avoid = 0;
  private avoidT = 0;
  private thinkT = 0;
  private goal: Vec3 | null = null;
  private home: number;
  private skipNext = false;
  private lastLowTtc = Infinity;

  constructor(private rnd: () => number) {
    this.skill = 0.78 + rnd() * 0.2;
    this.lane = (rnd() * 2 - 1) * 4.2;
    this.home = rnd() * Math.PI * 2;
  }

  think(run: StageRun, m: MarbleState, h: number): Intent {
    const mode = run.def.mode;
    if (mode === "survival") return this.survive(run, m, h);
    if (mode === "gems") return this.gather(run, m, h);
    return this.race(run, m, h);
  }

  private pos(m: MarbleState): Vec3 {
    const p = m.body.position;
    return [p.x, p.y, p.z];
  }

  private race(run: StageRun, m: MarbleState, h: number): Intent {
    const pos = this.pos(m);
    const fork = run.def.forks.find((f) => m.progress >= f.from - 6 && m.progress <= f.to);
    let lane = this.lane;
    if (fork) lane = Math.sign(lane || 1) * Math.max(Math.abs(lane), fork.minLane);
    lane += this.avoid;
    const look = run.path.pointAt(m.progress + 5);
    const right: Vec3 = [-look.dir[2], 0, look.dir[0]];
    const rl = Math.hypot(right[0], right[2]) || 1;
    const tx = look.pos[0] + (right[0] / rl) * lane;
    const tz = look.pos[2] + (right[2] / rl) * lane;
    let dx = tx - pos[0];
    let dz = tz - pos[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;

    const intent: Intent = { x: dx * this.skill, z: dz * this.skill, jump: false, dash: false, respawn: false };
    this.thinkT -= h;
    if (this.thinkT <= 0) {
      this.thinkT = 0.15;
      // Look ahead for a block in the way and sidestep it.
      from.set(pos[0], pos[1], pos[2]);
      to.set(pos[0] + dx * 3.2, pos[1], pos[2] + dz * 3.2);
      ray.reset();
      run.world.raycastClosest(from, to, { collisionFilterMask: 1 | 4, skipBackfaces: true }, ray);
      if (ray.hasHit && Math.abs(ray.hitNormalWorld.y) < 0.6) {
        if (this.avoidT <= 0) this.avoid = this.rnd() < 0.5 ? -2.6 : 2.6;
        this.avoidT = 0.8;
        if (ray.body?.type === CANNON.Body.KINEMATIC && this.rnd() < 0.3) intent.jump = true;
      }
    }
    this.avoidT -= h;
    if (this.avoidT <= 0) this.avoid *= 0.9;

    const v = m.body.velocity;
    const speed = Math.hypot(v.x, v.z);
    this.stuckT = speed < 1.2 ? this.stuckT + h : 0;
    if (this.stuckT > 1) {
      intent.jump = true;
      this.lane = (this.rnd() * 2 - 1) * 4.2;
      this.stuckT = 0;
      if (++this.stuckCount >= 3 && m.respawnCd <= 0) {
        intent.respawn = true;
        this.stuckCount = 0;
      }
    } else if (speed > 4) this.stuckCount = 0;
    if (m.dashCd <= 0 && speed > 4 && this.rnd() < h * 0.25 * this.skill) intent.dash = true;
    return intent;
  }

  private gather(run: StageRun, m: MarbleState, h: number): Intent {
    const pos = this.pos(m);
    this.thinkT -= h;
    if (this.thinkT <= 0 || !this.goal) {
      this.thinkT = 0.6 + this.rnd() * 0.6;
      let best: Vec3 | null = null;
      let bestScore = Infinity;
      for (const g of run.gems) {
        const d = Math.hypot(g.x - pos[0], g.z - pos[2]) / g.value + this.rnd() * 4;
        if (d < bestScore) {
          bestScore = d;
          best = [g.x, 0, g.z];
        }
      }
      this.goal = best;
    }
    const intent: Intent = { x: 0, z: 0, jump: false, dash: false, respawn: false };
    if (this.goal) {
      const dx = this.goal[0] - pos[0];
      const dz = this.goal[2] - pos[2];
      const l = Math.hypot(dx, dz) || 1;
      intent.x = (dx / l) * this.skill;
      intent.z = (dz / l) * this.skill;
      if (l < 1) this.thinkT = 0;
      if (l > 8 && m.dashCd <= 0 && this.rnd() < h * 0.4) intent.dash = true;
    }
    // Hop over a sweeper if one is about to hit.
    for (const k of run.kinBodies) {
      const dx = k.position.x - pos[0];
      const dz = k.position.z - pos[2];
      if (Math.hypot(dx, dz) < 5 && this.rnd() < h * 2 * this.skill) intent.jump = true;
    }
    return intent;
  }

  private survive(run: StageRun, m: MarbleState, h: number): Intent {
    const pos = this.pos(m);
    this.home += h * 0.15 * (this.skill - 0.85);
    const r = 4.5;
    const hx = Math.cos(this.home) * r;
    const hz = Math.sin(this.home) * r;
    let dx = hx - pos[0];
    let dz = hz - pos[2];
    const dist = Math.hypot(dx, dz);
    const scaleIn = Math.min(1, dist / 3);
    dx /= dist || 1;
    dz /= dist || 1;
    const intent: Intent = { x: dx * scaleIn * this.skill, z: dz * scaleIn * this.skill, jump: false, dash: false, respawn: false };

    const phi = Math.atan2(pos[2], pos[0]);
    let lowTtc = Infinity;
    let highTtc = Infinity;
    for (const sw of run.def.sweepers ?? []) {
      const ttc = timeToSweep(run, sw.kin, phi);
      if (sw.height === "low") lowTtc = Math.min(lowTtc, ttc);
      else highTtc = Math.min(highTtc, ttc);
    }
    // A new pass of the low bar: decide once whether this bot fumbles it.
    if (lowTtc > this.lastLowTtc + 0.5) this.skipNext = this.rnd() > 0.55 + this.skill * 0.42;
    this.lastLowTtc = lowTtc;
    const window = 0.16 + (1 - this.skill) * 0.25;
    if (lowTtc > 0.08 && lowTtc < window + 0.12 && !this.skipNext && !(highTtc < 0.7 && this.skill > 0.9)) intent.jump = true;
    return intent;
  }
}

/** Seconds until a full-diameter sweeper arm passes polar angle phi. */
export function timeToSweep(run: StageRun, kin: number, phi: number): number {
  const k = run.def.kinematics[kin];
  const now = poseAt(k, run.time);
  const later = poseAt(k, run.time + 0.05);
  const a0 = armAngle(now.quat);
  const a1 = armAngle(later.quat);
  let da = wrapPi(a1 - a0);
  const w = da / 0.05;
  if (Math.abs(w) < 1e-4) return Infinity;
  da = w > 0 ? phi - a0 : a0 - phi;
  const delta = ((da % Math.PI) + Math.PI) % Math.PI;
  return delta / Math.abs(w);
}

function armAngle(q: [number, number, number, number]) {
  const d = rotate(q, [1, 0, 0]);
  return Math.atan2(d[2], d[0]);
}

function wrapPi(a: number) {
  while (a > Math.PI / 2) a -= Math.PI;
  while (a < -Math.PI / 2) a += Math.PI;
  return a;
}
