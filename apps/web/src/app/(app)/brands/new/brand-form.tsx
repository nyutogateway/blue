"use client";

import { useActionState, useState } from "react";
import { FONT_CATALOG } from "@/lib/font-catalog";
import { createBrand, type NewBrandState } from "./actions";

export function BrandForm({ clients }: { clients: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<NewBrandState, FormData>(createBrand, {});
  const [clientId, setClientId] = useState(clients[0]?.id ?? "new");
  return (
    <form action={action} className="stack">
      <fieldset>
        <legend>クライアント</legend>
        <label>
          クライアント
          <select name="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="new">＋ 新しいクライアント</option>
          </select>
        </label>
        {clientId === "new" && (
          <label>
            新しいクライアント名
            <input name="clientName" required maxLength={200} />
          </label>
        )}
        {clientId !== "new" && <input type="hidden" name="clientName" value="" />}
      </fieldset>
      <label>
        ブランド名
        <input name="brandName" required maxLength={200} />
        <span className="hint">YouTubeチャンネル単位で分けると、チャンネルごとの世界観を管理できます。</span>
      </label>
      <label>
        ブランドカラー
        <input name="colors" placeholder="#1A1A1A, #D7262F" />
        <span className="hint">#RRGGBB をカンマ区切りで。AIはこの色とその派生色だけを使います。</span>
      </label>
      <label>
        トーン＆マナー
        <textarea name="tone" maxLength={2000} placeholder="例：落ち着いた知的な語り口。煽り表現は使わない" />
      </label>
      <label>
        写真の方向性
        <textarea name="photoDirection" maxLength={2000} placeholder="例：自然光。人物は正面よりやや斜め。過度なレタッチはしない" />
      </label>
      <fieldset>
        <legend>使ってよいフォント</legend>
        {FONT_CATALOG.map((f, i) => (
          <label key={f.family} className="check">
            <input type="checkbox" name="fonts" value={f.family} defaultChecked={i === 0} /> {f.label}
          </label>
        ))}
        <span className="hint">ここで選んだフォント以外は、自動チェックで「要修正」になります。</span>
      </fieldset>
      <p className="hint">ロゴと禁止表現は、素材管理とルール管理の画面で追加します。</p>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <div>
        <button className="button" type="submit" disabled={pending}>{pending ? "保存中…" : "登録する"}</button>
      </div>
    </form>
  );
}
