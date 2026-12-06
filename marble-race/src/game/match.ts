import * as CANNON from "cannon-es";
import { poseAt } from "./kinematics";
import { add, clamp, mulberry32, rotate, scale, type Vec3 } from "./math";
import { Path } from "./path";
import type { Participant } from "./roster";
import { STAGES } from "./stages";
import { gameStage } from "./modes";
import type { StageDef } from "./types";
import { BotBrain, type Intent } from "./bots";
import type { InputMsg, Phase, SnapMsg, StandingRow, StateMsg } from "../net/protocol";
import { sortedHumanIds, type MatchResultReport } from './results';

export const STEP = 1 / 60;
export const MARBLE_R = 0.5;
const G_TRACK = 1;
const G_MARBLE = 2;
const G_KIN = 4;

const PHASE_LEN: Record<Exclude<Phase, "play" | "podium">, number> = { intro: 3.2, countdown: 3, results: 5 };

export interface MarbleState {
  p: Participant;
  body: CANNON.Body;
  intent: Intent;
  counters: { jump: number; dash: number; respawn: number; emoteSeq: number } | null;
  grounded: number; // seconds since last ground contact
  jumpCd: number;
  dashCd: number;
  respawnCd: number;
  padCd: number;
  progress: number;
  checkpoint: number;
  /** Host-recorded, supported race positions, newest first. Never supplied by a client. */
  safePositions: Vec3[];
  nextSafeSample: number;
  finishedAt: number | null;
  eliminatedAt: number | null;
  gems: number;
  lastGemAt: number;
  emote: { id: number; until: number } | null;
  bot: BotBrain | null;
}

export interface Gem {
  x: number;
  z: number;
  value: number;
}

const centreDist = (m: MarbleState) => Math.hypot(m.body.position.x, m.body.position.z);

/** One stage's physics world. Lives on the host only. */
export class StageRun {
  readonly world: CANNON.World;
  readonly path: Path;
  readonly marbles: MarbleState[] = [];
  readonly kinBodies: CANNON.Body[] = [];
  readonly gems: Gem[] = [];
  readonly quota: number;
  time = 0;
  frozen = false;
  private padFrames: { r: Vec3; u: Vec3; f: Vec3 }[];
  /** Bumpers: bodies that kick marbles away on contact. */
  private springy = new Set<CANNON.Body>();
  private safeFloors = new Set<CANNON.Body>();

