import Peer, { type DataConnection } from "peerjs";
import type { ClientMsg, HostMsg } from "./protocol";

/**
 * Two interchangeable transports:
 *  - "peer": WebRTC data channels via PeerJS, for friends on different devices.
 *  - "local": BroadcastChannel between tabs of one browser, for testing without a network.
 * The host is authoritative; clients only send inputs.
 */

export interface HostLink {
  code: string;
  onJoin: (peer: string) => void;
  onLeave: (peer: string) => void;
  onMessage: (peer: string, msg: ClientMsg) => void;
  send(peer: string, msg: HostMsg): void;
  broadcast(msg: HostMsg): void;
  kick(peer: string): void;
  close(): void;
}

export interface ClientLink {
  onMessage: (msg: HostMsg) => void;
  onClose: () => void;
  send(msg: ClientMsg): void;
  close(): void;
}

export type NetKind = "peer" | "local";

const PREFIX = "marble-rumble-public-v1-";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeCode() {
  let s = "";
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function normaliseCode(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
}

const noop = () => {};

export async function hostRoom(kind: NetKind): Promise<HostLink> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = makeCode();
    try {
      return kind === "local" ? hostLocal(code) : await hostPeer(code);
    } catch (e) {
      if (!(e instanceof Error && e.message === "unavailable-id")) throw e;
    }
  }
  throw new Error("Could not reserve a room code. Try again.");
}

export function joinRoom(kind: NetKind, code: string): Promise<ClientLink> {
  return kind === "local" ? joinLocal(code) : joinPeer(code);
}

function hostPeer(code: string): Promise<HostLink> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PREFIX + code);
    const conns = new Map<string, DataConnection>();
    const link: HostLink = {
      code,
      onJoin: noop,
      onLeave: noop,
      onMessage: noop,
      send(id, msg) {
        const c = conns.get(id);
        if (c?.open) c.send(msg);
      },
      broadcast(msg) {
        for (const c of conns.values()) if (c.open) c.send(msg);
      },
      kick(id) {
        const c = conns.get(id);
        if (conns.delete(id)) link.onLeave(id);
        c?.close();
      },
      close() {
        peer.destroy();
      },
    };
    peer.on("open", () => resolve(link));
    peer.on("error", (err) => {
      const type = (err as { type?: string }).type;
      if (type === "unavailable-id") reject(new Error("unavailable-id"));
      else reject(new Error(networkError(type)));
    });
    peer.on("connection", (conn) => {
      conn.on("open", () => {
        conns.set(conn.peer, conn);
        link.onJoin(conn.peer);
      });
      conn.on("data", (d) => link.onMessage(conn.peer, d as ClientMsg));
      const gone = () => {
        if (conns.delete(conn.peer)) link.onLeave(conn.peer);
      };
      conn.on("close", gone);
      conn.on("error", gone);
    });
  });
}

function joinPeer(code: string): Promise<ClientLink> {
  return new Promise((resolve, reject) => {
    const peer = new Peer();
    const timer = setTimeout(() => {
      peer.destroy();
      reject(new Error(`Room ${code} did not answer. Check the code and that the host is still in the lobby.`));
    }, 12000);
    peer.on("error", (err) => {
      clearTimeout(timer);
      peer.destroy();
      const type = (err as { type?: string }).type;
      reject(new Error(type === "peer-unavailable" ? `No room called ${code}.` : networkError(type)));
    });
    peer.on("open", () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      const link: ClientLink = {
        onMessage: noop,
        onClose: noop,
        send(msg) {
          if (conn.open) conn.send(msg);
        },
        close() {
          peer.destroy();
        },
      };
      conn.on("open", () => {
        clearTimeout(timer);
        resolve(link);
      });
      conn.on("data", (d) => link.onMessage(d as HostMsg));
      conn.on("close", () => link.onClose());
    });
  });
}

function networkError(type?: string) {
  if (type === "browser-incompatible") return "This browser does not support WebRTC.";
  if (type === "network" || type === "server-error" || type === "socket-error")
    return "Could not reach the matchmaking server. Check your connection.";
  return "Connection problem" + (type ? ` (${type})` : "") + ".";
}

// ---- Local tabs transport (BroadcastChannel) ----

type Envelope = { from: string; to?: string; kind: "join" | "leave" | "msg"; msg?: unknown };

function hostLocal(code: string): HostLink {
  const ch = new BroadcastChannel(PREFIX + code);
  const peers = new Set<string>();
  const link: HostLink = {
    code,
    onJoin: noop,
    onLeave: noop,
    onMessage: noop,
    send(id, msg) {
      ch.postMessage({ from: "host", to: id, kind: "msg", msg } satisfies Envelope);
    },
    broadcast(msg) {
      ch.postMessage({ from: "host", kind: "msg", msg } satisfies Envelope);
    },
    kick(id) {
      if (peers.delete(id)) link.onLeave(id);
      ch.postMessage({ from: "host", to: id, kind: "leave" } satisfies Envelope);
    },
    close() {
      ch.postMessage({ from: "host", kind: "leave" } satisfies Envelope);
      ch.close();
    },
  };
  ch.onmessage = (e: MessageEvent<Envelope>) => {
    const env = e.data;
    if (env.from === "host" || (env.to && env.to !== "host")) return;
    if (env.kind === "join") {
      peers.add(env.from);
      ch.postMessage({ from: "host", to: env.from, kind: "join" } satisfies Envelope);
      link.onJoin(env.from);
    } else if (env.kind === "leave") {
      if (peers.delete(env.from)) link.onLeave(env.from);
    } else if (peers.has(env.from)) link.onMessage(env.from, env.msg as ClientMsg);
  };
  return link;
}

function joinLocal(code: string): Promise<ClientLink> {
  return new Promise((resolve, reject) => {
    const me = "tab-" + Math.random().toString(36).slice(2, 8);
    const ch = new BroadcastChannel(PREFIX + code);
    const link: ClientLink = {
      onMessage: noop,
      onClose: noop,
      send(msg) {
        ch.postMessage({ from: me, to: "host", kind: "msg", msg } satisfies Envelope);
      },
      close() {
        window.removeEventListener("beforeunload", onUnload);
        window.removeEventListener("pagehide", onUnload);
        ch.postMessage({ from: me, to: "host", kind: "leave" } satisfies Envelope);
        ch.close();
      },
    };
    const onUnload = () => link.close();
    const timer = setTimeout(() => {
      ch.close();
      reject(new Error(`No room called ${code} in this browser.`));
    }, 3000);
    ch.onmessage = (e: MessageEvent<Envelope>) => {
      const env = e.data;
      if (env.from !== "host" || (env.to && env.to !== me)) return;
      if (env.kind === "join") {
        clearTimeout(timer);
        resolve(link);
      } else if (env.kind === "leave") link.onClose();
      else link.onMessage(env.msg as HostMsg);
    };
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    ch.postMessage({ from: me, to: "host", kind: "join" } satisfies Envelope);
  });
}
