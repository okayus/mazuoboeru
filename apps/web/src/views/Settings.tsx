import { useState } from "react";
import useSWR from "swr";
import { api, type CreatedToken, isApiError, type TokenSummary } from "../api";

export function Settings() {
  // Auth-gated read: don't retry on the 401 (shouldRetryOnError: false).
  const { data, error, mutate } = useSWR("tokens", () => api.listTokens(), {
    shouldRetryOnError: false,
  });
  const [name, setName] = useState("");
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const needLogin = isApiError(error) && error.status === 401;

  const create = async () => {
    if (!name.trim()) return;
    setActionError(null);
    try {
      const r = await api.createToken(name.trim());
      setCreated(r.token);
      setName("");
      mutate();
    } catch {
      setActionError("発行に失敗しました");
    }
  };

  // A revoked token cannot be re-enabled, and whatever uses it stops working at once.
  const revoke = async (t: TokenSummary) => {
    const ok = window.confirm(
      `トークン「${t.name}」を失効させます。このトークンを使う CLI やエージェントは API を呼べなくなり、元に戻せません。よろしいですか？`,
    );
    if (!ok) return;
    setActionError(null);
    try {
      await api.revokeToken(t.id);
      mutate();
    } catch {
      setActionError("失効に失敗しました");
    }
  };

  if (needLogin)
    return (
      <p>
        この画面には <a href="#/login">ログイン</a> が必要です。
      </p>
    );

  const tokens = data?.tokens;
  const errMsg = actionError ?? (error ? "読み込みに失敗しました" : null);

  return (
    <div>
      <h2>PAT（API トークン）</h2>
      <p className="meta">
        CLI / AI エージェントが API を叩くための Bearer
        トークンです。発行直後の一度だけ表示されます。
      </p>

      <div className="card">
        <input
          placeholder="トークン名（例: claude-laptop）"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button onClick={create} disabled={!name.trim()}>
          発行
        </button>
      </div>

      {created ? (
        <div className="card token-once">
          <strong>{created.name} を発行しました。今だけ表示されます:</strong>
          <code className="token">{created.token}</code>
          <p className="meta">スコープ: {created.scopes.join(", ")}</p>
        </div>
      ) : null}

      {errMsg ? <p className="error">{errMsg}</p> : null}

      {error ? null : !tokens ? (
        <p>読み込み中…</p>
      ) : tokens.length === 0 ? (
        <p>まだトークンはありません。</p>
      ) : (
        <table className="tokens">
          <thead>
            <tr>
              <th>名前</th>
              <th>作成</th>
              <th>最終使用</th>
              <th>状態</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tokens.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td>
                <td>{new Date(t.createdAt).toLocaleDateString()}</td>
                <td>{t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleDateString() : "—"}</td>
                <td>{t.revokedAt ? "失効済み" : "有効"}</td>
                <td>
                  {t.revokedAt ? null : (
                    <button className="link" onClick={() => revoke(t)}>
                      失効
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
