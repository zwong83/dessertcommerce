import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SpanKind } from "@opentelemetry/api";
import { FileLogger, type LogFields } from "../frontend/server/diagnostics/logger";
import { beginOperation, inOperation, injectTrace, observedBody, operationFields, safeFailure, webRequest } from "../frontend/server/diagnostics/tracing";
import { relayToBackend } from "../frontend/server/http/backend-client";
import { ApiProblem, problemResponse } from "../frontend/server/http/problem";

async function fixture(action: (root: string) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), "sweetcommerce-logs-"));
  try { await action(root); } finally { await rm(root, { recursive: true, force: true }); }
}

test("readable logs route ERROR identically, reject unknown fields and control characters", async () => fixture(async root => {
  const logger = new FileLogger({ directory: root });
  logger.log("DEBUG", "service.started");
  logger.log("INFO", "service.started", { operation: "test.run" });
  logger.log("ERROR", "backend.failed", {
    operation: "backend.request", error_code: "DEPENDENCY_UNAVAILABLE", status: 503,
    reason_code: "bad\nforged", trace_id: "0".repeat(32), request_id: "password",
    password: "very-secret", outcome: "failure", body: "private",
  } as LogFields);
  await logger.close();
  const application = await readFile(join(logger.directory, "application.log"), "utf8");
  const errors = await readFile(join(logger.directory, "error.log"), "utf8");
  assert.equal(application.trim().split("\n").length, 2);
  assert.equal(application.trim().split("\n")[1] + "\n", errors);
  assert.match(errors, /event_id=[0-9a-f-]{36}/);
  assert.doesNotMatch(application, /very-secret|password|outcome|private|forged|trace_id=/);
  assert.ok(!(await readdir(logger.directory)).includes(".active"));
}));

test("rotations have bounded backups and writes stay whole under concurrent load", async () => fixture(async root => {
  const logger = new FileLogger({ directory: root, maxBytes: 800, backups: 3 });
  await Promise.all(Array.from({ length: 35 }, async () => logger.log("INFO", "service.started", { operation: "rotation.test" })));
  // The production shutdown deadline can expire during parallel disk-heavy tests.
  // Drain the rotation workload before inspecting and removing the fixture.
  await logger.flush(30_000);
  await logger.close();
  const names = await readdir(logger.directory);
  assert.deepEqual(names.sort(), ["application.log", "application.log.1", "application.log.2", "application.log.3"]);
  for (const name of names) {
    const data = await readFile(join(logger.directory, name), "utf8");
    assert.ok(Buffer.byteLength(data) <= 800);
    for (const line of data.trim().split("\n")) assert.match(line, /^\d{4}-.* event_id=[0-9a-f-]{36} .*operation=rotation.test$/);
  }
}));

test("sink errors, malformed fields and queue overflow are nonfatal and fallback is rate limited", async () => fixture(async root => {
  const blocked = join(root, "blocked");
  await writeFile(blocked, "file");
  let fallback = 0;
  const logger = new FileLogger({ directory: blocked, maxPending: 1, fallback: () => { fallback++; } });
  assert.doesNotThrow(() => {
    logger.log("ERROR", "service.failed");
    logger.log("ERROR", "service.failed");
    logger.log("INFO", "service.started", new Proxy({}, { ownKeys() { throw new Error("secret"); } }));
  });
  await logger.close();
  assert.equal(fallback, 1);
}));

test("private SDK creates parent-child IDs and AsyncLocalStorage isolates parallel requests", async () => {
  const roots = await Promise.all(Array.from({ length: 12 }, async (_, index) => {
    const root = beginOperation("test.request", SpanKind.SERVER, true);
    return inOperation(root, async () => {
      await new Promise(resolve => setTimeout(resolve, index % 3));
      const child = beginOperation("test.backend", SpanKind.CLIENT);
      const headers = new Headers();
      injectTrace(child, headers);
      const parentIds = operationFields(root);
      const childIds = operationFields(child);
      assert.equal(parentIds.trace_id, childIds.trace_id);
      assert.equal(childIds.parent_span_id, parentIds.span_id);
      assert.notEqual(childIds.span_id, parentIds.span_id);
      assert.equal(headers.get("traceparent"), `00-${childIds.trace_id}-${childIds.span_id}-01`);
      assert.equal(headers.get("x-web-request-id"), root.requestId);
      child.span.end(); root.span.end();
      return parentIds.trace_id;
    });
  }));
  assert.equal(new Set(roots).size, 12);
  assert.deepEqual(operationFields(), {});
});

