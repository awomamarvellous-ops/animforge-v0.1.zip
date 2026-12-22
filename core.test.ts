import test from "node:test";
import assert from "node:assert/strict";
import { approve, createProject, saveVersion } from "./core.ts";
import { cast, reinterpret, renameCharacter, setLine } from "./breakdown.ts";
import { parseImport } from "./migrate.ts";
const text = "INT. KITCHEN - DAY\n\nMaya opens a drawer.\n\nMAYA\n(quietly)\nIt's gone.\n\nTom: What is?\n\nCUT TO:\n\nEXT. YARD - NIGHT\nWind.";
const make = () => saveVersion({ ...createProject("A"), draft: text });
const ready = () => reinterpret(make());

test("finds scenes and characters, leaving the script unchanged", () => {
  const p = ready();
  assert.equal(p.breakdown!.scenes.length, 2);
  assert.deepEqual(cast(p), ["MAYA", "TOM"]);
  assert.equal(p.versions[0].text, text);
});
test("corrections merge names and clear approval", () => {
  const p = renameCharacter(approve(ready()), "TOM", "maya");
  assert.deepEqual(cast(p), ["MAYA"]);
  assert.equal(p.breakdown!.approvedAt, undefined);
  assert.throws(() => setLine(p, p.breakdown!.scenes[0].lines[0].id, "dialogue"));
});
test("cannot approve after the draft changes", () => assert.throws(() => approve({ ...ready(), draft: "new" })));
test("unchanged draft adds no version", () => assert.equal(saveVersion(make()).versions.length, 1));
test("import round-trips and rejects bad files", () => {
  const p = ready(), q = parseImport(JSON.stringify(p)).projects[0];
  assert.equal(q.draft, p.draft);
  assert.notEqual(q.id, p.id);
  assert.throws(() => parseImport("{}"));
  assert.throws(() => parseImport("no"));
});
test("empty input is rejected", () => { assert.throws(() => createProject(" ")); assert.throws(() => saveVersion(createProject("x"))); });
