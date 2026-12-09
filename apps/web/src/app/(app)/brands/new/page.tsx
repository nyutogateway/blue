import { redirect } from "next/navigation";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { BrandForm } from "./brand-form";

export default async function NewBrandPage() {
  const session = await requireSession();
  if (!canWrite(session.role)) redirect("/brands");
  const supabase = await createClient();
  const { data: clients } = await supabase.from("clients").select("id, name").order("name");
  return (
    <>
      <h1>ブランドを登録</h1>
      <BrandForm clients={clients ?? []} />
    </>
  );
}
