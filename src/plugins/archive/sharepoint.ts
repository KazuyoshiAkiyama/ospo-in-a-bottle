// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "../../server/errors";
import type { ArchiveTarget } from "../types";
import { identityToken, objectKey, storedFrom } from "./shared";

export type SharePointDeps = {
  siteId?: string;
  driveId?: string;
  clientId?: string;
  fetchImpl?: typeof fetch;
  token?: () => Promise<string>;
};

// TODO: 実在の SharePoint テナントでは未確認。
// site と drive があるときだけ Graph の /sites/{site}/drives/{drive}/root:/{path}:/content へ PUT する。
export function sharePointTarget(deps: SharePointDeps = {}): ArchiveTarget {
  const siteId = (deps.siteId ?? process.env.SHAREPOINT_SITE_ID ?? "").trim();
  const driveId = (deps.driveId ?? process.env.SHAREPOINT_DRIVE_ID ?? "").trim();
  const clientId = (deps.clientId ?? process.env.AZURE_CLIENT_ID ?? "").trim();
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    id: "sharepoint",
    async put(object) {
      if (!siteId || !driveId) {
        throw new AppError(
          "SharePoint への保存は未設定です。TODO: SHAREPOINT_SITE_ID と SHAREPOINT_DRIVE_ID を渡すと、Graph の /sites/{site}/drives/{drive}/root:/{path}:/content へ送ります。",
          500,
          "archive_unconfigured",
        );
      }
      const token = deps.token ? await deps.token() : await identityToken("https://graph.microsoft.com", clientId, fetchImpl);
      const key = objectKey(object);
      const encoded = key.split("/").map((part) => encodeURIComponent(part)).join("/");
      const url = `https://graph.microsoft.com/v1.0/sites/${encodeURIComponent(siteId)}/drives/${encodeURIComponent(driveId)}/root:/${encoded}:/content`;
      const response = await fetchImpl(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "content-type": object.contentType,
        },
        body: new Uint8Array(object.bytes),
      });
      if (!response.ok) throw new AppError("SharePoint への保存に失敗しました", 502, "archive_failed");
      return storedFrom(key, object.bytes);
    },
  };
}
