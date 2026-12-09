// Fonts the renderer can draw with (loaded in lib/fonts.ts). A brand picks from this list.
export const FONT_CATALOG = [
  { family: "Noto Sans JP", label: "Noto Sans JP（標準のゴシック。太さ400/700/900）" },
  { family: "Dela Gothic One", label: "Dela Gothic One（極太の見出し用）" },
  { family: "Zen Maru Gothic", label: "Zen Maru Gothic（やわらかい丸ゴシック）" },
] as const;
export const FONT_FAMILIES: readonly string[] = FONT_CATALOG.map((f) => f.family);
