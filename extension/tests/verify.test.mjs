// Run with: node --test extension/tests/verify.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const code = readFileSync(new URL("../verify.js", import.meta.url), "utf8");
const compareScans = new Function(`${code}; return compareScans;`)();

const finding = (id, target, over = {}) => ({ id, target: [target], html: `<x id="${target}">`, supported: true, bestPractice: false, ...over });
const scan = (findings, over = {}) => ({ findings, elementCount: 20, compileError: false, ...over });
const passed = comparison => comparison.results.map(result => result.passed);

const logo = finding("image-alt", "#logo");
const cart = finding("link-name", "#cart");

test("tells fixed findings from the ones still there", () => {
  assert.deepEqual(passed(compareScans(scan([logo, cart]), scan([cart]))), [true, false]);
});

test("recognizes an element whose selector moved", () => {
  const moved = { ...cart, target: ["#other"] };
  assert.deepEqual(passed(compareScans(scan([logo, cart]), scan([moved]))), [true, false]);
});

test("an unclear remaining finding counts against the fix", () => {
  const changed = finding("image-alt", "#unknown");
  const comparison = compareScans(scan([logo]), scan([changed]));
  assert.deepEqual(passed(comparison), [false]);
  assert.deepEqual(comparison.introduced, []);
});

test("reports new problems, but not best practice advice", () => {
  const extra = finding("aria-valid-attr", "#logo", { supported: false });
  const advice = finding("region", "#cart", { supported: false, bestPractice: true });
  assert.deepEqual(compareScans(scan([logo]), scan([extra, advice])).introduced, ["aria-valid-attr"]);
});

test("a broken page never passes", () => {
  for (const after of [scan([], { compileError: true }), scan([], { elementCount: 1 })]) {
    const comparison = compareScans(scan([logo]), after);
    assert.ok(comparison.broken);
    assert.deepEqual(passed(comparison), [false]);
  }
});
