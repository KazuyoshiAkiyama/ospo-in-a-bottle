"use client";

import { useMessages } from "@/components/locale";

export default function Loading() {
  const m = useMessages();
  return <p className="muted">{m.loading}</p>;
}
