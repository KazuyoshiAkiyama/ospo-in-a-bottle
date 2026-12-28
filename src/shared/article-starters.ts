// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
// Starter reading-library articles (Japanese and English). Shared by the server seed and the static demo.
export type StarterArticle = {
  slug: string;
  language: "ja" | "en";
  category: "case-study" | "licenses" | "guides";
  title: string;
  summary: string;
  tags: string[];
  example: boolean;
  bodyMd: string;
};

export const STARTER_ARTICLES: StarterArticle[] = [
  {
    slug: "permissive-vs-copyleft",
    language: "en",
    category: "licenses",
    title: "Permissive and copyleft licenses: what changes for you",
    summary: "A plain overview of the two big families of open source licenses and the questions to ask before using or releasing code.",
    tags: ["license", "copyleft", "permissive"],
    example: false,
    bodyMd: `Open source licenses are usually grouped into two families. This article explains the general ideas. It is not legal advice; when a decision matters, check with your OSPO or legal team.

## Permissive licenses

Examples: MIT, BSD 2-Clause, BSD 3-Clause, Apache License 2.0.

- You may use, modify and redistribute the code, including in proprietary products.
- You must keep the copyright notice and the license text.
- Apache License 2.0 also includes an explicit patent grant and asks you to note significant changes.

## Copyleft licenses

Examples: GPL-2.0, GPL-3.0, LGPL, AGPL-3.0, MPL-2.0.

- You may use, modify and redistribute the code.
- When you **distribute** a derived work, you generally must provide the source code under the same license.
- The strength differs: the LGPL and MPL-2.0 apply copyleft to a narrower part (the library or the modified files), while the GPL applies to the whole derived work. The AGPL also covers software that users interact with over a network.

## Questions to ask

1. Are we only using the software internally, or distributing it (including in a product or container image)?
2. Are we combining it with our own code, and how (linking, copying, modifying)?
3. What does our organization's policy say about this license?

| Family | Typical examples | Source disclosure when distributing derivatives |
| --- | --- | --- |
| Permissive | MIT, BSD, Apache-2.0 | Not required (notices must be kept) |
| Weak copyleft | LGPL, MPL-2.0 | Required for the covered part |
| Strong copyleft | GPL, AGPL | Required for the derived work |

See the [SPDX License List](https://spdx.org/licenses/) for the exact text of each license.
`,
  },
  {
    slug: "permissive-vs-copyleft-ja",
    language: "ja",
    category: "licenses",
    title: "許容型ライセンスとコピーレフト型ライセンスの違い",
    summary: "オープンソースライセンスの大きな2つの系統と、コードを使う・公開する前に確認したいことを整理します。",
    tags: ["ライセンス", "コピーレフト", "許容型"],
    example: false,
    bodyMd: `オープンソースライセンスは、大きく2つの系統に分けて説明されることがよくあります。この記事は一般的な考え方を紹介するもので、法的助言ではありません。判断が必要なときは、OSPOや法務担当に確認してください。

## 許容型（パーミッシブ）ライセンス

例: MIT、BSD 2-Clause、BSD 3-Clause、Apache License 2.0

- 利用・改変・再配布ができ、プロプライエタリな製品に組み込むこともできます。
- 著作権表示とライセンス本文を保持する必要があります。
- Apache License 2.0 には明示的な特許許諾があり、重要な変更を記載することが求められます。

## コピーレフト型ライセンス

例: GPL-2.0、GPL-3.0、LGPL、AGPL-3.0、MPL-2.0

- 利用・改変・再配布ができます。
- 派生物を**配布**するときは、原則として同じライセンスでソースコードを提供する必要があります。
- 効力が及ぶ範囲は異なります。LGPL や MPL-2.0 はライブラリや変更したファイルなど比較的狭い範囲に、GPL は派生物全体に及びます。AGPL はネットワーク越しに利用させる場合も対象になります。

## 確認したいこと

1. 社内で使うだけか、配布するのか（製品やコンテナイメージへの同梱を含む）
2. 自社のコードとどう組み合わせるのか（リンク、コピー、改変）
3. 組織のポリシーでそのライセンスがどう扱われているか

| 系統 | 代表例 | 派生物を配布するときのソース開示 |
| --- | --- | --- |
| 許容型 | MIT、BSD、Apache-2.0 | 不要（表示の保持は必要） |
| 弱いコピーレフト | LGPL、MPL-2.0 | 対象部分について必要 |
| 強いコピーレフト | GPL、AGPL | 派生物について必要 |

各ライセンスの正確な本文は [SPDX License List](https://spdx.org/licenses/) で確認できます。
`,
  },
  {
    slug: "first-contribution",
    language: "en",
    category: "guides",
    title: "How to make your first open source contribution",
    summary: "Small, practical steps from finding a project to opening your first pull request.",
    tags: ["contribution", "getting-started"],
    example: false,
    bodyMd: `A first contribution does not have to be a big feature. Fixing a typo, improving documentation or reporting a well-described bug all help a project.

## 1. Check your organization's rules

Before contributing on behalf of your employer, check whether approval is needed. In OSPO in a Bottle you can send a contribution request or, when your qualification allows it, file a contribution note.

## 2. Pick a project you use

Contributing to a project you already use makes it easier to understand the problem and to test your change.

## 3. Read the project's guides

Look for \`README\`, \`CONTRIBUTING\`, \`CODE_OF_CONDUCT\` and the license. Follow the project's preferred workflow (issues, pull requests, mailing lists).

## 4. Start small

- Fix a typo or broken link in the documentation.
- Reproduce a bug and add details to an existing issue.
- Add a test for a case that is not covered.

## 5. Open the change and respond to review

Describe what you changed and why. Reviews are a normal part of the process; reply politely and update your change when asked.

## 6. Record what you did

Keep a short note of the project, the change and the outcome. It helps your team see the value of upstream work.
`,
  },
  {
    slug: "first-contribution-ja",
    language: "ja",
    category: "guides",
    title: "はじめてのオープンソースコントリビューション",
    summary: "プロジェクト探しから最初のプルリクエストまで、無理なく始められる手順を紹介します。",
    tags: ["コントリビューション", "はじめかた"],
    example: false,
    bodyMd: `最初のコントリビューションは、大きな機能追加でなくてもかまいません。誤字の修正、ドキュメントの改善、状況を丁寧に書いたバグ報告も、プロジェクトの役に立ちます。

## 1. 組織のルールを確認する

勤務先の業務として貢献する前に、承認が必要かどうかを確認します。OSPO in a Bottle では貢献申請を出すか、資格の条件を満たしていれば届け出で記録できます。

## 2. 自分が使っているプロジェクトを選ぶ

普段使っているプロジェクトなら、課題を理解しやすく、変更の動作確認もしやすくなります。

## 3. プロジェクトの案内を読む

\`README\`、\`CONTRIBUTING\`、\`CODE_OF_CONDUCT\`、ライセンスを確認します。課題管理、プルリクエスト、メーリングリストなど、プロジェクトが勧めている進め方に従います。

## 4. 小さなところから始める

- ドキュメントの誤字やリンク切れを直す
- バグを再現し、既存の課題に詳しい情報を追加する
- まだ試されていないケースのテストを追加する

## 5. 変更を送り、レビューに対応する

何をなぜ変えたのかを説明します。レビューは通常の流れです。丁寧に返事をし、求められたら変更を更新します。

## 6. 行ったことを記録する

プロジェクト名、変更内容、結果を短く残しておくと、上流への貢献の価値をチームで共有しやすくなります。
`,
  },
  {
    slug: "example-case-study-docs-fix",
    language: "en",
    category: "case-study",
    title: "Example case study: fixing documentation in a library we use",
    summary: "A fictional example that shows how a contribution case study can be written. Not a real event.",
    tags: ["case-study", "example", "documentation"],
    example: true,
    bodyMd: `> **Example.** This is a fictional case study written to show the format. The people, project and outcome are not real.

## Background

A development team noticed that the setup instructions of a library they used were out of date.

## What we did

1. Checked the internal rules for contributing.
2. Reproduced the problem with the current release.
3. Opened an issue describing the expected and actual steps.
4. Submitted a small pull request that updated the instructions.

## Outcome

The example ends with the change being reviewed and merged by the maintainers.

## Lessons

- Small documentation fixes are a good first contribution.
- Describing the reproduction steps helped the review.
`,
  },
  {
    slug: "example-case-study-docs-fix-ja",
    language: "ja",
    category: "case-study",
    title: "事例（サンプル）: 利用しているライブラリのドキュメント修正",
    summary: "コントリビューション事例の書き方を示すための架空のサンプルです。実際の出来事ではありません。",
    tags: ["事例", "サンプル", "ドキュメント"],
    example: true,
    bodyMd: `> **サンプル。** この記事は書き方を示すための架空の事例です。登場する人・プロジェクト・結果は実在しません。

## 背景

開発チームが、利用しているライブラリのセットアップ手順が古くなっていることに気づきました。

## 行ったこと

1. 社内の貢献ルールを確認した
2. 最新リリースで問題を再現した
3. 期待する手順と実際の手順を書いた課題を登録した
4. 手順を更新する小さなプルリクエストを送った

## 結果

このサンプルでは、メンテナーによるレビューを経て変更がマージされた、という流れにしています。

## 学び

- 小さなドキュメント修正は、最初のコントリビューションに向いています。
- 再現手順を書くことで、レビューが進めやすくなりました。
`,
  },
];

