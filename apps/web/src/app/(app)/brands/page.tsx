import Link from "next/link";
import { canWrite, requireSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type BrandRow = {
  id: string;
  name: string;
  tone: string | null;
  clients: { name: string } | null;
  brand_assets: { kind: string; value: string | null }[];
  brand_rules: { status: string }[];
};

export default async function BrandsPage() {
  const session = await requireSession();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("brands")
    .select("id, name, tone, clients(name), brand_assets(kind, value), brand_rules(status)")
    .order("name");
  if (error) throw new Error(error.message);
  const brands = data as unknown as BrandRow[];

  return (
    <>
      <div className="toolbar">
        <h1>ブランド</h1>
        {canWrite(session.role) && <Link className="button" href="/brands/new">ブランドを登録</Link>}
      </div>
      {!brands.length ? (
        <div className="empty">まだブランドがありません。</div>
      ) : (
        <table className="list">
          <thead>
            <tr><th>クライアント</th><th>ブランド</th><th>色</th><th>トーン</th><th>有効なルール</th></tr>
          </thead>
          <tbody>
            {brands.map((b) => (
              <tr key={b.id}>
                <td>{b.clients?.name}</td>
                <td>{b.name}</td>
                <td>
                  <div className="swatches">
                    {b.brand_assets.filter((a) => a.kind === "color" && a.value).map((a) => (
                      <span key={a.value} className="swatch" style={{ background: a.value! }} title={a.value!} />
                    ))}
                  </div>
                </td>
                <td>{b.tone ?? "—"}</td>
                <td>{b.brand_rules.filter((r) => r.status === "active").length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
