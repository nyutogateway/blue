// Site document: a small multi-page website (company or shop HP). Pages reuse the landing-page sections,
// so the same renderer, checks and edit rules apply. Like every document, AI edits named sections only.
import { z } from "zod";
import { applySectionEdits, PageMeta, Section, SectionEdit, Theme, type PageEditRejection } from "./page.ts";

const slug = z.string().regex(/^(index|[a-z0-9][a-z0-9-]{0,40})$/, "slug is index or a short lowercase slug");
const text = (max: number) => z.string().trim().min(1).max(max);

export const SitePage = z.object({
  slug,
  navLabel: text(12),
  meta: PageMeta,
  sections: z.array(Section).min(1).max(12),
});
export type SitePage = z.infer<typeof SitePage>;

export const Site = z
  .object({
    schema: z.literal("site/1"),
    siteName: text(40),
    theme: Theme,
    pages: z.array(SitePage).min(2).max(8),
    footer: z.object({ text: text(200) }),
    provenance: z.object({ aiRunId: z.uuid().optional(), axis: z.string().optional() }).default({}),
  })
  .superRefine((site, ctx) => {
    const slugs = new Set<string>();
    const ids = new Set<string>();
    site.pages.forEach((p, pi) => {
      if (slugs.has(p.slug)) ctx.addIssue({ code: "custom", path: ["pages", pi, "slug"], message: `duplicate page ${p.slug}` });
      slugs.add(p.slug);
      p.sections.forEach((s, si) => {
        // Section ids are unique across the whole site so edits and feedback can name them alone.
        if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["pages", pi, "sections", si, "id"], message: `duplicate section id ${s.id}` });
        ids.add(s.id);
      });
    });
    if (site.pages[0]?.slug !== "index") ctx.addIssue({ code: "custom", path: ["pages", 0, "slug"], message: "the first page is the home page, slug index" });
    if (site.pages[0]?.sections[0]?.type !== "hero") ctx.addIssue({ code: "custom", path: ["pages", 0, "sections", 0], message: "the home page starts with a hero section" });
    site.pages.forEach((p, pi) =>
      p.sections.forEach((s, si) => {
        if ("cta" in s && s.cta.href.startsWith("page:") && !slugs.has(s.cta.href.slice(5))) {
          ctx.addIssue({ code: "custom", path: ["pages", pi, "sections", si, "cta", "href"], message: `link to a page that does not exist: ${s.cta.href}` });
        }
      }),
    );
  });
export type Site = z.infer<typeof Site>;

/** The file a page is delivered as. */
export const pageFile = (slug: string) => `${slug}.html`;

export const SiteEditProposal = z.object({
  edits: z.array(SectionEdit).max(30).default([]),
  // New section order per page: { slug: [section ids] }. Sections locked with "order" keep their position.
  pageOrder: z.record(z.string(), z.array(z.string())).optional(),
  theme: z.record(z.string(), z.unknown()).optional(),
});
export type SiteEditProposal = z.infer<typeof SiteEditProposal>;

export function applySiteEdits(
  site: Site,
  proposal: SiteEditProposal,
  opts: { editableSectionIds?: string[] } = {},
): { ok: true; site: Site } | { ok: false; rejections: PageEditRejection[] } {
  const allowed = opts.editableSectionIds ? new Set(opts.editableSectionIds) : null;
  const pages = site.pages.map((p) => ({ ...p, sections: p.sections.map((s) => structuredClone(s)) as Record<string, unknown>[] }));
  const all = pages.flatMap((p) => p.sections);
  const rejections = applySectionEdits(all, proposal.edits, allowed);

  for (const [slugName, order] of Object.entries(proposal.pageOrder ?? {})) {
    const page = pages.find((p) => p.slug === slugName);
    if (!page) {
      rejections.push({ sectionId: "*", message: `no page ${slugName}` });
      continue;
    }
    if (allowed) rejections.push({ sectionId: "*", message: "reordering is not allowed when the director selected sections" });
    const ids = page.sections.map((s) => s.id as string);
    if (order.length !== ids.length || !ids.every((x) => order.includes(x))) {
      rejections.push({ sectionId: "*", message: `order for ${slugName} must list every section of that page exactly once` });
      continue;
    }
    const next = order.map((x) => page.sections.find((s) => s.id === x)!);
    page.sections.forEach((s, i) => {
      const locks = (s.locks as string[]) ?? [];
      if ((locks.includes("order") || locks.includes("all")) && next[i] !== s) rejections.push({ sectionId: s.id as string, message: "section position is locked" });
    });
    page.sections = next;
  }
  if (proposal.theme && allowed) rejections.push({ sectionId: "*", message: "theme changes are not allowed when the director selected sections" });
  if (rejections.length) return { ok: false, rejections };

  const parsed = Site.safeParse({ ...site, theme: { ...site.theme, ...(proposal.theme ?? {}) }, pages });
  if (!parsed.success) {
    return { ok: false, rejections: parsed.error.issues.map((i) => ({ sectionId: String(i.path[3] ?? i.path[1] ?? ""), message: `${i.path.join(".")}: ${i.message}` })) };
  }
  return { ok: true, site: parsed.data };
}

/** Every section of the site with the page it is on. */
export function siteSections(site: Site): { slug: string; section: Section }[] {
  return site.pages.flatMap((p) => p.sections.map((section) => ({ slug: p.slug, section })));
}

export function siteAssetIds(site: Site): string[] {
  return siteSections(site).flatMap(({ section: s }) => [
    ...("imageAssetId" in s && s.imageAssetId ? [s.imageAssetId] : []),
    ...(s.type === "features" ? s.items.flatMap((i) => (i.imageAssetId ? [i.imageAssetId] : [])) : []),
  ]);
}
