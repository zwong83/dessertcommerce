import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { ROOT_CONTEXT, SpanKind, SpanStatusCode, trace, type Span } from "@opentelemetry/api";
import { BasicTracerProvider } from "@opentelemetry/sdk-trace-base";
import { W3CTraceContextPropagator } from "@opentelemetry/core";
import { type LogFields, serverLogger } from "./logger";

interface Operation { span: Span; requestId: string; parentSpanId?: string }
const context = new AsyncLocalStorage<Operation>();
// A private provider deliberately leaves Next.js's global tracing provider untouched.
const provider = new BasicTracerProvider();
const tracer = provider.getTracer("sweetcommerce.web");
const propagator = new W3CTraceContextPropagator();

export function beginOperation(name: string, kind: SpanKind, fresh = false): Operation {
  const parent = fresh ? undefined : context.getStore();
  const span = tracer.startSpan(name, { kind }, parent ? trace.setSpan(ROOT_CONTEXT, parent.span) : ROOT_CONTEXT);
  return { span, requestId: parent?.requestId ?? randomUUID(), parentSpanId: parent?.span.spanContext().spanId };
}
export function inOperation<T>(operation: Operation, action: () => T): T { return context.run(operation, action); }
export function operationFields(operation = context.getStore()): LogFields {
  if (!operation) return {};
  const ids = operation.span.spanContext();
  return { request_id: operation.requestId, web_request_id: operation.requestId,
    trace_id: ids.traceId, span_id: ids.spanId, parent_span_id: operation.parentSpanId };
}
export function injectTrace(operation: Operation, headers: Headers) {
  propagator.inject(trace.setSpan(ROOT_CONTEXT, operation.span), headers, { set: (carrier, key, value) => carrier.set(key, value) });
  headers.set("x-web-request-id", operation.requestId);
}
export function safeFailure(error: unknown): LogFields {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return { error_type: "timeout", reason_code: "dependency_timeout" };
    if (error.name === "AbortError") return { error_type: "cancelled", reason_code: "request_cancelled" };
    const code = (error.cause as { code?: string } | undefined)?.code;
    if (["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EHOSTUNREACH", "ETIMEDOUT"].includes(code ?? ""))
      return { error_type: "transport", reason_code: code };
  }
  return { error_type: "unexpected", reason_code: "operation_failed" };
}

/** Preserve streaming/backpressure; finish only at EOF, error or consumer cancellation. */
export function observedBody(body: ReadableStream<Uint8Array> | null, finish: (reason: "completed" | "cancelled" | "failed", error?: unknown) => void) {
  if (!body) { finish("completed"); return null; }
  const reader = body.getReader();
  let finished = false;
  const done = (reason: "completed" | "cancelled" | "failed", error?: unknown) => {
    if (!finished) { finished = true; finish(reason, error); }
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await reader.read();
        if (next.done) { done("completed"); controller.close(); } else controller.enqueue(next.value);
      } catch (error) { done("failed", error); controller.error(error); }
    },
    async cancel(reason) {
      done("cancelled");
      await reader.cancel(reason);
    },
  });
}

export async function webRequest(request: Request, handler: (requestId: string) => Promise<Response>): Promise<Response> {
  // No browser-provided trace/request IDs are accepted at this public trust boundary.
  const operation = beginOperation("web.request", SpanKind.SERVER, true);
  const started = performance.now();
  return inOperation(operation, async () => {
    try {
      const response = await handler(operation.requestId);
      const body = observedBody(response.body, (reason, error) => {
        if (response.status >= 500 || reason === "failed") operation.span.setStatus({ code: SpanStatusCode.ERROR });
        // The backend boundary owns stream errors; this is the request summary only.
        serverLogger().log(reason === "failed" || reason === "cancelled" ? "WARN" : "INFO",
          reason === "failed" ? "request.failed" : reason === "cancelled" ? "response.cancelled" : "request.completed",
          { ...operationFields(operation), operation: "web.request", status: response.status, duration_ms: performance.now() - started,
            ...(error ? safeFailure(error) : {}) });
        operation.span.end();
      });
      const headers = new Headers(response.headers);
      headers.set("X-Trace-Id", operation.span.spanContext().traceId);
      return new Response(body, { status: response.status, statusText: response.statusText, headers });
    } catch (error) {
      operation.span.setStatus({ code: SpanStatusCode.ERROR });
      operation.span.end();
      throw error;
    }
  });
}
