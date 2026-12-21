<!-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp> -->
<!-- SPDX-License-Identifier: CC-BY-4.0 -->

# OSPO in a Bottle の文書

OSPO in a Bottle は、オープンソース窓口の申請、審査、資格、研修、イベントを1台のサーバーで扱うポータルです。このサイトは、導入、利用、運用の手順をまとめた文書です。

窓口の担当者と申請者が同じ画面を使います。申請の判断、資格の付与、金額の閲覧は、権限のあるロールだけが行えます。

## 読み始める文書

目的に合わせて、次の文書から読んでください。

| 文書 | 読者 | 内容 |
| --- | --- | --- |
| [セットアップガイド](setup-guide.md) | 導入する担当者 | 単一VMへの導入、認証、初期管理者、SMTP |
| [利用者ガイド](user-guide.md) | 申請者と承認者 | ログイン、申請、承認、差戻し |
| [管理者ガイド](admin-guide.md) | 管理者 | 設定、アカウント、メール、年度の写し、バックアップ |

導入が終わっていない場合は、セットアップガイドから始めてください。画面の操作だけが必要な場合は、利用者ガイドを開いてください。

## ライセンス

コードは Apache License 2.0 です。ドキュメント（`docs/`）は CC BY 4.0 です。著作権表示は次のとおりです。

Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>

依存パッケージのライセンスは [サードパーティライセンス](licenses.md) にあります。
