import "./style.css";
import { GameView, HostSource, RemoteSource, randomSeed } from "./client/game";
import { unlockAudio, initialiseSound, soundButton } from "./client/sfx";
import { skinGradientCss } from "./client/textures";
import { Match } from "./game/match";
import { mulberry32 } from "./game/math";
import { GAME_MODES, gameStage, type GameStage } from "./game/modes";
import { modePicker } from "./client/mode-picker";
import { MAX_FIELD, MAX_HUMANS, MIN_FIELD, PERKS, PERK_LIST, SKINS, fillWithBots, skinIndex, skinOf, type Participant, type Perk } from "./game/roster";
import type { ClientMsg, HostMsg, LobbyPlayer } from "./net/protocol";
import { hostRoom, joinRoom, normaliseCode, type ClientLink, type HostLink, type NetKind } from "./net/transport";

const app = document.getElementById("app")!;
void initialiseSound();
const params = new URLSearchParams(location.search);
let selectedStage: GameStage = gameStage(Number(params.get("stage"))) ?? 0;
const NET: NetKind = params.get("net") === "local" ? "local" : "peer";

interface Profile {
  name: string;
  skin: number;
  perk: Perk;
}

function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem("marble-profile") ?? "");
    if (p && typeof p.name === "string") return { name: p.name, skin: Number(p.skin) || 0, perk: PERK_LIST.includes(p.perk) ? p.perk : "grip" };
  } catch {
    /* first visit */
  }
  return { name: "", skin: Math.floor(Math.random() * SKINS.length), perk: "grip" };
}

function saveProfile(p: Profile) {
  try {
    localStorage.setItem("marble-profile", JSON.stringify(p));
  } catch {
    /* private mode */
  }
}

const profile = loadProfile();

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}

function marbleSwatch(skin: number, size = 28) {
  const s = h("span", { class: "swatch" });
  s.style.width = s.style.height = `${size}px`;
  s.style.background = skinGradientCss(skinOf(skin).colors);
  return s;
}

function screen(...kids: Node[]) {
  app.replaceChildren(h("div", { class: "screen" }, ...kids));
}

function toast(msg: string) {
  const t = h("div", { class: "toast" }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 4000);
}

// ---------------- Home ----------------

function home(error?: string) {
  const modes = modePicker(selectedStage, stage => { selectedStage = stage; });
  const name = h("input", { class: "input", maxlength: "14", placeholder: "Your marble's name", value: profile.name }) as HTMLInputElement;
  const skins = h("div", { class: "skins" });
  SKINS.forEach((s, i) => {
    const b = h("button", { class: `skin${i === profile.skin ? " on" : ""}`, title: s.name, "aria-label": s.name }, marbleSwatch(i, 34));
    b.onclick = () => {
      profile.skin = i;
      skins.querySelectorAll(".skin").forEach((x, j) => x.classList.toggle("on", j === i));
    };
    skins.append(b);
  });
  const perks = h("div", { class: "perks" });
  for (const k of PERK_LIST) {
    const b = h("button", { class: `perk${k === profile.perk ? " on" : ""}` }, h("b", {}, PERKS[k].label), h("span", {}, PERKS[k].blurb));
    b.onclick = () => {
      profile.perk = k;
      perks.querySelectorAll(".perk").forEach((x) => x.classList.toggle("on", x === b));
    };
    perks.append(b);
  }
  const codeLength = 5;
  const code = h("input", { class: "input code", maxlength: String(codeLength), placeholder: "CODE", 'aria-label': 'Room code', value: params.get("room") ?? "" }) as HTMLInputElement;
  const cleanCode = normaliseCode;
  code.oninput = () => (code.value = cleanCode(code.value));

  const commit = () => {
    profile.name = name.value.trim().slice(0, 14) || "Player";
    saveProfile(profile);
    unlockAudio();
  };
  const hostBtn = h("button", { class: "btn primary big" }, "Host a room");
  hostBtn.onclick = () => {
    commit();
    void startHosting();
  };
  const joinBtn = h("button", { class: "btn" }, "Join");
  joinBtn.onclick = () => {
    commit();
    const c = cleanCode(code.value);
    if (c.length !== codeLength) return toast(`Enter the ${codeLength}-character room code from your host.`);
    void startJoining(c);
  };
  const practice = h("button", { class: "btn ghost" }, "Practice vs bots");
  practice.onclick = () => {
    commit();
    startPractice(selectedStage);
  };

  screen(
    h("div", { class: "home panel" },
      h("div", { class: "logo" }, h("span", {}, "MARBLE"), h("span", { class: "accent" }, "RUMBLE")),
      h("p", { class: "sub" }, "Choose one short game to play with bots or up to 4 people online. Each game has its own winner."),
      h("div", { class: "lbl" }, "Choose a game"), modes,
      h('p', {class:'control-guide'}, 'Mac & Windows: WASD or arrow keys to move · Space to jump · Shift to dash. Touch: drag the left side to move, then tap Jump or Dash. Follow the arrow at the top.'),
      soundButton('btn ghost'),
      error ? h("div", { class: "error" }, error) : "",
      h("label", { class: "lbl" }, "Name"), name,
      h("label", { class: "lbl" }, "Marble"), skins,
      h("label", { class: "lbl" }, "Bonus · always active"), perks,
      h("div", { class: "actions" }, hostBtn, h("div", { class: "join" }, code, joinBtn)),
      practice,
      h("p", { class: "muted" }, "Joining a room? Everyone plays the host’s chosen game."),
    ),
  );
  if (params.get("room")) code.focus();
  else if (!profile.name) name.focus();
}

