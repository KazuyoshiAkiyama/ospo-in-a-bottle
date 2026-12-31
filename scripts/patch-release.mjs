// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { changesOf } from "./dependency-update.mjs";
import { summaryOf } from "./image-scan.mjs";

// Code font keeps a name such as @types/node from notifying a person on GitHub.
const code = (text) => `\`${text.replaceAll("`", "'")}\``;
const part = (title, lines) => (lines.length > 0 ? [`### ${title}`, "", ...lines, ""] : []);

export function nextPatch(tag) {
  const [, start, patch] = /^v(\d+\.\d+\.)(\d+)$/.exec(tag);
  return `${start}${Number(patch) + 1}`;
}

export const fixedBetween = (published, main) => published.filter((old) => !main.some(({ id, name }) => id === old.id && name === old.name));

function sectionsOf(changelog) {
  return changelog.split(/^(?=## )/m).slice(1).map((text) => {
    const [, version, state] = /^## (\S+) \((.+)\)$/m.exec(text);
    return { text, version, state, body: text.slice(text.indexOf("\n") + 1).trim() };
  });
}

const notVerifiedOf = (body) => body.split(/^(?=### )/m).find((text) => text.startsWith("### Not verified\n"))?.trim();

/** Adds the notes of the next patch version, or completes the ones that a person began. */
export function withPatch(changelog, { version, date, base, fixed, updates, commits, scan }) {
  const [first, ...older] = sectionsOf(changelog);
  const draft = first.state === "not released" ? first : undefined;
  if (draft && draft.version !== version) throw new Error(`CHANGELOG.md prepares ${draft.version}, and the next patch version is ${version}. Release it by hand`);
  if (draft && /^### Before you update$/m.test(draft.body)) throw new Error(`The notes of ${version} have steps under "Before you update", so it is no patch version. Release it by hand`);
  if (!draft && [first, ...older].some((section) => section.version === version)) throw new Error(`CHANGELOG.md already has ${version}`);
  const notVerified = !notVerifiedOf(draft?.body ?? "") && notVerifiedOf((draft ? older[0] : first).body);
  const notes = [
    `## ${version} (${date})`, "",
    `This version was prepared automatically. Known vulnerabilities that it fixes in the image ${base.slice(1)}: ${new Set(fixed.map(({ id }) => id)).size}.`, "",
    ...(notVerified ? [notVerified, ""] : []),
    ...(draft?.body ? [draft.body, ""] : []),
    ...part("Vulnerabilities fixed", fixed.length > 0 ? ["| Severity | Vulnerability | Package | Version |", "| --- | --- | --- | --- |", ...fixed.map(({ severity, id, name, version: old }) => `| ${severity} | ${id} | ${code(name)} | ${old} |`).sort()] : []),
    ...part("Dependencies updated", [...new Set(updates.map(({ name, from, to }) => `- ${code(name)}: ${from ?? "new"} to ${to ?? "removed"}`))].sort()),
    ...part(`Other commits since ${base.slice(1)}`, commits.map((subject) => `- ${code(subject)}`)),
    ...part("Scan before the release", [summaryOf(scan).trim()]),
  ].join("\n");
  const at = changelog.indexOf(first.text);
  return `${changelog.slice(0, at)}${notes}\n${changelog.slice(draft ? at + draft.text.length : at)}`;
}

function main([version, base, scanFile, publishedFile]) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const scan = JSON.parse(readFileSync(scanFile, "utf8"));
  const published = existsSync(publishedFile) ? JSON.parse(readFileSync(publishedFile, "utf8")).findings : [];
  const digestOf = (dockerfile) => /(node:[\w.-]+)@(sha256:[0-9a-f]{64})/.exec(dockerfile);
  const [, , from] = digestOf(git("show", `${base}:Dockerfile`));
  const [, image, to] = digestOf(readFileSync("Dockerfile", "utf8"));
  const updates = changesOf(git("show", `${base}:package-lock.json`), readFileSync("package-lock.json", "utf8"));
  if (from !== to) updates.push({ name: image, from, to });
  const fixed = fixedBetween(published, scan.findings);
  const commits = git("log", "--no-merges", "--format=%an%x09%s", `${base}..HEAD`).split("\n").filter((line) => line && !line.startsWith("github-actions[bot]\t")).map((line) => line.slice(line.indexOf("\t") + 1));
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync("CHANGELOG.md", withPatch(readFileSync("CHANGELOG.md", "utf8"), { version, date, base, fixed, updates, commits, scan: { ...scan, version: "of `main`" } }));
  console.log(fixed.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "next" && args.length === 2) console.log(nextPatch(args[1]));
  else if (args[0] === "notes" && args.length === 5) main(args.slice(1));
  else {
    console.error("usage: node scripts/patch-release.mjs next TAG | notes VERSION BASE-TAG SCAN.json PUBLISHED-SCAN.json");
    process.exit(2);
  }
}
