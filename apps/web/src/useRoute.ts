import { useEffect, useState } from "react";

// Minimal hash router (avoids a routing dependency). The worker serves the SPA for
// any path; hash routing keeps navigation purely client-side.
export type Route =
  | { name: "timeline" }
  | { name: "tags" }
  | { name: "login" }
  | { name: "create" }
  | { name: "mine" }
  | { name: "challenge"; quizId: string }
  | { name: "settings" }
  // The dashboard's two views under its graph: the 年表 and the per-quiz list.
  | { name: "dashboard"; view: "timeline" | "quizzes" }
  | { name: "reviewList" }
  | { name: "drill" };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/";
  if (path === "/tags") return { name: "tags" };
  if (path === "/login") return { name: "login" };
  if (path === "/create") return { name: "create" };
  if (path === "/mine") return { name: "mine" };
  if (path === "/settings") return { name: "settings" };
  if (path === "/dashboard") return { name: "dashboard", view: "timeline" };
  if (path === "/dashboard/quizzes") return { name: "dashboard", view: "quizzes" };
  if (path === "/review-list") return { name: "reviewList" };
  if (path === "/drill") return { name: "drill" };
  const m = path.match(/^\/quiz\/(.+)$/);
  if (m && m[1]) return { name: "challenge", quizId: m[1] };
  return { name: "timeline" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parse(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return route;
}

export function navigate(path: string): void {
  window.location.hash = path;
}