  constructor(readonly def: StageDef, entrants: Participant[], readonly rnd: () => number) {
    this.path = new Path(def.path);
    const n = entrants.length;
    this.quota =
      def.mode === "final" ? 1 : Math.max(2, Math.min(n - 1, Math.ceil(n * def.qualify)));

    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -20, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    (world.solver as CANNON.GSSolver).iterations = 10;
    world.allowSleep = false;
    const trackMat = new CANNON.Material("track");
    const marbleMat = new CANNON.Material("marble");
    const kinMat = new CANNON.Material("kin");
    const gripMat = new CANNON.Material("grip");
    const bounceMat = new CANNON.Material("bounce");
    world.addContactMaterial(new CANNON.ContactMaterial(marbleMat, trackMat, { friction: 0.35, restitution: 0.2 }));
    world.addContactMaterial(new CANNON.ContactMaterial(marbleMat, marbleMat, { friction: 0.05, restitution: 0.75 }));
    world.addContactMaterial(new CANNON.ContactMaterial(marbleMat, kinMat, { friction: 0.1, restitution: 0.6 }));
    world.addContactMaterial(new CANNON.ContactMaterial(marbleMat, gripMat, { friction: 0.9, restitution: 0.1 }));
    world.addContactMaterial(new CANNON.ContactMaterial(marbleMat, bounceMat, { friction: 0.05, restitution: 0.95 }));
    this.world = world;

    for (const s of def.statics) {
      if (s.ghost) continue;
      const shape =
        s.kind === "box"
          ? new CANNON.Box(new CANNON.Vec3(s.size[0] / 2, s.size[1] / 2, s.size[2] / 2))
          : new CANNON.Cylinder(s.radius, s.radius, s.height, 24);
      const body = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.STATIC,
        shape,
        position: new CANNON.Vec3(...s.pos),
        quaternion: s.kind === "box" ? new CANNON.Quaternion(...s.quat) : undefined,
        material: s.surface === "bumper" ? bounceMat : trackMat,
        collisionFilterGroup: G_TRACK,
        collisionFilterMask: G_MARBLE,
      });
      body.updateAABB();
      world.addBody(body);
      if (s.kind === "box" && (s.surface === "wood" || s.surface === "felt")) this.safeFloors.add(body);
      if (s.surface === "bumper") this.springy.add(body);
    }
    for (const k of def.kinematics) {
      const body = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.KINEMATIC,
        material: k.feel === "grip" ? gripMat : k.feel === "bouncy" ? bounceMat : kinMat,
        collisionFilterGroup: G_KIN,
        collisionFilterMask: G_MARBLE,
      });
      for (const part of k.parts) {
        const shape =
          part.shape === "cyl"
            ? new CANNON.Cylinder(part.size[0] / 2, part.size[0] / 2, part.size[1], 28)
            : new CANNON.Box(new CANNON.Vec3(part.size[0] / 2, part.size[1] / 2, part.size[2] / 2));
        const turn = new CANNON.Quaternion();
        if (part.yaw) turn.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), part.yaw);
        body.addShape(shape, new CANNON.Vec3(...part.offset), turn);
      }
      world.addBody(body);
      if (k.feel === "bouncy") this.springy.add(body);
      this.kinBodies.push(body);
    }
    this.syncKinematics(0);
    this.padFrames = def.pads.map((p) => ({ r: rotate(p.quat, [1, 0, 0]), u: rotate(p.quat, [0, 1, 0]), f: rotate(p.quat, [0, 0, 1]) }));

    // Shuffle start slots so nobody always starts at the front.
    const slots = def.spawns.slice(0, Math.max(n, 1)).map((s, i) => ({ s, k: i < n ? rnd() : 2 }));
    slots.sort((a, b) => a.k - b.k);
    entrants.forEach((p, i) => {
      const heavy = p.perk === "magnet";
      const body = new CANNON.Body({
        mass: heavy ? 1.3 : 1,
        shape: new CANNON.Sphere(MARBLE_R),
        material: marbleMat,
        linearDamping: p.perk === "aero" ? 0.12 : 0.18,
        angularDamping: 0.25,
        collisionFilterGroup: G_MARBLE,
        collisionFilterMask: G_TRACK | G_MARBLE | G_KIN,
      });
      const spawn = slots[i % slots.length].s;
      body.position.set(spawn[0], spawn[1], spawn[2]);
      world.addBody(body);
      this.marbles.push({
        p,
        body,
        intent: { x: 0, z: 0, jump: false, dash: false, respawn: false },
        counters: null,
        grounded: 0,
        jumpCd: 0,
        dashCd: 0,
        respawnCd: 0,
        padCd: 0,
        progress: 0,
        checkpoint: 0,
        safePositions: [],
        nextSafeSample: 0,
        finishedAt: null,
        eliminatedAt: null,
        gems: 0,
        lastGemAt: 0,
        emote: null,
        bot: p.bot ? new BotBrain(rnd) : null,
      });
    });
    if (def.gemArea) for (let i = 0; i < def.gemArea.count; i++) this.gems.push(this.spawnGem());
  }

  private spawnGem(): Gem {
    const a = this.def.gemArea!;
    return {
      x: a.min[0] + this.rnd() * (a.max[0] - a.min[0]),
      z: a.min[1] + this.rnd() * (a.max[1] - a.min[1]),
      value: this.rnd() < 0.12 ? 3 : 1,
    };
  }

  private syncKinematics(t: number) {
    this.def.kinematics.forEach((k, i) => {
      const pose = poseAt(k, t);
      const b = this.kinBodies[i];
      b.position.set(...pose.pos);
      b.quaternion.set(...pose.quat);
      b.velocity.set(...pose.vel);
      b.angularVelocity.set(...pose.angVel);
      b.aabbNeedsUpdate = true;
    });
  }

  marble(id: string) {
    return this.marbles.find((m) => m.p.id === id);
  }

  applyInput(id: string, msg: InputMsg) {
    const m = this.marble(id);
    if (!m || m.bot) return;
    const prev = m.counters;
    // Inputs come from other players' browsers: a NaN here would poison the physics world.
    const fin = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    const x = fin(msg.x);
    const z = fin(msg.z);
    const mag = Math.hypot(x, z);
    const k = mag > 1 ? 1 / mag : 1;
    m.intent.x = x * k;
    m.intent.z = z * k;
    if (prev) {
      if (msg.jump !== prev.jump) m.intent.jump = true;
      if (msg.dash !== prev.dash) m.intent.dash = true;
      if (msg.respawn !== prev.respawn) m.intent.respawn = true;
      if (msg.emoteSeq !== prev.emoteSeq && Number.isInteger(msg.emote) && msg.emote >= 1 && msg.emote <= 6) m.emote = { id: msg.emote, until: this.time + 2.5 };
    }
    m.counters = { jump: msg.jump, dash: msg.dash, respawn: msg.respawn, emoteSeq: msg.emoteSeq };
  }

  /** Hand a marble to the AI (its player disconnected). */
  botify(id: string) {
    const m = this.marble(id);
    if (m && !m.bot) m.bot = new BotBrain(this.rnd);
  }

  active(m: MarbleState) {
    return m.eliminatedAt === null;
  }

  step(h: number) {
    this.time += h;
    this.syncKinematics(this.time);
    for (const m of this.marbles) {
      if (!this.active(m)) continue;
      if (m.bot) m.intent = m.bot.think(this, m, h);
      this.control(m, h);
    }
    this.world.step(h);
    this.detectGround(h);
    for (const m of this.marbles) if (this.active(m)) this.rules(m);
  }

  private control(m: MarbleState, h: number) {
    const b = m.body;
    const v = b.velocity;
    const it = m.intent;
    m.jumpCd -= h;
    m.dashCd -= h;
    m.respawnCd -= h;
    m.padCd -= h;
    const mag = Math.hypot(it.x, it.z);
    if (mag > 0.01) {
      const dx = it.x / mag;
      const dz = it.z / mag;
      const grip = m.p.perk === "grip" ? 1.3 : 1;
      const onGround = m.grounded < 0.1;
      const accel = (onGround ? 17 : 6) * grip * b.mass * Math.min(1, mag);
      const maxSpeed = m.p.perk === "aero" ? 12.5 : 11;
      const along = v.x * dx + v.z * dz;
      if (along < maxSpeed) b.applyForce(new CANNON.Vec3(dx * accel, 0, dz * accel));
      // Extra braking when steering against the current motion.
      if (along < 0) b.applyForce(new CANNON.Vec3(dx * accel * 0.5, 0, dz * accel * 0.5));
    }
    if (it.jump) {
      if (m.grounded < 0.15 && m.jumpCd <= 0) {
        v.y = Math.max(v.y, 0) + 9.5;
        m.jumpCd = 0.35;
        m.grounded = 1;
      }
      it.jump = false;
    }
    if (it.dash) {
      if (m.dashCd <= 0) {
        let dx = it.x;
        let dz = it.z;
        if (Math.hypot(dx, dz) < 0.1) {
          dx = v.x;
          dz = v.z;
        }
        const l = Math.hypot(dx, dz);
        if (l > 0.01) {
          v.x += (dx / l) * 9;
          v.z += (dz / l) * 9;
          m.dashCd = 3;
        }
      }
      it.dash = false;
    }
    if (it.respawn) {
      if (m.respawnCd <= 0 && this.def.mode !== "survival" && m.finishedAt === null) this.respawn(m);
      it.respawn = false;
    }
  }

  private detectGround(h: number) {
    for (const m of this.marbles) m.grounded += h;
    for (const c of this.world.contacts) {
      const bi = c.bi;
      const bj = c.bj;
      // ni points from bi to bj; the surface under a marble pushes it up.
      if (bi.collisionFilterGroup === G_MARBLE && -c.ni.y > 0.5) this.touch(bi);
      if (bj.collisionFilterGroup === G_MARBLE && c.ni.y > 0.5) this.touch(bj);
      // Bumper kick: shove the marble away along the contact normal.
      const kick = 7;
      if (this.springy.has(bi) && bj.collisionFilterGroup === G_MARBLE) this.kick(bj, c.ni.x, c.ni.z, kick);
      if (this.springy.has(bj) && bi.collisionFilterGroup === G_MARBLE) this.kick(bi, -c.ni.x, -c.ni.z, kick);
    }
  }

  private kickCd = new Map<CANNON.Body, number>();

  private kick(body: CANNON.Body, nx: number, nz: number, speed: number) {
    if ((this.kickCd.get(body) ?? -1) > this.time) return;
    const l = Math.hypot(nx, nz);
    if (l < 0.2) return;
    body.velocity.x += (nx / l) * speed;
    body.velocity.z += (nz / l) * speed;
    body.velocity.y += 2;
    this.kickCd.set(body, this.time + 0.25);
  }

  private touch(body: CANNON.Body) {
    const m = this.marbles.find((x) => x.body === body);
    if (m) m.grounded = 0;
  }

  /** Find firm track with room for the whole marble, away from edges and launch pads. */
  private safePosition(p: Vec3, marble: MarbleState, includePlayers = false): Vec3 | null {
    const point = new CANNON.Vec3(...p);
    for (const floor of this.safeFloors) {
      const box = floor.shapes[0] as CANNON.Box;
      const local = floor.pointToLocalFrame(point);
      const margin = MARBLE_R + 0.3;
      if (Math.abs(local.x) > box.halfExtents.x - margin || Math.abs(local.z) > box.halfExtents.z - margin ||
          local.y < box.halfExtents.y + MARBLE_R - 0.2 || local.y > box.halfExtents.y + MARBLE_R + 0.4) continue;
      const normal = floor.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
      if (normal.y < 0.7) continue;
      local.y = box.halfExtents.y + MARBLE_R + 0.1;
      const candidate = floor.pointToWorldFrame(local);
      const nearPad = this.def.pads.some((pad, i) => {
        const fr = this.padFrames[i];
        const d = [candidate.x - pad.pos[0], candidate.y - pad.pos[1], candidate.z - pad.pos[2]];
        const along = (v: Vec3) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2];
        return Math.abs(along(fr.r)) < pad.half[0] + margin && Math.abs(along(fr.f)) < pad.half[1] + margin && Math.abs(along(fr.u)) < 2;
      });
      if (!nearPad && this.clearForReturn(candidate, marble.body, includePlayers)) return [candidate.x, candidate.y, candidate.z];
    }
    return null;
  }

  /** Check current obstacle poses again at return time; a moving gate may have arrived. */
  private clearForReturn(point: CANNON.Vec3, marble: CANNON.Body, includePlayers: boolean) {
    const radius = MARBLE_R + 0.15;
    for (const body of this.world.bodies) {
      if (body === marble || this.safeFloors.has(body) || (!includePlayers && body.collisionFilterGroup === G_MARBLE)) continue;
      if (body.aabbNeedsUpdate) body.updateAABB();
      const { lowerBound: lo, upperBound: hi } = body.aabb;
      if (point.x + radius < lo.x || point.x - radius > hi.x || point.y + radius < lo.y || point.y - radius > hi.y || point.z + radius < lo.z || point.z - radius > hi.z) continue;
      const bodyLocal = body.pointToLocalFrame(point);
      for (let i = 0; i < body.shapes.length; i++) {
        const shape = body.shapes[i];
        const local = body.shapeOrientations[i].conjugate().vmult(bodyLocal.vsub(body.shapeOffsets[i]));
        let distance: number;
        if (shape instanceof CANNON.Box) {
          distance = Math.hypot(Math.max(0, Math.abs(local.x) - shape.halfExtents.x), Math.max(0, Math.abs(local.y) - shape.halfExtents.y), Math.max(0, Math.abs(local.z) - shape.halfExtents.z));
        } else if (shape instanceof CANNON.Cylinder) {
          distance = Math.hypot(Math.max(0, Math.hypot(local.x, local.z) - Math.max(shape.radiusTop, shape.radiusBottom)), Math.max(0, Math.abs(local.y) - shape.height / 2));
        } else distance = local.length() - shape.boundingSphereRadius;
        if (distance < radius) return false;
      }
    }
    return true;
  }

  private rememberSafePosition(m: MarbleState) {
    if ((this.def.mode !== "race" && this.def.mode !== "final") || this.frozen || m.finishedAt !== null ||
        m.grounded > STEP || m.respawnCd > 0 || this.time < m.nextSafeSample) return;
    m.nextSafeSample = this.time + 0.2;
    const b = m.body.position;
    const p = this.safePosition([b.x, b.y, b.z], m);
    if (!p) return;
    const last = m.safePositions[0];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 0.5) return;
    m.safePositions.unshift(p);
    m.safePositions.length = Math.min(m.safePositions.length, 8);
  }

  respawn(m: MarbleState, afterFall = false) {
    let p: Vec3 | null = null;
    if (!afterFall) m.safePositions = [];
    if (afterFall && (this.def.mode === "race" || this.def.mode === "final")) {
      // Consume attempts so an immediate second fall tries an older spot, then the checkpoint.
      while (m.safePositions.length && !p) p = this.safePosition(m.safePositions.shift()!, m, true);
    }
    if (!p) {
      const cps = this.def.checkpoints;
      const cp = cps[Math.min(m.checkpoint, cps.length - 1)];
      if (!cp) return;
      const off = (this.rnd() * 2 - 1) * cp.spread;
      p = add(cp.pos, scale(cp.across, off));
      p[1] += 0.5;
    }
    m.body.position.set(...p);
    m.body.velocity.set(0, 0, 0);
    m.body.angularVelocity.set(0, 0, 0);
    m.body.force.set(0, 0, 0);
    m.body.torque.set(0, 0, 0);
    m.body.aabbNeedsUpdate = true;
    if (this.path.total > 0) m.progress = this.path.project(p);
    m.respawnCd = 1.5;
    m.grounded = 0;
  }

  private rules(m: MarbleState) {
    const b = m.body;
    const pos: Vec3 = [b.position.x, b.position.y, b.position.z];
    const def = this.def;

    // Fell off the course: below the kill plane, or airborne far too long.
    if (pos[1] < def.killY || (def.mode !== "survival" && m.grounded > 2.2)) {
      if (def.mode === "survival") {
        if (!this.frozen) {
          m.eliminatedAt = this.time;
          this.world.removeBody(b);
        } else this.respawnAtCentre(m);
      } else this.respawn(m, true);
      return;
    }

    this.rememberSafePosition(m);

    // Floor pads: boost, jump, turn arrows and conveyors.
    def.pads.forEach((pad, i) => {
      const fr = this.padFrames[i];
      const d: Vec3 = [pos[0] - pad.pos[0], pos[1] - pad.pos[1], pos[2] - pad.pos[2]];
      const lx = d[0] * fr.r[0] + d[1] * fr.r[1] + d[2] * fr.r[2];
      const ly = d[0] * fr.u[0] + d[1] * fr.u[1] + d[2] * fr.u[2];
      const lz = d[0] * fr.f[0] + d[1] * fr.f[1] + d[2] * fr.f[2];
      if (Math.abs(lx) > pad.half[0] || Math.abs(lz) > pad.half[1] || ly < -0.3 || ly > 1.4) return;
      const v = b.velocity;
      const dir = pad.dir;
      if (pad.type === "conveyor") {
        // Continuous push, applied every step while on the belt.
        const along = v.x * dir[0] + v.z * dir[2];
        if (along < 9) {
          v.x += dir[0] * 30 * STEP;
          v.z += dir[2] * 30 * STEP;
        }
        return;
      }
      if (m.padCd > 0) return;
      if (pad.type === "turn") {
        const speed = Math.max(9, Math.hypot(v.x, v.z));
        const hl = Math.hypot(dir[0], dir[2]) || 1;
        v.x = (dir[0] / hl) * speed;
        v.z = (dir[2] / hl) * speed;
        m.padCd = 0.5;
        return;
      }
      const along = v.x * dir[0] + v.y * dir[1] + v.z * dir[2];
      const target = pad.type === "boost" ? 20 : 12;
      if (along < target) {
        const k = target - along;
        v.x += dir[0] * k;
        v.y += dir[1] * k;
        v.z += dir[2] * k;
      }
      if (pad.type === "jump") v.y = 10.5;
      m.padCd = 0.4;
    });

    if (this.path.total > 0) {
      m.progress = this.path.project(pos);
      const cps = def.checkpoints;
      while (m.checkpoint + 1 < cps.length && m.progress >= cps[m.checkpoint + 1].at && pos[1] > def.killY + 2) m.checkpoint++;
    }

    if (this.frozen) return;

    if (def.finish && m.finishedAt === null) {
      const f = def.finish;
      const done =
        f.kind === "plane"
          ? pos[2] < f.z && pos[1] > f.minY
          : Math.hypot(pos[0] - f.pos[0], pos[1] - f.pos[1], pos[2] - f.pos[2]) < f.radius;
      if (done) m.finishedAt = this.time;
    }

    if (def.gemArea) {
      const r = m.p.perk === "magnet" ? 2.2 : 1.3;
      for (let i = 0; i < this.gems.length; i++) {
        const g = this.gems[i];
        const dx = g.x - pos[0];
        const dz = g.z - pos[2];
        if (dx * dx + dz * dz < r * r && Math.abs(pos[1] - def.gemArea.y) < 1.6) {
          m.gems += g.value;
          m.lastGemAt = this.time;
          this.gems[i] = this.spawnGem();
        }
      }
    }
  }

  private respawnAtCentre(m: MarbleState) {
    m.body.position.set((this.rnd() - 0.5) * 6, 1, (this.rnd() - 0.5) * 6);
    m.body.velocity.set(0, 0, 0);
  }

  finishedCount() {
    return this.marbles.filter((m) => m.finishedAt !== null).length;
  }

  aliveCount() {
    return this.marbles.filter((m) => m.eliminatedAt === null).length;
  }

  isOver(): boolean {
    const mode = this.def.mode;
    if (this.time >= this.def.timeLimit) return true;
    if (mode === "race") return this.finishedCount() >= this.quota;
    if (mode === "survival") return this.aliveCount() <= this.quota;
    if (mode === "final") return this.finishedCount() >= 1;
    return false;
  }

  /** Best first. */
  standings(): MarbleState[] {
    const list = [...this.marbles];
    const mode = this.def.mode;
    if (mode === "gems") return list.sort((a, b) => b.gems - a.gems || a.lastGemAt - b.lastGemAt);
    if (mode === "survival")
      // Survivors first (nearest the centre leads), then the latest to fall.
      return list.sort((a, b) => {
        if (a.eliminatedAt === null && b.eliminatedAt === null) return centreDist(a) - centreDist(b);
        return (b.eliminatedAt ?? Infinity) - (a.eliminatedAt ?? Infinity);
      });
    return list.sort((a, b) => {
      if (a.finishedAt !== null || b.finishedAt !== null) return (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity);
      return b.progress - a.progress;
    });
  }

  qualifiers(): Participant[] {
    const st = this.standings();
    if (this.def.mode === "survival") {
      const alive = st.filter((m) => m.eliminatedAt === null);
      return (alive.length >= 2 ? alive : st.slice(0, 2)).map((m) => m.p);
    }
    return st.slice(0, this.quota).map((m) => m.p);
  }
}

