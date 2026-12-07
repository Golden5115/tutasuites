import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  FULFILLMENT_TYPE,
  KITCHEN_VISIBLE_STATUSES,
  OMS_CURRENCY,
  ORDER_SOURCE,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  TERMINAL_ORDER_STATUSES,
  type OmsActorRole,
  type OmsFulfillmentType,
  type OmsOrderStatus,
} from "./constants";
import {
  allocateNextOrderNumber,
  allocateUniquePickupToken,
  generateOpaqueTrackingToken,
  generatePaymentReference,
} from "./identifiers";
import {
  enqueueOrderNotificationsTx,
  flushOrderNotificationsOutbox,
  type OrderNotificationSource,
} from "./notifications";
import {
  calculateServerOrderPricing,
  OmsPricingError,
  type OrderItemInput,
  type ResolvedAddonLine,
} from "./pricing";
import { ensureOmsCatalogAndZones, ensureOmsSchema } from "./schema-guard";
import {
  OmsTransitionError,
  determineInitialOrderState,
  validateStatusTransition,
} from "./state-machine";

export interface OmsActor {
  actorType: "CUSTOMER" | "STAFF" | "SYSTEM" | "WEBHOOK";
  actorId: string | null;
  actorName: string;
  actorRole: OmsActorRole;
}

export interface OmsOrderItemDto {
  id: string;
  itemId: string;
  itemName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  addonsTotal: number;
  totalPrice: number;
  addons: ResolvedAddonLine[];
  addonsSummary: string | null;
  specialInstructions: string | null;
}

export interface OmsOrderEventDto {
  id: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  actorType: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: string | null;
  reason: string | null;
  createdAt: string;
}

export interface OmsOrderAssignmentDto {
  id: string;
  riderId: string | null;
  riderUserId: string | null;
  riderName: string;
  riderPhone: string;
  vehicleInfo: string | null;
  assignedAt: string;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  deliveryNote: string | null;
}

export interface OmsOrderDto {
  id: string;
  orderNumber: string;
  trackingId: string;
  trackingToken: string | null;
  pickupToken: string | null;
  source: string;
  fulfillmentType: OmsFulfillmentType;
  fulfillmentMode: OmsFulfillmentType;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference: string | null;
  currency: string;
  subtotalAmount: number;
  packagingFee: number;
  deliveryFee: number;
  serviceFee: number;
  discountAmount: number;
  totalAmount: number;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  deliveryZoneId: string | null;
  deliveryZoneName: string | null;
  deliveryAddress: string | null;
  deliveryLandmark: string | null;
  deliveryInstructions: string | null;
  customerNotes: string | null;
  kitchenNotes: string | null;
  notes: string | null;
  estimatedPrepMinutes: number | null;
  estimatedReadyAt: string | null;
  estimatedDeliveryAt: string | null;
  acceptedAt: string | null;
  preparingAt: string | null;
  readyAt: string | null;
  dispatchedAt: string | null;
  completedAt: string | null;
  rejectedAt: string | null;
  rejectedReason: string | null;
  cancelledAt: string | null;
  cancelledByRole: string | null;
  cancelledReason: string | null;
  refundedAt: string | null;
  unreadAlert: boolean;
  alertAcknowledgedAt: string | null;
  version: number;
  cashierName: string | null;
  createdAt: string;
  updatedAt: string;
  items: OmsOrderItemDto[];
  events: OmsOrderEventDto[];
  assignment: OmsOrderAssignmentDto | null;
}

const ORDER_FULL_INCLUDE = {
  items: {
    orderBy: { createdAt: "asc" as const },
  },
  events: {
    orderBy: { createdAt: "asc" as const },
  },
  assignment: true,
} satisfies Prisma.GrabAndGoOrderInclude;

export type GrabAndGoOrderWithRelations = Prisma.GrabAndGoOrderGetPayload<{
  include: typeof ORDER_FULL_INCLUDE;
}>;

