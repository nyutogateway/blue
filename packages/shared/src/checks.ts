// Machine checks on a scene: cheap, deterministic, run before any AI review and again after every edit.
import { contrastRatio, displayedTextPx, overlapsDurationBadge } from "./rubric.ts";
import type { Layer, Scene } from "./scene.ts";

export interface BrandContext {
  colors: string[]; // registered brand colours (#RRGGBB)
  fonts: string[]; // registered font families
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

/** Width of a thumbnail in a phone's related-videos list, in CSS px. */
export const SMALL_DISPLAY_WIDTH = 168;
/** Below this displayed height Japanese text stops being readable at a glance. */
export const MIN_DISPLAYED_TEXT_PX = 8;
const MAX_TEXT_CHARS = 24;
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

export function machineCheck(scene: Scene, brand: BrandContext): MachineResult {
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
      const shown = displayedTextPx(l.font.size, scene.canvas.w, SMALL_DISPLAY_WIDTH);
      if (shown < MIN_DISPLAYED_TEXT_PX) {
        issues.push({
          layerId: l.id,
          criterion: "legibility",
          code: "text_too_small",
          problem: `スマホの一覧表示で文字の高さが約${shown.toFixed(1)}pxになり、読めません（${MIN_DISPLAYED_TEXT_PX}px以上が必要）`,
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
    if (l.type === "text" && overlapsDurationBadge(l, scene.canvas)) {
      issues.push({
        layerId: l.id,
        criterion: "technical",
        code: "key_element_under_duration_badge",
        problem: "右下の再生時間表示に隠れる位置にあります",
        blocking: true,
      });
    }
  });

  if (totalChars > MAX_TEXT_CHARS) {
    issues.push({ layerId: null, criterion: "legibility", code: "too_much_text", problem: `文字が${totalChars}字あります。一瞬で読める量（${MAX_TEXT_CHARS}字以内）に絞ってください`, blocking: false });
  }

  const deduct = (criterion: Issue["criterion"], max: number) =>
    Math.max(0, max - issues.filter((x) => x.criterion === criterion).reduce((s, x) => s + (x.blocking ? max : 4), 0));

  return {
    issues,
    findings: [...new Set(issues.map((x) => x.code))],
    scores: { legibility: deduct("legibility", 20), technical: deduct("technical", 10) },
  };
}
