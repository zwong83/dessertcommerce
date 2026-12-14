import { randomUUID } from "node:crypto";
import { appendFile, mkdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { unlinkSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const messages = {
  "service.started": "Service started.",
  "service.stopped": "Service stopped.",
  "service.failed": "Service could not complete its operation.",
  "request.completed": "HTTP request completed.",
  "request.failed": "HTTP request failed.",
  "backend.completed": "Backend response completed.",
  "backend.failed": "Backend request failed.",
  "response.cancelled": "Response consumption was cancelled.",
} as const;
export type LogEvent = keyof typeof messages;
export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";
export type LogFields = Partial<Record<"operation" | "request_id" | "web_request_id" | "upstream_request_id" | "trace_id" | "span_id" | "parent_span_id" | "status" | "duration_ms" | "error_code" | "error_type" | "reason_code", string | number>>;
const ranks = { DEBUG: 10, INFO: 20, WARN: 30, ERROR: 40 };
const identifier = /^[A-Za-z0-9_.-]{1,80}$/;
const runIdentifier = /^[A-Za-z0-9_-]{1,80}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function safeRequestId(value: string | null | undefined): string | undefined {
  return value && uuid.test(value) ? value : undefined;
}
function safeFields(fields: LogFields): Record<string, string | number> {
  const safe: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (["status", "duration_ms"].includes(key)) {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) safe[key] = Math.round(value);
    } else if (["request_id", "web_request_id", "upstream_request_id"].includes(key)) {
      if (typeof value === "string" && safeRequestId(value)) safe[key] = value;
    } else if (["trace_id", "span_id", "parent_span_id"].includes(key)) {
      const pattern = key === "trace_id" ? /^[0-9a-f]{32}$/ : /^[0-9a-f]{16}$/;
      if (typeof value === "string" && pattern.test(value) && !/^0+$/.test(value)) safe[key] = value;
    } else if (["operation", "error_code", "error_type", "reason_code"].includes(key)) {
      if (typeof value === "string" && identifier.test(value)) safe[key] = value;
    }
  }
  return safe;
}

export interface LoggerOptions {
  directory?: string; runId?: string; service?: string; maxBytes?: number; backups?: number;
  maxPending?: number; level?: LogLevel; fallback?: () => void;
}
/** Accepts only catalogued messages and allowlisted scalar fields; never exception text. */
export class FileLogger {
  readonly directory: string;
  readonly runId: string;
  private readonly service: string;
  private readonly maxBytes: number;
  private readonly backups: number;
  private readonly maxPending: number;
  private readonly level: LogLevel;
  private readonly fallback: () => void;
  private queue = Promise.resolve();
  private pending = 0;
  private lastFallback = 0;
  private lastHeartbeat = 0;
  private closed = false;

  constructor(options: LoggerOptions = {}) {
    this.runId = runIdentifier.test(options.runId ?? process.env.SWEETCOMMERCE_RUN_ID ?? "")
      ? (options.runId ?? process.env.SWEETCOMMERCE_RUN_ID)! : randomUUID();
    this.service = identifier.test(options.service ?? "web") ? (options.service ?? "web") : "web";
    this.directory = join(resolve(options.directory ?? process.env.SWEETCOMMERCE_LOG_DIR ?? (basename(process.cwd()) === "frontend" ? "../logs" : "logs")), this.runId,
      `${this.service}-${process.pid}-${randomUUID().slice(0, 8)}`);
    this.maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
    this.backups = options.backups ?? 3;
    this.maxPending = options.maxPending ?? 2048;
    const configured = options.level ?? process.env.SWEETCOMMERCE_LOG_LEVEL;
    this.level = configured && configured in ranks ? configured as LogLevel : "INFO";
    this.fallback = options.fallback ?? (() => process.stderr.write("SweetCommerce log files are temporarily unavailable.\n"));
  }

  log(level: LogLevel, event: LogEvent, fields: LogFields = {}) {
    try { this.enqueue(level, event, fields); } catch { this.warn(); }
  }

  private enqueue(level: LogLevel, event: LogEvent, fields: LogFields) {
    if (this.closed || !Object.hasOwn(messages, event) || !Object.hasOwn(ranks, level) || ranks[level] < ranks[this.level]) return;
    if (this.pending >= this.maxPending) { this.warn(); return; }
    const metadata = {
      event_id: randomUUID(), run_id: this.runId, service: this.service, process_id: process.pid,
      release: identifier.test(process.env.SWEETCOMMERCE_RELEASE ?? "") ? process.env.SWEETCOMMERCE_RELEASE : "local",
      environment: ["development", "test", "production"].includes(process.env.SWEETCOMMERCE_ENV ?? process.env.NODE_ENV ?? "")
        ? process.env.SWEETCOMMERCE_ENV ?? process.env.NODE_ENV : "development",
      ...safeFields(fields),
    };
    const line = `${new Date().toISOString()} ${level.padEnd(5)} [${this.service}/diagnostics] ${event} ${messages[event]} ${Object.entries(metadata).map(([key, value]) => `${key}=${value}`).join(" ")}\n`;
    this.pending++;
    this.queue = this.queue.then(async () => {
      await mkdir(this.directory, { recursive: true });
      if (Date.now() - this.lastHeartbeat > 30_000) {
        await writeFile(join(this.directory, ".active"), "active\n");
        await writeFile(join(dirname(this.directory), ".sweetcommerce-run"), "");
        this.lastHeartbeat = Date.now();
      }
      await this.append("application.log", line);
      if (level === "ERROR") await this.append("error.log", line);
    }).catch(() => this.warn()).finally(() => { this.pending--; });
  }

  private warn() {
    if (Date.now() - this.lastFallback < 60_000) return;
    this.lastFallback = Date.now();
    try { this.fallback(); } catch { /* Diagnostics must not interrupt commerce. */ }
  }

  private async append(name: string, line: string) {
    const path = join(this.directory, name);
    let size = 0;
    try { size = (await stat(path)).size; } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (size > 0 && size + Buffer.byteLength(line) > this.maxBytes) {
      for (let index = this.backups; index >= 1; index--) {
        const from = index === 1 ? path : `${path}.${index - 1}`;
        const to = `${path}.${index}`;
        try { await unlink(to); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        try { await rename(from, to); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      }
    }
    await appendFile(path, line, "utf8");
  }

  async flush(timeoutMs = 2000) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([this.queue, new Promise<void>(resolve => { timeout = setTimeout(resolve, timeoutMs); })]);
    if (timeout) clearTimeout(timeout);
  }

  async close() {
    this.closed = true;
    await this.flush();
    // Leave a marker if pending I/O may still be active.
    if (!this.pending) await unlink(join(this.directory, ".active")).catch(() => undefined);
  }

  releaseMarkerOnExit() {
    if (!this.pending) {
      try { unlinkSync(join(this.directory, ".active")); } catch { /* Best effort only. */ }
    }
  }
}

const globalLogger = globalThis as typeof globalThis & { sweetCommerceLogger?: FileLogger };
export function serverLogger() {
  if (!globalLogger.sweetCommerceLogger) {
    const logger = globalLogger.sweetCommerceLogger = new FileLogger();
    process.once("beforeExit", () => { void logger.close(); });
    // Next.js handles termination itself; do not override its signal handlers.
    process.once("exit", () => logger.releaseMarkerOnExit());
  }
  return globalLogger.sweetCommerceLogger;
}
