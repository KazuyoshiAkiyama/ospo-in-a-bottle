// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { parse } from "yaml";

const FILES = ["package.json", "package-lock.json", "Dockerfile", ".github/actions/sbom-tools/action.yml", "THIRD_PARTY_NOTICES.md", "src/generated/third-party-notices.json"];

const ours = (number: number, headRefName: string) => ({ number, headRefName, isCrossRepository: false, author: { login: "app/github-actions" } });

/** A repository with its origin, and a gh that logs its calls and answers from `pulls.json`. */
function setUp(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "ospo-update-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, "repo");
  const log = join(dir, "gh.log");
  const output = join(dir, "output");
  const pulls = join(dir, "pulls.json");
  for (const file of [log, output]) writeFileSync(file, "");
  writeFileSync(pulls, "[]");
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin/gh"), `#!/bin/sh
echo "$*" >> "${log}"
case "$*" in
  "pr list --state open"*) for query; do :; done; jq -r "$query" "${pulls}" ;;
  "pr list --state merged"*) echo true ;;
  "run list"*"--status action_required"*) echo 5 ;;
esac
`);
  chmodSync(join(dir, "bin/gh"), 0o755);
  const env = {
    PATH: `${join(dir, "bin")}:${process.env.PATH}`, HOME: dir, GITHUB_OUTPUT: output, GITHUB_RUN_ID: "7", GITHUB_RUN_ATTEMPT: "1",
    GITHUB_REPOSITORY: "o/r", GITHUB_REPOSITORY_OWNER: "o", CI_RESULT: "success", SCAN_RESULT: "success", GITHUB_STEP_SUMMARY: join(dir, "summary"), GITHUB_SERVER_URL: "https://github.com", DRY_RUN: "false", NODE_ENV: "test" as const,
  };
  const run = (command: string, args: string[], extra = {}) => execFileSync(command, args, { cwd: repo, env: { ...env, ...extra }, encoding: "utf8", stdio: "pipe" }).trim();
  const git = (...args: string[]) => run("git", args);
  const main = () => git("ls-remote", "origin", "refs/heads/main").split("\t")[0];
  const write = (content: string) => { for (const file of FILES) writeFileSync(join(repo, file), content); };
  const commitToMain = (file: string) => {
    writeFileSync(join(repo, file), file);
    git("add", file);
    git("commit", "-qm", file);
    git("push", "-q", "origin", "HEAD:main");
  };
  const push = (content: string, extra = {}) => {
    const BASE = git("rev-parse", "HEAD");
    write(content);
    writeFileSync(output, "");
    run("scripts/push-update.sh", [], extra);
    git("reset", "-q", "--hard");
    const { branch, commit } = Object.fromEntries(readFileSync(output, "utf8").trim().split("\n").map((line) => line.split("=")));
    return { BASE, BRANCH: branch, COMMIT: commit };
  };
  const merge = (update: object, extra = {}) => {
    writeFileSync(log, "");
    let failed = "";
    try {
      run("scripts/merge-update.sh", ["report.md"], { PASSED: "true", ...update, ...extra });
    } catch {
      failed = "the run failed\n";
    }
    return failed + readFileSync(log, "utf8");
  };
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(dir, "origin")]);
  execFileSync("git", ["clone", "-q", join(dir, "origin"), repo], { stdio: "pipe" });
  git("config", "user.name", "t");
  git("config", "user.email", "t@example.com");
  for (const path of [".github/actions/sbom-tools", "src/generated"]) mkdirSync(join(repo, path), { recursive: true });
  cpSync("scripts", join(repo, "scripts"), { recursive: true });
  writeFileSync(join(repo, "report.md"), "report");
  write("old");
  git("add", ".");
  git("commit", "-qm", "start");
  git("push", "-q", "origin", "HEAD:main");
  const alert = (workflow: string) => {
    writeFileSync(log, "");
    run("scripts/alert-owner.sh", [], { GITHUB_WORKFLOW: workflow, GITHUB_SHA: "abc" });
    return readFileSync(log, "utf8");
  };
  return { alert, git, main, push, merge, commitToMain, pulls: (...list: object[]) => writeFileSync(pulls, JSON.stringify(list)) };
}

test("a tested update goes into main as the commit that was tested", (t) => {
  const { main, push, merge, git } = setUp(t);
  const update = push("new");
  const log = merge(update);
  assert.equal(main(), update.COMMIT);
  assert.match(log, /pr create/);
  assert.match(log, /state=success/);
  assert.match(log, /run delete 5/);
  assert.match(log, /workflow run pages\.yml/);
  assert.equal(git("ls-remote", "origin", `refs/heads/${update.BRANCH}`), "");
});

test("an update whose tests failed waits in its pull request", (t) => {
  const { main, push, merge } = setUp(t);
  const update = push("new");
  const log = merge(update, { PASSED: "false", CI_RESULT: "failure" });
  assert.equal(main(), update.BASE);
  assert.match(log, /the run failed/);
  assert.match(log, /pr create.*Action needed.*CI: failure, image scan: success/);
  assert.match(log, /state=failure/);
  assert.doesNotMatch(log, /workflow run/);
});

test("when main moved, the update is tested again in the same pull request before it goes in", (t) => {
  const { main, push, merge, commitToMain, pulls, git } = setUp(t);
  const first = push("new");
  commitToMain("other.txt");
  const moved = main();
  const waiting = merge(first);
  assert.match(waiting, /pr edit .*Testing again, because main moved/);
  assert.match(waiting, /workflow run dependency-update\.yml --ref main -f dry-run=false/);
  assert.equal(main(), moved);

  pulls(ours(1, first.BRANCH));
  const second = push("newer");
  assert.equal(second.BRANCH, first.BRANCH);
  const log = merge(second);
  assert.equal(main(), second.COMMIT);
  assert.doesNotMatch(log, /pr create|pr close/);
  assert.equal(git("show", `${second.COMMIT}:package.json`), "newer");
  assert.equal(git("show", `${second.COMMIT}:other.txt`), "other.txt");
  assert.equal(git("rev-parse", `${second.COMMIT}^@`), moved);
});

test("when main went back during the test, the removed commit does not return", (t) => {
  const { main, push, merge, commitToMain, git } = setUp(t);
  const good = main();
  commitToMain("bad.txt");
  const update = push("new");
  git("push", "-q", "--force", "origin", `${good}:main`);
  assert.match(merge(update), /workflow run dependency-update\.yml/);
  assert.equal(main(), good);
});

test("a commit of a person in the update branch does not reach main", (t) => {
  const { main, push, merge, pulls, git } = setUp(t);
  const update = push("new");
  git("push", "-q", "--force", "origin", `${git("commit-tree", `${update.COMMIT}^{tree}`, "-p", update.COMMIT, "-m", "person")}:refs/heads/${update.BRANCH}`);
  assert.match(merge(update), /the run failed[^]*Action needed: somebody changed/);
  assert.equal(main(), update.BASE);

  pulls(ours(1, update.BRANCH));
  const next = push("newer");
  merge(next);
  assert.equal(git("log", "--format=%s", next.COMMIT), "Update the dependencies\nstart");
});

test("pull requests of other people and of forks are left alone", (t) => {
  const { push, merge, pulls } = setUp(t);
  const branch = "update/dependencies-1-1";
  pulls({ ...ours(1, branch), author: { login: "someone" } }, { ...ours(2, branch), isCrossRepository: true }, ours(3, "feat/x"));
  const update = push("new");
  assert.notEqual(update.BRANCH, branch);
  assert.doesNotMatch(merge(update), /pr close/);
});

test("a push that fails on an unchanged main fails the run, and starts no new one", (t) => {
  const { push, merge, git } = setUp(t);
  const update = push("new");
  git("config", "remote.origin.pushurl", "/nowhere");
  const log = merge(update);
  assert.match(log, /the run failed/);
  assert.doesNotMatch(log, /workflow run/);
});

test("a dry run leaves an open update alone, and no update closes it", (t) => {
  const { push, merge, pulls, git } = setUp(t);
  const open = push("new");
  pulls(ours(1, open.BRANCH));
  const trial = push("new", { DRY_RUN: "true", GITHUB_RUN_ID: "8" });
  assert.notEqual(trial.BRANCH, open.BRANCH);
  assert.equal(merge(trial, { DRY_RUN: "true" }), "");
  assert.notEqual(git("ls-remote", "origin", `refs/heads/${open.BRANCH}`), "");
  assert.match(merge({ BASE: open.BASE, BRANCH: "", COMMIT: open.BASE }), /pr close 1/);
});

test("an update that changes another file is refused", (t) => {
  const { push, git } = setUp(t);
  writeFileSync(join(git("rev-parse", "--show-toplevel"), "report.md"), "changed");
  assert.throws(() => push("new"), /must not change other files/);
});

test("the owner is mentioned on the open update, or on the commit when there is none", (t) => {
  const { alert, pulls } = setUp(t);
  assert.match(alert("Dependency update"), /commits\/abc\/comments -f body=@o /);
  pulls(ours(4, "update/dependencies-1-1"));
  assert.match(alert("Dependency update"), /pr comment 4 --body @o /);
  assert.match(alert("Patch release"), /commits\/abc\/comments/);
});

test("every workflow that can run without a person alerts the owner about each of its jobs", () => {
  for (const file of ["dependency-update.yml", "pages.yml", "patch-release.yml", "release.yml"]) {
    const { alert, ...jobs } = parse(readFileSync(`.github/workflows/${file}`, "utf8")).jobs;
    assert.deepEqual([...alert.needs].sort(), Object.keys(jobs).sort(), file);
    assert.match(alert.if, /^always\(\) && .*'failure'.*'cancelled'/, file);
  }
});

test("no workflow opens an issue", () => {
  const files = [".github/workflows", ".github/actions", "scripts"].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => join(dir, file)));
  for (const file of files.filter((name) => existsSync(name) && /\.(yml|sh|mjs)$/.test(name))) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /issues: *write|write-all|gh issue|\/issues\b|issues\.create/, file);
  }
});

test("the daily update uses the right npm, starts Claude Haiku only for open vulnerabilities, and merges without waiting for it", () => {
  const { jobs } = parse(readFileSync(".github/workflows/dependency-update.yml", "utf8"));
  const steps: { run?: string; with?: Record<string, string> }[] = jobs.plan.steps;
  const nodeAt = (command: string) => steps.slice(0, steps.findIndex(({ run }) => run?.includes(command))).findLast((step) => step.with?.["node-version"])!.with!["node-version"];
  assert.deepEqual([nodeAt("dependency-update.mjs"), nodeAt("licenses:generate")], ["24", "22"]);
  const withKey = Object.keys(jobs).filter((name) => JSON.stringify(jobs[name]).includes("ANTHROPIC_API_KEY"));
  assert.deepEqual(withKey, ["triage"]);
  for (const name of ["triage", "waiting"]) assert.equal(jobs[name].if, "${{ !cancelled() && needs.propose.outputs.open > 0 }}");
  assert.equal(jobs.propose.outputs.open, "${{ steps.check.outputs.open }}");
  assert.equal(jobs.propose.if, "${{ !cancelled() && needs.plan.result == 'success' }}");
  const merge = jobs.propose.steps.find(({ run }: { run?: string }) => run?.includes("merge-update.sh"));
  assert.equal(merge.env.PASSED, "${{ needs.checks.result == 'success' && needs.image.result == 'success' && steps.check.outputs.unfixed == '0' }}");
  assert.match(jobs.waiting.steps.at(-1).run, /^exit 1$/m);
  const before = (name: string): string[] => [jobs[name].needs ?? []].flat().flatMap((need: string) => [need, ...before(need)]);
  assert.ok(JSON.stringify(jobs.propose).includes("merge-update.sh"));
  assert.ok(JSON.stringify(jobs.propose).includes("patch-release.yml"));
  assert.ok(!before("propose").includes("triage"));
});
