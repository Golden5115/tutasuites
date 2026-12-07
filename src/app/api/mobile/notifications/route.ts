import { getAuthenticatedCustomerFromRequest } from "@/lib/mobile-auth";
import {
  handleOmsOptions,
  omsErrorResponse,
  omsJson,
} from "@/lib/oms/http";
import { ensureOmsSchema } from "@/lib/oms/schema-guard";
import { prisma } from "@/lib/prisma";

export async function OPTIONS() {
  return handleOmsOptions();
}

export async function GET(req: Request) {
  try {
    await ensureOmsSchema();
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        401,
      );
    }

    const [notifications, unreadCount] = await Promise.all([
      prisma.customerNotification.findMany({
        where: { customerId: authCtx.customer.id },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.customerNotification.count({
        where: { customerId: authCtx.customer.id, isRead: false },
      }),
    ]);

    return omsJson({
      success: true,
      unreadCount,
      notifications: notifications.map((n) => ({
        id: n.id,
        orderId: n.orderId,
        orderNumber: n.orderNumber,
        title: n.title,
        body: n.body,
        type: n.type,
        isRead: n.isRead,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

export async function PATCH(req: Request) {
  try {
    await ensureOmsSchema();
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        401,
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      notificationIds?: string[];
      markAllRead?: boolean;
    } | null;

    const now = new Date();
    if (body?.markAllRead) {
      await prisma.customerNotification.updateMany({
        where: { customerId: authCtx.customer.id, isRead: false },
        data: { isRead: true, readAt: now },
      });
    } else if (Array.isArray(body?.notificationIds) && body.notificationIds.length > 0) {
      await prisma.customerNotification.updateMany({
        where: {
          customerId: authCtx.customer.id,
          id: { in: body.notificationIds },
          isRead: false,
        },
        data: { isRead: true, readAt: now },
      });
    }

    return omsJson({ success: true });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

