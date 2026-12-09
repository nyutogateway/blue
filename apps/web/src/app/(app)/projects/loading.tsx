// Each page streams behind its own fallback, so client navigations between pages stay instant.
export default function Loading() {
  return <p className="hint">読み込み中…</p>;
}
