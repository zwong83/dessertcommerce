import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ChildProcess } from "node:child_process";
import { FileLogger } from "../frontend/server/diagnostics/logger";

/** Initialize before configuration validation, and pass this metadata to every child. */
export function initializeRun(service = "launcher") {
  process.env.SWEETCOMMERCE_RUN_ID ??= randomUUID();
  process.env.SWEETCOMMERCE_LOG_DIR = resolve(process.env.SWEETCOMMERCE_LOG_DIR ?? fileURLToPath(new URL("../logs", import.meta.url)));
  process.env.SWEETCOMMERCE_RELEASE ??= "local";
  const logger = new FileLogger({ service });
  process.env.SWEETCOMMERCE_RUN_ID = logger.runId;
  return logger;
}

export function observeChild(logger: FileLogger, child: ChildProcess, operation: string) {
  let failedToSpawn = false;
  child.once("spawn", () => logger.log("INFO", "service.started", { operation }));
  child.once("error", () => {
    failedToSpawn = true;
    logger.log("ERROR", "service.failed", { operation, reason_code: "spawn_failed" });
  });
  child.once("close", (code, signal) => logger.log(code && !signal && !failedToSpawn ? "ERROR" : "INFO",
    code && !signal && !failedToSpawn ? "service.failed" : "service.stopped", { operation, status: code ?? 0,
      reason_code: signal ? "signal_received" : "process_exited" }));
  return child;
}
