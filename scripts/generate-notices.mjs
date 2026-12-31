// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COPYRIGHT = "Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>";

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function licenseOf(pkg) {
  if (typeof pkg.license === "string" && pkg.license.trim()) return pkg.license.trim();
  if (pkg.license && typeof pkg.license === "object" && pkg.license.type) return String(pkg.license.type);
  if (Array.isArray(pkg.licenses)) {
    return pkg.licenses.map((item) => (typeof item === "string" ? item : item.type)).filter(Boolean).join(" OR ");
  }
  return "UNKNOWN";
}

function person(value) {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "object" && value.name) {
    const name = String(value.name).trim();
    const email = value.email ? ` <${String(value.email).trim()}>` : "";
    return `${name}${email}`.trim();
  }
  return "";
}

function people(value) {
  if (!value) return "";
  if (Array.isArray(value)) return value.map(person).filter(Boolean).join(", ");
  return person(value);
}

function cleanLine(line) {
  return line.replace(/^\s*[\/*#<!-]+\s*/, "").replace(/\s*-->\s*$/, "").trim();
}

function isBoilerplate(line) {
  const text = line.toLowerCase();
  return (
    text.includes("shall mean") ||
    text.includes("above copyright notice") ||
    text.includes("jurisdictions that recognize copyright") ||
    text.includes("copyright owner or entity") ||
    text.includes("copyright notice and this permission") ||
    text.includes("this copyright notice") ||
    text.includes("retain the above copyright")
  );
}

function copyrightLines(text) {
  const found = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = cleanLine(raw);
    if (!line || line.length > 220 || isBoilerplate(line)) continue;
    const actual =
      /^(copyright\b|©|\(c\))/i.test(line) ||
      /\bcopyright\s*(\(c\)|©)?\s*\d{4}/i.test(line) ||
      /©\s*\d{4}/.test(line);
    if (!actual) continue;
    if (!found.includes(line)) found.push(line);
    if (found.length >= 4) break;
  }
  return found.join("; ");
}

function namedFiles(dir, pattern) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => pattern.test(name))
    .sort((a, b) => a.localeCompare(b));
}

function readFirst(dir, names) {
  for (const name of names) {
    const file = path.join(dir, name);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    if (text.trim()) return text;
  }
  return "";
}

function licenseTextOf(dir) {
  const names = namedFiles(dir, /^(license|licence|copying)(\.|$)/i);
  return readFirst(dir, names).trim();
}

function copyrightFromFiles(dir, pattern) {
  for (const name of namedFiles(dir, pattern)) {
    const found = copyrightLines(readFileSync(path.join(dir, name), "utf8"));
    if (found) return found;
  }
  return "";
}

function copyrightFromPackage(pkg) {
  return person(pkg.author) || people(pkg.contributors) || people(pkg.maintainers);
}

function parentCandidates(name, pkg = {}) {
  const names = [];
  if (name.startsWith("@") && name.includes("/")) {
    const scope = name.slice(1, name.indexOf("/"));
    names.push(scope, `@${scope}`);
    const base = name.slice(name.indexOf("/") + 1);
    const stem = base.split("-")[0];
    if (stem && stem !== base) names.push(stem);
  }
  const home = `${pkg.homepage ?? ""} ${typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url ?? ""} ${pkg.bugs?.url ?? pkg.bugs ?? ""}`;
  if (/reactjs\.org|facebook\/react|react\.dev/i.test(home)) names.push("react");
  return names;
}

function installedDir(packageName) {
  const dir = path.join(root, "node_modules", packageName);
  return existsSync(path.join(dir, "package.json")) ? dir : "";
}

function copyrightOf(dir, pkg, name) {
  const fromLicense = copyrightFromFiles(dir, /^(license|licence|copying)(\.|$)/i);
  if (fromLicense) return fromLicense;
  const fromNotice = copyrightFromFiles(dir, /^notice(\.|$)/i);
  if (fromNotice) return fromNotice;
  const fromPackage = copyrightFromPackage(pkg);
  if (fromPackage) return fromPackage;
  const fromReadme = copyrightFromFiles(dir, /^readme(\.|$)/i);
  if (fromReadme) return fromReadme;
  for (const parent of parentCandidates(name, pkg)) {
    const parentDir = installedDir(parent);
    if (!parentDir) continue;
    const parentPkg = readJson(path.join(parentDir, "package.json"));
    const inherited =
      copyrightFromFiles(parentDir, /^(license|licence|copying)(\.|$)/i) ||
      copyrightFromFiles(parentDir, /^notice(\.|$)/i) ||
      copyrightFromPackage(parentPkg) ||
      copyrightFromFiles(parentDir, /^readme(\.|$)/i);
    if (inherited) return inherited;
  }
  return "";
}

function standardMit(copyright) {
  return [
    "MIT License",
    "",
    copyright || "Copyright notice unavailable.",
    "",
    "Permission is hereby granted, free of charge, to any person obtaining a copy",
    'of this software and associated documentation files (the "Software"), to deal',
    "in the Software without restriction, including without limitation the rights",
    "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell",
    "copies of the Software, and to permit persons to whom the Software is",
    "furnished to do so, subject to the following conditions:",
    "",
    "The above copyright notice and this permission notice shall be included in all",
    "copies or substantial portions of the Software.",
    "",
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
    "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,",
    "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE",
    "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER",
    "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,",
    "OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE",
    "SOFTWARE.",
  ].join("\n");
}

