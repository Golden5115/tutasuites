import { ORDER_STATUS } from "@/lib/oms/constants";
import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import { requireAuthenticatedStaff } from "@/lib/oms/rbac";
import { getOmsOrderById, transitionOmsOrder } from "@/lib/oms/service";

function normalizeToken(val: string | null | undefined): string {
  return (val ?? "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
}

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const staff = await requireAuthenticatedStaff("COMPLETE_PICKUP");
    const { orderId } = await context.params;
    const decodedId = decodeURIComponent(orderId);
    const body = (await req.json().catch(() => ({}))) as {
      pickupToken?: string;
      expectedVersion?: number;
    } | null;

    const existing = await getOmsOrderById(decodedId);
    if (!existing) {
      return omsJson({ error: "Order not found.", code: "ORDER_NOT_FOUND" }, 404, false);
    }
    if (existing.fulfillmentType !== "PICKUP") {
      return omsJson(
        {
          error: "Use delivery completion endpoint for delivery orders.",
          code: "NOT_A_PICKUP_ORDER",
        },
        400,
        false,
      );
    }

    if (
      body?.pickupToken &&
      existing.pickupToken &&
      normalizeToken(body.pickupToken) !== normalizeToken(existing.pickupToken)
    ) {
      return omsJson(
        {
          error: "Pickup token verification failed. Please double check customer pickup code.",
          code: "INVALID_PICKUP_TOKEN",
        },
        400,
        false,
      );
    }

    const updated = await transitionOmsOrder({
      orderId: decodedId,
      targetStatus: ORDER_STATUS.COMPLETED,
      actor: {
        actorType: "STAFF",
        actorId: staff.id,
        actorName: staff.name,
        actorRole: staff.role,
      },
      reason: existing.pickupToken
        ? `Express pickup verified (${existing.pickupToken})`
        : "Express counter pickup completed",
      expectedVersion: body?.expectedVersion,
    });

    return omsJson({ success: true, order: updated }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

