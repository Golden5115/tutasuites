import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_ORDER_STATUSES,
  FULFILLMENT_TYPE,
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  STAFF_ROLE,
} from "../../src/lib/oms/constants";
import {
  computeNextStaffActions,
  determineInitialOrderState,
  isTerminalStatus,
  OmsTransitionError,
  validateStatusTransition,
} from "../../src/lib/oms/state-machine";

describe("OMS 12-Status Lifecycle & Role Transition Guards", () => {
  it("defines all 12 official OMS statuses and terminal classification", () => {
    assert.equal(ALL_ORDER_STATUSES.length, 12);
    assert.equal(isTerminalStatus(ORDER_STATUS.COMPLETED), true);
    assert.equal(isTerminalStatus(ORDER_STATUS.REJECTED), true);
    assert.equal(isTerminalStatus(ORDER_STATUS.CANCELLED), true);
    assert.equal(isTerminalStatus(ORDER_STATUS.REFUNDED), true);
    assert.equal(isTerminalStatus(ORDER_STATUS.PLACED), false);
    assert.equal(isTerminalStatus(ORDER_STATUS.PREPARING), false);
    assert.equal(isTerminalStatus(ORDER_STATUS.OUT_FOR_DELIVERY), false);
    assert.equal(isTerminalStatus(ORDER_STATUS.REFUND_PENDING), false);
  });

  it("assigns correct initial order & payment states by payment method", () => {
    assert.deepEqual(determineInitialOrderState("CASH"), {
      paymentMethod: PAYMENT_METHOD.CASH,
      status: ORDER_STATUS.PLACED,
      paymentStatus: PAYMENT_STATUS.UNPAID,
    });
    assert.deepEqual(determineInitialOrderState("POS"), {
      paymentMethod: PAYMENT_METHOD.POS,
      status: ORDER_STATUS.PLACED,
      paymentStatus: PAYMENT_STATUS.UNPAID,
    });
    assert.deepEqual(determineInitialOrderState("BANK_TRANSFER"), {
      paymentMethod: PAYMENT_METHOD.BANK_TRANSFER,
      status: ORDER_STATUS.PAYMENT_REVIEW,
      paymentStatus: PAYMENT_STATUS.PENDING_VERIFICATION,
    });
    assert.deepEqual(determineInitialOrderState("PAYSTACK"), {
      paymentMethod: PAYMENT_METHOD.PAYSTACK,
      status: ORDER_STATUS.PENDING_PAYMENT,
      paymentStatus: PAYMENT_STATUS.UNPAID,
    });
  });

  it("supports complete Express Counter Pickup workflow and blocks delivery dispatch", () => {
    const s1 = validateStatusTransition({
      currentStatus: ORDER_STATUS.PLACED,
      targetStatus: ORDER_STATUS.ACCEPTED,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.CASH,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      actorRole: STAFF_ROLE.KITCHEN_STAFF,
      hasAssignedRider: false,
    });
    assert.equal(s1.nextPaymentStatus, PAYMENT_STATUS.UNPAID);

    validateStatusTransition({
      currentStatus: ORDER_STATUS.ACCEPTED,
      targetStatus: ORDER_STATUS.PREPARING,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.CASH,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      actorRole: STAFF_ROLE.KITCHEN_STAFF,
      hasAssignedRider: false,
    });

    validateStatusTransition({
      currentStatus: ORDER_STATUS.PREPARING,
      targetStatus: ORDER_STATUS.READY,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.CASH,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      actorRole: STAFF_ROLE.KITCHEN_STAFF,
      hasAssignedRider: false,
    });

    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.READY,
          targetStatus: ORDER_STATUS.OUT_FOR_DELIVERY,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.CASH,
          paymentStatus: PAYMENT_STATUS.UNPAID,
          actorRole: STAFF_ROLE.DISPATCHER,
          hasAssignedRider: true,
        }),
      (err: unknown) => err instanceof OmsTransitionError && err.code === "PICKUP_CANNOT_DISPATCH",
    );

    const completed = validateStatusTransition({
      currentStatus: ORDER_STATUS.READY,
      targetStatus: ORDER_STATUS.COMPLETED,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.CASH,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      actorRole: STAFF_ROLE.FRONT_DESK,
      hasAssignedRider: false,
    });
    assert.equal(completed.nextPaymentStatus, PAYMENT_STATUS.PAID);
  });

  it("enforces rider assignment and dispatch step on Doorstep Delivery workflow", () => {
    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.READY,
          targetStatus: ORDER_STATUS.OUT_FOR_DELIVERY,
          fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
          paymentMethod: PAYMENT_METHOD.PAYSTACK,
          paymentStatus: PAYMENT_STATUS.PAID,
          actorRole: STAFF_ROLE.DISPATCHER,
          hasAssignedRider: false,
        }),
      (err: unknown) =>
        err instanceof OmsTransitionError && err.code === "RIDER_REQUIRED_FOR_DISPATCH",
    );

    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.READY,
          targetStatus: ORDER_STATUS.COMPLETED,
          fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
          paymentMethod: PAYMENT_METHOD.PAYSTACK,
          paymentStatus: PAYMENT_STATUS.PAID,
          actorRole: STAFF_ROLE.DISPATCHER,
          hasAssignedRider: true,
        }),
      (err: unknown) =>
        err instanceof OmsTransitionError && err.code === "DELIVERY_MUST_DISPATCH_FIRST",
    );

    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.READY,
          targetStatus: ORDER_STATUS.OUT_FOR_DELIVERY,
          fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
          paymentMethod: PAYMENT_METHOD.PAYSTACK,
          paymentStatus: PAYMENT_STATUS.PAID,
          actorRole: STAFF_ROLE.DELIVERY_RIDER,
          actorUserId: "rider_B",
          assignedRiderUserId: "rider_A",
          hasAssignedRider: true,
        }),
      (err: unknown) => err instanceof OmsTransitionError && err.code === "RIDER_NOT_ASSIGNED",
    );

    validateStatusTransition({
      currentStatus: ORDER_STATUS.READY,
      targetStatus: ORDER_STATUS.OUT_FOR_DELIVERY,
      fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
      paymentMethod: PAYMENT_METHOD.PAYSTACK,
      paymentStatus: PAYMENT_STATUS.PAID,
      actorRole: STAFF_ROLE.DELIVERY_RIDER,
      actorUserId: "rider_A",
      assignedRiderUserId: "rider_A",
      hasAssignedRider: true,
    });

    const delivered = validateStatusTransition({
      currentStatus: ORDER_STATUS.OUT_FOR_DELIVERY,
      targetStatus: ORDER_STATUS.COMPLETED,
      fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
      paymentMethod: PAYMENT_METHOD.CASH,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      actorRole: STAFF_ROLE.DELIVERY_RIDER,
      actorUserId: "rider_A",
      assignedRiderUserId: "rider_A",
      hasAssignedRider: true,
    });
    assert.equal(delivered.nextPaymentStatus, PAYMENT_STATUS.PAID);
  });

  it("blocks kitchen from accepting unverified transfers and enforces customer cancel windows", () => {
    // Transfer in PAYMENT_REVIEW cannot jump directly to ACCEPTED
    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.PAYMENT_REVIEW,
          targetStatus: ORDER_STATUS.ACCEPTED,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.BANK_TRANSFER,
          paymentStatus: PAYMENT_STATUS.PENDING_VERIFICATION,
          actorRole: STAFF_ROLE.KITCHEN_STAFF,
          hasAssignedRider: false,
        }),
      (err: unknown) =>
        err instanceof OmsTransitionError && err.code === "INVALID_STATUS_TRANSITION",
    );

    // Front desk can verify bank transfer -> PLACED (sets PAID)
    const verified = validateStatusTransition({
      currentStatus: ORDER_STATUS.PAYMENT_REVIEW,
      targetStatus: ORDER_STATUS.PLACED,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.BANK_TRANSFER,
      paymentStatus: PAYMENT_STATUS.PENDING_VERIFICATION,
      actorRole: STAFF_ROLE.FRONT_DESK,
      hasAssignedRider: false,
    });
    assert.equal(verified.nextPaymentStatus, PAYMENT_STATUS.PAID);

    // Customer CAN cancel PLACED, PAYMENT_REVIEW, PENDING_PAYMENT
    for (const s of [
      ORDER_STATUS.PENDING_PAYMENT,
      ORDER_STATUS.PAYMENT_REVIEW,
      ORDER_STATUS.PLACED,
    ]) {
      validateStatusTransition({
        currentStatus: s,
        targetStatus: ORDER_STATUS.CANCELLED,
        fulfillmentType: FULFILLMENT_TYPE.PICKUP,
        paymentMethod: PAYMENT_METHOD.CASH,
        paymentStatus: PAYMENT_STATUS.UNPAID,
        actorRole: "CUSTOMER",
        hasAssignedRider: false,
      });
    }

    // Customer CANNOT cancel once ACCEPTED / PREPARING / READY / OUT_FOR_DELIVERY
    for (const s of [
      ORDER_STATUS.ACCEPTED,
      ORDER_STATUS.PREPARING,
      ORDER_STATUS.READY,
      ORDER_STATUS.OUT_FOR_DELIVERY,
    ]) {
      assert.throws(
        () =>
          validateStatusTransition({
            currentStatus: s,
            targetStatus: ORDER_STATUS.CANCELLED,
            fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
            paymentMethod: PAYMENT_METHOD.CASH,
            paymentStatus: PAYMENT_STATUS.UNPAID,
            actorRole: "CUSTOMER",
            hasAssignedRider: true,
          }),
        (err: unknown) =>
          err instanceof OmsTransitionError && err.code === "CUSTOMER_CANCEL_NOT_ALLOWED",
      );
    }
  });

  it("enforces mandatory exception reasons, manager override cancellations, and refund permissions", () => {
    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.PLACED,
          targetStatus: ORDER_STATUS.REJECTED,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.CASH,
          paymentStatus: PAYMENT_STATUS.UNPAID,
          actorRole: STAFF_ROLE.KITCHEN_STAFF,
          reason: "",
          hasAssignedRider: false,
        }),
      (err: unknown) => err instanceof OmsTransitionError && err.code === "REASON_REQUIRED",
    );

    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.PREPARING,
          targetStatus: ORDER_STATUS.CANCELLED,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.CASH,
          paymentStatus: PAYMENT_STATUS.UNPAID,
          actorRole: STAFF_ROLE.FRONT_DESK,
          reason: "Customer walked away",
          hasAssignedRider: false,
        }),
      (err: unknown) =>
        err instanceof OmsTransitionError && err.code === "FORBIDDEN_ROLE_TRANSITION",
    );

    // Manager override cancellation succeeds in PREPARING
    validateStatusTransition({
      currentStatus: ORDER_STATUS.PREPARING,
      targetStatus: ORDER_STATUS.CANCELLED,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.PAYSTACK,
      paymentStatus: PAYMENT_STATUS.PAID,
      actorRole: STAFF_ROLE.MANAGER,
      reason: "Kitchen equipment power issue",
      hasAssignedRider: false,
    });

    // Refund initiation requires PAID paymentStatus and Admin/Manager role
    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.CANCELLED,
          targetStatus: ORDER_STATUS.REFUND_PENDING,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.CASH,
          paymentStatus: PAYMENT_STATUS.UNPAID,
          actorRole: STAFF_ROLE.ADMIN,
          hasAssignedRider: false,
        }),
      (err: unknown) =>
        err instanceof OmsTransitionError && err.code === "REFUND_REQUIRES_PAID_ORDER",
    );

    const refPend = validateStatusTransition({
      currentStatus: ORDER_STATUS.CANCELLED,
      targetStatus: ORDER_STATUS.REFUND_PENDING,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.PAYSTACK,
      paymentStatus: PAYMENT_STATUS.PAID,
      actorRole: STAFF_ROLE.ADMIN,
      hasAssignedRider: false,
    });
    assert.equal(refPend.nextPaymentStatus, PAYMENT_STATUS.REFUND_PENDING);

    const refDone = validateStatusTransition({
      currentStatus: ORDER_STATUS.REFUND_PENDING,
      targetStatus: ORDER_STATUS.REFUNDED,
      fulfillmentType: FULFILLMENT_TYPE.PICKUP,
      paymentMethod: PAYMENT_METHOD.PAYSTACK,
      paymentStatus: PAYMENT_STATUS.REFUND_PENDING,
      actorRole: STAFF_ROLE.MANAGER,
      reason: "Paystack refund reference RF_1024",
      hasAssignedRider: false,
    });
    assert.equal(refDone.nextPaymentStatus, PAYMENT_STATUS.REFUNDED);
  });

  it("computes exact available dashboard buttons per role and order context", () => {
    const kitchenPlaced = computeNextStaffActions(
      ORDER_STATUS.PLACED,
      FULFILLMENT_TYPE.DELIVERY,
      STAFF_ROLE.KITCHEN_STAFF,
      PAYMENT_STATUS.PAID,
      false,
    );
    assert.deepEqual(kitchenPlaced, [ORDER_STATUS.ACCEPTED, ORDER_STATUS.REJECTED]);

    const dispatchReadyNoRider = computeNextStaffActions(
      ORDER_STATUS.READY,
      FULFILLMENT_TYPE.DELIVERY,
      STAFF_ROLE.DISPATCHER,
      PAYMENT_STATUS.PAID,
      false,
    );
    assert.equal(dispatchReadyNoRider.includes(ORDER_STATUS.OUT_FOR_DELIVERY), false);

    const dispatchReadyWithRider = computeNextStaffActions(
      ORDER_STATUS.READY,
      FULFILLMENT_TYPE.DELIVERY,
      STAFF_ROLE.DISPATCHER,
      PAYMENT_STATUS.PAID,
      true,
    );
    assert.equal(dispatchReadyWithRider.includes(ORDER_STATUS.OUT_FOR_DELIVERY), true);
    assert.equal(dispatchReadyWithRider.includes(ORDER_STATUS.COMPLETED), false);
  });

  it("blocks noop, terminal regressions, and supports Paystack webhook confirmation", () => {
    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.PLACED,
          targetStatus: ORDER_STATUS.PLACED,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.CASH,
          paymentStatus: PAYMENT_STATUS.UNPAID,
          actorRole: STAFF_ROLE.ADMIN,
          hasAssignedRider: false,
        }),
      (err: unknown) => err instanceof OmsTransitionError && err.code === "NOOP_TRANSITION",
    );

    assert.throws(
      () =>
        validateStatusTransition({
          currentStatus: ORDER_STATUS.COMPLETED,
          targetStatus: ORDER_STATUS.PREPARING,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          paymentMethod: PAYMENT_METHOD.CASH,
          paymentStatus: PAYMENT_STATUS.PAID,
          actorRole: STAFF_ROLE.ADMIN,
          hasAssignedRider: false,
        }),
      (err: unknown) =>
        err instanceof OmsTransitionError && err.code === "INVALID_STATUS_TRANSITION",
    );

    const webhookPaid = validateStatusTransition({
      currentStatus: ORDER_STATUS.PENDING_PAYMENT,
      targetStatus: ORDER_STATUS.PLACED,
      fulfillmentType: FULFILLMENT_TYPE.DELIVERY,
      paymentMethod: PAYMENT_METHOD.PAYSTACK,
      paymentStatus: PAYMENT_STATUS.UNPAID,
      actorRole: "WEBHOOK",
      hasAssignedRider: false,
    });
    assert.equal(webhookPaid.nextPaymentStatus, PAYMENT_STATUS.PAID);
  });
});
