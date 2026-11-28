import type { PublishError, PublishErrorCode } from "../../worker/domain/quiz-validation";

// What the author has to fix for each reason the publish gate gives
// (worker/domain/quiz-validation.ts). Keyed by the server's code union, so a code added
// there does not compile here until it has a message.
const FIX: Record<PublishErrorCode, string> = {
  title_required: "タイトルを入力してください。",
  at_least_one_question: "設問を 1 つ以上入れてください。",
  question_needs_two_choices: "選択肢を 2 つ以上入れてください。",
  single_needs_exactly_one_correct: "正解を 1 つ選んでください。",
  multi_needs_at_least_one_correct: "正解を 1 つ以上選んでください。",
  short_needs_answer: "解答を 1 つ以上入れてください。",
};

// One line per reason, prefixed with the question's number as the editor shows it
// (Q1, Q2, …). A tab left open across a deploy can receive a code this build does not
// know; it is shown as is, not dropped.
export function publishErrorMessages(errors: readonly PublishError[]): string[] {
  return errors.map((e) => {
    const fix = (FIX as Partial<Record<string, string>>)[e.code] ?? `公開条件: ${e.code}`;
    return e.questionIndex === undefined ? fix : `Q${e.questionIndex + 1}: ${fix}`;
  });
}
