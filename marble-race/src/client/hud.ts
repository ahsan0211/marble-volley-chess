import { PERKS, type Participant } from "../game/roster";
import { skinOf } from "../game/roster";
import type { StageDef } from "../game/types";
import type { StandingRow, StateMsg } from "../net/protocol";
import { skinGradientCss } from "./textures";
import type { Guidance } from "./guidance";
import { soundButton } from './sfx';
import { GAME_MODES, gameStage, resultSummary } from '../game/modes';

export const EMOTES = ["👋", "😂", "😎", "😤", "🎉", "💀"];

const MODE_LABEL = { race: "RACE", gems: "GEM GRAB", survival: "SURVIVAL", final: "FINAL" } as const;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return s[(v - 20) % 10] || s[v] || s[0];
}

function clock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export interface HudContext {
  me: string;
  stage: StageDef;
  spectating: string | null;
  isHost: boolean;
  dashReady: number; // 0..1
  /** Every stage's name, in playlist order, for the podium's stage-winner list. */
  stageNames: string[];
  guidance: Guidance | null;
}

const MEDALS = ["🥇", "🥈", "🥉"];

/** Heads-up display drawn with DOM on top of the canvas. */
export class Hud {
  readonly root = el("div", "hud");
  private place = el("div", "hud-place panel");
  private top = el("div", "hud-top");
  private board = el("div", "hud-board panel");
  private progress = el("div", "hud-progress");
  private center = el("div", "hud-center");
  private chips = el("div", "hud-chips");
  readonly spectateBtn = el("button", "hud-spectate panel");
  private goal = el("div", "hud-goal panel");
  private goalArrow = el("span", "goal-arrow", "↑");
  private goalLabel = el("span");
  private hint = el("div", "hud-hint");
  private feed = el("div", "hud-feed");
  private feedKey = "";
  private announcedStage = -1;
  readonly tags = el("div", "hud-tags");
  readonly menuBtn = el("button", "round-btn", "☰");
  readonly camBtn = el("button", "round-btn");
  readonly touchPad = el("div", "touch-pad");
  readonly jumpBtn = el("button", "touch-btn touch-jump", "JUMP");
  readonly dashBtn = el("button", "touch-btn touch-dash", "DASH");
  readonly emoteBtn = el("button", "touch-btn touch-emote", "😀");
  readonly overlay = el("div", "hud-overlay");
  private names = new Map<string, Participant>();
  private lastCenterKey = "";
  private dashChip: HTMLElement;

  constructor(roster: Participant[], me: string, touch: boolean) {
    for (const p of roster) this.names.set(p.id, p);
    const side = el("div", "hud-side");
    side.append(this.menuBtn, this.camBtn, soundButton('round-btn', true));
    this.menuBtn.setAttribute('aria-label','Game menu and controls');
    this.menuBtn.setAttribute('aria-expanded','false');
    this.camBtn.setAttribute('aria-label','Change camera');
    this.camBtn.title = 'Change camera (C)';
    this.camBtn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="6" width="12" height="12" rx="2"/><path d="m15 10 6-3v10l-6-3z"/></svg>';
    this.emoteBtn.setAttribute('aria-label','Send an emote');
    const mine = this.names.get(me);
    const jump = el("div", "chip", "⤒ Jump");
    jump.append(el("kbd", "", "SPACE"));
    this.dashChip = el("div", "chip chip-dash", "» Dash");
    this.dashChip.append(el("kbd", "", "SHIFT"));
    const perk = el("div", "chip chip-perk", mine ? `★ ${PERKS[mine.perk].label}` : "");
    this.chips.append(jump, this.dashChip, perk);
    this.hint.textContent = touch
      ? "Left thumb steer · drag right side to look"
      : "Mac & Windows · WASD/arrows move · Space jump · Shift dash · Esc controls";
    this.touchPad.append(this.emoteBtn, this.dashBtn, this.jumpBtn);
    this.touchPad.hidden = false;
    this.root.classList.toggle("touch", touch);
    this.spectateBtn.hidden = true;
    this.goalArrow.setAttribute('aria-hidden', 'true');
    this.goal.append(this.goalArrow, this.goalLabel);
    this.root.append(this.tags, this.place, side, this.feed, this.top, this.board, this.progress, this.center, this.chips, this.spectateBtn, this.hint, this.touchPad, this.overlay);
  }

