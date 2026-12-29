// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, test } from "node:test";
import { parse, stringify } from "yaml";
import defaultRoles from "../src/generated/default-roles.json";
import { recipientsFor } from "../src/plugins/notifier/smtp";
import { saveNotification } from "../src/plugins/notifier/store";
import type { NotifyEvent } from "../src/plugins/types";
import { createManagedUser, updateManagedUser } from "../src/server/accounts";
import { createApplication, getApplication, listInbox, transitionApplication } from "../src/server/applications";
import { can } from "../src/server/authorize";
import { loadAllWorkflows, loadRolesFile, parseRoles, parseWorkflow } from "../src/server/config";
import { sql, withTransaction } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { archiveEvent, getEvent, listEvents, publishEvent, recommendEvent } from "../src/server/events";
import { listInsightAlerts } from "../src/server/insight";
import { listNotices } from "../src/server/notices";
import { applyQualification, getProject, listProjects, registerProject, submitContributionNote } from "../src/server/prereview";
import { effectiveCapabilities, loadRoles, syncRoles, writeUserRoles } from "../src/server/roles";
import { actAs, actorFromSession, createSession } from "../src/server/session";
import { convertTicket, createTicket, listTickets } from "../src/server/tickets";
import type { Actor } from "../src/server/types";
import { actorFromRow, defaultManagerId, findUserById, setUserRoles } from "../src/server/users";
import { actorAllows, selfApproval } from "../src/server/workflow";
import { BUILTIN_ROLES, CAPABILITIES, type Capability } from "../src/shared/capabilities";
import { actorOf, fiscalYearNow, resetDb } from "./helpers";

type RawRoles = { baseline: string[]; roles: { id: string; label: { ja: string; en: string }; capabilities: string[] }[] };

function rawRoles(): RawRoles {
  return parse(readFileSync("config/roles.yaml", "utf8")) as RawRoles;
}

test("カタログの権限は重複せず、日本語と英語の名前がある", () => {
  assert.equal(new Set(CAPABILITIES.map((item) => item.id)).size, CAPABILITIES.length);
  assert.equal(CAPABILITIES.every((item) => item.label.ja.trim() !== "" && item.label.en.trim() !== ""), true);
});

test("管理者は全権限を明示的に持ち、静的デモの既定値は roles.yaml と一致する", () => {
  const defaults = loadRolesFile();
  const admin = defaults.roles.find((role) => role.id === "admin");
  assert.deepEqual([...(admin?.capabilities ?? [])].sort(), CAPABILITIES.map((item) => item.id).sort());
  assert.deepEqual(defaultRoles, defaults);
});

test("roles.yaml の未知・重複の権限、足りない標準ロール、空の表示名はエラーになる", () => {
  const broken: ((raw: RawRoles) => void)[] = [
    (raw) => raw.baseline.push("application.unknown"),
    (raw) => raw.baseline.push(raw.baseline[0]),
    (raw) => raw.roles[1].capabilities.push("*"),
    (raw) => raw.roles[1].capabilities.push(raw.roles[1].capabilities[0]),
    (raw) => (raw.roles[0].label.en = " "),
    (raw) => raw.roles.push({ ...raw.roles[0] }),
    (raw) => delete (raw as Partial<RawRoles>).baseline,
    ...BUILTIN_ROLES.map((id) => (raw: RawRoles) => (raw.roles = raw.roles.filter((role) => role.id !== id))),
  ];
  assert.doesNotThrow(() => parseRoles(rawRoles()));
  for (const change of broken) {
    const raw = rawRoles();
    change(raw);
    assert.throws(() => parseRoles(raw), String(change));
  }
});

beforeEach(async () => {
  await resetDb();
});

const forbidden = (error: unknown) => error instanceof AppError && error.status === 403;
const invalid = (error: unknown) => error instanceof AppError && error.status === 400;

async function stored(key: Parameters<typeof actorOf>[0]): Promise<Actor> {
  const row = await findUserById(actorOf(key).id);
  assert.ok(row);
  return actorFromRow(row, { authMode: "dev" });
}

async function assign(key: Parameters<typeof actorOf>[0], roles: string[]): Promise<Actor> {
  await withTransaction((tx) => writeUserRoles(tx, { userId: actorOf(key).id, roles, assignedBy: null }));
  return stored(key);
}

async function customRole(id: string, capabilities: Capability[]): Promise<void> {
  await sql("insert into roles (id, label_ja, label_en, customized) values ($1, $1, $1, 1)", [id]);
  for (const capability of capabilities) {
    await sql("insert into role_capabilities (role_id, capability_id) values ($1, $2)", [id, capability]);
  }
}

