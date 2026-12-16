import { redirect } from "next/navigation";
import { LoginPanel } from "@/components/login-panel";
import { getOptionalActor } from "@/src/server/page-actor";
import { resolveAuthMode } from "@/src/server/session";
import { listActiveUsers } from "@/src/server/users";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const actor = await getOptionalActor();
  if (actor) redirect("/");
  const mode = resolveAuthMode();
  const query = await searchParams;
  if (mode === "cursor") {
    return (
      <div className="login-wrap">
        <section className="login-card">
          <h1>OSPO in a Bottle</h1>
          <p>サインイン情報を確認できません。</p>
        </section>
      </div>
    );
  }
  if (mode === "oidc") {
    return (
      <div className="login-wrap">
        <section className="login-card stack">
          <h1>OSPO in a Bottle</h1>
          <p>会社のアカウントで入ります。</p>
          {query.error ? <p className="error">ログインできませんでした</p> : null}
          <a className="btn primary" href="/api/auth/oidc/start">
            ログイン
          </a>
        </section>
      </div>
    );
  }
  const roleOrder = ["developer", "manager", "ospo", "legal", "admin"];
  const people = (await listActiveUsers())
    .map((user) => ({
      id: user.id,
      name: user.name,
      role: user.role,
      department: user.department,
    }))
    .sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role));
  return (
    <div className="login-wrap">
      <section className="login-card">
        <p className="eyebrow">ローカルデモ</p>
        <h1>OSPO in a Bottle</h1>
        <p className="lede">名前を選ぶと、そのロールで入れます。</p>
        <LoginPanel people={people} failed={query.error === "1"} />
      </section>
    </div>
  );
}
