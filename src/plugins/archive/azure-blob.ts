// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { AppError } from "../../server/errors";
import type { ArchiveTarget } from "../types";
import { identityToken, objectKey, storedFrom } from "./shared";

export type AzureBlobDeps = {
  account?: string;
  clientId?: string;
  fetchImpl?: typeof fetch;
  token?: () => Promise<string>;
};

// 不変期間はコンテナー側のポリシーが付ける。定義は deploy/azure-vm/terraform/retention.tf。
// ここはマネージド ID で Blob を置くだけにする。
export function azureBlobTarget(deps: AzureBlobDeps = {}): ArchiveTarget {
  const account = (deps.account ?? process.env.AZURE_STORAGE_ACCOUNT ?? "").trim();
  const clientId = (deps.clientId ?? process.env.AZURE_CLIENT_ID ?? "").trim();
  const fetchImpl = deps.fetchImpl ?? fetch;
  return {
    id: "azure-blob",
    async put(object) {
      if (!/^[a-z0-9]{3,24}$/.test(account)) {
        throw new AppError("AZURE_STORAGE_ACCOUNT が未設定です", 500, "archive_unconfigured");
      }
      if (object.fiscalYear == null) throw new AppError("年度が不正です", 400, "validation");
      const token = deps.token
        ? await deps.token()
        : await identityToken("https://storage.azure.com/", clientId, fetchImpl);
      const key = objectKey(object);
      const container = `archive-fy${object.fiscalYear}`;
      const url = `https://${account}.blob.core.windows.net/${container}/${key}`;
      const response = await fetchImpl(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "x-ms-version": "2023-11-03",
          "x-ms-blob-type": "BlockBlob",
          "content-type": object.contentType,
          "content-length": String(object.bytes.length),
        },
        body: new Uint8Array(object.bytes),
      });
      if (!response.ok) throw new AppError("Blob への保存に失敗しました", 502, "archive_failed");
      return storedFrom(key, object.bytes);
    },
  };
}
