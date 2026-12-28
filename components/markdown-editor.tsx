"use client";
// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0

import dynamic from "next/dynamic";
import { forwardRef } from "react";
import type { MarkdownEditorHandle, MarkdownEditorProps } from "./markdown-editor-impl";

export type { MarkdownEditorHandle, MarkdownEditorProps };

const Impl = dynamic(() => import("./markdown-editor-impl"), {
  ssr: false,
  loading: () => <div className="md-editor md-editor-loading" aria-busy="true" />,
});

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(function MarkdownEditor(props, ref) {
  return <Impl {...props} editorRef={ref} />;
});
