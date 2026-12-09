// Page document: the editable source of truth for landing pages. Rendered to static HTML (renderPageHtml).
// Like scenes, AI proposes edits to named sections; it never rewrites the whole page.
import { z } from "zod";

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "color must be #RRGGBB");
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/, "section id must be a short slug");
const text = (max: number) => z.string().trim().min(1).max(max);
// page:<slug> links to another page of the same site (sites only).
const href = z
  .string()
  .regex(/^((https:\/\/|mailto:|tel:|#)[^\s"'<>]*|page:(index|[a-z0-9][a-z0-9-]{0,40}))$/, "link must be https://, mailto:, tel:, #anchor or page:<slug>");
const Cta = z.object({ label: text(24), href });
export const SectionLock = z.enum(["all", "copy", "order"]);

const base = { id, locks: z.array(SectionLock).default([]) };

export const Section = z.discriminatedUnion("type", [
  z.object({
    ...base,
    type: z.literal("hero"),
    eyebrow: text(40).optional(),
    headline: text(40),
    sub: text(140),
    cta: Cta,
    imageAssetId: z.uuid().optional(),
    note: text(120).optional(), // e.g. conditions of an offer; small print must still be readable
  }),
  z.object({ ...base, type: z.literal("problem"), heading: text(40), items: z.array(text(80)).min(2).max(6) }),
  z.object({
    ...base,
    type: z.literal("features"),
    heading: text(40),
    items: z.array(z.object({ title: text(30), body: text(200), imageAssetId: z.uuid().optional() })).min(2).max(6),
  }),
  z.object({
    ...base,
    type: z.literal("proof"),
    heading: text(40),
    items: z.array(z.object({ figure: text(16), label: text(40), source: text(200) })).min(1).max(4),
  }),
  z.object({
    ...base,
    type: z.literal("testimonial"),
    heading: text(40),
    // Only real voices with consent. consentRef says where the permission is recorded.
    items: z.array(z.object({ quote: text(240), name: text(40), attribute: text(60).optional(), consentRef: text(200) })).min(1).max(4),
  }),
  z.object({
    ...base,
    type: z.literal("steps"),
    heading: text(40),
    items: z.array(z.object({ title: text(30), body: text(160) })).min(2).max(6),
  }),
  z.object({
    ...base,
    type: z.literal("faq"),
    heading: text(40),
    items: z.array(z.object({ q: text(80), a: text(400) })).min(2).max(10),
  }),
  z.object({ ...base, type: z.literal("text"), heading: text(40), body: text(1200) }),
  z.object({ ...base, type: z.literal("cta"), heading: text(40), body: text(200).optional(), cta: Cta, note: text(120).optional() }),
]);
export type Section = z.infer<typeof Section>;

export const PageMeta = z.object({ title: text(60), description: text(140) });

export const Theme = z.object({
  background: hex,
  text: hex,
  muted: hex, // secondary text
  accent: hex, // buttons, key figures
  accentText: hex, // text on accent
  surface: hex, // alternate section background
  headingFont: z.string().min(1),
  bodyFont: z.string().min(1),
});
export type Theme = z.infer<typeof Theme>;

export const Page = z
  .object({
    schema: z.literal("page/1"),
    meta: PageMeta,
    theme: Theme,
    sections: z.array(Section).min(3).max(12),
    provenance: z.object({ aiRunId: z.uuid().optional(), axis: z.string().optional() }).default({}),
  })
  .superRefine((p, ctx) => {
    const seen = new Set<string>();
    p.sections.forEach((s, i) => {
      if (seen.has(s.id)) ctx.addIssue({ code: "custom", path: ["sections", i, "id"], message: `duplicate section id ${s.id}` });
      seen.add(s.id);
    });
    if (p.sections[0]?.type !== "hero") ctx.addIssue({ code: "custom", path: ["sections", 0], message: "a page starts with a hero section" });
  });
export type Page = z.infer<typeof Page>;

export const SectionEdit = z.object({
  sectionId: id,
  set: z.record(z.string(), z.unknown()),
  reason: z.string().min(1),
});
export const PageEditProposal = z.object({
  edits: z.array(SectionEdit).max(20).default([]),
  // New order of section ids; sections locked with "order" must keep their position.
  order: z.array(id).optional(),
  theme: z.record(z.string(), z.unknown()).optional(),
});
export type PageEditProposal = z.infer<typeof PageEditProposal>;

export type PageEditRejection = { sectionId: string; prop?: string; message: string };

const COPY_PROPS = new Set(["eyebrow", "headline", "sub", "heading", "body", "items", "note", "cta"]);

/** Apply a page edit proposal: all or nothing, honouring locks and the director's selection. */
export function applyPageEdits(
  page: Page,
  proposal: PageEditProposal,
  opts: { editableSectionIds?: string[] } = {},
): { ok: true; page: Page } | { ok: false; rejections: PageEditRejection[] } {
  const allowed = opts.editableSectionIds ? new Set(opts.editableSectionIds) : null;
  const sections = page.sections.map((s) => structuredClone(s)) as Record<string, unknown>[];
  const rejections = applySectionEdits(sections, proposal.edits, allowed);

  let ordered = sections;
  if (proposal.order) {
    if (allowed) rejections.push({ sectionId: "*", message: "reordering is not allowed when the director selected sections" });
    const ids = sections.map((s) => s.id as string);
    if (proposal.order.length !== ids.length || !ids.every((x) => proposal.order!.includes(x))) {
      rejections.push({ sectionId: "*", message: "order must list every section exactly once" });
    } else {
      ordered = proposal.order.map((x) => sections.find((s) => s.id === x)!);
      sections.forEach((s, i) => {
        const locks = (s.locks as string[]) ?? [];
        if ((locks.includes("order") || locks.includes("all")) && ordered[i] !== s) rejections.push({ sectionId: s.id as string, message: "section position is locked" });
      });
    }
  }
  if (proposal.theme && allowed) rejections.push({ sectionId: "*", message: "theme changes are not allowed when the director selected sections" });

  if (rejections.length) return { ok: false, rejections };
  const parsed = Page.safeParse({ ...page, theme: { ...page.theme, ...(proposal.theme ?? {}) }, sections: ordered });
  if (!parsed.success) {
    return { ok: false, rejections: parsed.error.issues.map((i) => ({ sectionId: String(i.path[1] ?? i.path[0] ?? ""), message: `${i.path.join(".")}: ${i.message}` })) };
  }
  return { ok: true, page: parsed.data };
}

/** Apply property edits to sections in place (they are clones). Returns what was refused. */
export function applySectionEdits(sections: Record<string, unknown>[], edits: z.infer<typeof SectionEdit>[], allowed: Set<string> | null): PageEditRejection[] {
  const rejections: PageEditRejection[] = [];
  for (const edit of edits) {
    const target = sections.find((s) => s.id === edit.sectionId);
    if (!target) {
      rejections.push({ sectionId: edit.sectionId, message: "no such section" });
      continue;
    }
    if (allowed && !allowed.has(edit.sectionId)) {
      rejections.push({ sectionId: edit.sectionId, message: "section is outside the area the director selected" });
      continue;
    }
    const locks = new Set((target.locks as string[]) ?? []);
    for (const [prop, value] of Object.entries(edit.set)) {
      if (prop === "id" || prop === "type" || prop === "locks") rejections.push({ sectionId: edit.sectionId, prop, message: `${prop} cannot be changed` });
      else if (locks.has("all") || (locks.has("copy") && COPY_PROPS.has(prop))) rejections.push({ sectionId: edit.sectionId, prop, message: `${prop} is locked` });
      else target[prop] = value;
    }
  }
  return rejections;
}

/** Every piece of visible text on the page, with the section it belongs to. */
export function pageTexts(p: { meta: { title: string; description: string }; sections: Section[] }): { sectionId: string; text: string }[] {
  const out: { sectionId: string; text: string }[] = [{ sectionId: "meta", text: p.meta.title }, { sectionId: "meta", text: p.meta.description }];
  const walk = (sectionId: string, v: unknown) => {
    if (typeof v === "string") out.push({ sectionId, text: v });
    else if (Array.isArray(v)) v.forEach((x) => walk(sectionId, x));
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) if (!["id", "type", "locks", "href", "imageAssetId", "consentRef", "source"].includes(k)) walk(sectionId, x);
    }
  };
  p.sections.forEach((s) => walk(s.id, s));
  return out;
}
