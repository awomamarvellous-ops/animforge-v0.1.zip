/** Puts a shot together from reusable drawings. Automatic until you change it; then your version is saved. */
import { nameKey, type Project, type Shot } from "./core.ts";
import { characterFrom, environmentFrom, type Composition, type EnvironmentDrawing, type Expression, type Layer, type Pose, type PropName } from "./drawing.ts";
import { headHeight, stage, type Actor } from "./render.ts";
import { addEnvironment, cast, setSceneEnvironment, updateEnvironment, updateProfile } from "./breakdown.ts";
import { mentions, speechOf } from "./storyboard.ts";

const uid = () => crypto.randomUUID();
const about = (text: string, name: string) => (text.match(/[^.!?]+[.!?]*/g) ?? []).filter(s => mentions(s.split(/\s+/).slice(0, 6).join(" "), name)).join(" ");

function poseFrom(t: string): Pose {
  return /holds? out|offers?|offering/i.test(t) ? "offering" : /\bsits?\b|sitting|seated/i.test(t) ? "sitting" : /stomach/i.test(t) ? "hand on stomach"
    : /\bwaves?\b/i.test(t) ? "waving" : /against (his|her|their) chest|\bholds?\b|\bholding\b|\baccepts?\b|breaks? the/i.test(t) ? "holding" : /\bwalks?\b|walking/i.test(t) ? "walking" : "standing";
}
function expressionFrom(t: string): Expression {
  return /tear|watery|\bcry|cries/i.test(t) ? "teary" : /surpris/i.test(t) ? "surprised" : /smil|happ|laugh|thank|good morning/i.test(t) ? "happy"
    : /tired|weak/i.test(t) ? "tired" : /hungry|hesitat|worr|growl|please/i.test(t) ? "worried" : /\bsad/i.test(t) ? "sad" : "neutral";
}

export function autoComposition(p: Project, shot: Shot): Composition {
  const people = shot.characterIds.flatMap(id => p.characters.filter(c => c.id === id));
  const said = speechOf(p, shot);
  const text = `${shot.actions} ${shot.description} ${shot.gestures}`;
  const xs = people.length === 1 ? [800] : people.length === 2 ? [570, 1030] : people.map((_, i) => 300 + i * (1000 / Math.max(1, people.length - 1)));
  const layers: Layer[] = people.map((c, i) => {
    const mine = about(text, nameKey(c.name)) || (people.length === 1 ? text : "");
    const line = said.filter(l => l.speaker === nameKey(c.name)).map(l => l.text).join(" ");
    return { id: uid(), type: "character", ref: c.id, x: xs[i], y: 850, scale: 1.3, rotate: 0, pose: poseFrom(mine), expression: expressionFrom(`${mine} ${shot.expressions} ${line}`) };
  });
  for (const l of [...layers].reverse()) if (l.pose === "sitting") layers.unshift({ id: uid(), type: "prop", ref: "stool", x: l.x, y: l.y, scale: 1.45, rotate: 0 });
  const prop = (ref: PropName, x: number, y: number, scale = 1) => layers.push({ id: uid(), type: "prop", ref, x, y, scale, rotate: 0 });
  const holder = layers.find(l => l.pose === "holding" || l.pose === "offering") ?? layers.find(l => l.type === "character");
  const hand = (dy: number) => (holder ? { x: holder.x + (holder.pose === "offering" ? 130 : 0), y: holder.y - dy } : { x: 800, y: 780 });
  if (/food package/i.test(text)) prop("food package", hand(230).x, hand(230).y);
  else if (/bread|loaf/i.test(text)) prop(/pieces?|smaller|breaks/i.test(text) ? "bread piece" : "bread", hand(230).x, hand(230).y, .9);
  for (const thing of ["cup", "pot", "lamp"] as const) if (mentions(shot.actions, thing)) prop(thing, hand(200).x - 40, hand(200).y);
  if (/counter/i.test(text) && p.environments.find(e => e.id === shot.environmentId)?.drawing?.template !== "bakery inside") prop("counter", 800, 860);
  if (/money|coins/i.test(text)) prop("coins", hand(200).x + 50, hand(200).y);
  return { version: 1, layers };
}
export const compositionOf = (p: Project, shot: Shot) => shot.composition ?? autoComposition(p, shot);

const actorsOf = (p: Project): Record<string, Actor> => Object.fromEntries(p.characters.flatMap(c => (c.drawing ? [[c.id, { key: nameKey(c.name).replace(/\W+/g, "-").toLowerCase(), drawing: c.drawing }]] : [])));

/** Which part of the stage the camera sees for this framing. */
function view(shot: Shot, layers: Layer[], actors: Record<string, Actor>): [number, number, number, number] {
  const full: [number, number, number, number] = [0, 0, 1600, 900];
  const shown = layers.filter(l => !l.hidden);
  const people = shown.filter(l => l.type === "character" && actors[l.ref]);
  const share: Record<string, number> = { "full-body": 1.12, medium: .68, "two-shot": .75, "over-the-shoulder": .68, "point-of-view": .8, "medium close-up": .58, "close-up": .44, "extreme close-up": .17 };
  const part = share[shot.framing];
  if (!part) return full;
  const hands = /\bhands?\b/i.test(shot.description) && shot.framing.includes("close");
  const thing = shown.find(l => l.type === "prop");
  if ((hands || !people.length) && thing) { const w = hands ? 420 : 700, h = w * 9 / 16; return [Math.max(0, Math.min(1600 - w, thing.x - w / 2)), Math.max(0, Math.min(900 - h, thing.y - h * .6)), w, h]; }
  if (!people.length) return full;
  const tops = people.map(l => ({ x: l.x, top: l.y - (headHeight(actors[l.ref].drawing, l.pose) + 100) * l.scale, tall: (headHeight(actors[l.ref].drawing, l.pose) + 100) * l.scale }));
  const top = Math.min(...tops.map(t => t.top)), tall = Math.max(...tops.map(t => t.tall));
  const left = Math.min(...tops.map(t => t.x)) - 150, right = Math.max(...tops.map(t => t.x)) + 150;
  let h = tall * part, w = h * 16 / 9;
  if (w < right - left && part > .4) { w = right - left; h = w * 9 / 16; }
  if (w >= 1600) return full;
  // A tight shot of two people too far apart for it shows the first.
  const cx = w < right - left ? tops[0].x : (left + right) / 2;
  const y = shot.framing === "extreme close-up" ? tops[0].top + tops[0].tall * .14 : top - 30;
  return [Math.max(0, Math.min(1600 - w, cx - w / 2)), Math.max(0, Math.min(900 - h, y)), w, h];
}

