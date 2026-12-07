"use server"

import crypto from "crypto"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { getDateBounds } from "@/lib/date-utils"
import { prisma } from "@/lib/prisma"
import {
  FULFILLMENT_TYPE,
  OMS_CURRENCY,
  OFFICIAL_MENU_CATALOG,
  ORDER_SOURCE,
  ORDER_STATUS,
  PAYMENT_STATUS,
  STAFF_ROLE,
} from "@/lib/oms/constants"
import {
  allocateNextOrderNumber,
  generateOpaqueTrackingToken,
  generatePaymentReference,
} from "@/lib/oms/identifiers"
import { fromKobo, toKobo } from "@/lib/oms/pricing"
import { hasOmsPermission, requireAuthenticatedStaff } from "@/lib/oms/rbac"
import { ensureOmsCatalogAndZones, ensureOmsSchema } from "@/lib/oms/schema-guard"
import { serializeOmsOrder } from "@/lib/oms/service"

export interface GrabAndGoMenuItem {
  id: string
  slug?: string | null
  name: string
  price: number
  category: string
  isAvailable: boolean
  stock: number
}

export interface GrabAndGoCartEntry {
  itemId: string
  name: string
  category: string
  quantity: number
  unitPrice: number
  totalPrice: number
}

export interface CreateGrabAndGoOrderInput {
  customerName?: string
  orderType: "TAKEAWAY" | "EAT_IN"
  paymentMethod: "CASH" | "POS" | "TRANSFER"
  notes?: string
  items: GrabAndGoCartEntry[]
  totalAmount: number
}

async function ensureGrabAndGoTablesAndSeed() {
  await ensureOmsCatalogAndZones()
}

const CATEGORY_ORDER: Record<string, number> = {
  Rice: 1,
  Swallow: 2,
  Soup: 3,
  Soups: 3,
  Protein: 4,
  Specialty: 5,
  Side: 6,
  Sides: 6,
  Drink: 7,
  Drinks: 7,
  Packaging: 8,
  Extras: 8,
}

export async function getGrabAndGoCatalog(): Promise<GrabAndGoMenuItem[]> {
  await ensureGrabAndGoTablesAndSeed()

  const items = await prisma.grabAndGoItem.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  })

  return (items || [])
    .map((item) => ({
      id: item.id,
      slug: item.slug,
      name: item.name,
      price: Number(item.price),
      category: item.category,
      isAvailable: Boolean(item.isAvailable),
      stock: Number(item.stock),
    }))
    .sort((a, b) => {
      const orderA = CATEGORY_ORDER[a.category] || 99
      const orderB = CATEGORY_ORDER[b.category] || 99
      if (orderA !== orderB) return orderA - orderB
      return a.name.localeCompare(b.name)
    })
}

async function hasSettingsPermission(): Promise<boolean> {
  const session = await auth()
  const user = session?.user as { role?: string; modules?: string[] } | undefined
  return Boolean(
    session &&
      (user?.role === "ADMIN" ||
        user?.role === "MANAGER" ||
        (user?.modules || []).includes("SETTINGS")),
  )
}

export async function seedDefaultGrabAndGoCatalog() {
  if (!(await hasSettingsPermission())) {
    return {
      error: "Unauthorized. Only Settings / Administrators can modify the price list.",
    }
  }
  await ensureGrabAndGoTablesAndSeed()

  try {
    for (const seed of OFFICIAL_MENU_CATALOG) {
      await prisma.grabAndGoItem.upsert({
        where: { slug: seed.slug },
        update: {
          name: seed.name,
          price: seed.price,
          category: seed.category,
          itemKind: seed.itemKind,
          prepTimeMinutes: seed.prepTimeMinutes,
          sortOrder: seed.sortOrder,
          isCustomizable: seed.isCustomizable,
          description: seed.description,
          isAvailable: true,
        },
        create: {
          slug: seed.slug,
          name: seed.name,
          price: seed.price,
          category: seed.category,
          itemKind: seed.itemKind,
          prepTimeMinutes: seed.prepTimeMinutes,
          sortOrder: seed.sortOrder,
          isCustomizable: seed.isCustomizable,
          description: seed.description,
          imageUrl: seed.imageUrl ?? null,
          isAvailable: true,
          stock: 500,
        },
      })
    }
    revalidatePath("/dashboard/grab-and-go")
    revalidatePath("/dashboard/settings/grab-and-go-catalog")
    return { success: true }
  } catch (err) {
    console.error("Failed to seed Grab & Go catalog:", err)
    return { error: "Failed to restore default Grab & Go price list." }
  }
}

