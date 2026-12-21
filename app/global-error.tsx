"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ja">
      <body style={{ fontFamily: "sans-serif", padding: 32 }}>
        <h1>表示できません / Could not show this page</h1>
        <button type="button" onClick={() => reset()}>
          再読み込み / Reload
        </button>
      </body>
    </html>
  );
}
