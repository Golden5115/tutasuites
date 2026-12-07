import { omsErrorResponse, omsJson } from "@/lib/oms/http";
import { requireAuthenticatedStaff } from "@/lib/oms/rbac";
import { verifyOmsOrderPayment } from "@/lib/oms/service";

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const staff = await requireAuthenticatedStaff("VERIFY_PAYMENT");
    const { orderId } = await context.params;
    const body = (await req.json().catch(() => ({}))) as {
      reference?: string;
      proofNote?: string;
    } | null;

    const updated = await verifyOmsOrderPayment({
      orderId: decodeURIComponent(orderId),
      actor: {
        actorType: "STAFF",
        actorId: staff.id,
        actorName: staff.name,
        actorRole: staff.role,
      },
      reference: body?.reference ?? null,
      proofNote: body?.proofNote ?? "Payment confirmed by staff",
    });

    return omsJson({ success: true, order: updated }, 200, false);
  } catch (err) {
    return omsErrorResponse(err, false);
  }
}

