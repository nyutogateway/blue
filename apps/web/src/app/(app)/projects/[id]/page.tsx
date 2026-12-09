import Link from "next/link";
import { notFound } from "next/navigation";
import { SceneSvg } from "@/components/scene-svg";
import { assetUrls, KIND_LABEL, loadProject, RIGHTS_LABEL, VERDICT_LABEL } from "@/lib/project-data";
import { canWrite, requireSession } from "@/lib/session";
import { STATUS_LABEL } from "../labels";
import { setRights } from "./assets/actions";
import { AssetForm } from "./assets/asset-form";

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
  const b = (brief?.content ?? {}) as { objective?: string; target?: string; videoTitle?: string; competitorChannels?: string[] };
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
          <dt>動画タイトル</dt><dd>{b.videoTitle || "—"}</dd>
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
          <p>まだ案がありません。Claude Code で次のように指示すると、3案が作られてここに並びます。</p>
          <pre className="command">この案件のサムネイル3案を作って（案件ID: {project.id}）</pre>
          <p className="hint">先に出演者写真と文字起こしを下の「素材」に追加しておくと、動画の内容に沿った案になります。</p>
        </div>
      ) : (
        <div className="drafts">
          {deliverables.map((d) => {
            const review = [...d.reviews].reverse().find((r) => r.reviewer_type !== "human");
            const human = [...d.reviews].reverse().find((r) => r.reviewer_type === "human");
            return (
              <Link key={d.id} href={`/projects/${project.id}/d/${d.id}`} className="draft">
                {d.scene ? <SceneSvg scene={d.scene} assetUrls={urls} showBadge title={d.spec.axis} /> : <div className="broken">表示できない案です</div>}
                <div className="draft-meta">
                  <div className="draft-title">案{d.spec.draft ?? ""}　{d.spec.axis ?? ""}</div>
                  <div className="hint">{d.spec.layout ?? ""}　v{d.latest.version}</div>
                  <div className="draft-tags">
                    <span className="status">{DELIVERABLE_STATUS[d.status] ?? d.status}</span>
                    {review && (
                      <span className={`score ${review.verdict}`}>
                        {review.total ?? "—"}点 {VERDICT_LABEL[review.verdict]}
                      </span>
                    )}
                    {human && <span className="status">{VERDICT_LABEL[human.verdict]}（人）</span>}
                  </div>
                </div>
                {d.scene && (
                  <div className="phone" aria-label="スマホの一覧表示と同じ大きさ">
                    <div className="phone-thumb"><SceneSvg scene={d.scene} assetUrls={urls} showBadge /></div>
                    <span className="hint">スマホ一覧の実寸</span>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      <h2>素材（{assets.length}）</h2>
      {!!assets.length && (
        <table className="list">
          <thead><tr><th></th><th>素材名</th><th>種類</th><th>権利者 / 同意</th><th>権利</th>{directs && <th></th>}</tr></thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.id}>
                <td className="thumbcell">{urls[a.id] ? <img src={urls[a.id]} alt="" /> : <span className="hint">テキスト</span>}</td>
                <td>{a.label ?? a.storage_path.split("/").pop()}</td>
                <td>{KIND_LABEL[a.kind] ?? a.kind}</td>
                <td className="hint">
                  {a.rights_holder ?? "—"}
                  {a.consent_ref && <><br />同意：{a.consent_ref}</>}
                </td>
                <td>{a.kind === "other" ? <span className="hint">対象外</span> : <span className={`status rights-${a.rights}`}>{RIGHTS_LABEL[a.rights]}</span>}</td>
                {directs && (
                  <td>
                    {a.kind !== "other" && a.rights !== "verified" && (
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
          <AssetForm projectId={project.id} />
        </section>
      )}
    </>
  );
}
