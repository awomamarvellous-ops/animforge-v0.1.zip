/** Fixed rules, no AI model. Text is copied from the script and every item keeps its source line. */
import { nameKey, uid, type Breakdown, type Kind, type Line, type Note, type Profile, type Scene, type Version } from "./core.ts";

export interface Interpretation { breakdown: Breakdown; metadata: Record<string, string>; profiles: Profile[]; notes: Note[] }

const META = new Set(["TITLE", "GENRE", "DURATION", "LANGUAGE", "SETTING", "ANIMATION STYLE", "STYLE", "FORMAT", "AUDIENCE", "TARGET AUDIENCE", "AUTHOR", "WRITER", "WRITTEN BY", "RATING", "TONE", "LOGLINE", "SYNOPSIS"]);
const LABELS: Record<string, Kind> = {
  CAMERA: "camera", SHOT: "camera", ANGLE: "camera", SOUND: "sound", SFX: "sound", "SOUND EFFECT": "sound", "SOUND EFFECTS": "sound", AMBIENCE: "sound",
  MUSIC: "music", "ON-SCREEN TEXT": "onscreen", "ON SCREEN TEXT": "onscreen", "TITLE CARD": "onscreen", CAPTION: "onscreen", SUPER: "onscreen",
  NOTE: "note", NOTES: "note", "PRODUCTION NOTE": "note", ACTION: "action", TRANSITION: "transition",
};
const NARRATOR = new Set(["NARRATOR", "NARRATION"]);
const TIMING = new Set(["DURATION", "TIME", "TIMING", "TIMESTAMP"]);
const HEADING = /^(?:(?:INT\.?\s*\/\s*EXT\.|INT\.|EXT\.|EST\.)\s*\S|SCENE\s+\d+\b|SCENE\s*:|SCENE\s+(?:[IVXLC]+|ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN)\s*(?:$|[:.\-–—]))/i;
const CAST_HEADER = /^(?:characters?|cast|character (?:list|profiles?|descriptions?))\s*:?$/i;
const PRODUCTION_HEADER = /^(?:production (?:requirements|notes)|director['’]?s notes)\s*:?$/i;
const PAUSE = /^\(?\s*(?:a |long |short )?(?:pause|beat|silence)\s*\)?[.…]*$/i;
const TRANSITION = /(?:\bTO:$)|^(?:fade (?:in|out|to black|to white)|cut to(?: black)?|dissolve to(?: black)?|the end)\s*[.:!]?$/i;
const LABEL = /^([\p{L}][\p{L}\p{N} .'’\-]{0,38}?)\s*(\([^)]*\))?\s*[:：]\s*(.*)$/u;
const RANGE = /(\d{1,2}(?::\d{2}){1,2})\s*(?:-|–|—|to)\s*(\d{1,2}(?::\d{2}){1,2})/i;

const clock = (s: string) => s.split(":").reduce((t, x) => t * 60 + Number(x), 0);
const startsQuoted = (s: string) => /^["“]/.test(s);
const leavesQuoteOpen = (s: string) => (s.match(/"/g)?.length ?? 0) % 2 === 1 || (s.match(/“/g)?.length ?? 0) > (s.match(/”/g)?.length ?? 0);
const capitalised = (name: string) => name.split(/\s+/).every(w => /^[^\p{Ll}]/u.test(w));

function readTime(text: string): Pick<Scene, "start" | "end" | "scriptSec"> | undefined {
  const range = text.match(RANGE);
  if (range) {
    const start = clock(range[1]), end = clock(range[2]);
    return end > start ? { start, end, scriptSec: end - start } : undefined;
  }
  const one = text.match(/^\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?)\b/i);
  if (one) return { scriptSec: Math.round(Number(one[1]) * (one[2].toLowerCase().startsWith("m") ? 60 : 1)) };
  const c = text.match(/^\s*(\d{1,2}:\d{2})\s*$/);
  return c ? { scriptSec: clock(c[1]) } : undefined;
}

export function interpret(v: Version): Interpretation {
  const raw = v.text.split(/\r?\n/).map(s => s.trim());
  const scenes: Scene[] = [], notes: Note[] = [], profiles: Profile[] = [], metadata: Record<string, string> = {};

  // Is there a title page? Only then are opening lines a title instead of story.
  const first = raw.findIndex(l => HEADING.test(l));
  const head = raw.slice(0, first < 0 ? 20 : first).filter(Boolean);
  const titlePage = head.some(l => CAST_HEADER.test(l) || META.has(nameKey(l.match(LABEL)?.[1] ?? "")))
    || (first > 0 && head.length > 0 && head.length <= 2 && head.every(l => l.length <= 60 && !/[.!?:"”]$/.test(l)));

  let section: "head" | "cast" | "body" | "production" = "head";
  let block: { kind?: Kind; speaker?: string; got: boolean; quoted?: boolean; open?: boolean } | undefined;
  let last: string | undefined; // who spoke last, for quoted speech that carries on
  let paused = false, blank = true;

  const sceneFor = (n: number) => scenes.at(-1) ?? (scenes.push({ id: uid(), heading: "Scene 1 (no heading)", n, lines: [] }), scenes[0]);
  const add = (n: number, kind: Kind, text: string, speaker?: string, flag?: string) => {
    const line: Line = { id: uid(), n, versionId: v.id, origin: "script", kind, text, ...(speaker ? { speaker } : {}), ...(flag ? { flag } : {}) };
    sceneFor(n).lines.push(line);
  };
  const say = (n: number, speaker: string, text: string, flag?: string) => {
    add(n, speaker === "NARRATOR" ? "narration" : "dialogue", text, speaker, flag);
    last = speaker; paused = false;
  };
  const closesLater = (from: number) => {
    for (let i = from + 1; i < raw.length && !HEADING.test(raw[i]); i++) if (/["”]$/.test(raw[i])) return true;
    return false;
  };
  const reset = () => { block = undefined; last = undefined; paused = false; };

  raw.forEach((source, i) => {
    const n = i + 1;
    if (!source) { blank = true; if (block?.got && !block.open) block = undefined; return; }
    const afterBlank = blank; blank = false;
    const text = source;
    if (/^[-=*_]{3,}$/.test(text)) { reset(); return; }
    if (HEADING.test(text)) {
      reset(); section = "body";
      scenes.push({ id: uid(), heading: text, n, lines: [], ...readTime(text.match(RANGE)?.[0] ?? "") });
      return;
    }
    if (PRODUCTION_HEADER.test(text)) { reset(); section = "production"; return; }
    if (section === "production") { notes.push({ id: uid(), text, origin: "script", n, versionId: v.id }); return; }
    if (CAST_HEADER.test(text) && !scenes.length) { section = "cast"; return; }

    const m = text.replace(/^[-•]\s+/, "").match(LABEL);
    const key = m ? nameKey(m[1]) : "", rest = m?.[3] ?? "";
    const isName = !!m && !!key && m[1].trim().split(/\s+/).length <= 4 && /^\p{Lu}/u.test(m[1])
      && (capitalised(m[1]) || profiles.some(p => nameKey(p.name) === key));

    if ((section === "head" || section === "cast") && !scenes.length) {
      if (m && META.has(key) && rest) { metadata[key.toLowerCase()] = rest; return; }
      if (section === "cast") {
        if (isName && rest && !LABELS[key] && !NARRATOR.has(key) && !profiles.some(p => nameKey(p.name) === key)) {
          profiles.push({ id: uid(), name: m![1].trim(), aliases: [], physical: rest, clothing: "", hair: "", colours: "", distinguishing: "", performance: "", imageIds: [], fromScript: true });
          return;
        }
        if (!m && !afterBlank && profiles.length) { profiles.at(-1)!.physical += " " + text; return; }
        section = "body";
      } else if (titlePage && !m) {
        if (!metadata.title) metadata.title = text; else metadata.subtitle = [metadata.subtitle, text].filter(Boolean).join(" ");
        return;
      } else section = "body";
    }

    // A quotation that is still open carries on, even across blank lines.
    if (block?.open && block.speaker && !(isName && m)) {
      say(n, block.speaker, text);
      if (/["”]$/.test(text)) block.open = false;
      return;
    }

    const scene = scenes.at(-1);
    if (scene) {
      const timed = TIMING.has(key) ? readTime(rest) : text.replace(RANGE, "").replace(/[()\[\]\s]/g, "") === "" ? readTime(text) : undefined;
      if (timed) { Object.assign(scene, timed); block = undefined; return; }
      if (TIMING.has(key)) { reset(); add(n, "note", text, undefined, "This timing could not be read."); return; }
    }

    if (m && LABELS[key]) {
      reset();
      if (rest) add(n, LABELS[key], rest); else block = { kind: LABELS[key], got: false };
      return;
    }
    if (m && (isName || NARRATOR.has(key))) {
      const who = NARRATOR.has(key) ? "NARRATOR" : key;
      if (!rest) { block = { speaker: who, got: false }; return; }
      if (m[2]) add(n, "direction", m[2], who);
      say(n, who, rest);
      block = leavesQuoteOpen(rest) && closesLater(i) ? { speaker: who, got: true, quoted: true, open: true } : undefined;
      return;
    }

    if (PAUSE.test(text)) { add(n, "pause", text); paused = true; if (block?.got) block = undefined; return; }
    if (/^\(.*\)$/.test(text)) { add(n, "direction", text, block?.speaker ?? last); return; }
    if (TRANSITION.test(text)) { reset(); add(n, "transition", text); return; }

    // Screenplay (Fountain) cue: a name in capitals with the words underneath.
    const cue = text.replace(/\s*\([^)]*\)/g, "").replace(/\^$/, "").trim();
    const cueKey = nameKey(cue);
    if (cueKey && (afterBlank || text.startsWith("@")) && raw[i + 1] && !(block && !block.got)
      && (text.startsWith("@") || (/\p{Lu}/u.test(cue) && cue === cue.toUpperCase() && !/[.!?…:]$/.test(cue)))
      && cue.length <= 30 && cue.split(/\s+/).length <= 4 && !LABELS[cueKey]) {
      block = { speaker: NARRATOR.has(cueKey) ? "NARRATOR" : cueKey, got: false };
      return;
    }

    if (block) {
      if (block.kind) { add(n, block.kind, text); block.got = true; return; }
      // Once quoted speech has closed, an unquoted line is no longer speech.
      if (!(block.got && block.quoted && !startsQuoted(text))) {
        say(n, block.speaker!, text);
        block.got = true;
        block.quoted ||= startsQuoted(text);
        block.open = startsQuoted(text) && leavesQuoteOpen(text) && closesLater(i);
        return;
      }
      block = undefined;
    }

    if (startsQuoted(text) && /["”]$/.test(text)) {
      if (last && afterBlank) {
        const speaker = last;
        say(n, speaker, text, paused ? undefined : `No name given. Read as ${speaker} still speaking.`);
        block = { speaker, got: true, quoted: true };
        return;
      }
      reset(); add(n, "action", text, undefined, "Quoted words with no speaker named."); return;
    }
    reset();
    const shout = /\p{Lu}/u.test(text) && text === text.toUpperCase();
    add(n, "action", text, undefined, shout ? "All capitals: could be a name, a heading or on-screen text." : undefined);
  });

  // Names that are not in your own character list may be mistakes.
  const known = new Set(profiles.map(p => nameKey(p.name)));
  if (known.size) for (const s of scenes) for (const l of s.lines)
    if (l.kind === "dialogue" && !known.has(l.speaker!)) l.flag ??= `${l.speaker} is not in your character list.`;

  return { breakdown: { versionId: v.id, scenes, rules: 2 }, metadata, profiles, notes };
}
