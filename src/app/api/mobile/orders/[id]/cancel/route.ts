import { getAuthenticatedCustomerFromRequest } from "@/lib/mobile-auth";
import { ORDER_STATUS } from "@/lib/oms/constants";
import {
  handleOmsOptions,
  omsErrorResponse,
  omsJson,
} from "@/lib/oms/http";
import { transitionOmsOrder } from "@/lib/oms/service";
import { ensureOmsSchema } from "@/lib/oms/schema-guard";
import { prisma } from "@/lib/prisma";

export async function OPTIONS() {
  return handleOmsOptions();
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureOmsSchema();
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        { error: "Authentication required to cancel an order.", code: "UNAUTHORIZED" },
        401,
      );
    }

    const { id } = await context.params;
    const lookupKey = decodeURIComponent(id || "").trim();

    const target = await prisma.grabAndGoOrder.findFirst({
      where: {
        OR: [{ id: lookupKey }, { orderNumber: lookupKey }, { trackingToken: lookupKey }],
      },
      select: { id: true, customerId: true },
    });

    if (!target) {
      return omsJson(
        { error: "Order not found.", code: "ORDER_NOT_FOUND" },
        404,
      );
    }

    if (target.customerId !== authCtx.customer.id) {
      return omsJson(
        { error: "You can only cancel your own orders.", code: "FORBIDDEN" },
        403,
      );
    }

    const body = (await req.json().catch(() => ({}))) as { reason?: string } | null;
    const reason = body?.reason?.trim() || "Cancelled by customer";

    const updated = await transitionOmsOrder({
      orderId: target.id,
      targetStatus: ORDER_STATUS.CANCELLED,
      actor: {
        actorType: "CUSTOMER",
        actorId: authCtx.customer.id,
        actorName: authCtx.customer.name,
        actorRole: "CUSTOMER",
      },
      reason,
    });

    return omsJson({
      success: true,
      order: updated,
    });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

