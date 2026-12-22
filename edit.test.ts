import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approve, breakdownStatus, createProject, saveVersion, type Project } from "./core.ts";
import * as B from "./breakdown.ts";
import { makeBackup, parseImport } from "./migrate.ts";
import { sceneTime } from "./timing.ts";

const script = readFileSync(new URL("./fixture.txt", import.meta.url), "utf8");
const film = B.reinterpret(saveVersion({ ...createProject("T"), draft: script }));
const scenes = (p: Project) => p.breakdown!.scenes;
const lines = (p: Project) => scenes(p).flatMap(s => s.lines);
const find = (p: Project, start: string) => lines(p).find(l => l.text.startsWith(start))!;
const again = (p: Project, draft = p.draft) => B.reinterpret(saveVersion({ ...p, draft }));

test("your five steps: rename, edit an action, change a time, interpret again", () => {
  let p = B.renameCharacter(film, "BAKER", "Shopkeeper");
  const action = find(p, "The baker places");
  p = B.editText(p, action.id, "The shopkeeper slides a small loaf across the counter.");
  p = B.setSceneTime(p, scenes(p)[1].id, 30);
  const q = again(p);
  assert.ok(B.cast(q).includes("SHOPKEEPER") && !B.cast(q).includes("BAKER"));
  const kept = find(q, "The shopkeeper slides");
  assert.equal(kept.id, action.id);
  assert.equal(kept.scriptText, "The baker places a small loaf of bread on the counter.");
  assert.equal(kept.textConflict, undefined);
  assert.deepEqual(sceneTime(scenes(q)[1], 150), { sec: 30, source: "user" });
  assert.equal(q.draft, script, "the script is never changed");
  assert.equal(lines(q).length, lines(film).length);
});
test("the script and your edit both change: yours is kept and the clash is shown", () => {
  const p = B.editText(film, find(film, "The baker places").id, "My wording.");
  const q = again(p, script.replace("a small loaf of bread on the counter", "two loaves on the counter"));
  const line = find(q, "My wording.");
  assert.equal(line.textConflict, true);
  assert.equal(line.scriptText, "The baker places two loaves on the counter.");
  assert.equal(find(again(q), "My wording.").textConflict, true, "stays until you decide");
  assert.equal(find(B.confirmLine(q, line.id), "My wording.").textConflict, undefined);
  assert.equal(lines(B.restoreText(q, line.id)).filter(l => l.text === "The baker places two loaves on the counter.").length, 1);
});
test("an edited line removed from the script is listed, not silently lost", () => {
  const p = B.editText(film, find(film, "The old man looks surprised").id, "He blinks.");
  const q = again(p, script.replace("The old man looks surprised.\n", ""));
  assert.ok(q.breakdown!.lost!.some(l => l.text === "He blinks."));
});
test("added, deleted, renamed and reordered things stay that way", () => {
  let p = B.addLine(film, scenes(film)[0].id, "action", "Added by me.");
  p = B.deleteLine(p, find(p, "A small, modest").id);
  p = B.deleteScene(p, scenes(p)[5].id);
  p = B.renameScene(p, scenes(p)[1].id, "The bakery");
  p = B.addScene(p, "My extra scene");
  p = B.moveScene(p, scenes(p)[1].id, -1);
  const headings = scenes(p).map(s => s.heading);
  const q = again(p);
  assert.deepEqual(scenes(q).map(s => s.heading), headings);
  assert.equal(headings[0], "The bakery");
  assert.ok(find(q, "Added by me.") && !find(q, "A small, modest"));
  const all = B.restoreRemoved(q);
  assert.equal(scenes(all).length, 7);
  assert.ok(find(all, "A small, modest") && find(all, "Added by me."));
});
test("characters can be added, described and removed, and stay so", () => {
  let p = B.addCharacter(film, "Mother");
  p = B.updateProfile(p, "MOTHER", { clothing: "Blue wrapper" });
  assert.equal(again(p).characters.find(c => c.name === "Mother")!.clothing, "Blue wrapper");
  assert.throws(() => B.removeCharacter(p, "MICHAEL"), /still has lines/);
  assert.throws(() => B.addCharacter(p, "michael."), /already/);
  assert.ok(!B.cast(again(B.removeCharacter(p, "MOTHER"))).includes("MOTHER"));
});
test("characters in a scene include those only named in the action", () =>
  assert.deepEqual(B.sceneCharacters(film, scenes(film)[1]).sort(), ["BAKER", "MICHAEL"]));
test("places are attached to scenes, kept, and only filled from what the heading says", () => {
  let p = B.addEnvironment(film, "Michael's home", scenes(film)[0].id);
  assert.deepEqual([p.environments[0].setting, p.environments[0].timeOfDay], [undefined, ""]);
  assert.equal(scenes(again(p))[0].environmentId, p.environments[0].id);
  assert.equal(scenes(B.deleteEnvironment(p, p.environments[0].id))[0].environmentId, undefined);
  const hall = B.reinterpret(saveVersion({ ...createProject("H"), draft: "EXT. YARD - NIGHT\nWind." }));
  const e = B.addEnvironment(hall, "Yard", scenes(hall)[0].id).environments[0];
  assert.deepEqual([e.setting, e.timeOfDay], ["exterior", "NIGHT"]);
});
test("changes cancel approval; descriptions do not", () => {
  const p = approve(film);
  assert.equal(breakdownStatus(B.editText(p, lines(p)[0].id, "x")), "needs-review");
  assert.equal(breakdownStatus(B.updateProfile(p, "MICHAEL", { hair: "short" })), "approved");
});
test("notes, edits and places survive a backup", () => {
  let p = B.addNote(B.addEnvironment(film, "Road"), "My note");
  p = B.editText(p, find(p, "The baker places").id, "Edited.");
  const r = parseImport(JSON.stringify(makeBackup([p], [{ name: "A", notes: "n", hair: "grey" } as { name: string; notes: string }], 150)));
  assert.ok(find(r.projects[0], "Edited.") && r.projects[0].notes.some(n => n.text === "My note"));
  assert.equal(r.library[0].hair, "grey");
  assert.ok(again(r.projects[0]).notes.some(n => n.text === "My note"));
});
