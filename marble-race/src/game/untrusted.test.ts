import { describe, expect, it } from "vitest";
import { Match, STEP } from "./match";
import { mulberry32 } from "./math";
import { SKINS, fillWithBots, skinIndex } from "./roster";
import type { InputMsg } from "../net/protocol";

describe("data from other players is never trusted", () => {
  it.each([[-1], [1.5], ["x"], [null], [1e9], [NaN]])("skin %s maps to a real skin", (raw) => {
    const i = skinIndex(raw);
    expect(Number.isInteger(i)).toBe(true);
    expect(SKINS[i]).toBeDefined();
  });

  it("garbage steering input cannot poison the physics world", () => {
    const roster = fillWithBots([{ id: "p:x", name: "X", skin: 0, perk: "grip", bot: false }], 8, mulberry32(1));
    const match = new Match(roster, 1);
    while (match.phase !== "play") match.tick(STEP);
    const bad = { t: "input", x: NaN, z: "boom", jump: 0, dash: 0, respawn: 0, emote: 99, emoteSeq: 1 } as unknown as InputMsg;
    for (let i = 0; i < 60; i++) {
      match.setInput("p:x", bad);
      match.tick(STEP);
    }
    for (const m of match.run.marbles) expect(Number.isFinite(m.body.position.x + m.body.position.y + m.body.position.z)).toBe(true);
    expect(match.state().emotes).toEqual([]);
  });
});
