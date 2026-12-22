import type { Project, Shot, Line } from "./core.ts";
import { shotPicture, setupDrawings, compositionOf } from "./compose.ts";

export const W = 1280, H = 720;
export interface Clip { shot: Shot; start: number; sec: number; heading: string; lines: Line[] }

export function plan(p: Project): Clip[] {
  const scenes = p.breakdown?.scenes ?? [];
  let start = 0;
  return scenes.flatMap(sc => p.shots.filter(s => s.sceneId === sc.id).map(shot => {
    const sec = Math.max(0.5, shot.durationSec);
    const clip = { shot, start, sec, heading: sc.heading, lines: sc.lines.filter(l => shot.lineIds.includes(l.id) && (l.kind === "dialogue" || l.kind === "narration")) };
    start += sec;
    return clip;
  }));
}
/** Which line is being spoken, sharing the shot's time by length of text. */
export function lineAt(c: Clip, t: number): Line | undefined {
  const total = c.lines.reduce((n, l) => n + l.text.length, 0);
  let end = 0;
  return c.lines.find(l => t < (end += c.sec * l.text.length / total)) ?? c.lines.at(-1);
}
/** Camera movement as zoom and shift, k runs from 0 to 1. */
export function camera(movement: string, k: number): { zoom: number; x: number; y: number } {
  const z = movement === "dolly in" || movement === "zoom in" ? 1 + .15 * k : movement === "dolly out" || movement === "zoom out" ? 1.15 - .15 * k : movement === "static" ? 1 : 1.12;
  return { zoom: z, x: movement === "pan" || movement === "tracking" ? (k - .5) * .1 * W : 0, y: movement === "tilt" ? (k - .5) * .1 * H : 0 };
}
/** SVG for a shot, optionally with the speaker's mouth open. Never changes the saved project. */
export function picture(p: Project, shot: Shot, speaker?: string): string | undefined {
  const who = speaker && p.characters.find(c => c.name.toUpperCase() === speaker.toUpperCase())?.id;
  const comp = compositionOf(p, shot);
  const s = who ? { ...shot, composition: { ...comp, layers: comp.layers.map(l => l.ref === who ? { ...l, expression: "surprised" as const } : l) } } : shot;
  return shotPicture(p, s).svg?.replace('width="640" height="360"', `width="${W}" height="${H}"`);
}
export const prepare = (p: Project) => setupDrawings(p);
