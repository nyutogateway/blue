# Bue Creative Studio

AIを活用した自社用クリエイティブ制作基盤。MVPはYouTubeサムネイル制作。
設計方針は `CLAUDE.md` を参照。

## 構成

| パス | 内容 |
| --- | --- |
| `apps/web` | 管理画面（Next.js 16、App Router、Supabase認証） |
| `packages/shared` | シーンJSON（編集データ）、描画（SVG）、自動チェック、品質評価基準、AIゲートウェイの契約 |
| `packages/mcp` | Claude Code から案件を読み書きするMCPサーバー（3案作成・プレビュー・採点・修正） |
| `scripts` | ブラウザで画面を一通り操作してスクリーンショットを撮るスクリプト |
| `supabase/migrations` | DBスキーマとRLS |
| `supabase/tests` | RLSのテスト（素のPostgreSQLで実行可能） |

## 手元で動かす（Docker が必要）

```bash
npm install
npx supabase start          # DB・認証・ファイル保管をローカルで起動し、migrations を適用
```

表示された `API_URL` と `ANON_KEY` を `apps/web/.env.local` に入れる（`apps/web/.env.example` 参照）。
最初のユーザーは Supabase の管理APIか Studio（http://127.0.0.1:54323）で作る。

```bash
npm run dev                 # http://localhost:3000
```

## Claude Code から制作する（MCP）

1. `packages/mcp/.env.example` を `packages/mcp/.env` にコピーし、Supabase の URL・anon key と、**人のアカウント**のメールとパスワードを入れる（Claude Code はその人の権限で動く）。
2. リポジトリ直下で Claude Code を起動すると `.mcp.json` の `bue` サーバーが使える。
3. 例：「案件一覧を見せて」「この案件のサムネイル3案を作って（案件ID: …）」「修正依頼を反映して」

できること：`list_projects` / `get_project` / `create_drafts`（3案・訴求軸とレイアウトが全部違うこと、自動チェックに通ることが条件）/ `render_preview`（アプリと同じ描画でPNG。スマホ一覧サイズも）/ `review_draft`（採点。自動修正は2回まで）/ `revise_draft`（ロックとディレクターが選んだ範囲を守って差分修正）。
LP：`create_page_drafts`（1〜3案。構成と訴求軸が違うこと、禁止表現・根拠のない最上級・CTAなしは保存しない）。採点・修正は同じ `review_draft` / `revise_draft`。
リサーチ：`save_research`（出典URLか「人が確認」「Grokで手動調査」の明記が必須）/ `list_research`。保存した調査は次の案件の `get_project` に入る。
納品：`export_deliverable`（ディレクターが承認した最新版で、使う素材の権利がすべて確認済みのときだけ。サムネはPNG、LPはHTML1枚）。ダウンロードはアプリの各案ページから。
`render_preview` には Playwright が必要（`PLAYWRIGHT_PATH` で場所を指定できる）。

## 本番（Supabase クラウド）

1. Supabaseでプロジェクトを作成し、`supabase/migrations` のSQLを番号順に実行する（`0002_vectors.sql` はpgvectorを使う）。
2. `apps/web/.env.example` を `apps/web/.env.local` にコピーし、Supabaseの URL と anon key を入れる。
3. Supabaseの Authentication > Users で最初のユーザーを作成する（メールとパスワード）。
4. 依存関係を入れて起動する。

```bash
npm install
npm run dev
```

5. ログイン後、ワークスペースを作成すると、作成者が管理者になる。

## テスト

```bash
npm test            # 共通ライブラリ
npm run typecheck   # 型チェック
npm run test:db     # RLSテスト（ローカルPostgreSQLの bue_test に対して）
```
