import * as THREE from "three";
import type { Match } from "../game/match";
import { mulberry32 } from "../game/math";
import { MAX_FIELD, type Participant } from "../game/roster";
import { gameStage, type GameStage } from "../game/modes";
import { STAGES } from "../game/stages";
import { Path } from "../game/path";
import type { StageDef } from "../game/types";
import type { InputMsg, SnapMsg, StateMsg } from "../net/protocol";
import { EMOTES, Hud } from "./hud";
import { cameraSteering, Controls } from "./input";
import { stageGuidance } from "./guidance";
import { Scene3D, type MarblePose } from "./render";
import { sfx, unlockAudio } from "./sfx";

export interface Frame {
  stage: number;
  st: number;
  poses: Map<string, MarblePose>;
}

/** Where marble positions come from: the local simulation, or the host over the network. */
export interface FrameSource {
  sample(nowMs: number): Frame | null;
  state(): StateMsg | null;
}

export class HostSource implements FrameSource {
  private cached: StateMsg | null = null;
  private cachedAt = -1;
  constructor(public match: Match) {}

  sample(): Frame {
    const run = this.match.run;
    const poses = new Map<string, MarblePose>();
    for (const m of run.marbles) {
      if (!run.active(m)) continue;
      const p = m.body.position;
      const q = m.body.quaternion;
      poses.set(m.p.id, { pos: new THREE.Vector3(p.x, p.y, p.z), quat: new THREE.Quaternion(q.x, q.y, q.z, q.w) });
    }
    return { stage: this.match.stageIdx, st: run.time, poses };
  }

  state(): StateMsg {
    const now = performance.now();
    if (!this.cached || now - this.cachedAt > 100) {
      this.cached = this.match.state();
      this.cachedAt = now;
    }
    return this.cached;
  }
}

/** Buffers host snapshots and renders slightly in the past so motion is smooth. */
export class RemoteSource implements FrameSource {
  private snaps: { at: number; s: SnapMsg }[] = [];
  private latestState: StateMsg | null = null;
  private delay = 110;
  private rosterIds: Set<string> | null;

  constructor(private expectedStage: GameStage | null = null, rosterIds?: string[]) {
    this.rosterIds = rosterIds ? new Set(rosterIds) : null;
  }

  private acceptsStage(stage: number) {
    return gameStage(stage) !== null && (this.expectedStage === null || stage === this.expectedStage);
  }

  pushSnap(s: SnapMsg) {
    if (!this.acceptsStage(s.stage)) return;
    this.snaps.push({ at: performance.now(), s });
    if (this.snaps.length > 30) this.snaps.shift();
  }

  pushState(s: StateMsg) {
    if (!this.acceptsStage(s.stage) || (this.expectedStage !== null && s.stageCount !== 1)) return;
    if (s.winners !== undefined && (!Array.isArray(s.winners) || s.winners.length > MAX_FIELD || new Set(s.winners).size !== s.winners.length ||
        s.winners.some(id => typeof id !== 'string' || (this.rosterIds !== null && !this.rosterIds.has(id))))) return;
    this.latestState = s;
  }

  state() {
    return this.latestState;
  }

  sample(now: number): Frame | null {
    const n = this.snaps.length;
    if (!n) return null;
    const t = now - this.delay;
    let a = this.snaps[0];
    let b = this.snaps[n - 1];
    for (let i = n - 1; i > 0; i--) {
      if (this.snaps[i - 1].at <= t) {
        a = this.snaps[i - 1];
        b = this.snaps[i];
        break;
      }
    }
    if (a.s.stage !== b.s.stage) a = b;
    const span = b.at - a.at;
    const k = span > 0 ? Math.min(1, Math.max(0, (t - a.at) / span)) : 1;
    const poses = new Map<string, MarblePose>();
    const ia = new Map(a.s.ids.map((id, i) => [id, i]));
    b.s.ids.forEach((id, j) => {
      const mb = b.s.m;
      const o = j * 7;
      const pos = new THREE.Vector3(mb[o], mb[o + 1], mb[o + 2]);
      const quat = new THREE.Quaternion(mb[o + 3], mb[o + 4], mb[o + 5], mb[o + 6]);
      const i = ia.get(id);
      if (i !== undefined) {
        const ma = a.s.m;
        const oa = i * 7;
        pos.lerpVectors(new THREE.Vector3(ma[oa], ma[oa + 1], ma[oa + 2]), pos, k);
        quat.slerpQuaternions(new THREE.Quaternion(ma[oa + 3], ma[oa + 4], ma[oa + 5], ma[oa + 6]), quat, k);
      }
      poses.set(id, { pos, quat });
    });
    return { stage: b.s.stage, st: a.s.st + (b.s.st - a.s.st) * k, poses };
  }
}

