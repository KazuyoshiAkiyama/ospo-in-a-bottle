// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import path from "node:path";
import { pathToFileURL } from "node:url";
import { listDatabaseCopies, restoreDatabase } from "../server/backup";
import { readAllConfig } from "../server/config-check";
import { init } from "./init";
import { closeDatabase, databasePath, readyDatabase } from "../server/db";

const USAGE = `usage: ospo <command>

  start             update the database and run the server
  migrate           update the database and stop
  init              write the files for your organization to a tar archive on standard output
  check             check the files in OSPO_ORG_DIR
  version           print the version
  restore           list the copies of the database
  restore <copy>    put a copy in place of the database; stop the app and litestream first
`;

async function run([command, ...args]: string[]): Promise<number> {
  switch (command) {
    case "start":
      readAllConfig();
      await migrate();
      process.env.PORT ||= "3000";
      process.env.HOSTNAME = "0.0.0.0";
      await import(pathToFileURL(path.resolve("server.js")).href);
      return 0;
    case "migrate":
      await migrate();
      return 0;
    case "init":
      return init(args);
    case "check":
      if (readAllConfig().length > 0) return 1;
      console.log("the settings are correct");
      return 0;
    case "version":
      console.log(process.env.OSPO_VERSION || "dev");
      return 0;
    case "restore":
      return restore(args[0]);
    default:
      process.stderr.write(USAGE);
      return command === "help" || command === "--help" ? 0 : 2;
  }
}

async function migrate(): Promise<void> {
  await readyDatabase();
  closeDatabase();
}

function restore(copy: string | undefined): number {
  const file = databasePath();
  if (!copy) {
    for (const { name, bytes, createdAt } of listDatabaseCopies(file)) console.log(`${createdAt}  ${bytes}  ${name}`);
    return 0;
  }
  const replaced = restoreDatabase(file, copy);
  console.log(`restored ${file} from ${copy}`);
  if (replaced) console.log(`the previous database is ${replaced}`);
  return 0;
}

run(process.argv.slice(2)).then(
  (code) => {
    if (code !== 0) process.exit(code);
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
