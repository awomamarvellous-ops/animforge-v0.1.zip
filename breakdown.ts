/** Reads the script for a project while keeping your work, and applies your edits. */
import { correct, nameKey, uid, unapproveStoryboard, type Environment, type Kind, type Line, type Profile, type Project, type Scene, type Breakdown } from "./core.ts";
import { interpret } from "./interpret.ts";

/** Every character: those in profiles and anyone who speaks. */
export const cast = (p: Project): string[] => [...new Set([
  ...p.characters.map(c => nameKey(c.name)),
  ...(p.breakdown?.scenes ?? []).flatMap(s => s.lines.flatMap(l => (l.speaker ? [l.speaker] : []))),
])];

/** Speakers, plus anyone named in the scene's action or camera lines. */
export function sceneCharacters(p: Project, s: Scene): string[] {
  const text = s.lines.filter(l => l.kind === "action" || l.kind === "camera").map(l => l.text.toUpperCase()).join(" ");
  const named = (key: string) => new RegExp(`(^|[^\\p{L}])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u").test(text);
  return cast(p).filter(c => c !== "NARRATOR" && (s.lines.some(l => l.speaker === c) || named(c)));
}

const same = (a: { kind: Kind; speaker?: string }, b: { kind: Kind; speaker?: string }) =>
  a.kind === b.kind && nameKey(a.speaker ?? "") === nameKey(b.speaker ?? "");
const scriptText = (l: Line) => l.scriptText ?? l.text;
const none = () => ({ scenes: [] as string[], lines: [] as string[], characters: [] as string[] });
/** Removes and returns the first match, so repeated lines are paired one to one. */
const take = <T>(list: T[], test: (x: T) => boolean): T | undefined => {
  const i = list.findIndex(test);
  return i < 0 ? undefined : list.splice(i, 1)[0];
};

/** Carries your changes on an old line over to the newly read one. */
function merge(old: Line, read: Line, alias: Map<string, string>): Line {
  let l: Line = { ...read, id: old.id };
  if (old.scriptText !== undefined) l = { ...l, text: old.text, scriptText: read.text, textConflict: old.textConflict };
  if (old.confirmed) { delete l.flag; l.confirmed = true; }
  if (!old.correctedFrom) return l;
  const { flag, ...clean } = l;
  const kept: Line = { ...clean, kind: old.kind, speaker: old.speaker && (alias.get(nameKey(old.speaker)) ?? nameKey(old.speaker)) };
  if (same(kept, read)) return clean;
  // The rules read it as before your correction: simply keep yours.
  return same(old.correctedFrom, read) ? { ...kept, correctedFrom: old.correctedFrom }
    : { ...kept, correctedFrom: old.correctedFrom, conflict: { kind: read.kind, speaker: read.speaker } };
}

/** Reads the latest saved version again. Your work stays; disagreements are shown, not overwritten. */
export function reinterpret(p: Project): Project {
  const version = p.versions.at(-1);
  if (!version) throw new Error("Save the script first.");
  const next = interpret(version);
  const before = p.breakdown?.scenes ?? [];
  const removed = p.breakdown?.removed ?? none();
  const alias = new Map(p.characters.flatMap(c => c.aliases.map(a => [nameKey(a), nameKey(c.name)])));
  const rename = (l: Line): Line => (l.speaker && alias.has(l.speaker) ? { ...l, speaker: alias.get(l.speaker) } : l);

  const pool = before.flatMap(s => s.lines).filter(l => l.origin !== "user");
  const oldScenes = before.filter(s => s.origin !== "user");
  const dropLines = [...removed.lines], dropScenes = [...removed.scenes];
  const unmatched = new Set<string>();
  let scenes: Scene[] = next.breakdown.scenes.flatMap(s => {
    if (take(dropScenes, h => h === s.heading) !== undefined) return [];
    const old = take(oldScenes, o => (o.scriptHeading ?? o.heading) === s.heading);
    const lines = s.lines.map(rename).flatMap(read => {
      if (take(dropLines, t => t === read.text) !== undefined) return [];
      const was = take(pool, o => scriptText(o) === read.text);
      if (was) return [merge(was, read, alias)];
      unmatched.add(read.id);
      return [read];
    });
    if (!old) return [{ ...s, lines }];
    return [{ ...s, id: old.id, lines, userSec: old.userSec, environmentId: old.environmentId,
      ...(old.scriptHeading ? { heading: old.heading, scriptHeading: s.heading } : {}) }];
  });

  // A line you reworded whose script line has since changed: keep yours and show the new one.
  const lost = [...(p.breakdown?.lost ?? [])];
  for (const old of pool) {
    if (old.scriptText === undefined && !old.correctedFrom) continue;
    const home = before.find(s => s.lines.includes(old))!;
    const target = scenes.find(s => s.id === home.id);
    const candidates = old.scriptText === undefined ? [] : (target?.lines ?? []).map((l, i) => ({ l, i })).filter(x => unmatched.has(x.l.id) && x.l.speaker === old.speaker);
    const at = home.lines.indexOf(old);
    const best = candidates.sort((a, b) => Math.abs(a.i - at) - Math.abs(b.i - at))[0];
    if (best) {
      unmatched.delete(best.l.id);
      const { flag, ...fresh } = best.l;
      target!.lines[best.i] = { ...fresh, id: old.id, kind: old.kind, speaker: old.speaker, text: old.text, scriptText: best.l.text, textConflict: true, ...(old.correctedFrom ? { correctedFrom: old.correctedFrom } : {}) };
    } else lost.push({ text: old.text, kind: old.kind, speaker: old.speaker });
  }

  // Put back what you added, after the same neighbour as before.
  for (const s of before) {
    const target = scenes.find(x => x.id === s.id);
    s.lines.forEach((l, i) => {
      if (l.origin !== "user" || s.origin === "user") return;
      if (!target) { lost.push({ text: l.text, kind: l.kind, speaker: l.speaker }); return; }
      const after = i ? target.lines.findIndex(x => x.id === s.lines[i - 1].id) : -1;
      target.lines.splice(i === 0 ? 0 : after < 0 ? target.lines.length : after + 1, 0, rename(l));
    });
  }
  before.forEach((s, i) => {
    if (s.origin !== "user") return;
    const after = i ? scenes.findIndex(x => x.id === before[i - 1].id) : -1;
    scenes.splice(i === 0 ? 0 : after < 0 ? scenes.length : after + 1, 0, { ...s, lines: s.lines.map(rename) });
  });
  if (p.breakdown?.ordered) {
    let rank = -1;
    scenes = scenes.map(s => {
      const i = before.findIndex(o => o.id === s.id);
      rank = i < 0 ? rank + 0.001 : i;
      return { s, rank };
    }).sort((a, b) => a.rank - b.rank).map(x => x.s);
  }

  const matches = (c: Profile, key: string) => nameKey(c.name) === key || c.aliases.some(a => nameKey(a) === key);
  const stillThere = new Set([...next.profiles.map(c => nameKey(c.name)), ...scenes.flatMap(s => s.lines.map(l => l.speaker ?? ""))]);
  // Profiles that came only from an older script, and that you never changed, are dropped.
  const kept = p.characters.filter(c => !c.fromScript || c.aliases.length || stillThere.has(nameKey(c.name)));
  const added = next.profiles.filter(c => !kept.some(k => matches(k, nameKey(c.name))) && !removed.characters.includes(nameKey(c.name)));

  return {
    ...unapproveStoryboard(p),
    metadata: next.metadata,
    characters: [...kept, ...added],
    notes: [...next.notes, ...p.notes.filter(n => n.origin === "user")],
    breakdown: {
      ...next.breakdown, scenes,
      ...(lost.length ? { lost } : {}),
      ...(p.breakdown?.removed ? { removed } : {}),
      ...(p.breakdown?.ordered ? { ordered: true } : {}),
      previousApprovalAt: p.breakdown?.approvedAt ?? p.breakdown?.previousApprovalAt,
    },
  };
}

/** Every change to the breakdown goes through here, so it always cancels approval. */
function change(p: Project, f: (b: Breakdown) => Partial<Breakdown>): Project {
  const b = p.breakdown;
  if (!b) throw new Error("Interpret the script first.");
  return { ...unapproveStoryboard(p), breakdown: { ...b, ...f(b), approvedAt: undefined, previousApprovalAt: b.approvedAt ?? b.previousApprovalAt } };
}
const editLines = (p: Project, f: (l: Line) => Line) => change(p, b => ({ scenes: b.scenes.map(s => ({ ...s, lines: s.lines.map(f) })) }));
const editScene = (p: Project, id: string, f: (s: Scene) => Scene) => change(p, b => ({ scenes: b.scenes.map(s => (s.id === id ? f(s) : s)) }));
const speakerFor = (kind: Kind, speaker?: string) => {
  const who = kind === "narration" ? "NARRATOR" : nameKey(speaker ?? "") || undefined;
  if (kind === "dialogue" && !who) throw new Error("Dialogue needs a speaker.");
  return kind === "dialogue" || kind === "narration" || kind === "direction" ? who : undefined;
};
const required = (value: string, message: string) => {
  if (!value.trim()) throw new Error(message);
  return value.trim();
};

/* Lines. Your script itself is never changed by any of these. */
export function setLine(p: Project, id: string, kind: Kind, speaker?: string): Project {
  const who = speakerFor(kind, speaker);
  return editLines(p, l => {
    if (l.id !== id) return l;
    const { flag, conflict, ...rest } = l;
    return correct(rest, kind, who);
  });
}
export function editText(p: Project, id: string, text: string): Project {
  const value = required(text, "The line cannot be empty. Use Delete to remove it.");
  return editLines(p, l => {
    if (l.id !== id || l.text === value) return l;
    const { flag, textConflict, scriptText: original, ...rest } = l;
    if (l.origin === "user") return { ...rest, text: value };
    const source = original ?? l.text;
    return { ...rest, text: value, ...(value === source ? {} : { scriptText: source }) };
  });
}
export const restoreText = (p: Project, id: string) => editLines(p, l => {
  if (l.id !== id || l.scriptText === undefined) return l;
  const { textConflict, scriptText: original, ...rest } = l;
  return { ...rest, text: original! };
});
/** "This is right": removes a warning, or keeps your version of a disagreement. */
export const confirmLine = (p: Project, id: string) => editLines(p, l => {
  if (l.id !== id) return l;
  const { flag, conflict, textConflict, ...rest } = l;
  return { ...rest, confirmed: true };
});
export const useNewReading = (p: Project, id: string) => editLines(p, l => {
  if (l.id !== id || !l.conflict) return l;
  const { flag, conflict, correctedFrom, ...rest } = l;
  return { ...rest, ...conflict };
});
export function addLine(p: Project, sceneId: string, kind: Kind, text: string, speaker?: string): Project {
  const who = speakerFor(kind, speaker), value = required(text, "Type the line first.");
  return editScene(p, sceneId, s => ({ ...s, lines: [...s.lines, { id: uid(), n: 0, versionId: p.breakdown!.versionId, origin: "user", kind, text: value, ...(who ? { speaker: who } : {}) }] }));
}
export const deleteLine = (p: Project, id: string) => change(p, b => {
  const line = b.scenes.flatMap(s => s.lines).find(l => l.id === id);
  const removed = b.removed ?? none();
  return {
    scenes: b.scenes.map(s => ({ ...s, lines: s.lines.filter(l => l.id !== id) })),
    removed: line && line.origin !== "user" ? { ...removed, lines: [...removed.lines, scriptText(line)] } : removed,
  };
});

/* Scenes */
export function addScene(p: Project, heading: string): Project {
  const value = required(heading, "Enter a scene name.");
  return change(p, b => ({ scenes: [...b.scenes, { id: uid(), heading: value, n: 0, origin: "user", lines: [] }] }));
}
export function renameScene(p: Project, id: string, heading: string): Project {
  const value = required(heading, "Enter a scene name.");
  return editScene(p, id, s => ({ ...s, heading: value, ...(s.origin === "user" ? {} : { scriptHeading: s.scriptHeading ?? s.heading }) }));
}
export const moveScene = (p: Project, id: string, by: -1 | 1) => change(p, b => {
  const scenes = [...b.scenes], i = scenes.findIndex(s => s.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= scenes.length) return {};
  [scenes[i], scenes[j]] = [scenes[j], scenes[i]];
  return { scenes, ordered: true };
});
/** True when the scenes from your script are shown in a different order from the script. */
export function outOfScriptOrder(p: Project): boolean {
  const lines = (p.breakdown?.scenes ?? []).filter(s => s.origin !== "user").map(s => s.n);
  return lines.some((n, i) => i > 0 && n < lines[i - 1]);
}
/** Puts script scenes back in script order. Scenes you added stay after the same neighbour. */
export const restoreScriptOrder = (p: Project) => change(p, b => {
  let at = 0;
  const ranked = b.scenes.map((s, i) => ({ s, i, rank: (at = s.origin === "user" ? at : s.n) }));
  return { ordered: false, scenes: ranked.sort((x, y) => x.rank - y.rank || x.i - y.i).map(x => x.s) };
});
export const deleteScene = (p: Project, id: string) => change(p, b => {
  const scene = b.scenes.find(s => s.id === id);
  const removed = b.removed ?? none();
  return {
    scenes: b.scenes.filter(s => s.id !== id),
    removed: scene && scene.origin !== "user" ? { ...removed, scenes: [...removed.scenes, scene.scriptHeading ?? scene.heading] } : removed,
  };
});
export function setSceneTime(p: Project, sceneId: string, sec?: number): Project {
  if (sec !== undefined && !(sec > 0 && sec <= 3600)) throw new Error("Enter a number of seconds between 1 and 3600.");
  return editScene(p, sceneId, s => ({ ...s, userSec: sec }));
}
/** Brings back every scene, line and character you removed. */
export function restoreRemoved(p: Project): Project {
  if (!p.breakdown) return p;
  const { removed, ...b } = p.breakdown;
  return reinterpret({ ...p, breakdown: b });
}

/* Characters */
export const blankProfile = (name: string): Profile => ({ id: uid(), name, aliases: [], physical: "", clothing: "", hair: "", colours: "", distinguishing: "", performance: "", imageIds: [] });
const find = (p: Project, key: string) => p.characters.find(c => nameKey(c.name) === key);
const withProfile = (p: Project, profile: Profile, old?: Profile): Project =>
  ({ ...p, characters: old ? p.characters.map(c => (c === old ? profile : c)) : [...p.characters, profile] });

export function addCharacter(p: Project, name: string, details: Partial<Profile> = {}): Project {
  const value = required(name, "Enter a character name."), key = nameKey(value);
  if (cast(p).includes(key)) throw new Error(`${value} is already in this project.`);
  const next = withProfile(p, { ...blankProfile(value), ...details });
  const b = next.breakdown;
  if (!b) return next;
  const removed = b.removed && { ...b.removed, characters: b.removed.characters.filter(k => k !== key) };
  return change(next, () => (removed ? { removed } : {}));
}
/** Describing a character does not cancel approval: it changes nothing in the breakdown. */
export function updateProfile(p: Project, key: string, patch: Partial<Profile>): Project {
  const old = find(p, key);
  return unapproveStoryboard(withProfile(p, { ...(old ?? blankProfile(key)), ...patch, fromScript: false }, old));
}
export function removeCharacter(p: Project, key: string): Project {
  if (p.breakdown?.scenes.some(s => s.lines.some(l => l.speaker === key)))
    throw new Error("This character still has lines. Use Rename to merge them into another character, or delete those lines first.");
  const next = { ...p, characters: p.characters.filter(c => nameKey(c.name) !== key) };
  if (!next.breakdown) return next;
  const removed = next.breakdown.removed ?? none();
  return change(next, () => ({ removed: { ...removed, characters: [...removed.characters, key] } }));
}
/** Renaming to an existing name merges the two. The old name is remembered for next time. */
export function renameCharacter(p: Project, from: string, to: string): Project {
  const a = nameKey(from), b = nameKey(to);
  if (!b) throw new Error("Enter a character name.");
  if (a === b) return p;
  const source = find(p, a), target = find(p, b);
  const merged: Profile = { ...(target ?? source ?? blankProfile(to.trim())), name: target?.name ?? to.trim(), fromScript: false };
  merged.aliases = [...new Set([...(target?.aliases ?? []), ...(source?.aliases ?? []), a])].filter(x => x !== b);
  merged.physical ||= source?.physical ?? "";
  merged.drawing ??= source?.drawing;
  const edited = editLines(p, l => (l.speaker === a ? correct(l, l.kind, b) : l));
  const shots = source && source.id !== merged.id
    ? edited.shots.map(x => ({ ...x, characterIds: [...new Set(x.characterIds.map(id => (id === source.id ? merged.id : id)))],
      ...(x.composition ? { composition: { ...x.composition, layers: x.composition.layers.map(l => (l.ref === source.id ? { ...l, ref: merged.id } : l)) } } : {}) })) : edited.shots;
  return { ...edited, shots, characters: [...p.characters.filter(c => c !== source && c !== target), merged] };
}

/* Places */
export function addEnvironment(p: Project, name: string, sceneId?: string): Project {
  const value = required(name, "Enter a name for the place.");
  // Only what the heading actually says is filled in.
  const heading = p.breakdown?.scenes.find(s => s.id === sceneId)?.heading ?? "";
  const setting = /^INT\.?\s*\/\s*EXT/i.test(heading) ? undefined : /^INT\./i.test(heading) ? "interior" as const : /^EXT\./i.test(heading) ? "exterior" as const : undefined;
  const timeOfDay = heading.match(/[-–—]\s*(DAY|NIGHT|MORNING|EVENING|DAWN|DUSK|AFTERNOON)\s*$/i)?.[1] ?? "";
  const env: Environment = { id: uid(), name: value, description: "", setting, timeOfDay, weather: "", lighting: "", elements: "", imageIds: [] };
  const next = { ...p, environments: [...p.environments, env] };
  return sceneId ? editScene(next, sceneId, s => ({ ...s, environmentId: env.id })) : next;
}
export const updateEnvironment = (p: Project, id: string, patch: Partial<Environment>): Project =>
  unapproveStoryboard({ ...p, environments: p.environments.map(e => (e.id === id ? { ...e, ...patch } : e)) });
export const setSceneEnvironment = (p: Project, sceneId: string, environmentId?: string) => editScene(p, sceneId, s => ({ ...s, environmentId }));
export function deleteEnvironment(p: Project, id: string): Project {
  const next = { ...p, environments: p.environments.filter(e => e.id !== id) };
  return next.breakdown?.scenes.some(s => s.environmentId === id)
    ? change(next, b => ({ scenes: b.scenes.map(s => (s.environmentId === id ? { ...s, environmentId: undefined } : s)) })) : next;
}

/* Your own production notes */
export function addNote(p: Project, text: string): Project {
  return { ...p, notes: [...p.notes, { id: uid(), text: required(text, "Type the note first."), origin: "user" }] };
}
export const deleteNote = (p: Project, id: string): Project => ({ ...p, notes: p.notes.filter(n => n.id !== id || n.origin !== "user") });
