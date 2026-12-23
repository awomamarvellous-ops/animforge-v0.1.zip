/**
 * What a drawing is made of. This is data only: render.ts turns it into vector (SVG) pictures.
 * Presets come from fixed word rules on your own descriptions. No AI.
 */
export const BODIES = ["child", "adult", "elder"] as const;
export const HAIR = ["short", "curly", "long", "braids", "bun", "bald"] as const;
export const BEARDS = ["none", "beard", "moustache"] as const;
export const TOPS = ["short sleeves", "long sleeves", "oversized shirt", "dress"] as const;
export const BOTTOMS = ["shorts", "trousers", "skirt"] as const;
export const FOOTWEAR = ["sandals", "shoes", "bare feet"] as const;
export const ACCESSORIES = ["none", "apron", "apron and baker’s hat", "cap", "glasses"] as const;
export const EXPRESSIONS = ["neutral", "happy", "sad", "tired", "surprised", "worried", "teary"] as const;
export const POSES = ["standing", "walking", "sitting", "holding", "offering", "hand on stomach", "waving"] as const;
export const PARTS = ["hair", "head", "eyebrows", "eyes", "mouth", "torso", "arms", "hands", "legs", "feet", "clothing", "accessory"] as const;
export const COLOURS = ["skin", "hair", "top", "bottom", "feet", "eyes", "accessory"] as const;
export type Part = (typeof PARTS)[number];
export type Expression = (typeof EXPRESSIONS)[number];
export type Pose = (typeof POSES)[number];

export interface CharacterDrawing {
  version: 1; body: (typeof BODIES)[number]; hairStyle: (typeof HAIR)[number]; beard: (typeof BEARDS)[number];
  top: (typeof TOPS)[number]; bottom: (typeof BOTTOMS)[number]; footwear: (typeof FOOTWEAR)[number]; accessory: (typeof ACCESSORIES)[number];
  colours: Record<(typeof COLOURS)[number], string>;
  parts: Partial<Record<Part, { hidden?: boolean; scale?: number }>>;
  /** Things your description does not say, so a default was used. */
  assumed: string[];
}

export const PROPS = ["bread", "bread piece", "food package", "plate", "cup", "pot", "lamp", "coins", "table", "chair", "stool", "bed", "shelf", "window", "door", "counter", "bread basket", "oven", "shop sign", "broken shelter", "bench", "tree", "house", "street lamp", "puddle", "cloud", "sun", "bird", "blackboard", "market stall", "river"] as const;
export type PropName = (typeof PROPS)[number];
/** One placed element. x and y are where its bottom centre sits on a 1600 × 900 stage. */
export interface Item { id: string; prop: PropName; x: number; y: number; scale: number; rotate: number; hidden?: boolean; colour?: string; front?: boolean }

export const TEMPLATES = ["room", "street", "bakery inside", "bakery outside", "classroom", "market", "riverside", "field", "empty"] as const;
export const TIMES = ["day", "morning", "evening", "night"] as const;
export interface EnvironmentDrawing { version: 1; template: (typeof TEMPLATES)[number]; time: (typeof TIMES)[number]; rain: boolean; back: string; ground: string; items: Item[] }

export interface Layer { id: string; type: "character" | "prop"; ref: string; x: number; y: number; scale: number; rotate: number; flip?: boolean; hidden?: boolean; pose?: Pose; expression?: Expression; colour?: string }
/** Saved only once you change a picture. Array order is back to front. */
export interface Composition { version: 1; layers: Layer[] }

const id = () => crypto.randomUUID();
const item = (prop: PropName, x: number, y: number, scale = 1): Item => ({ id: id(), prop, x, y, scale, rotate: 0 });
export const newItem = (prop: PropName): Item => item(prop, 800, 780);

