import { TrackBuilder, at, type Frame } from "../builder";
import { IDENTITY, mulberry32, type Vec3 } from "../math";
import type { Path } from "../path";
import type { Checkpoint } from "../types";

const BOOK_COLORS = ["#b33a3a", "#2f5d8c", "#d9a441", "#3d7a4f", "#7b4b94", "#c96a2b", "#e3d9c6", "#4a4a4a"];

/** Background bookshelf: visual-only props framing the course. */
export function bookshelf(b: TrackBuilder, x: number, z0: number, z1: number, yBase: number, shelves: number, seed: number) {
  const rnd = mulberry32(seed);
  const depth = 6;
  const zc = (z0 + z1) / 2;
  const length = Math.abs(z1 - z0);
  for (let s = 0; s < shelves; s++) {
    const y = yBase + s * 9;
    b.box([x, y, zc], [depth, 0.8, length], IDENTITY, "wood", undefined, true);
    let z = Math.min(z0, z1) + 1;
    while (z < Math.max(z0, z1) - 1) {
      const w = 0.8 + rnd() * 1.2;
      const h = 4.5 + rnd() * 3.5;
      b.box([x, y + 0.4 + h / 2, z + w / 2], [depth * 0.8, h, w * 0.95], IDENTITY, "block", BOOK_COLORS[Math.floor(rnd() * BOOK_COLORS.length)], true);
      z += w + (rnd() < 0.08 ? 2 : 0);
    }
  }
  b.box([x + (x > 0 ? depth / 2 : -depth / 2), yBase + shelves * 4.5, zc], [0.8, shelves * 9 + 2, length], IDENTITY, "wood", undefined, true);
}

export function gridSpawns(fr: Frame, s0: number, cols: number, spacing: number, rows: number): Vec3[] {
  const out: Vec3[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * spacing + (r % 2 ? spacing / 4 : -spacing / 4);
      out.push(at(fr, s0 + r * 1.25, x, 0.6));
    }
  }
  return out;
}

export function withProgress(path: Path, cps: Checkpoint[]): Checkpoint[] {
  return cps.map((c) => ({ ...c, at: path.project(c.pos) }));
}
