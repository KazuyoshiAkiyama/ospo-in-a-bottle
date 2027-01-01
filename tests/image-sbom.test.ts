// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { kindOf, overridesFor, viewerIn, viewerPart, whyHeld, withDigest, withViewer } from "../scripts/dependency-update.mjs";
import { addScan, blockers, findingsOf, summaryOf } from "../scripts/image-scan.mjs";
import { licensesOf, sourcePart } from "../scripts/image-sbom.mjs";
import { answerOf, draftsOf, openOf, reportOf, requestOf, stillThere, waitingOf } from "../scripts/vulnerability-triage.mjs";

const row = (VulnerabilityID: string, PkgName: string, Severity: string, FixedVersion?: string) => ({
  VulnerabilityID, PkgName, Severity, FixedVersion, InstalledVersion: "1.0.0", PkgIdentifier: { PURL: `pkg:npm/${PkgName}@1.0.0` }, Title: "title",
});
const reports = [
  { Results: [{ Vulnerabilities: [row("CVE-1", "a", "HIGH", "1.0.1"), row("CVE-2", "b", "CRITICAL")] }, {}] },
  { Results: [{ Vulnerabilities: [row("CVE-1", "a", "HIGH", "1.0.1"), row("CVE-3", "a", "MEDIUM", "2.0.0"), row("CVE-4", "b", "CRITICAL", "2.0.0")] }] },
];
const scan = (findings: ReturnType<typeof findingsOf>) => ({ image: "sha256:abc", version: "0.1.0", scanned: "2026-12-31T00:00:00Z", trivy: "0.77.0", database: "2026-12-30T00:00:00.5Z", findings });
const sbom = () => ({
  "@graph": [
    { type: "SpdxDocument", spdxId: "doc", element: [], profileConformance: ["core"] },
    { type: "Tool", spdxId: "tool", name: "trivy-0.77.0" },
    { type: "SoftwareAgent", spdxId: "agent", name: "image-sbom.mjs" },
    { type: "software_Package", spdxId: "product", software_packageUrl: "pkg:oci/ospo-in-a-bottle@sha256%3Aabc" },
    ...["a", "b"].map((name) => ({ type: "software_Package", spdxId: name, software_packageUrl: `pkg:npm/${name}@1.0.0` })),
  ] as Record<string, unknown>[],
});

test("公開を止めるのは、修正版のある High と Critical だけ", () => {
  const findings = findingsOf(reports);
  assert.equal(findings.length, 4);
  assert.deepEqual(blockers(findings).map((finding: { id: string }) => finding.id), ["CVE-1", "CVE-4"]);
  assert.match(summaryOf(scan(findings)), /4 findings\. 2 of them/);
});

test("検出が0件でも、日時、データベース、対象のダイジェストを SBOM に残す", () => {
  const document = sbom();
  addScan(document, scan([]), [], "https://example.com/");
  const [note] = document["@graph"].filter(({ type }) => type === "Annotation");
  assert.equal(note.subject, "product");
  assert.match(String(note.statement), /2026-12-31T00:00:00Z: Trivy 0\.77\.0, with its database of 2026-12-30T00:00:00Z.*sha256:abc.*found 0/);
});

test("影響なしと書くのは、同じ版について承認された判断だけ", () => {
  const judgment = { id: "CVE-1", name: "a", version: "1.0.0", justification: "vulnerableCodeNotInExecutePath", explanation: "why", approved: true };
  const statuses = (approved: object[]) => {
    const document = sbom();
    addScan(document, scan(findingsOf(reports)), approved, "https://example.com/");
    return document["@graph"].filter(({ relationshipType }) => relationshipType === "doesNotAffect").map(({ to }) => to);
  };
  assert.deepEqual(statuses([]), []);
  assert.deepEqual(statuses([{ ...judgment, version: "0.9.0" }]), []);
  assert.deepEqual(statuses([{ ...judgment, approved: false }]), []);
  assert.deepEqual(statuses([judgment]), [["a"]]);
});

