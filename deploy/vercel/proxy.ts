import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function proxy(request: NextRequest) {
  // The service worker fetches this static fallback without credentials.
  if (request.nextUrl.pathname === "/offline.html") return NextResponse.next();

  const password = process.env.SWEETCOMMERCE_TEST_SITE_PASSWORD;
  if (!password || !/^[A-Za-z0-9_-]{24,}$/.test(password)) {
    return new NextResponse("Test site is being configured.", {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }
  const expected = "Basic " + Buffer.from(`tester:${password}`).toString("base64");
  const supplied = request.headers.get("authorization") ?? "";
  if (timingSafeEqual(digest(supplied), digest(expected))) return NextResponse.next();

  return new NextResponse("Sign in to the Gather Dessert test site.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Gather Dessert Test"', "Cache-Control": "no-store" },
  });
}
