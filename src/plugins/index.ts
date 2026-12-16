import { loadPluginsFile } from "../server/config";
import { AppError } from "../server/errors";
import { logNotifier } from "./notifier/log";
import type { Notifier } from "./types";

export function getNotifier(): Notifier {
  const { notifier } = loadPluginsFile();
  if (notifier === "log") return logNotifier;
  throw new AppError(`未対応の通知プラグインです: ${notifier}`, 500, "plugin");
}

export async function safeNotify(event: Parameters<Notifier["notify"]>[0]): Promise<void> {
  try {
    await getNotifier().notify(event);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "notify failed");
  }
}
