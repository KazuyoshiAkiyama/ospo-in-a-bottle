// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { InsightSourceResult, ProjectInsightProvider } from "../types";
import { failed, getJson, skipped, type InsightDeps } from "./http";
import { isGithub, isGitlab, parseRepoUrl } from "./repo";

const execFileAsync = promisify(execFile);

async function defaultExec(file: string, args: string[]): Promise<string> {
  const result = await execFileAsync(file, args, { timeout: 20_000, maxBuffer: 2_000_000 });
  return result.stdout;
}

function missingCli(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ENOENT");
}

export function scorecardProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    id: "scorecard",
    async collect({ repoUrl }) {
      const ref = parseRepoUrl(repoUrl);
      if (!ref) return failed("scorecard", new Error("URLが不正です"));
      try {
        const body = (await getJson(fetchImpl, `https://api.securityscorecards.dev/projects/${ref.host}/${ref.path}`)) as {
          score?: number;
        };
        const score = typeof body.score === "number" ? body.score : null;
        return { source: "scorecard", ok: true, data: { score } };
      } catch (error) {
        return failed("scorecard", error);
      }
    },
  };
}

export function depsDevProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    id: "deps.dev",
    async collect({ repoUrl }) {
      const ref = parseRepoUrl(repoUrl);
      if (!ref) return failed("deps.dev", new Error("URLが不正です"));
      try {
        const project = encodeURIComponent(`${ref.host}/${ref.path}`);
        const body = (await getJson(fetchImpl, `https://api.deps.dev/v3/projects/${project}`)) as {
          license?: string;
          licenses?: string[];
        };
        const license = body.license ?? body.licenses?.[0] ?? null;
        return { source: "deps.dev", ok: true, data: { license } };
      } catch (error) {
        return failed("deps.dev", error);
      }
    },
  };
}

export function githubProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const token = deps.token ?? process.env.GITHUB_TOKEN ?? "";
  return {
    id: "github",
    async collect({ repoUrl }) {
      const ref = parseRepoUrl(repoUrl);
      if (!ref || !isGithub(ref)) return skipped("github", "GitHub のリポジトリではありません");
      try {
        const headers: Record<string, string> = { "user-agent": "ospo-in-a-bottle" };
        if (token) headers.authorization = `Bearer ${token}`;
        const body = (await getJson(fetchImpl, `https://api.github.com/repos/${ref.owner}/${ref.repo}`, headers)) as {
          pushed_at?: string;
          license?: { spdx_id?: string } | null;
        };
        return {
          source: "github",
          ok: true,
          data: { lastActivityAt: body.pushed_at ?? null, license: body.license?.spdx_id ?? null },
        };
      } catch (error) {
        return failed("github", error);
      }
    },
  };
}

export function gitlabProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    id: "gitlab",
    async collect({ repoUrl }) {
      const ref = parseRepoUrl(repoUrl);
      if (!ref || !isGitlab(ref)) return skipped("gitlab", "GitLab のリポジトリではありません");
      try {
        const body = (await getJson(fetchImpl, `https://gitlab.com/api/v4/projects/${encodeURIComponent(ref.path)}`)) as {
          last_activity_at?: string;
        };
        return { source: "gitlab", ok: true, data: { lastActivityAt: body.last_activity_at ?? null } };
      } catch (error) {
        return failed("gitlab", error);
      }
    },
  };
}

export function osvProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    id: "osv",
    async collect({ repoUrl }) {
      const ref = parseRepoUrl(repoUrl);
      if (!ref || (!isGithub(ref) && !isGitlab(ref))) return skipped("osv", "脆弱性を問い合わせる対象ではありません");
      const purl = isGithub(ref) ? `pkg:github/${ref.owner}/${ref.repo}` : `pkg:gitlab/${ref.path}`;
      try {
        const response = await fetchImpl("https://api.osv.dev/v1/query", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ package: { purl } }),
        });
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { vulns?: OsvVuln[] };
        return { source: "osv", ok: true, data: { vulnerabilities: (body.vulns ?? []).map(readVuln) } };
      } catch (error) {
        return failed("osv", error);
      }
    },
  };
}

type OsvVuln = {
  id?: string;
  severity?: { type?: string; score?: string }[];
  database_specific?: { severity?: string };
};

function readVuln(vuln: OsvVuln): { id: string; severity: string; cvss: number | null } {
  const rating = String(vuln.database_specific?.severity ?? "").toUpperCase();
  let cvss: number | null = null;
  for (const item of vuln.severity ?? []) {
    const score = String(item.score ?? "");
    const numeric = Number(score);
    if (Number.isFinite(numeric)) cvss = numeric;
  }
  return { id: String(vuln.id ?? ""), severity: rating, cvss };
}

async function detectLicense(
  id: "licensee" | "scancode",
  repoUrl: string,
  deps: InsightDeps,
): Promise<InsightSourceResult> {
  const exec = deps.exec ?? defaultExec;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const ref = parseRepoUrl(repoUrl);
  try {
    await exec(id, ["--version"]);
  } catch (error) {
    if (missingCli(error)) {
      return {
        source: id,
        ok: true,
        skipped: true,
        data: { available: false, license: null, note: `${id} がインストールされていません` },
      };
    }
    return failed(id, error);
  }
  if (!ref || !isGithub(ref)) {
    return { source: id, ok: true, skipped: true, data: { available: true, license: null, note: "ライセンスファイルを取得できる対象ではありません" } };
  }
  let text = "";
  for (const name of ["LICENSE", "LICENSE.md", "COPYING"]) {
    const response = await fetchImpl(`https://raw.githubusercontent.com/${ref.owner}/${ref.repo}/HEAD/${name}`);
    if (response.ok) {
      text = await response.text();
      break;
    }
  }
  if (!text) return { source: id, ok: true, data: { available: true, license: null, note: "ライセンスファイルが見つかりません" } };
  const dir = await mkdtemp(path.join(tmpdir(), "ospo-license-"));
  try {
    await writeFile(path.join(dir, "LICENSE"), text);
    const stdout =
      id === "licensee"
        ? await exec("licensee", ["detect", "--json", dir])
        : await exec("scancode", ["--license", "--json-pp", "-", dir]);
    const parsed = JSON.parse(stdout) as {
      licenses?: { spdx_id?: string; key?: string }[];
      license_detections?: { license_expression_spdx?: string }[];
    };
    const license = parsed.licenses?.[0]?.spdx_id || parsed.licenses?.[0]?.key || parsed.license_detections?.[0]?.license_expression_spdx || null;
    return { source: id, ok: true, data: { available: true, license, note: "" } };
  } catch (error) {
    return failed(id, error);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function licenseeProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  return { id: "licensee", collect: ({ repoUrl }) => detectLicense("licensee", repoUrl, deps) };
}

export function scancodeProvider(deps: InsightDeps = {}): ProjectInsightProvider {
  return { id: "scancode", collect: ({ repoUrl }) => detectLicense("scancode", repoUrl, deps) };
}

export function defaultInsightProviders(deps: InsightDeps = {}): ProjectInsightProvider[] {
  return [
    scorecardProvider(deps),
    depsDevProvider(deps),
    githubProvider(deps),
    licenseeProvider(deps),
    scancodeProvider(deps),
    osvProvider(deps),
    gitlabProvider(deps),
  ];
}
