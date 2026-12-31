// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import type { Locale } from "../shared/locale";
import { readMergedSettings } from "./config-files";

type Theme = "light" | "dark";
type Text = Record<Locale, string>;
export type Site = { name: Text; tagline: Text; accent: Record<Theme, string> };

const BACKGROUND: Record<Theme, string> = { light: "#f2f2f7", dark: "#161618" };
const INK = ["#ffffff", "#161618"];
const READABLE = 4.5;

export function loadSite(): Site {
  const raw = readMergedSettings("site.yaml") as { name?: Partial<Text>; tagline?: Partial<Text>; accent?: Partial<Record<Theme, unknown>> };
  return { name: text(raw.name, "name"), tagline: text(raw.tagline, "tagline"), accent: { light: accent(raw.accent, "light"), dark: accent(raw.accent, "dark") } };
}

function text(value: Partial<Text> | undefined, key: string): Text {
  const ja = String(value?.ja ?? "").trim();
  const en = String(value?.en ?? "").trim();
  if (!ja || !en) throw new Error(`${key} needs a text for ja and en`);
  return { ja, en };
}

function accent(value: Partial<Record<Theme, unknown>> | undefined, theme: Theme): string {
  const color = String(value?.[theme] ?? "").trim().toLowerCase();
  if (!color) return "";
  if (!/^#[0-9a-f]{6}$/.test(color)) throw new Error(`accent.${theme} must look like "#0055d4"`);
  const ratio = contrast(color, BACKGROUND[theme]);
  if (ratio < READABLE) {
    throw new Error(`accent.${theme} ${color} is hard to read on the background (contrast ${ratio.toFixed(1)}, at least ${READABLE} is needed). Use a ${theme === "light" ? "darker" : "lighter"} color`);
  }
  return color;
}

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

export function accentCss(site: Site): string {
  const rule = (theme: Theme) => {
    const color = site.accent[theme];
    if (!color) return "";
    const ink = INK.reduce((best, item) => (contrast(item, color) > contrast(best, color) ? item : best));
    return `--accent:${color};--accent-pressed:color-mix(in srgb,${color} 82%,${theme === "light" ? "black" : "white"});--on-accent:${ink};`;
  };
  const [light, dark] = [rule("light"), rule("dark")];
  return [
    light && `html:root[data-theme="light"]{${light}}@media (prefers-color-scheme:light){html:root:not([data-theme]){${light}}}`,
    dark && `html:root[data-theme="dark"]{${dark}}@media (prefers-color-scheme:dark){html:root:not([data-theme]){${dark}}}`,
  ].join("");
}
