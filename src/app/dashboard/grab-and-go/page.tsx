import { redirect } from "next/navigation"
import {
  getGrabAndGoCatalog,
  getGrabAndGoOrders,
  getGrabAndGoAnalytics,
} from "@/app/actions/grab-and-go-actions"
import { STAFF_ROLE } from "@/lib/oms/constants"
import {
  canRoleViewGrabAndGoPage,
  hasOmsPermission,
  OmsAuthError,
  requireAuthenticatedStaff,
} from "@/lib/oms/rbac"
import { ensureOmsCatalogAndZones } from "@/lib/oms/schema-guard"
import { getKitchenDashboardOrders } from "@/lib/oms/service"
import { prisma } from "@/lib/prisma"
import { GrabAndGoClient } from "./grab-and-go-client"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Tuta Grab & Go — Express Counter POS & Kitchen OMS",
  description:
    "Dedicated fast-casual counter terminal, real-time kitchen queue, delivery dispatch, and sales analytics for Tuta Grab and Go.",
}

export default async function GrabAndGoPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  let staff
  try {
    staff = await requireAuthenticatedStaff()
  } catch (err) {
    if (err instanceof OmsAuthError && err.statusCode === 401) {
      redirect("/login")
    }
    redirect("/dashboard")
  }

  const hasModuleAccess =
    staff.modules.includes("GRAB_AND_GO") ||
    staff.modules.includes("RESTAURANT") ||
    staff.modules.includes("POS")

  if (!canRoleViewGrabAndGoPage(staff.role) && !hasModuleAccess) {
    redirect("/dashboard")
  }

  await ensureOmsCatalogAndZones()

  const isRiderOnly =
    staff.role === STAFF_ROLE.DELIVERY_RIDER &&
    !hasOmsPermission(staff.role, "VIEW_KITCHEN_DASHBOARD")

  const [catalog, initialOrders, initialAnalytics, kitchenSnapshot, riders] =
    await Promise.all([
      getGrabAndGoCatalog(),
      getGrabAndGoOrders({ dateFilter: "today" }),
      getGrabAndGoAnalytics("today"),
      getKitchenDashboardOrders({
        riderUserId: isRiderOnly ? staff.id : null,
      }),
      prisma.riderProfile.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
      }),
    ])

  const resolvedParams = await searchParams
  const canCreateCounter = hasOmsPermission(staff.role, "CREATE_COUNTER_POS_ORDER")
  const initialTab: "counter" | "kitchen" | "history" =
    resolvedParams?.tab === "history"
      ? "history"
      : resolvedParams?.tab === "kitchen"
        ? "kitchen"
        : resolvedParams?.tab === "counter"
          ? canCreateCounter
            ? "counter"
            : "kitchen"
          : canCreateCounter
            ? "counter"
            : "kitchen"

  const permissions = {
    canAcceptOrReject: hasOmsPermission(staff.role, "ACCEPT_OR_REJECT_ORDER"),
    canPrepare: hasOmsPermission(staff.role, "PREPARE_AND_READY_ORDER"),
    canCompletePickup: hasOmsPermission(staff.role, "COMPLETE_PICKUP"),
    canVerifyPayment: hasOmsPermission(staff.role, "VERIFY_PAYMENT"),
    canAssignRider: hasOmsPermission(staff.role, "ASSIGN_RIDER"),
    canDispatch: hasOmsPermission(staff.role, "DISPATCH_DELIVERY"),
    canCompleteDelivery: hasOmsPermission(staff.role, "COMPLETE_DELIVERY"),
    canCancelOverride: hasOmsPermission(staff.role, "CANCEL_ORDER_OVERRIDE"),
    canRefund: hasOmsPermission(staff.role, "ISSUE_REFUND"),
    canViewAnalytics: hasOmsPermission(staff.role, "VIEW_ANALYTICS"),
    canCreateCounterOrder: canCreateCounter,
  }

  return (
    <div className="animate-in fade-in duration-500">
      <GrabAndGoClient
        initialCatalog={catalog}
        initialOrders={initialOrders}
        initialAnalytics={initialAnalytics}
        initialOmsOrders={kitchenSnapshot.orders}
        initialUnreadAlertCount={kitchenSnapshot.unreadAlertCount}
        initialRiders={riders}
        staffRole={staff.role}
        staffPermissions={permissions}
        currentUserId={staff.id}
        currentUserName={staff.name}
        isAdmin={staff.role === "ADMIN" || staff.role === "MANAGER"}
        initialActiveView={initialTab}
      />
    </div>
  )
}
