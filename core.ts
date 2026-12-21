export type Kind = "action" | "dialogue" | "direction" | "transition";
/** "script": copied from your script. "user": added by you. */
export type Origin = "script" | "user";
export type TimingSource = "script" | "estimated" | "user";
export type Status = "not-started" | "in-progress" | "needs-review" | "approved";

/** n is the source line number in the script version named by versionId. */
export interface Line { id: string; n: number; versionId: string; origin: Origin; kind: Kind; text: string; speaker?: string; correctedFrom?: { kind: Kind; speaker?: string } }
export interface Scene { id: string; heading: string; n: number; lines: Line[]; durationSec?: number; timing?: TimingSource }
export interface Breakdown { versionId: string; scenes: Scene[]; approvedAt?: string; previousApprovalAt?: string }
export interface Version { id: string; createdAt: string; text: string }

/* The types below are stored now and get screens in later stages. */
export interface Profile { id: string; name: string; aliases: string[]; physical: string; clothing: string; hair: string; colours: string; distinguishing: string; performance: string; imageIds: string[] }
export interface Environment { id: string; name: string; description: string; setting?: "interior" | "exterior"; timeOfDay: string; weather: string; lighting: string; elements: string; imageIds: string[] }
export interface Shot {
  id: string; sceneId: string; origin: "rules" | "user"; status: Status; title: string; description: string;
  characterIds: string[]; environmentId?: string; actions: string; expressions: string; gestures: string;
  framing: string; angle: string; movement: string; durationSec: number; timing: TimingSource;
  lineIds: string[]; sound: string; continuity: string; imageIds: string[];
}
export interface Note { id: string; text: string; origin: Origin; n?: number; versionId?: string }

export interface Project {
  schema: 2; id: string; name: string; updatedAt: string; draft: string; versions: Version[]; breakdown?: Breakdown;
  metadata: Record<string, string>; characters: Profile[]; environments: Environment[]; shots: Shot[];
  notes: Note[]; storyboardApprovedAt?: string;
}

const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
export const emptyProduction = () => ({ metadata: {}, characters: [], environments: [], shots: [], notes: [] });
export const createProject = (name: string): Project => {
  if (!name.trim()) throw new Error("Enter a project name.");
  return { schema: 2, id: uid(), name: name.trim(), updatedAt: now(), draft: "", versions: [], ...emptyProduction() };
};
/** Versions are append-only; script text is stored exactly as given. */
export function saveVersion(p: Project): Project {
  if (!p.draft.trim()) throw new Error("The script is empty.");
  if (p.versions.at(-1)?.text === p.draft) return p;
  return { ...p, versions: [...p.versions, { id: uid(), createdAt: now(), text: p.draft }] };
}

const HEADING = /^(INT\.?\/EXT\.|INT\.|EXT\.|SCENE\b)/i;
/** Deterministic rules, no AI model. Every result points back to a source line. */
export function interpret(v: Version): Breakdown {
  const scenes: Scene[] = [];
  let speaker: string | undefined;
  const raw = v.text.split(/\r?\n/);
  const scene = (heading: string, n: number) => scenes.push({ id: uid(), heading, n, lines: [] });
  raw.forEach((source, i) => {
    const text = source.trim(), n = i + 1;
    if (!text) { speaker = undefined; return; }
    if (HEADING.test(text)) { scene(text, n); speaker = undefined; return; }
    if (!scenes.length) scene("Opening (no heading)", n);
    const add = (l: Pick<Line, "kind" | "text" | "speaker">) => scenes.at(-1)!.lines.push({ id: uid(), n, versionId: v.id, origin: "script", ...l });
    const inline = text.match(/^([\p{Lu}][\p{L}\p{N} .'’-]{0,30}):\s+(.+)$/u);
    const cue = text.replace(/\s*\(.*\)$/, "");
    if (/(TO:|^FADE (IN|OUT)[.:]?)$/.test(text)) { speaker = undefined; add({ kind: "transition", text }); }
    else if (speaker) add(/^\(.*\)$/.test(text) ? { kind: "direction", text, speaker } : { kind: "dialogue", text, speaker });
    else if (inline) add({ kind: "dialogue", speaker: inline[1].toUpperCase(), text: inline[2] });
    else if (/\p{Lu}/u.test(cue) && cue === cue.toUpperCase() && cue.length <= 30 && !/[.!?]$/.test(cue) && raw[i + 1]?.trim()) speaker = cue;
    else add({ kind: "action", text });
  });
  return { versionId: v.id, scenes };
}

export const characters = (b: Breakdown) =>
  [...new Set(b.scenes.flatMap(s => s.lines.flatMap(l => (l.speaker ? [l.speaker] : []))))].sort();

/** Applies a correction and remembers what the line was before the first one. */
function correct(l: Line, kind: Kind, speaker?: string): Line {
  if (l.kind === kind && l.speaker === speaker) return l;
  const { correctedFrom = { kind: l.kind, speaker: l.speaker }, ...rest } = l;
  const same = correctedFrom.kind === kind && correctedFrom.speaker === speaker;
  return { ...rest, kind, speaker, ...(same ? {} : { correctedFrom }) };
}
const correctAll = (b: Breakdown, f: (l: Line) => Line): Breakdown =>
  ({ ...b, approvedAt: undefined, scenes: b.scenes.map(s => ({ ...s, lines: s.lines.map(f) })) });

/** Any correction clears approval. Renaming to an existing name merges the two. */
export function renameCharacter(b: Breakdown, from: string, to: string): Breakdown {
  const name = to.trim().toUpperCase();
  if (!name) throw new Error("Enter a character name.");
  return correctAll(b, l => (l.speaker === from ? correct(l, l.kind, name) : l));
}
export function setLine(b: Breakdown, n: number, kind: Kind, speaker?: string): Breakdown {
  const who = speaker?.trim().toUpperCase() || undefined;
  if (kind === "dialogue" && !who) throw new Error("Dialogue needs a speaker.");
  return correctAll(b, l => (l.n === n ? correct(l, kind, kind === "dialogue" || kind === "direction" ? who : undefined) : l));
}
export function approve(p: Project): Project {
  const b = p.breakdown, latest = p.versions.at(-1);
  if (!b?.scenes.length) throw new Error("There is no breakdown to approve.");
  if (b.versionId !== latest?.id || p.draft !== latest.text) throw new Error("The script changed. Interpret it again first.");
  return { ...p, breakdown: { ...b, approvedAt: now(), previousApprovalAt: undefined } };
}
export function breakdownStatus(p: Project): Status {
  if (p.breakdown?.approvedAt) return "approved";
  if (p.breakdown?.previousApprovalAt) return "needs-review";
  return p.versions.length ? "in-progress" : "not-started";
}
/** Rough estimate: dialogue at wpm, 2 seconds per action line. */
export const seconds = (s: Scene, wpm: number) => Math.round(s.lines.reduce((t, l) =>
  t + (l.kind === "dialogue" ? l.text.split(/\s+/).length * 60 / wpm : l.kind === "action" ? 2 : 0), 0));
