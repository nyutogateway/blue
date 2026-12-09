// Draws a page document as one static HTML file: no script, no external requests except the page's own images.
// Plain, typographic layout: hierarchy comes from size, weight and space, not from gradients, glow or card stacks.
import type { Page, Section, Theme } from "./page.ts";

export interface PageRenderOptions {
  assetUrls?: Record<string, string>;
  /** CSS or <link> tags that load the fonts (the app and the preview pass their own). */
  fontHead?: string;
  /** Outline these sections (e.g. those named in a review issue). */
  highlight?: string[];
  /** Turns a page:<slug> link into a URL. Default: "#" (a single page has no other pages). */
  resolveHref?: (href: string) => string;
  /** Site header and footer, for pages of a multi-page site. */
  chrome?: { siteName: string; homeHref: string; nav: { label: string; href: string; current: boolean }[]; footer: string };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const para = (s: string) => esc(s).replace(/\n/g, "<br>");
const font = (f: string) => `"${esc(f)}", "Noto Sans JP", "Hiragino Sans", sans-serif`;

export function renderPageHtml(page: Page, opts: PageRenderOptions = {}): string {
  return renderDocumentHtml(page, opts);
}

/** Renders one page: its meta, theme and sections, with an optional site header and footer. */
export function renderDocumentHtml(page: { meta: Page["meta"]; theme: Theme; sections: Section[] }, opts: PageRenderOptions = {}): string {
  const { assetUrls = {}, fontHead = "", highlight = [], chrome } = opts;
  const resolve = opts.resolveHref ?? ((h: string) => (h.startsWith("page:") ? "#" : h));
  const t = page.theme;
  const marks = new Set(highlight);
  const img = (assetId: string | undefined, alt: string, cls: string) =>
    assetId ? (assetUrls[assetId] ? `<img class="${cls}" src="${esc(assetUrls[assetId])}" alt="${esc(alt)}">` : `<div class="${cls} placeholder">画像</div>`) : "";

  const body = page.sections
    .map((s, i) => {
      const alt = i > 0 && i % 2 === 0 ? " alt" : "";
      const mark = marks.has(s.id) ? " marked" : "";
      return `<section id="${s.id}" class="s-${s.type}${alt}${mark}" data-section="${s.id}"><div class="wrap">${sectionHtml(s, img, resolve)}</div></section>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.meta.title)}</title>
<meta name="description" content="${esc(page.meta.description)}">
${fontHead}
<style>
:root{--bg:${t.background};--text:${t.text};--muted:${t.muted};--accent:${t.accent};--on-accent:${t.accentText};--surface:${t.surface}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:${font(t.bodyFont)};font-size:16px;line-height:1.8;font-feature-settings:"palt" 0;font-synthesis:none}
h1,h2{font-family:${font(t.headingFont)};line-height:1.35;margin:0;letter-spacing:.01em}
h1{font-size:clamp(30px,6.4vw,56px);font-weight:900}
h2{font-size:clamp(24px,4.2vw,36px);font-weight:900;margin-bottom:28px}
h3{font-family:${font(t.bodyFont)};font-size:19px;font-weight:700;line-height:1.5;margin:0 0 6px}
p{margin:0}
section{padding:72px 20px}
section.alt{background:var(--surface)}
section.marked{outline:4px dashed #E5484D;outline-offset:-4px}
.wrap{max-width:960px;margin:0 auto}
.eyebrow{font-size:14px;font-weight:700;color:var(--muted);margin-bottom:12px}
.sub{font-size:clamp(16px,2.4vw,20px);margin-top:20px;max-width:40em}
.note{font-size:13px;color:var(--muted);margin-top:12px}
.btn{display:inline-block;margin-top:28px;background:var(--accent);color:var(--on-accent);font-weight:700;font-size:17px;padding:16px 28px;border-radius:4px;text-decoration:none;min-height:48px}
.s-hero{padding-top:56px}
.s-hero .wrap{display:grid;gap:32px;align-items:center}
.hero-img{width:100%;height:auto;display:block}
@media(min-width:800px){.s-hero .wrap.has-img{grid-template-columns:1.1fr .9fr}}
ul.plain{list-style:none;padding:0;margin:0;display:grid;gap:12px}
ul.plain li{padding-left:1.4em;position:relative;font-size:17px}
ul.plain li::before{content:"";position:absolute;left:0;top:.75em;width:.6em;height:2px;background:var(--accent)}
.grid{display:grid;gap:32px}
@media(min-width:800px){.grid.n2{grid-template-columns:1fr 1fr}.grid.n3,.grid.n5,.grid.n6{grid-template-columns:repeat(3,1fr)}.grid.n4{grid-template-columns:1fr 1fr}}
.item p{color:var(--text)}
.item-img{width:100%;height:auto;display:block;margin-bottom:12px}
.figure{font-family:${font(t.headingFont)};font-size:clamp(36px,6vw,52px);font-weight:900;color:var(--accent);line-height:1.1}
.source{font-size:12px;color:var(--muted);margin-top:6px}
blockquote{margin:0;border-left:3px solid var(--accent);padding-left:16px}
blockquote footer{font-size:14px;color:var(--muted);margin-top:8px}
ol.steps{list-style:none;counter-reset:step;padding:0;margin:0;display:grid;gap:24px}
ol.steps li{counter-increment:step;display:grid;grid-template-columns:48px 1fr;gap:12px}
ol.steps li::before{content:counter(step);font-family:${font(t.headingFont)};font-weight:900;font-size:28px;color:var(--accent);line-height:1.2}
dl.faq{margin:0;display:grid;gap:20px}
dl.faq dt{font-weight:700;font-size:17px}
dl.faq dd{margin:4px 0 0}
.s-cta{text-align:center}
.s-cta .body{margin-top:12px}
.placeholder{background:#C9C6C0;color:#6B6862;display:grid;place-items:center;aspect-ratio:4/3}
.site-head{border-bottom:1px solid color-mix(in srgb,var(--text) 14%,transparent);background:var(--bg)}
.site-head .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 24px;padding:14px 20px;max-width:1000px}
.site-name{font-family:${font(t.headingFont)};font-weight:900;font-size:18px;color:var(--text);text-decoration:none}
.site-nav{display:flex;gap:4px 20px;flex-wrap:wrap;font-size:15px}
.site-nav a{color:var(--text);text-decoration:none;padding:6px 0;border-bottom:2px solid transparent}
.site-nav a[aria-current=page]{border-bottom-color:var(--accent);font-weight:700}
.site-foot{padding:40px 20px;font-size:13px;color:var(--muted);border-top:1px solid color-mix(in srgb,var(--text) 14%,transparent)}
.site-foot .wrap{display:grid;gap:12px}
.site-foot nav{display:flex;flex-wrap:wrap;gap:4px 20px}
.site-foot a{color:var(--muted)}
</style>
</head>
<body>
${chrome ? siteHeader(chrome) : ""}
${body}
${chrome ? siteFooter(chrome) : ""}
</body>
</html>`;
}

function siteHeader(c: NonNullable<PageRenderOptions["chrome"]>): string {
  return `<header class="site-head"><div class="wrap"><a class="site-name" href="${esc(c.homeHref)}">${esc(c.siteName)}</a><nav class="site-nav" aria-label="サイト内">${c.nav.map((n) => `<a href="${esc(n.href)}"${n.current ? ' aria-current="page"' : ""}>${esc(n.label)}</a>`).join("")}</nav></div></header>`;
}

function siteFooter(c: NonNullable<PageRenderOptions["chrome"]>): string {
  return `<footer class="site-foot"><div class="wrap"><nav aria-label="フッター">${c.nav.map((n) => `<a href="${esc(n.href)}">${esc(n.label)}</a>`).join("")}</nav><p>${para(c.footer)}</p></div></footer>`;
}

function sectionHtml(s: Section, img: (id: string | undefined, alt: string, cls: string) => string, href: (h: string) => string): string {
  switch (s.type) {
    case "hero":
      return `<div class="wrap${s.imageAssetId ? " has-img" : ""}" style="padding:0"><div>${s.eyebrow ? `<p class="eyebrow">${esc(s.eyebrow)}</p>` : ""}<h1>${para(s.headline)}</h1><p class="sub">${para(s.sub)}</p><a class="btn" href="${esc(href(s.cta.href))}">${esc(s.cta.label)}</a>${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}</div>${img(s.imageAssetId, s.headline, "hero-img")}</div>`;
    case "problem":
      return `<h2>${esc(s.heading)}</h2><ul class="plain">${s.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    case "features":
      return `<h2>${esc(s.heading)}</h2><div class="grid n${s.items.length}">${s.items.map((x) => `<div class="item">${img(x.imageAssetId, x.title, "item-img")}<h3>${esc(x.title)}</h3><p>${para(x.body)}</p></div>`).join("")}</div>`;
    case "proof":
      return `<h2>${esc(s.heading)}</h2><div class="grid n${s.items.length}">${s.items.map((x) => `<div class="item"><div class="figure">${esc(x.figure)}</div><p>${esc(x.label)}</p><p class="source">出典：${esc(x.source)}</p></div>`).join("")}</div>`;
    case "testimonial":
      return `<h2>${esc(s.heading)}</h2><div class="grid n${Math.min(s.items.length, 2)}">${s.items.map((x) => `<blockquote><p>${para(x.quote)}</p><footer>${esc(x.name)}${x.attribute ? `（${esc(x.attribute)}）` : ""}</footer></blockquote>`).join("")}</div>`;
    case "steps":
      return `<h2>${esc(s.heading)}</h2><ol class="steps">${s.items.map((x) => `<li><div><h3>${esc(x.title)}</h3><p>${para(x.body)}</p></div></li>`).join("")}</ol>`;
    case "faq":
      return `<h2>${esc(s.heading)}</h2><dl class="faq">${s.items.map((x) => `<div><dt>${esc(x.q)}</dt><dd>${para(x.a)}</dd></div>`).join("")}</dl>`;
    case "text":
      return `<h2>${esc(s.heading)}</h2><p>${para(s.body)}</p>`;
    case "cta":
      return `<h2>${esc(s.heading)}</h2>${s.body ? `<p class="body">${para(s.body)}</p>` : ""}<a class="btn" href="${esc(href(s.cta.href))}">${esc(s.cta.label)}</a>${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}`;
  }
}

// Families in the font catalog, as Google Fonts serves them. Used by the delivered HTML and the app's preview frames.
const GOOGLE_FONTS: Record<string, string> = {
  "Noto Sans JP": "Noto+Sans+JP:wght@400;700;900",
  "Dela Gothic One": "Dela+Gothic+One",
  "Zen Maru Gothic": "Zen+Maru+Gothic:wght@500;900",
};

export function googleFontsHead(families: string[]): string {
  const list = [...new Set(families)].flatMap((f) => (GOOGLE_FONTS[f] ? [GOOGLE_FONTS[f]] : []));
  if (!list.length) return "";
  return `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?${list.map((f) => `family=${f}`).join("&")}&display=swap">`;
}