export function environmentFrom(template: EnvironmentDrawing["template"], time: EnvironmentDrawing["time"] = "day", rain = false): EnvironmentDrawing {
  const make = (back: string, ground: string, items: Item[]): EnvironmentDrawing => ({ version: 1, template, time, rain, back, ground, items });
  if (template === "room") return make("#c9a27a", "#8a5a3b", [item("window", 330, 460, 1.15), item("door", 1390, 690), item("shelf", 870, 330), item("lamp", 960, 312), item("bed", 260, 790), item("table", 880, 790), item("plate", 880, 636), item("stool", 1140, 800)]);
  if (template === "street") return make("#8fc7ee", "#b98a5e", [item("cloud", 300, 190), item("cloud", 1180, 140, .8), item("house", 250, 650), item("house", 660, 640, .8), item("tree", 1010, 660), item("broken shelter", 1330, 720), item("puddle", 520, 830)]);
  if (template === "bakery inside") return make("#f0c98a", "#9c6b45", [item("shelf", 340, 330, 1.3), item("shelf", 340, 470, 1.3), item("bread basket", 340, 320), item("oven", 1340, 700), item("shop sign", 830, 210), item("counter", 930, 820), item("bread basket", 1090, 610, .8)]);
  if (template === "bakery outside") return make("#8fc7ee", "#b98a5e", [item("house", 800, 700, 1.6), item("shop sign", 800, 300), item("door", 800, 700, .85), item("window", 560, 590), item("window", 1040, 590), item("tree", 1400, 690), item("street lamp", 190, 720)]);
  if (template === "classroom") return make("#d8d2b8", "#8a6a4a", [item("blackboard", 800, 470), item("window", 190, 450), item("door", 1430, 690), item("table", 380, 800, .8), item("chair", 560, 800, .8), item("table", 1150, 800, .8), item("chair", 1330, 800, .8)]);
  if (template === "market") return make("#8fc7ee", "#b98a5e", [item("cloud", 260, 180), item("house", 800, 650, .8), item("market stall", 300, 760), item("market stall", 1300, 760), item("tree", 1530, 670)]);
  if (template === "riverside") return make("#8fc7ee", "#7f8f5a", [item("cloud", 1200, 170), item("tree", 180, 660), item("river", 800, 790), item("tree", 1450, 650, .9)]);
  if (template === "field") return make("#8fc7ee", "#8a9a55", [item("cloud", 320, 180), item("tree", 220, 660), item("tree", 620, 640, .7), item("tree", 1380, 670)]);
  return make("#8fa3c0", "#6d5a4a", []);
}

const COLOUR_WORDS: Record<string, string> = { blue: "#3f74b5", red: "#b8433a", green: "#4c8a55", yellow: "#d9b13b", black: "#26242a", white: "#eeeae2", brown: "#7a5236", grey: "#9b9ca3", gray: "#9b9ca3", orange: "#d97b32", purple: "#77539a", pink: "#d5799a", khaki: "#a89a6a" };
/** "faded blue short-sleeved shirt" → the colour said just before the garment. */
function colourBefore(text: string, garment: string): string | undefined {
  const m = text.match(new RegExp(`\\b(faded |light |dark )?(${Object.keys(COLOUR_WORDS).join("|")})\\b(?:[ -][\\w-]+){0,3}?[ -](?:${garment})\\b`, "i"));
  if (!m) return;
  const base = COLOUR_WORDS[m[2].toLowerCase()], shade = m[1]?.trim().toLowerCase();
  return shade === "faded" || shade === "light" ? mix(base, "#ffffff", .28) : shade === "dark" ? mix(base, "#000000", .35) : base;
}
function mix(a: string, b: string, t: number): string {
  const c = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return "#" + [1, 3, 5].map(i => Math.round(c(a, i) * (1 - t) + c(b, i) * t).toString(16).padStart(2, "0")).join("");
}

