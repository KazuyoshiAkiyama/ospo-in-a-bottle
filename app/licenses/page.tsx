// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import Link from "next/link";
import { LanguageSwitch } from "@/components/language-switch";
import { LicensesBoard, type NoticePackage } from "@/components/licenses-board";
import { ThemeSwitch } from "@/components/theme-switch";
import notices from "@/src/generated/third-party-notices.json";
import { getLocale } from "@/src/server/locale";
import { getOptionalActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { messages } from "@/src/shared/messages";

const COPYRIGHT = "Copyright 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>";

export default async function LicensesPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await getOptionalActor();
    const m = messages(locale);
    const packages = (notices.packages ?? []) as NoticePackage[];
    const body = (
      <>
        <h1>{m.licensesTitle}</h1>
        <p className="lede">{m.licensesLede}</p>
        <section className="card">
          <dl className="facts">
            <dt>{m.copyrightLabel}</dt>
            <dd>{COPYRIGHT}</dd>
            <dt>{m.packageLicense}</dt>
            <dd>
              {m.codeLicense} {m.docsLicense}
            </dd>
          </dl>
        </section>
        <LicensesBoard packages={packages} />
      </>
    );
    if (actor) return body;
    return (
      <div className="login-wrap">
        <section className="login-card" style={{ width: "min(960px, 100%)" }}>
          <div className="login-tools">
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
          {body}
          <p style={{ marginTop: 16 }}>
            <Link href="/login">{m.login}</Link>
          </p>
        </section>
      </div>
    );
  });
}
