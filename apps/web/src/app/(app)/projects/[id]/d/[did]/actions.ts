"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const Target = z.object({ projectId: z.uuid(), deliverableId: z.uuid(), versionId: z.uuid() });

export type DecisionState = { error?: string; ok?: string };

async function latestVersionId(supabase: Awaited<ReturnType<typeof createClient>>, deliverableId: string) {
  const { data } = await supabase
    .from("deliverable_versions")
    .select("id")
    .eq("deliverable_id", deliverableId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.id ?? null;
}

/** A director approves the exact version they looked at. Approving a stale version is refused. */
export async function approve(_prev: DecisionState, form: FormData): Promise<DecisionState> {
  const session = await requireSession();
  if (!["owner", "director"].includes(session.role)) return { error: "承認できるのはディレクターと管理者だけです" };
  const t = Target.safeParse(Object.fromEntries(form));
  if (!t.success) return { error: "対象が正しくありません" };
  const supabase = await createClient();
  if ((await latestVersionId(supabase, t.data.deliverableId)) !== t.data.versionId) {
    return { error: "表示中の版より新しい版があります。最新の版を確認してから承認してください" };
  }
  const { error } = await supabase.from("reviews").insert({
    tenant_id: session.tenantId,
    deliverable_version_id: t.data.versionId,
    reviewer_type: "human",
    reviewer_user: session.userId,
    verdict: "approve",
  });
  if (error) return { error: "承認を記録できませんでした" };
  await supabase.from("deliverables").update({ status: "approved" }).eq("id", t.data.deliverableId);
  await supabase.from("audit_logs").insert({
    tenant_id: session.tenantId,
    actor: session.userId,
    action: "deliverable.approve",
    target_table: "deliverable_versions",
    target_id: t.data.versionId,
  });
  revalidatePath(`/projects/${t.data.projectId}`, "layout");
  return { ok: "承認しました" };
}

export async function reject(_prev: DecisionState, form: FormData): Promise<DecisionState> {
  const session = await requireSession();
  if (!["owner", "director"].includes(session.role)) return { error: "不採用にできるのはディレクターと管理者だけです" };
  const t = Target.safeParse(Object.fromEntries(form));
  if (!t.success) return { error: "対象が正しくありません" };
  const supabase = await createClient();
  const { error } = await supabase.from("reviews").insert({
    tenant_id: session.tenantId,
    deliverable_version_id: t.data.versionId,
    reviewer_type: "human",
    reviewer_user: session.userId,
    verdict: "reject",
  });
  if (error) return { error: "記録できませんでした" };
  await supabase.from("deliverables").update({ status: "rejected" }).eq("id", t.data.deliverableId);
  revalidatePath(`/projects/${t.data.projectId}`, "layout");
  return { ok: "不採用にしました" };
}

const ChangeRequest = Target.extend({
  text: z.string().trim().min(4, "どこをどう直すかを書いてください").max(2000),
  layers: z.array(z.string()).max(30),
});

/** Feedback goes to the version it was written against. Claude Code reads open feedback and proposes a new version. */
export async function requestChanges(_prev: DecisionState, form: FormData): Promise<DecisionState> {
  const session = await requireSession();
  if (!canWrite(session.role)) return { error: "閲覧者は修正を依頼できません" };
  const parsed = ChangeRequest.safeParse({ ...Object.fromEntries(form), layers: form.getAll("layers").map(String) });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const f = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("feedback").insert({
    tenant_id: session.tenantId,
    deliverable_version_id: f.versionId,
    author_id: session.userId,
    raw_text: f.text,
    target_layer_ids: f.layers,
  });
  if (error) return { error: "修正依頼を保存できませんでした" };
  await supabase.from("deliverables").update({ status: "in_progress" }).eq("id", f.deliverableId);
  revalidatePath(`/projects/${f.projectId}`, "layout");
  return { ok: "修正依頼を保存しました。Claude Code に「修正依頼を反映して」と指示すると新しい版が作られます" };
}

const Outcome = z.object({
  projectId: z.uuid(),
  versionId: z.uuid(),
  metric: z.enum(["ctr", "impressions", "views", "avg_view_pct", "cvr", "conversions"]),
  value: z.coerce.number().min(0).max(1e12),
  periodStart: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
  periodEnd: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
  note: z.string().trim().max(300),
});

/** Results measured after publishing, typed in from YouTube Studio or an ad dashboard. */
export async function recordOutcome(_prev: DecisionState, form: FormData): Promise<DecisionState> {
  const session = await requireSession();
  if (!canWrite(session.role)) return { error: "閲覧者は記録できません" };
  const parsed = Outcome.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "入力を確認してください" };
  const o = parsed.data;
  if (["ctr", "avg_view_pct", "cvr"].includes(o.metric) && o.value > 100) return { error: "割合は0〜100で入力してください" };
  const supabase = await createClient();
  const { error } = await supabase.from("outcomes").insert({
    tenant_id: session.tenantId,
    deliverable_version_id: o.versionId,
    source: "manual",
    metric: o.metric,
    value: o.value,
    period_start: o.periodStart || null,
    period_end: o.periodEnd || null,
    context: o.note ? { note: o.note } : {},
  });
  if (error) return { error: "記録できませんでした" };
  revalidatePath(`/projects/${o.projectId}`, "layout");
  return { ok: "記録しました" };
}
