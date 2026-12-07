import {
  handleOmsOptions,
  omsErrorResponse,
  omsJson,
} from "@/lib/oms/http";
import { getOmsOrderByTrackingToken } from "@/lib/oms/service";
import { isTerminalStatus } from "@/lib/oms/state-machine";

export async function OPTIONS() {
  return handleOmsOptions();
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ trackingToken: string }> },
) {
  try {
    const { trackingToken } = await context.params;
    const cleanToken = decodeURIComponent(trackingToken || "").trim();
    if (!cleanToken || cleanToken.length < 16) {
      return omsJson(
        { error: "Invalid tracking token.", code: "INVALID_TRACKING_TOKEN" },
        400,
      );
    }

    const order = await getOmsOrderByTrackingToken(cleanToken);
    if (!order) {
      return omsJson(
        { error: "Tracking record not found.", code: "ORDER_NOT_FOUND" },
        404,
      );
    }

    // Omit internal staff kitchenNotes from unauthenticated token response
    return omsJson({
      success: true,
      order: {
        ...order,
        kitchenNotes: null,
      },
      terminal: isTerminalStatus(order.status),
    });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

