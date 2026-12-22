import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createProject, saveVersion, approve, nameKey } from "./core.ts";
import { reinterpret } from "./breakdown.ts";
import * as sb from "./storyboard.ts";
import { autoComposition, setupDrawings, shotPicture } from "./compose.ts";
import { characterFrom, environmentFrom } from "./drawing.ts";
import { character, stage } from "./render.ts";
import { makeBackup, parseImport } from "./migrate.ts";

const script = readFileSync(new URL("./fixture.txt", import.meta.url), "utf8");
const made = () => setupDrawings(sb.generateStoryboard(approve(reinterpret(saveVersion({ ...createProject("t"), draft: script }))), 150));

test("characters are assigned only where they are seen; narrator never", () => {
  const p = made(), narrator = p.characters.find(c => nameKey(c.name) === "NARRATOR");
  assert.ok(!narrator || p.shots.every(s => !s.characterIds.includes(narrator.id)));
  assert.ok(p.shots.some(s => s.shotType === "establishing"));
  assert.ok(p.shots.every(s => !s.sound), "script sound is referenced, not copied");
});
test("every shot gets a real picture, built from shared drawings", () => {
  const p = made();
  for (const s of p.shots) { const r = shotPicture(p, s); assert.ok(r.svg, s.title); assert.deepEqual(r.missing, [], s.title); }
  assert.equal(p.characters.filter(c => nameKey(c.name) === "MICHAEL" && c.drawing).length, 1);
  assert.ok(new Set(p.shots.map(s => s.environmentId)).size < p.shots.length);
  const approved = approve(reinterpret(saveVersion({ ...createProject("a"), draft: script })));
  assert.ok(setupDrawings(approved).breakdown?.approvedAt, "approval kept");
  const third = p.breakdown!.scenes[2];
  assert.equal(p.environments.find(e => e.id === third.environmentId)?.drawing?.template, "street", "walking home along a road is outside");
  assert.equal(setupDrawings(p).environments.length, p.environments.length, "running again adds nothing");
});
test("parts are separate and can be hidden or resized", () => {
  const d = characterFrom("slim African boy, short black hair, shorts, sandals");
  for (const part of ["head", "hair", "eyes", "eyebrows", "mouth", "torso", "arms", "hands", "legs", "feet", "clothing"]) assert.match(character(d), new RegExp(`data-part="${part}"`), part);
  assert.doesNotMatch(character({ ...d, parts: { mouth: { hidden: true } } }), /data-part="mouth"/);
});
test("imported values cannot inject markup", () => {
  const d = characterFrom("boy"), e = environmentFrom("room"), bad = '"><script>x</script>';
  d.colours.top = bad; e.back = bad; (e.items[0] as { x: unknown }).x = bad;
  const out = stage({ environment: e, layers: [{ id: bad, type: "character", ref: "a", x: 1, y: 1, scale: 1, rotate: 0 }], actors: { a: { key: bad, drawing: d } }, caption: bad });
  assert.doesNotMatch(out, /<script/);
});
test("drawings and arrangements survive export, import and redraft", () => {
  let p = made(); const s = p.shots[1];
  p = sb.editShot(p, s.id, { composition: autoComposition(p, s) });
  const back = parseImport(JSON.stringify(makeBackup([p], [], 150, []))).projects[0];
  assert.deepEqual(back.characters.map(c => c.drawing), p.characters.map(c => c.drawing));
  const again = sb.generateStoryboard(approve(back), 150);
  assert.deepEqual(again.shots.find(x => x.id === s.id)?.composition, p.shots[1].composition);
  assert.equal(again.shots.length, p.shots.length);
});
test("200 pictures draw quickly", () => {
  const p = made(), t = performance.now();
  for (let i = 0; i < 200; i++) shotPicture(p, p.shots[i % p.shots.length]);
  assert.ok(performance.now() - t < 1500);
});

test("a different script gets its own places and characters", () => {
  const other = `SCENE 1: ONE\n\nA busy market.\n\nGRANDFATHER:\n"Sit."\n\nSCENE 2: TWO\n\nAmara sits in her classroom. Mrs Bello writes.\n\nMRS BELLO:\n"Good."\n\nSCENE 3: THREE\n\nA dog runs beside the river.\n\nSCENE 4: FOUR\n\nAmara waits at the hospital.`;
  const p = setupDrawings(sb.generateStoryboard(approve(reinterpret(saveVersion({ ...createProject("o"), draft: other }))), 150));
  assert.deepEqual(p.breakdown!.scenes.map(s => p.environments.find(e => e.id === s.environmentId)?.drawing?.template), ["market", "classroom", "riverside", "empty"]);
  const who = (n: string) => p.characters.find(c => nameKey(c.name) === n)!.drawing!;
  assert.equal(who("GRANDFATHER").body, "elder");
  assert.equal(who("MRS BELLO").hairStyle, "bun");
  const last = p.shots.filter(s => s.sceneId === p.breakdown!.scenes[3].id);
  assert.ok(last.every(s => shotPicture(p, s).missing.some(m => m.startsWith("a place"))));
});
