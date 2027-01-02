// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readdirSync, rmSync, statfsSync, statSync } from "node:fs";
import { open, rename } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { CHUNK_BYTES, FILE_TYPES, type TrainingFile } from "../shared/training";
import { appendAudit } from "./audit";
import { can, requireCapability } from "./authorize";
import { databasePath, sql, withTransaction } from "./db";
import { AppError } from "./errors";
import type { Actor } from "./types";

const SPARE_BYTES = 1024 ** 3;
const INLINE = /^(video|image)\/|^application\/pdf$/;
const SIGNATURES: [RegExp, (head: Buffer) => boolean][] = [
  [/\.(pptx|docx|xlsx)$/, (head) => head.subarray(0, 4).toString("latin1") === "PK\x03\x04"],
  [/\.pdf$/, (head) => head.subarray(0, 5).toString("latin1") === "%PDF-"],
  [/\.mp4$/, (head) => head.subarray(4, 8).toString("latin1") === "ftyp"],
  [/\.webm$/, (head) => head.readUInt32BE(0) === 0x1a45dfa3],
  [/\.png$/, (head) => head.readUInt32BE(0) === 0x89504e47],
  [/\.jpe?g$/, (head) => head.readUInt16BE(0) === 0xffd8],
];

function folder(): string {
  const file = databasePath();
  return path.resolve(process.env.OSPO_TRAINING_DIR?.trim() || path.join(file === ":memory:" ? "data" : path.dirname(file), "training"));
}

function incoming(id: string): string {
  return path.join(folder(), ".incoming", id);
}

export type FilePurpose = "training" | "application";

export function maxFileBytes(purpose: FilePurpose = "training"): number {
  const [value, standard] = purpose === "training" ? [process.env.OSPO_TRAINING_MAX_FILE_MB, 1024] : [process.env.OSPO_APPLICATION_MAX_FILE_MB, 100];
  const megabytes = Number(value || standard);
  return (Number.isFinite(megabytes) && megabytes > 0 ? megabytes : standard) * 1024 * 1024;
}

export function assertManager(actor: Actor): void {
  if (!can(actor, "training.manage")) throw new AppError("研修を管理する権限がありません", 403, "forbidden");
}

function assertUploader(actor: Actor, purpose: FilePurpose): void {
  if (purpose === "training") assertManager(actor);
  else requireCapability(actor, "application.create", "申請を作成する権限がありません");
}

export async function startUpload(actor: Actor, input: { name: string; size: number; purpose?: FilePurpose }): Promise<{ id: string; chunk: number }> {
  const purpose = input.purpose ?? "training";
  assertUploader(actor, purpose);
  const name = path.basename(input.name.normalize("NFC").toWellFormed().replace(/[\u0000-\u001f\u007f\\]/g, "_")).trim();
  if (!FILE_TYPES[extension(name)] || name.length > 200) throw new AppError("登録できるファイルは pptx、docx、xlsx、pdf、mp4、webm、png、jpg です", 400, "validation");
  if (!Number.isSafeInteger(input.size) || input.size < 8) throw new AppError("ファイルが空です", 400, "validation");
  if (input.size > maxFileBytes(purpose)) throw new AppError(purpose === "training" ? "ファイルが大きすぎます。動画サイトなどに置き、外部リンクとして登録してください" : "ファイルが大きすぎます", 400, "validation");
  mkdirSync(path.join(folder(), ".incoming"), { recursive: true });
  await dropStaleUploads();
  const disk = statfsSync(folder());
  if (disk.bavail * disk.bsize < input.size + SPARE_BYTES) throw new AppError("サーバーの空き容量が足りません", 400, "disk_full");
  const id = randomUUID();
  await sql("insert into training_uploads (id, name, size, created_by, purpose) values ($1, $2, $3, $4, $5)", [id, name, input.size, actor.id, purpose]);
  await (await open(incoming(id), "wx")).close();
  return { id, chunk: CHUNK_BYTES };
}

export async function receiveChunk(actor: Actor, input: { id: string; offset: number; declared: number; bytes: Buffer }): Promise<{ file: TrainingFile | null }> {
  const upload = (await sql<{ name: string; size: number; purpose: FilePurpose }>("select name, size, purpose from training_uploads where id = $1 and created_by = $2", [input.id, actor.id]))[0];
  const done = upload ? undefined : (await sql<{ uploaded_by: string; purpose: FilePurpose }>("select uploaded_by, purpose from training_files where id = $1", [input.id]))[0];
  assertUploader(actor, (upload ?? done)?.purpose ?? "application");
  if (done?.uploaded_by === actor.id) return { file: (await filesOf([input.id], done.purpose))[0] };
  if (!upload) throw new AppError("登録の途中のファイルが見つかりません。もう一度選んでください", 404, "not_found");
  const target = incoming(input.id);
  const end = input.offset + input.bytes.length;
  if (input.bytes.length === 0 || input.bytes.length !== input.declared || !Number.isSafeInteger(input.offset) || input.offset < 0 || input.offset > statSync(target).size || end > upload.size) {
    throw new AppError("ファイルを正しく受け取れませんでした。もう一度選んでください", 400, "validation");
  }
  const handle = await open(target, "r+");
  try {
    await handle.write(input.bytes, 0, input.bytes.length, input.offset);
    if (end < upload.size) return { file: null };
    await handle.sync();
    const head = Buffer.alloc(8);
    await handle.read(head, 0, 8, 0);
    if (!SIGNATURES.some(([pattern, matches]) => pattern.test(upload.name.toLowerCase()) && matches(head))) {
      await sql("delete from training_uploads where id = $1", [input.id]);
      throw new AppError("ファイルの中身が拡張子と合いません", 400, "validation");
    }
  } finally {
    await handle.close();
  }
  return { file: await finish(actor, input.id, upload) };
}