// ---------------- Host ----------------

let hostLink: HostLink | null = null;
let clientLink: ClientLink | null = null;
let game: GameView | null = null;
let hostTimers: number[] = [];

function teardown() {
  game?.dispose();
  game = null;
  hostTimers.forEach((t) => clearInterval(t));
  hostTimers = [];
  // Detach handlers before closing: closing fires leave/close events synchronously.
  const host = hostLink;
  const client = clientLink;
  hostLink = null;
  clientLink = null;
  if (host) {
    host.onLeave = host.onJoin = () => {};
    host.onMessage = () => {};
    host.close();
  }
  if (client) {
    client.onClose = () => {};
    client.onMessage = () => {};
    client.close();
  }
}

async function startHosting() {
  screen(h("div", { class: "panel center" }, h("div", { class: "spinner" }), "Opening a room…"));
  let link: HostLink;
  try {
    link = await hostRoom(NET);
  } catch (e) {
    return home((e as Error).message);
  }
  hostLink = link;
  const roomStage = selectedStage;
  const players: LobbyPlayer[] = [{ id: "host", name: profile.name, skin: profile.skin, perk: profile.perk, host: true }];
  let field = 24;
  let match: Match | null = null;
  let source: HostSource | null = null;

  const lobbyMsg = (): HostMsg => ({ t: "lobby", players, field, stage: roomStage });
  const pushLobby = () => {
    link.broadcast(lobbyMsg());
    if (!match) renderLobby({ code: link.code, players, field, stage: roomStage, isHost: true, onField: (n) => ((field = n), pushLobby()), onStart: begin, onLeave: leave });
  };

  link.onJoin = () => {
    /* wait for hello */
  };
  // Player ids are namespaced so a peer can never collide with "host" or a bot id.
  const idOf = (peer: string) => "p:" + peer;
  link.onMessage = (peer, msg: ClientMsg) => {
    if (!msg || typeof msg !== "object") return;
    const id = idOf(peer);
    if (msg.t === "hello") {
      if (players.some((p) => p.id === id)) return; // repeat hello: already in
      if (match || players.length >= MAX_HUMANS) {
        link.send(peer, { t: "full" });
        setTimeout(() => link.kick(peer), 300);
        return;
      }
      players.push({ id, name: String(msg.name ?? "").slice(0, 14) || "Player", skin: skinIndex(msg.skin), perk: PERK_LIST.includes(msg.perk) ? msg.perk : "grip", host: false });
      link.send(peer, { t: "welcome", you: id, code: link.code });
      pushLobby();
    } else if (msg.t === "input" && match && players.some((p) => p.id === id)) match.setInput(id, msg);
  };
  link.onLeave = (peer) => {
    const id = idOf(peer);
    const i = players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const name = players[i].name;
    players.splice(i, 1);
    if (match) {
      match.dropPlayer(id);
      toast(`${name} left — a bot took over their marble.`);
    } else pushLobby();
  };

  function begin() {
    if (hostLink !== link) return;
    if (match) return; // already running (e.g. Enter pressed on the old Start button)
    const humans: Participant[] = players.map((p) => ({ id: p.id, name: p.name, skin: p.skin, perk: p.perk, bot: false }));
    const roster = fillWithBots(humans, field, mulberry32(randomSeed()));
    match = new Match(roster, randomSeed(), roomStage, true);
    source = new HostSource(match);
    link.broadcast({ t: "start", roster, stage: roomStage });
    let last = performance.now();
    // Simulation runs on a timer so it keeps going while the host's view re-renders.
    hostTimers.push(window.setInterval(() => {
      const now = performance.now();
      match?.update((now - last) / 1000);
      last = now;
    }, 1000 / 60));
    hostTimers.push(window.setInterval(() => match && link.broadcast(match.snapshot()), 50));
    hostTimers.push(window.setInterval(() => source && link.broadcast(source.state()), 150));
    game = new GameView({
      roster,
      me: "host",
      source,
      isHost: true,
      sendInput: (m) => match?.setInput("host", m),
      onLeave: leave,
      onPlayAgain: backToLobby,
    });
  }

  function backToLobby() {
    game?.dispose();
    game = null;
    hostTimers.forEach((t) => clearInterval(t));
    hostTimers = [];
    match = null;
    source = null;
    link.broadcast({ t: "lobbyReturn" });
    pushLobby();
  }

  function leave() {
    teardown();
    home();
  }

  pushLobby();
}

