"use client";

import { useActionState } from "react";
import { addFinding, type FindingState } from "./actions";

export function FindingForm({ brands, defaultBrand }: { brands: { id: string; label: string }[]; defaultBrand?: string }) {
  const [state, action, pending] = useActionState<FindingState, FormData>(addFinding, {});
  return (
    <form action={action} className="stack" key={state.ok}>
      <div className="row">
        <label>
          ブランド
          <select name="brandId" required defaultValue={defaultBrand ?? brands[0]?.id ?? ""}>
            {brands.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        </label>
        <label>
          どこから
          <select name="source" defaultValue="grok_manual">
            <option value="grok_manual">Grokで調べた結果を貼る</option>
            <option value="human">自分で確認した情報</option>
          </select>
        </label>
      </div>
      <div className="row">
        <label>
          種類
          <select name="kind" defaultValue="trend">
            <option value="trend">トレンド</option>
            <option value="audience">視聴者・顧客</option>
            <option value="competitor">競合</option>
            <option value="market">市場</option>
            <option value="regulation">制度・規制</option>
            <option value="fact">事実</option>
            <option value="creative">表現・デザイン</option>
          </select>
        </label>
        <label>
          確度
          <select name="confidence" defaultValue="medium">
            <option value="high">高（一次情報で確認済み）</option>
            <option value="medium">中</option>
            <option value="low">低（うわさ・少数の声）</option>
          </select>
        </label>
      </div>
      <label>
        テーマ
        <input name="topic" maxLength={80} placeholder="例：新NISA X上の反応" />
      </label>
      <label>
        わかったこと（1文）
        <textarea name="claim" required maxLength={400} placeholder="例：12月は「暴落が怖い」という投稿が11月より目立って増えている" />
      </label>
      <label>
        補足・貼り付け
        <textarea name="detail" maxLength={2000} placeholder="Grokの回答の要点など" />
      </label>
      <label>
        出典URL（1行に1つ）
        <textarea name="urls" maxLength={2000} placeholder="https://x.com/..." />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.ok && <p className="ok" role="status">{state.ok}</p>}
      <div><button className="button" type="submit" disabled={pending}>保存する</button></div>
    </form>
  );
}
