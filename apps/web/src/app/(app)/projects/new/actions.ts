"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { BANNER_FORMATS } from "@bue/shared/formats";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const optionalText = z
  .string()
  .trim()
  .max(2000)
  .transform((v) => v || null);

const NewProject = z.object({
  brandId: z.uuid("ブランドを選んでください"),
  genre: z.enum(["youtube_thumbnail", "banner", "lp", "site"]),
  formats: z.array(z.enum(BANNER_FORMATS.map((f) => f.id) as [string, ...string[]])).max(5),
  pagesWanted: optionalText,
  offer: optionalText,
  ctaUrl: z
    .string()
    .trim()
    .max(500)
    .transform((v) => v || null)
    .refine((v) => v === null || /^https:\/\/\S+$/.test(v), "申し込み先は https:// で始まるURLにしてください"),
  title: z.string().trim().min(1, "案件名を入力してください").max(200),
  objective: optionalText,
  target: optionalText,
  videoTitle: optionalText,
  competitors: optionalText,
  budgetUsd: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 10000), "予算は0〜10000の数値です"),
  dueDate: z
    .string()
    .trim()
    .transform((v) => v || null)
    .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "納期の形式が正しくありません"),
});

export type NewProjectState = { error?: string };

export async function createProject(_prev: NewProjectState, form: FormData): Promise<NewProjectState> {
  const session = await requireSession();
  if (!canWrite(session.role)) return { error: "閲覧者は案件を作成できません" };

  const parsed = NewProject.safeParse({ offer: "", ctaUrl: "", pagesWanted: "", videoTitle: "", ...Object.fromEntries(form), formats: form.getAll("formats") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  if (p.genre === "lp" && !p.offer) return { error: "何を案内するページかを書いてください" };
  if (p.genre === "banner" && !p.offer) return { error: "バナーで伝える内容を書いてください" };
  if (p.genre === "banner" && !p.formats.length) return { error: "バナーのサイズを1つ以上選んでください" };
  if (p.genre === "site" && !p.offer) return { error: "会社・お店について書いてください" };

  const supabase = await createClient();
  const { data: brand } = await supabase.from("brands").select("id, client_id").eq("id", p.brandId).maybeSingle();
  if (!brand) return { error: "ブランドが見つかりません" };

  const { data: project, error } = await supabase
    .from("projects")
    .insert({
      tenant_id: session.tenantId,
      client_id: brand.client_id,
      brand_id: brand.id,
      genre: p.genre,
      title: p.title,
      objective: p.objective,
      target: p.target,
      budget_usd: p.budgetUsd,
      due_date: p.dueDate,
      created_by: session.userId,
    })
    .select("id")
    .single();
  if (error) return { error: "案件を保存できませんでした" };

  // The brief is versioned separately so later edits keep history.
  const { error: briefError } = await supabase.from("briefs").insert({
    tenant_id: session.tenantId,
    project_id: project.id,
    version: 1,
    content: {
      objective: p.objective,
      target: p.target,
      ...(p.genre === "youtube_thumbnail" ? { videoTitle: p.videoTitle } : { offer: p.offer, ctaUrl: p.ctaUrl }),
      ...(p.genre === "banner" ? { formats: p.formats } : {}),
      ...(p.genre === "site" ? { pagesWanted: p.pagesWanted } : {}),
      competitorChannels: p.competitors?.split(/\s*\n\s*/).filter(Boolean) ?? [],
    },
  });
  if (briefError) return { error: "ブリーフを保存できませんでした" };

  await supabase.from("audit_logs").insert({
    tenant_id: session.tenantId,
    actor: session.userId,
    action: "project.create",
    target_table: "projects",
    target_id: project.id,
  });

  revalidatePath("/projects");
  redirect(`/projects/${project.id}`);
}