  name(id: string) {
    return this.names.get(id)?.name ?? "?";
  }

  private dot(id: string) {
    const d = el("span", "dot");
    const p = this.names.get(id);
    if (p) d.style.background = skinGradientCss(skinOf(p.skin).colors);
    return d;
  }

  update(s: StateMsg, ctx: HudContext) {
    const rows = s.rows;
    const myIdx = rows.findIndex((r) => r.id === ctx.me);
    const mine = rows[myIdx];
    const mode = s.mode;
    const quota = s.quota;
    const ended = s.phase === "results" || s.phase === "podium";
    const single = s.stageCount === 1;
    const modeInfo = GAME_MODES[gameStage(s.stage) ?? 0];
    const winners = s.winners ?? (s.champion ? [s.champion] : []);

    // Placement
    this.place.replaceChildren();
    if (mine) {
      const rank = single && ended && winners.includes(ctx.me) ? 1 : myIdx + 1;
      const big = el("div", "place-num", String(rank));
      big.append(el("sup", "", ordinal(rank)));
      const of = el("div", "place-of", `of ${rows.length}`);
      let badge: [string, string];
      if (single && ended) badge = winners.includes(ctx.me) ? [winners.length > 1 ? "JOINT WIN" : "WINNER", "safe"] : mine.status === 'out' ? ["OUT", "danger"] : ["RESULT", "warn"];
      else if (mine.status === "out") badge = ["OUT", "danger"];
      else if (ended) badge = mine.q ? ["THROUGH", "safe"] : ["OUT", "danger"];
      else if (mode === "final" || (single && mode !== 'survival')) badge = rank === 1 ? ["LEADING", "safe"] : ["CHASE", "warn"];
      else if (mode === "survival") badge = ["ALIVE", "safe"];
      else if (mine.status === "fin") badge = ["QUALIFIED", "safe"];
      else badge = rank <= quota ? ["SAFE", "safe"] : ["DANGER", "danger"];
      const right = el("div", "place-right");
      right.append(of, el("div", `badge ${badge[1]}`, badge[0]));
      this.place.append(big, right);
      if (mode === "gems") this.place.append(el("div", "place-gems", `💎 ${mine.p}`));
      this.place.hidden = false;
    } else this.place.hidden = true;

    // Stage banner
    const elapsed = ctx.stage.timeLimit - s.timeLeft;
    let count = "";
    if (single) {
      if (ended) count = winners.length > 1 ? "SHARED WIN" : s.champion ? `${this.name(s.champion).toUpperCase()} WINS` : "GAME OVER";
      else count = mode === 'race' ? 'FIRST TO FINISH' : mode === 'gems' ? 'MOST GEMS WINS' : mode === 'survival' ? `${s.done} LEFT · LAST MARBLE WINS` : 'FIRST TO THE CROWN';
    }
    else if (mode === "race") count = `${s.done} / ${quota} QUALIFIED`;
    else if (mode === "gems") count = `TOP ${quota} QUALIFY`;
    else if (mode === "survival") count = `${s.done} LEFT · ${quota} GO THROUGH`;
    else count = s.champion ? `${this.name(s.champion).toUpperCase()} WINS` : "FIRST TO THE CROWN";
    const countdownTimer = single || mode === "gems" || mode === "survival";
    const timer = countdownTimer ? clock(s.timeLeft) : clock(s.phase === "play" || ended ? elapsed : 0);
    this.top.replaceChildren(
      el("div", "top-stage", single ? modeInfo.label.toUpperCase() : `STAGE ${s.stage + 1} / ${s.stageCount} · ${ctx.stage.name.toUpperCase()}`),
      this.goal,
      el("div", "top-count panel", count),
      el("div", `top-timer${countdownTimer && s.timeLeft < 10 && s.phase === "play" ? " urgent" : ""}`, timer),
    );
    this.goal.hidden = !ctx.guidance;
    if (ctx.guidance) {
      this.goalLabel.textContent = ctx.guidance.label;
      this.goalArrow.hidden = ctx.guidance.angle === null;
      if (ctx.guidance.angle !== null) this.goalArrow.style.transform = `rotate(${ctx.guidance.angle}deg)`;
    }

    this.renderBoard(rows, myIdx, quota, mode, ended, single);
    this.renderProgress(rows, ctx.me, mode);

    // Dash cooldown fill
    this.dashChip.style.setProperty("--cd", String(1 - ctx.dashReady));
    this.dashChip.classList.toggle("cooling", ctx.dashReady < 1);
    const active = s.phase === 'play' && mine?.status === 'run' && !ctx.spectating;
    const cooling = ctx.dashReady < 1;
    const seconds = Math.ceil((1 - ctx.dashReady) * 3);
    this.dashBtn.classList.toggle('cooling', cooling);
    this.dashBtn.textContent = cooling ? `DASH\n${seconds}s` : 'DASH';
    this.dashBtn.setAttribute('aria-label', cooling ? `Dash recharging, ${seconds} seconds` : 'Dash (Shift)');
    this.dashBtn.disabled = !active || cooling;
    this.jumpBtn.disabled = !active;

    // Spectating
    this.spectateBtn.hidden = !ctx.spectating || s.phase === "podium" || s.phase === "results";
    if (ctx.spectating) {
      this.spectateBtn.textContent = `Watching ${this.name(ctx.spectating)} · Next (V)`;
      this.spectateBtn.setAttribute('aria-label', `Watching ${this.name(ctx.spectating)}. Switch marble (V)`);
    }

    this.renderFeed(s, ctx.me);
    this.announceWinner(s, ctx.me);
    this.renderCenter(s, ctx, mine);
  }

