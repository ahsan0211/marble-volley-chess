import { add, dot, len, norm, scale, sub, type Vec3 } from "./math";

/** Polyline centre line used to measure how far along the course a marble is. */
export class Path {
  readonly cum: number[] = [0];
  readonly total: number;

  constructor(readonly pts: Vec3[]) {
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + len(sub(pts[i], pts[i - 1])));
    this.total = this.cum[this.cum.length - 1] ?? 0;
  }

  /** Distance along the path of the closest point to p. */
  project(p: Vec3): number {
    let best = Infinity;
    let bestD = 0;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i];
      const ab = sub(this.pts[i + 1], a);
      const l2 = dot(ab, ab) || 1;
      const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
      const q = add(a, scale(ab, t));
      const d = sub(p, q);
      const dist2 = dot(d, d);
      if (dist2 < best) {
        best = dist2;
        bestD = this.cum[i] + t * (this.cum[i + 1] - this.cum[i]);
      }
    }
    return bestD;
  }

  /** Point and unit direction at distance d (clamped to the path). */
  pointAt(d: number): { pos: Vec3; dir: Vec3 } {
    const n = this.pts.length;
    if (n < 2) return { pos: this.pts[0] ?? [0, 0, 0], dir: [0, 0, -1] };
    const dd = Math.max(0, Math.min(this.total, d));
    let i = 0;
    while (i < n - 2 && this.cum[i + 1] < dd) i++;
    const segLen = this.cum[i + 1] - this.cum[i] || 1;
    const t = (dd - this.cum[i]) / segLen;
    const ab = sub(this.pts[i + 1], this.pts[i]);
    return { pos: add(this.pts[i], scale(ab, t)), dir: norm(ab) };
  }
}
