import { requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

// Items that need a person's decision. Filled in as workflow steps arrive (Phase 2).
export default async function InboxPage() {
  await requireSession();
  const supabase = await createClient();
  const { data: waiting } = await supabase
    .from("step_runs")
    .select("id, step_key, status, workflow_runs(project_id, projects(title))")
    .in("status", ["waiting_human", "stopped_budget"])
    .limit(50);
  const { data: candidates } = await supabase
    .from("brand_rules")
    .select("id, rule, brands(name)")
    .eq("status", "candidate")
    .limit(50);

  const empty = !waiting?.length && !candidates?.length;
  return (
    <>
      <h1>受信箱</h1>
      {empty && <div className="empty">判断待ちの項目はありません。</div>}
      {!!waiting?.length && (
        <>
          <h2>判断待ちの工程</h2>
          <table className="list">
            <thead><tr><th>案件</th><th>工程</th><th>状態</th></tr></thead>
            <tbody>
              {waiting.map((s) => {
                const run = s.workflow_runs as unknown as { projects: { title: string } | null } | null;
                return (
                  <tr key={s.id}>
                    <td>{run?.projects?.title}</td>
                    <td>{s.step_key}</td>
                    <td><span className="status">{s.status === "stopped_budget" ? "予算上限で停止" : "判断待ち"}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      {!!candidates?.length && (
        <>
          <h2>ルール候補の承認</h2>
          <table className="list">
            <thead><tr><th>ブランド</th><th>候補</th></tr></thead>
            <tbody>
              {candidates.map((r) => (
                <tr key={r.id}>
                  <td>{(r.brands as unknown as { name: string } | null)?.name ?? "ハウススタイル"}</td>
                  <td>{r.rule}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
