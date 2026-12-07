import { prisma } from "@/lib/prisma";
import { sendResendEmail } from "@/lib/email";
import {
  FULFILLMENT_TYPE,
  ORDER_STATUS,
  type OmsOrderStatus,
} from "./constants";
import { formatLagosDateTime } from "./identifiers";

export interface OrderNotificationSource {
  id: string;
  orderNumber: string;
  trackingToken: string | null;
  pickupToken: string | null;
  customerId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  fulfillmentType: string;
  status: string;
  totalAmount: number;
  estimatedPrepMinutes: number | null;
  rejectedReason: string | null;
  cancelledReason: string | null;
  deliveryZoneName: string | null;
  assignment?: {
    riderName: string;
    riderPhone: string;
    vehicleInfo: string | null;
  } | null;
}

export interface TxNotificationDb {
  customerNotification: {
    create(args: {
      data: {
        customerId: string;
        orderId: string;
        orderNumber: string;
        title: string;
        body: string;
        type: string;
      };
    }): Promise<unknown>;
  };
  notificationOutbox: {
    upsert(args: {
      where: { dedupeKey: string };
      update: Record<string, never>;
      create: {
        orderId: string;
        customerId: string | null;
        channel: string;
        recipient: string | null;
        dedupeKey: string;
        subject: string | null;
        title: string;
        body: string;
        payloadJson: string | null;
        status: string;
      };
    }): Promise<unknown>;
  };
}

export function buildStatusNotificationCopy(order: OrderNotificationSource): {
  title: string;
  body: string;
  emailSubject: string;
  shouldEmail: boolean;
} {
  const status = order.status as OmsOrderStatus;
  const isPickup = order.fulfillmentType === FULFILLMENT_TYPE.PICKUP;
  const ref = order.orderNumber;

  switch (status) {
    case ORDER_STATUS.PENDING_PAYMENT:
      return {
        title: `Complete payment for ${ref}`,
        body: `Your order ${ref} (₦${order.totalAmount.toLocaleString()}) is awaiting online payment confirmation.`,
        emailSubject: `Payment Pending — Order ${ref}`,
        shouldEmail: false,
      };
    case ORDER_STATUS.PAYMENT_REVIEW:
      return {
        title: `Transfer under review (${ref})`,
        body: `We received your order ${ref} and our cashier is verifying your bank transfer.`,
        emailSubject: `Transfer Verification in Progress — ${ref}`,
        shouldEmail: false,
      };
    case ORDER_STATUS.PLACED:
      return {
        title: `Order Confirmed (${ref})`,
        body: `Your Tuta Grab & Go order ${ref} (₦${order.totalAmount.toLocaleString()}) has been sent to our kitchen.`,
        emailSubject: `Order Confirmed — ${ref} | Tuta Grab & Go`,
        shouldEmail: true,
      };
    case ORDER_STATUS.ACCEPTED:
      return {
        title: `Kitchen Accepted ${ref}`,
        body: `Our chefs accepted order ${ref}${order.estimatedPrepMinutes ? ` (est. prep ${order.estimatedPrepMinutes} mins)` : ""}.`,
        emailSubject: `Kitchen Accepted Order ${ref}`,
        shouldEmail: false,
      };
    case ORDER_STATUS.PREPARING:
      return {
        title: `Now Cooking (${ref})`,
        body: `Your meal for ${ref} is now sizzling on the stove!`,
        emailSubject: `Preparing Your Meal — ${ref}`,
        shouldEmail: false,
      };
    case ORDER_STATUS.READY:
      return isPickup
        ? {
            title: `Ready for Counter Pickup (${ref})`,
            body: `Present pickup code ${order.pickupToken || ref} at the Tuta Express Counter to collect your meal.`,
            emailSubject: `Ready for Pickup (${order.pickupToken || ref}) — ${ref}`,
            shouldEmail: true,
          }
        : {
            title: `Packed & Ready for Dispatch (${ref})`,
            body: `Your meal for ${ref} is packed fresh and awaiting rider handoff to ${order.deliveryZoneName || "your zone"}.`,
            emailSubject: `Packed & Ready for Dispatch — ${ref}`,
            shouldEmail: false,
          };
    case ORDER_STATUS.OUT_FOR_DELIVERY: {
      const riderInfo = order.assignment
        ? ` Rider: ${order.assignment.riderName} (${order.assignment.riderPhone}).`
        : "";
      return {
        title: `Rider En Route (${ref})`,
        body: `Your order ${ref} has left Tuta Kitchen and is heading to ${order.deliveryZoneName || "you"}.${riderInfo}`,
        emailSubject: `Out for Delivery — ${ref}`,
        shouldEmail: true,
      };
    }
    case ORDER_STATUS.COMPLETED:
      return {
        title: isPickup
          ? `Order Collected (${ref})`
          : `Order Delivered (${ref})`,
        body: isPickup
          ? `Thank you for picking up ${ref}. Enjoy your meal from Tuta Suites & Grab-n-Go!`
          : `Order ${ref} has been delivered. Enjoy your meal!`,
        emailSubject: `Order Completed — ${ref} | Tuta Grab & Go`,
        shouldEmail: true,
      };
    case ORDER_STATUS.REJECTED:
      return {
        title: `Order Unable to Be Fulfilled (${ref})`,
        body: `Order ${ref} was rejected by the kitchen${order.rejectedReason ? `: ${order.rejectedReason}` : ""}.`,
        emailSubject: `Order Update: Rejected — ${ref}`,
        shouldEmail: true,
      };
    case ORDER_STATUS.CANCELLED:
      return {
        title: `Order Cancelled (${ref})`,
        body: `Order ${ref} has been cancelled${order.cancelledReason ? `: ${order.cancelledReason}` : ""}.`,
        emailSubject: `Order Cancelled — ${ref}`,
        shouldEmail: true,
      };
    case ORDER_STATUS.REFUND_PENDING:
      return {
        title: `Refund Initiated (${ref})`,
        body: `A refund for order ${ref} (₦${order.totalAmount.toLocaleString()}) is currently being processed.`,
        emailSubject: `Refund Initiated — ${ref}`,
        shouldEmail: true,
      };
    case ORDER_STATUS.REFUNDED:
      return {
        title: `Refund Completed (${ref})`,
        body: `Your refund of ₦${order.totalAmount.toLocaleString()} for order ${ref} has been completed.`,
        emailSubject: `Refund Completed — ${ref}`,
        shouldEmail: true,
      };
    default:
      return {
        title: `Order Update (${ref})`,
        body: `Order ${ref} status updated to ${order.status}.`,
        emailSubject: `Order Update — ${ref}`,
        shouldEmail: false,
      };
  }
}

