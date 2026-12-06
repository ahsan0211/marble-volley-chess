import * as THREE from "three";
import { mulberry32 } from "../game/math";

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function toTexture(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Warm wooden planks running along the texture's v axis, with dark grooves. */
export function woodTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  const rnd = mulberry32(7);
  const planks = 4;
  const pw = 512 / planks;
  const tones = ["#b98654", "#a8743f", "#c49461", "#9d6a3a", "#b07c48"];
  for (let i = 0; i < planks; i++) {
    g.fillStyle = tones[i % tones.length];
    g.fillRect(i * pw, 0, pw, 512);
    for (let k = 0; k < 40; k++) {
      const x = i * pw + rnd() * pw;
      g.strokeStyle = `rgba(${60 + rnd() * 40},${30 + rnd() * 20},10,${0.08 + rnd() * 0.12})`;
      g.lineWidth = 1 + rnd() * 2.5;
      g.beginPath();
      g.moveTo(x, 0);
      for (let y = 0; y <= 512; y += 32) g.lineTo(x + Math.sin(y / 60 + k) * 3 * rnd(), y);
      g.stroke();
    }
    // plank end joints
    const joint = rnd() * 512;
    g.fillStyle = "rgba(40,20,5,0.35)";
    g.fillRect(i * pw, joint, pw, 3);
    g.fillStyle = "rgba(30,15,5,0.6)";
    g.fillRect(i * pw, 0, 4, 512);
  }
  return toTexture(c);
}

export function feltTexture(color: string): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  const rnd = mulberry32(3);
  for (let i = 0; i < 6000; i++) {
    g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
    g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  g.strokeStyle = "rgba(255,255,255,0.35)";
  g.lineWidth = 3;
  g.setLineDash([12, 10]);
  g.strokeRect(8, 8, 240, 240);
  return toTexture(c);
}

/** Floor pad art. Arrows point down the pad's local +z (flipY off maps canvas top to +z). */
export function padTexture(kind: "boost" | "jump" | "turn" | "conveyor" | "finish"): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  if (kind === "finish") {
    const n = 8;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n * 4; x++) {
        g.fillStyle = (x + y) % 2 ? "#111" : "#f5f5f5";
        g.fillRect((x * 256) / (n * 4), (y * 256) / n, 256 / (n * 4) + 1, 256 / n + 1);
      }
    const t = toTexture(c);
    return t;
  }
  if (kind === "conveyor") {
    g.fillStyle = "#30343b";
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#ffd23f";
    for (let i = 0; i < 4; i++) {
      const y = i * 64;
      g.beginPath();
      g.moveTo(30, y + 50);
      g.lineTo(128, y + 10);
      g.lineTo(226, y + 50);
      g.lineTo(226, y + 62);
      g.lineTo(128, y + 22);
      g.lineTo(30, y + 62);
      g.closePath();
      g.fill();
    }
    const t = toTexture(c);
    t.flipY = false;
    return t;
  }
  const bg = { boost: "#ff8a00", jump: "#19c37d", turn: "#2f7fe0" }[kind];
  const fg = { boost: "#ffe14d", jump: "#d6ffe9", turn: "#ffffff" }[kind];
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = fg;
  for (let i = 0; i < 3; i++) {
    const y = 210 - i * 75;
    g.beginPath();
    g.moveTo(40, y);
    g.lineTo(128, y - 60);
    g.lineTo(216, y);
    g.lineTo(216, y - 22);
    g.lineTo(128, y - 82);
    g.lineTo(40, y - 22);
    g.closePath();
    g.fill();
  }
  const t = toTexture(c, false);
  t.flipY = false;
  return t;
}

/** Glassy swirl marble skin. */
export function marbleTexture(colors: string[], seed: number): THREE.CanvasTexture {
  const [c, g] = canvas(512, 256);
  const rnd = mulberry32(seed * 977 + 13);
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 26; i++) {
    const col = colors[1 + Math.floor(rnd() * (colors.length - 1))] ?? colors[0];
    g.strokeStyle = col;
    g.globalAlpha = 0.45 + rnd() * 0.5;
    g.lineWidth = 6 + rnd() * 26;
    g.lineCap = "round";
    g.beginPath();
    let x = rnd() * 512;
    let y = rnd() * 256;
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      const nx = x + (rnd() - 0.5) * 260;
      const ny = y + (rnd() - 0.5) * 160;
      g.bezierCurveTo(x + (rnd() - 0.5) * 200, y + (rnd() - 0.5) * 200, nx + (rnd() - 0.5) * 100, ny, nx, ny);
      x = nx;
      y = ny;
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,255,255,${0.2 + rnd() * 0.5})`;
    g.beginPath();
    g.arc(rnd() * 512, rnd() * 256, 1 + rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  return toTexture(c);
}

export function skinGradientCss(colors: string[]) {
  return `radial-gradient(circle at 32% 30%, #ffffffcc 0 8%, transparent 9%), conic-gradient(from 40deg, ${[...colors, colors[0]].join(", ")})`;
}

export function skyTexture(top: string, bottom: string): THREE.CanvasTexture {
  const [c, g] = canvas(4, 256);
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = toTexture(c, false);
  return t;
}
