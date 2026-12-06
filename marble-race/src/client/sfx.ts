/** Tiny synthesised sound effects, so the game ships with no audio files. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
const preferenceKey = 'marble-sound-muted';

export function initialiseSound() {
  try {
    muted = localStorage.getItem(preferenceKey) === 'true';
    applyMute();
  } catch { /* A blocked preference store must never prevent play. */ }
}

function applyMute() {
  if (ctx && master) master.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime);
  if (typeof document !== 'undefined') document.querySelectorAll<HTMLButtonElement>('[data-marble-sound]').forEach(renderSoundButton);
}

export function setMuted(m: boolean) {
  muted = m;
  applyMute();
  try { localStorage.setItem(preferenceKey, String(muted)); } catch { /* Session choice is retained. */ }
}
export function isMuted() {
  return muted;
}

export function unlockAudio() {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.setValueAtTime(muted ? 0 : 1, ctx.currentTime);
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
  }
  void ctx?.resume().catch(() => {});
}

function renderSoundButton(button: HTMLButtonElement) {
  button.setAttribute('aria-label', 'Sound muted');
  button.setAttribute('aria-pressed', String(muted));
  button.title = muted ? 'Turn sound on' : 'Mute sound';
  button.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/>${muted ? '<path d="m16 9 5 6m0-6-5 6"/>' : '<path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>'}</svg>`;
  if (button.dataset.marbleSound !== 'compact') button.append(document.createTextNode(muted ? ' Sound off' : ' Sound on'));
}

export function soundButton(className: string, compact = false) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = className;
  button.dataset.marbleSound = compact ? 'compact' : 'label';
  renderSoundButton(button);
  button.onclick = () => { setMuted(!muted); renderSoundButton(button); if (!muted) unlockAudio(); };
  return button;
}

export function tone(freq: number, dur = 0.12, type: OscillatorType = "triangle", vol = 0.12, slide = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  tick: () => tone(520, 0.12, "square", 0.06),
  go: () => tone(880, 0.35, "square", 0.08, 1.5),
  gem: () => {
    tone(1200, 0.08, "sine", 0.1);
    setTimeout(() => tone(1800, 0.1, "sine", 0.08), 60);
  },
  jump: () => tone(300, 0.12, "sine", 0.05, 2),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.25, "triangle", 0.1), i * 120)),
  lose: () => [392, 330, 262].forEach((f, i) => setTimeout(() => tone(f, 0.3, "sawtooth", 0.05), i * 160)),
};
