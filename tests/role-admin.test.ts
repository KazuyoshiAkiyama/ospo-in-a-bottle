// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { changeOwnPassword, createManagedUser, listManagedUsers, updateManagedUser } from "../src/server/accounts";
import { loadRolesFile } from "../src/server/config";
import { sql, withTransaction } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { createRole, deleteRole, parseGrants, parseRole, resetRole, setUserGrants, updateRole, userPermissions } from "../src/server/role-admin";
import { effectiveCapabilities, listRoleOptions, syncRoles, writeUserRoles } from "../src/server/roles";
import { tokyoToday } from "../src/server/training";
import type { Actor } from "../src/server/types";
import { actorFromRow, findUserById, setUserRoles } from "../src/server/users";
import { CAPABILITIES, type Capability, type Grant } from "../src/shared/capabilities";
import { opensSettings } from "../src/shared/navigation";
import { actorOf, resetDb } from "./helpers";

type Key = Parameters<typeof actorOf>[0];

beforeEach(async () => {
  await resetDb();
});

const status = (expected: number) => (error: unknown) => error instanceof AppError && error.status === expected;
const preview = (error: unknown) => error instanceof AppError && error.code === "preview_readonly";
const LABEL = { ja: "監査", en: "Auditor" };
const ADMINISTRATION: Capability[] = ["users.manage", "users.roles.assign", "roles.manage"];

async function stored(key: Key): Promise<Actor> {
  const row = await findUserById(actorOf(key).id);
  assert.ok(row);
  return actorFromRow(row, { authMode: "dev" });
}

async function role(...capabilities: Capability[]): Promise<string> {
  return createRole(actorOf("yamada"), { label: LABEL, capabilities });
}

async function assign(key: Key, ...roles: string[]): Promise<Actor> {
  await withTransaction((tx) => writeUserRoles(tx, { userId: actorOf(key).id, roles, assignedBy: null }));
  return stored(key);
}

async function contentOf(id: string) {
  const found = (await listRoleOptions({ query: sql })).find((item) => item.id === id);
  return found && { label: found.label, capabilities: [...found.capabilities].sort(), customized: found.customized };
}

async function lastAudit() {
  const rows = await sql<{ entity_type: string; action: string; payload: unknown }>(
    "select entity_type, action, payload from audit_events order by seq desc limit 1",
  );
  return rows[0];
}

const grants = async (key: Key) => (await userPermissions(actorOf("yamada"), actorOf(key).id)).grants;
const give = (capability: Capability, expiresOn: string | null = null): Grant => ({ capability, expiresOn });
const day = (offset: number) => tokyoToday(new Date(Date.now() + offset * 86_400_000));

test("ロールを作り、変え、消せる。増えた権限と減った権限が監査に残る", async () => {
  const id = await role("amounts.read", "export.run");
  assert.match(id, /^[0-9a-f]{8}-/);
  assert.deepEqual((await lastAudit())?.payload, { before: null, after: LABEL, added: ["amounts.read", "export.run"], removed: [] });
  await setUserRoles(actorOf("yamada"), actorOf("tanaka").id, ["developer", id]);
  assert.equal((await stored("tanaka")).capabilities.has("export.run"), true);

  const renamed = { ja: "閲覧", en: "Reader" };
  await updateRole(actorOf("yamada"), id, { label: renamed, capabilities: ["amounts.read", "ticket.manage"] });
  assert.deepEqual(await contentOf(id), { label: renamed, capabilities: ["amounts.read", "ticket.manage"], customized: true });
  assert.deepEqual(await lastAudit(), {
    entity_type: "role",
    action: "update",
    payload: { before: LABEL, after: renamed, added: ["ticket.manage"], removed: ["export.run"] },
  });
  const tanaka = await stored("tanaka");
  assert.equal(tanaka.capabilities.has("export.run"), false);
  assert.equal(tanaka.capabilities.has("ticket.manage"), true);

  await assert.rejects(() => deleteRole(actorOf("yamada"), id), status(409));
  await setUserRoles(actorOf("yamada"), actorOf("tanaka").id, ["developer"]);
  await deleteRole(actorOf("yamada"), id);
  assert.equal(await contentOf(id), undefined);
  assert.equal((await lastAudit())?.action, "delete");
  await assert.rejects(() => updateRole(actorOf("yamada"), id, { label: LABEL, capabilities: [] }), status(404));
});

