import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approve, createProject, saveVersion, type Project } from "./core.ts";
import * as B from "./breakdown.ts";
import * as S from "./storyboard.ts";
import { shotWarnings } from "./continuity.ts";
import { makeBackup, parseImport } from "./migrate.ts";

const script = readFileSync(new URL("./fixture.txt", import.meta.url), "utf8");
const approved = approve(B.reinterpret(saveVersion({ ...createProject("T"), draft: script })));
const film = S.generateStoryboard(approved, 150);
const scene = (p: Project, i: number) => p.shots.filter(s => s.sceneId === p.breakdown!.scenes[i].id);
const names = (p: Project, ids: string[]) => ids.map(id => p.characters.find(c => c.id === id)!.name.toUpperCase());

test("your camera example: a wide shot and a close-up with movement between", () => {
  const c = S.readCamera("Slowly moves towards Michael, transitioning from a wide shot to a close-up.");
  assert.deepEqual(c.map(x => [x.framing, x.movement]), [["wide", "dolly in"], ["close-up", "dolly in"]]);
  const shots = scene(film, 0).filter(s => /part \d of 2/.test(s.continuity));
  assert.deepEqual(shots.map(s => s.framing), ["wide", "close-up"]);
  assert.deepEqual(names(film, shots[1].characterIds), ["MICHAEL"]);
  assert.match(shots[0].continuity, /wide → close-up/);
});
test("other camera lines in your script", () => {
  const f = (t: string) => S.readCamera(t).map(x => `${x.framing}/${x.movement}`);
  assert.deepEqual(f("Follow Michael from behind, then cut to a medium shot of the bakery counter."), ["full-body/tracking", "medium/static"]);
  assert.deepEqual(f("Close-up of Michael's eyes, followed by a close-up of his hands holding the bread."), ["close-up/static", "close-up/static"]);
  assert.deepEqual(f("Side-tracking shot following Michael. Slowly reveal the old man beneath the shelter."), ["full-body/tracking"]);
  assert.deepEqual(f("Slow cinematic push-in on both characters."), ["two-shot/dolly in"]);
  assert.deepEqual(f("Low angle extreme close-up, zoom out"), ["extreme close-up/zoom out"]);
});
test("drafting needs an approved breakdown", () => assert.throws(() => S.generateStoryboard({ ...approved, breakdown: { ...approved.breakdown!, approvedAt: undefined } }, 150), /Approve/));
test("every scene gets several shots; every speech is in exactly one", () => {
  for (let i = 0; i < 6; i++) assert.ok(scene(film, i).length >= 2, `scene ${i + 1}: ${scene(film, i).length}`);
  const said = film.shots.flatMap(s => [...new Set(S.speechOf(film, s).map(l => l.id))]);
  assert.equal(said.length, 22);
  assert.equal(new Set(said).size, 22);
  assert.ok(film.shots.every(s => (S.FRAMINGS as readonly string[]).includes(s.framing) && s.durationSec > 0 && s.status === "needs-review"));
});
test("shot times add up to the scene and speech is never squeezed", () => {
  const sums = [0, 1, 2, 3, 4, 5].map(i => scene(film, i).reduce((t, s) => t + s.durationSec, 0));
  assert.deepEqual(sums.slice(0, 5), [25, 27, 33, 30, 25]);
  assert.ok(sums[5] >= 10);
  for (const s of film.shots) assert.ok(s.durationSec + 0.3 >= S.speechOf(film, s).reduce((t, l) => t + l.text.split(/\s+/).length * 0.4, 0), s.title);
});
test("add, rename, duplicate, reorder, move and delete shots; approval is cancelled", () => {
  let p = S.approveStoryboard(film);
  assert.equal(S.storyboardStatus(p), "approved");
  const [a, b] = scene(p, 0);
  p = S.editShot(p, a.id, { title: "Opening rain" });
  assert.equal(S.storyboardStatus(p), "needs-review");
  p = S.moveShot(p, a.id, 1);
  assert.deepEqual(scene(p, 0).slice(0, 2).map(s => s.id), [b.id, a.id]);
  p = S.duplicateShot(p, a.id);
  p = S.addShot(p, p.breakdown!.scenes[1].id);
  p = S.moveShotToScene(p, a.id, p.breakdown!.scenes[2].id);
  p = S.deleteShot(p, b.id);
  assert.ok(scene(p, 2).some(s => s.id === a.id) && !p.shots.some(s => s.id === b.id));
  const again = S.generateStoryboard(approve(p), 150);
  assert.ok(again.shots.some(s => s.title === "Opening rain") && again.shots.some(s => s.title === "New shot"));
});
test("changing the breakdown or a description cancels storyboard approval", () => {
  const p = S.approveStoryboard(film);
  assert.equal(S.storyboardStatus(B.addScene(p, "x")), "needs-review");
  assert.equal(S.storyboardStatus(B.updateProfile(p, "MICHAEL", { hair: "long" })), "needs-review");
});
test("renaming a character keeps it in its shots", () => {
  const p = B.renameCharacter(B.addCharacter(film, "Mike"), "MICHAEL", "Mike");
  const used = p.shots.flatMap(s => s.characterIds);
  assert.ok(used.every(id => p.characters.some(c => c.id === id)));
});
test("warnings: wrong clothing colour and a character missing from the scene", () => {
  const michael = scene(film, 0).find(s => s.characterIds.length === 1)!;
  const p = S.editShot(film, michael.id, { actions: "He wears a red shirt." });
  assert.match(shotWarnings(p, p.shots.find(s => s.id === michael.id)!).join(), /red shirt.*blue shirt/);
  const baker = film.characters.find(c => c.name === "BAKER")!;
  const q = S.editShot(film, michael.id, { characterIds: [baker.id] });
  assert.match(shotWarnings(q, q.shots.find(s => s.id === michael.id)!).join(), /not in this scene/);
  assert.deepEqual(film.shots.flatMap(s => shotWarnings(film, s)), []);
});
test("storyboard and pictures survive a backup", () => {
  const p = S.editShot(film, film.shots[0].id, { imageIds: ["img1"] });
  const back = parseImport(JSON.stringify(makeBackup([p], [{ name: "A", notes: "", imageIds: ["img1"] } as { name: string; notes: string }], 150, [{ id: "img1", data: "data:image/webp;base64,AAAA" }])));
  assert.equal(back.projects[0].shots.length, p.shots.length);
  assert.deepEqual(back.projects[0].shots[0].imageIds, ["img1"]);
  assert.equal(back.images.length, 1);
  assert.deepEqual(back.library[0].imageIds, ["img1"]);
  assert.throws(() => parseImport(JSON.stringify(makeBackup([p], [], 150, [{ id: "x", data: "https://example.com/a.png" }]))));
});
