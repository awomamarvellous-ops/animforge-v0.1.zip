export const KINDS = ["action", "dialogue", "narration", "direction", "camera", "sound", "music", "onscreen", "pause", "transition", "note"] as const;
export type Kind = (typeof KINDS)[number];
/** "script": copied from your script. "user": added by you. */
export type Origin = "script" | "user";
export type TimingSource = "script" | "estimated" | "user";
export type Status = "not-started" | "in-progress" | "needs-review" | "approved";

/** n is the source line number in the script version named by versionId. */
export interface Line { id: string; n: number; versionId: string; origin: Origin; kind: Kind; text: string; speaker?: string; correctedFrom?: { kind: Kind; speaker?: string }; flag?: string; confirmed?: boolean; conflict?: { kind: Kind; speaker?: string }; scriptText?: string; textConflict?: boolean }
export interface Scene { id: string; heading: string; n: number; lines: Line[]; start?: number; end?: number; scriptSec?: number; userSec?: number; origin?: Origin; scriptHeading?: string; environmentId?: string }
export interface Breakdown { versionId: string; scenes: Scene[]; approvedAt?: string; previousApprovalAt?: string; rules?: 2; ordered?: boolean; removed?: { scenes: string[]; lines: string[]; characters: string[] }; lost?: { text: string; kind: Kind; speaker?: string }[] }
export interface Version { id: string; createdAt: string; text: string }

/* The types below are stored now and get screens in later stages. */
export interface Profile { id: string; name: string; aliases: string[]; physical: string; clothing: string; hair: string; colours: string; distinguishing: string; performance: string; imageIds: string[]; fromScript?: boolean; drawing?: CharacterDrawing }
export interface Environment { id: string; name: string; description: string; setting?: "interior" | "exterior"; timeOfDay: string; weather: string; lighting: string; elements: string; imageIds: string[]; drawing?: EnvironmentDrawing }
export interface Shot {
  id: string; sceneId: string; origin: "rules" | "user"; status: Status; title: string; description: string;
  characterIds: string[]; environmentId?: string; actions: string; expressions: string; gestures: string;
  framing: string; angle: string; movement: string; durationSec: number; timing: TimingSource;
  lineIds: string[]; sound: string; continuity: string; imageIds: string[]; edited?: string[]; composition?: Composition; soundIds?: string[]; shotType?: "establishing" | "action" | "camera" | "dialogue" | "title"; key?: string;
}
export interface Note { id: string; text: string; origin: Origin; n?: number; versionId?: string }

export interface Project {
  schema: 2; id: string; name: string; updatedAt: string; draft: string; versions: Version[]; breakdown?: Breakdown;
  metadata: Record<string, string>; characters: Profile[]; environments: Environment[]; shots: Shot[];
  notes: Note[]; storyboardApprovedAt?: string; previousStoryboardApprovalAt?: string;
}

import type { CharacterDrawing, Composition, EnvironmentDrawing } from "./drawing.ts";

const now = () => new Date().toISOString();
export const uid = () => crypto.randomUUID();
/** One identity per character, whatever the capitals or punctuation. */
export const nameKey = (s: string) => s.normalize("NFKC").replace(/\([^)]*\)/g, "").replace(/[.:,;!?^@"“”]+/g, "").replace(/\s+/g, " ").trim().toUpperCase();
/** A change to anything the storyboard shows cancels its approval. */
export const unapproveStoryboard = (p: Project): Project => (p.storyboardApprovedAt
  ? { ...p, storyboardApprovedAt: undefined, previousStoryboardApprovalAt: p.storyboardApprovedAt } : p);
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

/** Applies a correction and remembers what the line was before the first one. */
export function correct(l: Line, kind: Kind, speaker?: string): Line {
  if (l.kind === kind && l.speaker === speaker) return l;
  const { correctedFrom = { kind: l.kind, speaker: l.speaker }, ...rest } = l;
  const same = correctedFrom.kind === kind && correctedFrom.speaker === speaker;
  return { ...rest, kind, speaker, ...(same ? {} : { correctedFrom }) };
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
