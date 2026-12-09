"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  return (
    <main className="center">
      <div className="panel">
        <h1>Bue Creative Studio</h1>
        <form action={action} className="stack">
          <label>
            メールアドレス
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            パスワード
            <input name="password" type="password" autoComplete="current-password" required minLength={8} />
          </label>
          {state.error && <p className="error" role="alert">{state.error}</p>}
          <button className="button" type="submit" disabled={pending}>
            {pending ? "ログイン中…" : "ログイン"}
          </button>
        </form>
      </div>
    </main>
  );
}
