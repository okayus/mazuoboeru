import { useState } from "react";
import useSWR from "swr";
import { api, type AuthorQuizSummary, isApiError, publishGateErrors } from "../api";
import { publishErrorMessages } from "../lib/publish-errors";
import { joinTagInput, splitTagInput } from "../lib/tag-input";
import { ActionError, type ActionFailure } from "./ActionError";

const STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  published: "公開中",
  hidden: "非表示",
};

export function MyQuizzes() {
  // Auth-gated read: don't retry on the 401 (shouldRetryOnError: false).
  const { data, error, mutate } = useSWR("quizzes/mine", () => api.myQuizzes(), {
    shouldRetryOnError: false,
  });
  const [actionError, setActionError] = useState<ActionFailure | null>(null);

  const needLogin = isApiError(error) && error.status === 401;

  // Publishing cannot be undone (CONTEXT.md Publish), so it asks first.
  const publish = async (q: AuthorQuizSummary) => {
    const ok = window.confirm(
      `「${titleOf(q)}」を公開します。公開すると全ユーザーに見え、下書きには戻せません。よろしいですか？`,
    );
    if (!ok) return;
    setActionError(null);
    try {
      await api.publishQuiz(q.id);
      mutate();
    } catch (e) {
      const reasons = publishErrorMessages(publishGateErrors(e));
      setActionError(
        reasons.length
          ? { message: `「${titleOf(q)}」は、次を満たすまで公開できません。`, reasons }
          : { message: "公開に失敗しました" },
      );
    }
  };

  // There is no restore, and a published quiz also leaves other people's Review Lists.
  const del = async (q: AuthorQuizSummary) => {
    const ok = window.confirm(
      q.status === "published"
        ? `公開中の「${titleOf(q)}」を削除します。タイムラインと、ほかの人の復習リストからも消えます。元に戻せません。よろしいですか？`
        : `「${titleOf(q)}」を削除します。元に戻せません。よろしいですか？`,
    );
    if (!ok) return;
    setActionError(null);
    try {
      await api.deleteQuiz(q.id);
      mutate();
    } catch {
      setActionError({ message: "削除に失敗しました" });
    }
  };

  if (needLogin)
    return (
      <p>
        この画面には <a href="#/login">ログイン</a> が必要です。
      </p>
    );

  const items = data?.quizzes;
  const failure: ActionFailure | null =
    actionError ?? (error ? { message: "読み込みに失敗しました" } : null);

  return (
    <div>
      <h2>マイクイズ</h2>
      <p>
        <a className="btn" href="#/create">
          ＋ 新しいクイズを作る
        </a>
      </p>
      {failure ? <ActionError failure={failure} /> : null}
      {error ? null : !items ? (
        <p>読み込み中…</p>
      ) : items.length === 0 ? (
        <p>まだクイズがありません。</p>
      ) : (
        <ul className="quiz-list">
          {items.map((q) => (
            <li key={q.id} className="card">
              <div className="q-head">
                <strong>{titleOf(q)}</strong>
                <span className="badge">{STATUS_LABEL[q.status] ?? q.status}</span>
              </div>
              <div className="btn-row">
                {q.status === "draft" ? <button onClick={() => publish(q)}>公開する</button> : null}
                {q.status === "published" ? (
                  <a className="btn" href={`#/quiz/${q.id}`}>
                    挑戦画面を見る
                  </a>
                ) : null}
                <button className="link" onClick={() => del(q)}>
                  削除
                </button>
              </div>
              <TagEditor quizId={q.id} initial={q.tags} onSaved={() => mutate()} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const titleOf = (q: AuthorQuizSummary): string => q.title || "（無題）";

// Inline per-quiz tag editor. Tags are quiz-level metadata, editable on any status
// (ADR-0002), so this is also how existing/published quizzes get tagged.
function TagEditor({
  quizId,
  initial,
  onSaved,
}: {
  quizId: string;
  initial: string[];
  onSaved: () => void;
}) {
  const [value, setValue] = useState(joinTagInput(initial));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { tags } = await api.setQuizTags(quizId, splitTagInput(value));
      setValue(joinTagInput(tags));
      onSaved();
    } catch {
      setErr("タグの保存に失敗しました");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="field tag-editor">
      <span>タグ（カンマ区切り）</span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="例: Docker, API Gateway"
      />
      <button className="link" onClick={save} disabled={busy}>
        {busy ? "保存中…" : "タグを保存"}
      </button>
      {err ? <p className="error">{err}</p> : null}
    </div>
  );
}
