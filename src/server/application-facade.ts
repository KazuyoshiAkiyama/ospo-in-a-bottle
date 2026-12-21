// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { randomUUID } from "node:crypto";
import { planApplicationDraft } from "./applications";
import { loadTicketConversion } from "./config";
import type { Queryable } from "./db";
import { recordDomainEvent } from "./domain-events";
import { AppError } from "./errors";
import { currentFiscalYear } from "./fiscal";
import { getSettings } from "./settings";
import type { Actor, AppType } from "./types";
import { defaultManagerId, findUserById, toActor } from "./users";
import { appendAudit } from "./audit";

export type TicketDraftRequest = {
  contractVersion: string;
  idempotencyKey: string;
  sourceTicketId: string;
  targetWorkflow: string;
  requesterId: string;
  requestedBy: Actor;
  title: string;
  summary: string;
  relatedRepoUrl: string;
};

export type TicketDraftResult = {
  result: "ok";
  draftId: string;
  targetUrl: string;
  write: (tx: Queryable) => Promise<void>;
};

const APP_TARGETS = new Set<AppType>(["contribution", "publication", "event_attendance", "event_talk", "sponsorship"]);

export async function createDraftFromTicket(dto: TicketDraftRequest): Promise<TicketDraftResult> {
  if (dto.contractVersion !== "1") throw new AppError("変換の版が違います", 400, "validation");
  const title = dto.title.trim();
  const summary = dto.summary.trim();
  if (!title || !summary) throw new AppError("件名と内容が必要です", 400, "validation");
  const file = loadTicketConversion();
  if (file.contractVersion !== "1") throw new AppError("変換定義の版が不正です", 500, "ticket_conversion");
  const target = file.targets[dto.targetWorkflow];
  if (!target?.enabled) throw new AppError("この変換先は使えません", 400, "target_disabled");
  const requester = await findUserById(dto.requesterId);
  if (!requester) throw new AppError("依頼者が見つかりません", 404, "not_found");
  const applicant = toActor(requester, { authMode: dto.requestedBy.authMode });
  const repo = dto.relatedRepoUrl.trim();

  if (APP_TARGETS.has(dto.targetWorkflow as AppType)) {
    const settings = await getSettings();
    const year = currentFiscalYear(new Date(), settings.fiscalYearStartMonth);
    const type = dto.targetWorkflow as AppType;
    const data = type === "contribution"
      ? {
          title,
          projectName: title,
          repositoryUrl: repo,
          contributionType: "other",
          description: summary,
          purpose: "問い合わせから作成した下書きです。",
          claDcoConfirmed: false,
          confidentialClear: false,
        }
      : type === "publication"
        ? {
            title,
            projectName: title,
            repositoryUrl: repo,
            license: "MIT",
            description: summary,
            purpose: summary,
            containsCompanyCode: false,
            thirdPartyCode: "dependency",
            confidentialClear: false,
            copyrightClear: false,
            patentClear: false,
          }
        : {
            title,
            eventName: title,
            eventUrl: repo,
            purpose: summary,
            talkTitle: title,
            abstract: summary,
            kind: "sponsor",
          };
    const plan = await planApplicationDraft({
      actor: dto.requestedBy,
      applicant,
      type,
      fiscalYear: year,
      data,
      sourceTicketId: dto.sourceTicketId,
    });
    return { result: "ok", draftId: plan.id, targetUrl: `/applications/${plan.id}`, write: plan.write };
  }

  if (dto.targetWorkflow === "project_review") {
    if (!/^https?:\/\/[^\s]+$/.test(repo)) throw new AppError("リポジトリURLを入力してください", 400, "validation");
    const id = randomUUID();
    return {
      result: "ok",
      draftId: id,
      targetUrl: `/projects/${id}`,
      write: async (tx) => {
        await tx.query(
          `insert into projects (id, name, repo_url, tier, status) values ($1, $2, $3, 'unset', 'candidate')`,
          [id, title.slice(0, 120), repo.replace(/\/+$/, "").toLowerCase()],
        );
        await appendAudit(tx, {
          entityType: "project",
          entityId: id,
          actorUserId: dto.requestedBy.id,
          viewerSub: dto.requestedBy.viewerSub,
          action: "create",
          toStatus: "candidate",
          payload: { sourceTicketId: dto.sourceTicketId },
        });
      },
    };
  }

  if (dto.targetWorkflow === "contributor_qualification") {
    const id = randomUUID();
    const managerId = applicant.managerId ?? (await defaultManagerId());
    return {
      result: "ok",
      draftId: id,
      targetUrl: `/qualifications/${id}`,
      write: async (tx) => {
        await tx.query(
          `insert into qualifications (id, developer_id, status, manager_id, note)
           values ($1, $2, 'draft', $3, $4)`,
          [id, applicant.id, managerId, summary],
        );
        await appendAudit(tx, {
          entityType: "qualification",
          entityId: id,
          actorUserId: dto.requestedBy.id,
          viewerSub: dto.requestedBy.viewerSub,
          action: "create",
          toStatus: "draft",
          payload: { sourceTicketId: dto.sourceTicketId },
        });
      },
    };
  }

  throw new AppError("この変換先は使えません", 400, "target_disabled");
}

export async function recordTicketConverted(
  tx: Queryable,
  input: { ticketId: string; draftId: string; targetWorkflow: string; requesterId: string; requestedBy: string },
): Promise<void> {
  await recordDomainEvent(tx, "TicketConvertedToApplication", {
    ticketId: input.ticketId,
    applicationId: input.draftId,
    targetWorkflow: input.targetWorkflow,
    requesterId: input.requesterId,
    requestedBy: input.requestedBy,
  });
}
