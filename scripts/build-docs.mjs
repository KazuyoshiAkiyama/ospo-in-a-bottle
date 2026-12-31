// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, cpSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docsDir = path.join(root, "docs");
const outDir = path.join(root, "docs-site");
const COPYRIGHT = "Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>";

const pages = [
  { file: "index.md", href: "index.html" },
  { file: "setup-guide.md", href: "setup-guide.html" },
  { file: "user-guide.md", href: "user-guide.html" },
  { file: "admin-guide.md", href: "admin-guide.html" },
  { file: "licenses.md", href: "licenses.html" },
];

// English lives in docs/en/ and is published at the site root.
// Japanese lives in docs/ and is published under ja/.
const locales = {
  en: {
    code: "en",
    sourceDir: path.join(docsDir, "en"),
    outSubdir: "",
    titles: {
      "index.md": "Documentation",
      "setup-guide.md": "Setup guide",
      "user-guide.md": "User guide",
      "admin-guide.md": "Admin guide",
      "licenses.md": "Third-party licenses",
    },
    demoTitle: "Live demo",
    skip: "Skip to content",
    navLabel: "Documentation",
    theme: "Switch appearance",
    langLabel: "Language",
    footerLicense: "The documentation in docs/ is licensed under CC BY 4.0. The code is licensed under the Apache License 2.0.",
    noticesMissing: "<p>THIRD_PARTY_NOTICES.md is missing.</p>",
  },
  ja: {
    code: "ja",
    sourceDir: docsDir,
    outSubdir: "ja",
    titles: {
      "index.md": "文書の入口",
      "setup-guide.md": "セットアップガイド",
      "user-guide.md": "利用者ガイド",
      "admin-guide.md": "管理者ガイド",
      "licenses.md": "サードパーティライセンス",
    },
    demoTitle: "ライブデモ",
    skip: "本文へ",
    navLabel: "文書",
    theme: "表示を切り替える",
    langLabel: "言語",
    footerLicense: "ドキュメント（docs/）は CC BY 4.0 です。コードは Apache License 2.0 です。",
    noticesMissing: "<p>THIRD_PARTY_NOTICES.md がありません。</p>",
  },
};

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function makeInline(locale) {
  return function inline(text) {
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, href) => {
      const [file, anchor] = href.split("#");
      const page = pages.find((item) => item.file === file);
      let target = page ? page.href + (anchor ? `#${anchor}` : "") : href;
      if (locale.code === "ja") {
        if (target === "THIRD_PARTY_NOTICES.md" || target === "LICENSE") target = `../${target}`;
        if (/^\.?\/?demo\/?$/.test(target)) target = "../demo/?lang=ja";
      }
      return `<a href="${target}">${label}</a>`;
    });
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    return html;
  };
}

function renderMarkdown(source, locale) {
  const inline = makeInline(locale);
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("<!--")) {
      i += 1;
      continue;
    }
    if (line.startsWith("```")) {
      const code = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      i += 1;
      continue;
    }
    if (/^\|.+\|$/.test(line) && i + 1 < lines.length && /^\|[\s|:-]+\|$/.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const rows = [];
      while (i < lines.length && /^\|.+\|$/.test(lines[i])) {
        rows.push(lines[i]);
        i += 1;
      }
      const body = rows.filter((row) => !(/^\|[\s|:-]+\|$/.test(row) && row.includes("-")));
      const cells = body.map((row) => row.slice(1, -1).split("|").map((cell) => cell.trim()));
      const [head, ...rest] = cells;
      html.push("<table><thead><tr>" + head.map((cell) => `<th>${inline(cell)}</th>`).join("") + "</tr></thead><tbody>");
      for (const row of rest) html.push("<tr>" + row.map((cell) => `<td>${inline(cell)}</td>`).join("") + "</tr>");
      html.push("</tbody></table>");
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      html.push(`<h${level} id="${heading[2].toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replace(/ /g, "-")}">${inline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    if (/^\d+\.\s+/.test(line) || /^[-*]\s+/.test(line)) {
      const ordered = /^\d+\.\s+/.test(line);
      html.push(ordered ? "<ol>" : "<ul>");
      while (i < lines.length && (ordered ? /^\d+\.\s+/.test(lines[i]) : /^[-*]\s+/.test(lines[i]))) {
        html.push(`<li>${inline(lines[i].replace(ordered ? /^\d+\.\s+/ : /^[-*]\s+/, ""))}</li>`);
        i += 1;
      }
      html.push(ordered ? "</ol>" : "</ul>");
      continue;
    }
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const para = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s+|```|\|.+\||\d+\.\s+|[-*]\s+)/.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    html.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return html.join("\n");
}

