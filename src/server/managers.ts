// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Capability } from "../shared/capabilities";
import type { Queryable } from "./db";
import { AppError } from "./errors";
import { ADDRESSED, HOLDINGS } from "./roles";

export type ManagerOption = { id: string; name: string; department: string };
type Stage = Extract<Capability, "application.approve.manager" | "qualification.review.manager">;

export function chosenManager(applicantId: string, managerId: string): string | null {
  return managerId === applicantId ? null : managerId;
}

export async function listManagers(db: Queryable, applicantId: string, stage: Stage): Promise<ManagerOption[]> {
  const holders = await db.query<ManagerOption & { offered: number }>(
    `select u.id, u.name, u.department,
       (u.id in (select user_id from (${ADDRESSED}) where capability_id = $2)
         or u.id = (select manager_id from users where id = $1)) as offered
     from users u
     where u.active = true and u.id <> $1 and u.id in (select user_id from (${HOLDINGS}) where capability_id = $2)
     order by u.name, u.id`,
    [applicantId, stage],
  );
  const offered = holders.filter((holder) => holder.offered);
  return (offered.length > 0 ? offered : holders).map(({ id, name, department }) => ({ id, name, department }));
}

export async function managerToStore(
  db: Queryable,
  applicant: { id: string; managerId: string | null },
  requested: string | null | undefined,
  stage: Stage,
): Promise<string> {
  if (requested === undefined) return applicant.managerId ?? applicant.id;
  if (!requested) return applicant.id;
  await assertManagerAvailable(db, applicant.id, requested, stage);
  return requested;
}

export async function assertManagerAvailable(db: Queryable, applicantId: string, managerId: string, stage: Stage): Promise<void> {
  const rows = await db.query(
    `select 1 from users u where u.active = true and u.id = $1 and u.id <> $2
       and u.id in (select user_id from (${HOLDINGS}) where capability_id = $3)`,
    [managerId, applicantId, stage],
  );
  if (rows.length === 0) throw new AppError("上長を選んでください", 400, "manager_required");
}
