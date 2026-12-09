"use client";

import { useActionState } from "react";
import { recordOutcome, type DecisionState } from "./actions";

const METRICS = {
  thumbnail: [
    ["ctr", "クリック率（%）"],
    ["impressions", "表示回数"],
    ["views", "視聴回数"],
    ["avg_view_pct", "平均視聴率（%）"],
  ],
  lp: [
    ["cvr", "申込率（%）"],
    ["conversions", "申込数"],
    ["views", "訪問数"],
  ],
  banner: [
    ["ctr", "クリック率（%）"],
    ["impressions", "表示回数"],
    ["cvr", "申込率（%）"],
    ["conversions", "申込数"],
  ],
} as const;

export function OutcomeForm({ projectId, versionId, kind }: { projectId: string; versionId: string; kind: "thumbnail" | "lp" | "banner" }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(recordOutcome, {});
  return (
    <form action={action} className="stack compact-form" key={state.ok}>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="versionId" value={versionId} />
      <div className="row">
        <label>
          指標
          <select name="metric">{METRICS[kind].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label>
          値
          <input name="value" type="number" step="any" min={0} required />
        </label>
      </div>
      <div className="row">
        <label>開始日<input name="periodStart" type="date" /></label>
        <label>終了日<input name="periodEnd" type="date" /></label>
      </div>
      <label>
        メモ
        <input name="note" maxLength={300} placeholder={kind !== "thumbnail" ? "例：Meta広告 日予算5,000円" : "例：公開後7日間。YouTube Studioの数字"} />
      </label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.ok && <p className="ok" role="status">{state.ok}</p>}
      <div><button className="button secondary" type="submit" disabled={pending}>記録する</button></div>
    </form>
  );
}