function noticesTable(locale) {
  const file = path.join(root, "THIRD_PARTY_NOTICES.md");
  if (!existsSync(file)) return locale.noticesMissing;
  return renderMarkdown(readFileSync(file, "utf8"), locale);
}

function layout(locale, title, body, current) {
  const prefix = locale.code === "ja" ? "../" : "";
  const nav = [
    ...pages.map((page) => ({ href: page.href, title: locale.titles[page.file] })),
    { href: `${prefix}demo/?lang=${locale.code}`, title: locale.demoTitle, demo: true },
  ]
    .map((page) => `<a href="${page.href}"${page.href === current ? ' aria-current="page"' : ""}>${page.title}</a>`)
    .join("");
  const enHref = locale.code === "ja" ? `../${current}` : current;
  const jaHref = locale.code === "ja" ? current : `ja/${current}`;
  const langSwitch = `<nav class="lang" aria-label="${locale.langLabel}">` +
    `<a href="${enHref}" hreflang="en" lang="en"${locale.code === "en" ? ' aria-current="true"' : ""}>EN</a>` +
    `<span aria-hidden="true">/</span>` +
    `<a href="${jaHref}" hreflang="ja" lang="ja"${locale.code === "ja" ? ' aria-current="true"' : ""}>日本語</a>` +
    `<a class="demo-link" href="${prefix}demo/?lang=${locale.code}">${locale.demoTitle}</a></nav>`;
  return `<!doctype html>
<html lang="${locale.code}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · OSPO in a Bottle</title>
  <link rel="alternate" hreflang="en" href="${enHref}">
  <link rel="alternate" hreflang="ja" href="${jaHref}">
  <link rel="icon" type="image/svg+xml" href="${prefix}icon.svg">
  <link rel="icon" href="${prefix}favicon.ico" sizes="any">
  <link rel="apple-touch-icon" href="${prefix}apple-touch-icon.png">
  <link rel="stylesheet" href="${prefix}site.css">
  <script>
    (function () {
      try {
        var stored = localStorage.getItem("ospo-docs-theme");
        var pref = stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
        var dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.dataset.theme = dark ? "dark" : "light";
        document.documentElement.dataset.themePref = pref;
      } catch (e) {}
    })();
  </script>
</head>
<body>
  <a class="skip" href="#main">${locale.skip}</a>
  <div class="shell">
    <aside>
      <p class="brand"><img src="${prefix}icon.svg" alt="" width="32" height="32">OSPO in a Bottle</p>
      <nav aria-label="${locale.navLabel}">${nav}</nav>
    </aside>
    <div class="content">
      <header>
        ${langSwitch}
        <button type="button" id="theme-toggle">${locale.theme}</button>
      </header>
      <main id="main">${body}</main>
      <footer>
        <p>${COPYRIGHT}</p>
        <p>${locale.footerLicense}</p>
        <p><a href="licenses.html">${locale.titles["licenses.md"]}</a> · <a href="${prefix}THIRD_PARTY_NOTICES.md">THIRD_PARTY_NOTICES.md</a></p>
      </footer>
    </div>
  </div>
  <script src="${prefix}site.js"></script>
</body>
</html>
`;
}

const css = `
:root { color-scheme: light; --bg:#f2f2f7; --surface:#fff; --label:#111; --muted:#636366; --line:rgba(60,60,67,.18); --accent:#0055d4; }
html[data-theme="dark"] { color-scheme: dark; --bg:#161618; --surface:#1c1c1e; --label:#f5f5f7; --muted:#a1a1a6; --line:rgba(255,255,255,.12); --accent:#0a84ff; }
* { box-sizing: border-box; }
body { margin:0; font: 17px/1.5 -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Segoe UI", sans-serif; background:var(--bg); color:var(--label); }
.skip { position:absolute; left:-999px; }
.skip:focus { left:8px; top:8px; background:var(--surface); padding:8px; }
.shell { display:grid; grid-template-columns: 240px minmax(0,1fr); min-height:100vh; }
aside { background:var(--surface); border-right:1px solid var(--line); padding:24px 16px; }
.brand { display:flex; align-items:center; gap:8px; font-weight:700; margin:0 0 16px; }
.brand img { width:32px; height:32px; image-rendering:pixelated; }
nav { display:grid; gap:8px; }
nav a, footer a, main a { color:var(--accent); text-decoration:none; }
nav a[aria-current="page"] { font-weight:700; }
.content { padding:24px; }
header { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px; }
header .lang { display:flex; align-items:center; gap:8px; margin-right:auto; }
header .lang a[aria-current="true"] { font-weight:700; color:var(--label); }
header .lang .demo-link { margin-left:12px; }
button { min-height:44px; border:0; border-radius:12px; padding:0 14px; background:var(--surface); color:var(--label); }
main, footer { max-width: 860px; }
table { width:100%; border-collapse: collapse; margin: 16px 0; background:var(--surface); }
th, td { border-bottom:1px solid var(--line); text-align:left; padding:8px; vertical-align:top; }
pre { overflow:auto; background:var(--surface); padding:12px; border-radius:12px; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .92em; }
footer { margin-top:32px; color:var(--muted); }
@media (max-width: 800px) { .shell { grid-template-columns: 1fr; } aside { border-right:0; border-bottom:1px solid var(--line); } }
`;

