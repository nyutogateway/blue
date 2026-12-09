import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, applyEdits } from "../src/scene.ts";
import { machineCheck } from "../src/checks.ts";
import { SCENE_FORMATS, formatFor } from "../src/formats.ts";
import { renderSceneSvg } from "../src/render.ts";
import { Site, applySiteEdits } from "../src/site.ts";
import { siteCheck } from "../src/checks.ts";
import { renderSiteHtml } from "../src/render-site.ts";
import { createZip, crc32 } from "../src/zip.ts";

const brand = { colors: ["#1A1A1A", "#F2C230", "#FFFFFF", "#F5F3EE", "#5A5A5A"], fonts: ["Noto Sans JP"] };
const text = (id: string, y: number, size: number, t = "月3万円で20年") => ({
  id, type: "text", x: 80, y, w: 920, h: size * 1.3, text: t, font: { family: "Noto Sans JP", weight: 900, size }, fill: "#FFFFFF",
});
const story = (y: number) =>
  Scene.parse({ schema: "scene/1", canvas: { w: 1080, h: 1920, background: { color: "#1A1A1A" } }, template: { id: "t", version: 1 }, layers: [text("head", y, 96)] });

test("formats are found by canvas size", () => {
  assert.equal(formatFor({ w: 1080, h: 1920 }).id, "banner_story");
  assert.equal(formatFor({ w: 1280, h: 720 }).id, "youtube_thumbnail");
});

test("story banners keep text out of the app's UI bands", () => {
  assert.ok(machineCheck(story(100), brand).findings.includes("under_platform_ui"));
  assert.ok(!machineCheck(story(800), brand).findings.includes("under_platform_ui"));
});

test("banner legibility is measured at the banner's own display width", () => {
  const small = Scene.parse({ schema: "scene/1", canvas: { w: 1200, h: 628, background: { color: "#1A1A1A" } }, template: { id: "t", version: 1 }, layers: [text("t", 200, 30)] });
  // 30 px on a 1200 px canvas shown 343 px wide is about 8.6 px: too small for a banner (11 px).
  assert.ok(machineCheck(small, brand).findings.includes("text_too_small"));
  // The thumbnail rule (8 px at 168) would not apply the badge here.
  assert.ok(!machineCheck(small, brand).findings.includes("key_element_under_duration_badge"));
});

test("scene copy is checked for hype and banned phrases", () => {
  const s = story(800);
  const hyped = Scene.parse({ ...s, layers: [text("head", 800, 96, "絶対に儲かる")] });
  assert.ok(machineCheck(hyped, brand).findings.includes("unsupported_superlative"));
  assert.ok(machineCheck(s, { ...brand, banned: ["20年"] }).findings.includes("banned_expression"));
});

const photo = Scene.parse({
  schema: "scene/1",
  canvas: { w: 1280, h: 720, background: { color: "#1A1A1A" } },
  template: { id: "t", version: 1 },
  layers: [
    { id: "person", type: "image", x: 700, y: 0, w: 580, h: 720, assetId: "11111111-1111-4111-8111-111111111111", locks: ["face"], frame: { zoom: 1.4, focusX: 0.5, focusY: 0.2 }, adjust: { brightness: 0.1, warmth: 0.05 } },
    text("head", 80, 100),
  ],
});

test("photos can be framed and colour-corrected without touching pixels", () => {
  const svg = renderSceneSvg(photo, { assetUrls: { "11111111-1111-4111-8111-111111111111": "data:image/png;base64,AA==" } });
  assert.match(svg, /clipPath id="person-clip"/);
  assert.match(svg, /filter id="person-adjust"/);
  assert.match(svg, /<image filter="url\(#person-adjust\)"/);
});

