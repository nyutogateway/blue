import Link from "next/link";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { GENRE_LABEL, STATUS_LABEL } from "./labels";

export default async function ProjectsPage() {
  const session = await requireSession();
  const supabase = await createClient();
  const { data: projects, error } = await supabase
    .from("projects")
    .select("id, title, genre, status, due_date, clients(name), brands(name)")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);

  return (
    <>
      <div className="toolbar">
        <h1>案件</h1>
        {canWrite(session.role) && <Link className="button" href="/projects/new">新規案件</Link>}
      </div>
      {!projects.length ? (
        <div className="empty">まだ案件がありません。先にブランドを登録してから、案件を作成してください。</div>
      ) : (
        <table className="list">
          <thead>
            <tr><th>案件名</th><th>制作物</th><th>クライアント / ブランド</th><th>納期</th><th>状態</th></tr>
          </thead>
          <tbody>
            {projects.map((p) => (
              <tr key={p.id}>
                <td><Link href={`/projects/${p.id}`}>{p.title}</Link></td>
                <td>{GENRE_LABEL[p.genre as keyof typeof GENRE_LABEL] ?? p.genre}</td>
                <td>
                  {(p.clients as unknown as { name: string } | null)?.name} / {(p.brands as unknown as { name: string } | null)?.name}
                </td>
                <td>{p.due_date ?? "—"}</td>
                <td><span className="status">{STATUS_LABEL[p.status] ?? p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