export interface GameOptions {
  roster: Participant[];
  me: string;
  source: FrameSource;
  isHost: boolean;
  practice?: boolean;
  /** Opaque server round captured at this game's start, never the current lobby round. */
  sendInput: (msg: InputMsg) => void;
  onLeave: () => void;
  onPlayAgain?: () => void;
}

const CAMS = [
  { dist: 6.5, height: 2.6, look: 0.6 },
  { dist: 11, height: 5, look: 0.4 },
  { dist: 3, height: 17, look: 0 },
];

/** The in-game screen: 3D scene, HUD, camera and input for one match. */
export class GameView {
  readonly el: HTMLElement;
  private scene: Scene3D;
  private hud: Hud;
  private controls: Controls;
  private stages: StageDef[] = [];
  private paths: Path[] = [];
  private stageIdx = -1;
  private yaw = 0;
  private pitch = 0;
  private cam = 0;
  private focus = new THREE.Vector3();
  private lastFocus = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private spectateId: string | null = null;
  private raf = 0;
  private lastT = performance.now();
  private lastSend = 0;
  private lastDashSent = 0;
  private lastPhase = "";
  private lastCount = -1;
  private lastGems = -1;
  private tagEls = new Map<string, HTMLElement>();
  private disposed = false;
  private menuOpen = false;
  private recoverBtn: HTMLButtonElement | null = null;
  private roster: Map<string, Participant>;
  private lobby = document.getElementById('app');
  private lobbyWasInert = this.lobby?.inert ?? false;

  constructor(private opts: GameOptions) {
    this.roster = new Map(opts.roster.map((p) => [p.id, p]));
    this.el = document.createElement("div");
    this.el.className = "game";
    this.el.tabIndex = 0;
    this.el.setAttribute('aria-label','Marble race controls');
    const canvas = document.createElement("canvas");
    canvas.className = "game-canvas";
    const stick = document.createElement("div");
    stick.className = "stick";
    const knob = document.createElement("div");
    knob.className = "knob";
    stick.append(knob);
    this.el.append(canvas, stick);
    document.body.append(this.el);
    // The lobby's Start button stays focused underneath; Enter must not press it again.
    (document.activeElement as HTMLElement | null)?.blur();

    this.scene = new Scene3D(canvas);
    this.scene.setRoster(opts.roster);
    this.controls = new Controls(this.el, stick, knob);
    this.hud = new Hud(opts.roster, opts.me, this.controls.touch);
    this.el.append(this.hud.root);
    if (this.lobby) this.lobby.inert = true;
    this.el.focus({preventScroll:true});
    this.stages = STAGES.map((mk) => mk());
    this.paths = this.stages.map(stage => new Path(stage.path));

    this.controls.onCamera = () => (this.cam = (this.cam + 1) % CAMS.length);
    this.controls.onSpectateNext = () => this.cycleSpectate();
    this.controls.onMenu = () => this.toggleMenu();
    this.hud.camBtn.onclick = () => { this.controls.onCamera(); this.el.focus({preventScroll:true}); };
    this.hud.menuBtn.onclick = () => this.toggleMenu();
    this.hud.spectateBtn.onclick = () => { this.cycleSpectate(); this.el.focus({preventScroll:true}); };
    const tap = (b: HTMLElement, f: () => void) => {
      b.addEventListener("pointerdown", (e) => {
        if ((b as HTMLButtonElement).disabled) return;
        e.preventDefault();
        e.stopPropagation();
        f();
        this.el.focus({preventScroll:true});
      });
      b.addEventListener('click', e => { if(e.detail === 0) { f(); this.el.focus({preventScroll:true}); } });
    };
    tap(this.hud.jumpBtn, () => this.controls.jump++);
    tap(this.hud.dashBtn, () => this.controls.dash++);
    let emoteIx = 0;
    tap(this.hud.emoteBtn, () => this.controls.sendEmote((emoteIx++ % EMOTES.length) + 1));
    this.el.addEventListener("pointerdown", () => {
      unlockAudio();
    });
    window.addEventListener("resize", this.onResize);
    this.loop();
  }

