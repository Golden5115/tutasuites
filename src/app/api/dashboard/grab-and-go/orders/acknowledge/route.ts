import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import { requireAuthenticatedStaff } from "@/lib/oms/rbac";
import { acknowledgeKitchenAlerts } from "@/lib/oms/service";

export async function POST(req: Request) {
  try {
    const staff = await requireAuthenticatedStaff("ACKNOWLEDGE_ALERT");
    const body = (await req.json().catch(() => ({}))) as {
      orderIds?: string[];
    } | null;

    const ids = Array.isArray(body?.orderIds)
      ? body.orderIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
      : [];

    const acknowledgedCount = await acknowledgeKitchenAlerts({
      orderIds: ids,
      actor: {
        actorType: "STAFF",
        actorId: staff.id,
        actorName: staff.name,
        actorRole: staff.role,
      },
    });

    return omsJson({ success: true, acknowledgedCount }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

