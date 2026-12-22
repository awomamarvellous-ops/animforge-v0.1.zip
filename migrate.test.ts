import test from "node:test";
import assert from "node:assert/strict";
import { approve, breakdownStatus, createProject, saveVersion } from "./core.ts";
import { reinterpret, renameCharacter, setLine } from "./breakdown.ts";
import { interpretV1, makeBackup, migrateProject, parseImport } from "./migrate.ts";

const script = "INT. HALL - DAY\r\n\r\nNote: bring a lamp.\r\nMIKE: Hello.\r\nHe sits.\r\n";
/** The exact shape v0.1 stored, with two manual corrections and an approval. */
const v1 = () => ({
  schema: 1, id: "p1", name: "Old", updatedAt: "2026-01-01T00:00:00.000Z", draft: script,
  versions: [{ id: "v1", createdAt: "2026-01-01T00:00:00.000Z", text: script }],
  breakdown: { versionId: "v1", approvedAt: "2026-01-02T00:00:00.000Z", scenes: [{ heading: "INT. HALL - DAY", n: 1, lines: [
    { n: 3, kind: "action", text: "bring a lamp." },
    { n: 4, kind: "dialogue", speaker: "MICHAEL", text: "Hello." },
    { n: 5, kind: "action", text: "He sits." },
  ] }] },
});

test("v0.1 project keeps script, versions and corrections", () => {
  const old = v1(), p = migrateProject(old);
  assert.equal(p.schema, 2);
  assert.equal(p.id, "p1");
  assert.equal(p.draft, script);
  assert.deepEqual(p.versions, old.versions);
  const [note, hello, sits] = p.breakdown!.scenes[0].lines;
  assert.deepEqual([note.kind, note.correctedFrom], ["action", { kind: "dialogue", speaker: "NOTE" }]);
  assert.deepEqual([hello.speaker, hello.correctedFrom], ["MICHAEL", { kind: "dialogue", speaker: "MIKE" }]);
  assert.equal(sits.correctedFrom, undefined);
  assert.deepEqual([hello.n, hello.versionId, hello.origin], [4, "v1", "script"]);
  assert.equal(new Set(p.breakdown!.scenes[0].lines.map(l => l.id)).size, 3);
  assert.deepEqual(old, v1(), "input is not modified");
});
test("old approval becomes needs review, and can be approved again", () => {
  const p = migrateProject(v1());
  assert.equal(p.breakdown!.approvedAt, undefined);
  assert.equal(breakdownStatus(p), "needs-review");
  assert.equal(breakdownStatus(approve(p)), "approved");
});
test("migrating twice changes nothing", () => {
  const p = migrateProject(v1());
  assert.equal(migrateProject(p), p);
});
test("the frozen v0.1 rules match what v0.1 produced", () => {
  assert.deepEqual(interpretV1(script).map(l => [l.n, l.kind, l.speaker]), [[3, "dialogue", "NOTE"], [4, "dialogue", "MIKE"], [5, "action", undefined]]);
});
test("v0.1 export file imports with a new id", () => {
  const { projects, library } = parseImport(JSON.stringify(v1()));
  assert.equal(projects.length, 1);
  assert.notEqual(projects[0].id, "p1");
  assert.equal(projects[0].schema, 2);
  assert.equal(library.length, 0);
});
test("full backup round-trips projects, library and speed", () => {
  let p = saveVersion({ ...createProject("New"), draft: "Tom: Hi." });
  p = approve(reinterpret(p));
  const back = parseImport(JSON.stringify(makeBackup([p, v1()], [{ name: "TOM", notes: "tall" }], 120)));
  assert.equal(back.projects.length, 2);
  assert.ok(back.projects[0].breakdown!.approvedAt, "a current v2 approval survives a restore");
  assert.deepEqual([back.library[0].name, back.library[0].notes, back.wpm], ["TOM", "tall", 120]);
});
test("bad files and untrustworthy approvals are rejected", () => {
  for (const bad of ["[]", "null", '{"schema":3}', '{"app":"animforge","kind":"backup"}']) assert.throws(() => parseImport(bad));
  const broken = v1() as any; delete broken.breakdown.scenes[0].lines[0].n;
  assert.throws(() => parseImport(JSON.stringify(broken)));
  let p = saveVersion({ ...createProject("A"), draft: "Tom: Hi." });
  p = approve(reinterpret(p));
  assert.equal(parseImport(JSON.stringify({ ...p, draft: "changed" })).projects[0].breakdown!.approvedAt, undefined);
});
test("undoing a correction removes its mark", () => {
  const p = reinterpret(saveVersion({ ...createProject("A"), draft: "Tom: Hi." }));
  const line = (x: typeof p) => x.breakdown!.scenes[0].lines[0];
  const renamed = renameCharacter(p, "TOM", "Tim");
  assert.ok(line(renamed).correctedFrom);
  assert.equal(line(renameCharacter(renamed, "TIM", "Tom")).correctedFrom, undefined);
  assert.equal(line(setLine(renamed, line(renamed).id, "action")).correctedFrom!.speaker, "TOM");
});