  private onResize = () => this.scene.resize();

  private toggleMenu() {
    this.menuOpen = !this.menuOpen;
    this.controls.reset();
    this.hud.menuBtn.setAttribute('aria-expanded', String(this.menuOpen));
    const old = this.el.querySelector(".game-menu");
    old?.remove();
    this.recoverBtn = null;
    if (!this.menuOpen) { this.el.focus({preventScroll:true}); return; }
    const menu = document.createElement("div");
    menu.className = "game-menu panel";
    const leave = document.createElement("button");
    leave.className = "btn danger";
    leave.textContent = this.opts.practice ? "End practice" : this.opts.isHost ? "End game for everyone" : "Leave game";
    leave.onclick = () => this.opts.onLeave();
    const close = document.createElement("button");
    close.className = "btn ghost";
    close.textContent = "Back to game";
    close.onclick = () => this.toggleMenu();
    const help = document.createElement('p');
    help.className = 'control-guide';
    help.textContent = 'Mac & Windows: WASD/arrows move · Space jumps · Shift dashes. Dash recharges in 3 seconds. Esc opens or closes this menu.';
    const extra = document.createElement('p');
    extra.className = 'control-guide';
    extra.textContent = 'Optional: left-drag to move; right-drag to look. C changes camera, V switches the marble you watch. Touch: left side to move, right side to look. The game keeps running.';
    const recover = document.createElement('button');
    this.recoverBtn = recover;
    recover.className = 'btn ghost';
    recover.textContent = 'Reset to checkpoint (R)';
    const state = this.opts.source.state();
    recover.disabled = !state || state.mode === 'survival' || state.phase !== 'play' ||
      state.rows.find(row => row.id === this.opts.me)?.status !== 'run';
    recover.onclick = () => { this.controls.respawn++; this.toggleMenu(); };
    menu.append(help, extra, recover, close, leave);
    this.el.append(menu);
    close.focus({preventScroll:true});
  }

  private cycleSpectate() {
    const st = this.opts.source.state();
    if (!st) return;
    const alive = st.rows.filter((r) => r.status !== "out").map((r) => r.id);
    if (!alive.length) return;
    const i = this.spectateId ? alive.indexOf(this.spectateId) : -1;
    this.spectateId = alive[(i + 1) % alive.length];
  }