export function characterFrom(description: string, seed = ""): CharacterDrawing {
  const h = [...seed].reduce((n, c) => n * 31 + c.charCodeAt(0) >>> 0, 0), pick = (a: string[]) => a[h % a.length];
  const t = description.toLowerCase(), assumed: string[] = [];
  const or = (value: string | undefined, fallback: string, what: string) => value ?? (assumed.push(what), fallback);
  const age = Number(t.match(/(\d{1,3})[- ]year/)?.[1] ?? NaN);
  const young = age < 18 || /\b(boy|girl|child)\b/.test(t), old = age >= 60 || /\b(old|elderly|grandfather|grandpa|grandmother|grandma|granny)\b/.test(t);
  const body = young ? "child" : old ? "elder" : "adult";
  if (!young && !old && Number.isNaN(age)) assumed.push("age group");
  const female = /\b(girl|woman|female|mother|mum|mama|mrs|miss|madam|lady|aunt|sister|daughter|grandmother|grandma|granny|she|her)\b/.test(t);
  const skin = t.match(/(medium[- ])?(dark|light)?[- ]?(brown|tan|fair|pale|olive)[- ]skin/)?.[0];
  const skinColour = !skin ? undefined : /medium[- ]dark/.test(skin) ? "#8a5232" : /dark/.test(skin) ? "#6e4029" : /light/.test(skin) ? "#b98058" : /fair|pale/.test(skin) ? "#f0c7a8" : /olive|tan/.test(skin) ? "#c08f62" : "#9a5f3c";
  const top = /oversized/.test(t) ? "oversized shirt" : /short[- ]sleeve/.test(t) ? "short sleeves" : /dress/.test(t) ? "dress" : /long[- ]sleeve|jacket|coat|uniform/.test(t) ? "long sleeves" : "short sleeves";
  const bottom = /shorts/.test(t) ? "shorts" : /trousers|pants|uniform/.test(t) ? "trousers" : /skirt|dress/.test(t) ? "skirt" : body === "child" && !female ? "shorts" : female ? "skirt" : "trousers";
  const footwear = /sandals/.test(t) ? "sandals" : /bare ?foot/.test(t) ? "bare feet" : "shoes";
  const baker = /baker|bakery uniform/.test(t);
  const hairColour = /gr[ae]y[^.,]{0,12}hair|hair[^.,]{0,12}gr[ae]y/.test(t) ? "#b9bac0" : /white hair/.test(t) ? "#eeeeee" : /black[^.,]{0,12}hair/.test(t) ? "#1d1718" : /brown hair/.test(t) ? "#4a2e1f" : undefined;
  return {
    version: 1, body,
    hairStyle: /\bbald/.test(t) ? "bald" : /braid/.test(t) ? "braids" : /curl/.test(t) ? "curly" : /long[^.,]{0,10}hair/.test(t) ? "long" : /\bbun\b/.test(t) || (female && body !== "child" && !/short[^.,]{0,10}hair/.test(t)) ? "bun" : "short",
    beard: /beard/.test(t) ? "beard" : /moustache|mustache/.test(t) ? "moustache" : "none",
    top, bottom, footwear,
    accessory: baker ? "apron and baker’s hat" : /apron/.test(t) ? "apron" : /glasses/.test(t) ? "glasses" : /\bcap\b/.test(t) ? "cap" : "none",
    colours: {
      skin: or(skinColour, seed ? pick(["#9a5f3c", "#c98d65", "#6b3f28", "#e8b894"]) : "#9a5f3c", "skin colour"),
      hair: or(hairColour, "#1d1718", "hair colour"),
      top: or(colourBefore(t, "shirt|dress|uniform|jacket|coat|top"), baker ? "#eeeae2" : seed ? pick(["#5f8f8a", "#8a4f7d", "#b5653b", "#4a5d8f", "#6f8a3c"]) : "#5f8f8a", "top colour"),
      bottom: or(colourBefore(t, "shorts|trousers|pants|skirt") ?? (/dark trousers/.test(t) ? "#3a3438" : undefined), "#4a4f66", "bottom colour"),
      feet: or(colourBefore(t, "sandals|shoes|boots"), "#3b2c25", "footwear colour"),
      eyes: "#2b1a12", accessory: "#f4f1ea",
    },
    parts: {}, assumed,
  };
}