export async function createGrabAndGoOrder(data: CreateGrabAndGoOrderInput) {
  await ensureGrabAndGoTablesAndSeed()

  try {
    const staff = await requireAuthenticatedStaff("CREATE_COUNTER_POS_ORDER")

    if (!data.items || data.items.length === 0) {
      return { error: "Order pack is empty. Please add items before checkout." }
    }

    const result = await prisma.$transaction(async (tx) => {
      const requestedIds = data.items.map((i) => i.itemId)
      const catalogItems = await tx.grabAndGoItem.findMany({
        where: { id: { in: requestedIds } },
      })
      const byId = new Map(catalogItems.map((c) => [c.id, c]))

      let subtotalKobo = 0
      const resolvedItems: Array<{
        itemId: string
        itemName: string
        category: string
        quantity: number
        unitPrice: number
        totalPrice: number
      }> = []

      for (const reqItem of data.items) {
        const qty = Number(reqItem.quantity)
        if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
          throw new Error(`Invalid quantity for ${reqItem.name}`)
        }

        const dbItem = byId.get(reqItem.itemId)
        if (!dbItem) {
          throw new Error(`Catalog item "${reqItem.name}" was not found.`)
        }
        if (!dbItem.isAvailable) {
          throw new Error(`"${dbItem.name}" is currently marked unavailable.`)
        }

        const updatedStock = await tx.grabAndGoItem.updateMany({
          where: { id: dbItem.id, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        })
        if (updatedStock.count === 0) {
          throw new Error(`Insufficient stock remaining for "${dbItem.name}".`)
        }

        const unitKobo = toKobo(dbItem.price)
        const lineKobo = unitKobo * qty
        subtotalKobo += lineKobo

        resolvedItems.push({
          itemId: dbItem.id,
          itemName: dbItem.name,
          category: dbItem.category,
          quantity: qty,
          unitPrice: fromKobo(unitKobo),
          totalPrice: fromKobo(lineKobo),
        })
      }

      const now = new Date()
      const serverTotal = fromKobo(subtotalKobo)
      const orderNumber = await allocateNextOrderNumber(tx, now)
      const trackingToken = generateOpaqueTrackingToken()
      const normalizedPayMethod =
        data.paymentMethod === "TRANSFER"
          ? "BANK_TRANSFER"
          : data.paymentMethod || "CASH"
      const payRef = generatePaymentReference("POS")

      const created = await tx.grabAndGoOrder.create({
        data: {
          orderNumber,
          trackingToken,
          source: ORDER_SOURCE.COUNTER_POS,
          fulfillmentType: FULFILLMENT_TYPE.PICKUP,
          orderType: data.orderType || "TAKEAWAY",
          customerName: data.customerName?.trim() || "Walk-in Customer",
          paymentMethod: normalizedPayMethod,
          paymentStatus: PAYMENT_STATUS.PAID,
          paymentReference: payRef,
          paymentVerifiedAt: now,
          paymentVerifiedById: staff.id,
          currency: OMS_CURRENCY,
          subtotalAmount: serverTotal,
          totalAmount: serverTotal,
          cashierName: staff.name || staff.email || "Counter Staff",
          status: ORDER_STATUS.COMPLETED,
          completedAt: now,
          notes: data.notes?.trim() || null,
          customerNotes: data.notes?.trim() || null,
          items: {
            create: resolvedItems,
          },
          events: {
            create: {
              eventType: "ORDER_CREATED",
              fromStatus: null,
              toStatus: ORDER_STATUS.COMPLETED,
              actorType: "STAFF",
              actorId: staff.id,
              actorName: staff.name,
              actorRole: staff.role,
              reason: `Counter POS checkout (${data.orderType || "TAKEAWAY"})`,
            },
          },
          payments: {
            create: {
              provider: normalizedPayMethod,
              reference: payRef,
              amount: serverTotal,
              currency: OMS_CURRENCY,
              status: PAYMENT_STATUS.PAID,
              verifiedAt: now,
              verifiedById: staff.id,
              verifiedByName: staff.name,
            },
          },
        },
      })

      return created
    })

    revalidatePath("/dashboard/grab-and-go")
    return {
      success: true,
      orderId: result.id,
      orderNumber: result.orderNumber,
    }
  } catch (error) {
    console.error("Failed to create Grab & Go order:", error)
    return {
      error:
        error instanceof Error
          ? error.message
          : "Failed to complete Grab & Go order.",
    }
  }
}

