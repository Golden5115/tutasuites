import { ORDER_STATUS } from "@/lib/oms/constants";
import { handleStaffTransitionRequest } from "@/lib/oms/dashboard-handlers";

export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  return handleStaffTransitionRequest(
    req,
    context.params,
    "ACCEPT_OR_REJECT_ORDER",
    ORDER_STATUS.ACCEPTED,
    "Accepted by kitchen",
  );
}

