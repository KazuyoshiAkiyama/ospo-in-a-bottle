// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addScan, blockers, findingsOf, summaryOf } from "./image-scan.mjs";

// Writes one SPDX 3 SBOM with the known vulnerabilities for each platform of an image, and their pages. It needs trivy, bomsmith and spdx3tohtml on the PATH.
export const PLATFORMS = ["linux/amd64", "linux/arm64"];
const REPOSITORY = "ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle";
const PRODUCT = "ospo-in-a-bottle";

const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** The parts of the image that Trivy cannot see: the product itself, and Node.js, which the base image installs without a package manager. */
export function productPart({ version, digest, nodeVersion, namespace, parts, created }) {
  const packageOf = (id, name, versionInfo, licenseDeclared, purl) => ({
    SPDXID: `SPDXRef-${id}`, name, versionInfo, licenseDeclared, downloadLocation: "NOASSERTION", filesAnalyzed: false,
    externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: purl }],
  });
  const relate = (relationshipType, relatedSpdxElement) => ({ spdxElementId: "SPDXRef-product", relationshipType, relatedSpdxElement });
  return {
    spdxVersion: "SPDX-2.3", dataLicense: "CC0-1.0", SPDXID: "SPDXRef-DOCUMENT", name: PRODUCT, documentNamespace: `${namespace}product`,
    creationInfo: { created, creators: ["Tool: image-sbom.mjs"] },
    externalDocumentRefs: parts.map(({ id, namespace: spdxDocument, sha1 }) => ({ externalDocumentId: `DocumentRef-${id}`, spdxDocument, checksum: { algorithm: "SHA1", checksumValue: sha1 } })),
    documentDescribes: ["SPDXRef-product"],
    packages: [
      packageOf("product", PRODUCT, version, "Apache-2.0", `pkg:oci/${PRODUCT}@${digest.replace(":", "%3A")}?repository_url=${REPOSITORY}`),
      packageOf("node", "node", nodeVersion, "MIT", `pkg:generic/node@${nodeVersion}`),
    ],
    relationships: [relate("CONTAINS", "SPDXRef-node"), ...parts.map(({ id, root, relationship }) => relate(relationship, `DocumentRef-${id}:${root}`))],
  };
}

/** Trivy reads only the first image of an OCI layout, so each platform gets a layout of its own. */
function platformLayout(layout, manifest, dir) {
  mkdirSync(dir);
  symlinkSync(path.resolve(layout, "blobs"), path.join(dir, "blobs"));
  cpSync(path.join(layout, "oci-layout"), path.join(dir, "oci-layout"));
  writeFileSync(path.join(dir, "index.json"), JSON.stringify({ schemaVersion: 2, manifests: [manifest] }));
  return dir;
}

function scan(kind, target, id, relationship, dir) {
  const report = path.join(dir, `${id}.json`);
  const file = path.join(dir, `${id}.spdx.json`);
  run("trivy", [kind, "--quiet", "--scanners", "vuln", "--list-all-pkgs", "--format", "json", "--output", report, ...target]);
  run("trivy", ["convert", "--quiet", "--format", "spdx-json", "--output", file, report]);
  const document = readJson(file);
  const root = document.relationships.find((entry) => entry.relationshipType === "DESCRIBES").relatedSpdxElement;
  return { id, relationship, file, root, namespace: document.documentNamespace, sha1: createHash("sha1").update(readFileSync(file)).digest("hex"), report: readJson(report) };
}

function main([context, layout, version, lockFile, outDir]) {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-sbom-"));
  const digest = readJson(path.join(layout, "index.json")).manifests[0].digest;
  const { manifests } = readJson(path.join(layout, "blobs", digest.replace(":", "/")));
  const approved = readJson(path.join(path.dirname(fileURLToPath(import.meta.url)), "../security/not-affected.json"));
  try {
    mkdirSync(outDir, { recursive: true });
    // Next.js bundles packages into its own files, where a scan of the image does not find them.
    mkdirSync(path.join(dir, PRODUCT));
    cpSync(lockFile, path.join(dir, PRODUCT, "package-lock.json"));
    const npm = scan("fs", [path.join(dir, PRODUCT)], "npm", "DEPENDS_ON", dir);
    const images = PLATFORMS.map((platform) => {
      const id = platform.replace("/", "-");
      const manifest = manifests.find((entry) => `${entry.platform.os}/${entry.platform.architecture}` === platform);
      const image = scan("image", ["--input", platformLayout(layout, manifest, path.join(dir, id))], id, "CONTAINS", dir);
      const { architecture, config } = image.report.Metadata.ImageConfig;
      if (`linux/${architecture}` !== platform) throw new Error(`Trivy read ${architecture} in place of ${platform}`);
      return { ...image, platform, digest: manifest.digest, nodeVersion: config.Env.find((entry) => entry.startsWith("NODE_VERSION=")).slice(13) };
    });
    const { Version: trivy, VulnerabilityDB: database } = JSON.parse(run("trivy", ["version", "--format", "json"]));
    const scanned = new Date().toISOString().replace(/\.\d+/, "");
    const common = { version, scanned, trivy, database: database.UpdatedAt };

    for (const image of images) {
      const findings = findingsOf([image.report, npm.report]);
      const namespace = `https://kazuyoshiakiyama.github.io/ospo-in-a-bottle/sbom/${version}/${image.id}/${Date.now()}/`;
      const product = path.join(dir, `${image.id}-product.spdx.json`);
      writeFileSync(product, JSON.stringify(productPart({ ...image, version, namespace, created: scanned, parts: [image, npm] })));
      const file = path.join(outDir, `${PRODUCT}-${version}-${image.id}.spdx3.json`);
      const report = path.join(dir, "report.json");
      run("bomsmith", ["merge", context, file, report, "--name", `OSPO in a Bottle ${version}, ${image.platform}`, "--namespace", namespace, product, image.file, npm.file]);
      const document = readJson(file);
      addScan(document, { ...common, image: image.digest, findings }, approved, namespace);
      writeFileSync(file, `${JSON.stringify(document)}\n`);
      run("bomsmith", ["validate", "spdx3", context, file, report]);

      const day = scanned.slice(0, 10);
      const count = new Set(findings.map(({ id }) => id)).size;
      const titles = {
        en: `SBOM of OSPO in a Bottle ${version}, ${image.platform}, known vulnerabilities on ${day}: ${count}`,
        ja: `OSPO in a Bottle ${version}（${image.platform}）の SBOM、${day} 時点の既知の脆弱性: ${count} 件`,
      };
      for (const [lang, title] of Object.entries(titles)) run("spdx3tohtml", [file, "--lang", lang, "--title", title, "-o", path.join(outDir, `${image.id}.${lang}.html`)]);
    }
    const all = { ...common, image: digest, findings: findingsOf([...images.map((image) => image.report), npm.report]) };
    writeFileSync(path.join(outDir, "scan.json"), `${JSON.stringify({ ...all, blockers: blockers(all.findings) }, null, 1)}\n`);
    writeFileSync(path.join(outDir, "scan.md"), summaryOf(all));
    console.log(summaryOf(all));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 7) {
    console.error("usage: node scripts/image-sbom.mjs SPDX-CONTEXT OCI-LAYOUT VERSION PACKAGE-LOCK OUTPUT-FOLDER");
    process.exit(2);
  }
  main(process.argv.slice(2));
}
