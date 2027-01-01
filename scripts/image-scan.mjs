// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
const time = (text) => new Date(text).toISOString().replace(/\.\d+/, "");

/** The reports of the two platforms and of the lock file name the same packages. */
export function findingsOf(reports) {
  const rows = reports.flatMap((report) => report.Results ?? []).flatMap((result) => result.Vulnerabilities ?? []);
  const unique = new Map(rows.map((row) => [`${row.VulnerabilityID} ${row.PkgIdentifier.PURL}`, row]));
  return [...unique.values()].map((row) => ({
    id: row.VulnerabilityID, name: row.PkgName, version: row.InstalledVersion, fixed: row.FixedVersion ?? "", severity: row.Severity, purl: row.PkgIdentifier.PURL,
    title: row.Title ?? "", description: row.Description ?? "", url: row.PrimaryURL ?? "", published: row.PublishedDate, modified: row.LastModifiedDate,
  }));
}

export const blockers = (findings) => findings.filter(({ severity, fixed }) => fixed !== "" && (severity === "HIGH" || severity === "CRITICAL"));

export const isSamePackage = (a) => (b) => a.id === b.id && a.name === b.name && a.version === b.version;

export const fixedBetween = (before, after) => before.filter((old) => !after.some(({ id, name }) => id === old.id && name === old.name));

export function summaryOf({ image, version, scanned, trivy, database, findings }) {
  const stops = blockers(findings).length;
  const rows = findings.map(({ severity, id, name, version: installed, fixed }) => `| ${severity} | ${id} | ${name} | ${installed} | ${fixed || "none"} |`).sort();
  return [
    `Version ${version}, image \`${image}\``, "",
    `Trivy ${trivy} scanned it at ${scanned}, with the vulnerability database of ${time(database)}.`, "",
    `${findings.length} findings. ${stops} of them are high or critical and have a fixed version, and stop a release.`, "",
    ...(rows.length > 0 ? ["| Severity | Vulnerability | Package | Version | Fixed in |", "| --- | --- | --- | --- | --- |", ...rows, ""] : []),
  ].join("\n");
}

/** Only a judgment that the owner approved may say "not affected". */
export function addScan(document, scan, judgments, namespace) {
  const graph = document["@graph"];
  const packages = Map.groupBy(graph.filter((element) => element.software_packageUrl), (element) => element.software_packageUrl);
  const product = graph.find((element) => element.type === "software_Package" && element.software_packageUrl?.startsWith("pkg:oci/ospo-in-a-bottle@"));
  const tool = graph.find((element) => element.type === "Tool" && element.name.startsWith("trivy"));
  const author = graph.find((element) => element.type === "SoftwareAgent" && element.name === "image-sbom.mjs");
  const creationInfo = "_:creationinfo-scan";
  const id = (name) => `${namespace}scan/${encodeURIComponent(name)}`;

  const vulnerabilities = [...new Map(scan.findings.map((finding) => [finding.id, finding])).values()].map((finding) => ({
    type: "security_Vulnerability", spdxId: id(finding.id), creationInfo, name: finding.id,
    ...(finding.title && { summary: finding.title }),
    ...(finding.description && { description: finding.description }),
    ...(finding.published && { security_publishedTime: time(finding.published) }),
    ...(finding.modified && { security_modifiedTime: time(finding.modified) }),
    externalIdentifier: [{ type: "ExternalIdentifier", externalIdentifierType: finding.id.startsWith("CVE-") ? "cve" : "securityOther", identifier: finding.id }],
    ...(finding.url && { externalRef: [{ type: "ExternalRef", externalRefType: "securityAdvisory", locator: [finding.url] }] }),
  }));
  const assessments = scan.findings.map((finding) => {
    if (!packages.has(finding.purl)) throw new Error(`The SBOM does not list ${finding.purl}, which ${finding.id} affects`);
    const base = { spdxId: id(`${finding.id}/${finding.purl}`), creationInfo, from: id(finding.id), to: packages.get(finding.purl).map((element) => element.spdxId), security_publishedTime: scan.scanned };
    const judgment = judgments.filter(({ approved }) => approved === true).find(isSamePackage(finding));
    if (judgment) {
      return { type: "security_VexNotAffectedVulnAssessmentRelationship", ...base, relationshipType: "doesNotAffect", security_justificationType: judgment.justification, security_impactStatement: judgment.explanation };
    }
    return {
      type: "security_VexUnderInvestigationVulnAssessmentRelationship", ...base, relationshipType: "underInvestigationFor",
      security_statusNotes: `Trivy found this version in the advisory. Nobody has judged it yet. ${finding.fixed ? `Fixed in ${finding.fixed}.` : "No fixed version is known."}`,
    };
  });
  const annotation = {
    type: "Annotation", spdxId: id("result"), creationInfo, annotationType: "other", subject: product.spdxId,
    statement: `Vulnerability scan of ${scan.scanned}: Trivy ${scan.trivy}, with its database of ${time(scan.database)}, compared the operating system packages and npm packages of the image ${scan.image}, and the npm packages of its lock file, with known vulnerabilities, and found ${vulnerabilities.length}. The lock file also lists packages for other platforms, which the image does not contain. The scan does not cover the app itself or the Node.js runtime, and it says nothing of vulnerabilities that became known later.`,
  };

  const added = [...vulnerabilities, ...assessments, annotation];
  graph.push({ type: "CreationInfo", "@id": creationInfo, specVersion: "3.0.1", created: scan.scanned, createdBy: [author.spdxId], createdUsing: [tool.spdxId] }, ...added);
  const root = graph.find((element) => element.type === "SpdxDocument");
  root.element.push(...added.map((element) => element.spdxId));
  root.profileConformance = [...new Set([...root.profileConformance, "security"])];
}
