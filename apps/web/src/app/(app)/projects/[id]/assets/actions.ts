"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const MAX_BYTES = 25 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const TEXT_TYPES = ["text/plain", "text/vtt", "application/x-subrip"];

const NewAsset = z.object({
  projectId: z.uuid(),
  kind: z.enum(["photo", "cutout", "background", "logo", "other"]),
  label: z.string().trim().min(1, "素材名を入力してください").max(200),
  origin: z.enum(["upload", "stock", "generated"]),
  rightsHolder: z.string().trim().max(200),
  license: z.string().trim().max(500),
  consentRef: z.string().trim().max(500),
  hasPerson: z.literal("on").optional(),
  derivedFrom: z.union([z.uuid(), z.literal("")]).optional(),
  prompt: z.string().trim().max(2000).optional(),
});

export type AssetFormState = { error?: string; ok?: string };

export async function uploadAsset(_prev: AssetFormState, form: FormData): Promise<AssetFormState> {
  const session = await requireSession();
  if (!canWrite(session.role)) return { error: "閲覧者は素材を追加できません" };

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "ファイルを選んでください" };
  if (file.size > MAX_BYTES) return { error: "ファイルは25MBまでです" };
  // Some browsers send .srt/.vtt without a type; fall back on the extension.
  const type = file.type || (/\.(srt)$/i.test(file.name) ? "application/x-subrip" : /\.vtt$/i.test(file.name) ? "text/vtt" : /\.txt$/i.test(file.name) ? "text/plain" : "");
  if (![...IMAGE_TYPES, ...TEXT_TYPES].includes(type)) return { error: "画像（PNG/JPEG/WebP）か文字起こし（TXT/VTT/SRT）を選んでください" };

  const parsed = NewAsset.safeParse(Object.fromEntries([...form.entries()].filter(([k]) => k !== "file")));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const a = parsed.data;
  if (a.kind === "other" && !TEXT_TYPES.includes(type)) return { error: "文字起こし・資料にはテキストファイルを選んでください" };
  if (a.kind !== "other" && !IMAGE_TYPES.includes(type)) return { error: "画像ファイルを選んでください" };
  const derived = a.kind === "cutout" && a.derivedFrom ? a.derivedFrom : null;
  const hasPerson = (a.kind === "photo" || a.kind === "cutout") && a.hasPerson === "on";
  // People in photos need a consent record before anything is published; ask for it up front.
  if (hasPerson && !derived && !a.consentRef) return { error: "人物が写っている写真には、本人の同意の記録（同意書の場所や日付）を入力してください" };
  if (a.origin === "generated") {
    if (!a.prompt) return { error: "生成に使った指示（プロンプト）を入力してください" };
    if (hasPerson) return { error: "画像生成AIで作った人物の写真は使えません。背景・小物だけに使います" };
  }

  const supabase = await createClient();
  const { data: project } = await supabase.from("projects").select("id").eq("id", a.projectId).maybeSingle();
  if (!project) return { error: "案件が見つかりません" };

  const assetId = crypto.randomUUID();
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
  const path = `${session.tenantId}/${assetId}/${safeName}`;
  const { error: upErr } = await supabase.storage.from("assets").upload(path, file, { contentType: type, upsert: false });
  if (upErr) return { error: "ファイルを保存できませんでした" };

  const { error } = await supabase.from("assets").insert({
    id: assetId,
    tenant_id: session.tenantId,
    project_id: a.projectId,
    kind: a.kind,
    label: a.label,
    storage_path: path,
    origin: a.origin,
    rights_holder: a.rightsHolder || null,
    license: a.license || null,
    consent_ref: a.consentRef || null,
    mime: type,
    has_person: hasPerson,
    derived_from: derived,
    prompt: a.origin === "generated" ? a.prompt : null,
    generator: a.origin === "generated" ? "manual" : null,
  });
  if (error) {
    await supabase.storage.from("assets").remove([path]);
    return { error: "素材を登録できませんでした" };
  }
  await supabase.from("audit_logs").insert({
    tenant_id: session.tenantId,
    actor: session.userId,
    action: "asset.upload",
    target_table: "assets",
    target_id: assetId,
  });
  revalidatePath(`/projects/${a.projectId}`);
  return { ok: `「${a.label}」を追加しました` };
}

const RightsChange = z.object({
  projectId: z.uuid(),
  assetId: z.uuid(),
  rights: z.enum(["verified", "rejected", "unverified"]),
});

/** Directors confirm (or reject) the rights of an asset. The database refuses this for other roles too. */
export async function setRights(form: FormData) {
  const session = await requireSession();
  const parsed = RightsChange.safeParse(Object.fromEntries(form));
  if (!parsed.success || !["owner", "director"].includes(session.role)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("assets").update({ rights: parsed.data.rights }).eq("id", parsed.data.assetId);
  if (error) throw new Error("権利情報を更新できませんでした");
  await supabase.from("audit_logs").insert({
    tenant_id: session.tenantId,
    actor: session.userId,
    action: `asset.rights.${parsed.data.rights}`,
    target_table: "assets",
    target_id: parsed.data.assetId,
  });
  revalidatePath(`/projects/${parsed.data.projectId}`);
}