export function serializeOmsOrder(row: GrabAndGoOrderWithRelations): OmsOrderDto {
  const normalizedFulfillment: OmsFulfillmentType =
    row.fulfillmentType === "DELIVERY" || row.orderType === "DELIVERY"
      ? FULFILLMENT_TYPE.DELIVERY
      : FULFILLMENT_TYPE.PICKUP;

  const items: OmsOrderItemDto[] = row.items.map((item) => {
    let parsedAddons: ResolvedAddonLine[] = [];
    if (item.addonsJson) {
      try {
        const parsed = JSON.parse(item.addonsJson);
        if (Array.isArray(parsed)) {
          parsedAddons = parsed as ResolvedAddonLine[];
        }
      } catch {
        parsedAddons = [];
      }
    }
    return {
      id: item.id,
      itemId: item.itemId,
      itemName: item.itemName,
      category: item.category,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      addonsTotal: item.addonsTotal ?? 0,
      totalPrice: item.totalPrice,
      addons: parsedAddons,
      addonsSummary: item.addonsSummary ?? null,
      specialInstructions: item.specialInstructions ?? null,
    };
  });

  const events: OmsOrderEventDto[] = (row.events ?? []).map((ev) => ({
    id: ev.id,
    eventType: ev.eventType,
    fromStatus: ev.fromStatus,
    toStatus: ev.toStatus,
    actorType: ev.actorType,
    actorId: ev.actorId,
    actorName: ev.actorName,
    actorRole: ev.actorRole,
    reason: ev.reason,
    createdAt: ev.createdAt.toISOString(),
  }));

  const assignment: OmsOrderAssignmentDto | null = row.assignment
    ? {
        id: row.assignment.id,
        riderId: row.assignment.riderId,
        riderUserId: row.assignment.riderUserId,
        riderName: row.assignment.riderName,
        riderPhone: row.assignment.riderPhone,
        vehicleInfo: row.assignment.vehicleInfo,
        assignedAt: row.assignment.assignedAt.toISOString(),
        pickedUpAt: row.assignment.pickedUpAt
          ? row.assignment.pickedUpAt.toISOString()
          : null,
        deliveredAt: row.assignment.deliveredAt
          ? row.assignment.deliveredAt.toISOString()
          : null,
        deliveryNote: row.assignment.deliveryNote,
      }
    : null;

  return {
    id: row.id,
    orderNumber: row.orderNumber,
    trackingId: row.orderNumber,
    trackingToken: row.trackingToken,
    pickupToken: row.pickupToken,
    source: row.source,
    fulfillmentType: normalizedFulfillment,
    fulfillmentMode: normalizedFulfillment,
    status: row.status,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    paymentReference: row.paymentReference,
    currency: row.currency || OMS_CURRENCY,
    subtotalAmount: row.subtotalAmount > 0 ? row.subtotalAmount : row.totalAmount,
    packagingFee: row.packagingFee ?? 0,
    deliveryFee: row.deliveryFee ?? 0,
    serviceFee: row.serviceFee ?? 0,
    discountAmount: row.discountAmount ?? 0,
    totalAmount: row.totalAmount,
    customerId: row.customerId,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    customerEmail: row.customerEmail,
    deliveryZoneId: row.deliveryZoneId,
    deliveryZoneName: row.deliveryZoneName,
    deliveryAddress: row.deliveryAddress,
    deliveryLandmark: row.deliveryLandmark,
    deliveryInstructions: row.deliveryInstructions,
    customerNotes: row.customerNotes,
    kitchenNotes: row.kitchenNotes,
    notes: row.notes,
    estimatedPrepMinutes: row.estimatedPrepMinutes,
    estimatedReadyAt: row.estimatedReadyAt ? row.estimatedReadyAt.toISOString() : null,
    estimatedDeliveryAt: row.estimatedDeliveryAt
      ? row.estimatedDeliveryAt.toISOString()
      : null,
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    preparingAt: row.preparingAt ? row.preparingAt.toISOString() : null,
    readyAt: row.readyAt ? row.readyAt.toISOString() : null,
    dispatchedAt: row.dispatchedAt ? row.dispatchedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    rejectedAt: row.rejectedAt ? row.rejectedAt.toISOString() : null,
    rejectedReason: row.rejectedReason,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelledByRole: row.cancelledByRole,
    cancelledReason: row.cancelledReason,
    refundedAt: row.refundedAt ? row.refundedAt.toISOString() : null,
    unreadAlert: row.unreadAlert,
    alertAcknowledgedAt: row.alertAcknowledgedAt
      ? row.alertAcknowledgedAt.toISOString()
      : null,
    version: row.version,
    cashierName: row.cashierName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    items,
    events,
    assignment,
  };
}

