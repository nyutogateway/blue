// One place where the app tells document types apart: scenes (thumbnails, banners), pages (LP) and sites (HP).
import { machineCheck, pageCheck, siteCheck, type BrandContext, type Issue } from "@bue/shared/checks";
import { formatFor, SCENE_FORMATS, type SceneFormat } from "@bue/shared/formats";
import { Page } from "@bue/shared/page";
import { googleFontsHead, renderPageHtml } from "@bue/shared/render-page";
import { renderSiteHtml } from "@bue/shared/render-site";
import { BANNER_RUBRIC_V1, LP_RUBRIC_V1, SITE_RUBRIC_V1, THUMBNAIL_RUBRIC_V1, type Rubric } from "@bue/shared/rubric";
import { Scene } from "@bue/shared/scene";
import { Site, siteAssetIds, siteSections } from "@bue/shared/site";

export type Doc =
  | { kind: "scene"; scene: Scene; format: SceneFormat }
  | { kind: "page"; page: Page }
  | { kind: "site"; site: Site };

export function parseDoc(document: unknown, formatId?: string): Doc | null {
  const schema = (document as { schema?: string } | null)?.schema;
  if (schema === "site/1") {
    const site = Site.safeParse(document).data;
    return site ? { kind: "site", site } : null;
  }
  if (schema === "page/1") {
    const page = Page.safeParse(document).data;
    return page ? { kind: "page", page } : null;
  }
  const scene = Scene.safeParse(document).data;
  if (!scene) return null;
  const format = formatId && SCENE_FORMATS[formatId] ? SCENE_FORMATS[formatId] : formatFor(scene.canvas);
  return { kind: "scene", scene, format };
}

export function rubricFor(kind: string): Rubric {
  return kind === "lp" ? LP_RUBRIC_V1 : kind === "site" ? SITE_RUBRIC_V1 : kind === "banner" ? BANNER_RUBRIC_V1 : THUMBNAIL_RUBRIC_V1;
}

/** Machine check of any document; page and site issues carry the section id as layerId. */
export function checkDoc(doc: Doc, brand: BrandContext): { issues: Issue[]; scores: Record<string, number> } {
  if (doc.kind === "scene") return machineCheck(doc.scene, brand, doc.format);
  const m = doc.kind === "site" ? siteCheck(doc.site, brand) : pageCheck(doc.page, brand);
  return { issues: m.issues.map((i) => ({ ...i, layerId: i.sectionId }) as unknown as Issue), scores: m.scores };
}

export function docAssetIds(doc: Doc): string[] {
  if (doc.kind === "scene") {
    const s = doc.scene;
    return [...("assetId" in s.canvas.background ? [s.canvas.background.assetId] : []), ...s.layers.flatMap((l) => (l.type === "image" ? [l.assetId] : []))];
  }
  if (doc.kind === "site") return siteAssetIds(doc.site);
  return doc.page.sections.flatMap((s) => [
    ...("imageAssetId" in s && s.imageAssetId ? [s.imageAssetId] : []),
    ...(s.type === "features" ? s.items.flatMap((i) => (i.imageAssetId ? [i.imageAssetId] : [])) : []),
  ]);
}

/** HTML for the sandboxed preview frame. Links between site pages go nowhere inside the frame. */
export function docHtml(doc: Extract<Doc, { kind: "page" | "site" }>, opts: { assetUrls: Record<string, string>; highlight?: string[]; slug?: string }): string {
  if (doc.kind === "page") {
    return renderPageHtml(doc.page, { assetUrls: opts.assetUrls, highlight: opts.highlight, fontHead: googleFontsHead([doc.page.theme.headingFont, doc.page.theme.bodyFont]) });
  }
  const { site } = doc;
  return renderSiteHtml(site, opts.slug ?? "index", {
    assetUrls: opts.assetUrls,
    highlight: opts.highlight,
    fontHead: googleFontsHead([site.theme.headingFont, site.theme.bodyFont]),
    linkFor: () => "#",
  });
}

const SECTION_KIND: Record<string, string> = {
  hero: "ファーストビュー",
  problem: "悩み",
  features: "特長",
  proof: "実績・根拠",
  testimonial: "お客様の声",
  steps: "流れ",
  faq: "よくある質問",
  text: "本文",
  cta: "申し込み",
};
const LAYER_KIND = { image: "写真", text: "文字", shape: "図形" } as const;

/** The parts a director can point at: layers of a scene, sections of a page or site. */
export function docParts(doc: Doc): { id: string; label: string }[] {
  if (doc.kind === "scene") {
    return doc.scene.layers.map((l) => ({
      id: l.id,
      label: l.type === "text" ? `文字「${l.text.replace(/\n/g, " ").slice(0, 14)}」` : `${LAYER_KIND[l.type]}（${l.id}）`,
    }));
  }
  const sections = doc.kind === "site" ? siteSections(doc.site).map((x) => ({ ...x, prefix: `${doc.site.pages.find((p) => p.slug === x.slug)?.navLabel}：` })) : doc.page.sections.map((section) => ({ section, prefix: "" }));
  return sections.map(({ section: s, prefix }) => ({
    id: s.id,
    label: `${prefix}${SECTION_KIND[s.type] ?? s.type}「${(s.type === "hero" ? s.headline : s.heading).slice(0, 14)}」`,
  }));
}

export const KIND_TITLE: Record<string, string> = {
  youtube_thumbnail: "YouTubeサムネイル",
  banner: "バナー",
  lp: "LP（ランディングページ）",
  site: "HP（複数ページのサイト）",
};
