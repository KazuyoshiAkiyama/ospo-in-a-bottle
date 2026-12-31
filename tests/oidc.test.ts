// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { checkIdentityProvider, finishOidc, startOidc } from "../src/plugins/auth/oidc";
import { userIdFor, type VerifiedIdentity } from "../src/server/identity";
import { updateManagedUser } from "../src/server/accounts";
import { sql } from "../src/server/db";
import { AppError } from "../src/server/errors";
import { can } from "../src/server/authorize";
import { actorOf, resetDb } from "./helpers";

const root = process.cwd();
let idp: Server;
let issuer = "";
let claims: Record<string, unknown> = {};
let discoveryIssuer: string | null = null;
let userinfo: Record<string, unknown> = {};
let missingEndpoint = "";

before(async () => {
  idp = createServer((request, response) => {
    const send = (body: unknown) => response.setHeader("content-type", "application/json").end(JSON.stringify(body));
    if (request.url === "/.well-known/openid-configuration") {
      // Google and Entra ID put the endpoints on other origins than the issuer.
      const other = issuer.replace("127.0.0.1", "localhost");
      return send({
        issuer: discoveryIssuer ?? issuer,
        authorization_endpoint: `${other}/authorize`,
        token_endpoint: `${other}/token`,
        userinfo_endpoint: `${other}/userinfo`,
        ...(missingEndpoint ? { [missingEndpoint]: undefined } : {}),
      });
    }
    if (request.url === "/token") {
      const body = Buffer.from(JSON.stringify({ iss: issuer, aud: "client", exp: Date.now() / 1000 + 300, ...claims })).toString("base64url");
      return send({ access_token: "access", id_token: `e30.${body}.sig` });
    }
    return send(userinfo);
  });
  await new Promise<void>((resolve) => idp.listen(0, resolve));
  issuer = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-oidc-"));
  mkdirSync(path.join(dir, "config"));
  cpSync(path.join(root, "config"), path.join(dir, "config"), { recursive: true });
  cpSync(path.join(root, "db"), path.join(dir, "db"), { recursive: true });
  writeFileSync(
    path.join(dir, "config", "auth.yaml"),
    `provider: oidc\noidc:\n  issuer: ${issuer}\n  clientId: client\n  allowedDomains: [Example.co.jp]\n`,
  );
  process.chdir(dir);
  process.env.OIDC_CLIENT_SECRET = "secret";
});

after(() => {
  process.chdir(root);
  delete process.env.OIDC_CLIENT_SECRET;
  idp.close();
});

beforeEach(async () => {
  await resetDb();
  discoveryIssuer = null;
  missingEndpoint = "";
  userinfo = {};
});

async function signIn(next: Record<string, unknown>) {
  claims = next;
  const { state } = await startOidc("https://portal.example.co.jp");
  return finishOidc({ state, startedState: state, code: "code", baseUrl: "https://portal.example.co.jp" });
}

const hana = { sub: "hana", email: "Hana@example.co.jp", email_verified: true, name: "Hana" };
const refused = (code: string) => (error: unknown) => error instanceof AppError && error.code === code;

test("許可したドメインの社員は、最初のログインで基本の権限だけの利用者になる", async () => {
  const actor = await signIn(hana);
  assert.equal(actor.email, "hana@example.co.jp");
  assert.deepEqual(actor.roles, ["developer"]);
  assert.equal(can(actor, "application.submit"), true);
  assert.equal(can(actor, "application.approve.ospo"), false);
  assert.equal(can(actor, "users.manage"), false);
  const audit = await sql<{ action: string }>("select action from audit_events where entity_id = $1", [actor.id]);
  assert.deepEqual(audit.map((row) => row.action), ["auto_register"]);
  assert.equal((await signIn({ ...hana, email: "renamed@example.co.jp" })).id, actor.id);
});

test("確認されていないメール、許可していないドメイン、無効な利用者は入れない", async () => {
  await assert.rejects(signIn({ ...hana, email_verified: false }), refused("email_unverified"));
  userinfo = { sub: "hana", email: hana.email };
  await assert.rejects(signIn({ ...hana, email_verified: undefined }), refused("email_unverified"));
  await assert.rejects(signIn({ ...hana, email: "hana@example.co.jp.evil.test" }), refused("forbidden"));
  const actor = await signIn(hana);
  await sql("update users set active = false where id = $1", [actor.id]);
  await assert.rejects(signIn(hana), refused("forbidden"));
  await assert.rejects(signIn({ ...hana, sub: "someone-else" }), refused("forbidden"));
});

test("Entra ID のドメイン確認の印は、確認済みのメールとして扱う", async () => {
  assert.equal((await signIn({ ...hana, email_verified: undefined, xms_edov: "1" })).email, "hana@example.co.jp");
});

