"use client";

import { useActionState, useState } from "react";
import { uploadAsset, type AssetFormState } from "./actions";

export function AssetForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<AssetFormState, FormData>(uploadAsset, {});
  const [kind, setKind] = useState("photo");
  return (
    <form action={action} className="stack" key={state.ok}>
      <input type="hidden" name="projectId" value={projectId} />
      <div className="row">
        <label>
          種類
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="photo">出演者写真</option>
            <option value="cutout">切り抜き済みの写真</option>
            <option value="background">背景</option>
            <option value="logo">ロゴ</option>
            <option value="other">文字起こし・資料（テキスト）</option>
          </select>
        </label>
        <label>
          入手元
          <select name="origin" defaultValue="upload">
            <option value="upload">自社撮影・提供素材</option>
            <option value="stock">ストック素材</option>
            <option value="generated">AI生成</option>
          </select>
        </label>
      </div>
      <label>
        素材名
        <input name="label" required maxLength={200} placeholder={kind === "other" ? "例：本編の文字起こし" : "例：山田さん 正面 驚き"} />
      </label>
      <label>
        ファイル
        <input name="file" type="file" required accept={kind === "other" ? ".txt,.vtt,.srt,text/plain" : "image/png,image/jpeg,image/webp"} />
        <span className="hint">25MBまで</span>
      </label>
      {kind !== "other" && (
        <fieldset>
          <legend>権利情報</legend>
          <label>
            権利者
            <input name="rightsHolder" maxLength={200} placeholder="例：株式会社サンプル" />
          </label>
          <label>
            利用条件
            <input name="license" maxLength={500} placeholder="例：YouTubeサムネイルでの利用可。期限なし" />
          </label>
          <label>
            本人の同意の記録{kind === "photo" ? "（必須）" : ""}
            <input name="consentRef" maxLength={500} placeholder="例：2026-12-01 出演同意書（共有ドライブ/契約/山田.pdf）" required={kind === "photo"} />
          </label>
          <span className="hint">ディレクターが権利を確認するまで、この素材を使った制作物は書き出せません。</span>
        </fieldset>
      )}
      {kind === "other" && (
        <>
          <input type="hidden" name="rightsHolder" value="" />
          <input type="hidden" name="license" value="" />
          <input type="hidden" name="consentRef" value="" />
        </>
      )}
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.ok && <p className="ok" role="status">{state.ok}</p>}
      <div>
        <button className="button" type="submit" disabled={pending}>{pending ? "アップロード中…" : "追加する"}</button>
      </div>
    </form>
  );
}
