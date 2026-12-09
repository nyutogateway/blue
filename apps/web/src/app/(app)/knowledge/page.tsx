import Link from "next/link";
import { ResearchList } from "@/components/research-list";
import { loadResearch, RESEARCH_KIND_LABEL } from "@/lib/research-data";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { markOutdated } from "./actions";
import { FindingForm } from "./finding-form";

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ brand?: string; kind?: string; q?: string }> }) {
  const sp = await searchParams;
  const session = await requireSession();
  const supabase = await createClient();
  const { data: brands } = await supabase.from("brands").select("id, name, clients(name)").order("name");
  const brandOptions = (brands ?? []).map((b) => ({ id: b.id, label: `${(b.clients as unknown as { name: string } | null)?.name ?? ""} / ${b.name}` }));
  const items = await loadResearch({ brandId: sp.brand || undefined, kind: sp.kind || undefined, q: sp.q || undefined, includeOutdated: true });
  const writable = canWrite(session.role);

  return (
    <>
      <h1>ナレッジ</h1>
      <p className="hint lead">調査で分かったことを出典つきで貯める場所です。Claude Code が案を作るときに読み、コピーの根拠に使います。Claude Code が Web で調べた結果は自動で入り、Grok で調べた結果はここに貼り付けます。</p>
      <form className="filters" method="get">
        <select name="brand" defaultValue={sp.brand ?? ""}>
          <option value="">すべてのブランド</option>
          {brandOptions.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
        <select name="kind" defaultValue={sp.kind ?? ""}>
          <option value="">すべての種類</option>
          {Object.entries(RESEARCH_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input name="q" defaultValue={sp.q ?? ""} placeholder="キーワード" />
        <button className="button secondary" type="submit">絞り込む</button>
        {(sp.brand || sp.kind || sp.q) && <Link href="/knowledge" className="hint">解除</Link>}
      </form>

      <div className="two-col">
        <div>
          <ResearchList
            items={items}
            empty="該当する調査結果はありません。"
            actions={(r) =>
              writable && r.status === "active" ? (
                <form action={markOutdated}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="link-button" type="submit">古い情報にする</button>
                </form>
              ) : null
            }
          />
        </div>
        {writable && !!brandOptions.length && (
          <aside className="add">
            <h3>調査結果を追加</h3>
            <FindingForm brands={brandOptions} defaultBrand={sp.brand} />
          </aside>
        )}
      </div>
    </>
  );
}
