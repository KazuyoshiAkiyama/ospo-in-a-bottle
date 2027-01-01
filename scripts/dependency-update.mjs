// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findingsOf } from "./image-scan.mjs";

const LOCK = "package-lock.json";
const MANIFEST = "package.json";
const TOOLS = ".github/actions/sbom-tools/action.yml";
const VIEWER = "spdx3tohtml";
const DAYS_BEFORE_USE = 3;

export function kindOf(from, to) {
  const [old, next] = [from, to].map((version) => /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number));
  if (!old || !next) return "major";
  const at = old.findIndex((part, index) => part !== next[index]);
  if (at < 0) return "same";
  if (next[at] < old[at]) return "older";
  // npm ranges also treat 0.1 to 0.2 as breaking.
  return at === 0 || (at === 1 && old[0] === 0) ? "major" : at === 1 ? "minor" : "patch";
}

export function changesOf(before, after) {
  const versions = (text) => new Map(Object.entries(JSON.parse(text).packages).filter(([place]) => place !== "").map(([place, { version }]) => [place, { name: place.split("node_modules/").at(-1), version }]));
  const [old, next] = [versions(before), versions(after)];
  return [...new Set([...old.keys(), ...next.keys()])]
    .map((place) => ({ name: (next.get(place) ?? old.get(place)).name, from: old.get(place)?.version, to: next.get(place)?.version }))
    .filter(({ from, to }) => from !== to);
}

export function whyHeld({ from, to }, { isFix, isOldEnough }) {
  if (to === undefined) return undefined;
  const kind = from && kindOf(from, to);
  if (kind === "older") return "goes back to an older version";
  if (kind === "major") return "is a major update";
  return isFix || isOldEnough ? undefined : `is younger than ${DAYS_BEFORE_USE} days`;
}

export function baseImageOf(dockerfile) {
  const [, tag, digest] = /(node:[\w.-]+)@(sha256:[0-9a-f]{64})/.exec(dockerfile);
  return { tag, digest };
}

export const withDigest = (dockerfile, digest) => dockerfile.replace(/(node:[\w.-]+)@sha256:[0-9a-f]{64}/g, `$1@${digest}`);

const PINNED_VIEWER = /(?<=spdx3tohtml@)\S+/;
export const viewerIn = (tools) => PINNED_VIEWER.exec(tools)[0];
export const withViewer = (tools, version) => tools.replace(PINNED_VIEWER, version);

export function viewerPart(from, releases, limit) {
  const newer = Object.keys(releases).filter((version) => /^\d+\.\d+\.\d+$/.test(version) && !["same", "older"].includes(kindOf(from, version)));
  const newest = (versions) => versions.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  const to = newest(newer.filter((version) => !whyHeld({ from, to: version }, { isFix: false, isOldEnough: releases[version] <= limit })));
  const last = newest(newer);
  const isMajor = last !== undefined && kindOf(from, last) === "major";
  return {
    updates: to ? [{ name: VIEWER, from, to }] : [],
    held: last !== to && !isMajor ? [{ name: VIEWER, reasons: [`${last} is younger than ${DAYS_BEFORE_USE} days`] }] : [],
    outside: isMajor ? [{ name: VIEWER, from, to: last }] : [],
  };
}

const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });

