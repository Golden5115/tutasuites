import { STAFF_ROLE, type OmsOrderStatus } from "./constants";
import { omsErrorResponse, omsJson } from "./http";
import {
  requireAuthenticatedStaff,
  type OmsPermission,
} from "./rbac";
import { transitionOmsOrder } from "./service";

interface StaffTransitionBody {
  reason?: string;
  estimatedPrepMinutes?: number;
  kitchenNotes?: string;
  expectedVersion?: number;
}

export async function handleStaffTransitionRequest(
  req: Request,
  orderIdPromise: Promise<{ orderId: string }>,
  permission: OmsPermission,
  targetStatus: OmsOrderStatus,
  defaultReason?: string,
) {
  try {
    const staff = await requireAuthenticatedStaff(permission);
    const { orderId } = await orderIdPromise;
    const body = (await req.json().catch(() => ({}))) as StaffTransitionBody | null;

    const actorRole =
      staff.role === STAFF_ROLE.DELIVERY_RIDER ? STAFF_ROLE.DELIVERY_RIDER : staff.role;

    const updated = await transitionOmsOrder({
      orderId: decodeURIComponent(orderId),
      targetStatus,
      actor: {
        actorType: "STAFF",
        actorId: staff.id,
        actorName: staff.name,
        actorRole,
      },
      reason: body?.reason ?? defaultReason ?? null,
      estimatedPrepMinutes: body?.estimatedPrepMinutes,
      kitchenNotes: body?.kitchenNotes,
      expectedVersion: body?.expectedVersion,
    });

    return omsJson({ success: true, order: updated }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

