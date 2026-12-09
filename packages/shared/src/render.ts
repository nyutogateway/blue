// Draws a scene document as an SVG string. One renderer for the app, the AI's preview and export,
// so what the director approves is exactly what gets delivered.
import type { Layer, Scene } from "./scene.ts";

type TextLayer = Extract<Layer, { type: "text" }>;

export interface RenderOptions {
  /** URLs (signed, or data: URLs) for the scene's assets, by asset id. A missing URL draws a placeholder. */
  assetUrls?: Record<string, string>;
  /** Draw YouTube's duration badge so the reviewer sees what it covers. */
  showBadge?: boolean;
  /** Outline these layers (e.g. those named in a review issue). */
  highlight?: string[];
  title?: string;
  /** Extra CSS inside the SVG, e.g. @font-face rules for headless rendering. */
  css?: string;
  /** Fixed pixel width; default is responsive (100% wide). */
  width?: number;
}

const FALLBACK_FONTS = `"Noto Sans JP", "Hiragino Sans", sans-serif`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));

export function renderSceneSvg(scene: Scene, opts: RenderOptions = {}): string {
  const { assetUrls = {}, showBadge = false, highlight = [], title, css, width } = opts;
  const { w, h, background } = scene.canvas;
  const marks = new Set(highlight);
  const out: string[] = [];
  const size = width ? `width="${width}" height="${Math.round((width * h) / w)}"` : `style="display:block;width:100%;height:auto"`;
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" ${size} role="img" aria-label="${esc(title ?? "サムネイル")}">`);
  if (css) out.push(`<style>${css}</style>`);

  out.push("<defs>");
  for (const l of scene.layers) {
    if (!("effects" in l)) continue;
    l.effects.forEach((e) => {
      if (e.type !== "shadow") return;
      out.push(
        `<filter id="${l.id}-shadow" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="${n(e.dx)}" dy="${n(e.dy)}" stdDeviation="${n(e.blur / 2)}" flood-color="${e.color}" flood-opacity="${n(e.opacity)}"/></filter>`,
      );
    });
  }
  out.push("</defs>");

  if ("color" in background) out.push(`<rect width="${w}" height="${h}" fill="${background.color}"/>`);
  else out.push(assetImage(assetUrls[background.assetId], 0, 0, w, h, "cover", "背景"));

  for (const l of scene.layers) if (!l.hidden) out.push(layerNode(l, assetUrls));

  for (const l of scene.layers) {
    if (!marks.has(l.id)) continue;
    out.push(`<rect x="${n(l.x)}" y="${n(l.y)}" width="${n(l.w)}" height="${n(l.h)}" fill="none" stroke="#E5484D" stroke-width="6" stroke-dasharray="18 10"/>`);
  }
  if (showBadge) out.push(durationBadge(w, h));
  out.push("</svg>");
  return out.join("");
}

function layerNode(l: Layer, assetUrls: Record<string, string>): string {
  const cx = l.x + l.w / 2;
  const cy = l.y + l.h / 2;
  const attrs = [
    l.rotation ? `transform="rotate(${n(l.rotation)} ${n(cx)} ${n(cy)})"` : "",
    l.opacity !== 1 ? `opacity="${n(l.opacity)}"` : "",
    "effects" in l && l.effects.some((e) => e.type === "shadow") ? `filter="url(#${l.id}-shadow)"` : "",
    `data-layer="${l.id}"`,
  ]
    .filter(Boolean)
    .join(" ");
  let body = "";
  if (l.type === "image") body = assetImage(assetUrls[l.assetId], l.x, l.y, l.w, l.h, l.fit, "写真");
  else if (l.type === "shape") body = shapeNode(l);
  else body = textNode(l);
  return `<g ${attrs}>${body}</g>`;
}

