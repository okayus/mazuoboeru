import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { api, isApiError } from "../api";
import { slashDay } from "../lib/day-key";
import {
  pct,
  quizStats,
  type StudyFacts,
  type StudyTag,
  togglePair,
  toggleTag,
} from "../lib/study";
import { buildHeatmap } from "../lib/study-heatmap";
import { navigate } from "../useRoute";
import { StudyGraphSection } from "./StudyGraph";
import { StudyHeatmapSection } from "./StudyHeatmap";
import { StudyTimelineSection } from "./StudyTimeline";

/**
 * The two views under the graph: the 年表 (#/dashboard) and the per-quiz list
 * (#/dashboard/quizzes).
 */
export type DashboardView = "timeline" | "quizzes";

const VIEW_PATH: Record<DashboardView, string> = {
  timeline: "/dashboard",
  quizzes: "/dashboard/quizzes",
};

// The learning dashboard: the summary card, then the three figures — the heatmap, the study
// graph (the 操作盤) and, under it, the 年表 or the per-quiz list. The page holds the one
// selection the figures share: the 選んだタグ (the graph toggles them, the 年表 reads them as
// its axis, the quiz list as an AND filter) and the day a heatmap cell was tapped on (the
// quiz list's one-day filter). Everything is a fold of one response, so no tap fetches.
// A 導線 — a heatmap cell, the 年表's クイズ別へ — ends on the quiz list: it brings that view up
// and travels to it, since the list sits a screen or two below the figure that was tapped.
export function Dashboard(props: { view: DashboardView }) {
  // Private to the caller; don't retry on the 401 (logged-out).
  const { data, error } = useSWR("dashboard", () => api.dashboard(), {
    shouldRetryOnError: false,
  });
  const [chosen, setChosen] = useState<StudyTag[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const heatmap = useMemo(
    () => (data === undefined ? null : buildHeatmap(data.tallies, data.today)),
    [data],
  );

  // The view is the URL's, so a 導線's swap arrives a render later (hashchange): the travel
  // is noted here and made once the list is up. Already on the list, it is made at once.
  const viewsRef = useRef<HTMLElement>(null);
  const travelling = useRef(false);
  useEffect(() => {
    if (!travelling.current || props.view !== "quizzes") return;
    travelling.current = false;
    viewsRef.current?.scrollIntoView({ block: "start" });
  });
  const travelToQuizzes = () => {
    if (props.view === "quizzes") {
      viewsRef.current?.scrollIntoView({ block: "start" });
      return;
    }
    travelling.current = true;
    navigate(VIEW_PATH.quizzes);
  };

  if (isApiError(error) && error.status === 401)
    return (
      <p>
        ダッシュボードには <a href="#/login">ログイン</a> が必要です。
      </p>
    );
  if (error) return <p className="error">読み込みに失敗しました</p>;
  if (!data || heatmap === null) return <p>読み込み中…</p>;

  const { view } = props;
  return (
    <div className="dash">
      <h2>学習ダッシュボード</h2>
      {data.overall.total === 0 ? (
        <p>
          まだ回答がありません。クイズに挑戦すると、ここに正答率・連続記録と、毎日の回答・タグのつながり・年表の図が出ます。
        </p>
      ) : (
        <>
          <div className="card">
            <p>
              これまでの平均正答率: <strong>{pct(data.overall.correct, data.overall.total)}</strong>
              （{data.overall.correct} / {data.overall.total} 問）
            </p>
            <p>
              連続学習: <strong>{data.streak.current}</strong> 日（最長 {data.streak.longest} 日）
            </p>
            <p className="meta">挑戦したクイズ: {data.quizzes.length} 件</p>
          </div>

          <StudyHeatmapSection
            data={heatmap}
            onDayTap={(tapped) => {
              // A cell is a 導線 to that day's quizzes: narrow the list and travel to it.
              setDay(tapped);
              travelToQuizzes();
            }}
          />
          <StudyGraphSection
            facts={data}
            selected={chosen}
            onTagTap={(t) => setChosen((tags) => toggleTag(tags, t))}
            onEdgeTap={(a, b) => setChosen((tags) => togglePair(tags, a, b))}
          />

          {/* The two views as links — a nav, not a tab widget, since each is a URL of its own. */}
          <nav className="dash-views" aria-label="見かた" ref={viewsRef}>
            <a
              href={`#${VIEW_PATH.timeline}`}
              aria-current={view === "timeline" ? "page" : undefined}
            >
              年表
            </a>
            <a
              href={`#${VIEW_PATH.quizzes}`}
              aria-current={view === "quizzes" ? "page" : undefined}
            >
              クイズ別
            </a>
          </nav>
          <StudyTimelineSection
            facts={data}
            focus={chosen}
            onFocusChange={setChosen}
            onShowQuizzes={travelToQuizzes}
            hidden={view !== "timeline"}
          />
          {view === "quizzes" && (
            <QuizSection
              facts={data}
              chosen={chosen}
              day={day}
              onDropTag={(t) => setChosen((tags) => toggleTag(tags, t))}
              onDropDay={() => setDay(null)}
              onClear={() => {
                setChosen([]);
                setDay(null);
              }}
            />
          )}
          <p className="meta">
            ※
            正答率は、再挑戦も含むこれまでの全回答での平均（活動量ベース）。成績は本人にのみ表示されます。
          </p>
        </>
      )}
    </div>
  );
}

/**
 * クイズ別: per-quiz accuracy, narrowed by the 選んだタグ (the quizzes carrying all of them)
 * and by the tapped day (that day's answers only). The filter shows as chips; a chip's tap
 * takes it away.
 */
function QuizSection(props: {
  facts: StudyFacts;
  chosen: readonly StudyTag[];
  day: string | null;
  onDropTag: (tag: StudyTag) => void;
  onDropDay: () => void;
  onClear: () => void;
}) {
  const { facts, chosen, day } = props;
  const stats = useMemo(
    () =>
      quizStats(facts, {
        tagIds: chosen.map((t) => t.id),
        day,
      }),
    [facts, chosen, day],
  );
  const filtered = chosen.length > 0 || day !== null;
  return (
    <section className="card study-quizzes">
      <h3>クイズ別の正答率</h3>
      {filtered && (
        <p className="dash-filter">
          <span className="dash-filter-label">絞り込み:</span>
          {chosen.map((t) => (
            <button
              key={t.id}
              type="button"
              className="tag tl-chip"
              aria-label={`${t.name} の絞り込みを外す`}
              onClick={() => props.onDropTag(t)}
            >
              {t.name} ×
            </button>
          ))}
          {day !== null && (
            <button
              type="button"
              className="tag tl-chip"
              aria-label={`${slashDay(day)} の絞り込みを外す`}
              onClick={props.onDropDay}
            >
              {slashDay(day)} ×
            </button>
          )}
          <button type="button" className="dash-filter-clear" onClick={props.onClear}>
            解除
          </button>
        </p>
      )}
      {stats.length === 0 ? (
        <p className="meta">
          {day !== null && chosen.length === 0
            ? "この日の回答はありません。"
            : "条件に合う回答はありません。"}
        </p>
      ) : (
        <ul className="dash-quizzes">
          {stats.map((q) => (
            <li key={q.id}>
              <a href={`#/quiz/${q.id}`}>{q.title}</a>
              <strong>{pct(q.correct, q.total)}</strong>
              <span className="meta">
                {q.correct} / {q.total}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
