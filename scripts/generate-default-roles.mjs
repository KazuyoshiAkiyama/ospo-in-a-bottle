// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

const root = path.resolve(import.meta.dirname, "..");
const defaults = parse(readFileSync(path.join(root, "config", "roles.yaml"), "utf8"));
writeFileSync(path.join(root, "src", "generated", "default-roles.json"), `${JSON.stringify(defaults, null, 2)}\n`);
