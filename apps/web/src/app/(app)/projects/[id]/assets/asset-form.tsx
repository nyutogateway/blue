"use client";

import { useActionState, useState } from "react";
import { uploadAsset, type AssetFormState } from "./actions";

export function AssetForm({ projectId, photos }: { projectId: string; photos: { id: string; label: string }[] }) {
  const [state, action, pending] = useActionState<AssetFormState, FormData>(uploadAsset, {});
  const [kind, setKind] = useState("photo");
  const [origin, setOrigin] = useState("upload");
  return (
    <form action={action} className="stack" key={state.ok}>
      <input type="hidden" name="projectId" value={projectId} />
      <div className="row">
        <label>
          種類
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="photo">写真（人物・商品など）</option>
            <option value="cutout">切り抜き済みの写真（手作業で作ったもの）</option>
            <option value="background">背景</option>
            <option value="logo">ロゴ</option>
            <option value="other">文字起こし・資料（テキスト）</option>
          </select>
        </label>
        <label>
          入手元
          <select name="origin" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="upload">自社撮影・提供素材</option>
            <option value="stock">ストック素材</option>
            <option value="generated">画像生成AI（Grokなどで手動生成）</option>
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
      {kind === "cutout" && (
        <label>
          元の写真
          <select name="derivedFrom" defaultValue="">
            <option value="">元の写真は登録していない</option>
            {photos.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <span className="hint">元の写真を選ぶと、権利情報は元の写真に従います。</span>
        </label>
      )}
      {(kind === "photo" || kind === "cutout") && (
        <label className="check">
          <input type="checkbox" name="hasPerson" defaultChecked /> 人物が写っている（デザインで顔を加工しないよう固定します）
        </label>
      )}
      {origin === "generated" && (
        <label>
          生成に使った指示（プロンプト）
          <textarea name="prompt" required maxLength={2000} placeholder="例：木目の机の上にノートと電卓、自然光、文字なし" />
          <span className="hint">背景・小物だけに使います。文字や人物の顔が入った生成画像は使いません。</span>
        </label>
      )}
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
            本人の同意の記録（人物が写っている場合は必須）
            <input name="consentRef" maxLength={500} placeholder="例：2026-12-01 出演同意書（共有ドライブ/契約/山田.pdf）" />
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
