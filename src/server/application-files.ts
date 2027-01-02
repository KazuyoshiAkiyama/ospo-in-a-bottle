// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { filesOfField, type FileRef } from "../shared/form-values";
import { appendAudit } from "./audit";
import { sql, withTransaction, type Queryable } from "./db";
import { AppError } from "./errors";
import { sendFile } from "./training-files";
import type { Actor, AppStatus, FormSnapshot } from "./types";

type Data = Record<string, unknown>;
type AddedFile = FileRef & { addedAt: string; addedBy: string };
export type AddedFiles = { field: string; files: AddedFile[] }[];

const CLOSED_TO_FILES: readonly AppStatus[] = ["draft", "rejected"];

/** A file id counts only when the user uploaded the file, or when the request already has it. */
export async function checkedFiles(tx: Queryable, input: { actor: Actor; applicationId: string | null; form: FormSnapshot; data: Data }): Promise<Data> {
  const checked: Data = { ...input.data };
  for (const [key, field] of Object.entries(input.form.ui.fields)) {
    if (field.widget !== "files" || !(key in checked)) continue;
    const ids = [...new Set(filesOfField(checked[key]).map((file) => file.id))];
    const rows = await tx.query<{ id: string; name: string; size: number }>(
      `select f.id, f.name, f.size from training_files f
       where f.purpose = 'application' and f.id in (select value from json_each($1))
         and (f.uploaded_by = $2 or exists (
           select 1 from application_versions v, json_each(v.data, $4) used
           where v.application_id = $3 and json_extract(used.value, '$.id') = f.id
         ))`,
      [ids, input.actor.id, input.applicationId, `$.${key}`],
    );
    if (rows.length !== ids.length) throw new AppError("ファイルが見つかりません。もう一度登録してください", 400, "validation");
    checked[key] = ids.map((id) => rows.find((row) => row.id === id)!).map((row): FileRef => ({ id: row.id, name: row.name, size: Number(row.size) }));
  }
  return checked;
}

export function laterFields(form: FormSnapshot): string[] {
  return form.ui.order.filter((key) => form.ui.fields[key]?.widget === "files" && form.ui.fields[key]?.later);
}

export async function addedFiles(applicationIds: string[]): Promise<Map<string, AddedFiles>> {
  const rows = await sql<{ application_id: string; field: string; id: string; name: string; size: number; added_at: string; added_by: string }>(
    `select a.application_id, a.field, f.id, f.name, f.size, a.added_at, u.name as added_by
     from application_files a join training_files f on f.id = a.file_id join users u on u.id = a.added_by
     where a.removed_at is null and a.application_id in (select value from json_each($1))
     order by a.added_at`,
    [applicationIds],
  );
  const result = new Map<string, AddedFiles>();
  for (const row of rows) {
    const groups = result.get(row.application_id) ?? [];
    result.set(row.application_id, groups);
    let group = groups.find((item) => item.field === row.field);
    if (!group) groups.push((group = { field: row.field, files: [] }));
    group.files.push({ id: row.id, name: row.name, size: Number(row.size), addedAt: row.added_at, addedBy: row.added_by });
  }
  return result;
}

export function takesFiles(actor: Actor, request: { applicantId: string; status: AppStatus; locked: boolean }): boolean {
  return actor.id === request.applicantId && !request.locked && !CLOSED_TO_FILES.includes(request.status);
}

export async function changeAddedFile(input: { actor: Actor; applicationId: string; field: string; fileId: string; remove: boolean }): Promise<void> {
  const { getApplication } = await import("./applications");
  const detail = await getApplication(input.actor, input.applicationId);
  if (!detail.canAddFiles) throw new AppError("この申請に資料を追加できません", 403, "forbidden");
  if (!laterFields(detail.form).includes(input.field)) throw new AppError("操作が不正です", 400, "validation");
  await withTransaction(async (tx) => {
    const found = (await tx.query<{ name: string }>("select name from training_files where id = $1 and purpose = 'application' and uploaded_by = $2", [input.fileId, input.actor.id]))[0];
    if (!found) throw new AppError("ファイルが見つかりません。もう一度登録してください", 404, "not_found");
    const changed = input.remove
      ? await tx.query("update application_files set removed_at = now() where application_id = $1 and file_id = $2 and field = $3 and removed_at is null returning file_id", [detail.id, input.fileId, input.field])
      : await tx.query("insert into application_files (application_id, file_id, field, added_by) values ($1, $2, $3, $4) on conflict (application_id, file_id) do update set field = excluded.field, added_at = now(), removed_at = null where application_files.removed_at is not null returning file_id", [detail.id, input.fileId, input.field, input.actor.id]);
    if (changed.length === 0) return;
    await appendAudit(tx, {
      entityType: "application",
      entityId: detail.id,
      actorUserId: input.actor.id,
      action: input.remove ? "file_remove" : "file_add",
      comment: found.name,
      payload: { field: input.field, fileId: input.fileId },
    });
  });
}

export async function serveApplicationFile(actor: Actor, applicationId: string, fileId: string, range: string | null): Promise<Response> {
  const { getApplication } = await import("./applications");
  const { id } = await getApplication(actor, applicationId);
  const row = (
    await sql<{ name: string; media_type: string; sha256: string }>(
      `select f.name, f.media_type, f.sha256 from training_files f
       where f.id = $2 and f.purpose = 'application' and (
         exists (select 1 from application_files a where a.application_id = $1 and a.file_id = f.id and a.removed_at is null)
         or exists (select 1 from application_versions v, json_tree(v.data) used where v.application_id = $1 and used.key = 'id' and used.value = f.id)
       )`,
      [id, fileId],
    )
  )[0];
  if (!row) throw new AppError("見つかりません", 404, "not_found");
  return sendFile(row, range);
}
