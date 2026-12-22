/** Draft shots by fixed rules (no AI), and your edits to them. Text comes from the breakdown. */
import { nameKey, uid, unapproveStoryboard, type Line, type Project, type Scene, type Shot, type Status } from "./core.ts";
import { blankProfile, sceneCharacters } from "./breakdown.ts";
import { sceneTime, words } from "./timing.ts";

export const FRAMINGS = ["extreme wide", "wide", "full-body", "medium", "medium close-up", "close-up", "extreme close-up", "over-the-shoulder", "two-shot", "point-of-view", "establishing"] as const;
export const ANGLES = ["eye-level", "high", "low", "bird's-eye", "worm's-eye", "Dutch"] as const;
export const MOVEMENTS = ["static", "pan", "tilt", "zoom in", "zoom out", "tracking", "dolly in", "dolly out"] as const;

const FRAMING_WORDS = /extreme[- ]wide|extreme close[- ]?up|medium close[- ]?up|close[- ]?up|full[- ]body|over[- ]the[- ]shoulder|two[- ]shot|point[- ]of[- ]view|\bPOV\b|establishing|\bwide\b(?= shot| angle|$)|\bmedium\b/gi;
const framingName = (word: string) => {
  const w = word.toLowerCase().replace(/\s+/g, " ").replace(/close[ -]?up/, "close-up").replace(/(extreme|full|over|the|two|point|of)-(?=wide|body|the|shoulder|shot|of|view)/g, "$1-");
  if (w === "pov" || /point.of.view/.test(w)) return "point-of-view";
  if (/over.the.shoulder/.test(w)) return "over-the-shoulder";
  if (/two.shot/.test(w)) return "two-shot";
  if (/full.body/.test(w)) return "full-body";
  return w.replace("extreme-", "extreme ");
};
export function movementIn(text: string): (typeof MOVEMENTS)[number] {
  const t = text.toLowerCase();
  if (/zooms? in|zooming in/.test(t)) return "zoom in";
  if (/zooms? out|zooming out/.test(t)) return "zoom out";
  if (/pull(s|ing)?[- ](back|out)|dolly out|moves? away/.test(t)) return "dolly out";
  if (/push(es|ing)?[- ]in|dolly in|mov(es?|ing) (slowly )?(towards?|closer|in)\b/.test(t)) return "dolly in";
  if (/track|\bfollow(s|ing)?\b(?! by)/.test(t)) return "tracking";
  if (/\bpan(s|ning)?\b/.test(t)) return "pan";
  if (/\btilt/.test(t)) return "tilt";
  return "static";
}
export function angleIn(text: string): (typeof ANGLES)[number] {
  const t = text.toLowerCase();
  if (/bird.?s[- ]eye/.test(t)) return "bird's-eye";
  if (/worm.?s[- ]eye/.test(t)) return "worm's-eye";
  if (/dutch/.test(t)) return "Dutch";
  if (/low[- ]angle/.test(t)) return "low";
  if (/high[- ]angle/.test(t)) return "high";
  return "eye-level";
}

/** One camera instruction can describe several framings: one planned shot for each. */
export function readCamera(text: string) {
  const movement = movementIn(text), angle = angleIn(text);
  const found = text.split(/\bfollowed by\b|\bthen(?: cut)?(?: to)?\b/i).flatMap(part => {
    const framings = [...part.matchAll(FRAMING_WORDS)].map(m => framingName(m[0]));
    const fallback = /both (characters|of them)/i.test(part) ? "two-shot" : movementIn(part) === "tracking" ? "full-body" : "medium";
    return (framings.length ? framings : [fallback]).map(framing => ({ framing, part: part.trim().replace(/[,;]$/, ""), movement: framings.length > 1 ? movement : movementIn(part), angle }));
  });
  return found;
}

const EXPRESSION = /\b(smil|sad|tired|surpris|cry|cries|tear|watery|hesitat|happ|worried|angry|afraid|hungry|frown|laugh)/i;
const GESTURE = /\b(sits?|stands?|walks?|places?|holds?|breaks?|offers?|hands?|counts?|approach|accepts?|kneels?|points?|waves?|leans?|turns?|stops?)\b/i;
const sentences = (text: string, test: RegExp) => (text.match(/[^.!?]+[.!?]*/g) ?? []).filter(s => test.test(s)).join("").trim();
const half = (n: number) => Math.max(0.5, Math.round(n * 2) / 2);
const list = (names: string[]) => (names.length > 2 ? "group" : names.join(" and "));
const speaks = (l: Line) => l.kind === "dialogue" || l.kind === "narration";