test("標準のロールは変更すると起動時の同期で残り、初期の内容へ戻せる。削除はできない", async () => {
  const admin = actorOf("yamada");
  const before = await contentOf("legal");
  assert.ok(before);
  await updateRole(admin, "legal", { label: before.label, capabilities: [...before.capabilities].reverse() });
  assert.equal((await contentOf("legal"))?.customized, false);

  await updateRole(admin, "legal", { label: LABEL, capabilities: ["export.run"] });
  await syncRoles();
  assert.deepEqual(await contentOf("legal"), { label: LABEL, capabilities: ["export.run"], customized: true });
  await assert.rejects(() => deleteRole(admin, "legal"), status(400));
  await resetRole(admin, "legal");
  assert.deepEqual(await contentOf("legal"), before);
  assert.equal((await lastAudit())?.action, "reset");
  await assert.rejects(async () => resetRole(admin, await role()), status(400));
});

test("ロールの編集は、変更の前も後も自分の権限の範囲に限る", async () => {
  const editor = await assign("sato", await role("roles.manage", "amounts.read"));
  const own = await createRole(editor, { label: LABEL, capabilities: ["amounts.read"] });
  await assert.rejects(() => createRole(editor, { label: LABEL, capabilities: ["export.run"] }), status(403));
  await assert.rejects(() => updateRole(editor, own, { label: LABEL, capabilities: ["amounts.read", "users.manage"] }), status(403));
  const stronger = await role("amounts.read", "export.run");
  await assert.rejects(() => updateRole(editor, stronger, { label: LABEL, capabilities: ["amounts.read"] }), status(403));
  await assert.rejects(() => deleteRole(editor, stronger), status(403));
  await updateRole(actorOf("yamada"), "legal", { label: LABEL, capabilities: [] });
  await assert.rejects(() => resetRole(editor, "legal"), status(403));
});

test("期限のある自分の権限は、ロールにも、より長い個別の付与にもできない", async () => {
  const keeper = await role(...ADMINISTRATION);
  await assign("sato", keeper);
  await setUserGrants(actorOf("yamada"), actorOf("sato").id, [give("export.run", day(3))]);
  const sato = await stored("sato");
  assert.equal(sato.capabilities.has("export.run"), true);
  await assert.rejects(() => createRole(sato, { label: LABEL, capabilities: ["export.run"] }), /その期限より長く/);
  await assert.rejects(() => updateRole(sato, keeper, { label: LABEL, capabilities: [...ADMINISTRATION, "export.run"] }), status(403));
  const exporter = await role("export.run");
  await assert.rejects(() => setUserRoles(sato, sato.id, [keeper, exporter]), status(403));
  await assert.rejects(() => setUserGrants(sato, sato.id, [give("export.run")]), status(403));
  await assert.rejects(() => setUserGrants(sato, sato.id, [give("export.run", day(4))]), status(403));
  await setUserGrants(sato, actorOf("tanaka").id, [give("export.run", day(3))]);
  assert.deepEqual(await grants("tanaka"), [give("export.run", day(3))]);
});

test("ロールの変更で、自分の管理権限と、権限を管理できる最後の利用者は失われない", async () => {
  const admin = actorOf("yamada");
  const before = await contentOf("admin");
  assert.ok(before);
  for (const lost of ADMINISTRATION) {
    const capabilities = before.capabilities.filter((id) => id !== lost);
    await assert.rejects(() => updateRole(admin, "admin", { label: before.label, capabilities }), status(400));
  }
  assert.deepEqual(await contentOf("admin"), before);

  const everything = CAPABILITIES.map((item) => item.id);
  const editor = await assign("sato", await role(...everything.filter((id) => id !== "users.manage")));
  await sql("insert into user_capabilities (user_id, capability_id, expires_at) values ($1, 'users.manage', '2099-01-01T00:00:00.000Z')", [editor.id]);
  await assert.rejects(async () => updateRole(await stored("sato"), "admin", { label: LABEL, capabilities: [] }), status(400));
  assert.deepEqual(await contentOf("admin"), before);
});