async function grant(key: Parameters<typeof actorOf>[0], capability: Capability, expiresAt: string | null = null): Promise<void> {
  await sql("insert into user_capabilities (user_id, capability_id, expires_at) values ($1, $2, $3)", [actorOf(key).id, capability, expiresAt]);
}

async function submitted(actor: Actor): Promise<string> {
  const { id } = await createApplication({
    actor,
    type: "publication",
    fiscalYear: await fiscalYearNow(),
    submit: true,
    data: {
      title: "権限の確認",
      projectName: "cap-check",
      repositoryUrl: "https://example.com/cap-check",
      license: "Apache-2.0",
      description: "権限の確認に使う申請です。",
      purpose: "公開の確認",
      thirdPartyCode: "none",
      confidentialClear: true,
    },
  });
  return id;
}

test("権限の判定はロールと個別の付与の合計で決まり、未知の権限・期限切れ・無効な利用者には与えない", async () => {
  assert.equal(can(await stored("tanaka"), "amounts.read"), false);
  assert.equal(can(await stored("tanaka"), "application.unknown" as Capability), false);
  await grant("tanaka", "amounts.read", "2099-01-01T00:00:00.000Z");
  await grant("tanaka", "export.run", "2020-01-01T00:00:00.000Z");
  const tanaka = await stored("tanaka");
  assert.equal(can(tanaka, "amounts.read"), true);
  assert.equal(can(tanaka, "export.run"), false);
  assert.equal(can(await assign("tanaka", ["manager", "legal"]), "application.approve.legal"), true);
  await sql("update users set active = false where id = $1", [tanaka.id]);
  assert.equal((await effectiveCapabilities({ query: sql }, tanaka.id)).size, 0);
});

test("ロールの書き込みは旧い表にも標準のロールを残す", async () => {
  await customRole("auditor", ["application.read.all"]);
  const mixed = await assign("tanaka", ["ospo", "auditor"]);
  assert.deepEqual(mixed.roles, ["ospo", "auditor"]);
  assert.equal(mixed.role, "ospo");
  assert.deepEqual(await sql("select role from user_roles where user_id = $1", [mixed.id]), [{ role: "ospo" }]);
  const only = await assign("tanaka", ["auditor"]);
  assert.equal(only.role, "developer");
  assert.equal(can(only, "application.read.all"), true);
  assert.equal(can(only, "application.approve.ospo"), false);
});

test("起動時の同期は繰り返しても変わらず、変更したロールは上書きしない", async () => {
  const dump = async () =>
    JSON.stringify([
      await sql("select * from capabilities order by id"),
      await sql("select * from roles order by id"),
      await sql("select * from role_capabilities order by role_id, capability_id"),
      await sql("select * from user_role_assignments order by user_id, role_id"),
    ]);
  const before = await dump();
  await syncRoles();
  assert.equal(await dump(), before);

  const held = async (role: string) =>
    (await sql<{ capability_id: string }>("select capability_id from role_capabilities where role_id = $1", [role])).map((row) => row.capability_id);
  await sql("delete from role_capabilities where capability_id in ('export.run', 'application.approve.legal')");
  await sql("insert into role_capabilities (role_id, capability_id) values ('ospo', 'archive.manage'), ('legal', 'archive.manage')");
  await sql("update roles set customized = 1, label_ja = '推進室' where id = 'ospo'");
  await sql("delete from role_capabilities where capability_id = 'events.manage'");
  await sql("delete from capabilities where id = 'events.manage'");
  await sql("insert into capabilities (id, label_ja, label_en) values ('gone.read', 'x', 'x')");
  await sql("insert into role_capabilities (role_id, capability_id) values ('ospo', 'gone.read')");
  await sql("insert into user_capabilities (user_id, capability_id) values ($1, 'gone.read')", [actorOf("tanaka").id]);
  await syncRoles();

  assert.deepEqual((await held("legal")).sort(), ["application.approve.legal", "application.read.all"]);
  const ospo = await held("ospo");
  assert.equal(ospo.includes("export.run"), false);
  assert.equal(ospo.includes("archive.manage"), true);
  assert.equal(ospo.includes("events.manage"), true);
  assert.equal(ospo.includes("gone.read"), false);
  assert.deepEqual(await sql("select label_ja from roles where id = 'ospo'"), [{ label_ja: "推進室" }]);
  assert.deepEqual(await sql("select capability_id from user_capabilities"), []);
  assert.deepEqual(await sql("select id from capabilities where id = 'gone.read'"), []);
});

