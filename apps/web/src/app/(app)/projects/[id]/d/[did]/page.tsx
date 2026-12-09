import Link from "next/link";
import { notFound } from "next/navigation";
import type { Issue } from "@bue/shared/checks";
import { PageFrame } from "@/components/page-frame";
import { SceneSvg } from "@/components/scene-svg";
import { checkDoc, docAssetIds, docHtml, docParts, parseDoc, rubricFor } from "@/lib/documents";
import { exportUrls } from "@/lib/research-data";
import { OutcomeForm } from "./outcome-form";
import { assetUrls, loadProject, RIGHTS_LABEL, VERDICT_LABEL } from "@/lib/project-data";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DecisionForms } from "./decision-forms";

const METRIC_LABEL: Record<string, string> = { ctr: "クリック率（%）", impressions: "表示回数", views: "視聴回数", avg_view_pct: "平均視聴率（%）", cvr: "申込率（%）", conversions: "申込数" };

export default async function DraftPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; did: string }>;
  searchParams: Promise<{ v?: string; p?: string }>;
}) {
  const [{ id, did }, { v, p: pageSlug }] = await Promise.all([params, searchParams]);
  const session = await requireSession();
  const data = await loadProject(id);
  const d = data?.deliverables.find((x) => x.id === did);
  if (!data || !d) notFound();

  const shown = d.versions.find((x) => String(x.version) === v) ?? d.latest;
  const isLatest = shown.id === d.latest.id;
  const doc = parseDoc(shown.document, d.spec.format);
  const urls = await assetUrls(data.assets.filter((a) => a.mime?.startsWith("image/")));
  const machine = doc ? checkDoc(doc, data.brand) : null;
  const rubric = rubricFor(d.kind);
  const slug = doc?.kind === "site" && doc.site.pages.some((x) => x.slug === pageSlug) ? pageSlug! : "index";

  const supabase = await createClient();
  const [{ data: reviews }, { data: feedback }, { data: problems }, { data: outcomes }, downloads] = await Promise.all([
    supabase
      .from("reviews")
      .select("id, reviewer_type, scores, total, verdict, issues, created_at")
      .eq("deliverable_version_id", shown.id)
      .order("created_at"),
    supabase
      .from("feedback")
      .select("id, raw_text, target_layer_ids, after_version_id, created_at, deliverable_version_id")
      .in("deliverable_version_id", d.versions.map((x) => x.id))
      .order("created_at"),
    supabase.rpc("export_problems", { p_version: shown.id }),
    supabase.from("outcomes").select("id, metric, value, period_start, period_end, source").eq("deliverable_version_id", shown.id),
    exportUrls(d.exports.filter((e) => e.deliverable_version_id === shown.id)),
  ]);
  const aiReview = [...(reviews ?? [])].reverse().find((r) => r.reviewer_type === "ai");
  const humanReviews = (reviews ?? []).filter((r) => r.reviewer_type === "human");

  // Assets this version draws, and whether any of them blocks export.
  const used = new Set<string>(doc ? docAssetIds(doc) : []);
  const usedAssets = data.assets.filter((a) => used.has(a.id));
  const missing = [...used].filter((u) => !data.assets.some((a) => a.id === u));
  const blockers = usedAssets.filter((a) => a.rights !== "verified");

  const issues: Issue[] = [...(machine?.issues ?? []), ...((aiReview?.issues ?? []) as Issue[])];
  const highlight = [...new Set(issues.map((i) => i.layerId).filter(Boolean) as string[])];
  const parts = doc ? docParts(doc) : [];
  const layerLabel = (lid: string) => parts.find((x) => x.id === lid)?.label ?? lid;

  return (
    <>
      <p className="crumbs">
        <Link href="/projects">案件</Link> / <Link href={`/projects/${id}`}>{data.project.title}</Link> / 案{d.spec.draft ?? ""}
      </p>
      <div className="toolbar">
        <h1>案{d.spec.draft ?? ""}　{d.spec.axis}</h1>
        <span className="hint">{d.spec.layout}</span>
      </div>

      <div className="review-grid">
        <div>
          {doc?.kind === "scene" ? (
            <>
              <div style={{ maxWidth: Math.round((640 * doc.scene.canvas.w) / doc.scene.canvas.h) }}>
                <SceneSvg scene={doc.scene} assetUrls={urls} showBadge={doc.format.badge} unsafe={doc.format.unsafe} highlight={highlight} title={d.spec.axis} />
              </div>
              {doc.format.unsafe && <p className="hint">上下の暗い帯は、アプリの表示（プロフィール欄・返信欄）に隠れる部分です。</p>}
              <div className="sizes">
                {doc.format.previewWidths.map((w) => (
                  <div key={w} style={{ width: w }}>
                    <SceneSvg scene={doc.scene} assetUrls={urls} showBadge={doc.format.badge} />
                    <span className="hint">{w === doc.format.smallWidth ? doc.format.smallLabel : `${w}px`}</span>
                  </div>
                ))}
              </div>
            </>
          ) : doc ? (
            <>
              {doc.kind === "site" && (
                <nav className="tabs" aria-label="ページ">
                  {doc.site.pages.map((pg) => (
                    <Link key={pg.slug} href={`/projects/${id}/d/${did}?${new URLSearchParams({ ...(v ? { v } : {}), p: pg.slug })}`} aria-current={pg.slug === slug ? "page" : undefined}>
                      {pg.navLabel}
                    </Link>
                  ))}
                </nav>
              )}
              <div className="frames">
                <div><PageFrame html={docHtml(doc, { assetUrls: urls, highlight, slug })} width={390} height={844} title="スマホ表示" /><span className="hint">スマホ（390px）</span></div>
                <div><PageFrame html={docHtml(doc, { assetUrls: urls, highlight, slug })} width={1280} height={800} scale={0.5} title="PC表示" /><span className="hint">PC（1280px・50%表示）</span></div>
              </div>
            </>
          ) : (
            <div className="broken">この版のデータが壊れています</div>
          )}

          {d.spec.rationale && (
            <>
              <h2>この案のねらい</h2>
              <p>{d.spec.rationale}</p>
            </>
          )}
          {!!d.spec.facts?.length && (
            <>
              <h2>コピーの根拠</h2>
              <ul className="facts-list">
                {d.spec.facts.map((f, i) => (
                  <li key={i}><strong>{f.claim}</strong><br /><span className="hint">出典：{f.source}</span></li>
                ))}
              </ul>
            </>
          )}
        </div>

        <aside>
          <h2 className="first">採点</h2>
          <table className="list compact">
            <tbody>
              {rubric.criteria.map((c) => {
                const ai = (aiReview?.scores as Record<string, number> | null)?.[c.key];
                const mc = machine?.scores[c.key];
                const score = ai ?? mc;
                return (
                  <tr key={c.key}>
                    <td>{c.label}</td>
                    <td className="num">{score ?? "—"} / {c.points}</td>
                  </tr>
                );
              })}
              <tr>
                <td><strong>合計</strong>（{rubric.passScore}点で合格）</td>
                <td className="num">
                  <strong>{aiReview?.total ?? "—"}</strong>
                  {aiReview && <span className={`score ${aiReview.verdict}`}>{VERDICT_LABEL[aiReview.verdict as keyof typeof VERDICT_LABEL]}</span>}
                </td>
              </tr>
            </tbody>
          </table>
          {!aiReview && <p className="hint">AIによる採点はまだです。表示されている点は自動チェックの結果です。</p>}

          <h2>指摘（{issues.length}）</h2>
          {!issues.length ? (
            <p className="hint">指摘はありません。</p>
          ) : (
            <ul className="issues">
              {issues.map((i, n) => (
                <li key={n} className={i.blocking ? "blocking" : ""}>
                  {i.blocking && <span className="tag">要修正</span>}
                  {i.layerId && <span className="hint">{layerLabel(i.layerId)}：</span>}
                  {i.problem}
                </li>
              ))}
            </ul>
          )}

          <h2>書き出し</h2>
          {blockers.length || missing.length ? (
            <ul className="issues">
              {blockers.map((a) => (
                <li key={a.id} className="blocking"><span className="tag">書き出し不可</span>「{a.label}」が{RIGHTS_LABEL[a.rights]}です</li>
              ))}
              {missing.map((m) => (
                <li key={m} className="blocking"><span className="tag">書き出し不可</span>登録されていない素材を使っています</li>
              ))}
            </ul>
          ) : (
            <p className="hint">{usedAssets.length ? "使っている素材はすべて権利確認済みです。" : "写真などの素材は使っていません。"}</p>
          )}
          {downloads.length ? (
            downloads.map((x) => (
              <p key={x.id}>
                {x.url && <a className="button secondary small" href={x.url}>納品ファイルをダウンロード（{x.format.toUpperCase()}）</a>}
              </p>
            ))
          ) : (problems as string[] | null)?.length === 0 ? (
            <p className="ok">書き出せます。Claude Code に「承認した版を書き出して」と指示してください。</p>
          ) : (
            <p className="hint">承認されると書き出せます。</p>
          )}

          <h2>判断</h2>
          {humanReviews.map((r) => (
            <p key={r.id} className="ok">{VERDICT_LABEL[r.verdict as keyof typeof VERDICT_LABEL]}済み（{new Date(r.created_at).toLocaleString("ja-JP")}）</p>
          ))}
          {/* A decided version is final: changes come as a new version, never by reopening this one. */}
          {canWrite(session.role) && doc && !humanReviews.length && (
            <DecisionForms
              projectId={id}
              deliverableId={d.id}
              versionId={shown.id}
              isLatest={isLatest}
              canDecide={session.role === "owner" || session.role === "director"}
              layers={parts}
            />
          )}

          <h2>版の履歴</h2>
          <ol className="versions">
            {[...d.versions].reverse().map((ver) => {
              const fb = (feedback ?? []).filter((f) => f.deliverable_version_id === ver.id);
              return (
                <li key={ver.id} className={ver.id === shown.id ? "current" : ""}>
                  <Link href={`/projects/${id}/d/${did}?v=${ver.version}`}>v{ver.version}</Link>
                  <span className="hint">　{new Date(ver.created_at).toLocaleString("ja-JP")}　{ver.created_by_user ? "人" : "AI"}</span>
                  {fb.map((f) => (
                    <div key={f.id} className="fb">
                      修正依頼：{f.raw_text}
                      <span className="hint">{f.after_version_id ? "（反映済み）" : "（未反映）"}</span>
                    </div>
                  ))}
                </li>
              );
            })}
          </ol>

          {(d.status === "approved" || d.status === "delivered") && (
            <>
              <h2>公開後の成果</h2>
              {!!outcomes?.length && (
                <table className="list compact">
                  <tbody>
                    {outcomes.map((o) => (
                      <tr key={o.id}>
                        <td>{METRIC_LABEL[o.metric] ?? o.metric}<br /><span className="hint">{o.period_start ?? ""}〜{o.period_end ?? ""}</span></td>
                        <td className="num">{Number(o.value).toLocaleString("ja-JP")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {canWrite(session.role) && <OutcomeForm projectId={id} versionId={shown.id} kind={d.kind === "lp" || d.kind === "site" ? "lp" : d.kind === "banner" ? "banner" : "thumbnail"} />}
              <p className="hint">数字は次の案件で Claude Code が参考にします。広告費や掲載場所の違いがあればメモに残してください。</p>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
