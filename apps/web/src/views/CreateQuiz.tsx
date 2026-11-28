import { useState } from "react";
import {
  api,
  isApiError,
  publishGateErrors,
  type QuestionInput,
  type QuestionType,
  type QuizInput,
} from "../api";
import { publishErrorMessages } from "../lib/publish-errors";
import { splitTagInput } from "../lib/tag-input";
import { navigate } from "../useRoute";
import { ActionError, type ActionFailure } from "./ActionError";

type ChoiceDraft = { id: string; text: string; isCorrect: boolean };
type QuestionDraft = {
  id: string;
  type: QuestionType;
  prompt: string;
  explanation: string;
  choices: ChoiceDraft[];
  // short only: accepted answers, one per line (1st line = canonical, shown as 正解).
  answer: string;
};

// Stable client-side ids for React keys. Without these, removing a middle question
// / choice (index keys) misassociates DOM state — focus, IME composition, radio
// grouping — to the wrong row. Ids never leave the client (buildInput strips them).
const emptyChoice = (): ChoiceDraft => ({ id: crypto.randomUUID(), text: "", isCorrect: false });
const emptyQuestion = (): QuestionDraft => ({
  id: crypto.randomUUID(),
  type: "mcq_single",
  prompt: "",
  explanation: "",
  choices: [emptyChoice(), emptyChoice()],
  answer: "",
});