function buildOrderStatusEmailHtml(
  order: OrderNotificationSource,
  copy: { title: string; body: string },
): string {
  const name = order.customerName || "Valued Guest";
  const timestamp = formatLagosDateTime(new Date());
  const pickupBlock =
    order.fulfillmentType === FULFILLMENT_TYPE.PICKUP && order.pickupToken
      ? `<p style="margin:8px 0;color:#E6C665;font-weight:800;font-size:18px;">Pickup Token: ${order.pickupToken}</p>`
      : "";
  const riderBlock =
    order.status === ORDER_STATUS.OUT_FOR_DELIVERY && order.assignment
      ? `<p style="margin:8px 0;color:#FFFFFF;">Assigned Rider: <strong>${order.assignment.riderName}</strong> (${order.assignment.riderPhone})</p>`
      : "";

  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;background:#08090D;color:#FFFFFF;padding:28px;border-radius:16px;border:1px solid #E6C665;">
      <div style="margin-bottom:12px;">
        <span style="font-size:11px;font-weight:800;letter-spacing:1.4px;color:#E6C665;">TUTA SUITES & GRAB-N-GO</span>
      </div>
      <h2 style="margin:0 0 10px 0;font-size:20px;color:#FFFFFF;">${copy.title}</h2>
      <p style="color:#A3A8B8;font-size:14px;">Hello ${name},</p>
      <p style="color:#F8EDCE;font-size:14px;line-height:1.6;">${copy.body}</p>
      <div style="background:#11131B;border:1px solid rgba(230,198,101,0.35);border-radius:12px;padding:16px;margin:18px 0;">
        <p style="margin:4px 0;color:#E6C665;font-weight:700;">Order Number: ${order.orderNumber}</p>
        <p style="margin:4px 0;color:#FFFFFF;">Status: ${order.status.replace(/_/g, " ")}</p>
        <p style="margin:4px 0;color:#FFFFFF;">Fulfillment: ${order.fulfillmentType === "DELIVERY" ? `Doorstep Delivery (${order.deliveryZoneName || "Mowe Corridor"})` : "Express Counter Pickup"}</p>
        <p style="margin:4px 0;color:#00C274;font-weight:700;">Total: ₦${order.totalAmount.toLocaleString()}</p>
        ${pickupBlock}
        ${riderBlock}
        <p style="margin:6px 0 0 0;color:#9CA3AF;font-size:12px;">Updated: ${timestamp} (WAT)</p>
      </div>
      <p style="color:#6B7280;font-size:11px;margin:0;">Tuta Suites & Grab-n-Go Express Kitchen • Assurance CDA, Mowe, Ogun State</p>
    </div>
  `;
}

/**
 * Enqueues persistent in-app notification + transactional outbox rows inside an active order transaction.
 */
export async function enqueueOrderNotificationsTx(
  tx: TxNotificationDb,
  order: OrderNotificationSource,
  eventKey: string,
): Promise<void> {
  const copy = buildStatusNotificationCopy(order);

  if (order.customerId) {
    await tx.customerNotification.create({
      data: {
        customerId: order.customerId,
        orderId: order.id,
        orderNumber: order.orderNumber,
        title: copy.title,
        body: copy.body,
        type: `ORDER_${order.status}`,
      },
    });

    await tx.notificationOutbox.upsert({
      where: { dedupeKey: `${order.id}:${eventKey}:EXPO_PUSH` },
      update: {},
      create: {
        orderId: order.id,
        customerId: order.customerId,
        channel: "EXPO_PUSH",
        recipient: order.customerId,
        dedupeKey: `${order.id}:${eventKey}:EXPO_PUSH`,
        subject: null,
        title: copy.title,
        body: copy.body,
        payloadJson: JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          trackingToken: order.trackingToken,
          status: order.status,
        }),
        status: "PENDING",
      },
    });
  }

  if (copy.shouldEmail && order.customerEmail && order.customerEmail.includes("@")) {
    await tx.notificationOutbox.upsert({
      where: { dedupeKey: `${order.id}:${eventKey}:EMAIL` },
      update: {},
      create: {
        orderId: order.id,
        customerId: order.customerId,
        channel: "EMAIL",
        recipient: order.customerEmail,
        dedupeKey: `${order.id}:${eventKey}:EMAIL`,
        subject: copy.emailSubject,
        title: copy.title,
        body: buildOrderStatusEmailHtml(order, copy),
        payloadJson: JSON.stringify({
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
        }),
        status: "PENDING",
      },
    });
  }
}

/**
 * Dispatches pending notification outbox rows asynchronously outside the order DB lock.
 * Failures are recorded in PostgreSQL for observability/retries and NEVER crash checkout or kitchen mutations.
 */
export async function flushOrderNotificationsOutbox(orderId?: string): Promise<void> {
  try {
    const entries = await prisma.notificationOutbox.findMany({
      where: {
        ...(orderId ? { orderId } : {}),
        OR: [
          { status: "PENDING" },
          { status: "FAILED", attempts: { lt: 3 } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 25,
    });

    if (entries.length === 0) return;

    await Promise.allSettled(
      entries.map(async (entry) => {
        if (entry.channel === "EMAIL" && entry.recipient) {
          const emailRes = await sendResendEmail(
            entry.recipient,
            entry.subject || entry.title,
            entry.body,
          );
          await prisma.notificationOutbox.update({
            where: { id: entry.id },
            data: emailRes.ok
              ? {
                  status: "SENT",
                  sentAt: new Date(),
                  attempts: entry.attempts + 1,
                  lastError: null,
                }
              : {
                  status: "FAILED",
                  attempts: entry.attempts + 1,
                  lastError: emailRes.error?.slice(0, 250) || "Email send failed",
                },
          });
          return;
        }

        if (entry.channel === "EXPO_PUSH" && entry.customerId) {
          const tokens = await prisma.customerPushToken.findMany({
            where: { customerId: entry.customerId, isActive: true },
          });
          if (tokens.length === 0) {
            await prisma.notificationOutbox.update({
              where: { id: entry.id },
              data: { status: "SKIPPED", attempts: entry.attempts + 1 },
            });
            return;
          }

          let parsedData: Record<string, unknown> = {};
          if (entry.payloadJson) {
            try {
              parsedData = JSON.parse(entry.payloadJson) as Record<string, unknown>;
            } catch {
              parsedData = {};
            }
          }

          const messages = tokens.map((t) => ({
            to: t.expoPushToken,
            sound: "default",
            title: entry.title,
            body: entry.body,
            data: parsedData,
          }));

          try {
            const response = await fetch("https://exp.host/--/api/v2/push/send", {
              method: "POST",
              headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
              },
              body: JSON.stringify(messages),
            });

            if (!response.ok) {
              const errText = await response.text().catch(() => "");
              await prisma.notificationOutbox.update({
                where: { id: entry.id },
                data: {
                  status: "FAILED",
                  attempts: entry.attempts + 1,
                  lastError: `Expo HTTP ${response.status}: ${errText.slice(0, 180)}`,
                },
              });
              return;
            }

            const pushJson = (await response.json().catch(() => ({}))) as {
              data?: Array<{ status?: string; details?: { error?: string } }>;
            };
            if (Array.isArray(pushJson.data)) {
              for (let i = 0; i < pushJson.data.length; i++) {
                if (
                  pushJson.data[i]?.status === "error" &&
                  pushJson.data[i]?.details?.error === "DeviceNotRegistered" &&
                  tokens[i]
                ) {
                  await prisma.customerPushToken.update({
                    where: { id: tokens[i].id },
                    data: { isActive: false },
                  });
                }
              }
            }

            await prisma.notificationOutbox.update({
              where: { id: entry.id },
              data: {
                status: "SENT",
                sentAt: new Date(),
                attempts: entry.attempts + 1,
                lastError: null,
              },
            });
          } catch (pushErr) {
            await prisma.notificationOutbox.update({
              where: { id: entry.id },
              data: {
                status: "FAILED",
                attempts: entry.attempts + 1,
                lastError:
                  pushErr instanceof Error
                    ? pushErr.message.slice(0, 250)
                    : "Expo push error",
              },
            });
          }
          return;
        }

        await prisma.notificationOutbox.update({
          where: { id: entry.id },
          data: { status: "SKIPPED", attempts: entry.attempts + 1 },
        });
      }),
    );
  } catch (err) {
    console.error("[OMS Notification Outbox] Non-fatal dispatch error:", err);
  }
}

