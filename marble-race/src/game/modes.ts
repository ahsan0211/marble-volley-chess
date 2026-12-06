import type { StateMsg } from "../net/protocol";

export type GameStage = 0 | 1 | 2 | 3;

export const GAME_MODES = [
  { stage: 0, label: "Race", icon: "🏁", objective: "First across the finish line wins.", rule: "Falls return you to a safe spot nearby. At the time limit, furthest along wins." },
  { stage: 1, label: "Gem Grab", icon: "💎", objective: "Collect the most gems in 50 seconds.", rule: "Gold gems are worth 3. Ties favour whoever reached their score first." },
  { stage: 2, label: "Survival", icon: "🌀", objective: "Be the last marble on the platform.", rule: "Falling off eliminates you. At 90 seconds, the survivor closest to the centre wins." },
  { stage: 3, label: "Crown Race", icon: "👑", objective: "First to touch the crown wins.", rule: "Falls return you to a safe spot nearby. At the time limit, furthest along wins." },
] as const;

/** null deliberately means the old playlist. Do not reinterpret missing room metadata as Race. */
export function gameStage(value: unknown): GameStage | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < GAME_MODES.length ? value as GameStage : null;
}

export function resultSummary(state: StateMsg): string {
  if ((state.winners?.length ?? 0) > 1) return "Level after the tie-break: shared win.";
  if (state.mode === "gems") return "Most gems wins. Ties favour the earlier final gem.";
  if (state.mode === "survival") {
    if (state.done === 1) return "Last marble on the platform.";
    if (state.done === 0) return "Everyone fell. The last marble to fall wins.";
    return "Time up. The survivor closest to the centre wins.";
  }
  return state.finishers.length ? state.mode === "final" ? "First to touch the crown." : "First across the finish line." : "Time up. Furthest along the track wins.";
}