function toNotificationSource(row: GrabAndGoOrderWithRelations): OrderNotificationSource {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    trackingToken: row.trackingToken,
    pickupToken: row.pickupToken,
    customerId: row.customerId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    fulfillmentType: row.fulfillmentType,
    status: row.status,
    totalAmount: row.totalAmount,
    estimatedPrepMinutes: row.estimatedPrepMinutes,
    rejectedReason: row.rejectedReason,
    cancelledReason: row.cancelledReason,
    deliveryZoneName: row.deliveryZoneName,
    assignment: row.assignment
      ? {
          riderName: row.assignment.riderName,
          riderPhone: row.assignment.riderPhone,
          vehicleInfo: row.assignment.vehicleInfo,
        }
      : null,
  };
}

export interface CreateCustomerOrderParams {
  customer: {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    address: string | null;
  };
  fulfillmentType: OmsFulfillmentType;
  paymentMethod: string;
  items: OrderItemInput[];
  deliveryZoneId?: string | null;
  deliveryZoneSlug?: string | null;
  deliveryZoneName?: string | null;
  deliveryAddress?: string | null;
  deliveryLandmark?: string | null;
  deliveryInstructions?: string | null;
  customerNotes?: string | null;
  idempotencyKey?: string | null;
  paymentReference?: string | null;
}

/**
 * Authoritative server-side customer checkout.
 * Validates catalog items/addons, zone delivery fees, stock, payment state,
 * generates atomic TGG-YYYY-NNNN + trackingToken + pickupToken inside a transaction.
 */