async function syncWithRoles(roles: { id: string; capabilities: Capability[] }[]): Promise<void> {
  const root = process.cwd();
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-roles-"));
  cpSync("config", path.join(dir, "config"), { recursive: true });
  const raw = rawRoles();
  raw.roles.push(...roles.map((role) => ({ ...role, label: { ja: role.id, en: role.id } })));
  writeFileSync(path.join(dir, "config", "roles.yaml"), stringify(raw));
  process.chdir(dir);
  try {
    await syncRoles();
  } finally {
    process.chdir(root);
  }
}

test("roles.yaml から消したロールは、次の同期で権限を失う。画面で変えたロールは失わない", async () => {
  await syncWithRoles([{ id: "exporter", capabilities: ["export.run"] }, { id: "edited", capabilities: ["amounts.read"] }]);
  await customRole("local", ["archive.manage"]);
  await sql("update roles set customized = 1 where id = 'edited'");
  assert.equal(can(await assign("tanaka", ["exporter", "edited", "local"]), "export.run"), true);
  await syncRoles();
  const tanaka = await stored("tanaka");
  assert.equal(can(tanaka, "export.run"), false);
  assert.equal(can(tanaka, "amounts.read"), true);
  assert.equal(can(tanaka, "archive.manage"), true);
  await syncWithRoles([{ id: "exporter", capabilities: ["export.run"] }]);
  assert.equal(can(await stored("tanaka"), "export.run"), true);
});

test("roles.yaml の変更で権限を管理できる利用者がいなくなるなら、同期は何も変えずに止まる", async () => {
  const keeper = { id: "keeper", capabilities: ["users.manage", "users.roles.assign", "roles.manage"] as Capability[] };
  await syncWithRoles([keeper]);
  await assign("yamada", ["keeper"]);
  await assert.rejects(() => syncRoles(), (error: unknown) => error instanceof AppError && error.code === "roles");
  assert.equal(can(await stored("yamada"), "roles.manage"), true);
  await assign("sato", ["admin"]);
  await syncRoles();
  assert.equal(can(await stored("yamada"), "roles.manage"), false);
});

const STAGES: Record<string, string[]> = {
  draft: ["applicant", "admin"],
  returned: ["applicant", "admin"],
  approved: ["applicant", "admin"],
  manager_review: ["manager", "admin"],
  manager_consent: ["manager", "admin"],
  ospo_review: ["ospo", "admin"],
  legal_review: ["legal", "admin"],
};

test("6つのワークフローの全段階で、許す人と拒む人が決まっている。ロール名の旧い定義でも同じ", () => {
  const people: Record<string, Actor> = {
    applicant: actorOf("tanaka"),
    otherApplicant: { ...actorOf("tanaka"), id: "99999999-9999-4999-8999-999999999991" },
    manager: actorOf("suzuki"),
    otherManager: { ...actorOf("suzuki"), id: "99999999-9999-4999-8999-999999999992" },
    ospo: actorOf("sato"),
    legal: actorOf("takahashi"),
    admin: actorOf("yamada"),
  };
  const ref = { applicantId: people.applicant.id, managerId: people.manager.id };
  const workflows = loadAllWorkflows();
  assert.equal(workflows.length, 6);
  for (const workflow of workflows) {
    const legacy = parseWorkflow({
      ...workflow,
      transitions: workflow.transitions.map((item) => ({ ...item, anyOf: undefined, roles: STAGES[item.from] })),
    });
    for (const [name, file] of [["current", workflow], ["legacy", legacy]] as const) {
      for (const transition of file.transitions) {
        const allowed = Object.keys(people).filter((key) => actorAllows(people[key], ref, transition));
        const at = `${workflow.id} ${name} ${transition.from} ${transition.action}`;
        assert.deepEqual(allowed, STAGES[transition.from], at);
      }
    }
  }
});

test("ワークフローの権限は1つの書き方だけを受け付け、未知の値を拒む", () => {
  const read = (rule: object) =>
    parseWorkflow({
      id: "x",
      applicationType: "publication",
      form: "publication.json",
      transitions: [{ from: "ospo_review", action: "approve", to: "completed", guard: "always", ...rule }],
    }).transitions[0].anyOf;
  assert.deepEqual(read({ capabilities: ["application.approve.ospo"] }), [{ capability: "application.approve.ospo" }]);
  assert.deepEqual(read({ anyOf: [{ capability: "application.submit", relation: "applicant" }] }), [
    { capability: "application.submit", relation: "applicant" },
  ]);
  for (const rule of [
    {},
    { capabilities: [] },
    { capabilities: ["application.unknown"] },
    { anyOf: [{ capability: "application.submit", relation: "friend" }] },
    { roles: ["owner"] },
    { roles: ["ospo"], capabilities: ["application.approve.ospo"] },
  ]) {
    assert.throws(() => read(rule), JSON.stringify(rule));
  }
});

