// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addScan, blockers, findingsOf, summaryOf } from "./image-scan.mjs";

const PLATFORMS = ["linux/amd64", "linux/arm64"];
const REPOSITORY = "ghcr.io/kazuyoshiakiyama/ospo-in-a-bottle";
const PRODUCT = "ospo-in-a-bottle";
const SOURCE = "https://github.com/KazuyoshiAkiyama/ospo-in-a-bottle";

const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
const hash = (algorithm, content) => createHash(algorithm).update(content).digest("hex");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const blobOf = (layout, digest) => path.join(layout, "blobs", digest.replace(":", "/"));

/** The licenses and copyright tags that `reuse spdx` found, by file name. It also reports loose text such as code that contains "copyright". */
export function licensesOf(text) {
  return new Map(text.split(/^FileName: \.\//m).slice(1).map((entry) => [entry.slice(0, entry.indexOf("\n")), {
    licenses: [...entry.matchAll(/^LicenseInfoInFile: (.+)$/gm)].map(([, license]) => license),
    copyright: [...(entry.match(/^FileCopyrightText: <text>([^]*?)<\/text>/m)?.[1] ?? "").matchAll(/^SPDX-(?:File|Snippet)CopyrightText: (.+)$/gm)].map(([, notice]) => notice).join("\n") || undefined,
  }]));
}

/** Every tracked file of the commit. REUSE skips license texts, REUSE.toml and empty files, so their license stays unknown. */
function sourceOf(ref, dir) {
  const root = path.join(dir, "source");
  const commit = run("git", ["rev-parse", `${ref}^{commit}`]).trim();
  const files = run("git", ["ls-tree", "-r", "-z", "--full-tree", commit]).split("\0").filter(Boolean).map((entry) => {
    const [, mode, object, name] = entry.match(/^(\d+) \w+ (\w+)\t([^]+)$/);
    if (!mode.startsWith("100")) throw new Error(`${name} is a symbolic link or a submodule, which the SBOM cannot list yet`);
    const content = execFileSync("git", ["cat-file", "blob", object], { maxBuffer: 512 * 1024 * 1024 });
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
    return { name, sha1: hash("sha1", content), sha256: hash("sha256", content) };
  });
  const known = licensesOf(run("reuse", ["--root", root, "spdx"]));
  return { root, commit, files: files.map((file) => ({ ...file, ...known.get(file.name) })) };
}

/** The names of the tracked files that the image has unchanged at the same path in /app. */
function unchangedIn(layout, manifest, files, dir) {
  const root = path.join(dir, "content");
  mkdirSync(root);
  for (const { digest } of readJson(blobOf(layout, manifest.digest)).layers) {
    const members = run("tar", ["-tzf", blobOf(layout, digest)]);
    if (/^(app\/(.*\/)?)?\.wh\./m.test(members)) throw new Error(`The layer ${digest} deletes files in / or /app, which this script does not follow`);
    if (/^app\//m.test(members)) run("tar", ["-xzf", blobOf(layout, digest), "-C", root, "app"]);
  }
  const isUnchanged = ({ name, sha256 }) => {
    const file = path.join(root, "app", name);
    return existsSync(file) && hash("sha256", readFileSync(file)) === sha256;
  };
  return new Set(files.filter(isUnchanged).map(({ name }) => name));
}

export function sourcePart({ commit, files, unchanged }) {
  // REUSE does not say whether several licenses are a choice or all apply.
  const licenseOf = ({ licenses }) => (licenses?.length === 1 ? licenses[0] : "NOASSERTION");
  const id = ({ name }) => `SPDXRef-File-${hash("sha1", name)}`;
  const relate = (spdxElementId, relationshipType, relatedSpdxElement) => ({ spdxElementId, relationshipType, relatedSpdxElement });
  const licenses = [...new Set(files.map(licenseOf))].filter((license) => license !== "NOASSERTION").sort();
  return {
    package: {
      SPDXID: "SPDXRef-source", name: PRODUCT, versionInfo: commit, primaryPackagePurpose: "SOURCE", downloadLocation: `git+${SOURCE}.git@${commit}`, filesAnalyzed: true,
      packageVerificationCode: { packageVerificationCodeValue: hash("sha1", files.map(({ sha1 }) => sha1).sort().join("")) },
      licenseConcluded: "NOASSERTION", licenseDeclared: licenses.join(" AND ") || "NOASSERTION", licenseInfoFromFiles: licenses, copyrightText: "NOASSERTION",
      externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: `pkg:github/kazuyoshiakiyama/${PRODUCT}@${commit}` }],
      comment: "Every file that Git tracks in this commit. The image package lists the ones that the image has unchanged at the same path in /app. The image can have others in built form or at another path, or not at all.",
    },
    files: files.map((file) => ({
      SPDXID: id(file), fileName: `./${file.name}`,
      checksums: [{ algorithm: "SHA1", checksumValue: file.sha1 }, { algorithm: "SHA256", checksumValue: file.sha256 }],
      licenseConcluded: "NOASSERTION", licenseInfoInFiles: [licenseOf(file)], copyrightText: file.copyright ?? "NOASSERTION",
    })),
    relationships: [
      relate("SPDXRef-product", "GENERATED_FROM", "SPDXRef-source"),
      ...files.map((file) => relate("SPDXRef-source", "CONTAINS", id(file))),
      ...files.filter(({ name }) => unchanged.has(name)).map((file) => relate("SPDXRef-product", "CONTAINS", id(file))),
    ],
  };
}

