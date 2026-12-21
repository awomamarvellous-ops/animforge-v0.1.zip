export type Kind = "action" | "dialogue" | "direction" | "transition";
export interface Line { n: number; kind: Kind; text: string; speaker?: string }
export interface Scene { heading: string; n: number; lines: Line[] }
export interface Breakdown { versionId: string; scenes: Scene[]; approvedAt?: string }
export interface Version { id: string; createdAt: string; text: string }
export interface Project { schema: 1; id: string; name: string; updatedAt: string; draft: string; versions: Version[]; breakdown?: Breakdown }

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
export const createProject = (name: string): Project => {
  if (!name.trim()) throw new Error("Enter a project name.");
  return { schema: 1, id: uid(), name: name.trim(), updatedAt: now(), draft: "", versions: [] };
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
  raw.forEach((source, i) => {
    const text = source.trim(), n = i + 1;
    if (!text) { speaker = undefined; return; }
    if (HEADING.test(text)) { scenes.push({ heading: text, n, lines: [] }); speaker = undefined; return; }
    if (!scenes.length) scenes.push({ heading: "Opening (no heading)", n, lines: [] });
    const add = (l: Omit<Line, "n">) => scenes.at(-1)!.lines.push({ n, ...l });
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

/** Any correction clears approval. Renaming to an existing name merges the two. */
export function renameCharacter(b: Breakdown, from: string, to: string): Breakdown {
  const name = to.trim().toUpperCase();
  if (!name) throw new Error("Enter a character name.");
  return { versionId: b.versionId, scenes: b.scenes.map(s => ({ ...s, lines: s.lines.map(l => l.speaker === from ? { ...l, speaker: name } : l) })) };
}
export function setLine(b: Breakdown, n: number, kind: Kind, speaker?: string): Breakdown {
  const who = speaker?.trim().toUpperCase() || undefined;
  if (kind === "dialogue" && !who) throw new Error("Dialogue needs a speaker.");
  return { versionId: b.versionId, scenes: b.scenes.map(s => ({ ...s, lines: s.lines.map(l => l.n === n ? { n, text: l.text, kind, speaker: kind === "dialogue" || kind === "direction" ? who : undefined } : l) })) };
}
export function approve(p: Project): Project {
  const b = p.breakdown, latest = p.versions.at(-1);
  if (!b?.scenes.length) throw new Error("There is no breakdown to approve.");
  if (b.versionId !== latest?.id || p.draft !== latest.text) throw new Error("The script changed. Interpret it again first.");
  return { ...p, breakdown: { ...b, approvedAt: now() } };
}
/** Rough estimate: dialogue at wpm, 2 seconds per action line. */
export const seconds = (s: Scene, wpm: number) => Math.round(s.lines.reduce((t, l) =>
  t + (l.kind === "dialogue" ? l.text.split(/\s+/).length * 60 / wpm : l.kind === "action" ? 2 : 0), 0));

export function parseImport(json: string): Project {
  let p: any;
  try { p = JSON.parse(json); } catch { throw new Error("That file is not valid JSON."); }
  const str = (x: unknown) => typeof x === "string";
  const ok = p?.schema === 1 && str(p.name) && str(p.draft) && Array.isArray(p.versions)
    && p.versions.every((v: any) => str(v?.id) && str(v.text) && str(v.createdAt))
    && (!p.breakdown || (Array.isArray(p.breakdown.scenes) && p.breakdown.scenes.every((s: any) =>
      str(s?.heading) && Array.isArray(s.lines) && s.lines.every((l: any) => str(l?.text) && str(l.kind)))));
  if (!ok) throw new Error("That file is not an AnimForge project.");
  return { ...p, id: uid(), updatedAt: now() }; // new id, so nothing is overwritten
}
