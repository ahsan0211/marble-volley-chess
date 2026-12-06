import type { GameStage } from './modes';
import { MAX_HUMANS } from './roster';

/** Native scores captured once by the host at the end of a selected game. */
export interface MatchResultReport {
  version: 1;
  mode: GameStage;
  players: { id: string; score: number | null }[];
}

/** Keep IDs in the same lexical order on every device, regardless of locale. */
export function sortedHumanIds(roster: readonly { id: string; bot: boolean }[]): string[] {
  return roster.filter(player => !player.bot).map(player => player.id).sort();
}

export function validResultReport(value: unknown, mode: GameStage, humanIds: readonly string[]): value is MatchResultReport {
  if (!value || typeof value !== 'object') return false;
  const report = value as Partial<MatchResultReport>;
  if (report.version !== 1 || report.mode !== mode || !Array.isArray(report.players) ||
      humanIds.length < 1 || humanIds.length > MAX_HUMANS || new Set(humanIds).size !== humanIds.length ||
      report.players.length !== humanIds.length) return false;
  return report.players.every((player, index) => player && typeof player === 'object' && player.id === humanIds[index] &&
    (player.score === null ? mode === 0 || mode === 3 : Number.isSafeInteger(player.score) && player.score >= 0));
}
