<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Security policy

## Report a vulnerability

Do not open a public issue. On the repository page on GitHub, open **Security**, and choose **Report a vulnerability**. Only the maintainers can read the report.

Include these points:

- The version. To print it, run `docker compose exec app node dist/ospo.mjs version`. If it prints `dev`, you built the image yourself. Then give the output of `git rev-parse HEAD`.
- The steps that show the problem, and what an attacker gains.
- The settings that matter, without secrets or personal data.

The maintainers answer in the report, and publish an advisory with the fixed version.

## Supported versions

The latest release and the minor version before it receive security fixes.