  /** Stacked list of who has crossed the line, newest at the bottom. */
  private renderFeed(s: StateMsg, me: string) {
    const fin = s.finishers;
    const key = `${s.stage}:${fin.length}`;
    if (key === this.feedKey) return;
    this.feedKey = key;
    const shown = new Set<number>();
    for (let i = 0; i < Math.min(3, fin.length); i++) shown.add(i);
    for (let i = Math.max(0, fin.length - 3); i < fin.length; i++) shown.add(i);
    const mine = fin.findIndex(([id]) => id === me);
    if (mine >= 0) shown.add(mine);
    const rows: HTMLElement[] = [];
    let prev = -1;
    for (const i of [...shown].sort((a, b) => a - b)) {
      if (i - prev > 1) rows.push(el("div", "feed-row gap", "···"));
      const [id, t] = fin[i];
      const p = this.names.get(id);
      const row = el("div", `feed-row${id === me ? " me" : p && !p.bot ? " human" : ""}${i === fin.length - 1 ? " new" : ""}`);
      row.append(
        el("span", "feed-rank", MEDALS[i] ?? `${i + 1}${ordinal(i + 1)}`),
        this.dot(id),
        el("span", "feed-name", id === me ? "YOU" : this.name(id)),
        el("span", "feed-time", clock(t)),
      );
      rows.push(row);
      prev = i;
    }
    if (rows.length) rows.unshift(el("div", "feed-title", "🏁 FINISHED"));
    this.feed.replaceChildren(...rows);
    this.feed.hidden = rows.length === 0;
  }

