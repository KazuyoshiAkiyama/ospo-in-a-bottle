// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { InfoTip } from "@/components/info-tip";
import { PasswordForm } from "@/components/password-form";
import { PermissionList } from "@/components/permission-list";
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
    return (
      <>
        <h1>{m.accountTitle}</h1>
        <div style={{ marginTop: 16 }}>
          <PasswordForm available={state.available} />
        </div>
        <section className="card" style={{ marginTop: 16 }}>
          <div className="heading-row">
            <h2>{m.permissionsMine}</h2>
            <InfoTip text={m.permissionsTip} />
          </div>
          <PermissionList permissions={permissions} />
        </section>
      </>
    );
  });
}
