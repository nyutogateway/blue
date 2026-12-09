import Link from "next/link";
import { notFound } from "next/navigation";
import { PageFrame } from "@/components/page-frame";
import { SceneSvg } from "@/components/scene-svg";
import { ResearchList } from "@/components/research-list";
import { exportUrls, loadResearch } from "@/lib/research-data";
import { docHtml, KIND_TITLE } from "@/lib/documents";
import { SCENE_FORMATS } from "@bue/shared/formats";
import { assetUrls, KIND_LABEL, loadProject, RIGHTS_LABEL, VERDICT_LABEL } from "@/lib/project-data";
import { canWrite, requireSession } from "@/lib/session";
import { STATUS_LABEL } from "../labels";
import { setRights } from "./assets/actions";
import { AssetForm } from "./assets/asset-form";

const COMMAND: Record<string, (id: string) => string> = {
  youtube_thumbnail: (id) => `この案件のサムネイル3案を作って（案件ID: ${id}）`,
  banner: (id) => `この案件のバナー3案を作って。承認したら他のサイズも作って（案件ID: ${id}）`,
  lp: (id) => `この案件のLPを、競合を調べてから2案作って（案件ID: ${id}）`,
  site: (id) => `この案件のHPを、競合を調べてから作って（案件ID: ${id}）`,
};

