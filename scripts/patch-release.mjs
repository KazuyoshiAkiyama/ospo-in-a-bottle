// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { baseImageOf, changesOf } from "./dependency-update.mjs";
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

const HEADING = "### Not verified\n";
const partsOf = (body) => body.split(/^(?=### )/m);
const notVerifiedIn = ({ body }) => partsOf(body).filter((text) => text.startsWith(HEADING)).map((text) => text.slice(HEADING.length).trim());

/** Throws when a person must release the version. */
export function checkNotes(changelog, { version, base }) {
  const sections = sectionsOf(changelog);
  const [first] = sections;
  const unpublished = sections.slice(0, sections.findIndex((section) => `v${section.version}` === base));
  if (first.state === "not released" && first.version !== version) throw new Error(`CHANGELOG.md prepares ${first.version}, and the next patch version is ${version}. Release it by hand`);
  const steps = unpublished.find(({ body }) => /^### Before you update$/m.test(body));
  if (steps) throw new Error(`The notes of ${steps.version} have steps under "Before you update", and that version is not published. Release the next version by hand`);
  if (sections.some((section) => section.version === version && section.state !== "not released")) throw new Error(`CHANGELOG.md already has ${version}`);
}

export function withPatch(changelog, { version, date, base, fixed, updates, commits, scan }) {
  checkNotes(changelog, { version, base });
  const [first, second] = sectionsOf(changelog);
  const draft = first.state === "not released" ? first : undefined;
  const notVerified = [...new Set([...notVerifiedIn(draft ? second : first), ...(draft ? notVerifiedIn(draft) : [])])];
  const written = draft ? partsOf(draft.body).filter((text) => !text.startsWith(HEADING)).join("").trim() : "";
  const notes = [
    `## ${version} (${date})`, "",
    `This version was prepared automatically. Known vulnerabilities that it fixes in the image ${base.slice(1)}: ${new Set(fixed.map(({ id }) => id)).size}.`, "",
    ...part("Not verified", notVerified.length > 0 ? [notVerified.join("\n\n")] : []),
    ...(written ? [written, ""] : []),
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
  const { digest: from } = baseImageOf(git("show", `${base}:Dockerfile`));
  const { tag, digest: to } = baseImageOf(readFileSync("Dockerfile", "utf8"));
  const updates = changesOf(git("show", `${base}:package-lock.json`), readFileSync("package-lock.json", "utf8"));
  if (from !== to) updates.push({ name: `the image ${tag}`, from, to });
  const fixed = fixedBetween(published, scan.findings);
  const commits = git("log", "--no-merges", "--format=%an%x09%s", `${base}..HEAD`).split("\n").filter((line) => line && !line.startsWith("github-actions[bot]\t")).map((line) => line.slice(line.indexOf("\t") + 1));
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync("CHANGELOG.md", withPatch(readFileSync("CHANGELOG.md", "utf8"), { version, date, base, fixed, updates, commits, scan: { ...scan, version: "of `main`" } }));
  console.log(fixed.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "next" && args.length === 3) {
    const version = nextPatch(args[1]);
    checkNotes(readFileSync("CHANGELOG.md", "utf8"), { version, base: args[2] });
    console.log(version);
  }
  else if (args[0] === "notes" && args.length === 5) main(args.slice(1));
  else {
    console.error("usage: node scripts/patch-release.mjs next NEWEST-TAG BASE-TAG | notes VERSION BASE-TAG SCAN.json PUBLISHED-SCAN.json");
    process.exit(2);
  }
}
