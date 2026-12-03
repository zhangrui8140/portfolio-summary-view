import { useEffect, useState } from "react";
import { ApiError, api } from "./lib/api.ts";
import { Button } from "./components/ui/button.tsx";
import { FundsPage } from "./pages/Funds.tsx";
import { LabPage } from "./pages/Lab.tsx";
import { LoginPage } from "./pages/Login.tsx";
import { StocksPage } from "./pages/Stocks.tsx";
import { DISCLAIMER } from "../shared/constants.ts";

type View = "funds" | "stocks" | "lab";

function viewFromPath(pathname: string): View {
  if (pathname.startsWith("/stocks")) return "stocks";
  if (pathname.startsWith("/lab")) return "lab";
  return "funds";
}

export function App() {
  const [username, setUsername] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>(viewFromPath(window.location.pathname));

  useEffect(() => {
    api<{ username: string }>("/api/auth/me")
      .then((me) => setUsername(me.username))
      .catch((error: unknown) => {
        if (!(error instanceof ApiError) || error.status !== 401) setUsername(null);
      })
      .finally(() => setReady(true));
    const onPop = () => setView(viewFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function go(next: View) {
    const path = next === "funds" ? "/funds" : next === "stocks" ? "/stocks" : "/lab";
    window.history.pushState(null, "", path);
    setView(next);
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    setUsername(null);
  }

  if (!ready) return <main className="p-8 text-muted">正在确认登录状态</main>;
  if (!username) return <LoginPage onSuccess={setUsername} />;

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-card/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="mr-auto">
            <p className="text-xs tracking-[0.2em] text-muted">私人摘要</p>
            <h1 className="text-xl">组合速览</h1>
          </div>
          <nav className="flex gap-1">
            <Button variant={view === "funds" ? "default" : "ghost"} onClick={() => go("funds")}>基金</Button>
            <Button variant={view === "stocks" ? "default" : "ghost"} onClick={() => go("stocks")}>股票</Button>
            <Button variant={view === "lab" ? "default" : "ghost"} onClick={() => go("lab")}>测试台</Button>
          </nav>
          <span className="text-sm text-muted">{username}</span>
          <Button variant="outline" size="sm" onClick={() => void logout()}>退出</Button>
        </div>
        <p className="bg-stamp px-4 py-2 text-center text-sm text-white">{DISCLAIMER}</p>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {view === "funds" && <FundsPage />}
        {view === "stocks" && <StocksPage />}
        {view === "lab" && <LabPage />}
      </main>
    </div>
  );
}