function scan() {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-lock-"));
  try {
    writeFileSync(path.join(dir, LOCK), readFileSync(LOCK));
    return findingsOf([JSON.parse(run("trivy", ["fs", "--quiet", "--scanners", "vuln", "--include-dev-deps", "--format", "json", dir]))]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const released = new Map();
function releasedAt(name, version) {
  if (!released.has(name)) released.set(name, JSON.parse(run("npm", ["view", name, "time", "--json"])));
  return released.get(name)[version];
}

function npmUpdate(name, limit) {
  run("npm", ["update", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund", ...(limit ? [`--before=${limit}`] : []), ...(name ? [name] : [])]);
}

export function overridesFor(name, findings) {
  return Object.fromEntries(findings.filter((finding) => finding.name === name).flatMap(({ version, fixed }) => {
    const target = fixed.split(", ").find((entry) => ["patch", "minor"].includes(kindOf(version, entry)));
    return target ? [[`${name}@${version}`, `^${target}`]] : [];
  }));
}

function override(name, known) {
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"));
  // npm refuses an override of a direct dependency with another range.
  if (name in { ...manifest.dependencies, ...manifest.devDependencies }) return;
  manifest.overrides = { ...manifest.overrides, ...overridesFor(name, known) };
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  run("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"]);
}

function attempt(change, limit, known) {
  const first = readFileSync(LOCK, "utf8");
  const manifest = readFileSync(MANIFEST, "utf8");
  const restore = () => {
    writeFileSync(LOCK, first);
    writeFileSync(MANIFEST, manifest);
  };
  try {
    change();
  } catch {
    restore();
    return { left: known, failure: "npm could not install the new version" };
  }
  const changes = changesOf(first, readFileSync(LOCK, "utf8"));
  if (changes.length === 0) {
    restore();
    return { left: known };
  }
  const left = scan();
  const isIn = (list, { id, name: other }) => list.some((finding) => finding.id === id && finding.name === other);
  const fixed = new Set(known.filter((finding) => !isIn(left, finding)).map((finding) => finding.name));
  const reasons = changes.flatMap(({ name, from, to }) => {
    const reason = whyHeld({ from, to }, { isFix: fixed.has(name), isOldEnough: to !== undefined && releasedAt(name, to) <= limit });
    return reason ? [`${name} ${from ?? "(new)"} to ${to} ${reason}`] : [];
  });
  for (const finding of left) if (!isIn(known, finding)) reasons.push(`it brings ${finding.id} in ${finding.name}`);
  if (reasons.length > 0) restore();
  return { left, reasons };
}

function updateLock(limit) {
  const first = readFileSync(LOCK, "utf8");
  let known = scan();
  npmUpdate(undefined, limit);
  const names = new Set([...known.map(({ name }) => name), ...changesOf(first, readFileSync(LOCK, "utf8")).filter(({ from, to }) => from && to).map(({ name }) => name)]);
  writeFileSync(LOCK, first);
  const held = [];
  for (const name of names) {
    let reasons = [];
    // The later ways are worth it only for a vulnerability that the ones before do not fix.
    for (const change of [() => npmUpdate(name, limit), () => npmUpdate(name), () => override(name, known)]) {
      const result = attempt(change, limit, known);
      known = result.reasons?.length === 0 ? result.left : known;
      reasons = result.failure ? [...reasons, result.failure] : (result.reasons ?? reasons);
      if (!known.some((finding) => finding.name === name)) break;
    }
    if (reasons.length > 0) held.push({ name, reasons });
  }
  return { updates: changesOf(first, readFileSync(LOCK, "utf8")), held, findings: known };
}

function outsideRange(limit) {
  const { dependencies, devDependencies } = JSON.parse(readFileSync(MANIFEST, "utf8"));
  const locked = JSON.parse(readFileSync(LOCK, "utf8")).packages;
  return Object.entries({ ...dependencies, ...devDependencies }).flatMap(([name, range]) => {
    const from = locked[`node_modules/${name}`].version;
    const to = run("npm", ["view", name, "version"]).trim();
    return kindOf(from, to) === "major" && releasedAt(name, to) <= limit ? [{ name, range, from, to }] : [];
  });
}

async function baseDigest(tag) {
  const { token } = await (await fetch("https://auth.docker.io/token?service=registry.docker.io&scope=repository:library/node:pull")).json();
  const response = await fetch(`https://registry-1.docker.io/v2/library/node/manifests/${tag}`, { method: "HEAD", headers: { authorization: `Bearer ${token}`, accept: "application/vnd.oci.image.index.v1+json" } });
  const digest = response.headers.get("docker-content-digest");
  if (!response.ok || !digest) throw new Error(`Docker Hub answered ${response.status} for node:${tag}`);
  return digest;
}

async function main(output) {
  const limit = new Date(Date.now() - DAYS_BEFORE_USE * 24 * 60 * 60 * 1000).toISOString();
  const plan = { ...updateLock(limit), outside: outsideRange(limit) };
  const dockerfile = readFileSync("Dockerfile", "utf8");
  const { tag, digest: from } = baseImageOf(dockerfile);
  const digest = await baseDigest(tag.slice("node:".length));
  if (digest !== from) {
    writeFileSync("Dockerfile", withDigest(dockerfile, digest));
    plan.updates.push({ name: `the image ${tag}`, from, to: digest });
  }
  const tools = readFileSync(TOOLS, "utf8");
  const { versions, time } = JSON.parse(run("npm", ["view", VIEWER, "versions", "time", "--json"]));
  const viewer = viewerPart(viewerIn(tools), Object.fromEntries(versions.map((version) => [version, time[version]])), limit);
  for (const { to } of viewer.updates) writeFileSync(TOOLS, withViewer(tools, to));
  for (const part of ["updates", "held", "outside"]) plan[part].push(...viewer[part]);
  writeFileSync(output, `${JSON.stringify(plan, null, 1)}\n`);
  console.log(`${plan.updates.length} updates, ${plan.held.length} held, ${plan.outside.length} outside the range, ${plan.findings.length} vulnerabilities left in ${LOCK}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) {
    console.error("usage: node scripts/dependency-update.mjs PLAN.json");
    process.exit(2);
  }
  void main(process.argv[2]);
}
