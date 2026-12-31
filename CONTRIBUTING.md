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

`npm test` needs a new build after `npm run dev`, because both write to `.next/`. To run one test file, use `npm run test:file tests/modules.test.ts`.

To open the app with sample data, run `OSPO_DEMO_MODE=true OSPO_SEED_DEMO=true DEV_LOGIN_PASSWORD=demo npm run dev`.

## Rules for every change

- Add a test for the behavior that you change.
- Write texts for users in Japanese and English.
- Put an SPDX header with your own name in each new file. The code is under Apache-2.0, and the documents are under CC-BY-4.0. `uvx reuse lint` checks the headers.
- Do not edit a file in `db/migrations/` that is already on `main`. Add a new one.
- Explain in the pull request why a new dependency is necessary.

## Add a module

A module adds pages, an API, permissions, a card on the home page, notifications, background jobs, or MCP tools. It becomes part of the official image after a review, and it is off until an organization turns it on. The app does not load modules from other places.

A module cannot add a type of request or a page of the static demo. To propose one of these, open an issue.

If a module is useful only inside your company, add it to a fork, build your own image, and write the name of that image in the `compose.yaml` of your organization. `api` in `manifest.ts` is the number of the module API: the types in `modules/types.ts` and `modules/server-types.ts`, and the functions that this page names. We raise it when a change breaks modules. The build of your fork then fails until you update your module, and the changelog says what to change. We update the modules in this repository in the same pull request.

This example adds a module named `books`. The folder [`modules/_template/`](modules/_template/) is a small module that works.

1. Copy the folder with `cp -r modules/_template modules/books`, and rename `template.test.tsx` to `books.test.tsx`.
2. Replace `template`, `Template`, and `ひな型` with the names of your module in the files, and put your own name in the SPDX headers. In `manifest.ts`, set `owner` to your GitHub account.
3. Register the module:

   | File | What to add |
   | --- | --- |
   | `modules/external.ts` | `import { manifest as books } from "./books/manifest";`, and `books` in the list |
   | `modules/routes.ts` | `import { routes as books } from "./books/routes";`, and `books` in the object |
   | `modules/services.ts` | `import { services as books } from "./books/services";`, and `books` in the object. If the module has no jobs, MCP tools, or work at the start, delete `services.ts` instead, and set `notices` to `{}` |
   | `config/plugins.yaml` | `books: false` under `modules` |
   | `config/roles.yaml` | Each permission of the module under `admin`. Add it also under `baseline` when every employee needs it, or under the other roles that need it. Then run `npm run roles:generate` |
   | `.github/CODEOWNERS` | `/modules/books/ @KazuyoshiAkiyama @your-account` |

4. Remove the cast in `permission.ts` that the comment there names.
5. Run the checks from [Set up](#set-up). `node scripts/try-module.mjs` does steps 1 to 4 in a temporary copy and shows that the example works. `tests/modules.test.ts` and `tests/capabilities.test.ts` name a step that you missed.
6. Open the module in a browser: add `OSPO_MODULES=books=on` to the command that starts the app with sample data, and sign in as `yamada@example.com` with the password `demo`.

### What a module can use

- **Paths**: `/books` and `/api/books`, and everything below them. List each route in `manifest.ts`, and write its handler in `routes.tsx`.
- **Sign-in**: The app checks the session, and refuses changes from other sites, before it calls your handler. Check the permission yourself with `requireCapability`. Put a route in `publicPages` or `publicApi` only when people without an account need it, and explain it in the pull request. The app does not refuse changes from other sites for `publicApi`.
- **Errors**: Throw `AppError` from `src/server/errors.ts` with a Japanese message, and add the English message to `errors` in `manifest.ts`.
- **Forms**: Write a client component that uses `useSend` and `SendResult` from `components/use-send.tsx`, and `useLocale` from `components/locale.tsx`. `safeHttpUrl` in `src/shared/safe-url.ts` checks an address that a person typed.
- **Database**: Use `sql` and `withTransaction` from `src/server/db.ts`. Add tables in `db/migrations/` with the next number, for example `032_books.sql`, and start each table name with `books_`. The tables exist even while the module is off. Do not write to the tables of other modules. `sql` returns a text that is valid JSON, such as `{}`, as an object, so convert a text that people typed before you show it.
- **Audit log**: When a change must be traceable, call `appendAudit` from `src/server/audit.ts` in the same transaction.
- **Home card**: Write `homeCard` in `routes.tsx`. It returns the title and the items, and the app draws the card for people who have the permission in `needs`.
- **Notifications**: List each type under `notices` in `manifest.ts` with its title in both languages, and start its name with `books-`. Send one with `sendModuleNotice` from `src/server/module-notices.ts`, after the transaction and not inside it. It goes to one person, or to everyone who has a permission through a role other than `admin`. A permission that is only under `baseline` or `admin` reaches nobody. Emails use the Japanese title. The home page shows only the five newest notifications, so send one only when a person must know something.
- **Jobs, MCP tools, and work at the start**: Export `services` from `modules/books/services.ts`. `enqueueJob` in `src/server/jobs.ts` adds a job that runs once within about 30 seconds, and `everyHours` repeats a job. Start the name of each job with `books-`. While the module is off, its jobs do not run. `modules/server-types.ts` describes the parts, and `modules/blog/services.ts` is an example with MCP tools.
- **Settings**: Read them from a file `config/books.yaml` with `readMergedSettings`, and add the file to `READERS` in `src/server/config-check.ts`. Secrets come only from environment variables.

### What the review checks

- The module solves a problem that several organizations have.
- Every page and API checks a permission, and the texts exist in both languages.
- The module sends no data to other services unless an administrator sets it up.
- The app works in the same way as before while the module is off.
- `owner` agrees to answer questions and fix defects in the module.

### When the owner leaves

If the owner stops or no longer answers, the maintainers of this repository take over the module. It stays in the image, and there is no date after which we remove it.

To hand over a module, open a pull request with these changes:

1. In `manifest.ts`, set `owner` to the new owner. When the maintainers take over, that is `KazuyoshiAkiyama`.
2. In `.github/CODEOWNERS`, replace the account of the old owner on the line of the module. When the maintainers take over, leave only `@KazuyoshiAkiyama`.
3. In the description, name the old and the new owner. The old owner approves the pull request if they still answer.

The names in the SPDX headers stay, because they show who wrote the code. Anyone can later ask to become the owner with the same steps, the old owner included.

## Report a vulnerability

Do not open an issue. Follow [SECURITY.md](SECURITY.md).
