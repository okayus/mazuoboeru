import { describe, expect, it } from "vitest";
import type { Bindings } from "../types";
import { D1_MAX_BOUND_PARAMS } from "./bound-params";
import { authoredTagIdsByQuiz, quizTitlesByIds } from "./dashboard-queries";
import { loadDrillPool, loadQuizDrillPool, userQuestionStats } from "./drill-queries";
import { listPublishedQuizzes } from "./public-queries";
import { loadQuizWithContent, replaceDraftContent } from "./quiz-queries";
import { MAX_TAGS_PER_QUIZ } from "../domain/tag";
import { publicRouter } from "../routes/public";
import { reviewListIdsAmong } from "./review-list-queries";
import { setQuizTags, tagIdsByKeys, tagNameMap, tagsForQuizzes } from "./tag-queries";

// Guards the routes whose statements grow with the user's data: GET /api/drill (the
// Review List), /api/quizzes/mine (an author's quizzes), /api/dashboard (the quizzes
// answered), /api/drill/quiz/:id (a quiz's questions). D1 rejects a statement past 100
// bound parameters, and each of these answered 500 once a list reached about 100.
//
// The query functions run against a D1 binding that records every statement it
// receives, so the assertion is on what would reach D1. The fake does not enforce the
// cap; the local D1 does (seed past 100 rows and call the endpoint).

type Recorded = { sql: string; params: unknown[] };

// Answers a statement with `rowsFor(sql)` rows. Every cell of row i is "id-i", so the
// first selected column works as an id for the follow-up query, whatever the table.
function recordingD1(rowsFor: (sql: string) => number = () => 0) {
  const statements: Recorded[] = [];
  const ok = { success: true, results: [], meta: {} };
  const record = (sql: string, params: unknown[]) => statements.push({ sql, params });
  const statement = (sql: string, params: unknown[]) => ({
    sql,
    params,
    bind: (...next: unknown[]) => statement(sql, next),
    // drizzle reads a SELECT with raw() (rows as arrays) and writes with run().
    raw: async () => {
      record(sql, params);
      return Array.from({ length: rowsFor(sql) }, (_, i) =>
        Array.from({ length: 16 }, () => `id-${i}`),
      );
    },
    run: async () => {
      record(sql, params);
      return ok;
    },
  });
  const DB = {
    prepare: (sql: string) => statement(sql, []),
    batch: async (stmts: Recorded[]) => {
      for (const s of stmts) record(s.sql, s.params);
      return stmts.map(() => ok);
    },
  };
  return { env: { DB } as unknown as Bindings, statements };
}

const ids = (n: number, prefix = "id"): string[] =>
  Array.from({ length: n }, (_, i) => `${prefix}-${i}`);

const from = (table: string) => (s: Recorded) => s.sql.includes(`from "${table}"`);
const into = (table: string) => (s: Recorded) => s.sql.startsWith(`insert into "${table}"`);
const sizes = (statements: Recorded[]): number[] => statements.map((s) => s.params.length);

function expectWithinCap(statements: Recorded[]): void {
  expect(statements.length).toBeGreaterThan(0);
  for (const s of statements) expect(s.params.length).toBeLessThanOrEqual(D1_MAX_BOUND_PARAMS);
}