export async function createCustomerMobileOrder(
  params: CreateCustomerOrderParams,
): Promise<{ order: OmsOrderDto; idempotentReplay: boolean }> {
  await ensureOmsCatalogAndZones();

  const normalizedIdempKey = params.idempotencyKey?.trim().slice(0, 128) || null;
  if (normalizedIdempKey) {
    const existing = await prisma.grabAndGoOrder.findUnique({
      where: { idempotencyKey: normalizedIdempKey },
      include: ORDER_FULL_INCLUDE,
    });
    if (existing) {
      if (existing.customerId && existing.customerId !== params.customer.id) {
        throw new OmsTransitionError(
          "IDEMPOTENCY_CONFLICT",
          "Idempotency key belongs to another customer.",
          409,
        );
      }
      return { order: serializeOmsOrder(existing), idempotentReplay: true };
    }
  }

  const initialState = determineInitialOrderState(params.paymentMethod);
  const resolvedAddress =
    params.fulfillmentType === FULFILLMENT_TYPE.DELIVERY
      ? (params.deliveryAddress ?? params.customer.address ?? "").trim()
      : null;

  const createdOrder = await prisma.$transaction(async (tx) => {
    if (normalizedIdempKey) {
      const raceExisting = await tx.grabAndGoOrder.findUnique({
        where: { idempotencyKey: normalizedIdempKey },
        include: ORDER_FULL_INCLUDE,
      });
      if (raceExisting) {
        if (raceExisting.customerId && raceExisting.customerId !== params.customer.id) {
          throw new OmsTransitionError(
            "IDEMPOTENCY_CONFLICT",
            "Idempotency key belongs to another customer.",
            409,
          );
        }
        return raceExisting;
      }
    }

    const [catalogRows, zoneRows] = await Promise.all([
      tx.grabAndGoItem.findMany(),
      tx.deliveryZone.findMany({ where: { isActive: true } }),
    ]);

    const pricing = calculateServerOrderPricing({
      fulfillmentType: params.fulfillmentType,
      items: params.items,
      catalog: catalogRows,
      zones: zoneRows,
      deliveryZoneId: params.deliveryZoneId,
      deliveryZoneSlug: params.deliveryZoneSlug,
      deliveryZoneName: params.deliveryZoneName,
      deliveryAddress: resolvedAddress,
    });

    // Atomic stock deduction guarded by stock >= requested quantity
    for (const deduction of pricing.stockDeductions) {
      const updatedStock = await tx.grabAndGoItem.updateMany({
        where: {
          id: deduction.itemId,
          isAvailable: true,
          stock: { gte: deduction.quantity },
        },
        data: { stock: { decrement: deduction.quantity } },
      });
      if (updatedStock.count === 0) {
        throw new OmsPricingError(
          "INSUFFICIENT_STOCK",
          "One or more items in your cart just sold out. Please refresh the menu.",
          409,
        );
      }
    }

    const now = new Date();
    const orderNumber = await allocateNextOrderNumber(tx, now);
    const trackingToken = generateOpaqueTrackingToken();

    let pickupToken: string | null = null;
    let pickupTokenDate: string | null = null;
    if (params.fulfillmentType === FULFILLMENT_TYPE.PICKUP) {
      const tokenInfo = await allocateUniquePickupToken(tx, now);
      pickupToken = tokenInfo.pickupToken;
      pickupTokenDate = tokenInfo.pickupTokenDate;
    }

    const estPrepMins = pricing.estimatedPrepMinutes;
    const estimatedReadyAt = new Date(now.getTime() + estPrepMins * 60_000);
    const estimatedDeliveryAt =
      params.fulfillmentType === FULFILLMENT_TYPE.DELIVERY
        ? new Date(
            now.getTime() +
              (estPrepMins + (pricing.deliveryZone?.etaMaxMinutes ?? 30)) * 60_000,
          )
        : null;

    const paymentRef =
      params.paymentReference?.trim().slice(0, 120) || generatePaymentReference();

    const sanitizedCustomerNotes = params.customerNotes?.trim().slice(0, 500) || null;
    const sanitizedLandmark = params.deliveryLandmark?.trim().slice(0, 200) || null;
    const sanitizedDeliveryInstructions =
      params.deliveryInstructions?.trim().slice(0, 300) || null;

    const order = await tx.grabAndGoOrder.create({
      data: {
        orderNumber,
        trackingToken,
        pickupToken,
        pickupTokenDate,
        source: ORDER_SOURCE.MOBILE_APP,
        fulfillmentType: params.fulfillmentType,
        orderType: params.fulfillmentType === FULFILLMENT_TYPE.DELIVERY ? "DELIVERY" : "TAKEAWAY",
        customerId: params.customer.id,
        customerName: params.customer.name,
        customerPhone: params.customer.phone,
        customerEmail: params.customer.email,
        paymentMethod: initialState.paymentMethod,
        paymentStatus: initialState.paymentStatus,
        paymentReference: paymentRef,
        currency: OMS_CURRENCY,
        subtotalAmount: pricing.subtotalAmount,
        packagingFee: pricing.packagingFee,
        deliveryFee: pricing.deliveryFee,
        serviceFee: pricing.serviceFee,
        discountAmount: pricing.discountAmount,
        totalAmount: pricing.totalAmount,
        status: initialState.status,
        notes: sanitizedCustomerNotes,
        customerNotes: sanitizedCustomerNotes,
        deliveryZoneId: pricing.deliveryZone?.id ?? null,
        deliveryZoneName: pricing.deliveryZone?.name ?? null,
        deliveryAddress: resolvedAddress,
        deliveryLandmark: sanitizedLandmark,
        deliveryInstructions: sanitizedDeliveryInstructions,
        estimatedPrepMinutes: estPrepMins,
        estimatedReadyAt,
        estimatedDeliveryAt,
        unreadAlert:
          initialState.status === ORDER_STATUS.PLACED ||
          initialState.status === ORDER_STATUS.PAYMENT_REVIEW,
        idempotencyKey: normalizedIdempKey,
        items: {
          create: pricing.items.map((line) => ({
            itemId: line.itemId,
            itemName: line.itemName,
            category: line.category,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            addonsTotal: line.addonsTotal,
            totalPrice: line.lineTotal,
            addonsJson: line.addonsJson,
            addonsSummary: line.addonsSummary,
            specialInstructions: line.specialInstructions,
          })),
        },
        events: {
          create: {
            eventType: "ORDER_CREATED",
            fromStatus: null,
            toStatus: initialState.status,
            actorType: "CUSTOMER",
            actorId: params.customer.id,
            actorName: params.customer.name,
            actorRole: "CUSTOMER",
            reason: `Order submitted via mobile app (${params.fulfillmentType})`,
            metadataJson: JSON.stringify({
              fulfillmentType: params.fulfillmentType,
              paymentMethod: initialState.paymentMethod,
              totalAmount: pricing.totalAmount,
              deliveryZone: pricing.deliveryZone?.name ?? null,
            }),
          },
        },
        payments: {
          create: {
            provider: initialState.paymentMethod,
            reference: paymentRef,
            amount: pricing.totalAmount,
            currency: OMS_CURRENCY,
            status: initialState.paymentStatus,
          },
        },
      },
      include: ORDER_FULL_INCLUDE,
    });

    await enqueueOrderNotificationsTx(
      tx,
      toNotificationSource(order),
      `CREATED:${initialState.status}`,
    );

    return order;
  });

  // Flush outbox non-blockingly
  void flushOrderNotificationsOutbox(createdOrder.id);

  return {
    order: serializeOmsOrder(createdOrder),
    idempotentReplay: false,
  };
}

/**
 * Transitions an order through the strict 12-status OMS lifecycle inside a PostgreSQL transaction.
 */
