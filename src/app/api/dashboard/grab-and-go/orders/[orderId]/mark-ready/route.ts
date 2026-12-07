import { ORDER_STATUS } from "@/lib/oms/constants";
import { handleStaffTransitionRequest } from "@/lib/oms/dashboard-handlers";

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  return handleStaffTransitionRequest(
    req,
    context.params,
    "PREPARE_AND_READY_ORDER",
    ORDER_STATUS.READY,
    "Order prepared and ready",
  );
}