function licenseTextFor(dir, name, license, copyright) {
  const own = licenseTextOf(dir);
  if (own) return own;
  for (const parent of parentCandidates(name, existsSync(path.join(dir, "package.json")) ? readJson(path.join(dir, "package.json")) : {})) {
    const parentDir = installedDir(parent);
    if (!parentDir) continue;
    const inherited = licenseTextOf(parentDir);
    if (inherited) return inherited;
  }
  if (license === "MIT") return standardMit(copyright);
  return "";
}

function incompatibleAtom(license) {
  const text = license.toUpperCase().replace(/[()]/g, " ").trim();
  if (!text) return false;
  if (text.includes("AGPL") || text.includes("SSPL")) return true;
  if (text.includes("LGPL")) return false;
  return /(^|[^A-Z])GPL([^A-Z]|$)/.test(text) || text.includes("GPL-");
}

function incompatible(license) {
  const parts = license.split(/\s+OR\s+/i).map((item) => item.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.every((part) => incompatibleAtom(part));
}

function fence(text) {
  return text.replace(/```/g, "'''");
}

const lock = readJson(path.join(root, "package-lock.json"));
const packages = [];
const problems = [];
const seen = new Set();

for (const [key, meta] of Object.entries(lock.packages ?? {})) {
  if (!key.startsWith("node_modules/")) continue;
  const dir = path.join(root, key);
  const pkgFile = path.join(dir, "package.json");
  if (!existsSync(pkgFile)) continue;
  const pkg = readJson(pkgFile);
  const name = pkg.name || key.slice(key.lastIndexOf("node_modules/") + "node_modules/".length);
  const version = pkg.version || meta.version || "";
  const id = `${name}@${version}`;
  if (seen.has(id)) continue;
  seen.add(id);
  const license = licenseOf({ ...meta, ...pkg });
  const dev = meta.dev === true;
  const entry = {
    name,
    version,
    license,
    copyright: copyrightOf(dir, pkg, name),
    licenseText: licenseTextFor(dir, name, license, copyrightOf(dir, pkg, name)),
    group: dev ? "dev" : "app",
    dev,
  };
  packages.push(entry);
  if (!entry.dev && incompatible(license)) problems.push(`${entry.name}@${entry.version} ${license}`);
}

packages.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));

const payload = {
  generatedAt: new Date().toISOString(),
  copyright: COPYRIGHT,
  codeLicense: "Apache-2.0",
  docsLicense: "CC-BY-4.0",
  packages: packages.map(({ dev, ...item }) => item),
};

mkdirSync(path.join(root, "src", "generated"), { recursive: true });
writeFileSync(path.join(root, "src", "generated", "third-party-notices.json"), `${JSON.stringify(payload, null, 2)}\n`);

const notice = [
  "OSPO in a Bottle",
  COPYRIGHT,
  "",
  "This product includes software developed for OSPO in a Bottle.",
  "The application code is licensed under the Apache License, Version 2.0.",
  "The documentation in docs/ is licensed under CC BY 4.0.",
  "",
  "Third-party components are listed in THIRD_PARTY_NOTICES.md.",
  "",
].join("\n");
writeFileSync(path.join(root, "NOTICE"), notice);

const spdxId = "SPDX-License-" + "Identifier";
const spdxCopyright = "SPDX-File" + "CopyrightText";
const lines = [
  `<!-- ${spdxCopyright}: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->`,
  `<!-- ${spdxId}: Apache-2.0 -->`,
  "",
  "# Third-party notices",
  "",
  COPYRIGHT,
  "",
  "The application code is licensed under the Apache License 2.0.",
  "The documentation in `docs/` is licensed under CC BY 4.0.",
  "",
  "This file is generated by `npm run licenses:generate` from installed packages under `node_modules`.",
  "Packages marked dev are development tools. Uninstalled optional packages for other operating systems are omitted.",
  "",
  "| Package | Version | License | Copyright | Group |",
  "| --- | --- | --- | --- | --- |",
  ...packages.map(
    (item) =>
      `| ${item.name} | ${item.version} | ${item.license} | ${item.copyright.replace(/\|/g, "/")} | ${item.group} |`,
  ),
  "",
];

for (const item of packages) {
  lines.push(`## ${item.name} ${item.version}`, "");
  lines.push(`License: ${item.license}`, "");
  lines.push(item.copyright || "Copyright notice unavailable.", "");
  if (item.licenseText) {
    lines.push("```", fence(item.licenseText), "```", "");
  }
}

writeFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), lines.join("\n"));

if (problems.length > 0) {
  console.error("Apache-2.0 incompatible production licenses:");
  for (const item of problems) console.error(`- ${item}`);
  process.exit(1);
}

const checked = packages.filter((item) => /(^|[^A-Z])(MIT|BSD|ISC|APACHE)/i.test(item.license));
const empty = checked.filter((item) => !item.copyright);
console.log(`wrote ${packages.length} packages`);
console.log(`copyright checked ${checked.length}, empty ${empty.length}`);
console.log("Apache-2.0 compatibility: no GPL/AGPL/SSPL production licenses");
if (empty.length > 0) {
  for (const item of empty) console.error(`missing copyright: ${item.name}@${item.version} ${item.license}`);
  process.exit(1);
}