test("stream observation waits for completion and records cancellation and failures", async () => {
  const endings: string[] = [];
  const complete = observedBody(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1])); controller.close(); } }), reason => endings.push(reason));
  assert.equal(endings.length, 0);
  await new Response(complete).arrayBuffer();
  const cancelled = observedBody(new ReadableStream(), reason => endings.push(reason));
  await cancelled!.cancel("private cancellation reason");
  const failed = observedBody(new ReadableStream({ pull(controller) { controller.error(new Error("private body")); } }), reason => endings.push(reason));
  await assert.rejects(new Response(failed).arrayBuffer());
  assert.deepEqual(endings, ["completed", "cancelled", "failed"]);
});

test("public web ingress replaces spoofed context, preserves API request ID and correlates backend transport failures", async () => fixture(async root => {
  const globals = globalThis as typeof globalThis & { sweetCommerceLogger?: FileLogger };
  const previousLogger = globals.sweetCommerceLogger;
  const previousFetch = globalThis.fetch;
  const logger = new FileLogger({ directory: root });
  globals.sweetCommerceLogger = logger;
  try {
    const upstreamId = "93b3ed84-f228-49a1-87c2-9ce4452a5aac";
    let captured: Headers | undefined;
    globalThis.fetch = async (_input, init) => {
      captured = new Headers(init?.headers);
      return Response.json({ ready: true }, { headers: { "x-request-id": upstreamId } });
    };
    const request = new Request("http://localhost/api/v1/catalog?password=hidden", { headers: {
      traceparent: `00-${"1".repeat(32)}-${"2".repeat(16)}-01`, "x-web-request-id": "attacker", authorization: "secret",
    } });
    const response = await webRequest(request, () => relayToBackend(request, ["catalog"]));
    assert.equal(response.headers.get("x-request-id"), upstreamId);
    assert.notEqual(response.headers.get("x-trace-id"), "1".repeat(32));
    assert.match(captured!.get("traceparent")!, /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    assert.equal(captured!.get("traceparent")!.split("-")[1], response.headers.get("x-trace-id"));
    assert.equal(captured!.get("authorization"), null);
    await response.text();
    globalThis.fetch = async () => { throw new TypeError("password=hidden", { cause: { code: "ECONNREFUSED" } }); };
    const failure = await webRequest(request, async requestId => {
      try { return await relayToBackend(request, ["catalog"]); }
      catch (error) { assert.ok(error instanceof ApiProblem); return problemResponse(error, requestId); }
    });
    const body = await failure.json();
    assert.equal(body.requestId, failure.headers.get("x-request-id"));
    await logger.close();
    const logs = await readFile(join(logger.directory, "application.log"), "utf8");
    const errors = await readFile(join(logger.directory, "error.log"), "utf8");
    assert.match(logs, new RegExp(`upstream_request_id=${upstreamId}`));
    assert.match(errors, new RegExp(`request_id=${body.requestId}`));
    assert.match(errors, /reason_code=ECONNREFUSED/);
    assert.doesNotMatch(logs, /hidden|attacker|password|authorization|outcome/);
    assert.equal(errors.trim().split("\n").length, 1);
  } finally { globalThis.fetch = previousFetch; globals.sweetCommerceLogger = previousLogger; await logger.close(); }
}));

test("error classification never includes exception messages", () => {
  assert.deepEqual(safeFailure(new Error("secret")), { error_type: "unexpected", reason_code: "operation_failed" });
  assert.deepEqual(safeFailure(new DOMException("secret", "TimeoutError")), { error_type: "timeout", reason_code: "dependency_timeout" });
});
