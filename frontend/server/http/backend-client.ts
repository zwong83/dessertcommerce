import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { recoveryUrl, sessionEnded } from "../../session-recovery";
import { invoicesEnabled } from "../../features";
import type { components, operations } from "@/contracts/standard-v1";
import { ApiProblem } from "./problem";
import { requestCookie, sessionCookieName } from "./request";
import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { serverLogger, safeRequestId } from "../diagnostics/logger";
import { beginOperation, inOperation, injectTrace, observedBody, operationFields, safeFailure } from "../diagnostics/tracing";

const requestHeaders = [
  "origin", "x-csrf-token", "idempotency-key", "if-match", "content-type", "x-file-media-type",
] as const;
const responseHeaders = [
  "cache-control", "content-disposition", "content-type", "retry-after", "x-content-type-options", "x-request-id", "x-trace-id",
] as const;

const unavailable = () => new ApiProblem("DEPENDENCY_UNAVAILABLE", 503, "The ordering service is temporarily unavailable.");

function backendUrl(path: string, query = "") {
  const origin = new URL(process.env.SWEETCOMMERCE_API_ORIGIN ?? "http://127.0.0.1:8000");
  if (
    !["http:", "https:"].includes(origin.protocol) ||
    origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash
  ) throw unavailable();
  origin.pathname = "/api/v1/" + path;
  origin.search = query;
  return origin;
}

async function callBackend(path: string, query: string, init: RequestInit & { duplex?: "half" }) {
  const operation = beginOperation("backend.request", SpanKind.CLIENT);
  const started = performance.now();
  return inOperation(operation, async () => {
    try {
      const headers = new Headers(init.headers);
      injectTrace(operation, headers);
      const upstream = await fetch(backendUrl(path, query), {
        ...init, headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
      });
      const body = observedBody(upstream.body, (reason, error) => {
        if (reason === "failed" || upstream.status >= 500) operation.span.setStatus({ code: SpanStatusCode.ERROR });
        serverLogger().log(reason === "failed" ? "ERROR" : reason === "cancelled" ? "WARN" : "INFO",
          reason === "failed" ? "backend.failed" : reason === "cancelled" ? "response.cancelled" : "backend.completed",
          { ...operationFields(operation), operation: "backend.request", status: upstream.status,
            upstream_request_id: safeRequestId(upstream.headers.get("x-request-id")), duration_ms: performance.now() - started,
            ...(error ? safeFailure(error) : {}) });
        operation.span.end();
      });
      return new Response(body, { status: upstream.status, statusText: upstream.statusText, headers: upstream.headers });
    } catch (error) {
      serverLogger().log("ERROR", "backend.failed", { ...operationFields(operation), operation: "backend.request",
        error_code: "DEPENDENCY_UNAVAILABLE", duration_ms: performance.now() - started, ...safeFailure(error) });
      operation.span.setStatus({ code: SpanStatusCode.ERROR });
      operation.span.end();
      const problem = unavailable();
      problem.diagnosticLogged = true;
      throw problem;
    }
  });
}

export async function relayToBackend(request: Request, segments: string[]) {
  if (!invoicesEnabled && (segments.includes("invoice-template") || segments.includes("invoices"))) {
    throw new ApiProblem("NOT_FOUND", 404, "This resource was not found.");
  }
  if (segments.some((segment) => !segment || segment === "." || segment === ".." || /[/\\]/.test(segment))) {
    throw new ApiProblem("NOT_FOUND", 404, "This resource was not found.");
  }
  const headers = new Headers();
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const session = requestCookie(request, sessionCookieName);
  if (session) headers.set("cookie", sessionCookieName + "=" + session);
  const upstream = await callBackend(segments.map(encodeURIComponent).join("/"), new URL(request.url).search, {
    method: request.method,
    headers,
    ...(request.body ? { body: request.body, duplex: "half" } : {}),
  });

  const forwarded = new Headers();
  for (const name of responseHeaders) {
    const value = upstream.headers.get(name);
    if (value !== null) forwarded.set(name, value);
  }
  for (const value of upstream.headers.getSetCookie()) forwarded.append("set-cookie", value);
  return new Response(upstream.body, { status: upstream.status, headers: forwarded });
}

async function readBackendResponse<T>(path: string, query = ""): Promise<T> {
  const session = (await cookies()).get(sessionCookieName)?.value;
  const headers = session ? { cookie: sessionCookieName + "=" + session } : undefined;
  const response = await callBackend(path, query, { headers });
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as components["schemas"]["Problem"] | null;
    if (!problem?.code) {
      const invalid = unavailable();
      invalid.upstreamRequestId = safeRequestId(response.headers.get("x-request-id"));
      invalid.reasonCode = "invalid_response";
      throw invalid;
    }
    const failure = new ApiProblem(problem.code, response.status, problem.message);
    failure.upstreamRequestId = safeRequestId(response.headers.get("x-request-id"));
    // The API owns the original failure. The completed client log links its request ID.
    failure.diagnosticLogged = true;
    throw failure;
  }
  try {
    return await response.json() as T;
  } catch {
    serverLogger().log("ERROR", "backend.failed", { ...operationFields(), operation: "backend.read",
      upstream_request_id: safeRequestId(response.headers.get("x-request-id")), error_code: "DEPENDENCY_UNAVAILABLE", reason_code: "invalid_response" });
    const problem = unavailable();
    problem.diagnosticLogged = true;
    throw problem;
  }
}

async function readWithDiagnostics<T>(path: string, query = ""): Promise<T> {
  const operation = beginOperation("backend.read", SpanKind.INTERNAL);
  return inOperation(operation, async () => {
    try {
      return await readBackendResponse<T>(path, query);
    } catch (error) {
      operation.span.setStatus({ code: SpanStatusCode.ERROR });
      if (!(error instanceof ApiProblem) || (!error.diagnosticLogged && error.status >= 500)) {
        serverLogger().log("ERROR", "backend.failed", { ...operationFields(operation), operation: "backend.read", ...safeFailure(error),
          ...(error instanceof ApiProblem ? { upstream_request_id: error.upstreamRequestId, error_code: error.code, reason_code: error.reasonCode ?? "operation_failed" } : {}) });
      }
      throw error;
    } finally { operation.span.end(); }
  });
}

// Public pages and the login flow can probe for a session without redirecting.
export function readSessionProbe<T>(path: "session" | "auth/customer/profile") {
  return readWithDiagnostics<T>(path);
}

export async function readBackend<T>(path: string, query = ""): Promise<T> {
  try {
    return await readWithDiagnostics<T>(path, query);
  } catch (error) {
    // Access can end between the page guard and a subsequent data request.
    if (error instanceof ApiProblem && sessionEnded(error.status, error.code)) {
      const sales = path === "commissions" || path === "commissions/growth" || path.startsWith("auth/sales/");
      redirect(recoveryUrl(sales ? "SALESPERSON" : path.startsWith("admin/") ? "ADMIN" : "CUSTOMER"));
    }
    throw error;
  }
}

type ReadOperation = "getSession" | "getCart" | "listCatalog" | "getOwnOrder";
export type BackendRead<Operation extends ReadOperation> =
  operations[Operation]["responses"][200]["content"]["application/json"];