export function CreateQuiz() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQuestion()]);
  const [error, setError] = useState<ActionFailure | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  // Set once this form has been saved. A publish that fails leaves the author here with
  // the draft already stored, so the next save must update that draft, not add another.
  const [draftId, setDraftId] = useState<string | null>(null);

  const patchQuestion = (qi: number, fn: (q: QuestionDraft) => QuestionDraft) =>
    setQuestions((qs) => qs.map((q, i) => (i === qi ? fn(q) : q)));

  const setType = (qi: number, type: QuestionType) =>
    patchQuestion(qi, (q) => {
      if (type === "mcq_single") {
        // keep at most one correct when narrowing to single-answer
        let kept = false;
        const choices = q.choices.map((c) => {
          if (c.isCorrect && !kept) {
            kept = true;
            return c;
          }
          return { ...c, isCorrect: false };
        });
        return { ...q, type, choices };
      }
      return { ...q, type };
    });

  const setCorrect = (qi: number, ci: number, value: boolean) =>
    patchQuestion(qi, (q) =>
      q.type === "mcq_single"
        ? { ...q, choices: q.choices.map((c, j) => ({ ...c, isCorrect: j === ci })) }
        : { ...q, choices: q.choices.map((c, j) => (j === ci ? { ...c, isCorrect: value } : c)) },
    );

  const buildInput = (): QuizInput => {
    const input: QuizInput = {
      title: title.trim(),
      questions: questions.map((q) => {
        const out: QuestionInput =
          q.type === "short"
            ? {
                type: "short",
                prompt: q.prompt.trim(),
                choices: [],
                answer: q.answer
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
              }
            : {
                type: q.type,
                prompt: q.prompt.trim(),
                choices: q.choices.map((c) => ({ text: c.text.trim(), isCorrect: c.isCorrect })),
              };
        if (q.explanation.trim()) out.explanation = q.explanation.trim();
        return out;
      }),
    };
    if (description.trim()) input.description = description.trim();
    const tagList = splitTagInput(tags);
    if (tagList.length) input.tags = tagList;
    return input;
  };

  const save = async (publish: boolean) => {
    // Publishing cannot be undone (CONTEXT.md Publish), so it asks first.
    if (publish) {
      const ok = window.confirm(
        `「${title.trim() || "（無題）"}」を保存して公開します。公開すると全ユーザーに見え、下書きには戻せません。よろしいですか？`,
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      const input = buildInput();
      let id = draftId;
      if (id === null) {
        id = (await api.createQuiz(input)).id;
        setDraftId(id);
      } else {
        await api.updateQuiz(id, input);
        await api.setQuizTags(id, input.tags ?? []);
      }
      if (publish) {
        try {
          await api.publishQuiz(id);
        } catch (e) {
          // The draft is saved; stay on the form so the author can fix it and retry.
          const reasons = publishErrorMessages(publishGateErrors(e));
          setError(
            reasons.length
              ? {
                  message:
                    "公開できませんでした。入力した内容は下書きとして保存してあります。次を直して、もう一度「保存して公開」を押してください。",
                  reasons,
                }
              : {
                  message:
                    "下書きは保存しましたが、公開に失敗しました。もう一度「保存して公開」を押してください。",
                },
          );
          return;
        }
      }
      navigate("/mine");
    } catch (e) {
      if (isApiError(e) && e.status === 401) setNeedLogin(true);
      else setError({ message: "保存に失敗しました" });
    } finally {
      setBusy(false);
    }
  };

  if (needLogin)
    return (
      <p>
        作成には <a href="#/login">ログイン</a> が必要です。
      </p>
    );

  return (
    <div>
      <h2>クイズを作る</h2>
      <p className="meta">
        公開すると全ユーザーに見えます。公開は取り消せません（下書きには戻せません）。
      </p>

      <label className="field">
        <span>タイトル</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例: 日本の地理"
        />
      </label>
      <label className="field">
        <span>説明（Markdown 可）</span>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
      </label>
      <label className="field">
        <span>タグ（カンマ区切り・任意）</span>
        <input
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="例: Docker, API Gateway"
        />
      </label>

      {questions.map((q, qi) => (
        <div key={q.id} className="card question-edit">
          <div className="q-head">
            <strong>Q{qi + 1}</strong>
            <select value={q.type} onChange={(e) => setType(qi, e.target.value as QuestionType)}>
              <option value="mcq_single">単一選択</option>
              <option value="mcq_multi">複数選択</option>
              <option value="short">一問一答（自由入力）</option>
            </select>
            {questions.length > 1 ? (
              <button
                className="link"
                onClick={() => setQuestions((qs) => qs.filter((_, i) => i !== qi))}
              >
                設問を削除
              </button>
            ) : null}
          </div>

          <label className="field">
            <span>設問文（Markdown 可）</span>
            <textarea
              value={q.prompt}
              onChange={(e) => patchQuestion(qi, (qq) => ({ ...qq, prompt: e.target.value }))}
              rows={2}
            />
          </label>

          {q.type === "short" ? (
            <label className="field">
              <span>解答（許容解・1行に1つ・1行目を「正解」として表示）</span>
              <textarea
                value={q.answer}
                placeholder={"例:\nnsproxy\nstruct nsproxy"}
                onChange={(e) => patchQuestion(qi, (qq) => ({ ...qq, answer: e.target.value }))}
                rows={3}
              />
              <span className="meta">
                大文字小文字・全角半角・前後の空白は自動で無視。かな違い・別名は別解として行で追加。
              </span>
            </label>
          ) : (
            <div className="field">
              <span>選択肢（チェックで正解）</span>
              {q.choices.map((c, ci) => (
                <div key={c.id} className="choice-edit">
                  <input
                    type={q.type === "mcq_single" ? "radio" : "checkbox"}
                    name={`correct-${q.id}`}
                    checked={c.isCorrect}
                    onChange={(e) => setCorrect(qi, ci, e.target.checked)}
                  />
                  <input
                    value={c.text}
                    placeholder={`選択肢 ${ci + 1}`}
                    onChange={(e) =>
                      patchQuestion(qi, (qq) => ({
                        ...qq,
                        choices: qq.choices.map((cc, j) =>
                          j === ci ? { ...cc, text: e.target.value } : cc,
                        ),
                      }))
                    }
                  />
                  {q.choices.length > 2 ? (
                    <button
                      className="link"
                      onClick={() =>
                        patchQuestion(qi, (qq) => ({
                          ...qq,
                          choices: qq.choices.filter((_, j) => j !== ci),
                        }))
                      }
                    >
                      ✕
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                className="link"
                onClick={() =>
                  patchQuestion(qi, (qq) => ({ ...qq, choices: [...qq.choices, emptyChoice()] }))
                }
              >
                ＋ 選択肢を追加
              </button>
            </div>
          )}

          <label className="field">
            <span>解説（任意・採点後に表示）</span>
            <textarea
              value={q.explanation}
              onChange={(e) => patchQuestion(qi, (qq) => ({ ...qq, explanation: e.target.value }))}
              rows={2}
            />
          </label>
        </div>
      ))}

      <p>
        <button className="link" onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}>
          ＋ 設問を追加
        </button>
      </p>

      {error ? <ActionError failure={error} /> : null}

      <div className="btn-row">
        <button onClick={() => save(true)} disabled={busy}>
          保存して公開
        </button>
        <button className="secondary" onClick={() => save(false)} disabled={busy}>
          下書き保存
        </button>
      </div>
    </div>
  );
}
