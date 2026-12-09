"use client";

import { useActionState, useState } from "react";
import { createProject, type NewProjectState } from "./actions";

export function ProjectForm({ brands }: { brands: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<NewProjectState, FormData>(createProject, {});
  const [genre, setGenre] = useState("youtube_thumbnail");
  const lp = genre === "lp";
  return (
    <form action={action} className="stack">
      <label>
        制作物
        <select name="genre" value={genre} onChange={(e) => setGenre(e.target.value)}>
          <option value="youtube_thumbnail">YouTubeサムネイル</option>
          <option value="lp">LP（ランディングページ）</option>
        </select>
        <span className="hint">バナー・動画は後のフェーズで追加します。</span>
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
        <input name="title" required maxLength={200} placeholder={lp ? "例：新NISA入門講座 申込ページ" : "例：12月第2週 投稿動画"} />
      </label>
      {lp ? (
        <>
          <label>
            何を案内するページか
            <textarea name="offer" required maxLength={2000} placeholder="例：90分のオンライン講座。参加費3,000円。毎月第2土曜。定員20名" />
            <span className="hint">価格・日程・条件など、ページに書く事実をすべて書いてください。AIはここと資料にない事実を書きません。</span>
          </label>
          <label>
            申し込み先のURL
            <input name="ctaUrl" type="url" maxLength={500} placeholder="https://" />
          </label>
          <input type="hidden" name="videoTitle" value="" />
        </>
      ) : (
        <label>
          動画タイトル（案）
          <input name="videoTitle" maxLength={200} />
        </label>
      )}
      <label>
        制作の目的
        <textarea name="objective" maxLength={2000} placeholder="例：新規視聴者の獲得。検索流入よりおすすめ表示を重視" />
      </label>
      <label>
        ターゲット
        <textarea name="target" maxLength={2000} placeholder="例：30代の会社員。副業に関心があるが未経験" />
      </label>
      <label>
        {lp ? "競合・参考にするページ" : "競合チャンネル"}
        <textarea name="competitors" maxLength={2000} placeholder="1行に1つ。URLまたは名前" />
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
      <p className="hint">{lp ? "写真や資料は、作成後の案件ページで追加します。" : "文字起こしや出演者写真は、作成後の案件ページで追加します。"}</p>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <div>
        <button className="button" type="submit" disabled={pending}>{pending ? "保存中…" : "案件を作成"}</button>
      </div>
    </form>
  );
}