test("colour correction is bounded and face-locked photos keep their image", () => {
  assert.equal(Scene.safeParse({ ...photo, layers: [{ ...photo.layers[0], adjust: { brightness: 0.8 } }, photo.layers[1]] }).success, false);
  const swap = applyEdits(photo, { edits: [{ layerId: "person", set: { assetId: "22222222-2222-4222-8222-222222222222" }, reason: "x" }] });
  assert.equal(swap.ok, false);
  const warm = applyEdits(photo, { edits: [{ layerId: "person", set: { adjust: { warmth: 0.1 } }, reason: "肌の色を合わせる" }] });
  assert.equal(warm.ok, true);
});

const theme = { background: "#FFFFFF", text: "#1A1A1A", muted: "#5A5A5A", accent: "#1A1A1A", accentText: "#FFFFFF", surface: "#F5F3EE", headingFont: "Noto Sans JP", bodyFont: "Noto Sans JP" };
const site = Site.parse({
  schema: "site/1",
  siteName: "マネーの教室",
  theme,
  footer: { text: "マネーの教室 東京都千代田区" },
  pages: [
    { slug: "index", navLabel: "トップ", meta: { title: "マネーの教室", description: "お金の基本を90分で。" }, sections: [
      { id: "hero", type: "hero", headline: "お金の基本を、90分で", sub: "少人数のオンライン講座です。", cta: { label: "講座を見る", href: "page:courses" } },
      { id: "about", type: "text", heading: "教室について", body: "2019年から講座を開いています。" },
    ] },
    { slug: "courses", navLabel: "講座", meta: { title: "講座一覧", description: "開催中の講座です。" }, sections: [
      { id: "list", type: "features", heading: "講座", items: [{ title: "新NISA入門", body: "90分" }, { title: "家計の見直し", body: "60分" }] },
      { id: "contact", type: "cta", heading: "申し込み", cta: { label: "申し込む", href: "https://example.com/apply" } },
    ] },
  ],
});

test("a site links its pages and passes the machine check", () => {
  assert.deepEqual(siteCheck(site, brand).findings, []);
  const html = renderSiteHtml(site, "index");
  assert.match(html, /href="courses.html"/);
  assert.match(html, /aria-current="page"/);
});

test("site links to missing pages are refused", () => {
  const r = Site.safeParse({ ...site, pages: [{ ...site.pages[0], sections: [{ ...site.pages[0].sections[0], cta: { label: "x", href: "page:nowhere" } }] }, site.pages[1]] });
  assert.equal(r.success, false);
});

test("site edits reach sections on any page and honour the selection", () => {
  const ok = applySiteEdits(site, { edits: [{ sectionId: "contact", set: { heading: "お申し込み" }, reason: "x" }] });
  assert.equal(ok.ok, true);
  const outside = applySiteEdits(site, { edits: [{ sectionId: "about", set: { heading: "x" }, reason: "x" }] }, { editableSectionIds: ["contact"] });
  assert.equal(outside.ok, false);
});

test("zip holds the files byte for byte", () => {
  const data = new TextEncoder().encode("<!doctype html><p>こんにちは</p>");
  const zip = createZip([{ name: "index.html", data }]);
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(14, true), crc32(data));
  const nameLen = view.getUint16(26, true);
  assert.deepEqual(zip.slice(30 + nameLen, 30 + nameLen + data.length), data);
  assert.throws(() => createZip([{ name: "../x", data }]));
});

test("format catalog sizes are positive", () => {
  for (const f of Object.values(SCENE_FORMATS)) assert.ok(f.w > 0 && f.h > 0 && f.smallWidth > 0);
});

test("cover crop follows the focus point", async () => {
  const scene = Scene.parse({
    schema: "scene/1", canvas: { w: 400, h: 400, background: { color: "#FFFFFF" } }, template: { id: "t", version: 1 },
    layers: [{ id: "p", type: "image", x: 0, y: 0, w: 400, h: 200, assetId: "00000000-0000-4000-8000-000000000001", fit: "cover", locks: ["face"], frame: { zoom: 1, focusX: 0.5, focusY: 0 } }],
  });
  const svg = renderSceneSvg(scene, { assetUrls: { "00000000-0000-4000-8000-000000000001": "data:image/png;base64,AA==" } });
  assert.match(svg, /preserveAspectRatio="xMidYMin slice"/);
});
