import { getAuthenticatedCustomerFromRequest } from "@/lib/mobile-auth";
import {
  handleOmsOptions,
  omsErrorResponse,
  omsJson,
} from "@/lib/oms/http";
import { serializeOmsOrder } from "@/lib/oms/service";
import { ensureOmsSchema } from "@/lib/oms/schema-guard";
import { isTerminalStatus } from "@/lib/oms/state-machine";
import { prisma } from "@/lib/prisma";

export async function OPTIONS() {
  return handleOmsOptions();
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureOmsSchema();
    const { id } = await context.params;
    const lookupKey = decodeURIComponent(id || "").trim();
    if (!lookupKey) {
      return omsJson(
        { error: "Order identifier is required.", code: "INVALID_IDENTIFIER" },
        400,
      );
    }

    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    const url = new URL(req.url);
    const queryTrackingToken = url.searchParams.get("trackingToken")?.trim() || null;

    if (authCtx?.customer) {
      const orderRow = await prisma.grabAndGoOrder.findFirst({
        where: {
          OR: [
            { id: lookupKey },
            { orderNumber: lookupKey },
            { trackingToken: lookupKey },
          ],
        },
        include: {
          items: { orderBy: { createdAt: "asc" } },
          events: { orderBy: { createdAt: "asc" } },
          assignment: true,
        },
      });

      if (!orderRow) {
        return omsJson(
          { error: "Order not found.", code: "ORDER_NOT_FOUND" },
          404,
        );
      }

      if (orderRow.customerId !== authCtx.customer.id) {
        return omsJson(
          { error: "You do not have permission to view this order.", code: "FORBIDDEN" },
          403,
        );
      }

      const order = serializeOmsOrder(orderRow);
      return omsJson({
        success: true,
        order,
        terminal: isTerminalStatus(order.status),
      });
    }

    // Without customer session, ONLY opaque unguessable trackingToken access is allowed
    const opaqueToken = queryTrackingToken || (lookupKey.length >= 20 ? lookupKey : null);
    if (!opaqueToken) {
      return omsJson(
        {
          error: "Authentication or a valid tracking token is required.",
          code: "UNAUTHORIZED",
        },
        401,
      );
    }

    const tokenOrderRow = await prisma.grabAndGoOrder.findUnique({
      where: { trackingToken: opaqueToken },
      include: {
        items: { orderBy: { createdAt: "asc" } },
        events: { orderBy: { createdAt: "asc" } },
        assignment: true,
      },
    });

    if (!tokenOrderRow) {
      return omsJson(
        { error: "Order not found.", code: "ORDER_NOT_FOUND" },
        404,
      );
    }

    const order = serializeOmsOrder(tokenOrderRow);
    return omsJson({
      success: true,
      order,
      terminal: isTerminalStatus(order.status),
    });
  } catch (err) {
    return omsErrorResponse(err);
  }
}
