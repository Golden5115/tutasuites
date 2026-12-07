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

export async function POST(req: Request) {
  try {
    await ensureOmsSchema();
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        401,
      );
    }

    const body = (await req.json().catch(() => null)) as {
      expoPushToken?: string;
      platform?: string;
      deviceName?: string;
    } | null;

    const token = body?.expoPushToken?.trim() ?? "";
    if (
      !token.startsWith("ExponentPushToken[") &&
      !token.startsWith("ExpoPushToken[")
    ) {
      return omsJson(
        { error: "Invalid Expo push token format.", code: "INVALID_PUSH_TOKEN" },
        400,
      );
    }

    const now = new Date();
    await prisma.customerPushToken.upsert({
      where: { expoPushToken: token },
      update: {
        customerId: authCtx.customer.id,
        platform: (body?.platform || "android").slice(0, 32),
        deviceName: body?.deviceName?.slice(0, 120) || null,
        isActive: true,
        lastSeenAt: now,
      },
      create: {
        customerId: authCtx.customer.id,
        expoPushToken: token,
        platform: (body?.platform || "android").slice(0, 32),
        deviceName: body?.deviceName?.slice(0, 120) || null,
        isActive: true,
        lastSeenAt: now,
      },
    });

    return omsJson({ success: true });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

export async function DELETE(req: Request) {
  try {
    await ensureOmsSchema();
    const authCtx = await getAuthenticatedCustomerFromRequest(req);
    if (!authCtx?.customer) {
      return omsJson(
        { error: "Authentication required.", code: "UNAUTHORIZED" },
        401,
      );
    }

    const body = (await req.json().catch(() => null)) as {
      expoPushToken?: string;
    } | null;

    if (body?.expoPushToken?.trim()) {
      await prisma.customerPushToken.updateMany({
        where: {
          customerId: authCtx.customer.id,
          expoPushToken: body.expoPushToken.trim(),
        },
        data: { isActive: false },
      });
    }

    return omsJson({ success: true });
  } catch (err) {
    return omsErrorResponse(err);
  }
}

