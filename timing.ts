/** Times from the script or set by you are never changed. Everything else is an estimate. */
import type { Project, Scene, TimingSource } from "./core.ts";

export const words = (s: string) => s.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
const pauseSec = (s: string) => (/long|silence/i.test(s) ? 2 : 1);

/** Time needed to say every speech and hold every pause. */
export const speechSeconds = (s: Scene, wpm: number) => s.lines.reduce((t, l) =>
  t + (l.kind === "dialogue" || l.kind === "narration" ? words(l.text) * 60 / wpm : l.kind === "pause" ? pauseSec(l.text) : 0), 0);

export function sceneTime(s: Scene, wpm: number): { sec: number; source: TimingSource } {
  if (s.userSec !== undefined) return { sec: s.userSec, source: "user" };
  if (s.scriptSec !== undefined) return { sec: s.scriptSec, source: "script" };
  return { sec: Math.round(speechSeconds(s, wpm) + 2 * s.lines.filter(l => l.kind === "action").length), source: "estimated" };
}
export const SOURCE_LABEL: Record<TimingSource, string> = { script: "from script", estimated: "estimated", user: "set by me" };
export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

/** Reads "2–3 minutes", "90 seconds" or "2:30". */
export function target(text = ""): [number, number] | undefined {
  const clock = text.match(/^\s*(\d+):(\d{2})\s*$/);
  if (clock) { const t = Number(clock[1]) * 60 + Number(clock[2]); return [t, t]; }
  const m = text.match(/(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(min|sec)/i);
  if (!m) return;
  const unit = m[3].toLowerCase() === "min" ? 60 : 1;
  return [Number(m[1]) * unit, Number(m[2] ?? m[1]) * unit];
}

export function timing(p: Project, wpm: number) {
  const scenes = p.breakdown?.scenes ?? [];
  const total = scenes.reduce((t, s) => t + sceneTime(s, wpm).sec, 0);
  const range = target(p.metadata.duration);
  const difference = !range ? undefined : total < range[0] ? total - range[0] : total > range[1] ? total - range[1] : 0;
  const warnings: string[] = [];
  const label = (s: Scene) => `“${s.heading}”`;
  scenes.forEach((s, i) => {
    const need = speechSeconds(s, wpm), { sec } = sceneTime(s, wpm);
    if (need > sec + 0.5) warnings.push(`Scene ${i + 1}: speech and pauses need about ${Math.ceil(need)} s, but the scene is ${sec} s. Nothing has been cut. You can set a longer scene time, or leave it.`);
  });
  // Overlaps and gaps are about the script’s own times, so they are compared in script order.
  const timed = scenes.filter(s => s.start !== undefined).sort((a, b) => a.n - b.n);
  timed.slice(1).forEach((s, i) => {
    const previous = timed[i];
    if (s.start! < previous.end!) warnings.push(`${label(s)} starts at ${mmss(s.start!)}, before ${label(previous)} ends at ${mmss(previous.end!)} (overlap in the script’s times).`);
    if (s.start! > previous.end!) warnings.push(`There is a gap of ${s.start! - previous.end!} s before ${label(s)} in the script’s times.`);
  });
  return { total, range, difference, warnings };
}
