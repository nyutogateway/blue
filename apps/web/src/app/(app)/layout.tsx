import Link from "next/link";
import { Suspense } from "react";
import { requireSession } from "@/lib/session";

const ROLE_LABEL = { owner: "管理者", director: "ディレクター", creator: "制作者", client_viewer: "閲覧者" } as const;

// The menu is static and prerenders; anything that reads the session streams in behind Suspense.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <nav className="nav" aria-label="メインメニュー">
        <Suspense fallback={<div className="workspace">&nbsp;</div>}>
          <WorkspaceName />
        </Suspense>
        <Link href="/inbox">受信箱</Link>
        <Link href="/projects">案件</Link>
        <Link href="/brands">ブランド</Link>
        <span className="muted">ナレッジ（準備中）</span>
        <span className="muted">素材（準備中）</span>
        <span className="muted">設定（準備中）</span>
        <form action="/auth/signout" method="post">
          <Suspense fallback={null}>
            <CurrentUser />
          </Suspense>
          <button className="button secondary" type="submit">ログアウト</button>
        </form>
      </nav>
      <main className="main">
        <Suspense fallback={<p className="hint">読み込み中…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}

async function WorkspaceName() {
  const session = await requireSession();
  return <div className="workspace">{session.tenantName}</div>;
}

async function CurrentUser() {
  const session = await requireSession();
  return <div className="hint">{session.email}（{ROLE_LABEL[session.role]}）</div>;
}