export async function transitionOmsOrder(params: {
  orderId: string;
  targetStatus: OmsOrderStatus;
  actor: OmsActor;
  reason?: string | null;
  estimatedPrepMinutes?: number;
  kitchenNotes?: string | null;
  expectedVersion?: number;
}): Promise<OmsOrderDto> {
  await ensureOmsSchema();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.grabAndGoOrder.findUnique({
      where: { id: params.orderId },
      include: ORDER_FULL_INCLUDE,
    });
    if (!existing) {
      throw new OmsTransitionError("ORDER_NOT_FOUND", "Order not found.", 404);
    }

    if (
      typeof params.expectedVersion === "number" &&
      existing.version !== params.expectedVersion
    ) {
      throw new OmsTransitionError(
        "CONCURRENT_MODIFICATION",
        "This order was just updated by another team member. Refreshing latest state.",
        409,
      );
    }

    const fulfillmentType: OmsFulfillmentType =
      existing.fulfillmentType === "DELIVERY" || existing.orderType === "DELIVERY"
        ? FULFILLMENT_TYPE.DELIVERY
        : FULFILLMENT_TYPE.PICKUP;

    const { nextPaymentStatus } = validateStatusTransition({
      currentStatus: existing.status as OmsOrderStatus,
      targetStatus: params.targetStatus,
      fulfillmentType,
      paymentMethod: existing.paymentMethod,
      paymentStatus: existing.paymentStatus,
      actorRole: params.actor.actorRole,
      actorUserId: params.actor.actorId,
      reason: params.reason,
      hasAssignedRider: Boolean(existing.assignment),
      assignedRiderUserId: existing.assignment?.riderUserId ?? null,
    });

    const now = new Date();
    const trimmedReason = params.reason?.trim().slice(0, 500) || null;
    const timestampPatch: Record<string, unknown> = {};

    if (params.targetStatus === ORDER_STATUS.ACCEPTED) {
      timestampPatch.acceptedAt = existing.acceptedAt ?? now;
      timestampPatch.unreadAlert = false;
      timestampPatch.alertAcknowledgedAt = existing.alertAcknowledgedAt ?? now;
      if (params.actor.actorType === "STAFF") {
        timestampPatch.alertAcknowledgedById = params.actor.actorId;
      }
      if (
        typeof params.estimatedPrepMinutes === "number" &&
        params.estimatedPrepMinutes >= 3 &&
        params.estimatedPrepMinutes <= 180
      ) {
        const mins = Math.round(params.estimatedPrepMinutes);
        timestampPatch.estimatedPrepMinutes = mins;
        timestampPatch.estimatedReadyAt = new Date(now.getTime() + mins * 60_000);
        if (fulfillmentType === FULFILLMENT_TYPE.DELIVERY) {
          timestampPatch.estimatedDeliveryAt = new Date(
            now.getTime() + (mins + 25) * 60_000,
          );
        }
      }
    } else if (params.targetStatus === ORDER_STATUS.PREPARING) {
      timestampPatch.preparingAt = existing.preparingAt ?? now;
      timestampPatch.acceptedAt = existing.acceptedAt ?? now;
      timestampPatch.unreadAlert = false;
    } else if (params.targetStatus === ORDER_STATUS.READY) {
      timestampPatch.readyAt = existing.readyAt ?? now;
    } else if (params.targetStatus === ORDER_STATUS.OUT_FOR_DELIVERY) {
      timestampPatch.dispatchedAt = existing.dispatchedAt ?? now;
      if (existing.assignment) {
        await tx.orderAssignment.update({
          where: { id: existing.assignment.id },
          data: { pickedUpAt: existing.assignment.pickedUpAt ?? now },
        });
      }
    } else if (params.targetStatus === ORDER_STATUS.COMPLETED) {
      timestampPatch.completedAt = existing.completedAt ?? now;
      timestampPatch.unreadAlert = false;
      if (existing.assignment) {
        await tx.orderAssignment.update({
          where: { id: existing.assignment.id },
          data: { deliveredAt: existing.assignment.deliveredAt ?? now },
        });
      }
    } else if (params.targetStatus === ORDER_STATUS.REJECTED) {
      timestampPatch.rejectedAt = existing.rejectedAt ?? now;
      timestampPatch.rejectedReason = trimmedReason;
      timestampPatch.unreadAlert = false;
    } else if (params.targetStatus === ORDER_STATUS.CANCELLED) {
      timestampPatch.cancelledAt = existing.cancelledAt ?? now;
      timestampPatch.cancelledByRole = params.actor.actorRole;
      timestampPatch.cancelledReason =
        trimmedReason ||
        (params.actor.actorRole === "CUSTOMER"
          ? "Cancelled by customer"
          : "Cancelled by staff");
      timestampPatch.unreadAlert = false;
    } else if (params.targetStatus === ORDER_STATUS.REFUNDED) {
      timestampPatch.refundedAt = existing.refundedAt ?? now;
    }

    if (params.kitchenNotes !== undefined) {
      timestampPatch.kitchenNotes = params.kitchenNotes?.trim().slice(0, 500) || null;
    }

    // Restore stock cleanly if cancelled/rejected before cooking starts (and not already terminated)
    const restockableFrom = new Set<string>([
      ORDER_STATUS.PENDING_PAYMENT,
      ORDER_STATUS.PAYMENT_REVIEW,
      ORDER_STATUS.PLACED,
      ORDER_STATUS.ACCEPTED,
    ]);
    if (
      (params.targetStatus === ORDER_STATUS.REJECTED ||
        params.targetStatus === ORDER_STATUS.CANCELLED) &&
      restockableFrom.has(existing.status)
    ) {
      for (const line of existing.items) {
        await tx.grabAndGoItem.update({
          where: { id: line.itemId },
          data: { stock: { increment: line.quantity } },
        });
      }
    }

    const saved = await tx.grabAndGoOrder.update({
      where: { id: existing.id },
      data: {
        status: params.targetStatus,
        paymentStatus: nextPaymentStatus,
        version: { increment: 1 },
        ...timestampPatch,
        events: {
          create: {
            eventType:
              params.targetStatus === ORDER_STATUS.REJECTED
                ? "REJECTED"
                : params.targetStatus === ORDER_STATUS.CANCELLED
                  ? "CANCELLED"
                  : params.targetStatus === ORDER_STATUS.REFUND_PENDING ||
                      params.targetStatus === ORDER_STATUS.REFUNDED
                    ? "REFUND_UPDATED"
                    : "STATUS_CHANGED",
            fromStatus: existing.status,
            toStatus: params.targetStatus,
            actorType: params.actor.actorType,
            actorId: params.actor.actorId,
            actorName: params.actor.actorName,
            actorRole: params.actor.actorRole,
            reason: trimmedReason,
          },
        },
      },
      include: ORDER_FULL_INCLUDE,
    });

    await enqueueOrderNotificationsTx(
      tx,
      toNotificationSource(saved),
      `STATUS:${saved.status}:${saved.version}`,
    );

    return saved;
  });

  void flushOrderNotificationsOutbox(updated.id);

  return serializeOmsOrder(updated);
}