test("自動で入れる更新に、メジャー更新、古い版への後戻り、新しすぎる版は入らない", () => {
  assert.deepEqual([["1.2.3", "1.2.4"], ["1.2.3", "1.3.0"], ["1.2.3", "2.0.0"], ["0.2.3", "0.3.0"], ["0.2.3", "0.2.4"], ["1.2.3", "1.2.2"], ["1.2.3", "1.2.4-beta"]].map(([from, to]) => kindOf(from, to)), ["patch", "minor", "major", "major", "patch", "older", "major"]);
  const old = { isFix: false, isOldEnough: true };
  assert.equal(whyHeld({ from: "1.0.0", to: "1.1.0" }, old), undefined);
  assert.match(whyHeld({ from: "1.0.0", to: "2.0.0" }, { ...old, isFix: true })!, /major/);
  assert.match(whyHeld({ from: "1.0.1", to: "1.0.0" }, old)!, /older version/);
  assert.match(whyHeld({ from: "1.0.0", to: "1.0.1" }, { isFix: false, isOldEnough: false })!, /younger/);
  assert.equal(whyHeld({ from: "1.0.0", to: "1.0.1" }, { isFix: true, isOldEnough: false }), undefined);
});

test("ほかのパッケージが古い版に固定しているときは、同じメジャーの修正版へ上書きする", () => {
  const finding = (version: string, fixed: string) => ({ name: "a", version, fixed });
  assert.deepEqual(overridesFor("a", [finding("4.3.2", "3.15.3, 4.3.3"), finding("3.0.0", "4.3.3"), { ...finding("1.0.0", "1.0.1"), name: "b" }]), { "a@4.3.2": "^4.3.3" });
});

test("基になるイメージはすべてダイジェストで固定し、まとめて差し替えられる", () => {
  const dockerfile = readFileSync("Dockerfile", "utf8");
  const digest = `sha256:${"0".repeat(64)}`;
  const images = [...dockerfile.matchAll(/^FROM (?:--\S+ )?(\S+)/gm)].length;
  assert.equal(withDigest(dockerfile, digest).split(`@${digest}`).length - 1, images);
});

test("ビューアーはメジャー更新もすぐ取り込み、版でない答えは取り込まない", () => {
  const tools = readFileSync(".github/actions/sbom-tools/action.yml", "utf8");
  const updated = withViewer(tools, "9.8.7");
  assert.equal(viewerIn(updated), "9.8.7");
  assert.equal(updated.replace("9.8.7", viewerIn(tools)), tools);
  assert.deepEqual(["0.17.0", "0.17.1", "0.18.0", "1.0.0"].map((to) => viewerPart("0.17.0", to).updates[0]?.to), [undefined, "0.17.1", "0.18.0", "1.0.0"]);
  for (const answer of ["", "1.0.0-rc.1", "1.0.0; id"]) {
    const { updates, held } = viewerPart("0.17.0", answer);
    assert.deepEqual([updates.length, held.length], [0, 1]);
  }
});

test("Haiku の答えは下書きにとどまり、検出にないものと理由のないものは捨てる", () => {
  const findings = findingsOf(reports);
  const draft = { id: "CVE-1", name: "a", version: "1.0.0", reach: "not_reached", justification: "componentNotPresent", explanation: "why | <b>" };
  const answer = { findings: [draft, { ...draft, id: "CVE-9" }, { ...draft, id: "CVE-3", justification: null }, { ...draft, id: "CVE-4", reach: "unknown" }] };
  assert.deepEqual(draftsOf(answer, findings, []).map((entry: { id: string }) => entry.id), ["CVE-1"]);
  assert.deepEqual(draftsOf(answer, findings, [draft]), []);
  assert.equal(draftsOf(answer, findings, [])[0].approved, false);
  assert.match(waitingOf(findings, answer), /CVE-1, `a` 1\.0\.0, fixed in 1\.0\.1: draft "not_reached"\. why +b/);
  assert.match(waitingOf(findings, { unavailable: "401", findings: [] }), /no draft: 401\.[^]*CVE-2, `b` 1\.0\.0, fixed in no version/);
  assert.equal(requestOf(findings, () => []).model, "claude-haiku-5-5");
});

test("待つのは、更新で直らず所有者も判断していない脆弱性だけ", () => {
  const findings = findingsOf(reports);
  const plan = { updates: [], held: [], outside: [{ name: "next", from: "15.0.0", to: "16.0.0" }], findings: [], fixed: [findings[0]] };
  const ids = (list: { id: string }[]) => list.map(({ id }) => id);
  assert.deepEqual(openOf(plan, { findings: [] }, []), []);
  assert.deepEqual(ids(openOf({ ...plan, findings: [findings[0]] }, { findings: findings.slice(0, 2) }, [{ ...findings[1], approved: false }])), ["CVE-1"]);
  assert.deepEqual(ids(stillThere(plan, { findings })), ["CVE-1"]);
  assert.deepEqual(stillThere(plan, { findings: findings.slice(1) }), []);
  assert.match(reportOf(plan, "scan"), /fixed in the lock file[^]*CVE-1, `a` 1\.0\.0[^]*`next` 15\.0\.0 to 16\.0\.0/);
});