test("旧い定義の管理者は、その段階のロールが並ぶときだけ段階の権限になる", async () => {
  const read = (applicationType: string, from: string, roles: string[]) =>
    parseWorkflow({ id: "x", applicationType, form: "x.json", transitions: [{ from, action: "approve", to: "completed", guard: "always", roles }] })
      .transitions[0];
  const ref = { applicantId: actorOf("tanaka").id, managerId: actorOf("suzuki").id };
  const allowed = (type: string, from: string, roles: string[]) =>
    (["tanaka", "suzuki", "sato", "takahashi", "yamada"] as const).filter((key) => actorAllows(actorOf(key), ref, read(type, from, roles)));
  assert.deepEqual(allowed("publication", "ospo_review", ["admin"]), ["yamada"]);
  assert.deepEqual(allowed("publication", "ospo_review", ["legal", "admin"]), ["takahashi", "yamada"]);
  assert.deepEqual(allowed("publication", "ospo_review", ["admin", "ospo"]), ["sato", "yamada"]);
  assert.deepEqual(allowed("publication", "legal_review", ["admin"]), ["yamada"]);
  assert.deepEqual(allowed("publication", "legal_review", ["ospo", "admin"]), ["sato", "yamada"]);
  assert.deepEqual(allowed("publication", "legal_review", ["legal", "admin"]), ["takahashi", "yamada"]);
  assert.deepEqual(allowed("qualification", "ospo_review", ["admin"]), ["yamada"]);
});

test("進行中の申請が持つ旧い定義はそのまま残り、判断できる", async () => {
  const id = await submitted(actorOf("tanaka"));
  const rows = await sql<{ workflow_snapshot: { transitions: { from: string }[] } }>("select workflow_snapshot from applications where id = $1", [id]);
  const current = rows[0].workflow_snapshot;
  const old = {
    ...current,
    version: 1,
    transitions: current.transitions.map((item) => ({ ...item, anyOf: undefined, roles: STAGES[item.from] })),
  };
  await sql("update applications set workflow_snapshot = $2 where id = $1", [id, JSON.stringify(old)]);
  const detail = await getApplication(actorOf("suzuki"), id);
  assert.equal(detail.actions.some((item) => item.action === "approve"), true);
  const step = { applicationId: id, action: "approve" as const, lockVersion: detail.lockVersion };
  await assert.rejects(() => transitionApplication({ ...step, actor: actorOf("sato") }), forbidden);
  const done = await transitionApplication({ ...step, actor: actorOf("suzuki") });
  assert.equal(done.status, "ospo_review");
  const after = await sql<{ workflow_snapshot: unknown }>("select workflow_snapshot from applications where id = $1", [id]);
  assert.deepEqual(after[0].workflow_snapshot, JSON.parse(JSON.stringify(old)));
});

test("自分の申請は、権限があっても自分では承認できない", () => {
  const ref = { applicantId: actorOf("yamada").id, managerId: actorOf("suzuki").id };
  assert.equal(selfApproval(actorOf("yamada"), ref, "approve", false), "block");
  assert.equal(selfApproval(actorOf("sato"), ref, "approve", false), "ok");
});

test("通知は権限の仕事をする人だけに届き、管理者には届かない", async () => {
  await grant("tanaka", "application.approve.ospo", "2099-01-01T00:00:00.000Z");
  await grant("suzuki", "application.approve.ospo", "2020-01-01T00:00:00.000Z");
  const event: NotifyEvent = { capability: "application.approve.ospo", title: "OSPO審査のお願い", body: "本文" };
  await saveNotification(event);
  const mailed = (await recipientsFor(event)).map((person) => person.email).sort();
  assert.deepEqual(mailed, ["sato@example.com", "tanaka@example.com"]);
  for (const [key, expected] of [["sato", 1], ["tanaka", 1], ["suzuki", 0], ["takahashi", 0], ["yamada", 0]] as const) {
    assert.equal((await listNotices(actorOf(key))).length, expected, key);
  }
  await sql("update users set active = false where id = $1", [actorOf("sato").id]);
  assert.deepEqual((await recipientsFor(event)).map((person) => person.email), ["tanaka@example.com"]);
});

