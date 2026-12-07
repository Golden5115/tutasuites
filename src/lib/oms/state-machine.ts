import {
  FULFILLMENT_TYPE,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  STAFF_ROLE,
  TERMINAL_ORDER_STATUSES,
  type OmsActorRole,
  type OmsFulfillmentType,
  type OmsOrderStatus,
  type OmsPaymentMethod,
  type OmsPaymentStatus,
} from "./constants";

export class OmsTransitionError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number = 409) {
    super(message);
    this.name = "OmsTransitionError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface TransitionContext {
  currentStatus: OmsOrderStatus;
  targetStatus: OmsOrderStatus;
  fulfillmentType: OmsFulfillmentType;
  paymentMethod: string;
  paymentStatus: string;
  actorRole: OmsActorRole;
  actorUserId?: string | null;
  reason?: string | null;
  hasAssignedRider: boolean;
  assignedRiderUserId?: string | null;
}

const VALID_NEXT_STATUSES: Record<OmsOrderStatus, readonly OmsOrderStatus[]> = {
  [ORDER_STATUS.PENDING_PAYMENT]: [
    ORDER_STATUS.PAYMENT_REVIEW,
    ORDER_STATUS.PLACED,
    ORDER_STATUS.CANCELLED,
    ORDER_STATUS.REJECTED,
  ],
  [ORDER_STATUS.PAYMENT_REVIEW]: [
    ORDER_STATUS.PLACED,
    ORDER_STATUS.CANCELLED,
    ORDER_STATUS.REJECTED,
  ],
  [ORDER_STATUS.PLACED]: [
    ORDER_STATUS.ACCEPTED,
    ORDER_STATUS.REJECTED,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.ACCEPTED]: [
    ORDER_STATUS.PREPARING,
    ORDER_STATUS.REJECTED,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.PREPARING]: [
    ORDER_STATUS.READY,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.READY]: [
    ORDER_STATUS.OUT_FOR_DELIVERY,
    ORDER_STATUS.COMPLETED,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.OUT_FOR_DELIVERY]: [
    ORDER_STATUS.COMPLETED,
    ORDER_STATUS.CANCELLED,
  ],
  [ORDER_STATUS.COMPLETED]: [
    ORDER_STATUS.REFUND_PENDING,
  ],
  [ORDER_STATUS.REJECTED]: [
    ORDER_STATUS.REFUND_PENDING,
  ],
  [ORDER_STATUS.CANCELLED]: [
    ORDER_STATUS.REFUND_PENDING,
  ],
  [ORDER_STATUS.REFUND_PENDING]: [
    ORDER_STATUS.REFUNDED,
  ],
  [ORDER_STATUS.REFUNDED]: [],
};

export function isTerminalStatus(status: string): boolean {
  return TERMINAL_ORDER_STATUSES.has(status as OmsOrderStatus);
}

export function determineInitialOrderState(paymentMethodRaw: string): {
  paymentMethod: OmsPaymentMethod;
  status: OmsOrderStatus;
  paymentStatus: OmsPaymentStatus;
} {
  const normalized = (paymentMethodRaw || "CASH").trim().toUpperCase();
  const method: OmsPaymentMethod =
    normalized === "BANK_TRANSFER" || normalized === "TRANSFER"
      ? PAYMENT_METHOD.BANK_TRANSFER
      : normalized === "PAYSTACK"
        ? PAYMENT_METHOD.PAYSTACK
        : normalized === "POS"
          ? PAYMENT_METHOD.POS
          : normalized === "CARD"
            ? PAYMENT_METHOD.CARD
            : normalized === "ROOM_CHARGE"
              ? PAYMENT_METHOD.ROOM_CHARGE
              : PAYMENT_METHOD.CASH;

  if (method === PAYMENT_METHOD.BANK_TRANSFER) {
    return {
      paymentMethod: method,
      status: ORDER_STATUS.PAYMENT_REVIEW,
      paymentStatus: PAYMENT_STATUS.PENDING_VERIFICATION,
    };
  }

  if (method === PAYMENT_METHOD.PAYSTACK || method === PAYMENT_METHOD.CARD) {
    return {
      paymentMethod: method,
      status: ORDER_STATUS.PENDING_PAYMENT,
      paymentStatus: PAYMENT_STATUS.UNPAID,
    };
  }

  // CASH (Pay at Counter / Pay on Delivery) or POS on collection/delivery
  return {
    paymentMethod: method,
    status: ORDER_STATUS.PLACED,
    paymentStatus: PAYMENT_STATUS.UNPAID,
  };
}