interface Draft { type: NonNullable<Shot["shotType"]>; actions: string; framing: string; movement: string; angle: string; lines: Line[]; keys: string[]; description: string; extra: number; speech: number; continuity: string[]; expressions: string[] }

/** Is this character named here? "Elderly" also means a character called "old …". */
export function mentions(text: string, key: string): boolean {
  const pattern = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/^OLD /, "(?:OLD|ELDERLY) ");
  return new RegExp(`(^|[^\\p{L}])${pattern}($|[^\\p{L}])`, "iu").test(text);
}
/** Who a sentence is about: its opening words, or "he/she" carrying on. */
function subjectOf(sentence: string, present: string[], previous: string): string {
  if (/^(?:(?:then|finally|after[^,]{0,40}),?\s+)?(he|she|his|her)\b/i.test(sentence)) return previous;
  if (/^they\b/i.test(sentence)) return "they";
  const opening = sentence.split(/\s+/).slice(0, 6).join(" ");
  return present.find(k => mentions(opening, k)) ?? "scene";
}

function draftScene(p: Project, scene: Scene, wpm: number): Draft[] {
  const present = sceneCharacters(p, scene);
  const namedIn = (text: string) => present.filter(k => mentions(text, k));
  const drafts: Draft[] = [];
  let voice: Line[] = [], acting: string[] = [], action: Draft | undefined, subject = "scene", recent: string[] = [];
  const make = (d: Partial<Draft>): Draft => {
    const made: Draft = { type: "action", actions: "", framing: "wide", movement: "static", angle: "eye-level", lines: [], keys: [], description: "", extra: 2, speech: 0, continuity: [], expressions: [], ...d };
    drafts.push(made);
    return made;
  };
  const say = (d: Draft, lines: Line[]) => { d.lines.push(...lines); d.speech += lines.reduce((t, l) => t + words(l.text) * 60 / wpm, 0); };
  /** Narration is a voice over the next picture. */
  const voiceOver = (d: Draft) => { if (voice.length) { say(d, voice); voice = []; } };
  const frame = (d: Draft) => {
    d.framing = !drafts.indexOf(d) ? "establishing" : /\b(eyes|tears|watery)\b/i.test(d.actions) && d.keys.length < 2 ? "close-up" : d.keys.length > 1 ? "two-shot" : d.keys.length ? "medium" : "wide";
    if (!drafts.indexOf(d)) d.type = "establishing";
  };

  for (const l of scene.lines) {
    if (l.kind === "action") {
      // A new shot starts when the sentence moves to someone or something else.
      for (const sentence of (l.text.match(/[^.!?]+[.!?]*["”]?/g) ?? [l.text]).map(x => x.trim()).filter(Boolean)) {
        const about = subjectOf(sentence, present, subject);
        const named = about === "they" ? [...new Set([...recent, ...namedIn(sentence)])] : namedIn(sentence);
        if (action && about === subject) {
          if (!action.lines.includes(l)) { action.lines.push(l); action.extra += 1; }
          action.description += " " + sentence;
        } else action = make({ lines: [l], description: sentence, extra: 2 });
        subject = about;
        action.actions = action.description;
        const carried = about !== "scene" && about !== "they" && present.includes(about) ? [about] : [];
        action.keys = [...new Set([...action.keys, ...carried, ...named])];
        if (action.keys.length) recent = action.keys.slice(-2);
        frame(action);
        if (/camera/i.test(sentence)) action.movement = movementIn(sentence);
        voiceOver(action);
      }
      continue;
    }
    if (l.kind === "direction") { acting.push(l.text); continue; }
    if (l.kind === "narration") { voice.push(l); continue; }
    if (l.kind === "camera") {
      action = undefined; subject = "scene";
      const plan = readCamera(l.text);
      const made = plan.map(c => {
        const named = namedIn(c.part);
        const keys = named.length ? named : /both (characters|of them)/i.test(c.part) ? present.slice(0, 2) : /\bof (the|a|an)\b/i.test(c.part) ? [] : namedIn(l.text);
        const d = make({ type: "camera", framing: c.framing, movement: c.movement, angle: c.angle, lines: [l], keys, description: c.part });
        voiceOver(d);
        return d;
      });
      if (made.length > 1) made.forEach((d, i) => d.continuity.push(`Camera instruction, part ${i + 1} of ${made.length}: ${made.map(x => x.framing).join(" → ")}.`));
      continue;
    }
    if (l.kind === "dialogue") {
      action = undefined; subject = "scene";
      voiceOver(drafts.at(-1) ?? make({}));
      say(make({ type: "dialogue", framing: "medium close-up", keys: [l.speaker!], extra: 0, expressions: acting }), [l]);
      recent = [...new Set([...recent, l.speaker!])].slice(-2);
      acting = [];
      continue;
    }
    if (l.kind === "onscreen") { action = undefined; const d = make({ type: "title", lines: [l] }); voiceOver(d); continue; }
    if (l.kind === "pause") {
      // A pause ends the narrator's sentence, so it stays with the picture already on screen if that one is silent.
      const last = drafts.at(-1);
      const quiet = voice.length ? (last && !last.speech ? last : make({})) : last;
      if (quiet) { voiceOver(quiet); quiet.extra += 1; quiet.lines.push(l); }
      action = undefined;
      continue;
    }
    if (l.kind === "transition") {
      action = undefined;
      if (/^the end\b/i.test(l.text)) make({ type: "title", lines: [l], extra: 1 });
      else drafts.at(-1)?.lines.push(l);
      continue;
    }
    if (l.kind === "note") drafts.at(-1)?.continuity.push(l.text);
  }
  if (voice.length) voiceOver(drafts.at(-1) ?? make({}));
  return drafts;
}

/** Shares the scene's time between its shots. Speech is never squeezed to fit. */
function durations(drafts: Draft[], scene: Scene, wpm: number): number[] {
  const need = drafts.map(d => d.speech + d.extra);
  const time = sceneTime(scene, wpm);
  if (time.source === "estimated") return need.map(half);
  const speech = drafts.reduce((t, d) => t + d.speech, 0), extra = drafts.reduce((t, d) => t + d.extra, 0);
  const spare = time.sec - speech;
  const out = drafts.map(d => half(d.speech + (extra && spare > 0 ? d.extra * spare / extra : d.speech ? 0 : 0.5)));
  // Rounding goes to a shot that has room for it, so the scene adds up exactly.
  const gap = time.sec - out.reduce((a, b) => a + b, 0);
  const room = out.findIndex((v, i) => v + gap >= Math.max(0.5, drafts[i].speech));
  if (spare > 0 && room >= 0) out[room] += gap;
  return out;
}

/** Drafts shots from the approved breakdown. Shots you added, changed or gave a picture are kept. */
export function generateStoryboard(p: Project, wpm: number): Project {
  const b = p.breakdown;
  if (!b?.approvedAt) throw new Error("Approve the breakdown first.");
  let characters = p.characters;
  const profileId = (key: string) => {
    let c = characters.find(x => nameKey(x.name) === key);
    if (!c) characters = [...characters, (c = { ...blankProfile(key), fromScript: false })];
    return c.id;
  };
  const kept = p.shots.filter(s => s.origin === "user" || s.edited?.length || s.imageIds.length);
  const mineRules = kept.filter(s => s.origin === "rules");
  const covered = new Set(mineRules.flatMap(s => (s.key ? [s.key] : s.lineIds)));
  const shots = b.scenes.flatMap(scene => {
    const drafts = draftScene(p, scene, wpm), seconds = durations(drafts, scene, wpm);
    const order = (s: Shot) => { const i = scene.lines.findIndex(l => s.lineIds.includes(l.id)); return i < 0 ? Infinity : i; };
    const seen = new Map<string, number>();
    const soundIds = scene.lines.filter(l => l.kind === "sound" || l.kind === "music").map(l => l.id);
    const fresh = drafts.flatMap((d, i): Shot[] => {
      const lineIds = d.lines.map(l => l.id), base = lineIds.join("+") || scene.id;
      const part = seen.get(base) ?? 0;
      seen.set(base, part + 1);
      const key = `${base}#${part}`;
      if (covered.has(key) || (lineIds.length && lineIds.every(id => covered.has(id)))) return [];
      const characterIds = d.keys.filter(k => k !== "NARRATOR").map(profileId);
      const names = characterIds.map(id => characters.find(c => c.id === id)!.name);
      const label = d.lines.some(l => l.kind === "onscreen") ? "On-screen text" : /^the end/i.test(d.lines[0]?.text ?? "") ? "End card" : `${d.framing[0].toUpperCase()}${d.framing.slice(1)}${names.length ? `: ${list(names)}` : ""}`;
      return [{
        id: uid(), sceneId: scene.id, origin: "rules", status: "needs-review", key, shotType: d.type,
        title: label, description: d.description, characterIds, environmentId: scene.environmentId, actions: d.actions,
        expressions: [...d.expressions, sentences(d.actions, EXPRESSION)].filter(Boolean).join(" "),
        gestures: sentences(d.actions, GESTURE),
        framing: d.framing, angle: d.angle, movement: d.movement, durationSec: seconds[i], timing: "estimated",
        lineIds, soundIds, sound: "", continuity: d.continuity.join(" "), imageIds: [],
      }];
    });
    const mine = kept.filter(s => s.sceneId === scene.id);
    return [...fresh, ...mine].sort((a, c) => order(a) - order(c));
  });
  const orphans = kept.filter(s => !b.scenes.some(x => x.id === s.sceneId));
  return unapproveStoryboard({ ...p, characters, shots: [...shots, ...orphans] });
}

/** Spoken lines of a shot, read live from the breakdown so they never go out of date. */
export const speechOf = (p: Project, s: Shot): Line[] =>
  (p.breakdown?.scenes.flatMap(x => x.lines) ?? []).filter(l => s.lineIds.includes(l.id) && speaks(l));

/* Your edits. Each one cancels storyboard approval. */
const withShots = (p: Project, shots: Shot[]) => unapproveStoryboard({ ...p, shots });
export function editShot(p: Project, id: string, patch: Partial<Shot>): Project {
  if (patch.durationSec !== undefined && !(patch.durationSec > 0 && patch.durationSec <= 3600)) throw new Error("Enter a length between 0.5 and 3600 seconds.");
  if (patch.title !== undefined && !patch.title.trim()) throw new Error("Enter a title for the shot.");
  return withShots(p, p.shots.map(s => (s.id !== id ? s : {
    ...s, ...patch, edited: [...new Set([...(s.edited ?? []), ...Object.keys(patch)])],
    ...(patch.durationSec !== undefined ? { timing: "user" as const } : {}),
  })));
}
export function addShot(p: Project, sceneId: string): Project {
  const scene = p.breakdown?.scenes.find(s => s.id === sceneId);
  return withShots(p, [...p.shots, {
    id: uid(), sceneId, origin: "user", status: "not-started" as Status, title: "New shot", description: "", characterIds: [], environmentId: scene?.environmentId,
    actions: "", expressions: "", gestures: "", framing: "wide", angle: "eye-level", movement: "static", durationSec: 3, timing: "user", lineIds: [], sound: "", continuity: "", imageIds: [],
  }]);
}
export const deleteShot = (p: Project, id: string) => withShots(p, p.shots.filter(s => s.id !== id));
export function duplicateShot(p: Project, id: string): Project {
  const i = p.shots.findIndex(s => s.id === id);
  if (i < 0) return p;
  const copy: Shot = { ...p.shots[i], id: uid(), origin: "user", title: `${p.shots[i].title} (copy)` };
  delete copy.key;
  return withShots(p, [...p.shots.slice(0, i + 1), copy, ...p.shots.slice(i + 1)]);
}
export function moveShot(p: Project, id: string, by: -1 | 1): Project {
  const shot = p.shots.find(s => s.id === id);
  if (!shot) return p;
  const inScene = p.shots.filter(s => s.sceneId === shot.sceneId);
  const other = inScene[inScene.indexOf(shot) + by];
  if (!other) return p;
  return withShots(p, p.shots.map(s => (s === shot ? { ...other, edited: other.edited ?? ["order"] } : s === other ? { ...shot, edited: shot.edited ?? ["order"] } : s)));
}
export const moveShotToScene = (p: Project, id: string, sceneId: string) => {
  const shot = p.shots.find(s => s.id === id);
  return shot ? withShots(p, [...p.shots.filter(s => s !== shot), { ...shot, sceneId, edited: [...new Set([...(shot.edited ?? []), "scene"])] }]) : p;
};

export function approveStoryboard(p: Project): Project {
  if (!p.breakdown?.approvedAt) throw new Error("Approve the breakdown first.");
  if (!p.shots.length) throw new Error("There are no shots to approve.");
  const empty = p.breakdown.scenes.findIndex(s => !p.shots.some(x => x.sceneId === s.id));
  if (empty >= 0) throw new Error(`Scene ${empty + 1} has no shots yet.`);
  return { ...p, storyboardApprovedAt: new Date().toISOString(), previousStoryboardApprovalAt: undefined };
}
export const storyboardStatus = (p: Project): Status =>
  p.storyboardApprovedAt ? "approved" : p.previousStoryboardApprovalAt ? "needs-review" : p.shots.length ? "in-progress" : "not-started";