/**
 * Staff or payment webhook payment verification.
 * Moves PENDING_PAYMENT or PAYMENT_REVIEW -> PLACED and unlocks kitchen fulfillment.
 */
export async function verifyOmsOrderPayment(params: {
  orderId: string;
  actor: OmsActor;
  reference?: string | null;
  proofNote?: string | null;
}): Promise<OmsOrderDto> {
  await ensureOmsSchema();

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.grabAndGoOrder.findUnique({
      where: { id: params.orderId },
      include: ORDER_FULL_INCLUDE,
    });
    if (!existing) {
      throw new OmsTransitionError("ORDER_NOT_FOUND", "Order not found.", 404);
    }

    const now = new Date();
    const shouldAdvanceToPlaced =
      existing.status === ORDER_STATUS.PENDING_PAYMENT ||
      existing.status === ORDER_STATUS.PAYMENT_REVIEW;

    if (shouldAdvanceToPlaced) {
      validateStatusTransition({
        currentStatus: existing.status as OmsOrderStatus,
        targetStatus: ORDER_STATUS.PLACED,
        fulfillmentType:
          existing.fulfillmentType === "DELIVERY"
            ? FULFILLMENT_TYPE.DELIVERY
            : FULFILLMENT_TYPE.PICKUP,
        paymentMethod: existing.paymentMethod,
        paymentStatus: existing.paymentStatus,
        actorRole: params.actor.actorRole,
        actorUserId: params.actor.actorId,
        reason: params.proofNote ?? "Payment verified",
        hasAssignedRider: Boolean(existing.assignment),
      });
    }

    const nextStatus = shouldAdvanceToPlaced ? ORDER_STATUS.PLACED : existing.status;
    const payRef =
      params.reference?.trim() || existing.paymentReference || generatePaymentReference();

    const existingPay = await tx.paymentTransaction.findFirst({
      where: { orderId: existing.id },
      orderBy: { createdAt: "desc" },
    });
    if (existingPay) {
      await tx.paymentTransaction.update({
        where: { id: existingPay.id },
        data: {
          status: PAYMENT_STATUS.PAID,
          verifiedAt: now,
          verifiedById: params.actor.actorId,
          verifiedByName: params.actor.actorName,
          proofNote: params.proofNote?.trim().slice(0, 300) || null,
        },
      });
    } else {
      await tx.paymentTransaction.create({
        data: {
          orderId: existing.id,
          provider: existing.paymentMethod || PAYMENT_METHOD.BANK_TRANSFER,
          reference: payRef,
          amount: existing.totalAmount,
          currency: OMS_CURRENCY,
          status: PAYMENT_STATUS.PAID,
          verifiedAt: now,
          verifiedById: params.actor.actorId,
          verifiedByName: params.actor.actorName,
          proofNote: params.proofNote?.trim().slice(0, 300) || null,
        },
      });
    }

    const saved = await tx.grabAndGoOrder.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        paymentStatus: PAYMENT_STATUS.PAID,
        paymentReference: payRef,
        paymentVerifiedAt: now,
        paymentVerifiedById: params.actor.actorId,
        unreadAlert: shouldAdvanceToPlaced ? true : existing.unreadAlert,
        version: { increment: 1 },
        events: {
          create: {
            eventType: "PAYMENT_VERIFIED",
            fromStatus: existing.status,
            toStatus: nextStatus,
            actorType: params.actor.actorType,
            actorId: params.actor.actorId,
            actorName: params.actor.actorName,
            actorRole: params.actor.actorRole,
            reason: params.proofNote?.trim() || "Payment verified",
          },
        },
      },
      include: ORDER_FULL_INCLUDE,
    });

    if (shouldAdvanceToPlaced) {
      await enqueueOrderNotificationsTx(
        tx,
        toNotificationSource(saved),
        `PAYMENT_VERIFIED:${saved.version}`,
      );
    }

    return saved;
  });

  void flushOrderNotificationsOutbox(updated.id);
  return serializeOmsOrder(updated);
}

