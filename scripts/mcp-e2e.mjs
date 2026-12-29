// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
// End-to-end check with the official MCP client against a running app.
// Usage: MCP_TOKEN=<personal access token> [MCP_URL=http://localhost:3000/api/mcp] node scripts/mcp-e2e.mjs [auto|legacy]
// The token is read from the environment and never printed.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const token = process.env.MCP_TOKEN;
if (!token) {
  console.error("Set MCP_TOKEN to a personal access token.");
  process.exit(2);
}
const url = new URL(process.env.MCP_URL ?? "http://localhost:3000/api/mcp");
const mode = process.argv[2] ?? "auto";
let failures = 0;
function check(label, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`);
  if (!ok) failures += 1;
}

const anonymous = await fetch(url, {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
});
check("request without a token is refused", anonymous.status === 401, `HTTP ${anonymous.status}`);
const foreign = await fetch(url, {
  method: "POST",
  headers: { authorization: `Bearer ${token}`, origin: "https://evil.example", "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
});
check("foreign Origin is refused", foreign.status === 403, `HTTP ${foreign.status}`);
const get = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
check("GET is not allowed", get.status === 405, `HTTP ${get.status}`);

const client = new Client({ name: "ospo-e2e", version: "1.0.0" }, { versionNegotiation: { mode } });
const transport = new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
await client.connect(transport);
check(`connected with the official client (${mode})`, true, client.getNegotiatedProtocolVersion?.() ?? "");
const tools = await client.listTools();
console.log(`tools: ${tools.tools.map((tool) => tool.name).join(", ")}`);
check("tools are listed", tools.tools.length > 0);
check(
  "no approval, role, settings, or delete tools",
  !tools.tools.some((tool) => /approve|submit|delete|role|setting|transition|publish|reject/.test(tool.name)),
);
const who = await client.callTool({ name: "whoami", arguments: {} });
const me = who.structuredContent;
check("whoami returns the token owner", Boolean(me && me.id), me ? `${me.name}; ${me.permissions.length} permission(s)` : "");
const READS = ["search_my_applications", "list_projects", "list_events", "get_my_training", "list_tickets", "search_blog_posts", "search_library", "list_my_cfp_drafts", "list_community_threads"];
for (const name of READS.filter((item) => tools.tools.some((tool) => tool.name === item))) {
  const result = await client.callTool({ name, arguments: {} });
  check(`${name} succeeds`, !result.isError);
}
if (tools.tools.some((tool) => tool.name === "create_application_draft")) {
  const draft = await client.callTool({
    name: "create_application_draft",
    arguments: { type: "contribution", data: { title: "MCP e2e draft", projectName: "queue-js" } },
  });
  check("create_application_draft creates a draft", !draft.isError && draft.structuredContent?.status === "draft");
}
await client.close();
console.log(failures === 0 ? "e2e: all checks passed" : `e2e: ${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