const KITCHEN_AND_LEADERSHIP_ROLES: ReadonlySet<OmsActorRole> = new Set([
  STAFF_ROLE.ADMIN,
  STAFF_ROLE.MANAGER,
  STAFF_ROLE.KITCHEN_STAFF,
  STAFF_ROLE.FRONT_DESK,
]);

const LEADERSHIP_ROLES: ReadonlySet<OmsActorRole> = new Set([
  STAFF_ROLE.ADMIN,
  STAFF_ROLE.MANAGER,
]);

export function validateStatusTransition(ctx: TransitionContext): {
  nextPaymentStatus: string;
} {
  const {
    currentStatus,
    targetStatus,
    fulfillmentType,
    paymentStatus,
    actorRole,
    actorUserId,
    reason,
    hasAssignedRider,
    assignedRiderUserId,
  } = ctx;

  if (currentStatus === targetStatus) {
    throw new OmsTransitionError(
      "NOOP_TRANSITION",
      `Order is already in status "${currentStatus}".`,
      409,
    );
  }

  const allowedTargets = VALID_NEXT_STATUSES[currentStatus] ?? [];
  if (!allowedTargets.includes(targetStatus)) {
    throw new OmsTransitionError(
      "INVALID_STATUS_TRANSITION",
      `Cannot transition order from "${currentStatus}" to "${targetStatus}".`,
      409,
    );
  }

  // Fulfillment-specific constraints
  if (
    fulfillmentType === FULFILLMENT_TYPE.PICKUP &&
    targetStatus === ORDER_STATUS.OUT_FOR_DELIVERY
  ) {
    throw new OmsTransitionError(
      "PICKUP_CANNOT_DISPATCH",
      "Express Counter Pickup orders cannot transition to OUT_FOR_DELIVERY.",
      400,
    );
  }

  if (
    fulfillmentType === FULFILLMENT_TYPE.DELIVERY &&
    currentStatus === ORDER_STATUS.READY &&
    targetStatus === ORDER_STATUS.COMPLETED &&
    !LEADERSHIP_ROLES.has(actorRole)
  ) {
    throw new OmsTransitionError(
      "DELIVERY_MUST_DISPATCH_FIRST",
      "Delivery orders must enter OUT_FOR_DELIVERY before completion.",
      409,
    );
  }

  // Rider requirement when leaving kitchen for doorstep delivery
  if (targetStatus === ORDER_STATUS.OUT_FOR_DELIVERY && !hasAssignedRider) {
    throw new OmsTransitionError(
      "RIDER_REQUIRED_FOR_DISPATCH",
      "A delivery rider must be assigned before marking an order OUT_FOR_DELIVERY.",
      409,
    );
  }

  // Role-based transition permissions
  if (actorRole === "CUSTOMER") {
    const customerCancelable = new Set<OmsOrderStatus>([
      ORDER_STATUS.PENDING_PAYMENT,
      ORDER_STATUS.PAYMENT_REVIEW,
      ORDER_STATUS.PLACED,
    ]);
    if (
      targetStatus !== ORDER_STATUS.CANCELLED ||
      !customerCancelable.has(currentStatus)
    ) {
      throw new OmsTransitionError(
        "CUSTOMER_CANCEL_NOT_ALLOWED",
        currentStatus === ORDER_STATUS.ACCEPTED ||
          currentStatus === ORDER_STATUS.PREPARING ||
          currentStatus === ORDER_STATUS.READY ||
          currentStatus === ORDER_STATUS.OUT_FOR_DELIVERY
          ? "Order has already entered preparation or fulfillment and can no longer be cancelled by the customer. Please contact support."
          : "You are not authorized to perform this order status transition.",
        403,
      );
    }
  } else if (actorRole === STAFF_ROLE.DELIVERY_RIDER) {
    const riderAllowed =
      (currentStatus === ORDER_STATUS.READY &&
        targetStatus === ORDER_STATUS.OUT_FOR_DELIVERY) ||
      (currentStatus === ORDER_STATUS.OUT_FOR_DELIVERY &&
        targetStatus === ORDER_STATUS.COMPLETED);

    if (!riderAllowed) {
      throw new OmsTransitionError(
        "FORBIDDEN_ROLE_TRANSITION",
        "Delivery riders can only advance assigned orders to OUT_FOR_DELIVERY and COMPLETED.",
        403,
      );
    }
    if (assignedRiderUserId && actorUserId && assignedRiderUserId !== actorUserId) {
      throw new OmsTransitionError(
        "RIDER_NOT_ASSIGNED",
        "You can only update orders assigned to you.",
        403,
      );
    }
  } else if (actorRole === STAFF_ROLE.KITCHEN_STAFF) {
    const kitchenAllowed =
      (currentStatus === ORDER_STATUS.PLACED &&
        (targetStatus === ORDER_STATUS.ACCEPTED || targetStatus === ORDER_STATUS.REJECTED)) ||
      (currentStatus === ORDER_STATUS.ACCEPTED &&
        (targetStatus === ORDER_STATUS.PREPARING || targetStatus === ORDER_STATUS.REJECTED)) ||
      (currentStatus === ORDER_STATUS.PREPARING && targetStatus === ORDER_STATUS.READY) ||
      (fulfillmentType === FULFILLMENT_TYPE.PICKUP &&
        currentStatus === ORDER_STATUS.READY &&
        targetStatus === ORDER_STATUS.COMPLETED);

    if (!kitchenAllowed) {
      throw new OmsTransitionError(
        "FORBIDDEN_ROLE_TRANSITION",
        `Kitchen staff cannot transition order from ${currentStatus} to ${targetStatus}.`,
        403,
      );
    }
  } else if (actorRole === STAFF_ROLE.DISPATCHER) {
    const dispatcherAllowed =
      targetStatus === ORDER_STATUS.PLACED ||
      targetStatus === ORDER_STATUS.OUT_FOR_DELIVERY ||
      (currentStatus === ORDER_STATUS.OUT_FOR_DELIVERY &&
        targetStatus === ORDER_STATUS.COMPLETED) ||
      (fulfillmentType === FULFILLMENT_TYPE.PICKUP &&
        currentStatus === ORDER_STATUS.READY &&
        targetStatus === ORDER_STATUS.COMPLETED) ||
      (targetStatus === ORDER_STATUS.CANCELLED &&
        (currentStatus === ORDER_STATUS.PLACED ||
          currentStatus === ORDER_STATUS.ACCEPTED ||
          currentStatus === ORDER_STATUS.READY));

    if (!dispatcherAllowed) {
      throw new OmsTransitionError(
        "FORBIDDEN_ROLE_TRANSITION",
        `Dispatcher cannot transition order from ${currentStatus} to ${targetStatus}.`,
        403,
      );
    }
  } else if (actorRole === STAFF_ROLE.FRONT_DESK) {
    const frontDeskAllowed =
      targetStatus === ORDER_STATUS.PLACED ||
      targetStatus === ORDER_STATUS.ACCEPTED ||
      targetStatus === ORDER_STATUS.PREPARING ||
      targetStatus === ORDER_STATUS.READY ||
      (fulfillmentType === FULFILLMENT_TYPE.PICKUP &&
        targetStatus === ORDER_STATUS.COMPLETED) ||
      (targetStatus === ORDER_STATUS.CANCELLED &&
        currentStatus === ORDER_STATUS.PLACED) ||
      targetStatus === ORDER_STATUS.REJECTED;

    if (!frontDeskAllowed) {
      throw new OmsTransitionError(
        "FORBIDDEN_ROLE_TRANSITION",
        `Front desk cannot transition order from ${currentStatus} to ${targetStatus}.`,
        403,
      );
    }
  } else if (
    actorRole !== STAFF_ROLE.ADMIN &&
    actorRole !== STAFF_ROLE.MANAGER &&
    actorRole !== "SYSTEM" &&
    actorRole !== "WEBHOOK"
  ) {
    throw new OmsTransitionError(
      "FORBIDDEN_ROLE_TRANSITION",
      `Role ${actorRole} is not permitted to transition order status.`,
      403,
    );
  }

  // Kitchen override cancellation rule: PREPARING -> CANCELLED only for Manager/Admin
  if (
    (currentStatus === ORDER_STATUS.PREPARING ||
      currentStatus === ORDER_STATUS.READY ||
      currentStatus === ORDER_STATUS.OUT_FOR_DELIVERY) &&
    targetStatus === ORDER_STATUS.CANCELLED &&
    !LEADERSHIP_ROLES.has(actorRole)
  ) {
    throw new OmsTransitionError(
      "MANAGER_OVERRIDE_REQUIRED",
      "Cancelling an order already in preparation or dispatch requires a Manager or Admin.",
      403,
    );
  }

  // Refund flow requires leadership or webhook/system
  if (
    (targetStatus === ORDER_STATUS.REFUND_PENDING ||
      targetStatus === ORDER_STATUS.REFUNDED) &&
    !LEADERSHIP_ROLES.has(actorRole) &&
    actorRole !== "SYSTEM" &&
    actorRole !== "WEBHOOK"
  ) {
    throw new OmsTransitionError(
      "FORBIDDEN_ROLE_TRANSITION",
      "Only Managers or Admins can initiate or complete refunds.",
      403,
    );
  }

  // Mandatory reason for exceptions
  const trimmedReason = (reason ?? "").trim();
  if (
    (targetStatus === ORDER_STATUS.REJECTED ||
      (targetStatus === ORDER_STATUS.CANCELLED && actorRole !== "CUSTOMER") ||
      targetStatus === ORDER_STATUS.REFUNDED) &&
    trimmedReason.length < 3
  ) {
    throw new OmsTransitionError(
      "REASON_REQUIRED",
      `A reason (minimum 3 characters) is required when setting status to ${targetStatus}.`,
      400,
    );
  }

  // Payment status side effects
  let nextPaymentStatus = paymentStatus;
  if (
    (currentStatus === ORDER_STATUS.PENDING_PAYMENT ||
      currentStatus === ORDER_STATUS.PAYMENT_REVIEW) &&
    targetStatus === ORDER_STATUS.PLACED
  ) {
    if (
      !KITCHEN_AND_LEADERSHIP_ROLES.has(actorRole) &&
      actorRole !== STAFF_ROLE.DISPATCHER &&
      actorRole !== "WEBHOOK" &&
      actorRole !== "SYSTEM"
    ) {
      throw new OmsTransitionError(
        "PAYMENT_VERIFICATION_FORBIDDEN",
        "Only authorized staff or payment webhooks can confirm pending payments.",
        403,
      );
    }
    nextPaymentStatus = PAYMENT_STATUS.PAID;
  } else if (targetStatus === ORDER_STATUS.COMPLETED && paymentStatus === PAYMENT_STATUS.UNPAID) {
    // Cash/POS payment collected upon handover/delivery
    nextPaymentStatus = PAYMENT_STATUS.PAID;
  } else if (targetStatus === ORDER_STATUS.REFUND_PENDING) {
    if (paymentStatus !== PAYMENT_STATUS.PAID && paymentStatus !== PAYMENT_STATUS.REFUND_PENDING) {
      throw new OmsTransitionError(
        "REFUND_REQUIRES_PAID_ORDER",
        "Cannot mark order as REFUND_PENDING because payment was not completed.",
        409,
      );
    }
    nextPaymentStatus = PAYMENT_STATUS.REFUND_PENDING;
  } else if (targetStatus === ORDER_STATUS.REFUNDED) {
    nextPaymentStatus = PAYMENT_STATUS.REFUNDED;
  }

  return { nextPaymentStatus };
}

export function computeNextStaffActions(
  status: string,
  fulfillmentType: string,
  actorRole: OmsActorRole,
  paymentStatus: string = PAYMENT_STATUS.PAID,
  hasAssignedRider: boolean = true,
): OmsOrderStatus[] {
  const s = status as OmsOrderStatus;
  const f = (fulfillmentType === "DELIVERY" ? "DELIVERY" : "PICKUP") as OmsFulfillmentType;
  const candidates = VALID_NEXT_STATUSES[s] ?? [];
  return candidates.filter((target) => {
    try {
      validateStatusTransition({
        currentStatus: s,
        targetStatus: target,
        fulfillmentType: f,
        paymentMethod: "CASH",
        paymentStatus,
        actorRole,
        reason: "Staff action check",
        hasAssignedRider,
      });
      return true;
    } catch {
      return false;
    }
  });
}