/**
 * Assigns a real rider (from RiderProfile or vetted dispatch input) to a DELIVERY order.
 */
export async function assignRiderToOmsOrder(params: {
  orderId: string;
  riderId?: string | null;
  riderUserId?: string | null;
  riderName: string;
  riderPhone: string;
  vehicleInfo?: string | null;
  actor: OmsActor;
}): Promise<OmsOrderDto> {
  await ensureOmsSchema();

  const cleanName = params.riderName.trim();
  const cleanPhone = params.riderPhone.trim();
  if (cleanName.length < 2 || cleanPhone.length < 7) {
    throw new OmsTransitionError(
      "INVALID_RIDER_DETAILS",
      "Rider name and valid phone number are required.",
      400,
    );
  }

  const saved = await prisma.$transaction(async (tx) => {
    const existing = await tx.grabAndGoOrder.findUnique({
      where: { id: params.orderId },
      include: ORDER_FULL_INCLUDE,
    });
    if (!existing) {
      throw new OmsTransitionError("ORDER_NOT_FOUND", "Order not found.", 404);
    }
    if (existing.fulfillmentType !== FULFILLMENT_TYPE.DELIVERY && existing.orderType !== "DELIVERY") {
      throw new OmsTransitionError(
        "NOT_A_DELIVERY_ORDER",
        "Riders can only be assigned to Doorstep Delivery orders.",
        400,
      );
    }
    if (TERMINAL_ORDER_STATUSES.has(existing.status as OmsOrderStatus)) {
      throw new OmsTransitionError(
        "ORDER_ALREADY_TERMINAL",
        "Cannot assign a rider to a completed or closed order.",
        409,
      );
    }

    let resolvedRiderUserId = params.riderUserId ?? null;
    if (params.riderId) {
      const profile = await tx.riderProfile.findUnique({
        where: { id: params.riderId },
      });
      if (!profile || !profile.isActive) {
        throw new OmsTransitionError(
          "RIDER_NOT_AVAILABLE",
          "Selected rider profile is inactive or missing.",
          404,
        );
      }
      resolvedRiderUserId = profile.userId ?? resolvedRiderUserId;
    }

    await tx.orderAssignment.upsert({
      where: { orderId: existing.id },
      update: {
        riderId: params.riderId ?? null,
        riderUserId: resolvedRiderUserId,
        riderName: cleanName,
        riderPhone: cleanPhone,
        vehicleInfo: params.vehicleInfo?.trim() || "Tuta Dispatch Bike",
        assignedById: params.actor.actorId,
        assignedByName: params.actor.actorName,
        assignedAt: new Date(),
      },
      create: {
        orderId: existing.id,
        riderId: params.riderId ?? null,
        riderUserId: resolvedRiderUserId,
        riderName: cleanName,
        riderPhone: cleanPhone,
        vehicleInfo: params.vehicleInfo?.trim() || "Tuta Dispatch Bike",
        assignedById: params.actor.actorId,
        assignedByName: params.actor.actorName,
      },
    });

    const refreshed = await tx.grabAndGoOrder.update({
      where: { id: existing.id },
      data: {
        version: { increment: 1 },
        events: {
          create: {
            eventType: "RIDER_ASSIGNED",
            fromStatus: existing.status,
            toStatus: existing.status,
            actorType: params.actor.actorType,
            actorId: params.actor.actorId,
            actorName: params.actor.actorName,
            actorRole: params.actor.actorRole,
            reason: `Assigned rider ${cleanName} (${cleanPhone})`,
          },
        },
      },
      include: ORDER_FULL_INCLUDE,
    });

    return refreshed;
  });

  return serializeOmsOrder(saved);
}