async function finish(actor: Actor, id: string, upload: { name: string; size: number; purpose: FilePurpose }): Promise<TrainingFile> {
  const hash = createHash("sha256");
  for await (const part of createReadStream(incoming(id))) hash.update(part);
  const sha256 = hash.digest("hex");
  const stored = path.join(folder(), sha256);
  const mediaType = FILE_TYPES[extension(upload.name)];
  await withTransaction(async (tx) => {
    await tx.query("insert into training_files (id, name, media_type, size, sha256, uploaded_by, purpose) values ($1, $2, $3, $4, $5, $6, $7)", [id, upload.name, mediaType, upload.size, sha256, actor.id, upload.purpose]);
    await tx.query("delete from training_uploads where id = $1", [id]);
    await appendAudit(tx, { entityType: upload.purpose === "training" ? "training_file" : "application_file", entityId: id, actorUserId: actor.id, action: upload.purpose === "training" ? "training_file_add" : "file_add", payload: { name: upload.name, size: upload.size, sha256 } });
    // rclone --immutable refuses a stored file whose time changed.
    if (existsSync(stored) && statSync(stored).size === upload.size) rmSync(incoming(id));
    else await rename(incoming(id), stored);
  });
  return { id, name: upload.name, mediaType, size: upload.size, missing: false };
}

async function dropStaleUploads(): Promise<void> {
  await sql("delete from training_uploads where created_at < ago('1 day')");
  const live = new Set((await sql<{ id: string }>("select id from training_uploads")).map((row) => row.id));
  for (const name of readdirSync(path.join(folder(), ".incoming"))) if (!live.has(name)) rmSync(incoming(name), { force: true });
}

export async function filesOf(ids: string[], purpose: FilePurpose = "training"): Promise<TrainingFile[]> {
  if (ids.length === 0) return [];
  const rows = await sql<{ id: string; name: string; media_type: string; size: number; sha256: string }>("select * from training_files where purpose = $2 and id in (select value from json_each($1))", [ids, purpose]);
  const byId = new Map(rows.map((row) => [row.id, { id: row.id, name: row.name, mediaType: row.media_type, size: Number(row.size), missing: !existsSync(path.join(folder(), row.sha256)) }]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function reportMissingFiles(): Promise<void> {
  const rows = await sql<{ name: string; sha256: string }>("select name, sha256 from training_files");
  const missing = rows.filter((row) => !existsSync(path.join(folder(), row.sha256)));
  if (missing.length > 0) console.warn(`training: ${missing.length} files are missing from ${folder()}: ${missing.slice(0, 20).map((row) => row.name).join(", ")}`);
}

export async function serveFile(actor: Actor, id: string, range: string | null): Promise<Response> {
  const row = (
    await sql<{ name: string; media_type: string; sha256: string }>(
      `select f.name, f.media_type, f.sha256 from training_files f
       where f.id = $1 and f.purpose = 'training' and ($2 or exists (
         select 1 from training_courses c
         join training_course_versions v on v.course_id = c.id and v.version = c.version
         join json_each(v.content, '$.files') used on used.value = f.id
         where c.status = 'published'
       ))`,
      [id, can(actor, "training.manage")],
    )
  )[0];
  if (!row) throw new AppError("見つかりません", 404, "not_found");
  return sendFile(row, range);
}

/** The caller checks that the user may read the file. */
export function sendFile(row: { name: string; media_type: string; sha256: string }, range: string | null): Response {
  const file = path.join(folder(), row.sha256);
  if (!existsSync(file)) throw new AppError("ファイルがサーバーにありません。OSPO に連絡してください", 404, "file_missing");
  const size = statSync(file).size;
  const headers: Record<string, string> = {
    "content-type": row.media_type,
    "content-disposition": `${INLINE.test(row.media_type) ? "inline" : "attachment"}; filename="${row.name.replace(/[^\w.-]+/g, "_")}"; filename*=UTF-8''${encodeURIComponent(row.name)}`,
    "accept-ranges": "bytes",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  };
  const span = parseRange(range, size);
  if (span === "unsatisfiable") return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
  const { start, end } = span ?? { start: 0, end: size - 1 };
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, {
    status: span ? 206 : 200,
    headers: { ...headers, "content-length": String(end - start + 1), ...(span ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) },
  });
}

export function parseRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end || start >= size ? "unsatisfiable" : { start, end };
}

function extension(name: string): string {
  return path.extname(name).slice(1).toLowerCase();
}