/** The whole show: stage playlist, phases and qualification. Host only. */
export class Match {
  stageIdx = 0;
  phase: Phase = "intro";
  phaseT = 0;
  run: StageRun;
  entrants: Participant[];
  qualified = new Set<string>();
  champion: string | undefined;
  podium: string[] = [];
  winners: string[] = [];
  /** Winner of each completed stage, by stage index: first finisher, top gem scorer, or top survivor. */
  stageWinners: string[] = [];
  /** Standings captured when the stage ended, so the board stops shuffling. */
  private finalOrder: Map<string, number> | null = null;
  private acc = 0;
  private rnd: () => number;
  private dropped = new Set<string>();
  private finalResult: MatchResultReport | undefined;

  readonly stages = STAGES;

  constructor(readonly roster: Participant[], seed = Date.now() & 0xffffffff, startAt = 0, readonly singleStage = false) {
    this.rnd = mulberry32(seed);
    this.entrants = roster;
    this.stageIdx = gameStage(startAt) ?? 0;
    this.run = new StageRun(this.stages[this.stageIdx](), roster, this.rnd);
  }

  get stageCount() {
    return this.singleStage ? 1 : this.stages.length;
  }

  setInput(id: string, msg: InputMsg) {
    this.run.applyInput(id, msg);
  }