/** The shot's picture, or nothing when there is no drawing to show yet. */
export function shotPicture(p: Project, shot: Shot): { svg?: string; missing: string[] } {
  const environment = p.environments.find(e => e.id === shot.environmentId)?.drawing;
  const { layers } = compositionOf(p, shot), actors = actorsOf(p);
  const onScreen = speechTextOnScreen(p, shot);
  const missing = layers.filter(l => l.type === "character" && !actors[l.ref]).map(l => p.characters.find(c => c.id === l.ref)?.name ?? "a removed character");
  if (!environment) missing.push("a place");
  else if (environment.template === "empty" && !environment.items.length) missing.push("a place we can draw (build it in Places)");
  if (!environment && !layers.some(l => actors[l.ref]) && !onScreen) return { missing };
  return { svg: stage({ environment, layers, actors, view: view(shot, layers, actors), caption: onScreen }), missing };
}
const speechTextOnScreen = (p: Project, shot: Shot) => p.breakdown?.scenes.flatMap(s => s.lines).filter(l => shot.lineIds.includes(l.id) && (l.kind === "onscreen" || /^the end\b/i.test(l.text))).map(l => l.text).join(" ") || undefined;

const PLACE_WORDS: [RegExp, EnvironmentDrawing["template"]][] = [[/bakery/i, "bakery inside"], [/\b(classroom|school)\b/i, "classroom"], [/\bmarket/i, "market"], [/\b(river|stream|lake)\b/i, "riverside"], [/\b(field|farm|forest|bush|garden|park)\b/i, "field"], [/\b(road|street|shelter|neighbou?rhood|yard)\b/i, "street"], [/\b(home|room|bedroom|kitchen|house)\b/i, "room"]];
/** Places we know we cannot draw yet. Better a blank stage and a warning than the wrong place. */
const UNDRAWN = /\b(hospital|clinic|office|church|mosque|palace|prison|shop|restaurant|hotel|library|airport|station|beach|mountain|cave|bridge|stadium|court|hall|car|bus|train|boat|plane|space)\b/i;

/** One tap: a drawing for each described character, and a place for each scene that has none. Nothing you made is replaced. */
export function setupDrawings(p: Project): Project {
  let next = p;
  for (const key of cast(p)) {
    if (key === "NARRATOR") continue;
    const c = next.characters.find(x => nameKey(x.name) === key);
    if (!c?.drawing) next = updateProfile(next, key, { drawing: characterFrom(`${c?.physical ?? ""} ${c?.clothing ?? ""} ${c?.hair ?? ""} ${c?.name ?? key}`) });
  }
  let previous: { template: EnvironmentDrawing["template"]; rain: boolean } | undefined;
  for (const scene of next.breakdown?.scenes ?? []) {
    const text = `${scene.heading} ${scene.lines.filter(l => l.kind === "action").map(l => l.text).join(" ")}`;
    const template = PLACE_WORDS.find(([words]) => words.test(text))?.[1] ?? (UNDRAWN.test(text) ? "empty" : previous?.template ?? "empty");
    const rain = /\brain/i.test(text) || (template === previous?.template && !/sunlight|sunny|morning/i.test(text) && previous.rain);
    previous = { template, rain };
    const time = /\bnight\b/i.test(text) ? "night" : /morning|rising sun|sunrise/i.test(text) ? "morning" : /evening|sunset/i.test(text) ? "evening" : "day";
    const chosen = next.environments.find(e => e.id === scene.environmentId);
    if (chosen) { if (!chosen.drawing) next = updateEnvironment(next, chosen.id, { drawing: environmentFrom(template, time, rain) }); continue; }
    const name = `${template[0].toUpperCase()}${template.slice(1)}, ${time}${rain ? ", rain" : ""}`;
    const same = next.environments.find(e => e.name === name);
    if (same) next = setSceneEnvironment(next, scene.id, same.id);
    else {
      next = addEnvironment(next, name, scene.id);
      next = updateEnvironment(next, next.environments.at(-1)!.id, { drawing: environmentFrom(template, time, rain) });
    }
  }
  // Shots that have no place of their own take their scene's.
  const placeOf = new Map(next.breakdown?.scenes.map(s => [s.id, s.environmentId]));
  // Adding drawings changes no words or timing, so your breakdown approval stays.
  if (next.breakdown && p.breakdown) next = { ...next, breakdown: { ...next.breakdown, approvedAt: p.breakdown.approvedAt, previousApprovalAt: p.breakdown.previousApprovalAt } };
  return { ...next, shots: next.shots.map(s => (s.environmentId ? s : { ...s, environmentId: placeOf.get(s.sceneId) })) };
}

