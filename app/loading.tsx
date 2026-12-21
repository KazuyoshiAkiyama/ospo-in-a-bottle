"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import { useMessages } from "@/components/locale";

export default function Loading() {
  const m = useMessages();
  return <p className="muted">{m.loading}</p>;
}