test("ロールあてに保存した旧い通知は、そのロールの人に見える", async () => {
  await sql("insert into notifications (id, role, title, body) values ('old', 'ospo', '旧い通知', '本文')");
  assert.equal((await listNotices(actorOf("sato"))).length, 1);
  assert.equal((await listNotices(actorOf("yamada"))).length, 0);
});

test("既定の上長には、上長の仕事をする人だけを選ぶ", async () => {
  assert.equal(await defaultManagerId(actorOf("tanaka").id), actorOf("suzuki").id);
  await assign("suzuki", ["developer"]);
  await assert.rejects(() => defaultManagerId(actorOf("tanaka").id), (error: unknown) => error instanceof AppError && error.code === "manager_missing");
  await assign("takahashi", ["manager"]);
  assert.equal(await defaultManagerId(actorOf("tanaka").id), actorOf("takahashi").id);
});

test("上長が決まっていない申請者には、自分以外の上長を先に選ぶ", async () => {
  await assign("takahashi", ["manager"]);
  await sql("update users set manager_id = null");
  const managerOf = async (key: "suzuki" | "takahashi") => {
    const actor = await stored(key);
    const { id } = await createApplication({ actor, type: "publication", fiscalYear: await fiscalYearNow(), submit: false, data: {} });
    const qualification = await applyQualification({ actor });
    const rows = await sql<{ manager_id: string }>("select manager_id from qualifications where id = $1", [qualification.id]);
    const ticket = await createTicket({ actor, title: "資格の相談", body: "本文" });
    const draft = await convertTicket({ actor: await stored("sato"), ticketId: ticket.id, targetWorkflow: "contributor_qualification" });
    const drafted = await sql<{ manager_id: string }>("select manager_id from qualifications where id = $1", [draft.draftId]);
    return [(await getApplication(actor, id)).manager.id, rows[0].manager_id, drafted[0].manager_id];
  };
  const [suzuki, takahashi] = [actorOf("suzuki").id, actorOf("takahashi").id];
  assert.deepEqual(await managerOf("takahashi"), [suzuki, suzuki, suzuki]);
  assert.deepEqual(await managerOf("suzuki"), [takahashi, takahashi, takahashi]);
  await assign("takahashi", ["developer"]);
  assert.deepEqual(await managerOf("suzuki"), [suzuki, suzuki, suzuki]);
});

test("自分が持たない権限は付与できず、自分より強い利用者は変更できない", async () => {
  await customRole("helpdesk", ["users.manage", "users.roles.assign"]);
  const helper = await assign("sato", ["helpdesk"]);
  assert.deepEqual(await setUserRoles(helper, actorOf("tanaka").id, ["developer", "helpdesk"]), ["developer", "helpdesk"]);
  await assert.rejects(() => setUserRoles(helper, actorOf("tanaka").id, ["manager"]), forbidden);
  await assert.rejects(() => setUserRoles(helper, helper.id, ["helpdesk", "admin"]), forbidden);
  await assert.rejects(
    () => createManagedUser(helper, { name: "強い人", email: "strong@example.com", roles: ["admin"], password: "password1" }),
    forbidden,
  );
  assert.deepEqual(await sql("select id from users where email = 'strong@example.com'"), []);

  await assert.rejects(() => setUserRoles(helper, actorOf("yamada").id, ["developer"]), forbidden);
  await assert.rejects(() => updateManagedUser(helper, actorOf("yamada").id, { password: "password1" }), forbidden);
  await assert.rejects(() => updateManagedUser(helper, actorOf("yamada").id, { active: false }), forbidden);
  await sql("update users set active = false where id = $1", [actorOf("suzuki").id]);
  await assert.rejects(() => updateManagedUser(helper, actorOf("suzuki").id, { active: true }), forbidden);
  await grant("tanaka", "amounts.read");
  await assert.rejects(() => updateManagedUser(helper, actorOf("tanaka").id, { department: "x" }), forbidden);
});

test("アカウントの管理とロールの変更は別の権限で決まる", async () => {
  await customRole("accounts", ["users.manage"]);
  const clerk = await assign("sato", ["accounts"]);
  const saved = await updateManagedUser(clerk, actorOf("tanaka").id, { department: "総務部", roles: ["developer"] });
  assert.equal(saved.department, "総務部");
  await customRole("reader", []);
  await assert.rejects(() => updateManagedUser(clerk, actorOf("tanaka").id, { roles: ["developer", "reader"] }), forbidden);
  await assert.rejects(() => setUserRoles(clerk, actorOf("tanaka").id, ["reader"]), forbidden);
  await assert.rejects(() => setUserRoles(actorOf("yamada"), actorOf("tanaka").id, ["missing"]), invalid);
});

