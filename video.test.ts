import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { approve, createProject, saveVersion } from "./core.ts";
import { reinterpret } from "./breakdown.ts";
import { generateStoryboard } from "./storyboard.ts";
import { plan, lineAt, picture, prepare, camera } from "./video.ts";

const make = (t: string) => prepare(generateStoryboard(approve(reinterpret(saveVersion({ ...createProject("v"), draft: t }))), 150));

test("video plan covers the whole bread script with pictures and speech", () => {
  const p = make(readFileSync(new URL("./fixture.txt", import.meta.url), "utf8")), clips = plan(p);
  assert.equal(clips.length, p.shots.length);
  assert.ok(Math.abs(clips.at(-1)!.start + clips.at(-1)!.sec - 150) < 2);
  assert.ok(clips.every(c => picture(p, c.shot)));
  const talk = clips.find(c => c.lines.some(l => l.kind === "dialogue"))!, line = lineAt(talk, talk.sec - .01)!;
  assert.ok(line);
});
test("a different genre also gets a plan", () => assert.ok(plan(make("INT. HOSPITAL - NIGHT\n\nNURSE:\nRun.")).length));
test("camera moves", () => assert.ok(camera("dolly in", 1).zoom > camera("dolly in", 0).zoom));
