/** A new dash goes forwards when no steering direction is held, including from rest. */
export function cameraSteering(x: number, z: number, yaw: number, newDash = false) {
  if (newDash && Math.hypot(x, z) < 0.1) { x = 0; z = 1; }
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return { x: fx * z - fz * x, z: fz * z + fx * x };
}

/** Keyboard, mouse-drag and touch controls. Produces camera-relative steering. */
export class Controls {
  steerX = 0; // right
  steerZ = 0; // forward
  jump = 0;
  dash = 0;
  respawn = 0;
  emote = 0;
  emoteSeq = 0;
  lookDX = 0;
  lookDY = 0;
  lastLook = -1e9;
  onCamera: () => void = () => {};
  onSpectateNext: () => void = () => {};
  onMenu: () => void = () => {};
  private keys = new Set<string>();
  private joy = { id: -1, ox: 0, oy: 0, x: 0, y: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private disposers: (() => void)[] = [];
  readonly touch: boolean;

  constructor(root: HTMLElement, private stick: HTMLElement, knob: HTMLElement) {
    this.touch = matchMedia("(pointer: coarse)").matches;
    const on = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      window.addEventListener(t, f, opts);
      this.disposers.push(() => window.removeEventListener(t, f));
    };
    on("keydown", (e) => {
      if (e.code === "Escape" && !e.repeat) {
        this.onMenu();
        e.preventDefault();
        return;
      }
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select,button,[contenteditable="true"]')) return;
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === "Space") {
        this.jump++;
        e.preventDefault();
      }
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.dash++;
      if (e.code === "KeyR") this.respawn++;
      if (e.code === "KeyC") this.onCamera();
      if (e.code === "KeyV") {
        this.onSpectateNext();
        e.preventDefault();
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 6) this.sendEmote(n);
    });
    on("keyup", (e) => this.keys.delete(e.code));
    const reset = () => this.reset();
    on("blur", reset);
    const hidden = () => { if(document.hidden) reset(); };
    document.addEventListener('visibilitychange', hidden);
    this.disposers.push(() => document.removeEventListener('visibilitychange', hidden));

    const pd = (e: PointerEvent) => {
      if (e.target !== root) return;
      root.focus({preventScroll:true});
      if ((e.pointerType === "mouse" && e.button === 0 || e.pointerType === "touch" && e.clientX < window.innerWidth * 0.45) && this.joy.id < 0) {
        this.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
        stick.style.display = "block";
        stick.style.left = `${e.clientX}px`;
        stick.style.top = `${e.clientY}px`;
        knob.style.transform = "translate(-50%, -50%)";
      } else if (this.look.id < 0) {
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
      root.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const pm = (e: PointerEvent) => {
      if (e.pointerId === this.joy.id) {
        const dx = e.clientX - this.joy.ox;
        const dy = e.clientY - this.joy.oy;
        const l = Math.hypot(dx, dy);
        const max = 55;
        const k = l > max ? max / l : 1;
        this.joy.x = (dx * k) / max;
        this.joy.y = (dy * k) / max;
        knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
      } else if (e.pointerId === this.look.id) {
        this.lookDX += e.clientX - this.look.x;
        this.lookDY += e.clientY - this.look.y;
        this.look.x = e.clientX;
        this.look.y = e.clientY;
        this.lastLook = performance.now();
      }
    };
    const pu = (e: PointerEvent) => {
      if (e.pointerId === this.joy.id) {
        this.joy.id = -1;
        this.joy.x = this.joy.y = 0;
        stick.style.display = "none";
      }
      if (e.pointerId === this.look.id) this.look.id = -1;
      if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    };
    on("pointerdown", pd);
    on("pointermove", pm);
    on("pointerup", pu);
    on("pointercancel", pu);
    on('contextmenu', e => { if (e.target === root) e.preventDefault(); });
  }

  sendEmote(n: number) {
    this.emote = n;
    this.emoteSeq++;
  }

  reset() {
    this.keys.clear();
    this.joy.id = this.look.id = -1;
    this.joy.x = this.joy.y = this.lookDX = this.lookDY = 0;
    this.steerX = this.steerZ = 0;
    this.stick.style.display = "none";
  }

  /** Call once per frame. */
  poll() {
    const k = this.keys;
    let x = 0;
    let z = 0;
    if (k.has("KeyW") || k.has("ArrowUp")) z += 1;
    if (k.has("KeyS") || k.has("ArrowDown")) z -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) x += 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) x -= 1;
    if (this.joy.id >= 0) {
      x += this.joy.x;
      z -= this.joy.y;
    }
    const l = Math.hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    this.steerX = x;
    this.steerZ = z;
  }

  takeLook() {
    const r = [this.lookDX, this.lookDY];
    this.lookDX = this.lookDY = 0;
    return r;
  }

  dispose() {
    for (const d of this.disposers) d();
    this.stick.style.display = "none";
  }
}