const DELIVERABLE_STATUS: Record<string, string> = {
  in_progress: "制作中",
  in_review: "確認待ち",
  approved: "承認済み",
  rejected: "不採用",
  delivered: "納品済み",
};

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  const data = await loadProject(id);
  if (!data) notFound();
  const { project, brief, assets, deliverables, brand } = data;
  const urls = await assetUrls(assets.filter((a) => a.mime?.startsWith("image/")));
  const writable = canWrite(session.role);
  const directs = session.role === "owner" || session.role === "director";
  const b = (brief?.content ?? {}) as { objective?: string; target?: string; videoTitle?: string; offer?: string; ctaUrl?: string; formats?: string[]; pagesWanted?: string; competitorChannels?: string[] };
  const genre = project.genre as string;
  const thumb = genre === "youtube_thumbnail";
  const [research, downloads] = await Promise.all([
    loadResearch({ brandId: project.brand_id, limit: 8 }),
    exportUrls(deliverables.flatMap((d) => d.exports)),
  ]);
  const client = project.clients as unknown as { name: string } | null;
  const brandRow = project.brands as unknown as { name: string; tone: string | null } | null;

  return (
    <>
      <p className="crumbs"><Link href="/projects">案件</Link> / {project.title}</p>
      <div className="toolbar">
        <h1>{project.title}</h1>
        <span className="status">{STATUS_LABEL[project.status] ?? project.status}</span>
      </div>

      <section className="facts">
        <dl>
          <dt>クライアント / ブランド</dt><dd>{client?.name} / {brandRow?.name}</dd>
          <dt>制作物</dt><dd>{KIND_TITLE[genre] ?? genre}</dd>
          {thumb ? (
            <><dt>動画タイトル</dt><dd>{b.videoTitle || "—"}</dd></>
          ) : (
            <>
              <dt>{genre === "site" ? "会社・お店について" : "伝える内容"}</dt><dd className="pre">{b.offer || "—"}</dd>
              {genre === "site" && <><dt>載せたいページ</dt><dd className="pre">{b.pagesWanted || "—"}</dd></>}
              {genre === "banner" && <><dt>サイズ</dt><dd>{(b.formats ?? []).map((f) => SCENE_FORMATS[f]?.label ?? f).join("、") || "—"}</dd></>}
              <dt>{genre === "site" ? "問い合わせ先" : "リンク先"}</dt><dd>{b.ctaUrl || "—"}</dd>
            </>
          )}
          <dt>目的</dt><dd>{b.objective || "—"}</dd>
          <dt>ターゲット</dt><dd>{b.target || "—"}</dd>
          <dt>ブランドの色</dt>
          <dd>
            <span className="swatches">{brand.colors.map((c) => <span key={c} className="swatch" style={{ background: c }} title={c} />)}</span>
          </dd>
          <dt>使えるフォント</dt><dd>{brand.fonts.length ? brand.fonts.join("、") : "未登録（ブランド設定で登録してください）"}</dd>
          <dt>納期</dt><dd>{project.due_date ?? "—"}</dd>
        </dl>
      </section>

      <h2>案（{deliverables.length}）</h2>
      {!deliverables.length ? (
        <div className="empty left">
          <p>まだ案がありません。Claude Code で次のように指示すると、案が作られてここに並びます。</p>
          <pre className="command">{COMMAND[genre]?.(project.id) ?? `この案件の案を作って（案件ID: ${project.id}）`}</pre>
          <p className="hint">{thumb ? "先に出演者写真と文字起こしを下の「素材」に追加しておくと、動画の内容に沿った案になります。" : "先に写真や資料を下の「素材」に追加しておくと、事実に沿った案になります。"}</p>
        </div>
      ) : (
        <div className="drafts">
          {deliverables.map((d) => {
            const review = [...d.reviews].reverse().find((r) => r.reviewer_type !== "human");
            const human = [...d.reviews].reverse().find((r) => r.reviewer_type === "human");
            return (
              <Link key={d.id} href={`/projects/${project.id}/d/${d.id}`} className="draft">
                {d.doc?.kind === "scene" ? (
                  <div className="scene-card" style={{ maxWidth: Math.round((320 * d.doc.scene.canvas.w) / d.doc.scene.canvas.h) }}>
                    <SceneSvg scene={d.doc.scene} assetUrls={urls} showBadge={d.doc.format.badge} title={d.spec.axis} />
                  </div>
                ) : d.doc ? (
                  <PageFrame html={docHtml(d.doc, { assetUrls: urls })} width={1280} height={800} scale={0.27} scroll={false} title={d.spec.axis ?? "ページ"} />
                ) : (
                  <div className="broken">表示できない案です</div>
                )}
                <div className="draft-meta">
                  <div className="draft-title">案{d.spec.draft ?? ""}　{d.spec.axis ?? ""}</div>
                  <div className="hint">
                    {d.doc?.kind === "scene" && d.kind === "banner" && <>{d.doc.format.label}　</>}
                    {d.doc?.kind === "site" && <>{d.doc.site.pages.length}ページ　</>}
                    {d.spec.layout ?? ""}　v{d.latest.version}
                  </div>
                  <div className="draft-tags">
                    <span className="status">{DELIVERABLE_STATUS[d.status] ?? d.status}</span>
                    {review && (
                      <span className={`score ${review.verdict}`}>
                        {review.total ?? "—"}点 {VERDICT_LABEL[review.verdict]}
                      </span>
                    )}
                    {human && <span className="status">{VERDICT_LABEL[human.verdict]}（人）</span>}
                    {!!d.exports.length && <span className="status rights-verified">書き出し済み</span>}
                  </div>
                </div>
                {(d.doc?.kind === "page" || d.doc?.kind === "site") && (
                  <div className="phone" aria-label="スマホ表示">
                    <PageFrame html={docHtml(d.doc, { assetUrls: urls })} width={390} height={844} scale={0.3} scroll={false} title="スマホ表示" />
                    <span className="hint">スマホの最初の画面</span>
                  </div>
                )}
                {d.doc?.kind === "scene" && (
                  <div className="phone" aria-label="よく見られる大きさ">
                    <div style={{ width: Math.min(d.doc.format.smallWidth, 168) }}><SceneSvg scene={d.doc.scene} assetUrls={urls} showBadge={d.doc.format.badge} /></div>
                    <span className="hint">{d.doc.format.smallWidth <= 168 ? "スマホ一覧の実寸" : "縮小表示"}</span>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {!!downloads.length && (
        <>
          <h2>納品ファイル</h2>
          <table className="list">
            <thead><tr><th>案</th><th>版</th><th>形式</th><th>書き出し日時</th><th></th></tr></thead>
            <tbody>
              {downloads.map((x) => {
                const d = deliverables.find((dd) => dd.exports.some((e) => e.id === x.id))!;
                const v = d.versions.find((vv) => vv.id === x.deliverable_version_id);
                return (
                  <tr key={x.id}>
                    <td>案{d.spec.draft}　{d.spec.axis}</td>
                    <td>v{v?.version}</td>
                    <td>{x.format.toUpperCase()}</td>
                    <td>{new Date(x.created_at).toLocaleString("ja-JP")}</td>
                    <td>{x.url ? <a className="button secondary small" href={x.url}>ダウンロード</a> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      <h2>リサーチ（このブランド）</h2>
      <ResearchList items={research} empty="まだ保存された調査結果はありません。Claude Code に「このブランドの競合を調べて保存して」と頼むか、ナレッジ画面で追加できます。" />
      <p className="hint"><Link href={`/knowledge?brand=${project.brand_id}`}>ナレッジですべて見る</Link></p>

      <h2>素材（{assets.length}）</h2>
      {!!assets.length && (
        <table className="list">
          <thead><tr><th></th><th>素材名</th><th>種類</th><th>権利者 / 同意</th><th>権利</th>{directs && <th></th>}</tr></thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.id}>
                <td className="thumbcell">{urls[a.id] ? <img src={urls[a.id]} alt="" /> : <span className="hint">テキスト</span>}</td>
                <td>{a.label ?? a.storage_path.split("/").pop()}</td>
                <td>
                  {KIND_LABEL[a.kind] ?? a.kind}
                  {a.has_person && <><br /><span className="hint">人物（顔は加工しない）</span></>}
                  {a.derived_from && <><br /><span className="hint">元：{assets.find((x) => x.id === a.derived_from)?.label ?? "写真"}</span></>}
                  {a.origin === "generated" && <><br /><span className="hint" title={a.prompt ?? ""}>画像生成AI{a.generator && a.generator !== "manual" ? `（${a.generator}）` : "（手動）"}</span></>}
                </td>
                <td className="hint">
                  {a.rights_holder ?? "—"}
                  {a.consent_ref && <><br />同意：{a.consent_ref}</>}
                </td>
                <td>{a.kind === "other" ? <span className="hint">対象外</span> : <span className={`status rights-${a.rights}`}>{RIGHTS_LABEL[a.rights]}</span>}</td>
                {directs && (
                  <td>
                    {a.derived_from ? (
                      <span className="hint">元の写真に従う</span>
                    ) : a.kind !== "other" && a.rights !== "verified" && (
                      <form action={setRights}>
                        <input type="hidden" name="projectId" value={project.id} />
                        <input type="hidden" name="assetId" value={a.id} />
                        <input type="hidden" name="rights" value="verified" />
                        <button className="button secondary small" type="submit">確認済みにする</button>
                      </form>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {writable && (
        <section className="add">
          <h3>素材を追加</h3>
          <AssetForm projectId={project.id} photos={assets.filter((a) => a.kind === "photo").map((a) => ({ id: a.id, label: a.label ?? a.storage_path.split("/").pop()! }))} />
        </section>
      )}
    </>
  );
}