const js = `
const order = ["system", "light", "dark"];
document.getElementById("theme-toggle")?.addEventListener("click", () => {
  const current = document.documentElement.dataset.themePref || "system";
  const next = order[(order.indexOf(current) + 1) % order.length];
  localStorage.setItem("ospo-docs-theme", next);
  const dark = next === "dark" || (next === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themePref = next;
});
`;

mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, ".nojekyll"), "");
writeFileSync(path.join(outDir, "site.css"), css);
writeFileSync(path.join(outDir, "site.js"), js);

const missing = [];
const outputs = [];
for (const locale of Object.values(locales)) {
  const localeOut = path.join(outDir, locale.outSubdir);
  mkdirSync(localeOut, { recursive: true });
  for (const page of pages) {
    const outHref = path.posix.join(locale.outSubdir, page.href);
    outputs.push(outHref);
    const sourcePath = path.join(locale.sourceDir, page.file);
    if (!existsSync(sourcePath)) {
      missing.push(path.relative(root, sourcePath));
      continue;
    }
    let body = renderMarkdown(readFileSync(sourcePath, "utf8"), locale);
    if (page.file === "licenses.md") body += noticesTable(locale);
    writeFileSync(path.join(localeOut, page.href), layout(locale, locale.titles[page.file], body, page.href));
  }
}

if (existsSync(path.join(root, "THIRD_PARTY_NOTICES.md"))) {
  cpSync(path.join(root, "THIRD_PARTY_NOTICES.md"), path.join(outDir, "THIRD_PARTY_NOTICES.md"));
}
for (const name of ["icon.svg", "favicon.ico", "apple-touch-icon.png"]) {
  const source = path.join(root, "public", name);
  if (existsSync(source)) cpSync(source, path.join(outDir, name));
  else missing.push(`public/${name}`);
}
if (existsSync(path.join(docsDir, "LICENSE"))) {
  cpSync(path.join(docsDir, "LICENSE"), path.join(outDir, "LICENSE"));
}

const demoOut = path.join(outDir, "demo");
if (missing.length === 0) {
  execFileSync(process.execPath, [path.join(root, "scripts", "build-static-demo.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
}
if (!existsSync(path.join(demoOut, "index.html")) || !existsSync(path.join(demoOut, "_next", "static"))) {
  missing.push("demo/index.html (_next static export)");
}

function linkExists(fromDir, target) {
  const resolved = path.resolve(fromDir, target);
  if (!resolved.startsWith(outDir)) return false;
  if (existsSync(resolved)) return true;
  return existsSync(path.join(resolved, "index.html"));
}

const htmlFiles = [...outputs];
for (const href of htmlFiles) {
  const file = path.join(outDir, href);
  if (!existsSync(file)) {
    missing.push(href);
    continue;
  }
  const html = readFileSync(file, "utf8");
  const fromDir = path.dirname(file);
  for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target = match[1].split(/[?#]/)[0];
    if (!target) continue;
    if (match[1].startsWith("http") || match[1].startsWith("#") || match[1].startsWith("mailto:")) continue;
    if (target.startsWith("/")) {
      missing.push(`${href} -> ${target}`);
      continue;
    }
    if (!linkExists(fromDir, target)) missing.push(`${href} -> ${target}`);
  }
}

if (missing.length > 0) {
  console.error("docs build failed:");
  for (const item of missing) console.error(`- ${item}`);
  process.exit(1);
}

console.log(`built ${outputs.length} pages (en + ja) and demo into docs-site`);
