import type { Participant, Perk } from "../game/roster";
import type { StageMode } from "../game/types";
import type { GameStage } from "../game/modes";
import type { MatchResultReport } from "../game/results";

export type Phase = "intro" | "countdown" | "play" | "results" | "podium";

/** Analog steer plus counters: a press is any change, so a dropped packet never eats a jump. */
export interface InputMsg {
  t: "input";
  x: number;
  z: number;
  jump: number;
  dash: number;
  respawn: number;
  emote: number;
  emoteSeq: number;
}

export interface StandingRow {
  id: string;
  status: "run" | "fin" | "out";
  /** Race: progress 0..1. Gems: gem count. */
  p: number;
  /** Set once the stage has ended: qualified for the next stage. */
  q?: 1;
}

export interface StateMsg {
  t: "state";
  stage: number;
  stageCount: number;
  mode: StageMode;
  phase: Phase;
  phaseLeft: number;
  timeLeft: number;
  quota: number;
  done: number;
  rows: StandingRow[];
  gems: [number, number, number][];
  emotes: [string, number][];
  cooldowns: Record<string, [number, number]>;
  /** Race stages: marbles over the line so far, in order, with finish time in seconds. */
  finishers: [string, number][];
  /** Winner of each completed stage by stage index ("" for stages not played). */
  stageWinners: string[];
  champion?: string;
  /** Selected games can share an exact win; absent on legacy playlist states. */
  winners?: string[];
  /** Frozen native human scores for a completed selected game; never a live score. */
  result?: MatchResultReport;
  podium?: string[];
}

export interface SnapMsg {
  t: "snap";
  stage: number;
  st: number;
  ids: string[];
  m: number[];
}

export interface LobbyPlayer {
  id: string;
  name: string;
  skin: number;
  perk: Perk;
  host: boolean;
}

export type HostMsg =
  | { t: "welcome"; you: string; code: string }
  | { t: "lobby"; players: LobbyPlayer[]; field: number; stage?: GameStage | null }
  | { t: "start"; roster: Participant[]; stage?: GameStage | null }
  | { t: "full" }
  | { t: "lobbyReturn" }
  | StateMsg
  | SnapMsg;

export type ClientMsg =
  | { t: "hello"; name: string; skin: number; perk: Perk }
  | InputMsg;
