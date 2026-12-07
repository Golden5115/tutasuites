import { ORDER_STATUS, type OmsOrderStatus } from "@/lib/oms/constants";
import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import { requireAuthenticatedStaff, type OmsPermission } from "@/lib/oms/rbac";
import { transitionOmsOrder } from "@/lib/oms/service";

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const { orderId } = await context.params;
    const body = (await req.json().catch(() => ({}))) as {
      reason?: string;
      targetStatus?: string;
      expectedVersion?: number;
    } | null;

    const requestedTarget = (body?.targetStatus || ORDER_STATUS.CANCELLED).toUpperCase();
    const targetStatus: OmsOrderStatus =
      requestedTarget === ORDER_STATUS.REFUND_PENDING
        ? ORDER_STATUS.REFUND_PENDING
        : requestedTarget === ORDER_STATUS.REFUNDED
          ? ORDER_STATUS.REFUNDED
          : ORDER_STATUS.CANCELLED;

    const requiredPermission: OmsPermission =
      targetStatus === ORDER_STATUS.REFUND_PENDING || targetStatus === ORDER_STATUS.REFUNDED
        ? "ISSUE_REFUND"
        : "CANCEL_ORDER_OVERRIDE";

    const staff = await requireAuthenticatedStaff(requiredPermission);

    const updated = await transitionOmsOrder({
      orderId: decodeURIComponent(orderId),
      targetStatus,
      actor: {
        actorType: "STAFF",
        actorId: staff.id,
        actorName: staff.name,
        actorRole: staff.role,
      },
      reason: body?.reason ?? null,
      expectedVersion: body?.expectedVersion,
    });

    return omsJson({ success: true, order: updated }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

