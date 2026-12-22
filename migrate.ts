/** Schema upgrades, backups and imports. Pure functions: no storage, no screen. */
import { emptyProduction, KINDS, uid, type Kind, type Project } from "./core.ts";
import type { CharacterDrawing } from "./drawing.ts";

export interface LibraryEntry { id: string; name: string; notes: string; clothing?: string; hair?: string; colours?: string; distinguishing?: string; performance?: string; imageIds?: string[]; drawing?: CharacterDrawing }
export interface BackupImage { id: string; data: string }
export interface Imported { projects: Project[]; library: LibraryEntry[]; images: BackupImage[]; wpm?: number }

interface OldLine { n: number; kind: Kind; text: string; speaker?: string }

/**
 * Frozen copy of the v0.1 interpreter. It is only used to find your manual corrections
 * in old projects. Do not change it.
 */
export function interpretV1(script: string): OldLine[] {
  const lines: OldLine[] = [];
  let speaker: string | undefined;
  const raw = script.split(/\r?\n/);
  raw.forEach((source, i) => {
    const text = source.trim(), n = i + 1;
    if (!text || /^(INT\.?\/EXT\.|INT\.|EXT\.|SCENE\b)/i.test(text)) { speaker = undefined; return; }
    const add = (l: Omit<OldLine, "n">) => lines.push({ n, ...l });
    const inline = text.match(/^([\p{Lu}][\p{L}\p{N} .'’-]{0,30}):\s+(.+)$/u);
    const cue = text.replace(/\s*\(.*\)$/, "");
    if (/(TO:|^FADE (IN|OUT)[.:]?)$/.test(text)) { speaker = undefined; add({ kind: "transition", text }); }
    else if (speaker) add(/^\(.*\)$/.test(text) ? { kind: "direction", text, speaker } : { kind: "dialogue", text, speaker });
    else if (inline) add({ kind: "dialogue", speaker: inline[1].toUpperCase(), text: inline[2] });
    else if (/\p{Lu}/u.test(cue) && cue === cue.toUpperCase() && cue.length <= 30 && !/[.!?]$/.test(cue) && raw[i + 1]?.trim()) speaker = cue;
    else add({ kind: "action", text });
  });
  return lines;
}

const BAD = "That file is not an AnimForge project or backup.";
const str = (x: unknown): x is string => typeof x === "string";
const obj = (x: any) => !!x && typeof x === "object" && !Array.isArray(x);

function check(p: any): void {
  const ok = obj(p) && (p.schema === 1 || p.schema === 2) && str(p.id ?? "") && str(p.name) && str(p.draft)
    && Array.isArray(p.versions) && p.versions.every((v: any) => str(v?.id) && str(v.text) && str(v.createdAt))
    && (!p.breakdown || (str(p.breakdown.versionId) && Array.isArray(p.breakdown.scenes) && p.breakdown.scenes.every((s: any) =>
      str(s?.heading) && typeof s.n === "number" && Array.isArray(s.lines) && s.lines.every((l: any) =>
        str(l?.text) && typeof l.n === "number" && (KINDS as readonly string[]).includes(l.kind) && (l.speaker === undefined || str(l.speaker))))))
    && (p.schema === 1 || (obj(p.metadata) && [p.characters, p.environments, p.shots, p.notes].every(Array.isArray)));
  if (!ok) throw new Error(BAD);
}

/** Returns a schema 2 copy. The script, versions and corrections are kept exactly. */
export function migrateProject(input: unknown): Project {
  check(input);
  const p = input as any;
  if (p.schema === 2) return p as Project;
  let breakdown: Project["breakdown"];
  if (p.breakdown) {
    const { versionId, scenes, approvedAt } = p.breakdown;
    const version = p.versions.find((v: any) => v.id === versionId);
    const original = new Map(version ? interpretV1(version.text).map(l => [l.n, l]) : []);
    breakdown = {
      versionId,
      // The breakdown structure changed, so an old approval has to be reviewed again.
      ...(approvedAt ? { previousApprovalAt: approvedAt } : {}),
      scenes: scenes.map((s: any) => ({ id: uid(), heading: s.heading, n: s.n, lines: s.lines.map((l: OldLine) => {
        const was = original.get(l.n);
        const changed = was && (was.kind !== l.kind || was.speaker !== l.speaker);
        return { ...l, id: uid(), versionId, origin: "script" as const, ...(changed ? { correctedFrom: { kind: was.kind, speaker: was.speaker } } : {}) };
      }) })),
    };
  }
  return { ...emptyProduction(), schema: 2, id: p.id, name: p.name, updatedAt: p.updatedAt, draft: p.draft, versions: p.versions, ...(breakdown ? { breakdown } : {}) };
}

/** Takes raw stored records, so it also works before the database upgrade. */
export const makeBackup = (projects: unknown[], library: { name: string; notes: string }[], wpm: number, images: BackupImage[] = []) =>
  ({ app: "animforge", kind: "backup", createdAt: new Date().toISOString(), projects, library, wpm, images });

/** Reads a single project (v0.1 or v0.2) or a full backup. New ids, so nothing is overwritten. */
export function parseImport(json: string): Imported {
  let data: any;
  try { data = JSON.parse(json); } catch { throw new Error("That file is not valid JSON."); }
  const backup = data?.app === "animforge" && data.kind === "backup";
  if (backup && !(Array.isArray(data.projects) && Array.isArray(data.library))) throw new Error(BAD);
  const projects = (backup ? data.projects : [data]).map((raw: unknown) => {
    const p = { ...migrateProject(raw), id: uid(), updatedAt: new Date().toISOString() };
    const b = p.breakdown, latest = p.versions.at(-1);
    if (b?.approvedAt && (b.versionId !== latest?.id || p.draft !== latest?.text)) p.breakdown = { ...b, approvedAt: undefined };
    return p;
  });
  const library = (backup ? data.library : []).map((c: any) => {
    if (!str(c?.name) || !str(c.notes)) throw new Error(BAD);
    const extra = Object.fromEntries(["clothing", "hair", "colours", "distinguishing", "performance"].filter(k => str(c[k])).map(k => [k, c[k]]));
    const imageIds = Array.isArray(c.imageIds) && c.imageIds.every(str) ? { imageIds: c.imageIds as string[] } : {};
    const drawing = c.drawing?.version === 1 ? { drawing: c.drawing as CharacterDrawing } : {};
    return { ...extra, ...drawing, ...imageIds, id: uid(), name: c.name, notes: c.notes };
  });
  const images: BackupImage[] = (backup && data.images) || [];
  if (!Array.isArray(images) || !images.every(i => str(i?.id) && str(i.data) && /^data:image\/(png|jpeg|webp|gif);base64,/.test(i.data))) throw new Error(BAD);
  return { projects, library, images, ...(backup && data.wpm >= 60 && data.wpm <= 300 ? { wpm: data.wpm } : {}) };
}
