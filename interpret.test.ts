import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approve, createProject, saveVersion, type Line, type Project } from "./core.ts";
import { cast, reinterpret, renameCharacter, setLine, setSceneTime } from "./breakdown.ts";
import { makeBackup, migrateProject, parseImport } from "./migrate.ts";
import { sceneTime, timing } from "./timing.ts";

const script = readFileSync(new URL("./fixture.txt", import.meta.url), "utf8");
const read = (text: string) => reinterpret(saveVersion({ ...createProject("T"), draft: text }));
const lines = (p: Project) => p.breakdown!.scenes.flatMap(s => s.lines);
const speech = (p: Project) => lines(p).filter(l => l.kind === "dialogue" || l.kind === "narration");
const shape = (l: Line) => [l.kind, l.speaker ?? "", l.text];
const film = read(script);

test("acceptance: cast is exactly the four", () => assert.deepEqual(cast(film).sort(), ["BAKER", "MICHAEL", "NARRATOR", "OLD MAN"]));
test("acceptance: six scenes, 25 27 33 30 25 10 seconds, total 2:30", () => {
  assert.deepEqual(film.breakdown!.scenes.map(s => sceneTime(s, 150)), [25, 27, 33, 30, 25, 10].map(sec => ({ sec, source: "script" })));
  const t = timing(film, 150);
  assert.deepEqual([t.total, t.range, t.difference], [150, [120, 180], 0]);
});
test("acceptance: 22 speeches", () => {
  const count: Record<string, number> = {};
  for (const l of speech(film)) count[l.speaker!] = (count[l.speaker!] ?? 0) + 1;
  assert.deepEqual(count, { NARRATOR: 6, MICHAEL: 9, "OLD MAN": 6, BAKER: 1 });
});
test("acceptance: metadata, profiles and requirements are not story", () => {
  assert.equal(film.metadata.title, "THE LAST PIECE OF BREAD");
  assert.equal(film.metadata["animation style"], "Cinematic 2D cartoon animation");
  assert.equal(film.characters.length, 3);
  assert.match(film.characters[0].physical, /faded blue short-sleeved shirt/);
  assert.equal(film.notes.length, 13);
  assert.ok(!lines(film).some(l => /1920|15-year-old|Emotional Drama/.test(l.text)));
  assert.equal(film.versions[0].text, script);
});
test("acceptance: camera, sound, pause, on-screen text; every item is copied from its line", () => {
  const kinds = (k: string) => lines(film).filter(l => l.kind === k).length;
  assert.deepEqual([kinds("camera"), kinds("sound"), kinds("pause"), kinds("onscreen"), kinds("transition")], [5, 3, 1, 1, 2]);
  const src = script.split("\n");
  for (const l of lines(film)) assert.ok(src[l.n - 1].includes(l.text), `line ${l.n}`);
});
test("acceptance: only scene 6 is too short for its speech, and nothing is cut", () => {
  const w = timing(film, 150).warnings;
  assert.equal(w.length, 1);
  assert.match(w[0], /^Scene 6/);
});
test("Windows line endings give the same result", () =>
  assert.deepEqual(lines(read(script.replace(/\n/g, "\r\n"))).map(shape), lines(film).map(shape)));