describe("no statement binds more than D1's 100 parameters", () => {
  it("loadDrillPool: a Review List of 250 questions", async () => {
    const { env, statements } = recordingD1((sql) =>
      sql.includes('from "review_list"') ? 250 : 0,
    );
    const pool = await loadDrillPool(env, "user-1");
    expect(pool).toHaveLength(250);
    expectWithinCap(statements);
    expect(sizes(statements.filter(from("choice")))).toEqual([100, 100, 50]);
  });

  // The content schema stops a quiz at 100 questions, which happens to equal D1's cap.
  // The loaders are checked past it so they do not lean on that coincidence.
  it("loadQuizDrillPool: a quiz of 250 questions", async () => {
    const { env, statements } = recordingD1((sql) =>
      sql.includes('from "quiz"') ? 1 : sql.includes('from "question"') ? 250 : 0,
    );
    const pool = await loadQuizDrillPool(env, "quiz-1");
    expect(pool?.items).toHaveLength(250);
    expectWithinCap(statements);
    expect(sizes(statements.filter(from("choice")))).toEqual([100, 100, 50]);
  });

  it("userQuestionStats: the user id leaves 99 ids per statement", async () => {
    const { env, statements } = recordingD1();
    await userQuestionStats(env, "user-1", ids(250));
    expectWithinCap(statements);
    expect(sizes(statements)).toEqual([100, 100, 53]);
  });

  it("reviewListIdsAmong: 250 question ids", async () => {
    const { env, statements } = recordingD1();
    await reviewListIdsAmong(env, "user-1", ids(250));
    expectWithinCap(statements);
    expect(sizes(statements)).toEqual([100, 100, 53]);
  });

  it("dashboard: answers spread over 250 quizzes", async () => {
    const { env, statements } = recordingD1();
    await Promise.all([quizTitlesByIds(env, ids(250)), authoredTagIdsByQuiz(env, ids(250))]);
    expectWithinCap(statements);
    expect(sizes(statements.filter(from("quiz")))).toEqual([100, 100, 50]);
    expect(sizes(statements.filter(from("quiz_tags")))).toEqual([100, 100, 50]);
  });

  it("tagsForQuizzes: an author with 250 quizzes", async () => {
    const { env, statements } = recordingD1();
    await tagsForQuizzes(env, ids(250));
    expectWithinCap(statements);
    expect(sizes(statements)).toEqual([100, 100, 50]);
  });

  it("tagIdsByKeys / tagNameMap: 250 tags", async () => {
    const { env, statements } = recordingD1();
    await tagIdsByKeys(env, ids(250, "key"));
    await tagNameMap(env, ids(250));
    expectWithinCap(statements);
    expect(sizes(statements)).toEqual([100, 100, 50, 100, 100, 50]);
  });

  it("loadQuizWithContent: a quiz of 250 questions", async () => {
    const { env, statements } = recordingD1((sql) =>
      sql.includes('from "quiz"') ? 1 : sql.includes('from "question"') ? 250 : 0,
    );
    const loaded = await loadQuizWithContent(env, "quiz-1");
    expect(loaded?.questions).toHaveLength(250);
    expectWithinCap(statements);
    expect(sizes(statements.filter(from("choice")))).toEqual([100, 100, 50]);
  });

  it("listPublishedQuizzes: a page of 250 quizzes", async () => {
    const { env, statements } = recordingD1((sql) => (sql.includes('from "quiz"') ? 250 : 0));
    const page = await listPublishedQuizzes(env, { limit: 250 });
    expect(page).toHaveLength(250);
    expectWithinCap(statements);
    // The question count also binds the 'active' status, so 99 ids per statement.
    expect(sizes(statements.filter(from("question")))).toEqual([100, 100, 53]);
  });

  it("setQuizTags: 30 tags nobody has used yet (4 parameters per new tag row)", async () => {
    const { env, statements } = recordingD1();
    const tags = ids(30, "tag").map((name) => ({ name, key: name }));
    await setQuizTags(env, "quiz-1", tags);
    expectWithinCap(statements);
    expect(sizes(statements.filter(into("tag")))).toEqual([100, 20]);
    expect(sizes(statements.filter(into("quiz_tags")))).toEqual([60]);
  });

  // The number of `tags=` in a URL is the caller's choice, and each becomes a parameter.
  it("GET /api/public/quizzes: more tags than a quiz can carry is answered without a query", async () => {
    const { env, statements } = recordingD1();
    const query = (n: number) =>
      ids(n, "tag")
        .map((t) => `tags=${t}`)
        .join("&");

    const over = await publicRouter.request(`/quizzes?${query(MAX_TAGS_PER_QUIZ + 1)}`, {}, env);
    expect(over.status).toBe(200);
    expect(await over.json()).toEqual({ quizzes: [], related: [] });
    expect(statements).toEqual([]);

    // At the limit the tags are looked up (here nobody has authored them: same answer).
    const at = await publicRouter.request(`/quizzes?${query(MAX_TAGS_PER_QUIZ)}`, {}, env);
    expect(await at.json()).toEqual({ quizzes: [], related: [] });
    expect(sizes(statements)).toEqual([MAX_TAGS_PER_QUIZ]);
  });

  it("replaceDraftContent: replacing a 250-question draft", async () => {
    const { env, statements } = recordingD1((sql) => (sql.includes('from "question"') ? 250 : 0));
    await replaceDraftContent(env, "quiz-1", { title: "t", description: null, questions: [] });
    expectWithinCap(statements);
    // Choices first, then the questions they point at (choice is NO ACTION on question).
    const deletes = statements.filter((s) => s.sql.startsWith("delete"));
    expect(deletes.map((s) => s.sql.split('"')[1])).toEqual([
      "choice",
      "choice",
      "choice",
      "question",
      "question",
      "question",
    ]);
    expect(sizes(deletes)).toEqual([100, 100, 50, 100, 100, 50]);
  });
});
