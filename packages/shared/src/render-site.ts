// Draws one page of a site as static HTML, with the site's header and footer. Same section renderer as landing pages.
import { renderDocumentHtml, type PageRenderOptions } from "./render-page.ts";
import { pageFile, type Site } from "./site.ts";

export function renderSiteHtml(site: Site, slug: string, opts: Omit<PageRenderOptions, "chrome" | "resolveHref"> & { linkFor?: (slug: string) => string } = {}): string {
  const page = site.pages.find((p) => p.slug === slug) ?? site.pages[0];
  const linkFor = opts.linkFor ?? pageFile;
  const resolveHref = (h: string) => (h.startsWith("page:") ? linkFor(h.slice(5)) : h);
  return renderDocumentHtml(
    { meta: { ...page.meta, title: page.slug === "index" ? page.meta.title : `${page.meta.title}｜${site.siteName}` }, theme: site.theme, sections: page.sections },
    {
      ...opts,
      resolveHref,
      chrome: {
        siteName: site.siteName,
        homeHref: linkFor("index"),
        nav: site.pages.map((p) => ({ label: p.navLabel, href: linkFor(p.slug), current: p.slug === page.slug })),
        footer: site.footer.text,
      },
    },
  );
}
