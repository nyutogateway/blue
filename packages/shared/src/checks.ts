// Machine checks on a scene: cheap, deterministic, run before any AI review and again after every edit.
import { contrastRatio, displayedTextPx, overlapsDurationBadge } from "./rubric.ts";
import type { Layer, Scene } from "./scene.ts";
import { formatFor, type SceneFormat } from "./formats.ts";
import { pageTexts, type Page, type Section, type Theme } from "./page.ts";
import type { Site } from "./site.ts";

export interface BrandContext {
  colors: string[]; // registered brand colours (#RRGGBB)
  fonts: string[]; // registered font families
  banned?: string[]; // phrases the brand forbids (from must_not rules)
}

export interface Issue {
  layerId: string | null;
  criterion: "legibility" | "brand" | "technical" | "ai_look";
  code: string;
  problem: string;
  blocking: boolean;
}

export interface MachineResult {
  issues: Issue[];
  findings: string[]; // codes, for judge()
  scores: { legibility: number; technical: number };
}

// Pure black and white are always allowed; they are not "brand colours" but they are never off-brand.
const NEUTRALS = new Set(["#000000", "#FFFFFF"]);

type Box = { x: number; y: number; w: number; h: number };
const contains = (outer: Box, inner: Box) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

/** The colour directly behind a layer: the topmost filled shape below it that covers it, else the canvas colour. */
function colourBehind(scene: Scene, index: number): string | null {
  const target = scene.layers[index];
  for (let i = index - 1; i >= 0; i--) {
    const l = scene.layers[i];
    if (l.hidden) continue;
    if (!contains(l, target)) continue;
    if (l.type === "shape" && l.fill && l.opacity >= 0.95) return l.fill;
    if (l.type === "image") return null; // photo behind: contrast needs pixels, the AI reviewer judges it
  }
  return "color" in scene.canvas.background ? scene.canvas.background.color : null;
}

function coloursOf(l: Layer): string[] {
  if (l.type === "text") return [l.fill, ...(l.stroke ? [l.stroke.color] : []), ...l.emphasis.map((e) => e.fill)];
  if (l.type === "shape") return [...(l.fill ? [l.fill] : []), ...(l.stroke ? [l.stroke.color] : [])];
  return [];
}

export function machineCheck(scene: Scene, brand: BrandContext, format: SceneFormat = formatFor(scene.canvas)): MachineResult {
  const issues: Issue[] = [];
  const palette = new Set([...brand.colors.map((c) => c.toUpperCase()), ...NEUTRALS]);
  const fonts = new Set(brand.fonts);
  let totalChars = 0;

  scene.layers.forEach((l, i) => {
    if (l.hidden) return;

    if (l.x < 0 || l.y < 0 || l.x + l.w > scene.canvas.w || l.y + l.h > scene.canvas.h) {
      // Photos may bleed off the edge on purpose; text and shapes may not.
      if (l.type !== "image") {
        issues.push({ layerId: l.id, criterion: "technical", code: "out_of_frame", problem: "枠の外にはみ出しています", blocking: false });
      }
    }

    for (const c of coloursOf(l)) {
      if (!palette.has(c.toUpperCase())) {
        issues.push({ layerId: l.id, criterion: "brand", code: "off_brand_color", problem: `ブランドに登録されていない色 ${c} を使っています`, blocking: false });
      }
    }

    if (l.type === "text") {
      totalChars += [...l.text.replace(/\s/g, "")].length;
      for (const w of SUPERLATIVES) {
        if (l.text.includes(w)) issues.push({ layerId: l.id, criterion: "brand", code: "unsupported_superlative", problem: `「${w}」は根拠なしに使えない表現です`, blocking: true });
      }
      for (const w of brand.banned ?? []) {
        if (w && l.text.includes(w)) issues.push({ layerId: l.id, criterion: "brand", code: "banned_expression", problem: `ブランドで禁止された表現「${w}」があります`, blocking: true });
      }
      if (EMOJI.test(l.text)) issues.push({ layerId: l.id, criterion: "ai_look", code: "emoji", problem: "絵文字が入っています", blocking: false });
      const shown = displayedTextPx(l.font.size, scene.canvas.w, format.smallWidth);
      if (shown < format.minTextPx) {
        issues.push({
          layerId: l.id,
          criterion: "legibility",
          code: "text_too_small",
          problem: `${format.smallLabel}で文字の高さが約${shown.toFixed(1)}pxになり、読めません（${format.minTextPx}px以上が必要）`,
          blocking: true,
        });
      }
      if (!fonts.has(l.font.family)) {
        issues.push({ layerId: l.id, criterion: "brand", code: "unregistered_font", problem: `登録されていないフォント「${l.font.family}」です`, blocking: true });
      }
      // With a stroke the stroke carries the contrast; otherwise compare with what is behind.
      const against = l.stroke && l.stroke.width >= 4 ? l.stroke.color : colourBehind(scene, i);
      if (against) {
        const ratio = contrastRatio(l.fill, against);
        if (ratio < 3) {
          issues.push({
            layerId: l.id,
            criterion: "legibility",
            code: "low_contrast",
            problem: `文字と背景のコントラスト比が ${ratio.toFixed(1)} しかありません（3以上が必要）`,
            blocking: false,
          });
        }
      }
    }

    // Text only: a person's photo usually reaches the bottom-right corner with the body, not the face.
    // Whether a face sits under the badge needs the pixels, so the AI reviewer judges photos.
    if (l.type === "text" && format.unsafe && (l.y < format.unsafe.top || l.y + l.h > scene.canvas.h - format.unsafe.bottom)) {
      issues.push({
        layerId: l.id,
        criterion: "technical",
        code: "under_platform_ui",
        problem: "上下の、アプリの表示（プロフィール欄や返信欄）に隠れる帯にかかっています",
        blocking: true,
      });
    }

    if (l.type === "text" && format.badge && overlapsDurationBadge(l, scene.canvas)) {
      issues.push({
        layerId: l.id,
        criterion: "technical",
        code: "key_element_under_duration_badge",
        problem: "右下の再生時間表示に隠れる位置にあります",
        blocking: true,
      });
    }
  });

  if (totalChars > format.maxChars) {
    issues.push({ layerId: null, criterion: "legibility", code: "too_much_text", problem: `文字が${totalChars}字あります。一瞬で読める量（${format.maxChars}字以内）に絞ってください`, blocking: false });
  }

  const deduct = (criterion: Issue["criterion"], max: number) =>
    Math.max(0, max - issues.filter((x) => x.criterion === criterion).reduce((s, x) => s + (x.blocking ? max : 4), 0));

  return {
    issues,
    findings: [...new Set(issues.map((x) => x.code))],
    scores: { legibility: deduct("legibility", 20), technical: deduct("technical", 10) },
  };
}

