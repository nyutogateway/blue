import Link from "next/link";
import { notFound } from "next/navigation";
import { machineCheck, type Issue } from "@bue/shared/checks";
import { THUMBNAIL_RUBRIC_V1 } from "@bue/shared/rubric";
import { Scene } from "@bue/shared/scene";
import { SceneSvg } from "@/components/scene-svg";
import { assetUrls, loadProject, RIGHTS_LABEL, VERDICT_LABEL } from "@/lib/project-data";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DecisionForms } from "./decision-forms";

const LAYER_KIND = { image: "写真", text: "文字", shape: "図形" } as const;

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
  const parsed = Scene.safeParse(shown.document);
  const scene = parsed.success ? parsed.data : null;
  const urls = await assetUrls(data.assets.filter((a) => a.mime?.startsWith("image/")));
  const machine = scene ? machineCheck(scene, data.brand) : null;

  const supabase = await createClient();
  const [{ data: reviews }, { data: feedback }] = await Promise.all([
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
  ]);
  const aiReview = [...(reviews ?? [])].reverse().find((r) => r.reviewer_type === "ai");
  const humanReviews = (reviews ?? []).filter((r) => r.reviewer_type === "human");

  // Assets this version draws, and whether any of them blocks export.
  const used = new Set<string>();
  if (scene) {
    if ("assetId" in scene.canvas.background) used.add(scene.canvas.background.assetId);
    scene.layers.forEach((l) => l.type === "image" && used.add(l.assetId));
  }
  const usedAssets = data.assets.filter((a) => used.has(a.id));
  const missing = [...used].filter((u) => !data.assets.some((a) => a.id === u));
  const blockers = usedAssets.filter((a) => a.rights !== "verified");

  const issues: Issue[] = [...(machine?.issues ?? []), ...((aiReview?.issues ?? []) as Issue[])];
  const highlight = [...new Set(issues.map((i) => i.layerId).filter(Boolean) as string[])];
  const layerLabel = (lid: string) => {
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
          ) : (
            <div className="broken">この版のシーンデータが壊れています</div>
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
              {THUMBNAIL_RUBRIC_V1.criteria.map((c) => {
                const ai = (aiReview?.scores as Record<string, number> | null)?.[c.key];
                const mc = machine?.scores[c.key as "legibility" | "technical"];
                const score = ai ?? mc;
                return (
                  <tr key={c.key}>
                    <td>{c.label}</td>
                    <td className="num">{score ?? "—"} / {c.points}</td>
                  </tr>
                );
              })}
              <tr>
                <td><strong>合計</strong>（{THUMBNAIL_RUBRIC_V1.passScore}点で合格）</td>
                <td className="num">
                  <strong>{aiReview?.total ?? "—"}</strong>
                  {aiReview && <span className={`score ${aiReview.verdict}`}>{VERDICT_LABEL[aiReview.verdict as keyof typeof VERDICT_LABEL]}</span>}
                </td>
              </tr>
            </tbody>
          </table>
          {!aiReview && <p className="hint">AIによる採点はまだです。可読性と技術品質は自動チェックの点です。</p>}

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
            <p className="hint">{usedAssets.length ? "使っている素材はすべて権利確認済みです。" : "写真などの素材は使っていません。書き出せます。"}</p>
          )}

          <h2>判断</h2>
          {humanReviews.map((r) => (
            <p key={r.id} className="ok">{VERDICT_LABEL[r.verdict as keyof typeof VERDICT_LABEL]}済み（{new Date(r.created_at).toLocaleString("ja-JP")}）</p>
          ))}
          {canWrite(session.role) && scene && (
            <DecisionForms
              projectId={id}
              deliverableId={d.id}
              versionId={shown.id}
              isLatest={isLatest}
              canDecide={session.role === "owner" || session.role === "director"}
              layers={scene.layers.map((l) => ({ id: l.id, label: layerLabel(l.id) }))}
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
        </aside>
      </div>
    </>
  );
}