  dropPlayer(id: string) {
    this.dropped.add(id);
    this.run.botify(id);
  }

  update(dt: number) {
    // Allow up to a second of catch-up so a throttled host tab doesn't slow everyone to a crawl.
    this.acc = Math.min(this.acc + dt, 1);
    while (this.acc >= STEP) {
      this.tick(STEP);
      this.acc -= STEP;
    }
  }

  tick(h: number) {
    this.phaseT += h;
    switch (this.phase) {
      case "intro":
        if (this.phaseT >= PHASE_LEN.intro) this.setPhase("countdown");
        break;
      case "countdown":
        if (this.phaseT >= PHASE_LEN.countdown) this.setPhase("play");
        break;
      case "play":
        this.run.step(h);
        if (this.isOver()) this.endStage();
        break;
      case "results":
        this.run.step(h);
        if (this.phaseT >= PHASE_LEN.results) this.nextStage();
        break;
      case "podium":
        this.run.step(h);
        break;
    }
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.phaseT = 0;
  }

  private isOver() {
    if (!this.singleStage) return this.run.isOver();
    if (this.run.time >= this.run.def.timeLimit) return true;
    if (this.run.def.mode === "survival") return this.run.aliveCount() <= 1;
    if (this.run.def.mode === "race" || this.run.def.mode === "final") return this.run.finishedCount() > 0;
    return false;
  }

