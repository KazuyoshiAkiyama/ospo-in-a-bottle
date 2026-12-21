// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { changeOwnPassword, createManagedUser, listManagedUsers, updateManagedUser } from "../src/server/accounts";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { actorFromSession, createSession, loginWithPassword } from "../src/server/session";
import { actorOf, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

test("管理者は利用者を追加でき、一般ユーザーは一覧を見られない", async () => {
  const created = await createManagedUser(actorOf("yamada"), {
    name: "新しい申請者",
    email: "new.applicant@example.com",
    department: "開発部",
    managerId: "22222222-2222-4222-8222-222222222222",
    roles: ["developer"],
    password: "password1",
  });
  assert.equal(created.email, "new.applicant@example.com");
  assert.equal(created.hasPassword, true);
  const listed = await listManagedUsers(actorOf("yamada"));
  assert.equal(listed.some((person) => person.email === "new.applicant@example.com"), true);
  await assert.rejects(
    () => listManagedUsers(actorOf("tanaka")),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
  await assert.rejects(
    () =>
      createManagedUser(actorOf("yamada"), {
        name: "重複",
        email: "new.applicant@example.com",
        roles: ["developer"],
        password: "password1",
      }),
    (error: unknown) => error instanceof AppError && error.status === 409,
  );
});

test("管理者は自分の管理者ロールを外せず、自分を無効にもできない", async () => {
  await assert.rejects(
    () => updateManagedUser(actorOf("yamada"), actorOf("yamada").id, { roles: ["developer"] }),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  await assert.rejects(
    () => updateManagedUser(actorOf("yamada"), actorOf("yamada").id, { active: false }),
    (error: unknown) => error instanceof AppError && error.status === 400,
  );
  await assert.rejects(
    () => updateManagedUser(actorOf("tanaka"), actorOf("sato").id, { department: "x" }),
    (error: unknown) => error instanceof AppError && error.status === 403,
  );
});

test("無効にした利用者はログインできず、既存セッションも切れる", async () => {
  const session = await createSession(actorOf("tanaka").id);
  assert.equal((await actorFromSession(session))?.id, actorOf("tanaka").id);
  await updateManagedUser(actorOf("yamada"), actorOf("tanaka").id, { active: false });
  assert.equal(await actorFromSession(session), null);
  await assert.rejects(
    () => loginWithPassword("tanaka@example.com", "demo"),
    (error: unknown) => error instanceof AppError && error.status === 401,
  );
});

test("本人はパスワードを変えられ、監査に秘密は残らない", async () => {
  await changeOwnPassword(actorOf("tanaka"), {
    currentPassword: "demo",
    newPassword: "next-pass",
    confirmPassword: "next-pass",
  });
  const actor = await loginWithPassword("tanaka@example.com", "next-pass");
  assert.equal(actor.email, "tanaka@example.com");
  const audit = await sql<{ payload: unknown; action: string }>(
    "select action, payload from audit_events where action in ('password_change', 'create', 'password_reset', 'deactivate', 'update')",
  );
  const text = JSON.stringify(audit);
  assert.equal(text.includes("next-pass"), false);
  assert.equal(text.includes("password_hash"), false);
  assert.equal(text.includes("scrypt$"), false);
  await updateManagedUser(actorOf("yamada"), actorOf("suzuki").id, { password: "reset-pass" });
  const reset = await loginWithPassword("suzuki@example.com", "reset-pass");
  assert.equal(reset.email, "suzuki@example.com");
  const after = JSON.stringify(await sql("select payload from audit_events"));
  assert.equal(after.includes("reset-pass"), false);
});

test("パスワードを使わない主体は変更できない", async () => {
  await assert.rejects(
    () =>
      changeOwnPassword({ ...actorOf("tanaka"), authMode: "oidc" }, {
        currentPassword: "demo",
        newPassword: "next-pass",
        confirmPassword: "next-pass",
      }),
    (error: unknown) => error instanceof AppError && error.code === "sso",
  );
});
