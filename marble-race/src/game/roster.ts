export type Perk = "grip" | "magnet" | "aero";

export interface Participant {
  id: string;
  name: string;
  skin: number;
  perk: Perk;
  bot: boolean;
}

export const PERKS: Record<Perk, { label: string; blurb: string }> = {
  grip: { label: "Better control", blurb: "Stronger steering and braking when you turn" },
  magnet: { label: "Easier collection", blurb: "Collect gems from further away; a heavier marble" },
  aero: { label: "Higher speed", blurb: "Roll faster and lose less speed as you coast" },
};

/** Marble skins: base colour plus swirl colours. */
export const SKINS: { name: string; colors: string[] }[] = [
  { name: "Tiger", colors: ["#f08a24", "#1d1d1d", "#ffd27a"] },
  { name: "Galaxy", colors: ["#6b3fd6", "#e85fd1", "#2bd1e8"] },
  { name: "Ocean", colors: ["#1e7fd8", "#7fd3ff", "#f5f5f5"] },
  { name: "Cherry", colors: ["#e8304a", "#ffb3c1", "#ffffff"] },
  { name: "Lime", colors: ["#7bd23a", "#f4f06a", "#1e6b3a"] },
  { name: "Candy", colors: ["#ff8fc7", "#ffffff", "#8fd8ff"] },
  { name: "Lava", colors: ["#ff5a1f", "#ffcf3a", "#3a0f0f"] },
  { name: "Frost", colors: ["#d9f2ff", "#8fb8ff", "#ffffff"] },
  { name: "Gold", colors: ["#e3b341", "#fff1b0", "#8a6413"] },
  { name: "Mint", colors: ["#3fd1a6", "#e6fff6", "#178a6b"] },
  { name: "Grape", colors: ["#8e3fd6", "#d0a8ff", "#3a1066"] },
  { name: "Rainbow", colors: ["#ff4d4d", "#ffd24d", "#4dd2ff", "#8a4dff"] },
];

/** Any number to a valid skin index (skins arrive from other players, so never trust them). */
export function skinIndex(n: unknown): number {
  const i = Math.floor(Number(n));
  return Number.isFinite(i) ? ((i % SKINS.length) + SKINS.length) % SKINS.length : 0;
}

export function skinOf(n: unknown) {
  return SKINS[skinIndex(n)];
}

export const BOT_NAMES = [
  "Roll Model", "Turbo Tom", "Ruby", "Glass Act", "Rollo", "Bumblebee", "Ziggy", "Lucky Moon", "Glassy Bean",
  "Shiny Pellet", "Mighty Pellet", "Mango", "Baron Bounce", "Fizz", "Tater", "Comet", "Kiwi", "Prism", "Gravity Gus",
  "Tiny Bubble", "Sir Spinsalot", "Glassy Glutton", "Clink", "Bauble", "Blue Moon", "Waffles", "Pebbles", "Marbella",
  "Swirl", "Rocket", "Nugget", "Pip", "Dot Com", "Boulder", "Sprinkles", "Momo", "Zoom Zoom", "Jelly", "Cosmo", "Taffy",
];

export const MAX_HUMANS = 4;
export const MIN_FIELD = 8;
export const MAX_FIELD = 40;
export const PERK_LIST: Perk[] = ["grip", "magnet", "aero"];

export function fillWithBots(humans: Participant[], fieldSize: number, rnd: () => number): Participant[] {
  const out = [...humans];
  const names = BOT_NAMES.filter((n) => !humans.some((h) => h.name === n));
  let i = 0;
  while (out.length < Math.max(fieldSize, humans.length)) {
    out.push({
      id: `bot${i}`,
      name: names[i % names.length],
      skin: Math.floor(rnd() * SKINS.length),
      perk: PERK_LIST[Math.floor(rnd() * PERK_LIST.length)],
      bot: true,
    });
    i++;
  }
  return out;
}