  private tied(a: MarbleState, b: MarbleState) {
    const equal = (x: number, y: number) => Math.abs(x - y) < 1e-7;
    if (this.run.def.mode === "gems") return a.gems === b.gems && equal(a.lastGemAt, b.lastGemAt);
    if (this.run.def.mode === "survival") {
      if (a.eliminatedAt === null && b.eliminatedAt === null) return equal(centreDist(a), centreDist(b));
      return a.eliminatedAt !== null && b.eliminatedAt !== null && equal(a.eliminatedAt, b.eliminatedAt);
    }
    if (a.finishedAt !== null || b.finishedAt !== null)
      return a.finishedAt !== null && b.finishedAt !== null && equal(a.finishedAt, b.finishedAt);
    return equal(a.progress, b.progress);
  }

  private endStage() {
    this.run.frozen = true;
    const standings = this.run.standings();
    this.finalOrder = new Map(standings.map((m, i) => [m.p.id, i]));
    if (this.singleStage) {
      const humanIds = sortedHumanIds(this.roster);
      if (humanIds.length && !humanIds.some(id => this.dropped.has(id))) {
        const mode = gameStage(this.stageIdx)!;
        const endedAt = this.run.time;
        this.finalResult = {
          version: 1,
          mode,
          players: humanIds.map(id => {
            const marble = this.run.marble(id)!;
            const score = mode === 1 ? marble.gems : mode === 2
              ? Math.round((marble.eliminatedAt ?? endedAt) * 1000)
              : marble.finishedAt === null ? null : Math.round(marble.finishedAt * 1000);
            return { id, score };
          }),
        };
      }
      const top = standings[0];
      this.winners = top ? standings.filter(m => this.tied(top, m)).map(m => m.p.id) : [];
      this.champion = this.winners.length === 1 ? this.winners[0] : undefined;
      this.podium = standings.slice(0, 3).map(m => m.p.id);
      this.qualified = new Set(this.winners);
      if (this.champion) this.stageWinners[this.stageIdx] = this.champion;
      this.setPhase("podium");
      return;
    }
    const q = this.run.qualifiers();
    const top = this.run.standings()[0];
    if (top) this.stageWinners[this.stageIdx] = top.p.id;
    this.qualified = new Set(q.map((p) => p.id));
    if (this.run.def.mode === "final") {
      const st = this.run.standings();
      this.champion = st[0]?.p.id;
      this.podium = st.slice(0, 3).map((m) => m.p.id);
      this.setPhase("podium");
    } else {
      this.entrants = q;
      this.setPhase("results");
    }
  }

