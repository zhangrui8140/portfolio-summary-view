import { useState, type FormEvent } from "react";
import { DISCLAIMER } from "../../shared/constants.ts";
import { Button } from "../components/ui/button.tsx";
import { Input } from "../components/ui/input.tsx";
import { api } from "../lib/api.ts";

export function LoginPage({ onSuccess }: { onSuccess: (username: string) => void }) {
  const [username, setUsername] = useState("demo");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ username: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      onSuccess(result.username);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "登录失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <p className="text-xs tracking-[0.25em] text-muted">单人使用</p>
      <h1 className="mt-2 text-3xl">组合速览</h1>
      <p className="mt-2 text-sm text-muted">基金和股票分开看。这里只做摘要，不下单，也不连接券商。</p>
      <form className="mt-6 space-y-3 rounded-lg border border-line bg-card p-5" onSubmit={(event) => void submit(event)}>
        <label className="block text-sm">
          账号
          <Input className="mt-1" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
        </label>
        <label className="block text-sm">
          密码
          <Input className="mt-1" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
        </label>
        {error && <p className="text-sm text-stamp">{error}</p>}
        <Button className="w-full" disabled={pending} type="submit">{pending ? "正在登录" : "进入"}</Button>
      </form>
      <aside className="mt-4 rounded-lg border border-dashed border-line p-4 text-sm text-muted">
        <p>本地测试账号，也写在 DEPLOY.md。不是生产密码。</p>
        <p className="mt-2">demo / demo-portfolio-2026</p>
        <p>reviewer / reviewer-portfolio-2026</p>
      </aside>
      <p className="mt-6 text-sm text-stamp">{DISCLAIMER}</p>
    </main>
  );
}
