import test from "node:test";
import assert from "node:assert/strict";
import { demo, frame, node, parseDoc, setKey, setParent, valueAt } from "./anim.ts";
import { characterFrom } from "./drawing.ts";

test("keys interpolate and hold at the ends", () => {
  const n = setKey(setKey(node("a"), "x", 1, 0), "x", 3, 10);
  assert.deepEqual([0, 2, 9].map(t => valueAt(n, "x", t)), [0, 5, 10]);
});
test("children are drawn inside parents and cycles are refused", () => {
  const d = demo();
  assert.match(frame(d, 0), /data-id="head"[\s\S]*data-id="mouth"/);
  assert.throws(() => setParent(d, "body", "mouth"));
});
test("demo moves over time and survives saving", () => {
  const d = demo(), back = parseDoc(JSON.stringify(d), s => s);
  assert.notEqual(frame(d, 1), frame(d, 6));
  assert.equal(frame(back, 5.3), frame(d, 5.3));
  assert.throws(() => parseDoc("{}", s => s));
});
test("undescribed characters no longer all look alike", () => {
  const looks = ["ZED", "NURSE", "MAYA", "TOM"].map(n => JSON.stringify(characterFrom("", n)));
  assert.ok(new Set(looks).size > 1);
});