test("検査結果がないときは、直ったと言わない", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ospo-triage-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const check = () => execFileSync("node", ["scripts/vulnerability-triage.mjs", "check", dir], { encoding: "utf8" });
  const fixed = findingsOf(reports).slice(0, 1);
  writeFileSync(join(dir, "plan.json"), JSON.stringify({ findings: [], fixed }));
  assert.equal(check(), "open=0\nunfixed=unknown\n");
  writeFileSync(join(dir, "scan.json"), JSON.stringify({ findings: fixed }));
  assert.equal(check(), "open=1\nunfixed=1\n");
  writeFileSync(join(dir, "scan.json"), JSON.stringify({ findings: [] }));
  assert.equal(check(), "open=0\nunfixed=0\n");
});

test("Haiku が答えないときは、理由を残して下書きを作らない", () => {
  const text = (value: string) => ({ stop_reason: "end_turn", content: [{ type: "text", text: value }] });
  for (const [status, body, why] of [
    [401, { error: { type: "authentication_error" } }, /401 authentication_error/],
    [200, { stop_reason: "refusal", content: [] }, /refusal/],
    [200, text("no"), /not JSON/],
    [200, text("{}"), /does not fit/],
  ] as const) {
    const answer = answerOf(status, body);
    assert.match(answer.unavailable!, why);
    assert.deepEqual(answer.findings, []);
  }
  assert.equal(answerOf(200, text('{"findings":[]}')).unavailable, undefined);
});

test("追跡ファイルはすべて、製品と同じ名前で製品の元になるソースに載せ、ライセンスが分からないか1つに決まらないファイルは不明と書く", () => {
  const tag = "SPDX-File" + "CopyrightText";
  const known = licensesOf([
    "PackageName: x\n",
    `FileName: ./a.ts\nLicenseConcluded: NOASSERTION\nLicenseInfoInFile: Apache-2.0\nLicenseInfoInFile: MIT\nFileCopyrightText: <text>${tag}: 2026 A\ncopyright: string;\n${tag}: 2026 B</text>\n`,
  ].join("\n"));
  assert.deepEqual([...known], [["a.ts", { licenses: ["Apache-2.0", "MIT"], copyright: "2026 A\n2026 B" }]]);

  const files = [...["a.ts", "LICENSE"].map((name) => ({ name, sha1: "1", sha256: "2", ...known.get(name) })), { name: "b.ts", sha1: "1", sha256: "2", licenses: ["MIT"], copyright: "2026 C" }];
  const part = sourcePart({ commit: "abc", files, unchanged: new Set(["LICENSE"]) });
  assert.deepEqual(part.files.map((file: { fileName: string; licenseInfoInFiles: string[]; copyrightText: string }) => [file.fileName, file.licenseInfoInFiles, file.copyrightText]), [
    ["./a.ts", ["NOASSERTION"], "2026 A\n2026 B"],
    ["./LICENSE", ["NOASSERTION"], "NOASSERTION"],
    ["./b.ts", ["MIT"], "2026 C"],
  ]);
  const containedIn = (owner: string) => part.relationships.filter((entry) => entry.relationshipType === "CONTAINS" && entry.spdxElementId === owner).map((entry) => entry.relatedSpdxElement);
  assert.deepEqual(containedIn("SPDXRef-source"), part.files.map((file: { SPDXID: string }) => file.SPDXID));
  assert.deepEqual(containedIn("SPDXRef-product"), [part.files[1].SPDXID]);
  assert.deepEqual([part.package.name, part.package.versionInfo, part.package.primaryPackagePurpose], ["ospo-in-a-bottle", "abc", "SOURCE"]);
  assert.equal(part.package.externalRefs[0].referenceLocator, "pkg:github/kazuyoshiakiyama/ospo-in-a-bottle@abc");
  assert.deepEqual(part.relationships[0], { spdxElementId: "SPDXRef-product", relationshipType: "GENERATED_FROM", relatedSpdxElement: "SPDXRef-source" });
});
