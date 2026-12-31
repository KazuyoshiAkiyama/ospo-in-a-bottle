// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { InfoTip } from "@/components/info-tip";
import { OwnQualification } from "@/components/own-qualification";
import { PasswordForm } from "@/components/password-form";
import { PermissionList } from "@/components/permission-list";
import { BlogSubscriptionToggle } from "@/modules/_articles/components/content-actions";
import { getBlogSubscription } from "@/modules/_articles/blog-mail";
import { moduleEnabled, loadModules } from "@/src/server/modules";
import { can } from "@/src/server/authorize";
import { McpAccountSection } from "@/components/mcp-account-section";
import { portalBaseUrl } from "@/src/server/mcp/base-url";
import { listOwnTokens } from "@/src/server/mcp/tokens";
import { grantableAreas } from "@/src/shared/mcp-capabilities";
import { ownPasswordState } from "@/src/server/accounts";
import { getLocale } from "@/src/server/locale";
import { requireActor } from "@/src/server/page-actor";
import { guardedPage } from "@/src/server/page-load";
import { userPermissions } from "@/src/server/role-admin";
import { messages } from "@/src/shared/messages";

export default async function AccountPage() {
  const locale = await getLocale();
  return guardedPage(locale, async () => {
    const actor = await requireActor();
    const m = messages(locale);
    const state = await ownPasswordState(actor);
    const { permissions } = await userPermissions(actor, actor.id);
    const subscription = moduleEnabled("blog") && can(actor, "blog.subscribe") ? await getBlogSubscription(actor) : null;
    const modules = loadModules();
    const showsMcp = modules.mcp && (can(actor, "mcp.token.create") || can(actor, "mcp.token.revoke.own"));
    return (
      <>
        <h1>{m.accountTitle}</h1>
        {modules.requests ? <OwnQualification actor={actor} locale={locale} /> : null}
        <div style={{ marginTop: 24 }}>
          <PasswordForm available={state.available} />
        </div>
        <section className="card" style={{ marginTop: 16 }}>
          <div className="heading-row">
            <h2>{m.permissionsMine}</h2>
            <InfoTip text={m.permissionsTip} />
          </div>
          <PermissionList permissions={permissions} />
        </section>
        {subscription ? (
          <div style={{ marginTop: 16 }}>
            <BlogSubscriptionToggle initial={subscription.optedIn} mailConfigured={subscription.mailConfigured} />
          </div>
        ) : null}
        {showsMcp ? (
          <div style={{ marginTop: 16 }}>
            <McpAccountSection
              initialTokens={await listOwnTokens(actor)}
              baseUrl={await portalBaseUrl()}
              areas={can(actor, "mcp.token.create") ? grantableAreas(actor.capabilities, modules) : []}
              canRevoke={can(actor, "mcp.token.revoke.own")}
            />
          </div>
        ) : null}
      </>
    );
  });
}
