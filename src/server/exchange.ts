// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
import { isCurrency } from "../shared/currencies";
import { readMergedSettings } from "./config-files";
import { parseCsv } from "./csv";
import { AppError } from "./errors";
import { tokyoToday } from "./training";

const SOURCES = ["frankfurter", "ecb", "table", "manual"] as const;
type Source = (typeof SOURCES)[number];
export type ExchangeConfig = { homeCurrency: string; rateSource: Source; rateTableUrl: string };
export type Rate = { rate: number; date: string; source: string; fetchedAt: string };
type Quote = Pick<Rate, "rate" | "date">;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/** Some sources publish no rate on holidays, and the longest holidays last about a week. */
const MAX_RATE_AGE_DAYS = 10;
const MAX_BYTES = 5_000_000;
const ECB = "https://www.ecb.europa.eu/stats/eurofxref/";

export function loadExchange(): ExchangeConfig {
  const raw = readMergedSettings("exchange.yaml");
  const homeCurrency = String(raw.homeCurrency ?? "");
  const rateSource = raw.rateSource as Source;
  const rateTableUrl = String(raw.rateTableUrl ?? "").trim();
  if (!isCurrency(homeCurrency)) throw new Error("homeCurrency must be a currency code such as JPY");
  if (!SOURCES.includes(rateSource)) throw new Error(`rateSource must be one of ${SOURCES.join(", ")}`);
  if (rateSource === "table" && !/^https?:\/\/[^\s/]+/.test(rateTableUrl)) throw new Error("rateSource is table, so rateTableUrl needs an http or https address");
  return { homeCurrency, rateSource, rateTableUrl };
}

/** The amount of the payment is not a parameter, so that no source can receive it. */
export async function fetchRate(currency: string, day: string, fetchImpl: Fetch = fetch): Promise<Rate> {
  const { homeCurrency, rateSource, rateTableUrl } = loadExchange();
  if (!isCurrency(currency) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new AppError("通貨と支払日を確認してください", 400, "validation");
  if (day > tokyoToday()) throw unavailable("支払日がまだ来ていないため、レートを取得できません。支払った後に記録するか、レートと根拠を入力してください");
  if (rateSource === "manual") throw unavailable("レートの自動取得は設定で止めてあります。レートと根拠を入力してください");
  const readers: Record<Exclude<Source, "manual">, () => Promise<Quote | undefined>> = {
    frankfurter: async () => JSON.parse(await download(fetchImpl, `https://api.frankfurter.dev/v2/rate/${currency}/${homeCurrency}?date=${day}`)) as Quote,
    ecb: async () => ecbQuote(await download(fetchImpl, `${ECB}${daysBetween(day, tokyoToday()) < 80 ? "eurofxref-hist-90d.xml" : "eurofxref-hist.xml"}`, 20_000_000), currency, homeCurrency, day),
    table: async () => tableQuote(await download(fetchImpl, rateTableUrl), currency, day),
  };
  const quote = await readers[rateSource]().catch((error: unknown) => {
    console.warn(`exchange: ${rateSource}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  });
  const age = quote && typeof quote.date === "string" ? daysBetween(quote.date, day) : NaN;
  if (!quote || !Number.isFinite(quote.rate) || quote.rate <= 0 || !(age >= 0 && age <= MAX_RATE_AGE_DAYS)) {
    throw unavailable("為替レートを取得できませんでした。レートと根拠を入力してください");
  }
  return { rate: quote.rate, date: quote.date, source: rateSource, fetchedAt: new Date().toISOString() };
}

function unavailable(message: string): AppError {
  return new AppError(message, 502, "rate_unavailable");
}

async function download(fetchImpl: Fetch, url: string, limit = MAX_BYTES): Promise<string> {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": "ospo-in-a-bottle" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > limit) throw new Error("the answer is too large");
  return text;
}

export function ecbQuote(xml: string, currency: string, home: string, day: string): Quote | undefined {
  const days = [...xml.matchAll(/<Cube time=["'](\d{4}-\d{2}-\d{2})["']>([\s\S]*?)<\/Cube>/g)].sort((a, b) => (a[1] < b[1] ? 1 : -1));
  const found = days.find(([, date]) => date <= day);
  if (!found) return undefined;
  const perEuro = (code: string) => (code === "EUR" ? 1 : Number(new RegExp(`currency=["']${code}["'] rate=["']([\\d.]+)["']`).exec(found[2])?.[1]));
  return { date: found[1], rate: Number((perEuro(home) / perEuro(currency)).toPrecision(8)) };
}

export function tableQuote(csv: string, currency: string, day: string): Quote | undefined {
  const [header, ...lines] = parseCsv(csv).map((row) => row.cells.map((cell) => cell.trim()));
  const [dateAt, currencyAt, rateAt] = ["date", "currency", "rate"].map((name) => header.findIndex((cell) => cell.toLowerCase() === name));
  if (dateAt < 0 || currencyAt < 0 || rateAt < 0) throw new Error("the table needs the columns date, currency, and rate");
  const rows = lines.filter((line) => line[currencyAt] === currency && /^\d{4}-\d{2}-\d{2}$/.test(line[dateAt] ?? "") && line[dateAt] <= day);
  const last = rows.sort((a, b) => (a[dateAt] < b[dateAt] ? 1 : -1))[0];
  return last && { date: last[dateAt], rate: Number(last[rateAt]) };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