test("メールの確認の印とドメインの組み合わせでは、両方がそろったときだけ登録する", async () => {
  const marks = [
    [{}, false],
    ...[true, "true", 1, "1"].flatMap((value) => [[{ email_verified: value }, true], [{ xms_edov: value }, true]]),
    ...[false, "false", 0, "0", null, ""].flatMap((value) => [[{ email_verified: value }, false], [{ xms_edov: value }, false]]),
    [{ email_verified: false, xms_edov: true }, true],
  ] as [Record<string, unknown>, boolean][];
  for (const [index, [mark, verified]] of marks.entries()) {
    for (const [domain, allowed] of [["example.co.jp", true], ["EXAMPLE.CO.JP", true], ["sub.example.co.jp", false], ["other.example", false]] as const) {
      const name = `p${index}-${domain.toLowerCase().replaceAll(".", "-")}-${domain === domain.toLowerCase()}`;
      userinfo = { sub: name };
      const attempt = signIn({ sub: name, email: `${name}@${domain}`, ...mark });
      const label = `${JSON.stringify(mark)} ${domain}`;
      if (verified && allowed) assert.deepEqual((await attempt).roles, ["developer"], label);
      else await assert.rejects(attempt, refused(verified ? "forbidden" : "email_unverified"), label);
    }
  }
});

test("認証サーバーに届かない、応答が合わない、シークレットがないときは、起動を止める", async () => {
  await checkIdentityProvider(0);
  discoveryIssuer = "https://evil.test";
  await assert.rejects(checkIdentityProvider(0), /does not answer as expected/);
  discoveryIssuer = null;
  for (const key of ["authorization_endpoint", "token_endpoint"]) {
    missingEndpoint = key;
    await assert.rejects(checkIdentityProvider(0), /does not answer as expected/);
  }
  missingEndpoint = "";
  delete process.env.OIDC_CLIENT_SECRET;
  await assert.rejects(checkIdentityProvider(0), /OIDC_CLIENT_SECRET/);
  process.env.OIDC_CLIENT_SECRET = "secret";
  const file = path.join(process.cwd(), "config", "auth.yaml");
  const good = readFileSync(file, "utf8");
  writeFileSync(file, good.replace(issuer, "http://127.0.0.1:1"));
  await assert.rejects(checkIdentityProvider(0), /127\.0\.0\.1:1 does not answer as expected/);
  writeFileSync(file, good);
});

test("登録済みの利用者は一度だけ結び付き、同じメールの別のアカウントは入れない", async () => {
  const tanaka = { sub: "tanaka", email: "tanaka@example.com", email_verified: true };
  assert.equal((await signIn(tanaka)).id, actorOf("tanaka").id);
  await assert.rejects(signIn({ ...tanaka, sub: "recycled" }), refused("forbidden"));
  await assert.rejects(signIn({ ...tanaka, sub: "recycled", email: "TANAKA@example.com" }), refused("forbidden"));
  await updateManagedUser(actorOf("yamada"), actorOf("tanaka").id, { unlinkSignIn: true });
  assert.equal((await signIn({ ...tanaka, sub: "reissued" })).id, actorOf("tanaka").id);
});

test("別の宛先に向けたトークン、期限切れのトークン、別の Issuer の検出情報を拒む", async () => {
  await assert.rejects(signIn({ ...hana, aud: "another-client" }), refused("oidc_token"));
  await assert.rejects(signIn({ ...hana, iss: "https://evil.test" }), refused("oidc_token"));
  await assert.rejects(signIn({ ...hana, exp: 1 }), refused("oidc_token"));
  discoveryIssuer = "https://evil.test";
  await assert.rejects(signIn(hana), refused("oidc_discovery"));
});

test("トークンにメールがなければ userinfo を読み、別人の応答は拒む", async () => {
  userinfo = { sub: "hana", email: hana.email, email_verified: true };
  assert.equal((await signIn({ sub: "hana" })).email, "hana@example.co.jp");
  userinfo = { ...userinfo, sub: "other" };
  await assert.rejects(signIn({ sub: "hana" }), refused("oidc_profile"));
});

test("メールの確認の印が userinfo だけにあっても、ログインできる", async () => {
  userinfo = { sub: "hana", email: hana.email, email_verified: true };
  assert.equal((await signIn({ sub: "hana", email: hana.email })).email, "hana@example.co.jp");
});

test("Google では組織のドメインの印がなければ登録しない", async () => {
  const identity: VerifiedIdentity = { issuer: "https://accounts.google.com", subject: "g", email: "x@example.co.jp", name: "", domain: "" };
  await assert.rejects(userIdFor(identity, ["example.co.jp"]), refused("forbidden"));
  await assert.rejects(userIdFor({ ...identity, email: "yamada@example.com" }, ["example.com"]), refused("forbidden"));
  assert.ok(await userIdFor({ ...identity, domain: "example.co.jp" }, ["example.co.jp"]));
});

test("ログインを始めたブラウザー以外では、同じ state を使っても完了できない", async () => {
  claims = { sub: "other-browser", email: "other@example.co.jp", email_verified: true };
  const { state } = await startOidc("https://portal.example.co.jp");
  for (const startedState of [undefined, "another"]) {
    await assert.rejects(finishOidc({ state, startedState, code: "code", baseUrl: "https://portal.example.co.jp" }), { code: "oidc_state" });
  }
});
