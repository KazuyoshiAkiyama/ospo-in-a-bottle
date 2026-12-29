// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Fragment, type ReactNode } from "react";
import { parseMarkdown, type MdInline } from "@/src/shared/community-markdown";

export type MentionTarget = { handle: string; name: string };

function renderInline(nodes: MdInline[], mentions: MentionTarget[], linked: boolean, keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = keyPrefix + "-" + index;
    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.text}</Fragment>;
      case "code":
        return <code key={key}>{node.text}</code>;
      case "strong":
        return <strong key={key}>{renderInline(node.children, mentions, linked, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline(node.children, mentions, linked, key)}</em>;
      case "link":
        if (!linked) return <Fragment key={key}>{renderInline(node.children, mentions, linked, key)}</Fragment>;
        return (
          <a key={key} href={node.href} target="_blank" rel="noopener noreferrer nofollow">
            {renderInline(node.children, mentions, linked, key)}
          </a>
        );
      case "mention": {
        const person = mentions.find((item) => item.handle === node.handle.toLowerCase());
        return (
          <span key={key} className={person ? "cm-mention" : undefined} title={person?.name}>
            @{person ? person.name : node.handle}
          </span>
        );
      }
    }
  });
}

function withBreaks(nodes: ReactNode[], source: MdInline[], keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  nodes.forEach((node, index) => {
    const original = source[index];
    if (original?.type === "text" && original.text.includes("\n")) {
      original.text.split("\n").forEach((part, partIndex, parts) => {
        if (partIndex > 0) out.push(<br key={keyPrefix + "-br-" + index + "-" + partIndex} />);
        if (part) out.push(<Fragment key={keyPrefix + "-t-" + index + "-" + partIndex}>{part}</Fragment>);
        void parts;
      });
    } else {
      out.push(node);
    }
  });
  return out;
}

export function CommunityMarkdown({ source, mentions = [], linked = true }: { source: string; mentions?: MentionTarget[]; linked?: boolean }) {
  const blocks = parseMarkdown(source);
  return (
    <div className="cm-md">
      {blocks.map((block, index) => {
        const key = "b" + index;
        if (block.type === "code") {
          return (
            <pre key={key}>
              <code>{block.text}</code>
            </pre>
          );
        }
        if (block.type === "list") {
          const items = block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, mentions, linked, key + "-" + itemIndex)}</li>);
          return block.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
        }
        const rendered = renderInline(block.children, mentions, linked, key);
        return <p key={key}>{withBreaks(rendered, block.children, key)}</p>;
      })}
    </div>
  );
}