test("no narrator, many speakers, repeated and punctuated names", () => {
  const p = read("INT. HALL\n\nAda: One.\nBOLA: Two.\nChi: Three.\nDayo: Four.\n\nADA\nFive.\n\nAda (softly): Six.\n\nMr. Eze: Seven.\nMR EZE: Eight.");
  assert.deepEqual(cast(p), ["ADA", "BOLA", "CHI", "DAYO", "MR EZE"]);
  assert.equal(speech(p).length, 8);
  assert.ok(lines(p).some(l => l.kind === "direction" && l.text === "(softly)"));
});
test("labels and prose do not become characters", () => {
  const p = read("INT. ROOM\n\nNote: bring a lamp.\nSFX: A bang.\nMusic: Drums.\nScene of total ruin.\n\nHe had one rule: never give up.");
  assert.deepEqual(cast(p), []);
  assert.equal(p.breakdown!.scenes.length, 1);
});
test("no scene headings and no timestamps", () => {
  const p = read("Ada opens the door.\n\nADA: Hello there my friend.");
  assert.equal(p.breakdown!.scenes.length, 1);
  assert.equal(sceneTime(p.breakdown!.scenes[0], 150).source, "estimated");
  assert.deepEqual(lines(p).map(l => l.kind), ["action", "dialogue"]);
});
test("headings with times; overlaps and gaps are reported", () => {
  const p = read("SCENE 1: A (0:00-0:10)\nGo.\n\nSCENE 2: B\nDuration: 0:08 - 0:20\nGo.\n\nSCENE 3: C\n[0:25–0:30]\nGo.");
  assert.deepEqual(p.breakdown!.scenes.map(s => s.scriptSec), [10, 12, 5]);
  const w = timing(p, 150).warnings.join(" ");
  assert.match(w, /overlap/); assert.match(w, /gap of 5 s/);
});
test("long and multi-paragraph quoted speech", () => {
  const long = "word ".repeat(200).trim();
  const p = read(`INT. A\n\nADA:\n"First part.\n\n"Second part.\n\n"${long}."\n\nShe leaves.`);
  assert.equal(speech(p).length, 3);
  assert.ok(speech(p).every(l => l.speaker === "ADA"));
  assert.equal(lines(p).at(-1)!.kind, "action");
});
test("uncertain lines say why", () => {
  const p = read("INT. A\n\nShe waits.\n\n\"Who is there?\"");
  assert.match(lines(p)[1].flag!, /no speaker/);
});

test("interpreting again keeps renames, line corrections and my scene times", () => {
  let p = renameCharacter(film, "BAKER", "Shopkeeper");
  const camera = lines(p).find(l => l.kind === "camera")!;
  p = setLine(p, camera.id, "action");
  p = approve(setSceneTime(p, p.breakdown!.scenes[0].id, 40));
  const again = reinterpret(saveVersion({ ...p, draft: script + "\n- One more requirement." }));
  assert.ok(cast(again).includes("SHOPKEEPER") && !cast(again).includes("BAKER"));
  assert.equal(lines(again).find(l => l.text === camera.text)!.kind, "action");
  assert.equal(sceneTime(again.breakdown!.scenes[0], 150).source, "user");
  assert.equal(again.breakdown!.scenes[0].scriptSec, 25, "the script time is kept too");
  assert.equal(again.breakdown!.approvedAt, undefined);
});
test("a disagreement is shown instead of overwriting; a removed line is listed", () => {
  const p = read("INT. A\n\nSOUND: Bang.");
  const old = lines(p)[0];
  // As if the earlier rules had read this line as action and I then made it music.
  const mine: Project = { ...p, breakdown: { ...p.breakdown!, scenes: [{ ...p.breakdown!.scenes[0], lines: [{ ...old, kind: "music", correctedFrom: { kind: "action" } }] }] } };
  const line = lines(reinterpret(mine))[0];
  assert.deepEqual([line.kind, line.conflict!.kind], ["music", "sound"]);
  const gone = reinterpret(saveVersion({ ...mine, draft: "INT. A\n\nQuiet." }));
  assert.equal(gone.breakdown!.lost![0].text, "Bang.");
});
test("an old v0.1 import can be interpreted with the new rules", () => {
  const old = { schema: 1, id: "o", name: "Old", updatedAt: "", draft: script, versions: [{ id: "v", createdAt: "", text: script }] };
  assert.equal(speech(reinterpret(migrateProject(old))).length, 22);
});
test("a backup with the new line types can be restored", () => {
  const back = parseImport(JSON.stringify(makeBackup([film], [], 150))).projects[0];
  assert.equal(lines(back).length, lines(film).length);
});
