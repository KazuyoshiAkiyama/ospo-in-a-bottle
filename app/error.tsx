"use client";

import { useMessages } from "@/components/locale";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const m = useMessages();
  return (
    <section className="card">
      <h1>{m.errorTitle}</h1>
      <button className="btn" type="button" onClick={() => reset()}>
        {m.reload}
      </button>
    </section>
  );
}
