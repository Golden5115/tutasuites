"use client"

import { useMemo, useState } from "react"
import {
  BellRing,
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Eye,
  Flame,
  Loader2,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  UserPlus,
  X,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { OmsOrderDto } from "@/lib/oms/service"
import type { OmsStaffRole } from "@/lib/oms/constants"

export interface OmsRiderDto {
  id: string
  userId: string | null
  name: string
  phone: string
  vehicleType: string
  plateNumber: string | null
  isActive: boolean
  isAvailable: boolean
  currentZone: string | null
}

export interface StaffPermissionFlags {
  canAcceptOrReject: boolean
  canPrepare: boolean
  canCompletePickup: boolean
  canVerifyPayment: boolean
  canAssignRider: boolean
  canDispatch: boolean
  canCompleteDelivery: boolean
  canCancelOverride: boolean
  canRefund: boolean
  canViewAnalytics: boolean
  canCreateCounterOrder: boolean
}

interface OmsKitchenBoardProps {
  orders: OmsOrderDto[]
  riders: OmsRiderDto[]
  staffRole: OmsStaffRole
  permissions: StaffPermissionFlags
  unreadAlertCount: number
  isRefreshing: boolean
  sseConnected: boolean
  onRefresh: () => Promise<void>
  onAcknowledgeAlerts: (orderIds: string[]) => Promise<void>
  onOrderMutated: (updatedOrder: OmsOrderDto) => void
  onRiderCreated: (rider: OmsRiderDto) => void
}

type QueueSectionId =
  | "ALL_ACTIVE"
  | "NEW_ORDERS"
  | "ACCEPTED"
  | "PREPARING"
  | "READY_PICKUP"
  | "READY_DISPATCH"
  | "OUT_FOR_DELIVERY"
  | "COMPLETED"
  | "EXCEPTIONS"

const STATUS_BADGE_MAP: Record<string, string> = {
  PENDING_PAYMENT: "bg-amber-500/15 text-amber-300 border-amber-500/40",
  PAYMENT_REVIEW: "bg-yellow-500/20 text-yellow-200 border-yellow-400/50",
  PLACED: "bg-emerald-500/20 text-emerald-200 border-emerald-400/50",
  ACCEPTED: "bg-sky-500/20 text-sky-200 border-sky-400/50",
  PREPARING: "bg-orange-500/20 text-orange-200 border-orange-400/50",
  READY: "bg-violet-500/20 text-violet-200 border-violet-400/50",
  OUT_FOR_DELIVERY: "bg-cyan-500/20 text-cyan-200 border-cyan-400/50",
  COMPLETED: "bg-emerald-600/20 text-emerald-300 border-emerald-500/40",
  REJECTED: "bg-rose-500/20 text-rose-200 border-rose-500/40",
  CANCELLED: "bg-zinc-500/20 text-zinc-300 border-zinc-500/40",
  REFUND_PENDING: "bg-amber-600/20 text-amber-200 border-amber-500/40",
  REFUNDED: "bg-teal-600/20 text-teal-200 border-teal-500/40",
}

function formatLagosTimeShort(iso: string | null | undefined): string {
  if (!iso) return "—"
  try {
    return new Intl.DateTimeFormat("en-NG", {
      timeZone: "Africa/Lagos",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso))
  } catch {
    return "—"
  }
}

function formatElapsedMinutes(createdIso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(createdIso).getTime())
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ${mins % 60}m ago`
}

export function OmsKitchenBoard({
  orders,
  riders,
  staffRole,
  permissions,
  unreadAlertCount,
  isRefreshing,
  sseConnected,
  onRefresh,
  onAcknowledgeAlerts,
  onOrderMutated,
  onRiderCreated,
}: OmsKitchenBoardProps) {
  const [section, setSection] = useState<QueueSectionId>("ALL_ACTIVE")
  const [fulfillmentFilter, setFulfillmentFilter] = useState<"ALL" | "PICKUP" | "DELIVERY">("ALL")
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "MOBILE_APP" | "COUNTER_POS">("ALL")
  const [searchQuery, setSearchQuery] = useState("")

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [selectedOrder, setSelectedOrder] = useState<OmsOrderDto | null>(null)

  // Modal states for explicit staff actions
  const [rejectModalOrder, setRejectModalOrder] = useState<{
    order: OmsOrderDto
    mode: "REJECT" | "CANCEL" | "REFUND_PENDING" | "REFUNDED"
  } | null>(null)
  const [reasonInput, setReasonInput] = useState("")

  const [acceptModalOrder, setAcceptModalOrder] = useState<OmsOrderDto | null>(null)
  const [prepMinutesInput, setPrepMinutesInput] = useState<number>(15)

  const [pickupModalOrder, setPickupModalOrder] = useState<OmsOrderDto | null>(null)
  const [pickupTokenInput, setPickupTokenInput] = useState("")

  const [dispatchModalOrder, setDispatchModalOrder] = useState<OmsOrderDto | null>(null)
  const [selectedRiderId, setSelectedRiderId] = useState<string>("")
  const [manualRiderName, setManualRiderName] = useState("")
  const [manualRiderPhone, setManualRiderPhone] = useState("")
  const [manualVehicle, setManualVehicle] = useState("Dispatch Motorbike")
  const [createRiderMode, setCreateRiderMode] = useState(false)

  const queueBuckets = useMemo(() => {
    const newOrders = orders.filter(
      (o) =>
        o.status === "PAYMENT_REVIEW" ||
        o.status === "PENDING_PAYMENT" ||
        o.status === "PLACED",
    )
    const accepted = orders.filter((o) => o.status === "ACCEPTED")
    const preparing = orders.filter((o) => o.status === "PREPARING")
    const readyPickup = orders.filter(
      (o) => o.status === "READY" && o.fulfillmentType === "PICKUP",
    )
    const readyDispatch = orders.filter(
      (o) => o.status === "READY" && o.fulfillmentType === "DELIVERY",
    )
    const outForDelivery = orders.filter((o) => o.status === "OUT_FOR_DELIVERY")
    const completed = orders.filter((o) => o.status === "COMPLETED")
    const exceptions = orders.filter(
      (o) =>
        o.status === "REJECTED" ||
        o.status === "CANCELLED" ||
        o.status === "REFUND_PENDING" ||
        o.status === "REFUNDED",
    )
    const allActive = orders.filter(
      (o) =>
        o.status !== "COMPLETED" &&
        o.status !== "REJECTED" &&
        o.status !== "CANCELLED" &&
        o.status !== "REFUNDED",
    )

    return {
      ALL_ACTIVE: allActive,
      NEW_ORDERS: newOrders,
      ACCEPTED: accepted,
      PREPARING: preparing,
      READY_PICKUP: readyPickup,
      READY_DISPATCH: readyDispatch,
      OUT_FOR_DELIVERY: outForDelivery,
      COMPLETED: completed,
      EXCEPTIONS: exceptions,
    }
  }, [orders])

  const filteredOrders = useMemo(() => {
    const base = queueBuckets[section] ?? []
    const q = searchQuery.trim().toLowerCase()

    return base.filter((o) => {
      if (fulfillmentFilter !== "ALL" && o.fulfillmentType !== fulfillmentFilter) {
        return false
      }
      if (sourceFilter !== "ALL" && o.source !== sourceFilter) {
        return false
      }
      if (!q) return true
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.pickupToken || "").toLowerCase().includes(q) ||
        (o.customerName || "").toLowerCase().includes(q) ||
        (o.customerPhone || "").toLowerCase().includes(q) ||
        (o.deliveryZoneName || "").toLowerCase().includes(q) ||
        o.items.some((i) => i.itemName.toLowerCase().includes(q))
      )
    })
  }, [queueBuckets, section, fulfillmentFilter, sourceFilter, searchQuery])

  const unacknowledgedIds = useMemo(
    () => orders.filter((o) => o.unreadAlert).map((o) => o.id),
    [orders],
  )

  async function callOrderAction(
    orderId: string,
    endpoint: string,
    payload: Record<string, unknown> = {},
  ) {
    setBusyOrderId(orderId)
    setActionError(null)
    try {
      const res = await fetch(`/api/dashboard/grab-and-go/orders/${encodeURIComponent(orderId)}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean
        order?: OmsOrderDto
        error?: string
      }
      if (!res.ok || !data.order) {
        setActionError(data.error || "Action failed. Please refresh and try again.")
        return null
      }
      onOrderMutated(data.order)
      if (selectedOrder?.id === data.order.id) {
        setSelectedOrder(data.order)
      }
      return data.order
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Network error executing action.")
      return null
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleConfirmAccept() {
    if (!acceptModalOrder) return
    const result = await callOrderAction(acceptModalOrder.id, "accept", {
      estimatedPrepMinutes: prepMinutesInput,
      expectedVersion: acceptModalOrder.version,
    })
    if (result) {
      setAcceptModalOrder(null)
    }
  }

  async function handleConfirmReasonAction() {
    if (!rejectModalOrder) return
    const trimmed = reasonInput.trim()
    if (trimmed.length < 3) {
      setActionError("Please enter a clear reason (at least 3 characters).")
      return
    }

    if (rejectModalOrder.mode === "REJECT") {
      const res = await callOrderAction(rejectModalOrder.order.id, "reject", {
        reason: trimmed,
        expectedVersion: rejectModalOrder.order.version,
      })
      if (res) {
        setRejectModalOrder(null)
        setReasonInput("")
      }
    } else {
      const targetStatus =
        rejectModalOrder.mode === "REFUND_PENDING"
          ? "REFUND_PENDING"
          : rejectModalOrder.mode === "REFUNDED"
            ? "REFUNDED"
            : "CANCELLED"
      const res = await callOrderAction(rejectModalOrder.order.id, "cancel", {
        targetStatus,
        reason: trimmed,
        expectedVersion: rejectModalOrder.order.version,
      })
      if (res) {
        setRejectModalOrder(null)
        setReasonInput("")
      }
    }
  }

  async function handleConfirmPickup() {
    if (!pickupModalOrder) return
    const res = await callOrderAction(pickupModalOrder.id, "complete-pickup", {
      pickupToken: pickupTokenInput.trim() || undefined,
      expectedVersion: pickupModalOrder.version,
    })
    if (res) {
      setPickupModalOrder(null)
      setPickupTokenInput("")
    }
  }

  async function handleDispatchSubmit(markOutForDelivery: boolean) {
    if (!dispatchModalOrder) return

    let riderIdToUse = selectedRiderId
    if (createRiderMode) {
      if (manualRiderName.trim().length < 2 || manualRiderPhone.trim().length < 7) {
        setActionError("Enter rider name and phone number.")
        return
      }
      const createRes = await fetch("/api/dashboard/grab-and-go/riders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: manualRiderName.trim(),
          phone: manualRiderPhone.trim(),
          vehicleType: manualVehicle.trim() || "Motorbike",
        }),
      })
      const createJson = (await createRes.json().catch(() => ({}))) as {
        rider?: OmsRiderDto
        error?: string
      }
      if (!createRes.ok || !createJson.rider) {
        setActionError(createJson.error || "Failed to save rider profile.")
        return
      }
      onRiderCreated(createJson.rider)
      riderIdToUse = createJson.rider.id
    }

    const payload = riderIdToUse
      ? {
          riderId: riderIdToUse,
          markOutForDelivery,
          expectedVersion: dispatchModalOrder.version,
        }
      : {
          riderName: manualRiderName.trim(),
          riderPhone: manualRiderPhone.trim(),
          vehicleInfo: manualVehicle.trim(),
          markOutForDelivery,
          expectedVersion: dispatchModalOrder.version,
        }

    if (!riderIdToUse && (!manualRiderName.trim() || !manualRiderPhone.trim())) {
      setActionError("Select an existing rider or enter rider name & phone.")
      return
    }

    const res = await callOrderAction(dispatchModalOrder.id, "dispatch", payload)
    if (res) {
      setDispatchModalOrder(null)
      setManualRiderName("")
      setManualRiderPhone("")
      setCreateRiderMode(false)
    }
  }

  const tabs: Array<{ id: QueueSectionId; label: string; count: number; accent: string }> = [
    { id: "ALL_ACTIVE", label: "Active Queue", count: queueBuckets.ALL_ACTIVE.length, accent: "border-amber-400/50 text-amber-300" },
    { id: "NEW_ORDERS", label: "New / Verify", count: queueBuckets.NEW_ORDERS.length, accent: "border-emerald-400/50 text-emerald-300" },
    { id: "ACCEPTED", label: "Accepted", count: queueBuckets.ACCEPTED.length, accent: "border-sky-400/50 text-sky-300" },
    { id: "PREPARING", label: "Preparing", count: queueBuckets.PREPARING.length, accent: "border-orange-400/50 text-orange-300" },
    { id: "READY_PICKUP", label: "Ready (Pickup)", count: queueBuckets.READY_PICKUP.length, accent: "border-violet-400/50 text-violet-300" },
    { id: "READY_DISPATCH", label: "Ready (Dispatch)", count: queueBuckets.READY_DISPATCH.length, accent: "border-fuchsia-400/50 text-fuchsia-300" },
    { id: "OUT_FOR_DELIVERY", label: "Out for Delivery", count: queueBuckets.OUT_FOR_DELIVERY.length, accent: "border-cyan-400/50 text-cyan-300" },
    { id: "COMPLETED", label: "Completed", count: queueBuckets.COMPLETED.length, accent: "border-emerald-500/40 text-emerald-400" },
    { id: "EXCEPTIONS", label: "Rejected / Cancel", count: queueBuckets.EXCEPTIONS.length, accent: "border-rose-400/50 text-rose-300" },
  ]

  return (
    <div className="space-y-5">
      {/* Unacknowledged Alert Strip */}
      {unreadAlertCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-amber-500/20 border-2 border-amber-400/70 shadow-lg">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-400 text-black animate-pulse">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-amber-300">
                Incoming Kitchen Attention Required
              </p>
              <p className="text-sm font-bold text-white">
                {unreadAlertCount} new order{unreadAlertCount > 1 ? "s" : ""} awaiting acknowledgement &amp; kitchen review
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => onAcknowledgeAlerts(unacknowledgedIds)}
            className="bg-amber-400 hover:bg-amber-300 text-black font-black text-xs uppercase tracking-wider rounded-xl"
          >
            Acknowledge Alerts ({unacknowledgedIds.length || unreadAlertCount})
          </Button>
        </div>
      )}

      {/* Control Strip: Live Status, Role Badge, Filters, Refresh */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-card border border-border/80 p-4 rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border ${
              sseConnected
                ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
                : "bg-amber-500/15 text-amber-500 border-amber-500/30"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                sseConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              }`}
            />
            {sseConnected ? "Live Stream Connected" : "Polling Sync Active"}
          </span>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-primary/20 text-[11px] font-bold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            Role: {staffRole.replace(/_/g, " ")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Order #, pickup token, customer..."
              className="pl-8 h-9 text-xs rounded-xl"
            />
          </div>

          <div className="inline-flex p-1 rounded-xl bg-muted/70 border border-border/60 text-xs">
            {(["ALL", "PICKUP", "DELIVERY"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFulfillmentFilter(f)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                  fulfillmentFilter === f
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f === "ALL" ? "All Types" : f === "PICKUP" ? "Pickup" : "Delivery"}
              </button>
            ))}
          </div>

          <div className="inline-flex p-1 rounded-xl bg-muted/70 border border-border/60 text-xs">
            {(["ALL", "MOBILE_APP", "COUNTER_POS"] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors ${
                  sourceFilter === src
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {src === "ALL" ? "All Sources" : src === "MOBILE_APP" ? "Mobile" : "Counter"}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void onRefresh()}
            disabled={isRefreshing}
            className="h-9 rounded-xl gap-1.5 text-xs font-bold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Sync
          </Button>
        </div>
      </div>

      {actionError && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 8-Stage Kitchen & Dispatch Queue Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
        {tabs.map((tab) => {
          const active = section === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-extrabold whitespace-nowrap border transition-all ${
                active
                  ? "bg-zinc-950 text-amber-300 border-amber-400/70 shadow-md"
                  : "bg-card text-muted-foreground border-border/70 hover:text-foreground hover:border-border"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                  active ? tab.accent : "bg-muted text-muted-foreground border-transparent"
                }`}
              >
                {tab.count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Order Cards Grid */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border/80 bg-card/50 p-12 text-center space-y-2">
          <ChefHat className="w-10 h-10 text-muted-foreground/50 mx-auto" />
          <p className="text-sm font-bold text-foreground">
            No orders in this queue stage
          </p>
          <p className="text-xs text-muted-foreground">
            New customer mobile orders and counter tickets appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredOrders.map((order) => {
            const isBusy = busyOrderId === order.id
            const badgeClass =
              STATUS_BADGE_MAP[order.status] ||
              "bg-zinc-500/15 text-zinc-300 border-zinc-500/30"
            const isPaid = order.paymentStatus === "PAID"

            return (
              <div
                key={order.id}
                className={`rounded-3xl border bg-[#0E1017] text-white p-5 shadow-lg flex flex-col justify-between gap-4 transition-all ${
                  order.unreadAlert
                    ? "border-amber-400 shadow-amber-500/15 ring-2 ring-amber-400/30"
                    : "border-white/10 hover:border-amber-400/40"
                }`}
              >
                <div className="space-y-3.5">
                  {/* Top Header Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-base text-[#E6C665]">
                          {order.orderNumber}
                        </span>
                        {order.pickupToken && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#E6C665]/15 border border-[#E6C665]/40 text-[#E6C665] font-mono font-black text-xs">
                            {order.pickupToken}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-white/5 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                          {order.source === "MOBILE_APP" ? "Mobile App" : "Counter POS"}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-1 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 text-[#E6C665]" />
                        {formatLagosTimeShort(order.createdAt)} • {formatElapsedMinutes(order.createdAt)}
                      </p>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${badgeClass}`}
                    >
                      {order.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  {/* Fulfillment + Customer Info */}
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        {order.fulfillmentType === "DELIVERY" ? (
                          <Truck className="w-3.5 h-3.5 text-cyan-400" />
                        ) : (
                          <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        {order.fulfillmentType === "DELIVERY"
                          ? `Delivery • ${order.deliveryZoneName || "Mowe Corridor"}`
                          : "Express Counter Pickup"}
                      </span>
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                          isPaid
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {order.paymentMethod} • {order.paymentStatus}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-zinc-200">
                      {order.customerName || "Guest Customer"}
                      {order.customerPhone ? ` • ${order.customerPhone}` : ""}
                    </p>

                    {order.fulfillmentType === "DELIVERY" && order.deliveryAddress && (
                      <p className="text-[11px] text-zinc-400 flex items-start gap-1">
                        <MapPin className="w-3 h-3 text-cyan-400 shrink-0 mt-0.5" />
                        <span>
                          {order.deliveryAddress}
                          {order.deliveryLandmark ? ` (${order.deliveryLandmark})` : ""}
                        </span>
                      </p>
                    )}

                    {order.assignment && (
                      <p className="text-[11px] text-cyan-300 font-semibold flex items-center gap-1.5 pt-1">
                        <Bike className="w-3.5 h-3.5" />
                        Rider: {order.assignment.riderName} ({order.assignment.riderPhone})
                      </p>
                    )}
                  </div>

                  {/* Line Items Summary */}
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1 custom-scrollbar">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-2 text-xs border-b border-white/[0.06] pb-1.5 last:border-b-0"
                      >
                        <div className="space-y-0.5">
                          <p className="font-bold text-white">
                            {item.quantity}x {item.itemName}
                          </p>
                          {item.addonsSummary && (
                            <p className="text-[11px] text-[#E6C665]/90">
                              + {item.addonsSummary}
                            </p>
                          )}
                          {item.specialInstructions && (
                            <p className="text-[11px] text-amber-300 italic">
                              Note: {item.specialInstructions}
                            </p>
                          )}
                        </div>
                        <span className="font-mono font-bold text-zinc-200 shrink-0">
                          ₦{item.totalPrice.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  {(order.customerNotes || order.rejectedReason || order.cancelledReason) && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-[11px] text-amber-200 space-y-0.5">
                      {order.customerNotes && <p>Customer Note: {order.customerNotes}</p>}
                      {order.rejectedReason && (
                        <p className="text-rose-300 font-semibold">
                          Rejected: {order.rejectedReason}
                        </p>
                      )}
                      {order.cancelledReason && (
                        <p className="text-zinc-300 font-semibold">
                          Cancelled: {order.cancelledReason}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Total & Explicit Operational Action Buttons */}
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">
                      Subtotal ₦{order.subtotalAmount.toLocaleString()}
                      {order.deliveryFee > 0
                        ? ` + Del ₦${order.deliveryFee.toLocaleString()}`
                        : ""}
                    </span>
                    <span className="text-base font-black text-[#E6C665]">
                      ₦{order.totalAmount.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {/* Payment Verification (for transfer / pending payment) */}
                    {(order.status === "PAYMENT_REVIEW" ||
                      order.status === "PENDING_PAYMENT") &&
                      permissions.canVerifyPayment && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            void callOrderAction(order.id, "verify-payment", {
                              proofNote: "Confirmed on bank statement",
                            })
                          }
                          className="flex-1 bg-amber-400 hover:bg-amber-300 text-black font-black text-xs rounded-xl gap-1.5"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CreditCard className="w-3.5 h-3.5" />
                          )}
                          Verify Payment
                        </Button>
                      )}

                    {/* Accept / Reject on PLACED */}
                    {order.status === "PLACED" && permissions.canAcceptOrReject && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setPrepMinutesInput(order.estimatedPrepMinutes || 15)
                            setAcceptModalOrder(order)
                          }}
                          className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs rounded-xl gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Accept Order
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => {
                            setReasonInput("")
                            setRejectModalOrder({ order, mode: "REJECT" })
                          }}
                          className="border-rose-500/40 text-rose-300 hover:bg-rose-500/15 font-bold text-xs rounded-xl gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </Button>
                      </>
                    )}

                    {/* Start Cooking */}
                    {order.status === "ACCEPTED" && permissions.canPrepare && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void callOrderAction(order.id, "start-preparation", {
                            expectedVersion: order.version,
                          })
                        }
                        className="flex-1 bg-orange-500 hover:bg-orange-400 text-black font-black text-xs rounded-xl gap-1.5"
                      >
                        <Flame className="w-3.5 h-3.5" />
                        Start Preparing
                      </Button>
                    )}

                    {/* Mark Ready */}
                    {order.status === "PREPARING" && permissions.canPrepare && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void callOrderAction(order.id, "mark-ready", {
                            expectedVersion: order.version,
                          })
                        }
                        className="flex-1 bg-violet-500 hover:bg-violet-400 text-white font-black text-xs rounded-xl gap-1.5"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        Mark Ready
                      </Button>
                    )}

                    {/* Express Counter Pickup Collection */}
                    {order.status === "READY" &&
                      order.fulfillmentType === "PICKUP" &&
                      permissions.canCompletePickup && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setPickupTokenInput(order.pickupToken || "")
                            setPickupModalOrder(order)
                          }}
                          className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs rounded-xl gap-1.5"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          Confirm Collected
                        </Button>
                      )}

                    {/* Delivery Dispatch & Rider Assignment */}
                    {order.fulfillmentType === "DELIVERY" &&
                      (order.status === "ACCEPTED" ||
                        order.status === "PREPARING" ||
                        order.status === "READY") &&
                      (permissions.canAssignRider || permissions.canDispatch) && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setSelectedRiderId(order.assignment?.riderId || riders[0]?.id || "")
                            setManualRiderName(order.assignment?.riderName || "")
                            setManualRiderPhone(order.assignment?.riderPhone || "")
                            setCreateRiderMode(riders.length === 0)
                            setDispatchModalOrder(order)
                          }}
                          className="flex-1 bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs rounded-xl gap-1.5"
                        >
                          <Bike className="w-3.5 h-3.5" />
                          {order.status === "READY"
                            ? order.assignment
                              ? "Dispatch Rider"
                              : "Assign & Dispatch"
                            : order.assignment
                              ? "Reassign Rider"
                              : "Assign Rider"}
                        </Button>
                      )}

                    {/* Delivery Completion */}
                    {order.status === "OUT_FOR_DELIVERY" &&
                      permissions.canCompleteDelivery && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            void callOrderAction(order.id, "complete-delivery", {
                              expectedVersion: order.version,
                            })
                          }
                          className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs rounded-xl gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Delivered
                        </Button>
                      )}

                    {/* Refund Management */}
                    {(order.status === "REJECTED" || order.status === "CANCELLED") &&
                      order.paymentStatus === "PAID" &&
                      permissions.canRefund && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => {
                            setReasonInput("Customer refund initiated")
                            setRejectModalOrder({ order, mode: "REFUND_PENDING" })
                          }}
                          className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs rounded-xl gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Initiate Refund
                        </Button>
                      )}

                    {order.status === "REFUND_PENDING" && permissions.canRefund && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => {
                          setReasonInput("Refund settled to customer")
                          setRejectModalOrder({ order, mode: "REFUNDED" })
                        }}
                        className="flex-1 bg-teal-400 hover:bg-teal-300 text-black font-black text-xs rounded-xl gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Refunded
                      </Button>
                    )}

                    {/* Audit & Detail Drawer Trigger */}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedOrder(order)}
                      className="border-white/15 bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-bold rounded-xl gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Audit
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Accept & Set Prep ETA Modal */}
      {acceptModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11131B] border border-[#E6C665]/40 p-6 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-[#E6C665]">
                Accept Order {acceptModalOrder.orderNumber}
              </h3>
              <button type="button" onClick={() => setAcceptModalOrder(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <p className="text-xs text-zinc-300">
              Confirm estimated kitchen preparation time (mins):
            </p>
            <div className="flex gap-2">
              {[10, 15, 20, 30, 45].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPrepMinutesInput(m)}
                  className={`flex-1 py-2 rounded-xl text-xs font-black border ${
                    prepMinutesInput === m
                      ? "bg-[#E6C665] text-black border-[#E6C665]"
                      : "bg-white/5 text-zinc-300 border-white/10"
                  }`}
                >
                  {m}m
                </button>
              ))}
            </div>
            <Input
              type="number"
              min={3}
              max={180}
              value={prepMinutesInput}
              onChange={(e) => setPrepMinutesInput(Number(e.target.value) || 15)}
              className="bg-black/40 border-white/15 text-white rounded-xl"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setAcceptModalOrder(null)}>
                Cancel
              </Button>
              <Button
                disabled={busyOrderId === acceptModalOrder.id}
                onClick={() => void handleConfirmAccept()}
                className="bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl"
              >
                Confirm &amp; Accept
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Reject / Cancel / Refund Reason Modal */}
      {rejectModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11131B] border border-rose-500/40 p-6 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-white">
                {rejectModalOrder.mode === "REJECT"
                  ? "Reject Order"
                  : rejectModalOrder.mode === "CANCEL"
                    ? "Override Cancel Order"
                    : rejectModalOrder.mode === "REFUND_PENDING"
                      ? "Initiate Customer Refund"
                      : "Complete Customer Refund"}
              </h3>
              <button type="button" onClick={() => setRejectModalOrder(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Order <strong className="text-[#E6C665]">{rejectModalOrder.order.orderNumber}</strong> • Mandatory audit reason:
            </p>
            <Input
              value={reasonInput}
              onChange={(e) => setReasonInput(e.target.value)}
              placeholder="e.g., Item out of stock, customer requested cancel..."
              className="bg-black/40 border-white/15 text-white rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRejectModalOrder(null)}>
                Back
              </Button>
              <Button
                disabled={busyOrderId === rejectModalOrder.order.id}
                onClick={() => void handleConfirmReasonAction()}
                className="bg-rose-600 hover:bg-rose-500 text-white font-black rounded-xl"
              >
                Submit Action
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Pickup Token Verification Modal */}
      {pickupModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11131B] border border-emerald-500/40 p-6 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-emerald-400">
                Express Counter Collection
              </h3>
              <button type="button" onClick={() => setPickupModalOrder(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <p className="text-xs text-zinc-300">
              Verify pickup token for <strong className="text-white">{pickupModalOrder.customerName}</strong> ({pickupModalOrder.orderNumber}):
            </p>
            <Input
              value={pickupTokenInput}
              onChange={(e) => setPickupTokenInput(e.target.value)}
              placeholder="#TGG-XXXX"
              className="bg-black/40 border-[#E6C665]/40 text-[#E6C665] font-mono font-black text-center text-lg rounded-xl"
            />
            {pickupModalOrder.paymentStatus === "UNPAID" && (
              <p className="text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl">
                Collect ₦{pickupModalOrder.totalAmount.toLocaleString()} ({pickupModalOrder.paymentMethod}) at counter before confirming.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPickupModalOrder(null)}>
                Cancel
              </Button>
              <Button
                disabled={busyOrderId === pickupModalOrder.id}
                onClick={() => void handleConfirmPickup()}
                className="bg-emerald-500 hover:bg-emerald-400 text-black font-black rounded-xl"
              >
                Confirm Collected
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Dispatch & Rider Assignment Modal */}
      {dispatchModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#11131B] border border-cyan-500/40 p-6 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-cyan-400">
                Assign Rider &amp; Dispatch
              </h3>
              <button type="button" onClick={() => setDispatchModalOrder(null)}>
                <X className="w-5 h-5 text-zinc-400" />
              </button>
            </div>
            <p className="text-xs text-zinc-300">
              {dispatchModalOrder.orderNumber} • {dispatchModalOrder.deliveryZoneName || "Mowe Corridor"}
            </p>

            {riders.length > 0 && !createRiderMode ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-400">Select Active Rider</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRiderId("")
                      setCreateRiderMode(true)
                    }}
                    className="text-xs font-bold text-cyan-400 hover:underline flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Add New Rider
                  </button>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {riders.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRiderId(r.id)}
                      className={`w-full text-left p-3 rounded-xl border flex items-center justify-between transition-all ${
                        selectedRiderId === r.id
                          ? "bg-cyan-500/15 border-cyan-400 text-white"
                          : "bg-white/5 border-white/10 text-zinc-300"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-black">{r.name}</p>
                        <p className="text-[11px] text-zinc-400">
                          {r.phone} • {r.vehicleType} {r.plateNumber || ""}
                        </p>
                      </div>
                      <Sparkles className="w-4 h-4 text-cyan-400" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {riders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreateRiderMode(false)}
                    className="text-xs font-bold text-cyan-400 hover:underline"
                  >
                    ← Choose from existing riders
                  </button>
                )}
                <Input
                  value={manualRiderName}
                  onChange={(e) => setManualRiderName(e.target.value)}
                  placeholder="Rider Full Name (e.g. Tunde Adebayo)"
                  className="bg-black/40 border-white/15 text-white rounded-xl"
                />
                <Input
                  value={manualRiderPhone}
                  onChange={(e) => setManualRiderPhone(e.target.value)}
                  placeholder="Rider Phone Number (e.g. 0803...)"
                  className="bg-black/40 border-white/15 text-white rounded-xl"
                />
                <Input
                  value={manualVehicle}
                  onChange={(e) => setManualVehicle(e.target.value)}
                  placeholder="Vehicle & Plate (e.g. Bajaj Boxer • MWE-21)"
                  className="bg-black/40 border-white/15 text-white rounded-xl"
                />
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setDispatchModalOrder(null)}>
                Cancel
              </Button>
              {dispatchModalOrder.status !== "READY" ? (
                <Button
                  disabled={busyOrderId === dispatchModalOrder.id}
                  onClick={() => void handleDispatchSubmit(false)}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-black rounded-xl"
                >
                  Save Rider Assignment
                </Button>
              ) : (
                <Button
                  disabled={busyOrderId === dispatchModalOrder.id}
                  onClick={() => void handleDispatchSubmit(true)}
                  className="bg-cyan-500 hover:bg-cyan-400 text-black font-black rounded-xl"
                >
                  Assign &amp; Dispatch Now
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Order Details & Append-Only Audit Timeline Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-[#0D0F16] border border-[#E6C665]/40 p-6 text-white space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-widest text-[#E6C665]">
                  Order Audit &amp; Lifecycle Timeline
                </p>
                <h3 className="text-xl font-black text-white mt-0.5">
                  {selectedOrder.orderNumber} • {selectedOrder.status.replace(/_/g, " ")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1">
                <p className="text-zinc-400 font-bold uppercase text-[10px]">Customer</p>
                <p className="font-bold text-white">{selectedOrder.customerName || "Guest"}</p>
                {selectedOrder.customerPhone && (
                  <p className="text-zinc-300 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#E6C665]" /> {selectedOrder.customerPhone}
                  </p>
                )}
                {selectedOrder.customerEmail && (
                  <p className="text-zinc-400">{selectedOrder.customerEmail}</p>
                )}
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-1">
                <p className="text-zinc-400 font-bold uppercase text-[10px]">Financial Summary</p>
                <p>Subtotal: ₦{selectedOrder.subtotalAmount.toLocaleString()}</p>
                <p>Delivery Fee: ₦{selectedOrder.deliveryFee.toLocaleString()}</p>
                <p className="font-black text-[#E6C665]">
                  Total ({selectedOrder.currency}): ₦{selectedOrder.totalAmount.toLocaleString()}
                </p>
                <p className="text-zinc-300">
                  {selectedOrder.paymentMethod} • {selectedOrder.paymentStatus}
                </p>
              </div>
            </div>

            {/* Staff Override Controls */}
            {permissions.canCancelOverride &&
              selectedOrder.status !== "COMPLETED" &&
              selectedOrder.status !== "CANCELLED" &&
              selectedOrder.status !== "REJECTED" &&
              selectedOrder.status !== "REFUNDED" && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReasonInput("")
                      setRejectModalOrder({ order: selectedOrder, mode: "CANCEL" })
                    }}
                    className="border-rose-500/40 text-rose-300 hover:bg-rose-500/15 text-xs font-bold rounded-xl"
                  >
                    Manager Override: Cancel Order
                  </Button>
                </div>
              )}

            {/* Audit Trail */}
            <div className="space-y-2.5">
              <p className="text-xs font-extrabold uppercase tracking-widest text-zinc-400">
                Append-Only Event History ({selectedOrder.events.length})
              </p>
              <div className="space-y-2">
                {selectedOrder.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-2xl bg-white/[0.03] border border-white/10 p-3 text-xs flex items-start justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-white">
                        {ev.eventType.replace(/_/g, " ")}
                        {ev.toStatus ? ` → ${ev.toStatus.replace(/_/g, " ")}` : ""}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Actor: {ev.actorName || ev.actorType} ({ev.actorRole || ev.actorType})
                      </p>
                      {ev.reason && (
                        <p className="text-[11px] text-[#E6C665]">Reason: {ev.reason}</p>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-400 whitespace-nowrap">
                      {formatLagosTimeShort(ev.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