/** Background tabs throttle timers, which slows the match for everyone. Tell the host. */
document.addEventListener("visibilitychange", () => {
  if (document.hidden && hostLink && game) toast("Keep this tab open — the race runs on the host's tab and slows down for everyone when it's hidden.");
});

// ---------------- Client ----------------

async function startJoining(code: string) {
  screen(h("div", { class: "panel center" }, h("div", { class: "spinner" }), `Joining room ${code}…`));
  let link: ClientLink;
  try {
    link = await joinRoom(NET, code);
  } catch (e) {
    return home((e as Error).message);
  }
  clientLink = link;
  let me = "";
  let remote: RemoteSource | null = null;
  const leave = () => {
    teardown();
    home();
  };
  link.onClose = () => {
    if (!clientLink) return;
    teardown();
    home("The host closed the room.");
  };
  link.onMessage = (msg: HostMsg) => {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case "welcome":
        me = msg.you;
        break;
      case "full":
        teardown();
        home("That room is full or already racing.");
        break;
      case "lobby":
        if (!game) renderLobby({ code, players: msg.players, field: msg.field, stage: gameStage(msg.stage), isHost: false, me, onLeave: leave });
        break;
      case "lobbyReturn":
        game?.dispose();
        game = null;
        remote = null;
        break;
      case "start":
        remote = new RemoteSource(gameStage(msg.stage), msg.roster.map(player => player.id));
        game?.dispose();
        game = new GameView({
          roster: msg.roster,
          me,
          source: remote,
          isHost: false,
          sendInput: (m) => link.send(m),
          onLeave: leave,
        });
        break;
      case "snap":
        remote?.pushSnap(msg);
        break;
      case "state":
        remote?.pushState(msg);
        break;
    }
  };
  link.send({ t: "hello", name: profile.name, skin: profile.skin, perk: profile.perk });
}

// ---------------- Practice ----------------

