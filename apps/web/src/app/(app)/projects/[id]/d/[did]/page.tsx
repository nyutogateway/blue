import Link from "next/link";
import { notFound } from "next/navigation";
import { machineCheck, pageCheck, type Issue } from "@bue/shared/checks";
import { Page } from "@bue/shared/page";
import { LP_RUBRIC_V1, THUMBNAIL_RUBRIC_V1, type Rubric } from "@bue/shared/rubric";
import { Scene } from "@bue/shared/scene";
import { PageFrame } from "@/components/page-frame";
import { SceneSvg } from "@/components/scene-svg";
import { exportUrls } from "@/lib/research-data";
import { OutcomeForm } from "./outcome-form";
import { assetUrls, loadProject, RIGHTS_LABEL, VERDICT_LABEL } from "@/lib/project-data";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DecisionForms } from "./decision-forms";

const LAYER_KIND = { image: "写真", text: "文字", shape: "図形" } as const;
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
const METRIC_LABEL: Record<string, string> = { ctr: "クリック率（%）", impressions: "表示回数", views: "視聴回数", avg_view_pct: "平均視聴率（%）", cvr: "申込率（%）", conversions: "申込数" };

export default async function DraftPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; did: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const [{ id, did }, { v }] = await Promise.all([params, searchParams]);
  const session = await requireSession();
  const data = await loadProject(id);
  const d = data?.deliverables.find((x) => x.id === did);
  if (!data || !d) notFound();

  const shown = d.versions.find((x) => String(x.version) === v) ?? d.latest;
  const isLatest = shown.id === d.latest.id;
  const isPage = (shown.document as { schema?: string })?.schema === "page/1";
  const scene = isPage ? null : (Scene.safeParse(shown.document).data ?? null);
  const page = isPage ? (Page.safeParse(shown.document).data ?? null) : null;
  const urls = await assetUrls(data.assets.filter((a) => a.mime?.startsWith("image/")));
  const machine: { issues: Issue[]; scores: Record<string, number> } | null = scene
    ? machineCheck(scene, data.brand)
    : page
      ? (() => {
          const m = pageCheck(page, data.brand);
          return { issues: m.issues.map((i) => ({ ...i, layerId: i.sectionId }) as unknown as Issue), scores: m.scores };
        })()
      : null;
  const rubric: Rubric = isPage ? LP_RUBRIC_V1 : THUMBNAIL_RUBRIC_V1;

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
  const used = new Set<string>();
  if (scene) {
    if ("assetId" in scene.canvas.background) used.add(scene.canvas.background.assetId);
    scene.layers.forEach((l) => l.type === "image" && used.add(l.assetId));
  }
  if (page) {
    page.sections.forEach((sec) => {
      if ("imageAssetId" in sec && sec.imageAssetId) used.add(sec.imageAssetId);
      if (sec.type === "features") sec.items.forEach((it) => it.imageAssetId && used.add(it.imageAssetId));
    });
  }
  const usedAssets = data.assets.filter((a) => used.has(a.id));
  const missing = [...used].filter((u) => !data.assets.some((a) => a.id === u));
  const blockers = usedAssets.filter((a) => a.rights !== "verified");

  const issues: Issue[] = [...(machine?.issues ?? []), ...((aiReview?.issues ?? []) as Issue[])];
  const highlight = [...new Set(issues.map((i) => i.layerId).filter(Boolean) as string[])];
  const layerLabel = (lid: string) => {
    if (page) {
      const sec = page.sections.find((x) => x.id === lid);
      if (!sec) return lid;
      const head = sec.type === "hero" ? sec.headline : sec.heading;
      return `${SECTION_KIND[sec.type] ?? sec.type}「${head.slice(0, 14)}」`;
    }
    const l = scene?.layers.find((x) => x.id === lid);
    if (!l) return lid;
    return l.type === "text" ? `文字「${l.text.replace(/\n/g, " ").slice(0, 14)}」` : `${LAYER_KIND[l.type]}（${l.id}）`;
  };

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
          {scene ? (
            <SceneSvg scene={scene} assetUrls={urls} showBadge highlight={highlight} title={d.spec.axis} />
          ) : page ? (
            <div className="frames">
              <div><PageFrame page={page} assetUrls={urls} width={390} height={844} highlight={highlight} title="スマホ表示" /><span className="hint">スマホ（390px）</span></div>
              <div><PageFrame page={page} assetUrls={urls} width={1280} height={800} scale={0.5} highlight={highlight} title="PC表示" /><span className="hint">PC（1280px・50%表示）</span></div>
            </div>
          ) : (
            <div className="broken">この版のデータが壊れています</div>
          )}
          {scene && (
            <div className="sizes">
              <div style={{ width: 168 }}><SceneSvg scene={scene} assetUrls={urls} showBadge /><span className="hint">スマホ一覧（168px）</span></div>
              <div style={{ width: 246 }}><SceneSvg scene={scene} assetUrls={urls} showBadge /><span className="hint">PCおすすめ欄（246px）</span></div>
              <div style={{ width: 360 }}><SceneSvg scene={scene} assetUrls={urls} showBadge /><span className="hint">スマホのホーム（360px）</span></div>
            </div>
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
          {canWrite(session.role) && (scene || page) && !humanReviews.length && (
            <DecisionForms
              projectId={id}
              deliverableId={d.id}
              versionId={shown.id}
              isLatest={isLatest}
              canDecide={session.role === "owner" || session.role === "director"}
              layers={(page ? page.sections.map((x) => x.id) : scene!.layers.map((l) => l.id)).map((lid) => ({ id: lid, label: layerLabel(lid) }))}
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
              {canWrite(session.role) && <OutcomeForm projectId={id} versionId={shown.id} kind={isPage ? "lp" : "thumbnail"} />}
              <p className="hint">数字は次の案件で Claude Code が参考にします。広告費や掲載場所の違いがあればメモに残してください。</p>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
