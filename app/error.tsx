"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="card">
      <h1>表示できませんでした</h1>
      <button className="btn" type="button" onClick={() => reset()}>
        再読み込み
      </button>
    </section>
  );
}