// ---------------------------------------------------------------------------
// Landing pages
// ---------------------------------------------------------------------------
export interface PageIssue {
  sectionId: string | null;
  criterion: "offer" | "proof" | "brand" | "ai_look" | "technical" | "clarity" | "flow";
  code: string;
  problem: string;
  blocking: boolean;
}

// Words that promise too much. Allowed only when a brand rule says so and a source backs it (the director decides).
const SUPERLATIVES = ["絶対", "必ず儲", "確実に儲", "100%", "１００％", "最強", "業界No.1", "業界ナンバーワン", "日本一", "世界一", "世界初", "完全無料で稼"];
// Common in machine-written copy and empty of meaning.
const EMPTY_PHRASES = ["未来を切り拓", "新しい価値を創造", "あなたの可能性", "次のステージへ", "革新的なソリューション", "シームレスな"];
const EMOJI = /\p{Extended_Pictographic}/u;

function themeIssues(t: Theme, brand: BrandContext): PageIssue[] {
  const issues: PageIssue[] = [];
  const palette = new Set([...brand.colors.map((c) => c.toUpperCase()), "#000000", "#FFFFFF"]);
  const fonts = new Set(brand.fonts);
  for (const [k, c] of Object.entries({ background: t.background, text: t.text, muted: t.muted, accent: t.accent, accentText: t.accentText, surface: t.surface })) {
    if (!palette.has(c.toUpperCase())) issues.push({ sectionId: null, criterion: "brand", code: "off_brand_color", problem: `テーマの${k}にブランド外の色 ${c} を使っています`, blocking: false });
  }
  for (const f of [t.headingFont, t.bodyFont]) {
    if (!fonts.has(f)) issues.push({ sectionId: null, criterion: "brand", code: "unregistered_font", problem: `登録されていないフォント「${f}」です`, blocking: true });
  }
  const pairs: [string, string, string, number][] = [
    ["本文と背景", t.text, t.background, 4.5],
    ["本文と交互の背景", t.text, t.surface, 4.5],
    ["補足文字と背景", t.muted, t.background, 4.5],
    ["ボタンの文字と色", t.accentText, t.accent, 4.5],
  ];
  for (const [what, a, b, min] of pairs) {
    const r = contrastRatio(a, b);
    if (r < min) issues.push({ sectionId: null, criterion: "technical", code: "low_contrast", problem: `${what}のコントラスト比が ${r.toFixed(1)} です（${min}以上が必要）`, blocking: true });
  }
  return issues;
}