function assetImage(url: string | undefined, x: number, y: number, w: number, h: number, fit: "cover" | "contain" | "none", label: string): string {
  if (!url) {
    return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="#C9C6C0"/><text x="${n(x + w / 2)}" y="${n(y + h / 2)}" text-anchor="middle" dominant-baseline="middle" font-size="${n(Math.min(w, h) / 8)}" fill="#6B6862" font-family='${FALLBACK_FONTS}'>${label}</text>`;
  }
  const par = fit === "cover" ? "xMidYMid slice" : fit === "contain" ? "xMidYMid meet" : "none";
  return `<image href="${esc(url)}" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="${par}"/>`;
}

function shapeNode(l: Extract<Layer, { type: "shape" }>): string {
  const stroke = l.stroke ? ` stroke="${l.stroke.color}" stroke-width="${n(l.stroke.width)}"` : "";
  const fill = l.fill ?? "none";
  if (l.shape === "ellipse") return `<ellipse cx="${n(l.x + l.w / 2)}" cy="${n(l.y + l.h / 2)}" rx="${n(l.w / 2)}" ry="${n(l.h / 2)}" fill="${fill}"${stroke}/>`;
  if (l.shape === "line") return `<line x1="${n(l.x)}" y1="${n(l.y)}" x2="${n(l.x + l.w)}" y2="${n(l.y + l.h)}" stroke="${l.stroke?.color ?? l.fill ?? "#000000"}" stroke-width="${n(l.stroke?.width ?? 4)}"/>`;
  return `<rect x="${n(l.x)}" y="${n(l.y)}" width="${n(l.w)}" height="${n(l.h)}" rx="${n(l.radius)}" fill="${fill}"${stroke}/>`;
}

/** Splits text into lines, and each line into runs of one colour, honouring emphasis ranges (indices into the full text). */
export function textRuns(l: TextLayer): { text: string; fill: string }[][] {
  const chars = [...l.text];
  const fillAt = (i: number) => {
    for (const e of l.emphasis) if (i >= e.range[0] && i < e.range[1]) return e.fill;
    return l.fill;
  };
  const lines: { text: string; fill: string }[][] = [[]];
  chars.forEach((ch, i) => {
    if (ch === "\n") {
      lines.push([]);
      return;
    }
    const line = lines[lines.length - 1];
    const fill = fillAt(i);
    const last = line[line.length - 1];
    if (last && last.fill === fill) last.text += ch;
    else line.push({ text: ch, fill });
  });
  return lines;
}

function textNode(l: TextLayer): string {
  const size = l.font.size;
  const lineGap = size * l.font.lineHeight;
  const anchor = l.align === "center" ? "middle" : l.align === "right" ? "end" : "start";
  const x = l.align === "center" ? l.x + l.w / 2 : l.align === "right" ? l.x + l.w : l.x;
  const outline = l.effects.find((e) => e.type === "outline");
  const strokes = [outline ? { color: outline.color, width: outline.width } : null, l.stroke ?? null].filter(Boolean) as { color: string; width: number }[];
  const lines = textRuns(l);
  const common = [
    `font-family='"${esc(l.font.family)}", ${FALLBACK_FONTS}'`,
    `font-weight="${l.font.weight}"`,
    `font-size="${n(size)}"`,
    l.font.tracking ? `letter-spacing="${n(l.font.tracking / 1000)}em"` : "",
    `text-anchor="${anchor}"`,
  ]
    .filter(Boolean)
    .join(" ");
  const y = (li: number) => n(l.y + size * 0.88 + li * lineGap);
  const out: string[] = [];
  // Strokes are separate passes underneath, widest first, so the stroke never eats into the letters.
  for (const s of [...strokes].sort((a, b) => b.width - a.width)) {
    out.push(
      `<text ${common} fill="${s.color}" stroke="${s.color}" stroke-width="${n(s.width * 2)}" stroke-linejoin="round" aria-hidden="true">${lines
        .map((runs, li) => `<tspan x="${n(x)}" y="${y(li)}">${esc(runs.map((r) => r.text).join(""))}</tspan>`)
        .join("")}</text>`,
    );
  }
  out.push(
    `<text ${common}>${lines
      .map((runs, li) => `<tspan x="${n(x)}" y="${y(li)}">${runs.map((r) => `<tspan fill="${r.fill}">${esc(r.text)}</tspan>`).join("")}</tspan>`)
      .join("")}</text>`,
  );
  return out.join("");
}

function durationBadge(w: number, h: number): string {
  // Approximates the badge YouTube draws in the bottom-right corner.
  const bw = w * 0.075;
  const bh = h * 0.06;
  const m = w * 0.008;
  return `<g aria-hidden="true"><rect x="${n(w - bw - m)}" y="${n(h - bh - m)}" width="${n(bw)}" height="${n(bh)}" rx="${n(bh * 0.18)}" fill="#000" opacity="0.8"/><text x="${n(w - m - bw / 2)}" y="${n(h - m - bh / 2)}" text-anchor="middle" dominant-baseline="central" fill="#fff" font-size="${n(bh * 0.62)}" font-family="Roboto, Arial, sans-serif" font-weight="500">12:34</text></g>`;
}
