import { test } from "node:test";
import assert from "node:assert/strict";
import { Page, applyPageEdits } from "../src/page.ts";
import { pageCheck } from "../src/checks.ts";
import { renderPageHtml } from "../src/render-page.ts";

const brand = { colors: ["#1A1A1A", "#F2C230", "#FFFFFF", "#F5F3EE", "#5A5A5A"], fonts: ["Noto Sans JP"] };
const page = Page.parse({
  schema: "page/1",
  meta: { title: "はじめての新NISA講座", description: "月3万円からの積立を、90分で設定まで終える講座です。" },
  theme: { background: "#FFFFFF", text: "#1A1A1A", muted: "#5A5A5A", accent: "#1A1A1A", accentText: "#FFFFFF", surface: "#F5F3EE", headingFont: "Noto Sans JP", bodyFont: "Noto Sans JP" },
  sections: [
    { id: "hero", type: "hero", headline: "90分で、積立の設定まで", sub: "口座開設から銘柄選びまで、画面を見ながら一緒に進めます。", cta: { label: "日程を見る", href: "https://example.com/apply" } },
    { id: "faq", type: "faq", heading: "よくある質問", items: [{ q: "初心者でも大丈夫？", a: "はい。" }, { q: "費用は？", a: "3,000円です。" }], locks: ["copy"] },
    { id: "cta", type: "cta", heading: "次の日程", cta: { label: "申し込む", href: "https://example.com/apply" } },
  ],
});

test("a clean page passes the machine check", () => {
  const r = pageCheck(page, brand);
  assert.deepEqual(r.findings, []);
});

test("page check flags hype, missing CTA, low contrast and unregistered fonts", () => {
  const bad = Page.parse({
    ...page,
    theme: { ...page.theme, accentText: "#F5F3EE", accent: "#FFFFFF", headingFont: "Comic Sans" },
    sections: [{ ...page.sections[0], headline: "絶対に儲かる🚀" }, page.sections[1], { id: "t", type: "text", heading: "未来を切り拓く", body: "本文" }],
  });
  const codes = pageCheck(bad, brand).findings;
  for (const c of ["unsupported_superlative", "missing_cta", "low_contrast", "unregistered_font", "emoji", "empty_phrase"]) assert.ok(codes.includes(c), c);
});

test("page links must be https, mailto, tel or anchors", () => {
  const r = Page.safeParse({ ...page, sections: [{ ...page.sections[0], cta: { label: "x", href: "javascript:alert(1)" } }, ...page.sections.slice(1)] });
  assert.equal(r.success, false);
});

test("page edits honour copy locks and the director's selection", () => {
  const locked = applyPageEdits(page, { edits: [{ sectionId: "faq", set: { heading: "Q&A" }, reason: "x" }] });
  assert.equal(locked.ok, false);
  const outside = applyPageEdits(page, { edits: [{ sectionId: "cta", set: { heading: "今すぐ" }, reason: "x" }] }, { editableSectionIds: ["hero"] });
  assert.equal(outside.ok, false);
  const fine = applyPageEdits(page, { edits: [{ sectionId: "hero", set: { headline: "90分で設定まで" }, reason: "短く" }] }, { editableSectionIds: ["hero"] });
  assert.ok(fine.ok && fine.page.sections[0].type === "hero" && fine.page.sections[0].headline === "90分で設定まで");
});

test("page renderer escapes text and has no script", () => {
  const p = Page.parse({ ...page, meta: { ...page.meta, title: "<script>x</script>" } });
  const html = renderPageHtml(p);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});