function startPractice(stage: GameStage) {
  if (game) return;
  const roster = fillWithBots([{ id: "me", name: profile.name, skin: profile.skin, perk: profile.perk, bot: false }], 24, mulberry32(randomSeed()));
  const match = new Match(roster, randomSeed(), stage, true);
  const source = new HostSource(match);
  let last = performance.now();
  hostTimers.push(window.setInterval(() => {
    const now = performance.now();
    match.update((now - last) / 1000);
    last = now;
  }, 1000 / 60));
  game = new GameView({
    roster,
    me: "me",
    source,
    isHost: true,
    practice: true,
    sendInput: (m) => match.setInput("me", m),
    onLeave: () => {
      teardown();
      home();
    },
    onPlayAgain: () => {
      teardown();
      startPractice(stage);
    },
  });
}

// ---------------- Lobby ----------------

function renderLobby(o: {
  code: string;
  players: LobbyPlayer[];
  field: number;
  stage: GameStage | null;
  isHost: boolean;
  me?: string;
  onField?: (n: number) => void;
  onStart?: () => void;
  onLeave: () => void;
}) {
  const invite = `${location.origin}${location.pathname}?room=${o.code}${NET === "local" ? "&net=local" : ""}`;
  const copy = h("button", { class: "btn ghost small" }, "Copy invite link");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(invite);
      copy.textContent = "Copied!";
    } catch {
      prompt("Share this link:", invite);
    }
  };
  const slots = h("div", { class: "slots" });
  for (let i = 0; i < MAX_HUMANS; i++) {
    const p = o.players[i];
    slots.append(
      p
        ? h("div", { class: `slot${p.id === (o.me ?? "host") ? " me" : ""}` }, marbleSwatch(p.skin, 36),
            h("div", { class: "slot-text" }, h("b", {}, p.name + (p.id === (o.me ?? (o.isHost ? "host" : "")) ? " (you)" : "")), h("span", {}, `${PERKS[p.perk].label}${p.host ? " · Host" : ""}`)))
        : h("div", { class: "slot empty" }, h("span", { class: "swatch ghost" }), h("div", { class: "slot-text" }, h("b", {}, "Waiting for player…"), h("span", {}, "Share the code"))),
    );
  }
  const bots = Math.max(0, o.field - o.players.length);
  const controls = h("div", { class: "lobby-controls" });
  if (o.isHost) {
    const slider = h("input", { type: "range", min: String(MIN_FIELD), max: String(MAX_FIELD), step: "1", value: String(o.field) }) as HTMLInputElement;
    const label = h("div", { class: "lbl" }, `Field size: ${o.field} marbles (${bots} bots)`);
    slider.oninput = () => (label.textContent = `Field size: ${slider.value} marbles (${Math.max(0, Number(slider.value) - o.players.length)} bots)`);
    slider.onchange = () => o.onField?.(Number(slider.value));
    const start = h("button", { class: "btn primary big" }, o.players.length > 1 ? `Start with ${o.players.length} players` : "Start (solo + bots)");
    start.onclick = () => o.onStart?.();
    controls.append(label, slider, start);
  } else {
    controls.append(h("div", { class: "muted waiting" }, h("div", { class: "spinner small" }), `Waiting for the host to start · ${o.field} marbles`));
  }
  const leave = h("button", { class: "btn ghost" }, "Leave");
  leave.onclick = o.onLeave;
  screen(
    h("div", { class: "lobby panel" },
      h("div", { class: "lbl" }, o.stage === null ? "Legacy four-stage playlist" : GAME_MODES[o.stage].label),
      h("p", { class: "control-guide" }, o.stage === null ? "This existing room keeps its four-stage format." : `${GAME_MODES[o.stage].objective} ${GAME_MODES[o.stage].rule}`),
      h("div", { class: "lbl" }, "ROOM CODE"),
      h("div", { class: "room-code" }, o.code),
      copy,
      h("div", { class: "lbl" }, `PLAYERS ${o.players.length} / ${MAX_HUMANS}`),
      slots,
      controls,
      leave,
    ),
  );
}

home();
window.addEventListener('pagehide', teardown);
