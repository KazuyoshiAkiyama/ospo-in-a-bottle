// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { manifests, type ModuleFlags, type ModuleId } from "../../modules/manifests";
import { readDefaultSettings } from "../server/config-files";
import { checkDependencies } from "../server/modules";

const PRESETS: Record<string, readonly ModuleId[]> = {
  intake: ["community"],
  requests: ["community", "requests"],
};
const TLS = ["auto", "files", "proxy"] as const;
type Tls = (typeof TLS)[number];

const USAGE = `usage: ospo init --preset <name> [options] > ospo.tar

  --preset intake      the guide, inquiries, and the community
  --preset requests    intake, and requests, projects, qualifications, and training
  --with <modules>     turn more modules on, for example --with events,blog
  --without <modules>  turn modules off
  --tls auto           Caddy gets a certificate from a public authority (default)
  --tls files          Caddy uses certs/cert.pem and certs/key.pem
  --tls proxy          no Caddy; your reverse proxy sends requests to 127.0.0.1:3000
  --image <name:tag>   the container image to run

modules: ${manifests.map(({ id }) => id).join(", ")}
`;

export function init(args: string[]): number {
  let files: Record<string, string>;
  try {
    files = organizationFiles(args, process.env.OSPO_VERSION);
    if (process.stdout.isTTY) throw new Error("the output is a tar archive. Send it to a file or to tar -x");
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    return 2;
  }
  const directory = mkdtempSync(path.join(tmpdir(), "ospo-init-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(directory, name)), { recursive: true });
      writeFileSync(path.join(directory, name), text);
    }
    const tar = spawnSync("tar", ["-c", "-f", "-", "-C", directory, ...new Set(Object.keys(files).map((name) => name.split("/")[0]))], {
      stdio: ["ignore", "inherit", "inherit"],
    });
    if (tar.error) throw tar.error;
    return tar.status ?? 1;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function organizationFiles(args: string[], version: string | undefined): Record<string, string> {
  const { values } = parseArgs({
    args,
    options: {
      preset: { type: "string" },
      with: { type: "string", multiple: true, default: [] },
      without: { type: "string", multiple: true, default: [] },
      tls: { type: "string", default: "auto" },
      image: { type: "string" },
    },
  });
  if (!values.preset || !Object.hasOwn(PRESETS, values.preset)) throw new Error(`--preset must be one of ${Object.keys(PRESETS).join(", ")}`);
  const tls = TLS.find((name) => name === values.tls);
  if (!tls) throw new Error(`--tls must be one of ${TLS.join(", ")}`);
  const image = values.image ?? (version && version !== "dev" ? `ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle:${version}` : undefined);
  if (!image) throw new Error("this build has no version. Set --image");
  if (!/^[\w.:/@-]+$/.test(image)) throw new Error(`--image is not an image name: ${image}`);

  const on = new Set<string>(PRESETS[values.preset]);
  for (const id of moduleIds(values.with)) on.add(id);
  for (const id of moduleIds(values.without)) on.delete(id);
  checkDependencies(Object.fromEntries(manifests.map(({ id }) => [id, on.has(id)])));

  return {
    "compose.yaml": compose(image, tls),
    ".env.example": environment(),
    ".gitignore": ".env\n/data/\n/certs/\n",
    ".github/dependabot.yml": DEPENDABOT,
    ".github/workflows/check.yml": CHECK_WORKFLOW,
    "README.md": readme(image, tls),
    "org/config/plugins.yaml": modulesFile(on),
    "org/config/auth.yaml": AUTH,
    "org/config/site.yaml": SITE,
  };
}

function modulesFile(on: ReadonlySet<string>): string {
  const { modules: defaults } = readDefaultSettings("plugins.yaml") as { modules: ModuleFlags };
  const lines = manifests.map(({ id, label, dependsOn }) => {
    const needs = dependsOn.length > 0 ? `. Needs ${dependsOn.join(" and ")}.` : "";
    const value = on.has(id) === defaults[id] ? `# ${id}: ${defaults[id]} is the default` : `${id}: ${on.has(id)}`;
    return `  # ${label.en}${needs}\n  ${value}\n`;
  });
  return `# false removes the module from the menu, and stops its pages, API, and scheduled jobs. Its data and permissions stay.\nmodules:\n${lines.join("")}`;
}

function moduleIds(lists: string[]): string[] {
  const ids = lists.flatMap((list) => list.split(",")).map((id) => id.trim()).filter(Boolean);
  const unknown = ids.find((id) => !manifests.some((manifest) => manifest.id === id));
  if (unknown) throw new Error(`there is no module named ${unknown}`);
  return ids;
}

function compose(image: string, tls: Tls): string {
  const caddy = tls !== "proxy";
  return `services:
  # Prepares the folders, and copies the Litestream${caddy ? " and Caddy" : ""} files of this version out of the image.
  data-init:
    image: ${image}
    user: "0:0"
    entrypoint: ["/bin/sh", "-ec"]
    command:
      - |
        mkdir -p /data/archives /data/litestream /data/training
        chown -R 1000:1000 /data
        cp /app/deploy/litestream/* /litestream/${caddy ? "\n        cp /app/deploy/caddy/* /caddy/" : ""}
    volumes:
      - ./data:/data
      - litestream_config:/litestream
${caddy ? "      - caddy_site:/caddy\n" : ""}    restart: "no"

  app:
    image: ${image}
    env_file: .env
    environment:
      APP_BASE_URL: \${APP_BASE_URL:?set APP_BASE_URL in .env}
      # Empty on purpose. Only litestream needs these keys.
      LITESTREAM_ACCESS_KEY_ID: ""
      LITESTREAM_SECRET_ACCESS_KEY: ""
${caddy ? "" : '    ports:\n      - "127.0.0.1:3000:3000"\n'}    volumes:
      - ./data:/data
      - ./org:/org:ro
    depends_on:
      data-init:
        condition: service_completed_successfully
    restart: unless-stopped

  litestream:
    image: litestream/litestream:0.3.13
    entrypoint: ["/bin/sh", "/etc/litestream/run.sh"]
    environment:
      LITESTREAM_BUCKET: \${LITESTREAM_BUCKET:-}
      LITESTREAM_PATH: \${LITESTREAM_PATH:-ospo}
      LITESTREAM_ENDPOINT: \${LITESTREAM_ENDPOINT:-}
      LITESTREAM_REGION: \${LITESTREAM_REGION:-us-east-1}
      LITESTREAM_ACCESS_KEY_ID: \${LITESTREAM_ACCESS_KEY_ID:-}
      LITESTREAM_SECRET_ACCESS_KEY: \${LITESTREAM_SECRET_ACCESS_KEY:-}
      LITESTREAM_FORCE_PATH_STYLE: \${LITESTREAM_FORCE_PATH_STYLE:-false}
    volumes:
      - ./data:/data
      - \${OSPO_BACKUP_DIR:-./data/litestream}:/backup
      - litestream_config:/etc/litestream:ro
    depends_on:
      data-init:
        condition: service_completed_successfully
      app:
        condition: service_started
    restart: unless-stopped

  # Copies the training files next to the database copy. Litestream copies only the database.
  files:
    image: rclone/rclone:1.71
    entrypoint: ["/bin/sh", "/etc/litestream/files.sh"]
    environment:
      LITESTREAM_BUCKET: \${LITESTREAM_BUCKET:-}
      LITESTREAM_PATH: \${LITESTREAM_PATH:-ospo}
      LITESTREAM_ENDPOINT: \${LITESTREAM_ENDPOINT:-}
      LITESTREAM_REGION: \${LITESTREAM_REGION:-us-east-1}
      LITESTREAM_ACCESS_KEY_ID: \${LITESTREAM_ACCESS_KEY_ID:-}
      LITESTREAM_SECRET_ACCESS_KEY: \${LITESTREAM_SECRET_ACCESS_KEY:-}
      LITESTREAM_FORCE_PATH_STYLE: \${LITESTREAM_FORCE_PATH_STYLE:-false}
    volumes:
      - ./data:/data
      - \${OSPO_BACKUP_DIR:-./data/litestream}:/backup
      - litestream_config:/etc/litestream:ro
    depends_on:
      data-init:
        condition: service_completed_successfully
    restart: unless-stopped
${caddy ? `
  caddy:
    image: caddy:2-alpine
    ports:
      - "80:80"
      - "443:443"
    environment:
      OSPO_SITE: \${APP_BASE_URL}
${tls === "files" ? "      OSPO_TLS: tls /certs/cert.pem /certs/key.pem\n" : ""}    volumes:
      - caddy_site:/etc/caddy:ro
      - caddy_data:/data
      - caddy_config:/config
${tls === "files" ? "      - ./certs:/certs:ro\n" : ""}    depends_on:
      - app
    restart: unless-stopped
` : ""}
volumes:
  litestream_config:
${caddy ? "  caddy_site:\n  caddy_data:\n  caddy_config:\n" : ""}`;
}

function environment(): string {
  return `# Copy this file to .env, and fill in the values. Never commit .env.

# The address that employees open, for example https://ospo.example.com, without a slash at the end.
APP_BASE_URL=

# The first administrator. The app reads it only while it has no users.
OSPO_BOOTSTRAP_ADMIN_EMAIL=

# The client secret of your identity provider. The other sign-in values are in org/config/auth.yaml.
OIDC_CLIENT_SECRET=

# Where Litestream copies the database. Set one of them. Otherwise the copy is on the same disk as the database,
# and a disk failure loses both.
# The absolute path of a folder on another disk:
OSPO_BACKUP_DIR=
# Or S3-compatible object storage:
LITESTREAM_BUCKET=
LITESTREAM_PATH=ospo
LITESTREAM_ENDPOINT=
LITESTREAM_REGION=us-east-1
LITESTREAM_ACCESS_KEY_ID=
LITESTREAM_SECRET_ACCESS_KEY=
LITESTREAM_FORCE_PATH_STYLE=false

# Email. To use it, also add "adapters: { notifier: smtp }" to org/config/plugins.yaml.
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=

# A token for the GitHub API raises the limit for project metrics.
GITHUB_TOKEN=
`;
}

const AUTH = `provider: oidc
oidc:
  issuer: ""
  clientId: ""
  # The first sign-in registers people with these email domains, for example [example.com], with the basic permissions only.
  # While the list is empty, only registered users can sign in.
  allowedDomains: []
`;

const SITE = `name:
  ja: "OSPO"
  en: "OSPO"
`;

const DEPENDABOT = `version: 2
updates:
  - package-ecosystem: docker-compose
    directory: /
    schedule:
      interval: weekly
`;

const CHECK_WORKFLOW = `name: Check
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Check the settings with the image in compose.yaml
        run: |
          cp .env.example .env
          docker compose run --rm --no-deps app check
        env:
          APP_BASE_URL: https://ospo.example.com
`;

function readme(image: string, tls: Tls): string {
  const steps = [
    "Copy `.env.example` to `.env`, and fill in the values. Keep a copy of `.env` in the secret store of your company, because Git does not hold it.",
    "Write `issuer`, `clientId`, and `allowedDomains` in `org/config/auth.yaml`. Register the redirect URL `<APP_BASE_URL>/api/auth/oidc/callback` with your identity provider.",
    ...(tls === "files" ? ["Put your certificate in `certs/cert.pem` and its key in `certs/key.pem`."] : []),
    ...(tls === "proxy" ? ["Send requests from your reverse proxy to `127.0.0.1:3000`, and keep the `Host` header."] : []),
    "Check the settings. See the command below.",
    "Run `docker compose up -d`, and open the address in `APP_BASE_URL`.",
  ];
  return `# OSPO portal

This repository holds only the settings, the texts, and the compose file of your organization. The app is in the image \`${image}\`.

## Start

${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}

## Change something

- \`org/config/\` holds the settings that differ from the defaults. A value that you do not write follows the default of the version that you run.
- \`org/content/ja/\` and \`org/content/en/\` hold the guide pages that you change, for example \`50-policy.md\`.

Check the files, and then restart the app:

\`\`\`bash
docker compose run --rm --no-deps app check
docker compose restart app
\`\`\`

After a change in \`.env\` or \`compose.yaml\`, run \`docker compose up -d\` instead of the restart.

## Update

Dependabot opens a pull request for each new version of the images, and the workflow in \`.github/workflows/check.yml\` checks your settings with the new version.

1. Read "Before you update" in the changelog of the new version.
2. Change the version of the image in \`compose.yaml\`. It is there twice.
3. Run \`docker compose run --rm --no-deps app check\`.
4. Run \`docker compose up -d --force-recreate\`.

The app copies the database before an update changes it. \`docker compose run --rm --no-deps app restore\` lists the copies.

## Restore

Litestream copies every change of the database to the destination in \`.env\`, and the \`files\` service copies the training files there every 10 minutes. To put the last state back, stop the services, keep the damaged files, and restore. On a new server, first put this repository and \`.env\` there, and leave out the first two lines. Do not start the app before the restore, because it would create an empty database.

\`\`\`bash
docker compose down
sudo mkdir -p data/damaged && sudo mv data/ospo.sqlite* data/damaged/
docker compose run --rm data-init
docker compose run --rm --no-deps litestream restore
docker compose run --rm --no-deps files restore
docker compose up -d
\`\`\`
`;
}
