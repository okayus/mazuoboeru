import { Hono } from "hono";
import { requireAuth, requireUser } from "../auth/middleware";
import {
  authoredTagIdsByQuiz,
  loadUserAnswerFacts,
  quizTitlesByIds,
} from "../db/dashboard-queries";
import { tagNameMap } from "../db/tag-queries";
import { computeStreak, tallyByDayAndQuiz } from "../domain/dashboard";
import { jstDay, jstDayDate } from "../domain/jst-day";
import type { Env } from "../types";

// Private learning dashboard (session-only). Activity-framed, per-answer (ADR-0006); the numbers
// are the caller's own — never public. One read of the single flat `answer` table (ADR-0013) feeds
// everything: the overall accuracy and the streak are settled here, and the rest leaves as the
// fact table the figures are drawn from — answers per (JST day, quiz) with the quizzes' titles
// and authored tags (ADR-0006 追記 2026-12-06). The SPA derives the heatmap, the study graph,
// the timeline and the per-quiz list from it, so choosing a tag or a period costs no request.
export const dashboardRouter = new Hono<Env>()
  .use("*", requireAuth)

  .get("/", async (c) => {
    const user = requireUser(c);
    const now = Date.now();
    const facts = await loadUserAnswerFacts(c.env, user.id);

    const total = facts.length;
    const correct = facts.filter((f) => f.isCorrect).length;
    const streak = computeStreak(
      facts.map((f) => f.answeredAt),
      now,
    );
    const quizIds = [...new Set(facts.map((f) => f.quizId))];

    const [tagIdsByQuiz, titleById] = await Promise.all([
      authoredTagIdsByQuiz(c.env, quizIds),
      quizTitlesByIds(c.env, quizIds),
    ]);
    const nameById = await tagNameMap(c.env, [...new Set([...tagIdsByQuiz.values()].flat())]);

    // History reads don't filter on status / deleted_at: a quiz the user answered stays on
    // their dashboard. Only a hard-deleted one has no title left (and no tags).
    const quizzes = quizIds.map((id) => ({
      id,
      title: titleById.get(id) ?? "（削除済みのクイズ）",
      tagIds: [...new Set(tagIdsByQuiz.get(id) ?? [])],
    }));
    const tags = [...new Set(quizzes.flatMap((q) => q.tagIds))].map((id) => ({
      id,
      name: nameById.get(id) ?? "?",
    }));

    return c.json({
      // The server decides "today" (JST, ADR-0006): the heatmap's right edge, the timeline's
      // right edge, and what 今月 / 今年 mean. The client never re-decides it from its own clock.
      today: jstDayDate(jstDay(now)),
      overall: { correct, total },
      streak,
      quizzes,
      tags,
      tallies: tallyByDayAndQuiz(facts),
    });
  });
