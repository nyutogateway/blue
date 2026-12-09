"use client";

import { useActionState } from "react";
import { approve, reject, requestChanges, type DecisionState } from "./actions";

interface Props {
  projectId: string;
  deliverableId: string;
  versionId: string;
  layers: { id: string; label: string }[];
  canDecide: boolean;
  isLatest: boolean;
}

function Hidden({ projectId, deliverableId, versionId }: Pick<Props, "projectId" | "deliverableId" | "versionId">) {
  return (
    <>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="deliverableId" value={deliverableId} />
      <input type="hidden" name="versionId" value={versionId} />
    </>
  );
}

export function DecisionForms(p: Props) {
  const [approveState, approveAction, approving] = useActionState<DecisionState, FormData>(approve, {});
  const [rejectState, rejectAction, rejecting] = useActionState<DecisionState, FormData>(reject, {});
  const [changeState, changeAction, sending] = useActionState<DecisionState, FormData>(requestChanges, {});
  if (!p.isLatest) return <p className="hint">古い版を表示しています。判断は最新の版で行ってください。</p>;
  return (
    <div className="decisions">
      <form action={changeAction} className="stack" key={changeState.ok}>
        <Hidden {...p} />
        <label>
          修正の依頼
          <textarea name="text" required maxLength={2000} placeholder="例：見出しの「20年」をもっと大きく。右下の数字は小さくてよい" />
        </label>
        {!!p.layers.length && (
          <fieldset>
            <legend>直してよい部分（選ばなければ全体）</legend>
            <div className="checks">
              {p.layers.map((l) => (
                <label key={l.id} className="check">
                  <input type="checkbox" name="layers" value={l.id} /> {l.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {changeState.error && <p className="error" role="alert">{changeState.error}</p>}
        {changeState.ok && <p className="ok" role="status">{changeState.ok}</p>}
        <div><button className="button secondary" type="submit" disabled={sending}>修正を依頼する</button></div>
      </form>
      {p.canDecide && (
        <div className="decide">
          <form action={approveAction}>
            <Hidden {...p} />
            <button className="button" type="submit" disabled={approving}>この版を承認する</button>
          </form>
          <form action={rejectAction}>
            <Hidden {...p} />
            <button className="button secondary" type="submit" disabled={rejecting}>不採用にする</button>
          </form>
          {[approveState, rejectState].map((s, i) =>
            s.error ? <p key={i} className="error" role="alert">{s.error}</p> : s.ok ? <p key={i} className="ok" role="status">{s.ok}</p> : null,
          )}
        </div>
      )}
    </div>
  );
}
