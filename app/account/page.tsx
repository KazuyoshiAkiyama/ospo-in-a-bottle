// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { PasswordForm } from "@/components/password-form";
import { BlogSubscriptionToggle } from "@/components/content-actions";
import { getBlogSubscription } from "@/src/server/blog-mail";
import { featureEnabled } from "@/src/server/features";
import { ownPasswordState } from "@/src/server/accounts";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { messages } from "@/src/shared/messages";

export default async function AccountPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const state = await ownPasswordState(actor);
    return (
      <>
        <h1>{m.accountTitle}</h1>
        <div style={{ marginTop: 16 }}>
          <PasswordForm available={state.available} />
        </div>
        {featureEnabled("blog") ? (
          <div style={{ marginTop: 16 }}>
            <BlogSubscriptionToggle initial={(await getBlogSubscription(actor)).optedIn} mailConfigured={(await getBlogSubscription(actor)).mailConfigured} />
          </div>
        ) : null}
      </>
    );
  });
}
