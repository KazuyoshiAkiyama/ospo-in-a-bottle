// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(message: string, status: number, code: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type DuplicateFileInfo = {
  id: string;
  filename: string;
  importedAt: string;
  rowCount: number;
};

export class DuplicateImportError extends AppError {
  readonly duplicate: DuplicateFileInfo;

  constructor(duplicate: DuplicateFileInfo) {
    super("同じ内容のファイルがすでに取り込まれています", 409, "duplicate_file", { duplicate });
    this.duplicate = duplicate;
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json(
      { error: error.message, code: error.code, ...(error.details ?? {}) },
      { status: error.status, headers: { "cache-control": "private, no-store" } },
    );
  }
  console.error(error instanceof Error ? error.message : "unknown error");
  return Response.json(
    { error: "処理に失敗しました", code: "internal" },
    { status: 500, headers: { "cache-control": "private, no-store" } },
  );
}
