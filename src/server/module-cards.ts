// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { manifests, type ModuleId } from "../../modules/manifests";
import { moduleRoutes } from "../../modules/routes";
import type { HomeCard } from "../../modules/server-types";
import type { Locale } from "../shared/locale";
import { can } from "./authorize";
import { moduleEnabled } from "./modules";
import type { Actor } from "./types";

export async function moduleCards(actor: Actor, locale: Locale): Promise<(HomeCard & { id: ModuleId })[]> {
  const cards = await Promise.all(
    manifests.map(async ({ id }) => {
      const card = moduleRoutes[id]?.homeCard;
      if (!card || !moduleEnabled(id) || !can(actor, card.needs)) return [];
      try {
        return [{ ...(await withinTwoSeconds(card.load({ actor, locale }))), id }];
      } catch (error) {
        console.error(`home card of ${id}:`, error);
        return [];
      }
    }),
  );
  return cards.flat();
}

function withinTwoSeconds<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("took over 2 seconds")), 2000);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
