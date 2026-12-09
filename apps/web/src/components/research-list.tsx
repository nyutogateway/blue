import { CONFIDENCE_LABEL, RESEARCH_KIND_LABEL, RESEARCH_SOURCE_LABEL, type ResearchRow } from "@/lib/research-data";

export function ResearchList({ items, empty, actions }: { items: ResearchRow[]; empty: string; actions?: (r: ResearchRow) => React.ReactNode }) {
  if (!items.length) return <div className="empty left">{empty}</div>;
  return (
    <ul className="research">
      {items.map((r) => (
        <li key={r.id} className={r.status === "outdated" ? "outdated" : ""}>
          <div className="research-head">
            <span className="status">{RESEARCH_KIND_LABEL[r.kind] ?? r.kind}</span>
            {r.topic && <span className="hint">{r.topic}</span>}
            <span className="hint">
              {RESEARCH_SOURCE_LABEL[r.source] ?? r.source}
              {r.confidence ? `・${CONFIDENCE_LABEL[r.confidence]}` : ""}・{new Date(r.fetched_at).toLocaleDateString("ja-JP")}
              {r.status === "outdated" ? "・古い情報" : ""}
            </span>
          </div>
          <p className="claim">{r.claim}</p>
          {r.detail && <p className="hint pre">{r.detail}</p>}
          {!!r.urls.length && (
            <p className="sources">
              {r.urls.map((u) => (
                <a key={u} href={u} target="_blank" rel="noopener noreferrer nofollow">{shortUrl(u)}</a>
              ))}
            </p>
          )}
          {actions?.(r)}
        </li>
      ))}
    </ul>
  );
}

function shortUrl(u: string): string {
  try {
    const x = new URL(u);
    return `${x.hostname}${x.pathname.length > 1 ? x.pathname.slice(0, 32) : ""}`;
  } catch {
    return u.slice(0, 40);
  }
}
