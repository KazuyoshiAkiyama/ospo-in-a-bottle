import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createApplication, getApplication, transitionApplication } from "../src/server/applications";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { getSettings, updateSettings } from "../src/server/settings";
import { actAs } from "../src/server/session";
import { actorFromRow, findUserById, setUserRoles, DEMO_USERS } from "../src/server/users";
import { SELF_APPROVAL_WARNING } from "../src/server/workflow";
import { actorOf, fiscalYearNow, publication, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

async function demoMode(on: boolean): Promise<void> {
  const current = await getSettings();
  await updateSettings({ ...current, demoMode: on });
}

async function reload(id: string) {
  const user = await findUserById(id);
  if (!user) throw new Error("user missing");
  return actorFromRow(user, { authMode: "dev" });
}

async function applicantWhoCanApprove() {
  await setUserRoles(actorOf("yamada"), DEMO_USERS.tanaka.id, ["developer", "manager", "admin"]);
  await sql("update users set manager_id = $1 where id = $1", [DEMO_USERS.tanaka.id]);
  const tanaka = await reload(DEMO_USERS.tanaka.id);
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: tanaka,
    type: "publication",
    fiscalYear: year,
    data: publication({ title: "自分の公開" }),
    submit: true,
  });
  return { tanaka, id };
}

test("デモモードを切るとロールは切り替えられず、自分の申請は承認できない", async () => {
  await demoMode(false);
  await assert.rejects(
    () => actAs(actorOf("tanaka"), DEMO_USERS.suzuki.id, "session"),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  const { tanaka, id } = await applicantWhoCanApprove();
  assert.deepEqual(tanaka.roles, ["developer", "manager", "admin"]);
  const detail = await getApplication(tanaka, id);
  assert.equal(detail.status, "manager_review");
  assert.equal(detail.actions.some((item) => item.action !== "submit"), false);
  await assert.rejects(
    () =>
      transitionApplication({
        actor: tanaka,
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  await assert.rejects(
    () =>
      transitionApplication({
        actor: tanaka,
        applicationId: id,
        action: "send_back",
        comment: "自分では戻せない",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  assert.equal((await getApplication(tanaka, id)).status, "manager_review");
});

test("複数ロールでも、他人の申請のうち自分の段階だけ判断できる", async () => {
  await demoMode(false);
  await setUserRoles(actorOf("yamada"), DEMO_USERS.sato.id, ["ospo", "legal"]);
  const year = await fiscalYearNow();
  const { id } = await createApplication({
    actor: actorOf("tanaka"),
    type: "publication",
    fiscalYear: year,
    data: publication(),
    submit: true,
  });
  const sato = await reload(DEMO_USERS.sato.id);
  assert.deepEqual(sato.roles, ["ospo", "legal"]);
  const detail = await getApplication(actorOf("suzuki"), id);
  await assert.rejects(
    () =>
      transitionApplication({
        actor: sato,
        applicationId: id,
        action: "approve",
        lockVersion: detail.lockVersion,
      }),
    (error: unknown) => error instanceof AppError && error.code === "forbidden",
  );
  await transitionApplication({
    actor: actorOf("suzuki"),
    applicationId: id,
    action: "approve",
    lockVersion: detail.lockVersion,
  });
  const ospo = await getApplication(sato, id);
  assert.equal(ospo.status, "ospo_review");
  await transitionApplication({
    actor: sato,
    applicationId: id,
    action: "approve",
    lockVersion: ospo.lockVersion,
  });
  const legal = await getApplication(sato, id);
  assert.equal(legal.status, "legal_review");
  const done = await transitionApplication({
    actor: sato,
    applicationId: id,
    action: "approve",
    lockVersion: legal.lockVersion,
  });
  assert.equal(done.status, "completed");
  assert.equal(done.warning, null);
});

test("デモモードでは自分の申請を判断でき、警告だけ返す", async () => {
  const { tanaka, id } = await applicantWhoCanApprove();
  const detail = await getApplication(tanaka, id);
  assert.equal(detail.actions.some((item) => item.action === "approve"), true);
  const result = await transitionApplication({
    actor: tanaka,
    applicationId: id,
    action: "approve",
    lockVersion: detail.lockVersion,
  });
  assert.equal(result.status, "ospo_review");
  assert.equal(result.warning, SELF_APPROVAL_WARNING);
});
