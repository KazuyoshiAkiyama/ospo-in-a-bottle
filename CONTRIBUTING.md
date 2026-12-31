<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# Contribute

Fixes and modules are welcome as pull requests. Before you start a new module or a large change, open an issue and describe the problem that it solves.

## Set up

You need Node.js 22.

```bash
npm ci
npm run typecheck
npm run build
npm test
```

To run one test file, use `npm run test:file tests/modules.test.ts`.

To open the app with sample data, run `OSPO_DEMO_MODE=true OSPO_SEED_DEMO=true DEV_LOGIN_PASSWORD=demo npm run dev`.

## Rules for every change

- Add a test for the behavior that you change.
- Write texts for users in Japanese and English.
- Put an SPDX header with your own name in each new file. The code is under Apache-2.0, and the documents are under CC-BY-4.0. `uvx reuse lint` checks the headers.
- Do not edit a file in `db/migrations/` that is already on `main`. Add a new one.
- Explain in the pull request why a new dependency is necessary.

## Add a module

A module adds pages, an API, permissions, scheduled work, or MCP tools. It becomes part of the official image after a review, and it is off until an organization turns it on. The app does not load modules from other places.

This example adds a module named `books`. The folder [`modules/_template/`](modules/_template/) is a small module that works.

1. Copy the folder with `cp -r modules/_template modules/books`, and rename `template.test.tsx` to `books.test.tsx`.
2. Replace `template` with `books` in the files. In `manifest.ts`, set `owner` to your GitHub account.
3. Register the module:

   | File | What to add |
   | --- | --- |
   | `modules/external.ts` | `import { manifest as books } from "./books/manifest";`, and `books` in the list |
   | `modules/routes.ts` | `import { routes as books } from "./books/routes";`, and `books` in the object |
   | `config/plugins.yaml` | `books: false` under `modules` |
   | `config/roles.yaml` | Each permission of the module under `admin`, and under the other roles that need it. Then run `npm run roles:generate` |
   | `.github/CODEOWNERS` | `/modules/books/ @KazuyoshiAkiyama @your-account` |

4. Remove the cast in `routes.tsx` that the comment there names.
5. Run the checks from [Set up](#set-up). `tests/modules.test.ts` names a step that you missed.
6. Open the module in a browser: add `OSPO_MODULES=books=on` to the command that starts the app with sample data, and sign in as `yamada@example.com` with the password `demo`.

### What a module can use

- **Paths**: `/books` and `/api/books`, and everything below them. List each route in `manifest.ts`, and write its handler in `routes.tsx`.
- **Sign-in**: The app checks the session, and refuses changes from other sites, before it calls your handler. Check the permission yourself with `requireCapability`. Put a route in `publicPages` or `publicApi` only when people without an account need it, and explain it in the pull request. The app does not refuse changes from other sites for `publicApi`.
- **Database**: Use `sql` and `withTransaction` from `src/server/db.ts`. Add tables in `db/migrations/` with the next number, for example `032_books.sql`, and start each table name with `books_`. The tables exist even while the module is off. Do not write to the tables of other modules.
- **Jobs, MCP tools, and work at the start**: Export `services` from `modules/books/services.ts`, and register it in `modules/services.ts`. Start the name of each job with `books-`. While the module is off, its jobs do not run. `modules/server-types.ts` describes the parts, and `modules/articles/services.ts` is an example.
- **Settings**: Read them from a file `config/books.yaml` with `readMergedSettings`, and add the file to `READERS` in `src/server/config-check.ts`. Secrets come only from environment variables.

### What the review checks

- The module solves a problem that several organizations have.
- Every page and API checks a permission, and the texts exist in both languages.
- The module sends no data to other services unless an administrator sets it up.
- The app works in the same way as before while the module is off.
- `owner` agrees to answer questions and fix defects in the module.

## Report a vulnerability

Do not open an issue. Follow [SECURITY.md](SECURITY.md).
