import { NextResponse } from "next/server";
import { OmsPricingError } from "./pricing";
import { OmsAuthError } from "./rbac";
import { OmsTransitionError } from "./state-machine";

export const OMS_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Idempotency-Key, X-Idempotency-Key, X-Tuta-App",
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  "X-Content-Type-Options": "nosniff",
};

export function handleOmsOptions() {
  return new NextResponse(null, { status: 204, headers: OMS_CORS_HEADERS });
}

export function omsJson(
  payload: unknown,
  status: number = 200,
  cors: boolean = true,
) {
  return NextResponse.json(payload, {
    status,
    headers: cors
      ? OMS_CORS_HEADERS
      : { "Cache-Control": "no-store, no-cache, must-revalidate" },
  });
}

export function omsErrorResponse(err: unknown, cors: boolean = true) {
  if (
    err instanceof OmsPricingError ||
    err instanceof OmsTransitionError ||
    err instanceof OmsAuthError
  ) {
    return omsJson(
      {
        error: err.message,
        code: err.code,
      },
      err.statusCode,
      cors,
    );
  }

  console.error("[OMS API Error]", err);
  return omsJson(
    {
      error: "An unexpected order processing error occurred.",
      code: "INTERNAL_SERVER_ERROR",
    },
    500,
    cors,
  );
}

