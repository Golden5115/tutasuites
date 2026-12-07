import { prisma } from "@/lib/prisma";
import { STAFF_ROLE } from "@/lib/oms/constants";
import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import {
  hasOmsPermission,
  requireAuthenticatedStaff,
} from "@/lib/oms/rbac";
import { ensureOmsCatalogAndZones } from "@/lib/oms/schema-guard";
import { getKitchenDashboardOrders } from "@/lib/oms/service";

export async function GET(req: Request) {
  try {
    const staff = await requireAuthenticatedStaff();
    const isRiderOnly =
      staff.role === STAFF_ROLE.DELIVERY_RIDER &&
      !hasOmsPermission(staff.role, "VIEW_KITCHEN_DASHBOARD");

    if (!isRiderOnly && !hasOmsPermission(staff.role, "VIEW_KITCHEN_DASHBOARD")) {
      return omsJson(
        { error: "Insufficient permission to access order dashboard.", code: "FORBIDDEN" },
        403,
        false,
      );
    }

    await ensureOmsCatalogAndZones();

    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const source = url.searchParams.get("source");
    const fulfillmentType = url.searchParams.get("fulfillmentType");

    const [snapshot, riders, zones] = await Promise.all([
      getKitchenDashboardOrders({
        status,
        source,
        fulfillmentType,
        riderUserId: isRiderOnly ? staff.id : null,
      }),
      prisma.riderProfile.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
      }),
      prisma.deliveryZone.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
    ]);

    return omsJson(
      {
        success: true,
        ...snapshot,
        riders,
        zones,
        staff: {
          id: staff.id,
          name: staff.name,
          role: staff.role,
          permissions: {
            canAcceptOrReject: hasOmsPermission(staff.role, "ACCEPT_OR_REJECT_ORDER"),
            canPrepare: hasOmsPermission(staff.role, "PREPARE_AND_READY_ORDER"),
            canCompletePickup: hasOmsPermission(staff.role, "COMPLETE_PICKUP"),
            canVerifyPayment: hasOmsPermission(staff.role, "VERIFY_PAYMENT"),
            canAssignRider: hasOmsPermission(staff.role, "ASSIGN_RIDER"),
            canDispatch: hasOmsPermission(staff.role, "DISPATCH_DELIVERY"),
            canCompleteDelivery: hasOmsPermission(staff.role, "COMPLETE_DELIVERY"),
            canCancelOverride: hasOmsPermission(staff.role, "CANCEL_ORDER_OVERRIDE"),
            canRefund: hasOmsPermission(staff.role, "ISSUE_REFUND"),
            canViewAnalytics: hasOmsPermission(staff.role, "VIEW_ANALYTICS"),
            canCreateCounterOrder: hasOmsPermission(staff.role, "CREATE_COUNTER_POS_ORDER"),
          },
        },
      },
      200,
      false,
    );
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