  private nextStage() {
    this.stageIdx++;
    this.run = new StageRun(this.stages[this.stageIdx](), this.entrants, this.rnd);
    for (const id of this.dropped) this.run.botify(id);
    this.qualified = new Set();
    this.finalOrder = null;
    this.setPhase("intro");
  }

  snapshot(): SnapMsg {
    const ids: string[] = [];
    const m: number[] = [];
    const r = (v: number) => Math.round(v * 1000) / 1000;
    for (const mb of this.run.marbles) {
      if (!this.run.active(mb)) continue;
      const p = mb.body.position;
      const q = mb.body.quaternion;
      ids.push(mb.p.id);
      m.push(r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w));
    }
    return { t: "snap", stage: this.stageIdx, st: r(this.run.time), ids, m };
  }

  state(): StateMsg {
    const run = this.run;
    const ended = this.phase === "results" || this.phase === "podium";
    const total = run.path.total || 1;
    const order = this.finalOrder;
    const standings = order ? [...run.marbles].sort((a, b) => order.get(a.p.id)! - order.get(b.p.id)!) : run.standings();
    const rows: StandingRow[] = standings.map((m) => {
      const status: StandingRow["status"] = m.eliminatedAt !== null ? "out" : m.finishedAt !== null ? "fin" : "run";
      const row: StandingRow = {
        id: m.p.id,
        status,
        p: run.def.mode === "gems" ? m.gems : Math.round(clamp(m.progress / total, 0, 1) * 1000) / 1000,
      };
      if (ended && this.qualified.has(m.p.id)) row.q = 1;
      return row;
    });
    const phaseLeft =
      this.phase === "play" || this.phase === "podium" ? 0 : Math.max(0, PHASE_LEN[this.phase] - this.phaseT);
    const cooldowns: Record<string, [number, number]> = {};
    for (const m of run.marbles) if (!m.p.bot) cooldowns[m.p.id] = [Math.max(0, m.dashCd), Math.max(0, m.respawnCd)];
    const mode = run.def.mode;
    return {
      t: "state",
      stage: this.stageIdx,
      stageCount: this.stageCount,
      mode,
      phase: this.phase,
      phaseLeft: Math.round(phaseLeft * 10) / 10,
      timeLeft: Math.max(0, Math.round((run.def.timeLimit - run.time) * 10) / 10),
      quota: this.singleStage ? 1 : run.quota,
      done: mode === "race" || mode === "final" ? run.finishedCount() : mode === "survival" ? run.aliveCount() : 0,
      rows,
      gems: run.gems.map((g) => [Math.round(g.x * 100) / 100, Math.round(g.z * 100) / 100, g.value]),
      emotes: run.marbles.filter((m) => m.emote && m.emote.until > run.time).map((m) => [m.p.id, m.emote!.id]),
      cooldowns,
      finishers:
        mode === "race" || mode === "final"
          ? run.marbles
              .filter((m) => m.finishedAt !== null)
              .sort((a, b) => a.finishedAt! - b.finishedAt!)
              .map((m) => [m.p.id, Math.round(m.finishedAt! * 10) / 10])
          : [],
      stageWinners: Array.from(this.stageWinners, (w) => w ?? ""),
      champion: this.champion,
      winners: this.singleStage && ended ? [...this.winners] : undefined,
      result: this.finalResult ? { ...this.finalResult, players: this.finalResult.players.map(player => ({ ...player })) } : undefined,
      podium: this.podium.length ? this.podium : undefined,
    };
  }
}
