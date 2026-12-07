import { prisma } from "@/lib/prisma";
import { ORDER_STATUS } from "@/lib/oms/constants";
import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import {
  hasOmsPermission,
  requireAuthenticatedStaff,
} from "@/lib/oms/rbac";
import {
  assignRiderToOmsOrder,
  getOmsOrderById,
  transitionOmsOrder,
} from "@/lib/oms/service";

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const staff = await requireAuthenticatedStaff();
    if (
      !hasOmsPermission(staff.role, "ASSIGN_RIDER") &&
      !hasOmsPermission(staff.role, "DISPATCH_DELIVERY")
    ) {
      return omsJson(
        { error: "Insufficient permissions for dispatch.", code: "FORBIDDEN" },
        403,
        false,
      );
    }

    const { orderId } = await context.params;
    const decodedOrderId = decodeURIComponent(orderId);
    const body = (await req.json().catch(() => ({}))) as {
      riderId?: string;
      riderUserId?: string;
      riderName?: string;
      riderPhone?: string;
      vehicleInfo?: string;
      markOutForDelivery?: boolean;
      expectedVersion?: number;
    } | null;

    const actor = {
      actorType: "STAFF" as const,
      actorId: staff.id,
      actorName: staff.name,
      actorRole: staff.role,
    };

    let currentOrder = await getOmsOrderById(decodedOrderId);
    if (!currentOrder) {
      return omsJson({ error: "Order not found.", code: "ORDER_NOT_FOUND" }, 404, false);
    }

    // Resolve rider assignment if provided
    if (body?.riderId || (body?.riderName && body?.riderPhone)) {
      if (!hasOmsPermission(staff.role, "ASSIGN_RIDER")) {
        return omsJson(
          { error: "Only dispatchers or managers can assign riders.", code: "FORBIDDEN" },
          403,
          false,
        );
      }

      let riderName = body.riderName?.trim() || "";
      let riderPhone = body.riderPhone?.trim() || "";
      let vehicleInfo = body.vehicleInfo?.trim() || "Tuta Dispatch Bike";
      let riderUserId = body.riderUserId || null;

      if (body.riderId) {
        const riderProfile = await prisma.riderProfile.findUnique({
          where: { id: body.riderId },
        });
        if (!riderProfile || !riderProfile.isActive) {
          return omsJson(
            { error: "Selected rider is unavailable or inactive.", code: "RIDER_NOT_FOUND" },
            404,
            false,
          );
        }
        riderName = riderProfile.name;
        riderPhone = riderProfile.phone;
        riderUserId = riderProfile.userId;
        vehicleInfo = riderProfile.plateNumber
          ? `${riderProfile.vehicleType} (${riderProfile.plateNumber})`
          : riderProfile.vehicleType;
      }

      currentOrder = await assignRiderToOmsOrder({
        orderId: decodedOrderId,
        riderId: body.riderId ?? null,
        riderUserId,
        riderName,
        riderPhone,
        vehicleInfo,
        actor,
      });
    }

    const shouldMarkOutForDelivery =
      body?.markOutForDelivery !== false &&
      currentOrder.status === ORDER_STATUS.READY;

    if (shouldMarkOutForDelivery) {
      currentOrder = await transitionOmsOrder({
        orderId: decodedOrderId,
        targetStatus: ORDER_STATUS.OUT_FOR_DELIVERY,
        actor,
        reason: currentOrder.assignment
          ? `Dispatched with ${currentOrder.assignment.riderName}`
          : "Dispatched for delivery",
        expectedVersion: body?.expectedVersion,
      });
    }

    return omsJson({ success: true, order: currentOrder }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