test("個別の付与は期限の日の終わりまで働き、過ぎると有効な権限に出ない", async () => {
  const admin = actorOf("yamada");
  const id = actorOf("tanaka").id;
  await assert.rejects(() => setUserGrants(admin, id, [give("amounts.read", day(-1))]), status(400));
  await setUserGrants(admin, id, [give("amounts.read", day(0)), give("export.run")]);
  assert.deepEqual(await grants("tanaka"), [give("amounts.read", day(0)), give("export.run")]);
  assert.equal((await stored("tanaka")).capabilities.has("amounts.read"), true);
  const rows = await sql<{ expires_at: string }>("select expires_at from user_capabilities where expires_at is not null");
  assert.equal(rows[0].expires_at, new Date(`${day(0)}T23:59:59.999+09:00`).toISOString());

  await setUserGrants(admin, id, [give("amounts.read", day(5))]);
  assert.deepEqual(await lastAudit(), {
    entity_type: "user",
    action: "capabilities",
    payload: { added: [give("amounts.read", day(5))], removed: [give("amounts.read", day(0)), give("export.run")] },
  });
  await sql("update user_capabilities set expires_at = '2020-01-01T00:00:00.000Z'");
  assert.deepEqual(await grants("tanaka"), []);
  const { permissions } = await userPermissions(admin, id);
  assert.equal(permissions.some((item) => item.capability === "amounts.read"), false);
  await setUserGrants(admin, id, [give("amounts.read")]);
  assert.deepEqual(await grants("tanaka"), [give("amounts.read")]);
});

test("個別の付与は自分の権限の範囲に限り、自分より強い利用者には行えない", async () => {
  const helper = await assign("sato", await role("users.roles.assign", "amounts.read"));
  await setUserGrants(helper, actorOf("tanaka").id, [give("amounts.read")]);
  await assert.rejects(() => setUserGrants(helper, actorOf("tanaka").id, [give("export.run")]), status(403));
  await assert.rejects(() => setUserGrants(helper, helper.id, [give("users.manage")]), status(403));
  await assert.rejects(() => setUserGrants(helper, actorOf("yamada").id, []), status(403));
  await assert.rejects(() => setUserGrants(helper, "missing", []), status(404));
});

test("個別の付与を外す変更でも、自分の管理権限は失われない", async () => {
  const editor = await assign("sato", await role("users.roles.assign", "users.manage"));
  await setUserGrants(actorOf("yamada"), editor.id, [give("roles.manage")]);
  await assert.rejects(async () => setUserGrants(await stored("sato"), editor.id, []), status(400));
  assert.deepEqual(await grants("sato"), [give("roles.manage")]);
});

test("有効な権限は由来と一緒に示し、判定に使う権限と一致する", async () => {
  const id = await role("amounts.read", "export.run");
  await assign("tanaka", "ospo", id);
  await setUserGrants(actorOf("yamada"), actorOf("tanaka").id, [give("export.run", day(2)), give("archive.manage")]);
  const tanaka = await stored("tanaka");
  const { permissions } = await userPermissions(tanaka, tanaka.id);
  assert.deepEqual(new Set(permissions.map((item) => item.capability)), await effectiveCapabilities({ query: sql }, tanaka.id));
  const origin = (capability: Capability) => permissions.find((item) => item.capability === capability);
  const ospo = loadRolesFile().roles.find((item) => item.id === "ospo")?.label;
  assert.deepEqual(origin("export.run"), { capability: "export.run", baseline: false, roles: [ospo, LABEL], grant: give("export.run", day(2)) });
  assert.deepEqual(origin("archive.manage"), { capability: "archive.manage", baseline: false, roles: [], grant: give("archive.manage") });
  assert.deepEqual(origin("events.read"), { capability: "events.read", baseline: true, roles: [], grant: null });

  await assert.rejects(() => userPermissions(tanaka, actorOf("sato").id), status(403));
  await sql("update users set active = false where id = $1", [tanaka.id]);
  assert.deepEqual((await userPermissions(actorOf("yamada"), tanaka.id)).permissions, []);
});

