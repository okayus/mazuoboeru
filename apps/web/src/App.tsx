import useSWR from "swr";
import { api } from "./api";
import { navigate, type Route, useRoute } from "./useRoute";
import { CreateQuiz } from "./views/CreateQuiz";
import { Dashboard } from "./views/Dashboard";
import { Drill } from "./views/Drill";
import { Login } from "./views/Login";
import { MyQuizzes } from "./views/MyQuizzes";
import { QuizDrill } from "./views/QuizDrill";
import { ReviewList } from "./views/ReviewList";
import { Settings } from "./views/Settings";
import { TagExplorer } from "./views/TagExplorer";
import { Timeline } from "./views/Timeline";

export function App() {
  const route = useRoute();
  // Auth state lives in SWR's cache (key "auth/me") so it's deduped/shared and
  // revalidates on focus. me() returns {user:null} when logged out (it doesn't
  // throw), so `data === undefined` is the only "still loading" signal.
  const { data, mutate } = useSWR("auth/me", () => api.me());
  const user = data?.user ?? null;
  const loaded = data !== undefined;

  const logout = async () => {
    await api.logout();
    mutate({ user: null }, { revalidate: false });
    navigate("/");
  };

  return (
    <div className="app">
      <header>
        <a href="#/" className="brand">
          まず覚える
        </a>
        <nav>
          <a href="#/">タイムライン</a>
          <a href="#/tags">タグ</a>
          {user ? <a href="#/mine">マイクイズ</a> : null}
          {user ? <a href="#/dashboard">ダッシュボード</a> : null}
          {user ? <a href="#/review-list">my hot list</a> : null}
          {user ? <a href="#/create">作る</a> : null}
          {user ? <a href="#/settings">PAT</a> : null}
          {!loaded ? null : user ? (
            <span className="user">
              {user.displayName}
              <button className="link" onClick={logout}>
                ログアウト
              </button>
            </span>
          ) : (
            <a href="#/login">ログイン</a>
          )}
        </nav>
      </header>
      <main>
        <View route={route} />
      </main>
    </div>
  );
}

function View({ route }: { route: Route }) {
  switch (route.name) {
    case "login":
      return <Login />;
    case "create":
      return <CreateQuiz />;
    case "mine":
      return <MyQuizzes />;
    case "dashboard":
      return <Dashboard view={route.view} />;
    case "reviewList":
      return <ReviewList />;
    case "drill":
      return <Drill />;
    case "challenge":
      return <QuizDrill quizId={route.quizId} />;
    case "settings":
      return <Settings />;
    case "tags":
      return <TagExplorer />;
    case "timeline":
      return <Timeline />;
  }
}