export async function getGrabAndGoOrders(options?: {
  dateFilter?: string
  limit?: number
  status?: string
}) {
  await ensureOmsSchema()

  const session = await auth()
  const sessionUser = session?.user as { id?: string; role?: string } | undefined
  const isRiderOnly =
    sessionUser?.role === STAFF_ROLE.DELIVERY_RIDER &&
    !hasOmsPermission(STAFF_ROLE.DELIVERY_RIDER, "VIEW_KITCHEN_DASHBOARD")

  const dateBounds = getDateBounds(options?.dateFilter || "today")
  const limit = options?.limit || 200

  const rows = await prisma.grabAndGoOrder.findMany({
    where: {
      ...(dateBounds
        ? { createdAt: { gte: dateBounds.gte, lte: dateBounds.lte } }
        : {}),
      ...(options?.status && options.status !== "ALL"
        ? { status: options.status }
        : {}),
      ...(isRiderOnly && sessionUser?.id
        ? { assignment: { riderUserId: sessionUser.id } }
        : {}),
    },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "asc" } },
      assignment: true,
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  })

  return rows.map(serializeOmsOrder)
}

export async function getGrabAndGoAnalytics(dateFilter: string = "today") {
  const orders = await getGrabAndGoOrders({ dateFilter, limit: 1000 })

  const EXCLUDED_FROM_REVENUE = new Set<string>([
    ORDER_STATUS.PENDING_PAYMENT,
    ORDER_STATUS.REJECTED,
    ORDER_STATUS.CANCELLED,
    ORDER_STATUS.REFUNDED,
  ])

  let totalRevenue = 0
  let validOrderCount = 0
  let cancelledCount = 0
  let rejectedCount = 0
  let takeawayRevenue = 0
  let takeawayCount = 0
  let eatInRevenue = 0
  let eatInCount = 0
  let deliveryRevenue = 0
  let deliveryCount = 0

  let cashRevenue = 0
  let posRevenue = 0
  let transferRevenue = 0

  const itemMap: Record<
    string,
    { name: string; category: string; quantity: number; revenue: number }
  > = {}

  for (const order of orders) {
    if (order.status === ORDER_STATUS.CANCELLED) {
      cancelledCount++
      continue
    }
    if (order.status === ORDER_STATUS.REJECTED) {
      rejectedCount++
      continue
    }
    if (EXCLUDED_FROM_REVENUE.has(order.status)) {
      continue
    }

    validOrderCount++
    totalRevenue += order.totalAmount

    if (order.fulfillmentType === FULFILLMENT_TYPE.DELIVERY) {
      deliveryRevenue += order.totalAmount
      deliveryCount++
    } else if (order.notes?.includes("EAT_IN")) {
      eatInRevenue += order.totalAmount
      eatInCount++
    } else {
      takeawayRevenue += order.totalAmount
      takeawayCount++
    }

    if (order.paymentMethod === "POS") {
      posRevenue += order.totalAmount
    } else if (
      order.paymentMethod === "TRANSFER" ||
      order.paymentMethod === "BANK_TRANSFER"
    ) {
      transferRevenue += order.totalAmount
    } else {
      cashRevenue += order.totalAmount
    }

    for (const item of order.items || []) {
      const key = item.itemName
      if (!itemMap[key]) {
        itemMap[key] = {
          name: item.itemName,
          category: item.category,
          quantity: 0,
          revenue: 0,
        }
      }
      itemMap[key].quantity += item.quantity
      itemMap[key].revenue += item.totalPrice
    }
  }

  const itemsSold = Object.values(itemMap).sort((a, b) => b.quantity - a.quantity)
  const topItems = itemsSold.slice(0, 8)

  return {
    totalRevenue,
    totalOrders: validOrderCount,
    cancelledCount,
    rejectedCount,
    takeawayRevenue,
    takeawayCount,
    eatInRevenue,
    eatInCount,
    deliveryRevenue,
    deliveryCount,
    cashRevenue,
    posRevenue,
    transferRevenue,
    itemsSold,
    topItems,
  }
}

