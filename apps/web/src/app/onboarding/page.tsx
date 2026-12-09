import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";

async function createWorkspace(form: FormData) {
  "use server";
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_workspace", { workspace_name: name });
  if (error) throw new Error(error.message);
  redirect("/projects");
}

export default function OnboardingPage() {
  return (
    <main className="center">
      <div className="panel">
        <h1>ワークスペースの作成</h1>
        <Suspense fallback={<p className="hint">読み込み中…</p>}>
          <OnboardingForm />
        </Suspense>
      </div>
    </main>
  );
}

async function OnboardingForm() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { count } = await supabase.from("members").select("tenant_id", { count: "exact", head: true }).eq("user_id", data.user.id);
  if (count) redirect("/inbox");
  return (
    <>
      <p>最初に、制作を管理するワークスペースを作ります。作成した人が管理者になります。</p>
      <form action={createWorkspace} className="stack">
        <label>
          ワークスペース名
          <input name="name" required maxLength={80} placeholder="例：Bue 制作部" />
        </label>
        <button className="button" type="submit">作成する</button>
      </form>
    </>
  );
}
