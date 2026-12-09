import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, applyEdits } from "../src/scene.ts";
import { THUMBNAIL_RUBRIC_V1, judge, contrastRatio, displayedTextPx, overlapsDurationBadge } from "../src/rubric.ts";
import { costUsd, checkBudget, BudgetExceeded } from "../src/gateway.ts";

const ASSET = "a0000000-0000-4000-8000-00000000000a";
const base = Scene.parse({
  schema: "scene/1",
  canvas: { w: 1280, h: 720, background: { color: "#F4F1EA" } },
  template: { id: "person-right-bigtext-left", version: 3 },
  layers: [
    { id: "person", type: "image", x: 700, y: 40, w: 560, h: 680, assetId: ASSET, locks: ["face", "position"] },
    {
      id: "headline",
      type: "text",
      x: 48,
      y: 120,
      w: 620,
      h: 300,
      text: "年収3倍にした\nたった1つの習慣",
      font: { family: "brand-display", weight: 900, size: 96 },
      fill: "#111111",
    },
  ],
});

test("scene rejects duplicate layer ids", () => {
  const bad = { ...base, layers: [base.layers[0], { ...base.layers[0] }] };
  assert.equal(Scene.safeParse(bad).success, false);
});

test("edit changes only the named property", () => {
  const r = applyEdits(base, { edits: [{ layerId: "headline", set: { fill: "#D7262F" }, reason: "強調" }] });
  assert.ok(r.ok);
  const h = r.scene.layers.find((l) => l.id === "headline")!;
  assert.equal(h.type === "text" && h.fill, "#D7262F");
  assert.deepEqual(r.scene.layers[0], base.layers[0]);
});

test("locked properties are refused and nothing is applied", () => {
  const r = applyEdits(base, {
    edits: [
      { layerId: "headline", set: { fill: "#000000" }, reason: "x" },
      { layerId: "person", set: { x: 0 }, reason: "move" },
    ],
  });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.rejections[0].prop, "x");
});

test("the person's photo cannot be swapped when the face is locked", () => {
  const r = applyEdits(base, {
    edits: [{ layerId: "person", set: { assetId: "b0000000-0000-4000-8000-00000000000b" }, reason: "x" }],
  });
  assert.equal(r.ok, false);
});

test("edits outside the director's selection are refused", () => {
  const r = applyEdits(
    base,
    { edits: [{ layerId: "headline", set: { fill: "#000000" }, reason: "x" }] },
    { editableLayerIds: ["person"] },
  );
  assert.equal(r.ok, false);
});

test("edits that break the schema are refused", () => {
  const r = applyEdits(base, { edits: [{ layerId: "headline", set: { fill: "red" }, reason: "x" }] });
  assert.equal(r.ok, false);
});

const full = { legibility: 20, focus: 15, faithful: 15, brand: 15, distinct: 10, ai_look: 15, technical: 10 };

test("rubric passes at 80 and above with no blocking finding", () => {
  assert.equal(judge(THUMBNAIL_RUBRIC_V1, { scores: full, findings: [], revisionsSoFar: 0 }).verdict, "pass");
});

test("a blocking finding sends work back regardless of score", () => {
  const r = judge(THUMBNAIL_RUBRIC_V1, { scores: full, findings: ["face_altered"], revisionsSoFar: 0 });
  assert.equal(r.verdict, "revise");
  assert.deepEqual(r.blocking, ["face_altered"]);
});

test("after two automatic revisions the work goes to a person", () => {
  const low = { ...full, distinct: 0, focus: 0 }; // 75 points
  assert.equal(judge(THUMBNAIL_RUBRIC_V1, { scores: low, findings: [], revisionsSoFar: 2 }).verdict, "needs_human");
});

test("machine checks", () => {
  assert.ok(Math.abs(contrastRatio("#000000", "#FFFFFF") - 21) < 1e-9);
  assert.equal(displayedTextPx(96, 1280, 168), 12.6);
  assert.equal(overlapsDurationBadge({ x: 1100, y: 640, w: 120, h: 60 }, { w: 1280, h: 720 }), true);
  assert.equal(overlapsDurationBadge({ x: 48, y: 120, w: 620, h: 300 }, { w: 1280, h: 720 }), false);
});

test("cost uses the cache-read price for cached input", () => {
  const price = { provider: "anthropic", model: "claude-opus-5-5", inputPerMTok: 4, outputPerMTok: 20, cacheReadPerMTok: 0.2 };
  const c = costUsd(price, { inputTokens: 20_000, cacheReadTokens: 10_000, outputTokens: 5_000 });
  assert.ok(Math.abs(c - (0.04 + 0.002 + 0.1)) < 1e-9);
});

test("budget check stops a call that would exceed the limit", () => {
  assert.throws(() => checkBudget("project", 5, 4.9, 0.2), BudgetExceeded);
  assert.doesNotThrow(() => checkBudget("project", 5, 4.5, 0.2));
});
