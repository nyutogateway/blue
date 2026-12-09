import "server-only";
import { Page } from "@bue/shared/page";
import { Scene } from "@bue/shared/scene";
import type { BrandContext, Issue } from "@bue/shared/checks";
import { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface AssetRow {
  id: string;
  kind: string;
  label: string | null;
  storage_path: string;
  origin: string;
  rights: "unverified" | "verified" | "rejected";
  rights_holder: string | null;
  license: string | null;
  consent_ref: string | null;
  mime: string | null;
  created_at: string;
}

export interface ReviewRow {
  id: string;
  reviewer_type: "machine" | "ai" | "human";
  scores: Record<string, number> | null;
  total: number | null;
  verdict: "pass" | "revise" | "reject" | "approve";
  issues: Issue[];
  created_at: string;
}

export interface VersionRow {
  id: string;
  version: number;
  document: unknown;
  parent_version_id: string | null;
  created_by_user: string | null;
  created_by_ai_run: string | null;
  created_at: string;
}

export interface DeliverableView {
  id: string;
  kind: string;
  status: string;
  spec: { axis?: string; layout?: string; draft?: number; rationale?: string; facts?: { claim: string; source: string }[] };
  versions: VersionRow[];
  latest: VersionRow;
  scene: Scene | null;
  page: Page | null;
  reviews: ReviewRow[];
  exports: { id: string; deliverable_version_id: string; format: string; storage_path: string; created_at: string }[];
}

export async function brandContext(supabase: Supabase, brandId: string): Promise<BrandContext & { banned: string[] }> {
  const [{ data }, { data: rules }] = await Promise.all([
    supabase.from("brand_assets").select("kind, value").eq("brand_id", brandId),
    supabase.from("brand_rules").select("rule, brand_id").eq("status", "active").eq("kind", "must_not"),
  ]);
  return {
    colors: (data ?? []).filter((a) => a.kind === "color" && a.value).map((a) => a.value!),
    fonts: (data ?? []).filter((a) => a.kind === "font" && a.value).map((a) => a.value!),
    // Phrases quoted in 「」 inside the brand's (or the house's) must-not rules.
    banned: (rules ?? [])
      .filter((r) => r.brand_id === brandId || r.brand_id === null)
      .flatMap((r) => [...String(r.rule).matchAll(/「([^」]{1,40})」/g)].map((m) => m[1])),
  };
}

export async function loadProject(id: string) {
  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, tenant_id, title, genre, status, due_date, budget_usd, brand_id, client_id, clients(name), brands(id, name, tone, photo_direction)")
    .eq("id", id)
    .maybeSingle();
  if (!project) return null;

  const [{ data: brief }, { data: assets }, { data: deliverables }, brand] = await Promise.all([
    supabase.from("briefs").select("version, content").eq("project_id", id).order("version", { ascending: false }).limit(1).maybeSingle(),
    supabase
      .from("assets")
      .select("id, kind, label, storage_path, origin, rights, rights_holder, license, consent_ref, mime, created_at")
      .eq("project_id", id)
      .order("created_at"),
    supabase.from("deliverables").select("id, kind, status, spec").eq("project_id", id).order("spec->draft"),
    brandContext(supabase, project.brand_id),
  ]);

  const ids = (deliverables ?? []).map((d) => d.id);
  const { data: versions } = ids.length
    ? await supabase
        .from("deliverable_versions")
        .select("id, deliverable_id, version, document, parent_version_id, created_by_user, created_by_ai_run, created_at")
        .in("deliverable_id", ids)
        .order("version")
    : { data: [] };
  const versionIds = (versions ?? []).map((v) => v.id);
  const { data: exportRows } = versionIds.length
    ? await supabase.from("exports").select("id, deliverable_version_id, format, storage_path, created_at").in("deliverable_version_id", versionIds).order("created_at")
    : { data: [] };
  const { data: reviews } = versionIds.length
    ? await supabase
        .from("reviews")
        .select("id, deliverable_version_id, reviewer_type, scores, total, verdict, issues, created_at")
        .in("deliverable_version_id", versionIds)
        .order("created_at")
    : { data: [] };

  const views: DeliverableView[] = (deliverables ?? []).flatMap((d) => {
    const vs = (versions ?? []).filter((v) => v.deliverable_id === d.id) as (VersionRow & { deliverable_id: string })[];
    if (!vs.length) return [];
    const latest = vs[vs.length - 1];
    const doc = latest.document as { schema?: string };
    const scene = doc?.schema === "page/1" ? null : Scene.safeParse(doc).data ?? null;
    const page = doc?.schema === "page/1" ? Page.safeParse(doc).data ?? null : null;
    return [
      {
        id: d.id,
        kind: d.kind,
        status: d.status,
        spec: (d.spec ?? {}) as DeliverableView["spec"],
        versions: vs,
        latest,
        scene,
        page,
        exports: (exportRows ?? []).filter((e) => vs.some((v) => v.id === e.deliverable_version_id)),
        reviews: ((reviews ?? []) as (ReviewRow & { deliverable_version_id: string })[]).filter((r) => r.deliverable_version_id === latest.id),
      },
    ];
  });

  return {
    project,
    brief: brief as { version: number; content: Record<string, unknown> } | null,
    assets: (assets ?? []) as AssetRow[],
    deliverables: views,
    brand,
  };
}

/** Short-lived URLs for private asset files, keyed by asset id. */
export async function assetUrls(assets: Pick<AssetRow, "id" | "storage_path">[], expiresIn = 3600): Promise<Record<string, string>> {
  if (!assets.length) return {};
  const supabase = await createClient();
  const { data } = await supabase.storage.from("assets").createSignedUrls(
    assets.map((a) => a.storage_path),
    expiresIn,
  );
  const byPath = new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
  return Object.fromEntries(assets.flatMap((a) => (byPath.has(a.storage_path) ? [[a.id, byPath.get(a.storage_path)!]] : [])));
}

export const RIGHTS_LABEL = { unverified: "権利未確認", verified: "権利確認済み", rejected: "使用不可" } as const;
export const KIND_LABEL: Record<string, string> = {
  photo: "出演者写真",
  cutout: "切り抜き",
  background: "背景",
  logo: "ロゴ",
  font: "フォント",
  video: "動画",
  audio: "音声",
  other: "文字起こし・資料",
};
export const VERDICT_LABEL = { pass: "合格", revise: "要修正", reject: "不可", approve: "承認" } as const;
