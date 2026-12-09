"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { canWrite, requireSession } from "@/lib/session";
import { FONT_FAMILIES } from "@/lib/font-catalog";
import { createClient } from "@/lib/supabase/server";

const NewBrand = z
  .object({
    clientId: z.string().trim(),
    clientName: z.string().trim().max(200),
    brandName: z.string().trim().min(1, "ブランド名を入力してください").max(200),
    tone: z.string().trim().max(2000),
    photoDirection: z.string().trim().max(2000),
    colors: z
      .string()
      .trim()
      .transform((v) => v.split(/[\s,、]+/).filter(Boolean).map((c) => (c.startsWith("#") ? c : `#${c}`)))
      .refine((cs) => cs.every((c) => /^#[0-9A-Fa-f]{6}$/.test(c)), "色は #RRGGBB の形式で入力してください")
      .refine((cs) => cs.length <= 8, "色は8つまでです"),
  })
  .refine((v) => v.clientId !== "new" || v.clientName.length > 0, {
    message: "新しいクライアント名を入力してください",
  });

export type NewBrandState = { error?: string };

export async function createBrand(_prev: NewBrandState, form: FormData): Promise<NewBrandState> {
  const session = await requireSession();
  if (!canWrite(session.role)) return { error: "閲覧者はブランドを登録できません" };

  const parsed = NewBrand.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const b = parsed.data;
  const fonts = [...new Set(form.getAll("fonts").map(String))].filter((f) => FONT_FAMILIES.includes(f));
  if (!fonts.length) return { error: "フォントを1つ以上選んでください" };

  const supabase = await createClient();
  const { data: brandId, error } = await supabase.rpc("create_brand", {
    p_tenant: session.tenantId,
    p_client_id: b.clientId === "new" ? null : b.clientId,
    p_client_name: b.clientName,
    p_brand_name: b.brandName,
    p_tone: b.tone || null,
    p_photo_direction: b.photoDirection || null,
    p_colors: b.colors,
  });
  if (error) return { error: "ブランドを保存できませんでした" };

  const { error: fontError } = await supabase
    .from("brand_assets")
    .insert(fonts.map((value) => ({ tenant_id: session.tenantId, brand_id: brandId, kind: "font", value })));
  if (fontError) return { error: "フォントを保存できませんでした" };

  await supabase.from("audit_logs").insert({
    tenant_id: session.tenantId,
    actor: session.userId,
    action: "brand.create",
    target_table: "brands",
    target_id: brandId,
  });

  revalidatePath("/brands");
  redirect("/brands");
}