test("自分の管理権限は外せず、権限を管理できる利用者は必ず残る", async () => {
  const admin = await stored("yamada");
  await assign("sato", ["admin"]);
  await assert.rejects(() => setUserRoles(admin, admin.id, ["developer"]), invalid);
  assert.deepEqual(await loadRoles({ query: sql }, admin.id), ["admin"]);

  await assign("yamada", ["developer"]);
  await customRole("assigner", ["users.manage", "users.roles.assign", ...CAPABILITIES.map((item) => item.id).filter((id) => !id.startsWith("users.") && id !== "roles.manage")]);
  await customRole("definer", ["roles.manage"]);
  await grant("tanaka", "roles.manage", "2099-01-01T00:00:00.000Z");
  const temporary = await assign("tanaka", ["assigner"]);
  await assert.rejects(() => updateManagedUser(temporary, actorOf("sato").id, { active: false }), invalid);
  await assert.rejects(() => setUserRoles(temporary, actorOf("sato").id, ["developer"]), invalid);
  assert.deepEqual((await stored("sato")).roles, ["admin"]);
  await assign("tanaka", ["assigner", "definer"]);
  await sql("delete from user_capabilities");
  assert.deepEqual(await setUserRoles(await stored("tanaka"), actorOf("sato").id, ["developer"]), ["developer"]);
});

test("切り替え中は切り替え先の権限だけが働き、権限の変更はできない", async () => {
  const session = await createSession(actorOf("yamada").id);
  const admin = await actorFromSession(session);
  assert.ok(admin);
  await assign("sato", ["ospo", "admin"]);
  await actAs(admin, actorOf("sato").id, session);
  const strong = await actorFromSession(session);
  assert.ok(strong && can(strong, "users.roles.assign"));
  await assert.rejects(() => setUserRoles(strong, actorOf("tanaka").id, ["developer", "legal"]), forbidden);
  await assert.rejects(() => updateManagedUser(strong, actorOf("tanaka").id, { roles: ["legal"] }), forbidden);
  await actAs(strong, actorOf("tanaka").id, session);
  const weak = await actorFromSession(session);
  assert.ok(weak);
  assert.equal(can(weak, "users.manage"), false);
  assert.equal(weak.canSwitchDemo, true);
  await actAs(weak, actorOf("yamada").id, session);
  assert.deepEqual(await setUserRoles((await actorFromSession(session))!, actorOf("tanaka").id, ["developer", "legal"]), ["developer", "legal"]);
});

test("利用者の切り替えには専用の権限が要り、OIDC では使えない", async () => {
  const session = await createSession(actorOf("sato").id);
  const before = await actorFromSession(session);
  assert.ok(before);
  assert.equal(before.canSwitchDemo, false);
  await assert.rejects(() => actAs(before, actorOf("tanaka").id, session), forbidden);
  await grant("sato", "demo.impersonate");
  const after = await actorFromSession(session);
  assert.ok(after);
  assert.equal(after.canSwitchDemo, true);
  await assert.rejects(() => actAs({ ...after, authMode: "oidc" }, actorOf("tanaka").id, session), forbidden);
  await actAs(after, actorOf("tanaka").id, session);
  assert.equal((await actorFromSession(session))?.id, actorOf("tanaka").id);

  const root = process.cwd();
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-oidc-"));
  cpSync("config", path.join(dir, "config"), { recursive: true });
  writeFileSync(path.join(dir, "config", "auth.yaml"), "provider: oidc\n");
  process.chdir(dir);
  try {
    const signedIn = await actorFromSession(session);
    assert.equal(signedIn?.id, actorOf("sato").id);
    assert.equal(signedIn?.canSwitchDemo, false);
  } finally {
    process.chdir(root);
  }
});

test("法務はすべての申請を見られるが、ほかの管理の権限は増えない", async () => {
  const legal = await stored("takahashi");
  const id = await submitted(actorOf("tanaka"));
  assert.equal((await getApplication(legal, id)).id, id);
  await assert.rejects(() => getApplication({ ...actorOf("suzuki"), id: actorOf("sato").id }, id), forbidden);
  const extra = [...legal.capabilities].filter((item) => !loadRolesFile().baseline.includes(item)).sort();
  assert.deepEqual(extra, ["application.approve.legal", "application.read.all"]);
});

