import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface ResearchRow {
  id: string;
  project_id: string | null;
  brand_id: string | null;
  kind: string;
  topic: string | null;
  claim: string;
  detail: string | null;
  urls: string[];
  source: "claude" | "grok_manual" | "grok_api" | "human";
  confidence: "low" | "medium" | "high" | null;
  status: "active" | "outdated";
  fetched_at: string;
}

export const RESEARCH_KIND_LABEL: Record<string, string> = {
  market: "市場",
  competitor: "競合",
  audience: "視聴者・顧客",
  regulation: "制度・規制",
  trend: "トレンド",
  fact: "事実",
  creative: "表現・デザイン",
};
export const RESEARCH_SOURCE_LABEL: Record<string, string> = { claude: "Claude", grok_manual: "Grok（手動）", grok_api: "Grok", human: "人" };
export const CONFIDENCE_LABEL: Record<string, string> = { low: "確度：低", medium: "確度：中", high: "確度：高" };

export async function loadResearch(f: { brandId?: string; projectId?: string; kind?: string; q?: string; includeOutdated?: boolean; limit?: number }): Promise<ResearchRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("research_findings")
    .select("id, project_id, brand_id, kind, topic, claim, detail, urls, source, confidence, status, fetched_at")
    .order("fetched_at", { ascending: false })
    .limit(f.limit ?? 100);
  if (!f.includeOutdated) q = q.eq("status", "active");
  if (f.brandId) q = q.eq("brand_id", f.brandId);
  if (f.projectId) q = q.eq("project_id", f.projectId);
  if (f.kind) q = q.eq("kind", f.kind);
  if (f.q) {
    const term = f.q.replace(/[%,()]/g, "").slice(0, 60);
    q = q.or(`claim.ilike.%${term}%,topic.ilike.%${term}%`);
  }
  const { data } = await q;
  return (data ?? []) as ResearchRow[];
}

/** Download links for delivered files (attachments, so HTML is saved, not opened on the storage domain). */
export async function exportUrls<T extends { id: string; storage_path: string }>(rows: T[]): Promise<(T & { url: string | null })[]> {
  if (!rows.length) return [];
  const supabase = await createClient();
  return Promise.all(
    rows.map(async (r) => {
      const { data } = await supabase.storage.from("assets").createSignedUrl(r.storage_path, 600, { download: true });
      return { ...r, url: data?.signedUrl ?? null };
    }),
  );
}
