// Shows a page document in a sandboxed frame (no scripts, no access to the app), at a real device width scaled to fit.
import type { Page } from "@bue/shared/page";
import { googleFontsHead, renderPageHtml } from "@bue/shared/render-page";

export function PageFrame({
  page,
  assetUrls,
  width,
  height,
  scale = 1,
  highlight,
  title,
  scroll = true,
}: {
  page: Page;
  assetUrls?: Record<string, string>;
  width: number;
  height: number;
  scale?: number;
  highlight?: string[];
  title: string;
  scroll?: boolean;
}) {
  const html = renderPageHtml(page, { assetUrls, highlight, fontHead: googleFontsHead([page.theme.headingFont, page.theme.bodyFont]) });
  return (
    <div className="page-frame" style={{ width: width * scale, height: height * scale }}>
      <iframe
        title={title}
        srcDoc={html}
        sandbox=""
        scrolling={scroll ? "yes" : "no"}
        style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, display: "block", background: "#fff", pointerEvents: scroll ? "auto" : "none" }}
      />
    </div>
  );
}