test("受信箱は、自分の下書き、担当する段階、担当外も含む権限で分かれる", async () => {
  const id = await submitted(actorOf("tanaka"));
  const ids = async (actor: Actor) => (await listInbox(actor)).map((item) => item.id);
  assert.deepEqual(await ids(actorOf("suzuki")), [id]);
  const other = await assign("takahashi", ["manager"]);
  assert.deepEqual(await ids(other), []);
  await grant("takahashi", "application.approve.manager.any");
  assert.deepEqual(await ids(await stored("takahashi")), [id]);
  assert.deepEqual(await ids(actorOf("sato")), []);
  await sql("update applications set status = 'ospo_review' where id = $1", [id]);
  assert.deepEqual(await ids(actorOf("sato")), [id]);
  assert.deepEqual(await ids(actorOf("suzuki")), []);
  await sql("update applications set status = 'legal_review' where id = $1", [id]);
  assert.deepEqual(await ids(actorOf("takahashi")), [id]);
  assert.deepEqual(await ids(actorOf("sato")), []);
  await sql("update applications set status = 'returned', applicant_id = $2 where id = $1", [id, actorOf("sato").id]);
  assert.deepEqual(await ids(actorOf("sato")), [id]);
});

test("段階の判断だけを持つ人は、判断できる間の申請を開いて判断できる", async () => {
  const id = await submitted(actorOf("tanaka"));
  await customRole("reviewer", []);
  await assign("takahashi", ["reviewer"]);
  const open = async (status: string, capability: Capability) => {
    await sql("update applications set status = $2 where id = $1", [id, status]);
    await sql("delete from role_capabilities where role_id = 'reviewer'");
    await sql("insert into role_capabilities (role_id, capability_id) values ('reviewer', $1)", [capability]);
    return getApplication(await stored("takahashi"), id);
  };
  const stages: [string, Capability][] = [
    ["manager_review", "application.approve.manager.any"],
    ["ospo_review", "application.approve.ospo"],
    ["legal_review", "application.approve.legal"],
  ];
  for (const [status, capability] of stages) {
    const detail = await open(status, capability);
    assert.equal(detail.actions.some((item) => item.action === "approve"), true, capability);
    for (const other of [...stages.map(([stage]) => stage), "draft", "completed"].filter((stage) => stage !== status)) {
      await assert.rejects(() => open(other, capability), forbidden, `${capability} ${other}`);
    }
  }
  await assert.rejects(() => open("manager_review", "application.approve.manager"), forbidden);
  await assert.rejects(() => open("draft", "application.transition.on_behalf"), forbidden);
  await sql("update applications set manager_id = $2 where id = $1", [id, actorOf("takahashi").id]);
  assert.equal((await open("manager_review", "application.approve.manager")).id, id);
  const legal = await open("legal_review", "application.approve.legal");
  const done = await transitionApplication({ actor: await stored("takahashi"), applicationId: id, action: "approve", lockVersion: legal.lockVersion });
  assert.equal(done.status, "completed");
});

test("イベントの管理だけを持つ人は、候補を一覧と詳細で見て登録できる", async () => {
  const { id } = await recommendEvent({ actor: actorOf("tanaka"), title: "候補の会議", url: "https://example.com/conf" });
  assert.equal((await listEvents(await stored("takahashi"))).length, 0);
  await customRole("events", ["events.manage"]);
  const manager = await assign("takahashi", ["events"]);
  assert.deepEqual((await listEvents(manager)).map((item) => item.id), [id]);
  assert.equal((await getEvent(manager, id)).status, "candidate");
  await publishEvent({ actor: manager, eventId: id });
  await archiveEvent({ actor: manager, eventId: id });
  assert.equal((await getEvent(manager, id)).status, "archived");
});

test("指標の管理だけを持つ人は、警告が出たプロジェクトを開ける", async () => {
  const { id } = await registerProject({ actor: actorOf("tanaka"), name: "候補", repoUrl: "https://example.com/alerted" });
  await sql(
    "insert into project_insight_snapshots (id, project_id, payload, fetched_at, expires_at) values ('alert', $1, $2, now(), now())",
    [id, JSON.stringify({ repoUrl: "https://example.com/alerted", vulnerabilities: [], sources: [], warnings: [{ condition: "inactivity", message: "最終更新から 400 日たっています" }] })],
  );
  await customRole("metrics", ["insight.manage"]);
  const before = await stored("takahashi");
  await assert.rejects(() => getProject(before, id), (error: unknown) => error instanceof AppError && error.status === 404);
  const watcher = await assign("takahashi", ["metrics"]);
  assert.deepEqual((await listInsightAlerts()).map((item) => item.id), [id]);
  assert.equal((await getProject(watcher, id)).warnings.length, 1);
  assert.equal((await listProjects(watcher)).some((item) => item.id === id), true);
  await sql("update projects set status = 'excluded' where id = $1", [id]);
  await assert.rejects(() => getProject(watcher, id), (error: unknown) => error instanceof AppError && error.status === 404);
});