export type StarterBlogPost = {
  slug: string;
  language: "ja" | "en";
  title: string;
  summary: string;
  tags: string[];
  bodyMd: string;
};

export const STARTER_BLOG_POSTS: StarterBlogPost[] = [
  {
    slug: "welcome-to-the-tech-blog",
    language: "en",
    title: "Welcome to the OSPO tech blog",
    summary: "Anyone signed in can write a draft. OSPO reviews and publishes posts.",
    tags: ["announcement"],
    bodyMd: `This is the tech blog of OSPO in a Bottle.

- **Write**: choose *Write* to start a draft in the visual Markdown editor.
- **Ask for publication**: send your draft to OSPO when it is ready.
- **Get posts by email**: turn on blog email on your account page. It is off by default.

Share tips, tools and lessons learned from working with open source.
`,
  },
  {
    slug: "welcome-to-the-tech-blog-ja",
    language: "ja",
    title: "OSPOテックブログへようこそ",
    summary: "ログインしている人なら誰でも下書きを書けます。公開はOSPOが確認して行います。",
    tags: ["お知らせ"],
    bodyMd: `OSPO in a Bottle のテックブログです。

- **書く**: 「書く」から、見たまま編集できるMarkdownエディタで下書きを始められます。
- **公開を依頼する**: 下書きができたらOSPOに公開を依頼します。
- **メールで受け取る**: アカウント画面でブログのメール配信をオンにできます。初期設定はオフです。

オープンソースに関わる中で得たコツ、ツール、学びを共有しましょう。
`,
  },
];
