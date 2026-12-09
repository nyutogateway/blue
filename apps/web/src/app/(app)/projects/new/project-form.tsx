"use client";

import { useActionState } from "react";
import { createProject, type NewProjectState } from "./actions";

export function ProjectForm({ brands }: { brands: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<NewProjectState, FormData>(createProject, {});
  return (
    <form action={action} className="stack">
      <label>
        制作物
        <select name="genre" defaultValue="youtube_thumbnail">
          <option value="youtube_thumbnail">YouTubeサムネイル</option>
        </select>
        <span className="hint">バナー・LP・動画は後のフェーズで追加します。</span>
      </label>
      <label>
        ブランド
        <select name="brandId" required defaultValue="">
          <option value="" disabled>選んでください</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </label>
      <label>
        案件名
        <input name="title" required maxLength={200} placeholder="例：12月第2週 投稿動画" />
      </label>
      <label>
        動画タイトル（案）
        <input name="videoTitle" maxLength={200} />
      </label>
      <label>
        制作の目的
        <textarea name="objective" maxLength={2000} placeholder="例：新規視聴者の獲得。検索流入よりおすすめ表示を重視" />
      </label>
      <label>
        ターゲット
        <textarea name="target" maxLength={2000} placeholder="例：30代の会社員。副業に関心があるが未経験" />
      </label>
      <label>
        競合チャンネル
        <textarea name="competitors" maxLength={2000} placeholder="1行に1つ。URLまたはチャンネル名" />
      </label>
      <fieldset>
        <legend>管理</legend>
        <label>
          AI費用の上限（USD）
          <input name="budgetUsd" type="number" min={0} max={10000} step="0.01" placeholder="例：5" />
          <span className="hint">超えると工程を止めて受信箱に通知します。</span>
        </label>
        <label>
          納期
          <input name="dueDate" type="date" />
        </label>
      </fieldset>
      <p className="hint">動画ファイル・文字起こし・出演者写真のアップロードは、素材管理と合わせて次の段階で追加します。</p>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <div>
        <button className="button" type="submit" disabled={pending}>{pending ? "保存中…" : "案件を作成"}</button>
      </div>
    </form>
  );
}
