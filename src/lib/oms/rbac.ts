import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { STAFF_ROLE, type OmsStaffRole } from "./constants";

export class OmsAuthError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number = 401) {
    super(message);
    this.name = "OmsAuthError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface AuthenticatedStaff {
  id: string;
  name: string;
  email: string;
  role: OmsStaffRole;
  modules: string[];
}

export type OmsPermission =
  | "VIEW_KITCHEN_DASHBOARD"
  | "ACCEPT_OR_REJECT_ORDER"
  | "PREPARE_AND_READY_ORDER"
  | "COMPLETE_PICKUP"
  | "VERIFY_PAYMENT"
  | "ASSIGN_RIDER"
  | "DISPATCH_DELIVERY"
  | "COMPLETE_DELIVERY"
  | "CANCEL_ORDER_OVERRIDE"
  | "ISSUE_REFUND"
  | "MANAGE_CATALOG_AND_ZONES"
  | "VIEW_ANALYTICS"
  | "CREATE_COUNTER_POS_ORDER"
  | "ACKNOWLEDGE_ALERT";

const ROLE_PERMISSION_MAP: Record<OmsStaffRole, ReadonlySet<OmsPermission>> = {
  [STAFF_ROLE.ADMIN]: new Set([
    "VIEW_KITCHEN_DASHBOARD",
    "ACCEPT_OR_REJECT_ORDER",
    "PREPARE_AND_READY_ORDER",
    "COMPLETE_PICKUP",
    "VERIFY_PAYMENT",
    "ASSIGN_RIDER",
    "DISPATCH_DELIVERY",
    "COMPLETE_DELIVERY",
    "CANCEL_ORDER_OVERRIDE",
    "ISSUE_REFUND",
    "MANAGE_CATALOG_AND_ZONES",
    "VIEW_ANALYTICS",
    "CREATE_COUNTER_POS_ORDER",
    "ACKNOWLEDGE_ALERT",
  ]),
  [STAFF_ROLE.MANAGER]: new Set([
    "VIEW_KITCHEN_DASHBOARD",
    "ACCEPT_OR_REJECT_ORDER",
    "PREPARE_AND_READY_ORDER",
    "COMPLETE_PICKUP",
    "VERIFY_PAYMENT",
    "ASSIGN_RIDER",
    "DISPATCH_DELIVERY",
    "COMPLETE_DELIVERY",
    "CANCEL_ORDER_OVERRIDE",
    "ISSUE_REFUND",
    "MANAGE_CATALOG_AND_ZONES",
    "VIEW_ANALYTICS",
    "CREATE_COUNTER_POS_ORDER",
    "ACKNOWLEDGE_ALERT",
  ]),
  [STAFF_ROLE.KITCHEN_STAFF]: new Set([
    "VIEW_KITCHEN_DASHBOARD",
    "ACCEPT_OR_REJECT_ORDER",
    "PREPARE_AND_READY_ORDER",
    "COMPLETE_PICKUP",
    "ACKNOWLEDGE_ALERT",
  ]),
  [STAFF_ROLE.DISPATCHER]: new Set([
    "VIEW_KITCHEN_DASHBOARD",
    "VERIFY_PAYMENT",
    "ASSIGN_RIDER",
    "DISPATCH_DELIVERY",
    "COMPLETE_DELIVERY",
    "COMPLETE_PICKUP",
    "ACKNOWLEDGE_ALERT",
  ]),
  [STAFF_ROLE.FRONT_DESK]: new Set([
    "VIEW_KITCHEN_DASHBOARD",
    "ACCEPT_OR_REJECT_ORDER",
    "PREPARE_AND_READY_ORDER",
    "VERIFY_PAYMENT",
    "COMPLETE_PICKUP",
    "CREATE_COUNTER_POS_ORDER",
    "ACKNOWLEDGE_ALERT",
  ]),
  [STAFF_ROLE.DELIVERY_RIDER]: new Set([
    "DISPATCH_DELIVERY",
    "COMPLETE_DELIVERY",
  ]),
};

export function hasOmsPermission(role: OmsStaffRole, permission: OmsPermission): boolean {
  return ROLE_PERMISSION_MAP[role]?.has(permission) ?? false;
}

export function canRoleViewGrabAndGoPage(role: string): boolean {
  const r = role as OmsStaffRole;
  return (
    hasOmsPermission(r, "VIEW_KITCHEN_DASHBOARD") ||
    hasOmsPermission(r, "COMPLETE_DELIVERY")
  );
}

/**
 * Verifies the live NextAuth session against the User table in PostgreSQL,
 * preventing deactivated or downgraded accounts from using stale JWT sessions.
 */
export async function requireAuthenticatedStaff(
  requiredPermission?: OmsPermission,
): Promise<AuthenticatedStaff> {
  const session = await auth();
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!session?.user || !userId) {
    throw new OmsAuthError("UNAUTHORIZED", "Staff authentication is required.", 401);
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      modules: true,
      isActive: true,
    },
  });

  if (!dbUser || !dbUser.isActive) {
    throw new OmsAuthError(
      "ACCOUNT_INACTIVE",
      "Your staff account is inactive or no longer exists.",
      403,
    );
  }

  const staffRole = dbUser.role as OmsStaffRole;
  if (requiredPermission && !hasOmsPermission(staffRole, requiredPermission)) {
    throw new OmsAuthError(
      "FORBIDDEN",
      `Role "${staffRole}" does not have permission for ${requiredPermission}.`,
      403,
    );
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    role: staffRole,
    modules: dbUser.modules ?? [],
  };
}

