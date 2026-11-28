import { describe, expect, it } from "vitest";
import type { PublishError } from "../../worker/domain/quiz-validation";
import { validateForPublish } from "../../worker/domain/quiz-validation";
import { publishErrorMessages } from "./publish-errors";

describe("publishErrorMessages", () => {
  it("numbers a question's reason the way the editor numbers the question", () => {
    expect(
      publishErrorMessages([
        { code: "single_needs_exactly_one_correct", questionIndex: 0 },
        { code: "short_needs_answer", questionIndex: 2 },
      ]),
    ).toEqual(["Q1: 正解を 1 つ選んでください。", "Q3: 解答を 1 つ以上入れてください。"]);
  });

  it("leaves a quiz-level reason unnumbered", () => {
    expect(
      publishErrorMessages([{ code: "title_required" }, { code: "at_least_one_question" }]),
    ).toEqual(["タイトルを入力してください。", "設問を 1 つ以上入れてください。"]);
  });

  it("turns the gate's own output for a forgotten correct answer into one line", () => {
    const errors = validateForPublish({
      title: "t",
      questions: [
        {
          type: "mcq_single",
          choices: [{ isCorrect: false }, { isCorrect: false }],
        },
      ],
    });
    expect(publishErrorMessages(errors)).toEqual(["Q1: 正解を 1 つ選んでください。"]);
  });

  it("shows a code this build does not know instead of dropping it", () => {
    const unknown = { code: "something_new", questionIndex: 1 } as unknown as PublishError;
    expect(publishErrorMessages([unknown])).toEqual(["Q2: 公開条件: something_new"]);
  });

  it("returns [] for no errors", () => {
    expect(publishErrorMessages([])).toEqual([]);
  });
});
