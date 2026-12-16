"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ja">
      <body style={{ fontFamily: "sans-serif", padding: 32 }}>
        <h1>表示できませんでした</h1>
        <button type="button" onClick={() => reset()}>
          再読み込み
        </button>
      </body>
    </html>
  );
}
