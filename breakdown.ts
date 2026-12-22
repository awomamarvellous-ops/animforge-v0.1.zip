/** Runs the interpreter for a project, keeps your corrections, and applies edits to the breakdown. */
import { nameKey, type Kind, type Line, type Profile, type Project, correct } from "./core.ts";
import { interpret } from "./interpret.ts";

/** Every character: those in profiles and anyone who speaks. */
export const cast = (p: Project): string[] => [...new Set([
  ...p.characters.map(c => nameKey(c.name)),
  ...(p.breakdown?.scenes ?? []).flatMap(s => s.lines.flatMap(l => (l.speaker ? [l.speaker] : []))),
])];

const same = (a: { kind: Kind; speaker?: string }, b: { kind: Kind; speaker?: string }) =>
  a.kind === b.kind && nameKey(a.speaker ?? "") === nameKey(b.speaker ?? "");

/** Reads the latest saved version again. Your corrections stay; disagreements are shown, not overwritten. */
export function reinterpret(p: Project): Project {
  const version = p.versions.at(-1);
  if (!version) throw new Error("Save the script first.");
  const next = interpret(version);
  const alias = new Map(p.characters.flatMap(c => c.aliases.map(a => [nameKey(a), nameKey(c.name)])));
  const rename = (l: Line): Line => (l.speaker && alias.has(l.speaker) ? { ...l, speaker: alias.get(l.speaker) } : l);

  const mine = (p.breakdown?.scenes ?? []).flatMap(s => s.lines).filter(l => l.correctedFrom || l.confirmed);
  const scenes = next.breakdown.scenes.map(s => ({
    ...s,
    userSec: p.breakdown?.scenes.find(o => o.heading === s.heading)?.userSec,
    lines: s.lines.map(raw => {
      const l = rename(raw);
      const at = mine.findIndex(o => o.text === l.text);
      if (at < 0) return l;
      const [old] = mine.splice(at, 1);
      const { flag, ...clean } = l;
      if (!old.correctedFrom) return { ...clean, confirmed: true };
      const kept: Line = { ...clean, kind: old.kind, speaker: old.speaker && (alias.get(nameKey(old.speaker)) ?? nameKey(old.speaker)), confirmed: old.confirmed };
      if (same(kept, l)) return { ...clean, confirmed: old.confirmed };
      // The rules read it as before your correction: simply keep yours.
      return same(old.correctedFrom, l) ? { ...kept, correctedFrom: old.correctedFrom }
        : { ...kept, correctedFrom: old.correctedFrom, conflict: { kind: l.kind, speaker: l.speaker } };
    }),
  }));

  const lost = [...(p.breakdown?.lost ?? []), ...mine.filter(l => l.correctedFrom).map(l => ({ text: l.text, kind: l.kind, speaker: l.speaker }))];
  const matches = (c: Profile, key: string) => nameKey(c.name) === key || c.aliases.some(a => nameKey(a) === key);
  const stillThere = new Set([...next.profiles.map(c => nameKey(c.name)), ...scenes.flatMap(s => s.lines.map(l => l.speaker ?? ""))]);
  // Profiles that came only from an older script, and that you never renamed, are dropped.
  const kept = p.characters.filter(c => !c.fromScript || c.aliases.length || stillThere.has(nameKey(c.name)));
  const added = next.profiles.filter(c => !kept.some(k => matches(k, nameKey(c.name))));

  return {
    ...p,
    metadata: next.metadata,
    characters: [...kept, ...added],
    notes: [...next.notes, ...p.notes.filter(n => n.origin === "user")],
    breakdown: { ...next.breakdown, scenes, ...(lost.length ? { lost } : {}), previousApprovalAt: p.breakdown?.approvedAt ?? p.breakdown?.previousApprovalAt },
  };
}

const editLines = (p: Project, f: (l: Line) => Line): Project => ({
  ...p,
  breakdown: p.breakdown && { ...p.breakdown, approvedAt: undefined, scenes: p.breakdown.scenes.map(s => ({ ...s, lines: s.lines.map(f) })) },
});

/** Renaming to an existing name merges the two. The old name is remembered for next time. */
export function renameCharacter(p: Project, from: string, to: string): Project {
  const a = nameKey(from), b = nameKey(to);
  if (!b) throw new Error("Enter a character name.");
  if (a === b) return p;
  const source = p.characters.find(c => nameKey(c.name) === a), target = p.characters.find(c => nameKey(c.name) === b);
  const merged: Profile = {
    ...(target ?? source ?? { id: crypto.randomUUID(), physical: "", clothing: "", hair: "", colours: "", distinguishing: "", performance: "", imageIds: [], aliases: [] }),
    name: target?.name ?? to.trim(),
    fromScript: false,
  };
  merged.aliases = [...new Set([...(target?.aliases ?? []), ...(source?.aliases ?? []), a])].filter(x => x !== b);
  merged.physical ||= source?.physical ?? "";
  const edited = editLines(p, l => (l.speaker === from || l.speaker === a ? correct(l, l.kind, b) : l));
  return { ...edited, characters: [...p.characters.filter(c => c !== source && c !== target), merged] };
}

export function setLine(p: Project, id: string, kind: Kind, speaker?: string): Project {
  const who = kind === "narration" ? "NARRATOR" : nameKey(speaker ?? "") || undefined;
  if (kind === "dialogue" && !who) throw new Error("Dialogue needs a speaker.");
  const spoken = kind === "dialogue" || kind === "narration" || kind === "direction";
  return editLines(p, l => {
    if (l.id !== id) return l;
    const { flag, conflict, ...rest } = l;
    return correct(rest, kind, spoken ? who : undefined);
  });
}
/** "This is right": removes a warning, or keeps your version of a disagreement. */
export const confirmLine = (p: Project, id: string) => editLines(p, l => {
  if (l.id !== id) return l;
  const { flag, conflict, ...rest } = l;
  return { ...rest, confirmed: true };
});
export const useNewReading = (p: Project, id: string) => editLines(p, l => {
  if (l.id !== id || !l.conflict) return l;
  const { flag, conflict, correctedFrom, ...rest } = l;
  return { ...rest, ...conflict };
});
export const setSceneTime = (p: Project, sceneId: string, sec?: number): Project => {
  if (sec !== undefined && !(sec > 0 && sec <= 3600)) throw new Error("Enter a number of seconds between 1 and 3600.");
  return { ...p, breakdown: p.breakdown && { ...p.breakdown, approvedAt: undefined, scenes: p.breakdown.scenes.map(s => (s.id === sceneId ? { ...s, userSec: sec } : s)) } };
};
