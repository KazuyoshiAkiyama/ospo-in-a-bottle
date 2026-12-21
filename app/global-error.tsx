"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ja">
      <body>
        <main style={{ fontFamily: "sans-serif", padding: 24 }}>
          <h1>表示できません / Could not show this page</h1>
          <p>画面を読み込めませんでした。もう一度試してください。</p>
          <p>This page could not be loaded. Please try again.</p>
          <button type="button" onClick={() => reset()}>
            再試行 / Try again
          </button>
        </main>
      </body>
    </html>
  );
}
