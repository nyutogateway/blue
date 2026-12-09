// Thumbnail rubric v1 (draft: the director confirms it in Phase 0).
// Scores guide the order of human review; they never replace the final human approval.

export type ReviewerKind = "machine" | "ai" | "machine+ai";

export interface Criterion {
  key: string;
  label: string;
  points: number;
  by: ReviewerKind;
  /** Any of these findings sends the work back regardless of the total. */
  blocking: readonly string[];
}

export const THUMBNAIL_RUBRIC_V1 = {
  genre: "youtube_thumbnail",
  version: 1,
  passScore: 80,
  maxAutoRevisions: 2,
  criteria: [
    { key: "legibility", label: "可読性（スマホ一覧サイズ）", points: 20, by: "machine", blocking: ["text_too_small"] },
    { key: "focus", label: "主役の明確さ", points: 15, by: "machine+ai", blocking: [] },
    { key: "faithful", label: "動画内容との一致", points: 15, by: "ai", blocking: ["claim_without_source"] },
    { key: "brand", label: "ブランド整合性", points: 15, by: "machine+ai", blocking: ["unregistered_font", "banned_expression"] },
    { key: "distinct", label: "競合との差別化", points: 10, by: "ai", blocking: [] },
    { key: "ai_look", label: "AI感の有無", points: 15, by: "machine+ai", blocking: ["face_altered", "garbled_text"] },
    { key: "technical", label: "技術品質", points: 10, by: "machine", blocking: ["key_element_under_duration_badge"] },
  ] satisfies Criterion[],
} as const;

export const BANNER_RUBRIC_V1 = {
  genre: "banner",
  version: 1,
  passScore: 80,
  maxAutoRevisions: 2,
  criteria: [
    { key: "legibility", label: "可読性（スマホ表示サイズ）", points: 20, by: "machine", blocking: ["text_too_small"] },
    { key: "message", label: "一目で何の広告か分かるか", points: 15, by: "ai", blocking: [] },
    { key: "offer", label: "行動のきっかけ（条件・ボタン）", points: 15, by: "ai", blocking: ["claim_without_source", "unsupported_superlative"] },
    { key: "brand", label: "ブランド整合性", points: 15, by: "machine+ai", blocking: ["unregistered_font", "banned_expression"] },
    { key: "distinct", label: "競合との差別化", points: 10, by: "ai", blocking: [] },
    { key: "ai_look", label: "AI感の有無", points: 15, by: "machine+ai", blocking: ["face_altered", "garbled_text"] },
    { key: "technical", label: "技術品質", points: 10, by: "machine", blocking: ["under_platform_ui"] },
  ] satisfies Criterion[],
} as const;

export const LP_RUBRIC_V1 = {
  genre: "lp",
  version: 1,
  passScore: 80,
  maxAutoRevisions: 2,
  criteria: [
    { key: "clarity", label: "3秒で何のページか分かるか", points: 20, by: "ai", blocking: [] },
    { key: "offer", label: "申し込みまでの導線", points: 15, by: "machine+ai", blocking: ["missing_cta", "unsafe_link"] },
    { key: "proof", label: "根拠と信頼性", points: 15, by: "machine+ai", blocking: ["claim_without_source", "testimonial_without_consent", "unsupported_superlative"] },
    { key: "brand", label: "ブランド整合性", points: 15, by: "machine+ai", blocking: ["unregistered_font", "banned_expression"] },
    { key: "flow", label: "構成と読みやすさ", points: 10, by: "ai", blocking: [] },
    { key: "ai_look", label: "AI感の有無", points: 15, by: "machine+ai", blocking: [] },
    { key: "technical", label: "スマホ表示とアクセシビリティ", points: 10, by: "machine", blocking: ["low_contrast"] },
  ] satisfies Criterion[],
} as const;

export const SITE_RUBRIC_V1 = {
  genre: "site",
  version: 1,
  passScore: 80,
  maxAutoRevisions: 2,
  criteria: [
    { key: "clarity", label: "トップで何の会社・店か分かるか", points: 20, by: "ai", blocking: [] },
    { key: "navigation", label: "ページ構成と導線", points: 15, by: "machine+ai", blocking: ["missing_cta", "unsafe_link"] },
    { key: "proof", label: "根拠と信頼性", points: 15, by: "machine+ai", blocking: ["claim_without_source", "testimonial_without_consent", "unsupported_superlative"] },
    { key: "brand", label: "ブランド整合性", points: 15, by: "machine+ai", blocking: ["unregistered_font", "banned_expression"] },
    { key: "content", label: "各ページの中身", points: 10, by: "ai", blocking: [] },
    { key: "ai_look", label: "AI感の有無", points: 15, by: "machine+ai", blocking: [] },
    { key: "technical", label: "スマホ表示とアクセシビリティ", points: 10, by: "machine", blocking: ["low_contrast"] },
  ] satisfies Criterion[],
} as const;

export type Rubric = { passScore: number; maxAutoRevisions: number; criteria: readonly Criterion[] };

export type Verdict = "pass" | "revise" | "needs_human";

export interface Scored {
  scores: Record<string, number>;
  findings: string[];
  revisionsSoFar: number;
}

/** Combine criterion scores into a verdict. */
export function judge(rubric: Rubric, r: Scored): { total: number; verdict: Verdict; blocking: string[] } {
  const total = rubric.criteria.reduce((sum, c) => {
    const s = r.scores[c.key];
    if (s === undefined) throw new Error(`missing score for ${c.key}`);
    if (s < 0 || s > c.points) throw new Error(`score for ${c.key} must be 0..${c.points}`);
    return sum + s;
  }, 0);
  const blockingKeys = new Set<string>(rubric.criteria.flatMap((c) => [...c.blocking]));
  const blocking = r.findings.filter((f) => blockingKeys.has(f));
  const failing = blocking.length > 0 || total < rubric.passScore;
  if (!failing) return { total, verdict: "pass", blocking };
  // Stop the loop instead of spending more: hand over to a person.
  return { total, verdict: r.revisionsSoFar >= rubric.maxAutoRevisions ? "needs_human" : "revise", blocking };
}

// ---------------------------------------------------------------------------
// Machine checks that need no model
// ---------------------------------------------------------------------------

/** WCAG relative luminance contrast ratio between two #RRGGBB colors. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Height in CSS px that a text of `fontSizePx` on a `canvasWidth` canvas has when the
 * thumbnail is shown `displayWidth` px wide (e.g. about 168 px in a phone's related-videos list).
 */
export function displayedTextPx(fontSizePx: number, canvasWidth: number, displayWidth: number): number {
  return (fontSizePx * displayWidth) / canvasWidth;
}

/** The duration badge sits in the bottom-right corner; keep key elements out of it. */
export function overlapsDurationBadge(
  box: { x: number; y: number; w: number; h: number },
  canvas: { w: number; h: number },
): boolean {
  // Badge zone: right 18% x bottom 14% of the frame (to be calibrated on real screenshots).
  const zx = canvas.w * 0.82;
  const zy = canvas.h * 0.86;
  return box.x + box.w > zx && box.y + box.h > zy;
}
