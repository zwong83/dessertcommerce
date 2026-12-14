import { relayToBackend } from "@/server/http/backend-client";
import { ApiProblem, problemResponse } from "@/server/http/problem";
import { serverLogger } from "@/server/diagnostics/logger";
import { operationFields, safeFailure, webRequest } from "@/server/diagnostics/tracing";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ route: string[] }> };

async function dispatch(request: Request, context: RouteContext) {
  return webRequest(request, async (requestId) => {
    try {
      const { route } = await context.params;
      return await relayToBackend(request, route);
    } catch (error) {
      if (!(error instanceof ApiProblem) || (!error.diagnosticLogged && error.status >= 500)) {
        serverLogger().log("ERROR", "request.failed", { ...operationFields(), operation: "web.request",
          error_code: error instanceof ApiProblem ? error.code : "INTERNAL", ...safeFailure(error) });
      }
      const response = problemResponse(error, requestId);
      response.headers.set("Content-Type", "application/problem+json");
      return response;
    }
  });
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
