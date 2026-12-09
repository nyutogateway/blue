# Bue Creative Studio

AIを活用した自社用クリエイティブ制作基盤。MVPはYouTubeサムネイル制作。
設計方針は `CLAUDE.md` を参照。

## 構成

| パス | 内容 |
| --- | --- |
| `apps/web` | 管理画面（Next.js 16、App Router、Supabase認証） |
| `packages/shared` | シーンJSON（編集データ）、品質評価基準、AIゲートウェイの契約 |
| `supabase/migrations` | DBスキーマとRLS |
| `supabase/tests` | RLSのテスト（素のPostgreSQLで実行可能） |

## セットアップ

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
