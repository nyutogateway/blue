// Renders a scene to PNG with a headless browser, using the same SVG renderer and fonts as the app.
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { renderSceneSvg } from "@bue/shared/render";
import { googleFontsHead, renderPageHtml } from "@bue/shared/render-page";
import type { Page } from "@bue/shared/page";
import type { Scene } from "@bue/shared/scene";

const require = createRequire(import.meta.url);

const FONT_CSS = [
  "@fontsource/noto-sans-jp/400.css",
  "@fontsource/noto-sans-jp/700.css",
  "@fontsource/noto-sans-jp/900.css",
  "@fontsource/dela-gothic-one/400.css",
  "@fontsource/zen-maru-gothic/500.css",
  "@fontsource/zen-maru-gothic/900.css",
];

// Typed loosely: Playwright is used if present (a global install is fine), not a dependency of the server.
type Shot = { screenshot(o?: { fullPage?: boolean }): Promise<Buffer> };
type BrowserPage = { goto(url: string): Promise<unknown>; evaluate<T>(fn: () => T | Promise<T>): Promise<T>; locator(sel: string): Shot; screenshot(o?: { fullPage?: boolean }): Promise<Buffer>; waitForTimeout(ms: number): Promise<void> };
type Browser = { newPage(o: { viewport: { width: number; height: number }; deviceScaleFactor: number }): Promise<BrowserPage>; close(): Promise<void> };
function loadPlaywright(): { chromium: { launch(): Promise<Browser> } } {
  const candidates = [process.env.PLAYWRIGHT_PATH, "playwright"].filter(Boolean) as string[];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      /* try next */
    }
  }
  throw new Error("Playwright is not installed. Install it (npm i -g playwright) or set PLAYWRIGHT_PATH.");
}

function fontLinks(): string {
  const webRequire = createRequire(join(process.cwd(), "apps/web/package.json"));
  return FONT_CSS.flatMap((css) => {
    for (const r of [require, webRequire]) {
      try {
        return [`<link rel="stylesheet" href="${pathToFileURL(r.resolve(css)).href}">`];
      } catch {
        /* not resolvable from here */
      }
    }
    return [];
  }).join("");
}

/** Full-size PNG plus the size it has in a phone's related-videos list (168 px wide, drawn at 2x). */
export async function renderPreview(scene: Scene, assetUrls: Record<string, string>): Promise<{ full: Buffer; phone: Buffer }> {
  const { chromium } = loadPlaywright();
  const dir = await mkdtemp(join(tmpdir(), "bue-preview-"));
  const file = join(dir, "preview.html");
  const svg = (width: number) => renderSceneSvg(scene, { assetUrls, showBadge: true, width });
  await writeFile(
    file,
    `<!doctype html><html><head><meta charset="utf-8">${fontLinks()}<style>body{margin:0;background:#fff}#full,#phone{display:inline-block;line-height:0}</style></head><body><div id="full">${svg(scene.canvas.w)}</div><div id="phone">${svg(168)}</div></body></html>`,
  );
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: scene.canvas.w + 400, height: scene.canvas.h + 40 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(file).href);
    // Make sure every font face the text needs has loaded before taking the picture.
    await page.evaluate(async () => {
      const texts = [...document.querySelectorAll("text")].map((t) => [getComputedStyle(t).fontWeight, t.getAttribute("font-family"), t.textContent] as const);
      await Promise.all(texts.map(([w, fam, txt]) => document.fonts.load(`${w} 100px ${fam}`, txt ?? "")));
      await document.fonts.ready;
    });
    const full = await page.locator("#full").screenshot();
    const phonePage = await browser.newPage({ viewport: { width: 400, height: 200 }, deviceScaleFactor: 2 });
    await phonePage.goto(pathToFileURL(file).href);
    await phonePage.evaluate(() => document.fonts.ready);
    await phonePage.waitForTimeout(300);
    const phone = await phonePage.locator("#phone").screenshot();
    return { full, phone };
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}


/** A page as a phone sees it (390 px, whole page) and the first screen on a desktop (1280x800). */
export async function renderPagePreview(page: Page, assetUrls: Record<string, string>): Promise<{ mobile: Buffer; desktop: Buffer }> {
  const { chromium } = loadPlaywright();
  const dir = await mkdtemp(join(tmpdir(), "bue-page-"));
  const file = join(dir, "page.html");
  await writeFile(file, renderPageHtml(page, { assetUrls, fontHead: fontLinks() }));
  const browser = await chromium.launch();
  try {
    const shoot = async (width: number, height: number, fullPage: boolean) => {
      const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await p.goto(pathToFileURL(file).href);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(300);
      return p.screenshot({ fullPage });
    };
    return { mobile: await shoot(390, 844, true), desktop: await shoot(1280, 800, false) };
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}

/** The HTML file to deliver: images inlined, fonts from Google Fonts. */
export function pageExportHtml(page: Page, assetUrls: Record<string, string>): string {
  return renderPageHtml(page, { assetUrls, fontHead: googleFontsHead([page.theme.headingFont, page.theme.bodyFont]) });
}

/** The PNG to deliver: exactly the canvas size, no badge. */
export async function renderSceneExport(scene: Scene, assetUrls: Record<string, string>): Promise<Buffer> {
  const { chromium } = loadPlaywright();
  const dir = await mkdtemp(join(tmpdir(), "bue-export-"));
  const file = join(dir, "export.html");
  await writeFile(file, `<!doctype html><html><head><meta charset="utf-8">${fontLinks()}<style>body{margin:0}#s{line-height:0}</style></head><body><div id="s">${renderSceneSvg(scene, { assetUrls, width: scene.canvas.w })}</div></body></html>`);
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: scene.canvas.w, height: scene.canvas.h }, deviceScaleFactor: 1 });
    await p.goto(pathToFileURL(file).href);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(300);
    return await p.locator("#s").screenshot();
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}
