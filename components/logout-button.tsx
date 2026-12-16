"use client";

export function LogoutButton() {
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }
  return (
    <button className="icon-btn" type="button" onClick={logout}>
      ログアウト
    </button>
  );
}
