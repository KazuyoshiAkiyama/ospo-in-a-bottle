-- SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
-- SPDX-License-Identifier: Apache-2.0
-- すでに入っているデモ利用者の表示名を、英語画面でも読めるローマ字へ直す。
-- メールか、以前の日本語名が一致する行だけを更新する。申請データは消さない。
update users set name = 'Misaki Tanaka'
where name = '田中 美咲' or (lower(email) = 'tanaka@example.com' and name = '田中 美咲');

update users set name = 'Sho Suzuki'
where name = '鈴木 翔' or (lower(email) = 'suzuki@example.com' and name = '鈴木 翔');

update users set name = 'Ren Sato'
where name = '佐藤 蓮' or (lower(email) = 'sato@example.com' and name = '佐藤 蓮');

update users set name = 'Aoi Takahashi'
where name = '高橋 葵' or (lower(email) = 'takahashi@example.com' and name = '高橋 葵');

update users set name = 'Ichiro Yamada'
where name = '山田 一郎' or (lower(email) = 'yamada@example.com' and name = '山田 一郎');
