// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { TrainingFile } from "@/src/shared/training";

export type Upload = (file: File, onProgress: (percent: number) => void) => Promise<{ file?: TrainingFile; error?: string }>;

export async function uploadFile(file: File, purpose: "training" | "application", onProgress: (percent: number) => void): ReturnType<Upload> {
  const send = async (url: string, init: RequestInit) => {
    const response = await fetch(url, init);
    return (await response.json()) as { id: string; chunk: number; file?: TrainingFile | null; error?: string };
  };
  try {
    const started = await send("/api/training/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size, purpose }) });
    if (started.error) return { error: started.error };
    for (let offset = 0; ; offset += started.chunk) {
      const sent = await send(`/api/training/upload?id=${started.id}&offset=${offset}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: file.slice(offset, offset + started.chunk) });
      if (sent.error) return { error: sent.error };
      if (sent.file) return { file: sent.file };
      onProgress(Math.floor(((offset + started.chunk) / file.size) * 100));
    }
  } catch {
    return { error: "" };
  }
}

export const uploadRequestFile: Upload = (file, onProgress) => uploadFile(file, "application", onProgress);