/** Trivy sees neither the product nor Node.js, which the base image unpacks from an archive. */
function productPart({ version, digest, nodeVersion, namespace, parts, created, source }) {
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
      source.package,
    ],
    files: source.files,
    relationships: [relate("CONTAINS", "SPDXRef-node"), ...parts.map(({ id, root, relationship }) => relate(relationship, `DocumentRef-${id}:${root}`)), ...source.relationships],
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

function scan(kind, target, id, name, relationship, dir) {
  const report = path.join(dir, `${id}.json`);
  const file = path.join(dir, `${id}.spdx.json`);
  run("trivy", [kind, "--quiet", "--scanners", "vuln", "--list-all-pkgs", "--format", "json", "--output", report, ...target]);
  // Trivy names the scan after the temporary folder.
  writeFileSync(report, JSON.stringify({ ...readJson(report), ArtifactName: name }));
  run("trivy", ["convert", "--quiet", "--format", "spdx-json", "--output", file, report]);
  const document = readJson(file);
  const root = document.relationships.find((entry) => entry.relationshipType === "DESCRIBES").relatedSpdxElement;
  return { id, relationship, file, root, namespace: document.documentNamespace, sha1: hash("sha1", readFileSync(file)), report: readJson(report) };
}

function main([context, layout, version, ref, outDir]) {
  const dir = mkdtempSync(path.join(tmpdir(), "ospo-sbom-"));
  const digest = readJson(path.join(layout, "index.json")).manifests[0].digest;
  const { manifests } = readJson(blobOf(layout, digest));
  const judgments = readJson(path.join(path.dirname(fileURLToPath(import.meta.url)), "../security/not-affected.json"));
  try {
    mkdirSync(outDir, { recursive: true });
    const source = sourceOf(ref, dir);
    // Next.js bundles packages into its own files, where a scan of the image does not find them.
    mkdirSync(path.join(dir, PRODUCT));
    cpSync(path.join(source.root, "package-lock.json"), path.join(dir, PRODUCT, "package-lock.json"));
    const npm = scan("fs", [path.join(dir, PRODUCT)], "npm", "npm packages of the lock file", "DEPENDS_ON", dir);
    const images = PLATFORMS.map((platform) => {
      const id = platform.replace("/", "-");
      const manifest = manifests.find((entry) => `${entry.platform.os}/${entry.platform.architecture}` === platform);
      const image = scan("image", ["--input", platformLayout(layout, manifest, path.join(dir, id))], id, `container image ${platform}`, "CONTAINS", dir);
      const { architecture, config } = image.report.Metadata.ImageConfig;
      if (`linux/${architecture}` !== platform) throw new Error(`Trivy read ${architecture} in place of ${platform}`);
      const unchanged = unchangedIn(layout, manifest, source.files, path.join(dir, id));
      return { ...image, source: sourcePart({ ...source, unchanged }), platform, digest: manifest.digest, nodeVersion: config.Env.find((entry) => entry.startsWith("NODE_VERSION=")).slice(13) };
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
      const listed = document["@graph"].filter(({ type }) => type === "software_File").length;
      if (listed !== source.files.length) throw new Error(`The SBOM lists ${listed} of the ${source.files.length} tracked files`);
      addScan(document, { ...common, image: image.digest, findings }, judgments, namespace);
      writeFileSync(file, `${JSON.stringify(document)}\n`);
      run("bomsmith", ["validate", "spdx3", context, file, report]);

      const day = scanned.slice(0, 10);
      const count = new Set(findings.map(({ id }) => id)).size;
      const titles = {
        en: `SBOM of OSPO in a Bottle ${version}, ${image.platform}, known vulnerabilities on ${day}: ${count}`,
        ja: `OSPO in a Bottle ${version}（${image.platform}）の SBOM、${day} 時点の既知の脆弱性: ${count} 件`,
      };
      for (const [lang, title] of Object.entries(titles)) {
        const page = path.join(outDir, `${image.id}.${lang}.html`);
        rmSync(page, { force: true });
        run("spdx3tohtml", [file, "--lang", lang, "--title", title, "-o", page]);
        // A new viewer merges by itself, so its exit code alone is not enough.
        if (!existsSync(page) || !readFileSync(page, "utf8").includes(`<title>${title}</title>`)) throw new Error(`spdx3tohtml wrote no page of the SBOM to ${page}`);
      }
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
    console.error("usage: node scripts/image-sbom.mjs SPDX-CONTEXT OCI-LAYOUT VERSION GIT-REF OUTPUT-FOLDER");
    process.exit(2);
  }
  main(process.argv.slice(2));
}