  /** Big call-out the moment the first marble crosses the line. */
  private announceWinner(s: StateMsg, me: string) {
    const first = s.finishers[0];
    if (!first || this.announcedStage === s.stage) return;
    this.announcedStage = s.stage;
    // In the final the podium card announces the champion; a call-out would sit on top of it.
    if (s.mode === "final" || s.stageCount === 1) return;
    const who = this.name(first[0]).toUpperCase();
    this.flash(first[0] === me ? "YOU WIN THE RACE!" : `${who} WINS THE RACE!`, "winner", 2600);
  }

  private renderBoard(rows: StandingRow[], myIdx: number, quota: number, mode: string, ended: boolean, single: boolean) {
    const show = new Set<number>();
    for (let i = 0; i < Math.min(6, rows.length); i++) show.add(i);
    if (myIdx >= 0) show.add(myIdx);
    const cut = !single && (mode === "race" || mode === "gems") ? quota : -1;
    if (cut > 0 && cut < rows.length) {
      show.add(cut - 1);
      show.add(cut);
    }
    const idx = [...show].sort((a, b) => a - b);
    this.board.replaceChildren();
    let prev = -1;
    for (const i of idx) {
      if (i - prev > 1) this.board.append(el("div", "row gap", "···"));
      if (cut > 0 && i === cut && prev === cut - 1) this.board.append(el("div", "cutline"));
      const r = rows[i];
      const row = el("div", `row${i === myIdx ? " me" : ""}${r.status === "out" || (!single && ended && !r.q) ? " out" : ""}`);
      row.append(el("span", "rank", String(i + 1)), this.dot(r.id), el("span", "nm", this.name(r.id)));
      if (mode === "gems") row.append(el("span", "val", `💎${r.p}`));
      else if (r.status === "fin") row.append(el("span", "val ok", "✓"));
      else if (r.status === "out") row.append(el("span", "val bad", "OUT"));
      if (cut > 0 && i === cut) row.append(el("span", "cut", "CUT"));
      this.board.append(row);
      prev = i;
    }
  }

  private renderProgress(rows: StandingRow[], me: string, mode: string) {
    const race = mode === "race" || mode === "final";
    this.progress.hidden = !race;
    if (!race) return;
    this.progress.replaceChildren(el("div", "track"));
    for (const r of rows) {
      const p = this.names.get(r.id);
      if (!p || (p.bot && r.id !== me && rows.indexOf(r) > 8)) continue;
      const d = this.dot(r.id);
      d.classList.add("pdot");
      if (r.id === me) d.classList.add("me");
      else if (!p.bot) d.classList.add("human");
      d.style.bottom = `${r.p * 100}%`;
      this.progress.append(d);
    }
  }

