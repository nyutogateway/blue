"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const NewFinding = z.object({
  brandId: z.uuid("ブランドを選んでください"),
  source: z.enum(["human", "grok_manual"]),
  kind: z.enum(["market", "competitor", "audience", "regulation", "trend", "fact", "creative"]),
  topic: z.string().trim().max(80),
  claim: z.string().trim().min(4, "わかったことを1文で書いてください").max(400),
  detail: z.string().trim().max(2000),
  urls: z
    .string()
    .trim()
    .transform((v) => v.split(/\s+/).filter(Boolean))
    .refine((us) => us.every((u) => /^https?:\/\/\S+$/.test(u)), "出典は http(s):// で始まるURLを1行に1つ書いてください")
    .refine((us) => us.length <= 10, "出典は10件までです"),
  confidence: z.enum(["low", "medium", "high"]),
});

export type FindingState = { error?: string; ok?: string };

/** A person adds a finding, e.g. pasted from Grok. Web findings from Claude come through the MCP server. */
export async function addFinding(_prev: FindingState, form: FormData): Promise<FindingState> {
  const session = await requireSession();
  if (!canWrite(session.role)) return { error: "閲覧者は追加できません" };
  const parsed = NewFinding.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const f = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("research_findings").insert({
    tenant_id: session.tenantId,
    brand_id: f.brandId,
    source: f.source,
    kind: f.kind,
    topic: f.topic || null,
    claim: f.claim,
    detail: f.detail || null,
    urls: f.urls,
    confidence: f.confidence,
  });
  if (error) return { error: "保存できませんでした" };
  revalidatePath("/knowledge");
  return { ok: "保存しました" };
}

export async function markOutdated(form: FormData) {
  const session = await requireSession();
  if (!canWrite(session.role)) return;
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("research_findings").update({ status: "outdated" }).eq("id", id.data);
  revalidatePath("/knowledge");
}
