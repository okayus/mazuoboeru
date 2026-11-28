import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { NormalizedTag } from "../domain/tag";
import { newId } from "../lib/id";
import type { Bindings } from "../types";
import { rowChunks, selectByIds } from "./bound-params";
import { db } from "./client";
import { quiz, quizTags, tag } from "./schema";

// Replace a quiz's tags with `tags` (find-or-create each by key, then swap the
// quiz_tags rows). Atomic via D1 batch. Pass [] to clear all tags. Callers
// normalize first with parseTags() (dedup + cap + validation).
export async function setQuizTags(
  env: Bindings,
  quizId: string,
  tags: NormalizedTag[],
): Promise<void> {
  const d = db(env);
  const idByKey = await tagIdsByKeys(
    env,
    tags.map((t) => t.key),
  );

  const now = Date.now();
  const newTagRows: Array<typeof tag.$inferInsert> = [];
  for (const t of tags) {
    if (idByKey.has(t.key)) continue;
    const id = newId();
    idByKey.set(t.key, id);
    newTagRows.push({ id, name: t.name, nameKey: t.key, createdAt: now });
  }
  const quizTagRows = tags.map((t) => ({ quizId, tagId: idByKey.get(t.key) as string }));

  // delete is always present so the batch is non-empty; insert tags before the
  // join rows that reference them. The INSERTs are split per D1's bound-parameter cap
  // (a tag row binds 4, so one statement stops fitting at 26 new tags).
  const insertTags = (rows: typeof newTagRows) => d.insert(tag).values(rows);
  const insertQuizTags = (rows: typeof quizTagRows) => d.insert(quizTags).values(rows);
  const stmts: BatchItem<"sqlite">[] = [];
  for (const rows of rowChunks(newTagRows, insertTags)) stmts.push(insertTags(rows));
  stmts.push(d.delete(quizTags).where(eq(quizTags.quizId, quizId)));
  for (const rows of rowChunks(quizTagRows, insertQuizTags)) stmts.push(insertQuizTags(rows));
  await d.batch(stmts as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
}

// Display tag names for a set of quizzes, grouped by quiz id (alphabetical).
export async function tagsForQuizzes(
  env: Bindings,
  quizIds: string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const d = db(env);
  // Split by quiz id, so one quiz's tags always arrive together, in name order.
  const rows = await selectByIds(quizIds, (part) =>
    d
      .select({ quizId: quizTags.quizId, name: tag.name })
      .from(quizTags)
      .innerJoin(tag, eq(quizTags.tagId, tag.id))
      .where(inArray(quizTags.quizId, part))
      .orderBy(tag.name),
  );
  for (const r of rows) {
    const arr = out.get(r.quizId) ?? [];
    arr.push(r.name);
    out.set(r.quizId, arr);
  }
  return out;
}

// Display tag names for one quiz (alphabetical).
export async function listQuizTags(env: Bindings, quizId: string): Promise<string[]> {
  return (await tagsForQuizzes(env, [quizId])).get(quizId) ?? [];
}

// Resolve normalized tag keys to ids. Keys nobody has authored are simply absent.
export async function tagIdsByKeys(env: Bindings, keys: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  const d = db(env);
  const rows = await selectByIds(keys, (part) =>
    d.select({ id: tag.id, nameKey: tag.nameKey }).from(tag).where(inArray(tag.nameKey, part)),
  );
  for (const r of rows) m.set(r.nameKey, r.id);
  return m;
}

// The published tag incidence: one (quiz, tag) row per authored tag of every published,
// non-deleted quiz. This is the ONLY input the Related Tags pure functions
// (@mazuoboeru/core) receive — drafts / hidden / deleted quizzes also have quiz_tags
// rows, and a count is an existence signal, so the canonical public filter
// (status='published' AND deleted_at IS NULL — ADR-0002) is applied here (ADR-0016).
export async function publishedQuizTagRows(
  env: Bindings,
): Promise<Array<{ itemId: string; tagId: string }>> {
  return db(env)
    .select({ itemId: quizTags.quizId, tagId: quizTags.tagId })
    .from(quizTags)
    .innerJoin(quiz, eq(quizTags.quizId, quiz.id))
    .where(and(eq(quiz.status, "published"), isNull(quiz.deletedAt)));
}

// The same published incidence, joined with what the tag-exploration graph needs to show
// it: the quiz title and the tag's display name (ADR-0016). Newest quiz first. Same
// canonical public filter as above — a tag that exists only on drafts must not appear.
export async function publishedTagGraphRows(
  env: Bindings,
): Promise<Array<{ quizId: string; title: string; tagId: string; tagName: string }>> {
  return db(env)
    .select({
      quizId: quizTags.quizId,
      title: quiz.title,
      tagId: quizTags.tagId,
      tagName: tag.name,
    })
    .from(quizTags)
    .innerJoin(quiz, eq(quizTags.quizId, quiz.id))
    .innerJoin(tag, eq(quizTags.tagId, tag.id))
    .where(and(eq(quiz.status, "published"), isNull(quiz.deletedAt)))
    .orderBy(desc(quiz.publishedAt), quiz.id, tag.name);
}

// Tag id → display name map, for buckets/counts keyed by id (dashboard, Related Tags).
export async function tagNameMap(env: Bindings, ids: string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  const d = db(env);
  const rows = await selectByIds(ids, (part) =>
    d.select({ id: tag.id, name: tag.name }).from(tag).where(inArray(tag.id, part)),
  );
  for (const r of rows) m.set(r.id, r.name);
  return m;
}