  private enterStage(idx: number, frame: Frame) {
    this.stageIdx = idx;
    const def = this.stages[idx];
    this.scene.loadStage(def);
    this.spectateId = null;
    const mine = frame.poses.get(this.opts.me);
    if (def.path.length > 1) {
      const a = def.path[0];
      const b = def.path[1];
      this.yaw = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2]));
    } else if (mine) {
      this.yaw = Math.atan2(mine.pos.x, mine.pos.z);
    }
    this.pitch = 0;
    const p = mine?.pos ?? new THREE.Vector3(...(def.spawns[0] ?? [0, 0, 0]));
    this.focus.copy(p);
    this.lastFocus.copy(p);
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    this.frame(now, dt);
  };

  private frame(now: number, dt: number) {
    const frame = this.opts.source.sample(now);
    const state = this.opts.source.state();
    if (!frame) return;
    if (frame.stage !== this.stageIdx) this.enterStage(frame.stage, frame);
    const def = this.stages[this.stageIdx];

    // Camera look
    const [lx, ly] = this.controls.takeLook();
    this.yaw -= lx * 0.006;
    this.pitch = Math.max(-0.5, Math.min(0.9, this.pitch + ly * 0.004));

    // Who are we following?
    const mine = frame.poses.get(this.opts.me);
    let followId: string | null = mine ? this.opts.me : null;
    if (!mine && state) {
      // Stick with whoever we're watching until they drop out, then follow the leader.
      if (!this.spectateId || !frame.poses.has(this.spectateId)) {
        const leader = state.rows.find((r) => r.status !== "out" && frame.poses.has(r.id));
        this.spectateId = leader?.id ?? null;
      }
      followId = this.spectateId;
    }
    const target = followId ? frame.poses.get(followId)?.pos : undefined;
    if (target) {
      this.lastFocus.copy(this.focus);
      this.focus.lerp(target, 1 - Math.exp(-dt * 14));
      if (dt > 0) this.vel.lerp(this.focus.clone().sub(this.lastFocus).divideScalar(dt), 1 - Math.exp(-dt * 4));
    }

    // Auto-rotate the camera behind the direction of travel.
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const arena = def.mode === "gems" || def.mode === "survival";
    if (speed > 2.5 && now - this.controls.lastLook > 1500 && this.cam !== 2) {
      const want = Math.atan2(-this.vel.x, -this.vel.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * (arena ? 0.8 : 2.2) * Math.min(1, speed / 8));
    }

    // Steering input relative to camera
    this.controls.poll();
    const c = this.controls;
    const steering = cameraSteering(c.steerX, c.steerZ, this.yaw, c.dash !== this.lastDashSent);
    const input: InputMsg = {
      t: "input",
      x: steering.x,
      z: steering.z,
      jump: c.jump,
      dash: c.dash,
      respawn: c.respawn,
      emote: c.emote,
      emoteSeq: c.emoteSeq,
    };
    if (this.opts.isHost || now - this.lastSend > (window.parent !== window ? 50 : 33)) {
      this.opts.sendInput(input);
      this.lastSend = now;
      this.lastDashSent = c.dash;
    }

    // Scene
    this.scene.updateMarbles(frame.poses);
    this.scene.updateKinematics(frame.st);
    if (state && def.gemArea) this.scene.updateGems(state.gems, def.gemArea.y, now / 1000);
    else this.scene.updateGems([], 0, 0);

    const cfg = CAMS[this.cam];
    const cam = this.scene.camera;
    const dist = cfg.dist * (1 + this.pitch * 0.5);
    const h = cfg.height + this.pitch * 6;
    this.scene.placeCamera(this.focus, new THREE.Vector3(this.focus.x + Math.sin(this.yaw) * dist, this.focus.y + h, this.focus.z + Math.cos(this.yaw) * dist));
    cam.lookAt(this.focus.x - Math.sin(this.yaw) * cfg.look * 4, this.focus.y + cfg.look, this.focus.z - Math.cos(this.yaw) * cfg.look * 4);
    this.scene.render(this.focus, now / 1000);

    if (state) {
      if (this.recoverBtn) this.recoverBtn.disabled = state.mode === 'survival' || state.phase !== 'play' ||
        state.rows.find(row => row.id === this.opts.me)?.status !== 'run';
      const cd = state.cooldowns[this.opts.me];
      this.hud.update(state, {
        me: this.opts.me,
        // State can arrive before snapshots switch stage; label the HUD from the state's stage.
        stage: this.stages[state.stage] ?? def,
        spectating: mine ? null : followId,
        isHost: this.opts.isHost,
        dashReady: cd ? 1 - Math.min(1, cd[0] / 3) : 1,
        stageNames: this.stages.map((st) => st.name),
        guidance: stageGuidance(def, this.paths[this.stageIdx], mine ? [mine.pos.x, mine.pos.y, mine.pos.z] : undefined,
          this.yaw, state, frame.stage, this.opts.me),
      });
      this.sounds(state);
      this.nameTags(frame, state);
    }
  }

  private sounds(s: StateMsg) {
    const phaseKey = s.phase + s.stage;
    if (s.phase === "countdown") {
      const n = Math.ceil(s.phaseLeft);
      if (n !== this.lastCount && n > 0) sfx.tick();
      this.lastCount = n;
    }
    if (phaseKey !== this.lastPhase) {
      const mine = s.rows.find((r) => r.id === this.opts.me);
      if (s.phase === "play") sfx.go();
      if (s.phase === "results" && mine) (mine.q ? sfx.win : sfx.lose)();
      if (s.phase === "podium") (s.champion === this.opts.me || s.winners?.includes(this.opts.me) ? sfx.win : sfx.lose)();
      if (s.phase === "podium") this.showPodiumActions();
      this.lastPhase = phaseKey;
    }
    if (s.mode === "gems") {
      const g = s.rows.find((r) => r.id === this.opts.me)?.p ?? 0;
      if (this.lastGems >= 0 && g > this.lastGems) sfx.gem();
      this.lastGems = g;
    } else this.lastGems = -1;
  }

  private showPodiumActions() {
    const mk = (label: string, cls: string, f: () => void) => {
      const b = document.createElement("button");
      b.className = `btn ${cls}`;
      b.textContent = label;
      b.onclick = f;
      return b;
    };
    if (this.opts.isHost && this.opts.onPlayAgain) {
      this.hud.setPodiumActions([mk("Play again", "primary", this.opts.onPlayAgain), mk(this.opts.practice ? "Choose another game" : "Leave room", "ghost", this.opts.onLeave)]);
    } else {
      const wait = document.createElement("div");
      wait.className = "muted";
      wait.textContent = "Waiting for the host to start another round…";
      this.hud.setPodiumActions([wait, mk("Leave", "ghost", this.opts.onLeave)]);
    }
  }

  private nameTags(frame: Frame, state: StateMsg) {
    const cam = this.scene.camera;
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    const emotes = new Map(state.emotes);
    const seen = new Set<string>();
    const v = new THREE.Vector3();
    // Humans and emoters always get a tag; bots only the few nearest the camera.
    const nearBots = [...frame.poses]
      .filter(([id]) => this.roster.get(id)?.bot)
      .map(([id, pose]) => [id, pose.pos.distanceTo(cam.position)] as const)
      .filter(([, d]) => d < 18)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 6)
      .map(([id]) => id);
    const tagged = new Set(nearBots);
    // No tags over the results and podium cards (your own is kept during results only).
    const ended = state.phase === "results" || state.phase === "podium";
    // Priority: you, then other people, then emoting marbles, then the nearest bots.
    const rank = (id: string) =>
      id === this.opts.me ? 0 : !this.roster.get(id)?.bot ? 1 : emotes.has(id) ? 2 : 3 + nearBots.indexOf(id);
    const ids = [...frame.poses.keys()]
      .filter((id) => {
        const p = this.roster.get(id);
        if (!p) return false;
        if (state.phase === "podium") return false;
        if (ended) return id === this.opts.me;
        return !p.bot || tagged.has(id) || emotes.has(id);
      })
      .sort((a, b) => rank(a) - rank(b));
    const placed: [number, number][] = [];
    for (const id of ids) {
      const p = this.roster.get(id)!;
      const pose = frame.poses.get(id)!;
      const d = pose.pos.distanceTo(cam.position);
      const isMe = id === this.opts.me;
      v.copy(pose.pos);
      v.y += 0.95;
      v.project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
      const sx = ((v.x + 1) / 2) * w;
      const sy = ((1 - v.y) / 2) * h;
      // Skip a tag that would sit on top of one already shown.
      if (!isMe && placed.some(([px, py]) => Math.abs(px - sx) < 64 && Math.abs(py - sy) < 20)) continue;
      placed.push([sx, sy]);
      seen.add(id);
      let tag = this.tagEls.get(id);
      if (!tag) {
        tag = document.createElement("div");
        this.hud.tags.append(tag);
        this.tagEls.set(id, tag);
      }
      const emote = emotes.get(id);
      const label = isMe ? "▼ YOU" : p.name;
      const text = emote ? `${EMOTES[emote - 1]} ${label}` : label;
      if (tag.textContent !== text) tag.textContent = text;
      tag.className = `tag${isMe ? " me" : p.bot ? "" : " human"}`;
      tag.style.transform = `translate(-50%, -100%) translate(${sx}px, ${sy}px)`;
      tag.style.opacity = String(isMe ? 1 : Math.max(0.35, 1 - d / 70));
    }
    for (const [id, tag] of this.tagEls) if (!seen.has(id)) {
      tag.remove();
      this.tagEls.delete(id);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    this.controls.dispose();
    this.scene.renderer.dispose();
    this.scene.renderer.forceContextLoss();
    this.el.remove();
    if (this.lobby) this.lobby.inert = this.lobbyWasInert;
  }
}

export function randomSeed() {
  return Math.floor(mulberry32(Date.now())() * 2 ** 31);
}
