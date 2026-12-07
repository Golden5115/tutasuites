import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import { hasOmsPermission, requireAuthenticatedStaff } from "@/lib/oms/rbac";
import { getOmsOrderById } from "@/lib/oms/service";
import { STAFF_ROLE } from "@/lib/oms/constants";

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const staff = await requireAuthenticatedStaff();
    const { orderId } = await context.params;
    const order = await getOmsOrderById(decodeURIComponent(orderId));

    if (!order) {
      return omsJson({ error: "Order not found.", code: "ORDER_NOT_FOUND" }, 404, false);
    }

    if (
      staff.role === STAFF_ROLE.DELIVERY_RIDER &&
      order.assignment?.riderUserId !== staff.id
    ) {
      return omsJson(
        { error: "Riders can only view assigned delivery orders.", code: "FORBIDDEN" },
        403,
        false,
      );
    }

    if (
      staff.role !== STAFF_ROLE.DELIVERY_RIDER &&
      !hasOmsPermission(staff.role, "VIEW_KITCHEN_DASHBOARD")
    ) {
      return omsJson({ error: "Forbidden", code: "FORBIDDEN" }, 403, false);
    }

    return omsJson({ success: true, order }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

