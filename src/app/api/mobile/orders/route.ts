import {
  enforceRateLimit,
  getAuthenticatedCustomerFromRequest,
  getClientIp,
} from "@/lib/mobile-auth";
import { FULFILLMENT_TYPE, type OmsFulfillmentType } from "@/lib/oms/constants";
import {
  handleOmsOptions,
  omsErrorResponse,
  omsJson,
} from "@/lib/oms/http";
import type { OrderItemInput } from "@/lib/oms/pricing";
import {
  createCustomerMobileOrder,
  getCustomerOrders,
  getOmsOrderByTrackingToken,
} from "@/lib/oms/service";

export async function OPTIONS() {
  return handleOmsOptions();
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const trackingToken = url.searchParams.get("trackingToken")?.trim();

    if (trackingToken) {
      const order = await getOmsOrderByTrackingToken(trackingToken);
      if (!order) {
        return omsJson(
          { error: "Order tracking record not found.", code: "ORDER_NOT_FOUND" },
          404,
        );
      }
      return omsJson({
        success: true,
        order,
      });
    }

    // Authenticated customer order history ONLY — never expose global orders without auth
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        { error: "Authentication required to view order history.", code: "UNAUTHORIZED" },
        401,
      );
    }

    const orders = await getCustomerOrders(authCtx.customer.id);
    return omsJson({
      success: true,
      orders,
    });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

interface RawMobileOrderRequest {
  fulfillmentType?: string;
  fulfillmentMode?: string;
  orderType?: string;
  paymentMethod?: string;
  paymentReference?: string;
  items?: unknown;
  deliveryZoneId?: string;
  deliveryZoneSlug?: string;
  deliveryZoneName?: string;
  deliveryAddress?: string;
  deliveryLandmark?: string;
  deliveryInstructions?: string;
  customerNotes?: string;
  notes?: string;
  idempotencyKey?: string;
}

export async function POST(req: Request) {
  try {
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        {
          error: "Please sign in to place a Tuta Grab & Go order.",
          code: "UNAUTHORIZED",
        },
        401,
      );
    }

    const ip = getClientIp(req);
    const rate = await enforceRateLimit({
      key: `oms:order:create:${authCtx.customer.id}:${ip}`,
      maxAttempts: 20,
      windowMs: 10 * 60 * 1000,
      blockDurationMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return omsJson(
        {
          error: `Too many order attempts. Please retry in ${rate.retryAfterSeconds ?? 60} seconds.`,
          code: "RATE_LIMITED",
        },
        429,
      );
    }

    const body = (await req.json().catch(() => null)) as RawMobileOrderRequest | null;
    if (!body || typeof body !== "object") {
      return omsJson(
        { error: "Invalid JSON request body.", code: "INVALID_BODY" },
        400,
      );
    }

    const rawFulfillment = (
      body.fulfillmentType ||
      body.fulfillmentMode ||
      body.orderType ||
      "PICKUP"
    )
      .toString()
      .trim()
      .toUpperCase();

    const fulfillmentType: OmsFulfillmentType =
      rawFulfillment === "DELIVERY" ? FULFILLMENT_TYPE.DELIVERY : FULFILLMENT_TYPE.PICKUP;

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return omsJson(
        { error: "Cart cannot be empty.", code: "EMPTY_CART" },
        400,
      );
    }

    const headerIdempKey =
      req.headers.get("Idempotency-Key") || req.headers.get("X-Idempotency-Key");
    const idempotencyKey = headerIdempKey || body.idempotencyKey || null;

    const result = await createCustomerMobileOrder({
      customer: {
        id: authCtx.customer.id,
        name: authCtx.customer.name,
        phone: authCtx.customer.phone,
        email: authCtx.customer.email,
        address: authCtx.customer.address,
      },
      fulfillmentType,
      paymentMethod: body.paymentMethod || "CASH",
      paymentReference: body.paymentReference || null,
      items: body.items as OrderItemInput[],
      deliveryZoneId: body.deliveryZoneId || null,
      deliveryZoneSlug: body.deliveryZoneSlug || null,
      deliveryZoneName: body.deliveryZoneName || null,
      deliveryAddress: body.deliveryAddress ?? authCtx.customer.address ?? null,
      deliveryLandmark: body.deliveryLandmark || null,
      deliveryInstructions: body.deliveryInstructions || null,
      customerNotes: body.customerNotes ?? body.notes ?? null,
      idempotencyKey,
    });

    return omsJson(
      {
        success: true,
        idempotentReplay: result.idempotentReplay,
        order: result.order,
        trackingId: result.order.orderNumber,
        trackingToken: result.order.trackingToken,
        pickupToken: result.order.pickupToken,
      },
      result.idempotentReplay ? 200 : 201,
    );
  } catch (err) {
    return omsErrorResponse(err);
  }
}