test("どのロールでも、自分の申請・候補・資格・届け出・問い合わせを作って見られる", async () => {
  for (const key of ["suzuki", "sato", "takahashi"] as const) {
    const actor = await stored(key);
    const { id } = await createApplication({ actor, type: "publication", fiscalYear: await fiscalYearNow(), submit: false, data: {} });
    assert.equal((await getApplication(actor, id)).canEdit, true, key);
    const ticket = await createTicket({ actor, title: "相談", body: "本文" });
    assert.equal((await listTickets(actor)).some((item) => item.id === ticket.id), true, key);
    assert.ok((await registerProject({ actor, name: key, repoUrl: `https://example.com/${key}` })).id);
    for (const attempt of [
      () => applyQualification({ actor }),
      () => submitContributionNote({ actor, projectId: "99999999-9999-4999-8999-999999999999", content: "届け出" }),
    ]) {
      await attempt().catch((error: unknown) => assert.equal(forbidden(error), false, key));
    }
  }
});

test("カタログのすべての権限は、どこかで判定に使われる", () => {
  const used = [...sources(), ...readdirSync("config/workflows").map((file) => path.join("config/workflows", file))]
    .filter((file) => file !== "src/shared/capabilities.ts" && !file.startsWith("src/demo/"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n")
    .replace(/`\$\{[\w.]*kind\}(\.[\w.]+)`/gi, '"blog$1" "library$1"');
  const unused = CAPABILITIES.filter(({ id }) => !used.includes(`"${id}"`) && !new RegExp(`[\\[ ]${id.replaceAll(".", "\\.")}[\\],\\s]`).test(used));
  assert.deepEqual(unused.map((item) => item.id), []);
});

function sources(): string[] {
  return ["app", "components", "src"].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => path.join(dir, file)),
  );
}

// Lines that name a role without deciding what a person may do.
const ROLE_NAMES_ALLOWED: Record<string, RegExp> = {
  "src/server/db.ts": /path\.join\("\/tmp", "ospo"/, // folder name
  "app/login/page.tsx": /const roleOrder = /, // order of the demo users on the screen
  "components/shell.tsx": /const ROLE_ORDER = /, // same
  "components/locale.tsx": /return m\.role/, // display name
  "src/shared/messages.ts": /return m\.role/, // display name
  "src/shared/capabilities.ts": /BUILTIN_ROLES = /, // ids of the builtin roles
  "src/shared/navigation.ts": /id: ("core" \||"admin", label)/, // id of a menu group
  "src/demo/content-store.ts": /const ospo = /, // author of the first articles
  "src/demo/seed.ts": /(DemoRole = |roles?: )/, // data of the demo users
  "src/server/mcp/tools-core.ts": /roles: ctx\.actor\.roles/, // tells the token owner their own roles
  "src/server/users.ts": /(role: "\w+" as const|'developer', ''|writeUserRoles\()/, // demo users, new accounts, allow-listed admins
  "src/server/demo-seed.ts": /('admin', ''|writeUserRoles\()/, // first administrator
  "src/server/accounts.ts": /'developer', \$4/, // placeholder until the roles are written
  "src/server/roles.ts": /(\["developer"\]|<> 'admin')/, // copy in the old tables, and who gets notifications
  "src/server/config.ts": /(LEGACY_ROLES = |legacyRequirement\(|if \(role === )/, // workflows from before the capabilities
};

test("ロール名で権限を決めるコードが無い", () => {
  const name = /["'`](developer|manager|ospo|legal|admin)["'`]|\b(hasRole|isStaff|isApprover|isApplicant)\b|actor\.roles?\b(?!\.map\()/;
  const found = sources().flatMap((file) =>
    readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => name.test(line) && !ROLE_NAMES_ALLOWED[file]?.test(line))
      .map((line) => `${file}: ${line.trim()}`),
  );
  assert.deepEqual(found, []);
});
