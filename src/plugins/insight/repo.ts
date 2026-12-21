// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
export type RepoRef = {
  host: string;
  path: string;
  owner: string;
  repo: string;
};

export function parseRepoUrl(repoUrl: string): RepoRef | null {
  try {
    const url = new URL(repoUrl);
    const path = url.pathname.replace(/^\/+/, "").replace(/\.git$/, "").replace(/\/+$/, "");
    if (!url.hostname || !path) return null;
    const parts = path.split("/").filter(Boolean);
    return {
      host: url.hostname.toLowerCase(),
      path,
      owner: parts[0] ?? "",
      repo: parts[1] ?? parts[0] ?? "",
    };
  } catch {
    return null;
  }
}

export function isGithub(ref: RepoRef): boolean {
  return ref.host === "github.com" && ref.owner !== "" && ref.repo !== "";
}

export function isGitlab(ref: RepoRef): boolean {
  return ref.host === "gitlab.com" && ref.path.includes("/");
}
