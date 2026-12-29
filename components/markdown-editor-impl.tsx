"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CodeToggle,
  CreateLink,
  DiffSourceToggleWrapper,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  StrikeThroughSupSubToggles,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
  type MDXEditorMethods,
} from "@mdxeditor/editor";
import "@mdxeditor/editor/style.css";
import { useImperativeHandle, useRef, type Ref } from "react";

export type MarkdownEditorHandle = {
  /** Current Markdown, including edits typed in source mode. */
  getMarkdown: () => string;
  setMarkdown: (value: string) => void;
};

export type MarkdownEditorProps = {
  initialMarkdown: string;
  onChange?: (markdown: string) => void;
  placeholder?: string;
  label?: string;
  locale?: "ja" | "en";
  readOnly?: boolean;
};

const JA: Record<string, string> = {
  "toolbar.undo": "元に戻す",
  "toolbar.redo": "やり直す",
  "toolbar.bold": "太字",
  "toolbar.removeBold": "太字を外す",
  "toolbar.italic": "斜体",
  "toolbar.removeItalic": "斜体を外す",
  "toolbar.underline": "下線",
  "toolbar.removeUnderline": "下線を外す",
  "toolbar.bulletedList": "箇条書き",
  "toolbar.numberedList": "番号付きリスト",
  "toolbar.checkList": "チェックリスト",
  "toolbar.link": "リンク",
  "toolbar.richText": "見たまま編集",
  "toolbar.source": "Markdownソース",
  "toolbar.diffMode": "差分",
  "toolbar.blockTypes.paragraph": "本文",
  "toolbar.blockTypes.quote": "引用",
  "toolbar.blockTypes.heading": "見出し {{level}}",
  "toolbar.blockTypeSelect.selectBlockTypeTooltip": "段落の種類",
  "toolbar.blockTypeSelect.placeholder": "段落の種類",
  "toolbar.table": "表を挿入",
  "toolbar.thematicBreak": "区切り線",
  "toolbar.codeBlock": "コードブロック",
  "toolbar.inlineCode": "インラインコード",
  "toolbar.strikethrough": "取り消し線",
  "createLink.url": "URL",
  "createLink.urlPlaceholder": "URLを入力",
  "createLink.text": "表示する文字",
  "createLink.save": "保存",
  "createLink.cancel": "キャンセル",
  "dialogControls.save": "保存",
  "dialogControls.cancel": "キャンセル",
  "linkPreview.edit": "リンクを編集",
  "linkPreview.copyToClipboard": "コピー",
  "linkPreview.copied": "コピーしました",
  "linkPreview.remove": "リンクを外す",
  "contentArea.editableMarkdown": "本文",
};

export default function MarkdownEditorImpl({
  initialMarkdown,
  onChange,
  placeholder,
  label,
  locale = "ja",
  readOnly,
  editorRef,
}: MarkdownEditorProps & { editorRef?: Ref<MarkdownEditorHandle> }) {
  const inner = useRef<MDXEditorMethods>(null);
  const latest = useRef(initialMarkdown);
  useImperativeHandle(editorRef, () => ({
    getMarkdown: () => latest.current,
    setMarkdown: (value: string) => {
      latest.current = value;
      inner.current?.setMarkdown(value);
    },
  }));
  return (
    <div className="md-editor" aria-label={label}>
      <MDXEditor
        ref={inner}
        markdown={initialMarkdown}
        placeholder={placeholder}
        readOnly={readOnly}
        className="md-editor-root"
        contentEditableClassName="md-editor-content article-body"
        translation={
          locale === "ja"
            ? (key, defaultValue, interpolations) => {
                let text = JA[key] ?? defaultValue;
                for (const [name, value] of Object.entries(interpolations ?? {})) text = text.replace(`{{${name}}}`, String(value));
                return text;
              }
            : undefined
        }
        onChange={(markdown) => {
          latest.current = markdown;
          onChange?.(markdown);
        }}
        plugins={[
          headingsPlugin(),
          listsPlugin(),
          quotePlugin(),
          linkPlugin(),
          linkDialogPlugin(),
          tablePlugin(),
          thematicBreakPlugin(),
          codeBlockPlugin({ defaultCodeBlockLanguage: "" }),
          codeMirrorPlugin({ codeBlockLanguages: { "": "Plain text", js: "JavaScript", ts: "TypeScript", py: "Python", sh: "Shell", json: "JSON", yaml: "YAML", md: "Markdown" } }),
          markdownShortcutPlugin(),
          diffSourcePlugin({ viewMode: "rich-text" }),
          toolbarPlugin({
            toolbarContents: () => (
              <DiffSourceToggleWrapper options={["rich-text", "source"]}>
                <UndoRedo />
                <BlockTypeSelect />
                <BoldItalicUnderlineToggles options={["Bold", "Italic"]} />
                <CodeToggle />
                <StrikeThroughSupSubToggles options={["Strikethrough"]} />
                <ListsToggle options={["bullet", "number"]} />
                <CreateLink />
                <InsertTable />
                <InsertThematicBreak />
              </DiffSourceToggleWrapper>
            ),
          }),
        ]}
      />
    </div>
  );
}
