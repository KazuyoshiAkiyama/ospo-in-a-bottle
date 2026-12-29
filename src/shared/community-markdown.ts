// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
/**
 * A small, safe Markdown subset for community posts.
 * The parser returns a tree of typed nodes; renderers turn it into React
 * elements, so raw HTML is never interpreted and is shown as plain text.
 */
export type MdInline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; children: MdInline[] }
  | { type: "em"; children: MdInline[] }
  | { type: "link"; href: string; children: MdInline[] }
  | { type: "mention"; handle: string };

export type MdBlock =
  | { type: "paragraph"; children: MdInline[] }
  | { type: "code"; text: string }
  | { type: "list"; ordered: boolean; items: MdInline[][] };

export function safeLink(href: string): string | null {
  const raw = href.trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const MENTION = /^@([A-Za-z0-9][A-Za-z0-9._-]{0,63})/;

export function parseInline(source: string, depth = 0): MdInline[] {
  const out: MdInline[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ type: "text", text });
    text = "";
  };
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    if (source[i] === "\\" && i + 1 < source.length && /[\\`*_[\]@]/.test(source[i + 1])) {
      text += source[i + 1];
      i += 2;
      continue;
    }
    if (source[i] === "`") {
      const end = source.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: "code", text: source.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (depth < 3 && rest.startsWith("**")) {
      const end = source.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ type: "strong", children: parseInline(source.slice(i + 2, end), depth + 1) });
        i = end + 2;
        continue;
      }
    }
    if (depth < 3 && (source[i] === "*" || source[i] === "_")) {
      const mark = source[i];
      const before = i > 0 ? source[i - 1] : " ";
      if (!/\w/.test(before) || mark === "*") {
        const end = source.indexOf(mark, i + 1);
        if (end > i + 1 && !/\s/.test(source[i + 1]) && !/\s/.test(source[end - 1])) {
          flush();
          out.push({ type: "em", children: parseInline(source.slice(i + 1, end), depth + 1) });
          i = end + 1;
          continue;
        }
      }
    }
    if (source[i] === "[") {
      const match = /^\[([^\]\n]{1,200})\]\(([^)\s]{1,2000})\)/.exec(rest);
      if (match) {
        const href = safeLink(match[2]);
        flush();
        if (href) out.push({ type: "link", href, children: parseInline(match[1], depth + 1) });
        else out.push(...parseInline(match[1], depth + 1));
        i += match[0].length;
        continue;
      }
    }
    if (/^https?:\/\//i.test(rest) && (i === 0 || /[\s(]/.test(source[i - 1]))) {
      const match = /^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/i.exec(rest);
      if (match) {
        const href = safeLink(match[0]);
        if (href) {
          flush();
          out.push({ type: "link", href, children: [{ type: "text", text: match[0] }] });
          i += match[0].length;
          continue;
        }
      }
    }
    if (source[i] === "@" && (i === 0 || /[\s(\[、。,]/.test(source[i - 1]))) {
      const match = MENTION.exec(rest);
      if (match) {
        flush();
        out.push({ type: "mention", handle: match[1].replace(/\.+$/, "") });
        i += match[1].replace(/\.+$/, "").length + 1;
        continue;
      }
    }
    text += source[i];
    i += 1;
  }
  flush();
  return out;
}

export function parseMarkdown(source: string): MdBlock[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", children: parseInline(paragraph.join("\n")) });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: "list", ordered: list.ordered, items: list.items.map((item) => parseInline(item)) });
    list = null;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flushParagraph();
      flushList();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d{1,3}[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

export function mentionHandles(source: string): string[] {
  const found = new Set<string>();
  const walk = (nodes: MdInline[]) => {
    for (const node of nodes) {
      if (node.type === "mention") found.add(node.handle.toLowerCase());
      else if ("children" in node) walk(node.children);
    }
  };
  for (const block of parseMarkdown(source)) {
    if (block.type === "code") continue;
    if (block.type === "list") block.items.forEach(walk);
    else walk(block.children);
  }
  return [...found];
}

export function plainText(source: string): string {
  const inline = (nodes: MdInline[]): string =>
    nodes
      .map((node) => {
        if (node.type === "text" || node.type === "code") return node.text;
        if (node.type === "mention") return "@" + node.handle;
        return inline(node.children);
      })
      .join("");
  return parseMarkdown(source)
    .map((block) => (block.type === "code" ? block.text : block.type === "list" ? block.items.map(inline).join(" ") : inline(block.children)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