test("ロールの編集と付与には、それぞれの権限が要る", async () => {
  const id = await role();
  const assigner = await assign("sato", await role("users.roles.assign"));
  const editor = await assign("suzuki", await role("roles.manage"));
  for (const attempt of [
    () => createRole(assigner, { label: LABEL, capabilities: [] }),
    () => updateRole(assigner, id, { label: { ja: "別", en: "Other" }, capabilities: [] }),
    () => resetRole(assigner, "developer"),
    () => deleteRole(assigner, id),
    () => setUserGrants(editor, actorOf("tanaka").id, []),
    () => listManagedUsers(editor),
  ]) {
    await assert.rejects(attempt, status(403), String(attempt));
  }
  assert.equal((await listManagedUsers(assigner)).length, 5);
  assert.equal(opensSettings(assigner.capabilities), true);
  assert.equal(opensSettings(editor.capabilities), true);
  assert.equal(opensSettings((await stored("tanaka")).capabilities), false);
});

test("切り替え中とプレビューでは、アカウント・ロール・個別の権限を変えられない", async () => {
  const id = await role();
  const target = actorOf("tanaka").id;
  const attempts = (actor: Actor) => [
    () => createManagedUser(actor, { name: "x", email: "x@example.com", roles: ["developer"], password: "password1" }),
    () => updateManagedUser(actor, target, { password: "password1" }),
    () => changeOwnPassword(actor, { currentPassword: "demo", newPassword: "password1", confirmPassword: "password1" }),
    () => setUserRoles(actor, target, ["developer", "legal"]),
    () => setUserGrants(actor, target, [give("amounts.read")]),
    () => createRole(actor, { label: LABEL, capabilities: [] }),
    () => updateRole(actor, id, { label: LABEL, capabilities: ["amounts.read"] }),
    () => resetRole(actor, "legal"),
    () => deleteRole(actor, id),
  ];
  for (const attempt of attempts(actorOf("yamada", { realUserId: actorOf("sato").id }))) {
    await assert.rejects(attempt, status(403), String(attempt));
  }
  for (const attempt of attempts(actorOf("yamada", { stage: "preview" }))) {
    await assert.rejects(attempt, preview, String(attempt));
  }
});

test("入力は、名前・権限・期限の形を確かめてから使う", () => {
  assert.deepEqual(parseRole({ label: { ja: " 監査 ", en: "Auditor" }, capabilities: ["export.run", "export.run"] }), {
    label: LABEL,
    capabilities: ["export.run"],
  });
  for (const raw of [
    null,
    { label: LABEL },
    { label: { ja: "監査" }, capabilities: [] },
    { label: { ja: "監査", en: " " }, capabilities: [] },
    { label: { ja: "監査", en: "x".repeat(61) }, capabilities: [] },
    { label: { ja: '{"a":1}', en: "Auditor" }, capabilities: [] },
    { label: LABEL, capabilities: ["export.unknown"] },
  ]) {
    assert.throws(() => parseRole(raw), status(400), JSON.stringify(raw));
  }
  assert.deepEqual(parseGrants({ grants: [{ capability: "export.run" }] }), [give("export.run")]);
  for (const grant of [null, { capability: "x" }, { capability: "export.run", expiresOn: "2027-02-30" }, { capability: "export.run", expiresOn: "soon" }, { capability: "export.run", expiresOn: 5 }]) {
    assert.throws(() => parseGrants({ grants: [grant] }), status(400), JSON.stringify(grant));
  }
  assert.throws(() => parseGrants({}), status(400));
  assert.throws(() => parseGrants({ grants: [give("export.run"), give("export.run", "2099-01-01")] }), status(400));
});
