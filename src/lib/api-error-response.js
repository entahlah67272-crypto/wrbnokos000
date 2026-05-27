import { NextResponse } from "next/server";
import { normalizeStatusPageCode } from "@/lib/status-pages";

export function shouldShowStatusPage(request) {
  const accept = String(request?.headers?.get("accept") || "").toLowerCase();
  return accept.includes("text/html");
}

export function redirectToStatusPage(request, status, redirectStatus = 303) {
  const code = normalizeStatusPageCode(status);
  return NextResponse.redirect(new URL(`/${code}`, request.url), redirectStatus);
}

export function apiErrorResponse(request, payload, init = {}) {
  const status = Number(init?.status || 500);
  if (shouldShowStatusPage(request)) {
    return redirectToStatusPage(request, status);
  }

  return NextResponse.json(payload, init);
}

export function methodNotAllowedResponse(request, method) {
  return apiErrorResponse(
    request,
    { message: `Metode ${method} tidak diijinkan.` },
    { status: 405 }
  );
}