function copyIssues(texts: { sectionId: string; text: string }[], banned: string[]): PageIssue[] {
  const issues: PageIssue[] = [];
  for (const { sectionId, text } of texts) {
    for (const w of SUPERLATIVES) {
      if (text.includes(w)) issues.push({ sectionId, criterion: "proof", code: "unsupported_superlative", problem: `「${w}」は根拠なしに使えない表現です`, blocking: true });
    }
    for (const w of banned) {
      if (w && text.includes(w)) issues.push({ sectionId, criterion: "brand", code: "banned_expression", problem: `ブランドで禁止された表現「${w}」があります`, blocking: true });
    }
    for (const w of EMPTY_PHRASES) {
      if (text.includes(w)) issues.push({ sectionId, criterion: "ai_look", code: "empty_phrase", problem: `「${w}」は中身のない決まり文句です。具体的な事実に置き換えてください`, blocking: false });
    }
    if (EMOJI.test(text)) issues.push({ sectionId, criterion: "ai_look", code: "emoji", problem: "絵文字が入っています", blocking: false });
  }
  return issues;
}

function linkIssues(sections: Section[], pageSlugs: Set<string> | null): PageIssue[] {
  const issues: PageIssue[] = [];
  for (const s of sections) {
    if (!("cta" in s)) continue;
    if (s.cta.href === "#") issues.push({ sectionId: s.id, criterion: "offer", code: "placeholder_link", problem: "ボタンのリンク先が仮（#）のままです", blocking: false });
    if (s.cta.href.startsWith("page:") && !pageSlugs?.has(s.cta.href.slice(5))) {
      issues.push({ sectionId: s.id, criterion: "offer", code: "unsafe_link", problem: `リンク先のページ「${s.cta.href.slice(5)}」がありません`, blocking: true });
    }
  }
  return issues;
}

function finish(issues: PageIssue[]) {
  const technical = Math.max(0, 10 - issues.filter((i) => i.criterion === "technical").reduce((s, i) => s + (i.blocking ? 10 : 3), 0));
  const unique = new Map(issues.map((i) => [`${i.sectionId}|${i.code}|${i.problem}`, i]));
  const list = [...unique.values()];
  return { issues: list, findings: [...new Set(list.map((i) => i.code))], scores: { technical } };
}

export function pageCheck(page: Page, brand: BrandContext): { issues: PageIssue[]; findings: string[]; scores: { technical: number } } {
  const issues = themeIssues(page.theme, brand);
  const hero = page.sections[0];
  if (hero.type === "hero" && [...hero.headline].length > 28) {
    issues.push({ sectionId: hero.id, criterion: "clarity", code: "long_headline", problem: "見出しが長く、最初の画面で一度に読めません（28字以内が目安）", blocking: false });
  }
  if (!page.sections.slice(1).some((s) => s.type === "cta")) {
    issues.push({ sectionId: null, criterion: "offer", code: "missing_cta", problem: "最後まで読んだ人のための申し込みの区切り（CTA）がありません", blocking: true });
  }
  issues.push(...linkIssues(page.sections, null), ...copyIssues(pageTexts(page), brand.banned ?? []));
  return finish(issues);
}

export function siteCheck(site: Site, brand: BrandContext): { issues: PageIssue[]; findings: string[]; scores: { technical: number } } {
  const issues = themeIssues(site.theme, brand);
  const slugs = new Set(site.pages.map((p) => p.slug));
  const home = site.pages[0];
  const hero = home.sections[0];
  if (hero.type === "hero" && [...hero.headline].length > 28) {
    issues.push({ sectionId: hero.id, criterion: "clarity", code: "long_headline", problem: "トップの見出しが長く、最初の画面で一度に読めません（28字以内が目安）", blocking: false });
  }
  // A site needs a way to get in touch: a contact section somewhere, and the home page pointing to it.
  if (!site.pages.some((p) => p.sections.some((s) => s.type === "cta"))) {
    issues.push({ sectionId: null, criterion: "offer", code: "missing_cta", problem: "問い合わせ・申し込みの区切り（CTA）がどのページにもありません", blocking: true });
  }
  for (const p of site.pages) {
    issues.push(...linkIssues(p.sections, slugs), ...copyIssues(pageTexts({ meta: p.meta, sections: p.sections }), brand.banned ?? []));
    if (p.slug !== "index" && p.sections.length < 2) {
      issues.push({ sectionId: p.sections[0]?.id ?? null, criterion: "flow", code: "thin_page", problem: `「${p.navLabel}」のページが1区切りしかなく、内容が薄く見えます`, blocking: false });
    }
  }
  issues.push(...copyIssues([{ sectionId: "footer", text: site.footer.text }, { sectionId: "site", text: site.siteName }], brand.banned ?? []));
  return finish(issues);
}
