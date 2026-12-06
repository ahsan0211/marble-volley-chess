import type { Vec3 } from "../game/math";
import type { Path } from "../game/path";
import type { StageDef } from "../game/types";
import type { StateMsg } from "../net/protocol";

export interface Guidance { label: string; angle: number | null }

/** A direction on the player's screen: 0 is ahead, +90 is right. */
export function screenDirection(from: Vec3, to: Vec3, yaw: number): number | null {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  if (Math.hypot(dx, dz) < 0.2) return null;
  const forward = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
  const right = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  return Math.atan2(right, forward) * 180 / Math.PI;
}

/** Use the nearby track, not a straight line through a bend to the finish. */
export function stageGuidance(stage: StageDef, path: Path, position: Vec3 | undefined, yaw: number,
  state: StateMsg, frameStage: number, me: string): Guidance | null {
  if (!position || state.stage !== frameStage || state.phase !== "play" ||
      state.rows.find(r => r.id === me)?.status !== "run") return null;
  if (stage.mode === "survival") return { label: "Stay on · falling eliminates", angle: null };
  if (stage.mode === "gems") {
    const gem = state.gems.reduce<[number, number, number] | null>((best, item) =>
      !best || Math.hypot(item[0] - position[0], item[1] - position[2]) <
        Math.hypot(best[0] - position[0], best[1] - position[2]) ? item : best, null);
    return { label: "Collect gems · gold = 3", angle: gem ? screenDirection(position, [gem[0], position[1], gem[1]], yaw) : null };
  }
  if (path.total <= 0) return null;
  const progress = path.project(position);
  const current = path.pointAt(progress);
  const next = path.pointAt(progress + 5);
  const target: Vec3 = [...next.pos];
  // Keep the player's side of a divider; the centre line is not a driveable lane there.
  const fork = stage.forks.find(f => progress >= f.from - 6 && progress <= f.to);
  if (fork) {
    const lane = (position[0] - current.pos[0]) * -current.dir[2] + (position[2] - current.pos[2]) * current.dir[0];
    const side = Math.sign(lane || -1) * fork.minLane;
    const length = Math.hypot(next.dir[0], next.dir[2]) || 1;
    target[0] -= next.dir[2] / length * side;
    target[2] += next.dir[0] / length * side;
  }
  return { label: stage.mode === "final" ? "Follow the track to the crown" : "Follow the track to the finish", angle: screenDirection(position, target, yaw) };
}