export async function acknowledgeKitchenAlerts(params: {
  orderIds: string[];
  actor: OmsActor;
}): Promise<number> {
  await ensureOmsSchema();
  if (params.orderIds.length === 0) return 0;

  const result = await prisma.grabAndGoOrder.updateMany({
    where: {
      id: { in: params.orderIds },
      unreadAlert: true,
    },
    data: {
      unreadAlert: false,
      alertAcknowledgedAt: new Date(),
      alertAcknowledgedById: params.actor.actorId,
    },
  });

  return result.count;
}

export async function getOmsOrderById(orderId: string): Promise<OmsOrderDto | null> {
  await ensureOmsSchema();
  const row = await prisma.grabAndGoOrder.findUnique({
    where: { id: orderId },
    include: ORDER_FULL_INCLUDE,
  });
  return row ? serializeOmsOrder(row) : null;
}

export async function getOmsOrderByTrackingToken(
  trackingToken: string,
): Promise<OmsOrderDto | null> {
  await ensureOmsSchema();
  const row = await prisma.grabAndGoOrder.findUnique({
    where: { trackingToken },
    include: ORDER_FULL_INCLUDE,
  });
  return row ? serializeOmsOrder(row) : null;
}

export async function getCustomerOrders(customerId: string): Promise<OmsOrderDto[]> {
  await ensureOmsSchema();
  const rows = await prisma.grabAndGoOrder.findMany({
    where: { customerId },
    include: ORDER_FULL_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return rows.map(serializeOmsOrder);
}

export async function getKitchenDashboardOrders(filters?: {
  status?: string | null;
  source?: string | null;
  fulfillmentType?: string | null;
  riderUserId?: string | null;
  limit?: number;
}): Promise<{
  orders: OmsOrderDto[];
  unreadAlertCount: number;
  serverTime: string;
}> {
  await ensureOmsSchema();

  const where: Prisma.GrabAndGoOrderWhereInput = {};
  if (filters?.status && filters.status !== "ALL") {
    where.status = filters.status;
  } else {
    where.status = { in: [...KITCHEN_VISIBLE_STATUSES] };
  }
  if (filters?.source && filters.source !== "ALL") {
    where.source = filters.source;
  }
  if (filters?.fulfillmentType && filters.fulfillmentType !== "ALL") {
    where.fulfillmentType = filters.fulfillmentType;
  }
  if (filters?.riderUserId) {
    where.assignment = { riderUserId: filters.riderUserId };
  }

  const [rows, unreadAlertCount] = await Promise.all([
    prisma.grabAndGoOrder.findMany({
      where,
      include: ORDER_FULL_INCLUDE,
      orderBy: { createdAt: "desc" },
      take: filters?.limit ?? 120,
    }),
    prisma.grabAndGoOrder.count({
      where: {
        unreadAlert: true,
        status: { in: [ORDER_STATUS.PLACED, ORDER_STATUS.PAYMENT_REVIEW] },
      },
    }),
  ]);

  return {
    orders: rows.map(serializeOmsOrder),
    unreadAlertCount,
    serverTime: new Date().toISOString(),
  };
}

