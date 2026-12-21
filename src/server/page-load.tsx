// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import type { Locale } from "../shared/locale";
import { messages } from "../shared/messages";
import { AppError } from "./errors";

function isNextControlFlow(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("digest" in error)) return false;
  const digest = String((error as { digest?: unknown }).digest ?? "");
  return digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_NOT_FOUND") || digest.startsWith("NEXT_HTTP_ERROR");
}

export async function guardedPage(locale: Locale, render: () => Promise<ReactNode>): Promise<ReactNode> {
  try {
    return await render();
  } catch (error) {
    if (isNextControlFlow(error)) throw error;
    if (error instanceof AppError && error.status === 404) notFound();
    const m = messages(locale);
    if (error instanceof AppError && error.status === 403) return <p>{m.forbiddenView}</p>;
    console.error(error instanceof Error ? error.message : "page failed");
    return <p>{m.errorTitle}</p>;
  }
}
