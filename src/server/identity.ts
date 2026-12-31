// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { appendAudit } from "./audit";
import { withTransaction } from "./db";
import { AppError } from "./errors";
import { insertApplicant } from "./users";

export type VerifiedIdentity = {
  issuer: string;
  subject: string;
  email: string;
  name: string;
  domain: string;
};

function refuse(message: string): never {
  throw new AppError(message, 403, "forbidden");
}

export async function userIdFor(identity: VerifiedIdentity, allowedDomains: readonly string[]): Promise<string> {
  const { issuer, subject, email } = identity;
  return withTransaction(async (tx) => {
    const linked = await tx.query<{ id: string; active: number }>(
      `select u.id, u.active from user_identities i join users u on u.id = i.user_id where i.issuer = $1 and i.subject = $2`,
      [issuer, subject],
    );
    if (linked[0]) return linked[0].active ? linked[0].id : refuse("このアカウントは無効です");

    if (!identity.domain) refuse("組織のアカウントでログインしてください");

    const link = async (userId: string, action: "identity_link" | "auto_register") => {
      await tx.query("insert into user_identities (issuer, subject, user_id) values ($1, $2, $3)", [issuer, subject, userId]);
      await appendAudit(tx, { entityType: "user", entityId: userId, actorUserId: userId, action, payload: { issuer, email } });
      return userId;
    };

    const known = await tx.query<{ id: string; active: number; other: string | null }>(
      `select u.id, u.active, i.subject as other from users u
       left join user_identities i on i.user_id = u.id and i.issuer = $2
       where lower(u.email) = lower($1)`,
      [email, issuer],
    );
    if (known[0]) {
      if (!known[0].active) refuse("このアカウントは無効です");
      if (known[0].other) refuse("このメールアドレスは別のアカウントで使われています");
      return link(known[0].id, "identity_link");
    }

    if (!allowedDomains.includes(identity.domain)) refuse("このメールアドレスは登録されていません");
    return link(await insertApplicant(tx, email, identity.name || email), "auto_register");
  });
}
