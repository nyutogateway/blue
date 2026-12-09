import Link from "next/link";
import { redirect } from "next/navigation";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ProjectForm } from "./project-form";

export default async function NewProjectPage() {
  const session = await requireSession();
  if (!canWrite(session.role)) redirect("/projects");

  const supabase = await createClient();
  const { data: brands } = await supabase.from("brands").select("id, name, clients(name)").order("name");

  if (!brands?.length) {
    return (
      <>
        <h1>新規案件</h1>
        <div className="empty">
          案件を作る前にブランドを登録してください。<br />
          <Link href="/brands/new">ブランドを登録する</Link>
        </div>
      </>
    );
  }

  const options = brands.map((b) => ({
    id: b.id,
    label: `${(b.clients as unknown as { name: string } | null)?.name ?? ""} / ${b.name}`,
  }));
  return (
    <>
      <h1>新規案件</h1>
      <ProjectForm brands={options} />
    </>
  );
}
