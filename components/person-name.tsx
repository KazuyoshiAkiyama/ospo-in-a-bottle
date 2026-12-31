// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { Icon } from "@/components/icons";
import type { Locale } from "@/src/shared/locale";
import { messages } from "@/src/shared/messages";

export function PersonName({ name, qualified, locale, strong = false }: { name: string; qualified: boolean; locale: Locale; strong?: boolean }) {
  const label = messages(locale).qualifiedBadge;
  return (
    <span className="person-name">
      {strong ? <strong>{name}</strong> : name}
      {qualified ? (
        <span role="img" aria-label={label} title={label}>
          <Icon name="badge" />
        </span>
      ) : null}
    </span>
  );
}