export async function addGrabAndGoItem(formData: FormData) {
  if (!(await hasSettingsPermission())) {
    return {
      error: "Unauthorized. Only Settings / Administrators can modify the price list.",
    }
  }
  await ensureGrabAndGoTablesAndSeed()

  const name = (formData.get("name") as string)?.trim()
  const price = parseFloat(formData.get("price") as string)
  const category = (formData.get("category") as string) || "Rice"
  const parsedStock = parseInt(formData.get("stock") as string, 10)
  const stock = Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : 500

  if (!name || isNaN(price) || price < 0) {
    return { error: "Please provide a valid item name and price." }
  }

  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")

  try {
    const id = `gg_${crypto.randomBytes(8).toString("hex")}`
    await prisma.grabAndGoItem.create({
      data: {
        id,
        name,
        slug: slug || id,
        price,
        category,
        isAvailable: true,
        stock,
      },
    })
    revalidatePath("/dashboard/grab-and-go")
    revalidatePath("/dashboard/settings/grab-and-go-catalog")
    return { success: true }
  } catch {
    return { error: "An item with this name already exists or could not be added." }
  }
}

export async function updateGrabAndGoItem(formData: FormData) {
  if (!(await hasSettingsPermission())) {
    return {
      error: "Unauthorized. Only Settings / Administrators can modify the price list.",
    }
  }
  await ensureGrabAndGoTablesAndSeed()

  const id = formData.get("id") as string
  const name = (formData.get("name") as string)?.trim()
  const price = parseFloat(formData.get("price") as string)
  const category = (formData.get("category") as string) || "Rice"
  const parsedStock = parseInt(formData.get("stock") as string, 10)
  const stock = Number.isFinite(parsedStock) && parsedStock >= 0 ? parsedStock : 500
  const isAvailable = formData.get("isAvailable") !== "false"

  if (!id || !name || isNaN(price) || price < 0) {
    return { error: "Please provide valid item details." }
  }

  try {
    await prisma.grabAndGoItem.update({
      where: { id },
      data: {
        name,
        price,
        category,
        stock,
        isAvailable,
      },
    })
    revalidatePath("/dashboard/grab-and-go")
    revalidatePath("/dashboard/settings/grab-and-go-catalog")
    return { success: true }
  } catch {
    return { error: "Failed to update menu item." }
  }
}

export async function deleteGrabAndGoItem(id: string) {
  if (!(await hasSettingsPermission())) {
    return {
      error: "Unauthorized. Only Settings / Administrators can modify the price list.",
    }
  }
  await ensureGrabAndGoTablesAndSeed()

  try {
    await prisma.grabAndGoItem.delete({ where: { id } })
    revalidatePath("/dashboard/grab-and-go")
    revalidatePath("/dashboard/settings/grab-and-go-catalog")
    return { success: true }
  } catch {
    return { error: "Cannot delete an item that has recorded sales history." }
  }
}
