// Output formats for scene documents (thumbnails and banners): canvas size, where people see it,
// and the measurements the machine checks use. One place, so checks, previews and exports agree.

export interface SceneFormat {
  id: string;
  genre: "youtube_thumbnail" | "banner";
  label: string;
  w: number;
  h: number;
  /** Width in CSS px at which people most often see it small (the check measures text there). */
  smallWidth: number;
  smallLabel: string;
  /** Below this displayed height text stops being readable at a glance. */
  minTextPx: number;
  maxChars: number;
  /** YouTube draws the duration badge bottom-right. */
  badge: boolean;
  /** Bands the platform covers with its own UI, in canvas px. Text must stay out. */
  unsafe?: { top: number; bottom: number };
  /** Other sizes this format is usually delivered with, shown in the app as preview widths. */
  previewWidths: number[];
}

export const SCENE_FORMATS: Record<string, SceneFormat> = {
  youtube_thumbnail: {
    id: "youtube_thumbnail",
    genre: "youtube_thumbnail",
    label: "YouTubeサムネイル 1280×720",
    w: 1280,
    h: 720,
    smallWidth: 168,
    smallLabel: "スマホ一覧（168px）",
    minTextPx: 8,
    maxChars: 24,
    badge: true,
    previewWidths: [168, 246, 360],
  },
  banner_square: {
    id: "banner_square",
    genre: "banner",
    label: "正方形 1080×1080（Instagram・Xフィード）",
    w: 1080,
    h: 1080,
    smallWidth: 343,
    smallLabel: "スマホのフィード（343px）",
    minTextPx: 11,
    maxChars: 30,
    badge: false,
    previewWidths: [343],
  },
  banner_portrait: {
    id: "banner_portrait",
    genre: "banner",
    label: "縦長 1080×1350（Instagramフィード）",
    w: 1080,
    h: 1350,
    smallWidth: 343,
    smallLabel: "スマホのフィード（343px）",
    minTextPx: 11,
    maxChars: 30,
    badge: false,
    previewWidths: [343],
  },
  banner_story: {
    id: "banner_story",
    genre: "banner",
    label: "ストーリーズ 1080×1920",
    w: 1080,
    h: 1920,
    smallWidth: 390,
    smallLabel: "スマホ全画面（390px）",
    minTextPx: 11,
    maxChars: 40,
    badge: false,
    // Profile row at the top and the reply bar at the bottom cover these bands.
    unsafe: { top: 250, bottom: 340 },
    previewWidths: [390],
  },
  banner_landscape: {
    id: "banner_landscape",
    genre: "banner",
    label: "横長 1200×628（X・Facebook・OGP）",
    w: 1200,
    h: 628,
    smallWidth: 343,
    smallLabel: "スマホのタイムライン（343px）",
    minTextPx: 11,
    maxChars: 30,
    badge: false,
    previewWidths: [343],
  },
  banner_rectangle: {
    id: "banner_rectangle",
    genre: "banner",
    label: "ディスプレイ広告 300×250",
    w: 300,
    h: 250,
    smallWidth: 300,
    smallLabel: "実寸（300px）",
    minTextPx: 11,
    maxChars: 24,
    badge: false,
    previewWidths: [300],
  },
};

export const BANNER_FORMATS = Object.values(SCENE_FORMATS).filter((f) => f.genre === "banner");

/** The format a canvas belongs to; thumbnails if nothing else matches the size. */
export function formatFor(canvas: { w: number; h: number }, hint?: string): SceneFormat {
  if (hint && SCENE_FORMATS[hint] && SCENE_FORMATS[hint].w === canvas.w && SCENE_FORMATS[hint].h === canvas.h) return SCENE_FORMATS[hint];
  return Object.values(SCENE_FORMATS).find((f) => f.w === canvas.w && f.h === canvas.h) ?? SCENE_FORMATS.youtube_thumbnail;
}