  private renderCenter(s: StateMsg, ctx: HudContext, mine: StandingRow | undefined) {
    const single = s.stageCount === 1;
    const mode = GAME_MODES[gameStage(s.stage) ?? 0];
    let key: string = s.phase;
    if (s.phase === "intro") key += s.stage;
    else if (s.phase === "countdown") key += Math.ceil(s.phaseLeft);
    else if (s.phase === "results") key += s.stage + (mine?.q ? "q" : "x");
    else if (s.phase === "podium") key += s.champion + (s.winners?.join(',') ?? '');
    if (key === this.lastCenterKey) return;
    this.lastCenterKey = key;

    let html: HTMLElement[] = [];
    if (s.phase === "intro") {
      const card = el("div", "intro panel");
      card.append(
        el("div", "intro-mode", single ? mode.label.toUpperCase() : `STAGE ${s.stage + 1} / ${s.stageCount} · ${MODE_LABEL[s.mode]}`),
        el("div", "intro-name", ctx.stage.name),
        el("div", "intro-tag", single ? mode.objective : ctx.stage.tagline),
        el("div", "intro-tag", single ? mode.rule : s.mode === 'survival' ? 'Falling off eliminates you.' : s.mode === 'gems' ? 'Collect the most gems before time runs out.' : 'Falls return you to a safe spot nearby.'),
        el("div", "intro-quota", single ? `${s.rows.length} marbles · up to ${clock(ctx.stage.timeLimit)} · one result` : s.mode === "final" ? `${s.rows.length} marbles · one crown` : `${s.quota} of ${s.rows.length} go through`),
      );
      html = [card];
    } else if (s.phase === "countdown") {
      html = [el("div", "count", String(Math.max(1, Math.ceil(s.phaseLeft))))];
    } else if (s.phase === "results") {
      const box = el("div", "results");
      if (mine) box.append(el("div", `banner ${mine.q ? "good" : "bad"}`, mine.q ? "QUALIFIED!" : "ELIMINATED"));
      else box.append(el("div", "banner", "STAGE OVER"));
      const winner = s.stageWinners[s.stage];
      if (s.finishers.length) {
        const list = el("div", "results-list panel");
        list.append(el("div", "results-title", `🏆 ${winner === ctx.me ? "You" : this.name(s.finishers[0][0])} won the race`));
        s.finishers.slice(0, 5).forEach(([id, t], i) => {
          const row = el("div", `results-row${id === ctx.me ? " me" : ""}`);
          row.append(el("span", "rank", MEDALS[i] ?? `${i + 1}${ordinal(i + 1)}`), this.dot(id), el("span", "nm", this.name(id)), el("span", "t", clock(t)));
          list.append(row);
        });
        box.append(list);
      } else if (winner) {
        const top = s.rows[0];
        box.append(el("div", "results-list panel", `🏆 ${winner === ctx.me ? "You" : this.name(winner)} topped the stage${s.mode === "gems" && top ? ` with 💎${top.p}` : ""}`));
      }
      html = [box];
    } else if (s.phase === "podium") {
      const card = el("div", "podium panel");
      const champ = s.champion ?? "";
      const winners = s.winners ?? (champ ? [champ] : []);
      const shared = winners.length > 1;
      if (single) card.append(el("div", "intro-mode", `${mode.label} complete`));
      card.append(el("div", "crown-emoji", "👑"), el("div", "podium-title", shared ? winners.includes(ctx.me) ? "JOINT WIN!" : "SHARED WIN!" : champ === ctx.me ? "YOU WIN!" : champ ? `${this.name(champ)} wins!` : "Game over"));
      if (shared) card.append(el("p", "control-guide", winners.map(id => this.name(id)).join(', ')));
      if (single) card.append(el("p", "control-guide", resultSummary(s)));
      const list = el("div", "podium-list");
      (s.podium ?? []).forEach((id, i) => {
        const row = el("div", `podium-row p${i + 1}`);
        row.append(el("span", "rank", shared && winners.includes(id) ? "🏆" : ["🥇", "🥈", "🥉"][i]), this.dot(id), el("span", "", this.name(id)));
        if (single && s.mode === 'gems') row.append(el('span', 'muted', `💎${s.rows.find(r => r.id === id)?.p ?? 0}`));
        list.append(row);
      });
      card.append(list);
      if (s.stageWinners.filter(Boolean).length > 1) {
        const sw = el("div", "stage-winners");
        sw.append(el("div", "sw-title", "Stage winners"));
        s.stageWinners.forEach((id, i) => {
          if (!id) return;
          const row = el("div", `sw-row${id === ctx.me ? " me" : ""}`);
          row.append(el("span", "sw-stage", ctx.stageNames[i] ?? `Stage ${i + 1}`), this.dot(id), el("span", "", id === ctx.me ? "You" : this.name(id)));
          sw.append(row);
        });
        card.append(sw);
      }
      card.append(this.overlay);
      html = [card];
    }
    this.center.replaceChildren(...html);
    if (s.phase === "play") this.flash("GO!");
  }

  flash(text: string, cls = "go", ms = 1100) {
    const e = el("div", `flash ${cls}`, text);
    this.root.append(e);
    setTimeout(() => e.remove(), ms);
  }

  setPodiumActions(nodes: HTMLElement[]) {
    this.overlay.replaceChildren(...nodes);
  }

}
