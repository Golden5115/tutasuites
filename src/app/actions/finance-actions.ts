"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import {
  formatMonthKey,
  getLagosDateParts,
  getLagosMonthBounds,
  getLagosRollingWeekBounds,
  getLagosYearBounds,
  getMonthDisplayLabel,
  parseMonthKey,
} from "@/lib/date-utils"

export type FinancePeriod = "week" | "month" | "year" | "all"

export interface FinanceQueryOptions {
  year?: number
  month?: number
}

export interface ExpenseCategorySummary {
  category: string
  label: string
  amount: number
  count: number
  color: string
  percentage: number
}

export interface MonthlyBreakdownRow {
  monthKey: string
  year: number
  month: number
  label: string
  shortLabel: string
  roomRevenue: number
  barRevenue: number
  restaurantRevenue: number
  grabAndGoRevenue: number
  laundryRevenue: number
  totalRevenue: number
  totalExpenses: number
  netProfit: number
  profitMargin: number
  momRevenueChange: number | null
  bookingsCount: number
  ordersCount: number
  expenseCount: number
  topExpenseCategory: {
    category: string
    label: string
    amount: number
    color: string
  } | null
  hasActivity: boolean
  isCurrentMonth: boolean
}

export interface TimeSeriesPoint {
  key: string
  label: string
  fullLabel: string
  revenue: number
  expense: number
}

export interface ExpenseLedgerItem {
  id: string
  amount: number
  category: string
  description: string
  date: Date
}

export interface FinanceDashboardData {
  period: FinancePeriod
  selectedYear: number
  selectedMonth: number
  currentYear: number
  currentMonth: number
  availableYears: number[]
  periodLabel: string
  totalWeeklyExpenses: number
  totalMonthlyExpenses: number
  totalPeriodExpenses: number
  totalAllTimeExpenses: number
  totalPeriodRevenue: number
  roomRevenue: number
  barRevenue: number
  restaurantRevenue: number
  grabAndGoRevenue: number
  laundryRevenue: number
  netProfit: number
  netProfitMargin: number
  operatingExpenseRatio: number
  momRevenueChange: number | null
  previousMonthLabel: string | null
  totalBookings: number
  totalOrders: number
  occupancyRate: number
  totalRoomsCount: number
  occupiedRoomsCount: number
  departmentSales: {
    name: string
    revenue: number
    color: string
    icon: string
  }[]
  revenueShare: {
    name: string
    value: number
    percentage: number
    color: string
  }[]
  expenseCategories: ExpenseCategorySummary[]
  timeSeriesTrend: TimeSeriesPoint[]
  weeklyInMonthTrend: TimeSeriesPoint[]
  monthlyBreakdown: MonthlyBreakdownRow[]
  annualSummary: {
    roomRevenue: number
    barRevenue: number
    restaurantRevenue: number
    grabAndGoRevenue: number
    laundryRevenue: number
    totalRevenue: number
    totalExpenses: number
    netProfit: number
    profitMargin: number
    bookingsCount: number
    ordersCount: number
    activeMonthsCount: number
  }
  expenses: ExpenseLedgerItem[]
  totalExpenseRecordCount: number
}

const EXPENSE_CATEGORY_META: Record<string, { label: string; color: string }> = {
  UTILITIES: { label: "Utilities (Power/Water)", color: "#3B82F6" },
  SALARY: { label: "Staff Salaries", color: "#10B981" },
  MAINTENANCE: { label: "Repairs & Maintenance", color: "#F59E0B" },
  SUPPLIES: { label: "Hotel & Cleaning Supplies", color: "#8B5CF6" },
  DIESEL_FUEL: { label: "Diesel & Generator Fuel", color: "#EF4444" },
  INVENTORY_RESTOCK: { label: "Bar & Food Inventory", color: "#EC4899" },
  MARKETING: { label: "Marketing & Ads", color: "#06B6D4" },
  OTHER: { label: "Other General Expenses", color: "#6B7280" },
}

function getExpenseCategoryMeta(rawCategory?: string | null) {
  const key = (rawCategory || "OTHER").toUpperCase()
  return {
    key,
    ...(EXPENSE_CATEGORY_META[key] || { label: key, color: "#6B7280" }),
  }
}

interface SessionUserLike {
  id?: string
  role?: string
  modules?: string[]
}

export interface AddExpenseInput {
  amount: string | number
  category?: string
  description?: string
  date?: string | Date
}

export async function addExpense(data: AddExpenseInput) {
  const session = await auth()
  const user = session?.user as SessionUserLike | undefined
  const canAdd =
    user?.role === "ADMIN" ||
    user?.modules?.includes("EXPENSES") ||
    user?.modules?.includes("FINANCE")

  if (!session || !canAdd) {
    return { error: "Unauthorized. Permission required to log expenses." }
  }

  try {
    const amount = typeof data.amount === "number" ? data.amount : parseFloat(data.amount)
    if (isNaN(amount) || amount <= 0) {
      return { error: "Please enter a valid expense amount." }
    }

    const expense = await prisma.expense.create({
      data: {
        amount,
        category: data.category || "OTHER",
        description: data.description || "General expense",
        date: data.date ? new Date(data.date) : new Date(),
      },
    })
    revalidatePath("/dashboard/finance")
    revalidatePath("/dashboard/expenses")
    return { success: true, expense }
  } catch (error: unknown) {
    console.error("Failed to add expense:", error)
    return { error: "Failed to add expense" }
  }
}

export async function deleteExpense(id: string) {
  const session = await auth()
  const user = session?.user as SessionUserLike | undefined
  if (!session || user?.role !== "ADMIN") {
    return { error: "Unauthorized. Only administrators can delete recorded expenses." }
  }

  try {
    await prisma.expense.delete({
      where: { id },
    })
    revalidatePath("/dashboard/finance")
    revalidatePath("/dashboard/expenses")
    return { success: true }
  } catch (error: unknown) {
    console.error("Failed to delete expense:", error)
    return { error: "Failed to delete expense" }
  }
}

export async function getExpensesOnlyData() {
  const session = await auth()
  const user = session?.user as SessionUserLike | undefined
  const canAccess =
    user?.role === "ADMIN" ||
    user?.modules?.includes("EXPENSES") ||
    user?.modules?.includes("FINANCE")

  if (!session || !canAccess) {
    throw new Error("Unauthorized. Permission required to view expenses.")
  }

  const expenses = await prisma.expense.findMany({
    orderBy: { date: "desc" },
    take: 200,
  })

  return { expenses }
}

interface SqlPeriodBucketRow {
  bucket_key: string
  roomRevenue: number
  barRevenue: number
  restaurantRevenue: number
  grabAndGoRevenue: number
  laundryRevenue: number
  expenseTotal: number
  bookingsCount: number
  ordersCount: number
  expenseCount: number
}

interface SqlExpenseCategoryMonthRow {
  monthKey: string
  category: string
  amount: number
  count: number
}

export async function getComprehensiveFinanceData(
  period: FinancePeriod = "month",
  options?: FinanceQueryOptions,
): Promise<FinanceDashboardData> {
  const session = await auth()
  const user = session?.user as SessionUserLike | undefined
  const isAdmin = user?.role === "ADMIN"
  const hasFinanceModule = user?.modules?.includes("FINANCE")

  if (!session || (!isAdmin && !hasFinanceModule)) {
    throw new Error("Unauthorized. Only administrators can view company finances.")
  }

  const now = new Date()
  const currentLagos = getLagosDateParts(now)
  const currentMonthKey = formatMonthKey(currentLagos.year, currentLagos.month)

  const rawYear = Number(options?.year)
  const rawMonth = Number(options?.month)
  const selectedYear =
    Number.isInteger(rawYear) && rawYear >= 2020 && rawYear <= 2100
      ? rawYear
      : currentLagos.year
  const selectedMonth =
    Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
      ? rawMonth
      : currentLagos.month

  const weekBounds = getLagosRollingWeekBounds(now)
  const monthBounds = getLagosMonthBounds(selectedYear, selectedMonth)
  const yearBounds = getLagosYearBounds(selectedYear)

  let activeWindow: { start: Date; end: Date } | undefined
  if (period === "week") {
    activeWindow = { start: weekBounds.start, end: weekBounds.end }
  } else if (period === "month") {
    activeWindow = { start: monthBounds.start, end: monthBounds.end }
  } else if (period === "year") {
    activeWindow = { start: yearBounds.start, end: yearBounds.end }
  }

  const ledgerLimit = period === "year" || period === "all" ? 250 : undefined

  // Single parallel batch of SQL-aggregated analytics + minimal projection expense rows
  const [
    monthlyAggRows,
    expenseCatMonthlyRows,
    dailyAggRows,
    weeklyExpenseAgg,
    periodExpenses,
    totalExpenseRecordCount,
    roomStatusCounts,
  ] = await Promise.all([
    prisma.$queryRawUnsafe<SqlPeriodBucketRow[]>(`
      SELECT
        bucket_key,
        COALESCE(SUM(room_rev), 0)::double precision AS "roomRevenue",
        COALESCE(SUM(bar_rev), 0)::double precision AS "barRevenue",
        COALESCE(SUM(rest_rev), 0)::double precision AS "restaurantRevenue",
        COALESCE(SUM(grab_rev), 0)::double precision AS "grabAndGoRevenue",
        COALESCE(SUM(laundry_rev), 0)::double precision AS "laundryRevenue",
        COALESCE(SUM(exp_amt), 0)::double precision AS "expenseTotal",
        COALESCE(SUM(bookings_cnt), 0)::int AS "bookingsCount",
        COALESCE(SUM(orders_cnt), 0)::int AS "ordersCount",
        COALESCE(SUM(exp_cnt), 0)::int AS "expenseCount"
      FROM (
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS bucket_key,
               "totalAmount"::double precision AS room_rev,
               0::double precision AS bar_rev,
               0::double precision AS rest_rev,
               0::double precision AS grab_rev,
               0::double precision AS laundry_rev,
               0::double precision AS exp_amt,
               1 AS bookings_cnt,
               0 AS orders_cnt,
               0 AS exp_cnt
        FROM "Reservation"
        WHERE "status" IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
        UNION ALL
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS bucket_key,
               0, "totalAmount"::double precision, 0, 0, 0, 0, 0, 1, 0
        FROM "BarOrder"
        WHERE "isWalkIn" = true
        UNION ALL
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS bucket_key,
               0, 0, "totalAmount"::double precision, 0, 0, 0, 0, 1, 0
        FROM "RestaurantOrder"
        WHERE "isWalkIn" = true
        UNION ALL
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS bucket_key,
               0, 0, 0, "totalAmount"::double precision, 0, 0, 0, 1, 0
        FROM "GrabAndGoOrder"
        WHERE "status" NOT IN ('PENDING_PAYMENT', 'REJECTED', 'CANCELLED', 'REFUNDED')
        UNION ALL
        SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS bucket_key,
               0, 0, 0, 0, "totalAmount"::double precision, 0, 0, 1, 0
        FROM "LaundryRequest"
        WHERE "paymentStatus" = 'PAID'
        UNION ALL
        SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS bucket_key,
               0, 0, 0, 0, 0, "amount"::double precision, 0, 0, 1
        FROM "Expense"
      ) combined
      GROUP BY bucket_key
      ORDER BY bucket_key ASC
    `),

    prisma.$queryRawUnsafe<SqlExpenseCategoryMonthRow[]>(`
      SELECT
        to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM') AS "monthKey",
        UPPER(COALESCE("category", 'OTHER')) AS "category",
        COALESCE(SUM("amount"), 0)::double precision AS "amount",
        COUNT(*)::int AS "count"
      FROM "Expense"
      GROUP BY 1, 2
    `),

    activeWindow && (period === "week" || period === "month")
      ? prisma.$queryRawUnsafe<SqlPeriodBucketRow[]>(
          `
          SELECT
            bucket_key,
            COALESCE(SUM(room_rev), 0)::double precision AS "roomRevenue",
            COALESCE(SUM(bar_rev), 0)::double precision AS "barRevenue",
            COALESCE(SUM(rest_rev), 0)::double precision AS "restaurantRevenue",
            COALESCE(SUM(grab_rev), 0)::double precision AS "grabAndGoRevenue",
            COALESCE(SUM(laundry_rev), 0)::double precision AS "laundryRevenue",
            COALESCE(SUM(exp_amt), 0)::double precision AS "expenseTotal",
            COALESCE(SUM(bookings_cnt), 0)::int AS "bookingsCount",
            COALESCE(SUM(orders_cnt), 0)::int AS "ordersCount",
            COALESCE(SUM(exp_cnt), 0)::int AS "expenseCount"
          FROM (
            SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS bucket_key,
                   "totalAmount"::double precision AS room_rev,
                   0::double precision AS bar_rev,
                   0::double precision AS rest_rev,
                   0::double precision AS grab_rev,
                   0::double precision AS laundry_rev,
                   0::double precision AS exp_amt,
                   1 AS bookings_cnt,
                   0 AS orders_cnt,
                   0 AS exp_cnt
            FROM "Reservation"
            WHERE "status" IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT')
              AND "createdAt" >= $1 AND "createdAt" <= $2
            UNION ALL
            SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS bucket_key,
                   0, "totalAmount"::double precision, 0, 0, 0, 0, 0, 1, 0
            FROM "BarOrder"
            WHERE "isWalkIn" = true
              AND "createdAt" >= $1 AND "createdAt" <= $2
            UNION ALL
            SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS bucket_key,
                   0, 0, "totalAmount"::double precision, 0, 0, 0, 0, 1, 0
            FROM "RestaurantOrder"
            WHERE "isWalkIn" = true
              AND "createdAt" >= $1 AND "createdAt" <= $2
            UNION ALL
            SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS bucket_key,
                   0, 0, 0, "totalAmount"::double precision, 0, 0, 0, 1, 0
            FROM "GrabAndGoOrder"
            WHERE "status" NOT IN ('PENDING_PAYMENT', 'REJECTED', 'CANCELLED', 'REFUNDED')
              AND "createdAt" >= $1 AND "createdAt" <= $2
            UNION ALL
            SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS bucket_key,
                   0, 0, 0, 0, "totalAmount"::double precision, 0, 0, 1, 0
            FROM "LaundryRequest"
            WHERE "paymentStatus" = 'PAID'
              AND "createdAt" >= $1 AND "createdAt" <= $2
            UNION ALL
            SELECT to_char(("date" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS bucket_key,
                   0, 0, 0, 0, 0, "amount"::double precision, 0, 0, 1
            FROM "Expense"
            WHERE "date" >= $1 AND "date" <= $2
          ) combined
          GROUP BY bucket_key
          ORDER BY bucket_key ASC
        `,
          activeWindow.start,
          activeWindow.end,
        )
      : Promise.resolve([] as SqlPeriodBucketRow[]),

    prisma.expense.aggregate({
      where: { date: { gte: weekBounds.start, lte: weekBounds.end } },
      _sum: { amount: true },
    }),

    prisma.expense.findMany({
      where: activeWindow
        ? { date: { gte: activeWindow.start, lte: activeWindow.end } }
        : undefined,
      select: {
        id: true,
        amount: true,
        category: true,
        description: true,
        date: true,
      },
      orderBy: { date: "desc" },
      take: ledgerLimit,
    }),

    prisma.expense.count({
      where: activeWindow
        ? { date: { gte: activeWindow.start, lte: activeWindow.end } }
        : undefined,
    }),

    prisma.room.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ])

  // Index monthly SQL buckets
  const monthlyMap = new Map<string, SqlPeriodBucketRow>()
  const yearsSet = new Set<number>([currentLagos.year, selectedYear])
  let totalAllTimeExpenses = 0

  for (const row of monthlyAggRows) {
    const normalized: SqlPeriodBucketRow = {
      bucket_key: row.bucket_key,
      roomRevenue: Number(row.roomRevenue) || 0,
      barRevenue: Number(row.barRevenue) || 0,
      restaurantRevenue: Number(row.restaurantRevenue) || 0,
      grabAndGoRevenue: Number(row.grabAndGoRevenue) || 0,
      laundryRevenue: Number(row.laundryRevenue) || 0,
      expenseTotal: Number(row.expenseTotal) || 0,
      bookingsCount: Number(row.bookingsCount) || 0,
      ordersCount: Number(row.ordersCount) || 0,
      expenseCount: Number(row.expenseCount) || 0,
    }
    monthlyMap.set(row.bucket_key, normalized)
    totalAllTimeExpenses += normalized.expenseTotal

    const parsed = parseMonthKey(row.bucket_key)
    if (parsed) yearsSet.add(parsed.year)
  }

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a)

  // Index top expense category per month from SQL aggregates
  const topExpenseCatByMonth = new Map<
    string,
    { category: string; label: string; amount: number; color: string }
  >()
  for (const row of expenseCatMonthlyRows) {
    const amt = Number(row.amount) || 0
    if (amt <= 0) continue
    const existing = topExpenseCatByMonth.get(row.monthKey)
    if (!existing || amt > existing.amount) {
      const meta = getExpenseCategoryMeta(row.category)
      topExpenseCatByMonth.set(row.monthKey, {
        category: meta.key,
        label: meta.label,
        amount: amt,
        color: meta.color,
      })
    }
  }

  const getMonthTotalRevenue = (monthKey: string): number => {
    const r = monthlyMap.get(monthKey)
    if (!r) return 0
    return (
      r.roomRevenue +
      r.barRevenue +
      r.restaurantRevenue +
      r.grabAndGoRevenue +
      r.laundryRevenue
    )
  }

  const buildMonthlyRow = (
    year: number,
    month: number,
    useShortWithYear: boolean,
  ): MonthlyBreakdownRow => {
    const monthKey = formatMonthKey(year, month)
    const bucket = monthlyMap.get(monthKey)
    const roomRev = bucket?.roomRevenue ?? 0
    const barRev = bucket?.barRevenue ?? 0
    const restRev = bucket?.restaurantRevenue ?? 0
    const grabRev = bucket?.grabAndGoRevenue ?? 0
    const laundryRev = bucket?.laundryRevenue ?? 0
    const totalRev = roomRev + barRev + restRev + grabRev + laundryRev
    const totalExp = bucket?.expenseTotal ?? 0
    const netProfit = totalRev - totalExp
    const profitMargin = totalRev > 0 ? (netProfit / totalRev) * 100 : 0
    const bookingsCount = bucket?.bookingsCount ?? 0
    const ordersCount = bucket?.ordersCount ?? 0
    const expenseCount = bucket?.expenseCount ?? 0

    const prevYear = month === 1 ? year - 1 : year
    const prevMonth = month === 1 ? 12 : month - 1
    const prevRevenue = getMonthTotalRevenue(formatMonthKey(prevYear, prevMonth))
    const momRevenueChange =
      prevRevenue > 0 ? ((totalRev - prevRevenue) / prevRevenue) * 100 : null

    return {
      monthKey,
      year,
      month,
      label: getMonthDisplayLabel(year, month, "long"),
      shortLabel: getMonthDisplayLabel(
        year,
        month,
        useShortWithYear ? "shortWithYear" : "short",
      ),
      roomRevenue: roomRev,
      barRevenue: barRev,
      restaurantRevenue: restRev,
      grabAndGoRevenue: grabRev,
      laundryRevenue: laundryRev,
      totalRevenue: totalRev,
      totalExpenses: totalExp,
      netProfit,
      profitMargin,
      momRevenueChange,
      bookingsCount,
      ordersCount,
      expenseCount,
      topExpenseCategory: topExpenseCatByMonth.get(monthKey) ?? null,
      hasActivity:
        totalRev > 0 || totalExp > 0 || bookingsCount > 0 || ordersCount > 0 || expenseCount > 0,
      isCurrentMonth: monthKey === currentMonthKey,
    }
  }

  // Monthly breakdown rows:
  // - All-Time view: all recorded months (plus current month if not present) chronologically
  // - Week / Month / Year views: all 12 calendar months (Jan..Dec) for selectedYear
  let monthlyBreakdown: MonthlyBreakdownRow[] = []
  if (period === "all") {
    const keys = new Set<string>(monthlyMap.keys())
    keys.add(currentMonthKey)
    monthlyBreakdown = Array.from(keys)
      .sort((a, b) => a.localeCompare(b))
      .map((mk) => parseMonthKey(mk))
      .filter((p): p is { year: number; month: number } => p !== null)
      .map((p) => buildMonthlyRow(p.year, p.month, true))
  } else {
    for (let m = 1; m <= 12; m++) {
      monthlyBreakdown.push(buildMonthlyRow(selectedYear, m, false))
    }
  }

  const annualSummary = monthlyBreakdown.reduce(
    (acc, m) => {
      acc.roomRevenue += m.roomRevenue
      acc.barRevenue += m.barRevenue
      acc.restaurantRevenue += m.restaurantRevenue
      acc.grabAndGoRevenue += m.grabAndGoRevenue
      acc.laundryRevenue += m.laundryRevenue
      acc.totalRevenue += m.totalRevenue
      acc.totalExpenses += m.totalExpenses
      acc.bookingsCount += m.bookingsCount
      acc.ordersCount += m.ordersCount
      if (m.hasActivity) acc.activeMonthsCount += 1
      return acc
    },
    {
      roomRevenue: 0,
      barRevenue: 0,
      restaurantRevenue: 0,
      grabAndGoRevenue: 0,
      laundryRevenue: 0,
      totalRevenue: 0,
      totalExpenses: 0,
      netProfit: 0,
      profitMargin: 0,
      bookingsCount: 0,
      ordersCount: 0,
      activeMonthsCount: 0,
    },
  )
  annualSummary.netProfit = annualSummary.totalRevenue - annualSummary.totalExpenses
  annualSummary.profitMargin =
    annualSummary.totalRevenue > 0
      ? (annualSummary.netProfit / annualSummary.totalRevenue) * 100
      : 0

  // Active period totals & time-series trend
  let roomRevenue = 0
  let barRevenue = 0
  let restaurantRevenue = 0
  let grabAndGoRevenue = 0
  let laundryRevenue = 0
  let totalPeriodExpenses = 0
  let totalBookings = 0
  let totalOrders = 0
  let momRevenueChange: number | null = null
  let previousMonthLabel: string | null = null

  const timeSeriesTrend: TimeSeriesPoint[] = []
  const weeklyInMonthTrend: TimeSeriesPoint[] = []

  if (period === "week" || period === "month") {
    const dailyMap = new Map<string, SqlPeriodBucketRow>()
    for (const row of dailyAggRows) {
      const normalized: SqlPeriodBucketRow = {
        bucket_key: row.bucket_key,
        roomRevenue: Number(row.roomRevenue) || 0,
        barRevenue: Number(row.barRevenue) || 0,
        restaurantRevenue: Number(row.restaurantRevenue) || 0,
        grabAndGoRevenue: Number(row.grabAndGoRevenue) || 0,
        laundryRevenue: Number(row.laundryRevenue) || 0,
        expenseTotal: Number(row.expenseTotal) || 0,
        bookingsCount: Number(row.bookingsCount) || 0,
        ordersCount: Number(row.ordersCount) || 0,
        expenseCount: Number(row.expenseCount) || 0,
      }
      dailyMap.set(row.bucket_key, normalized)
    }

    if (period === "week") {
      for (const dayInfo of weekBounds.days) {
        const d = dailyMap.get(dayInfo.dayKey)
        const dRev =
          (d?.roomRevenue ?? 0) +
          (d?.barRevenue ?? 0) +
          (d?.restaurantRevenue ?? 0) +
          (d?.grabAndGoRevenue ?? 0) +
          (d?.laundryRevenue ?? 0)
        const dExp = d?.expenseTotal ?? 0

        roomRevenue += d?.roomRevenue ?? 0
        barRevenue += d?.barRevenue ?? 0
        restaurantRevenue += d?.restaurantRevenue ?? 0
        grabAndGoRevenue += d?.grabAndGoRevenue ?? 0
        laundryRevenue += d?.laundryRevenue ?? 0
        totalPeriodExpenses += dExp
        totalBookings += d?.bookingsCount ?? 0
        totalOrders += d?.ordersCount ?? 0

        timeSeriesTrend.push({
          key: dayInfo.dayKey,
          label: dayInfo.shortLabel,
          fullLabel: dayInfo.label,
          revenue: dRev,
          expense: dExp,
        })
      }
    } else {
      const selectedRow =
        monthlyBreakdown.find((m) => m.month === selectedMonth) ??
        buildMonthlyRow(selectedYear, selectedMonth, false)

      roomRevenue = selectedRow.roomRevenue
      barRevenue = selectedRow.barRevenue
      restaurantRevenue = selectedRow.restaurantRevenue
      grabAndGoRevenue = selectedRow.grabAndGoRevenue
      laundryRevenue = selectedRow.laundryRevenue
      totalPeriodExpenses = selectedRow.totalExpenses
      totalBookings = selectedRow.bookingsCount
      totalOrders = selectedRow.ordersCount
      momRevenueChange = selectedRow.momRevenueChange

      const prevYear = selectedMonth === 1 ? selectedYear - 1 : selectedYear
      const prevMonth = selectedMonth === 1 ? 12 : selectedMonth - 1
      previousMonthLabel = getMonthDisplayLabel(prevYear, prevMonth, "shortWithYear")

      const weekBuckets: Array<{
        startDay: number
        endDay: number
        revenue: number
        expense: number
      }> = [
        { startDay: 1, endDay: 7, revenue: 0, expense: 0 },
        { startDay: 8, endDay: 14, revenue: 0, expense: 0 },
        { startDay: 15, endDay: 21, revenue: 0, expense: 0 },
        { startDay: 22, endDay: 28, revenue: 0, expense: 0 },
      ]
      if (monthBounds.daysInMonth > 28) {
        weekBuckets.push({
          startDay: 29,
          endDay: monthBounds.daysInMonth,
          revenue: 0,
          expense: 0,
        })
      }

      const monthShort = getMonthDisplayLabel(selectedYear, selectedMonth, "short")
      for (let day = 1; day <= monthBounds.daysInMonth; day++) {
        const dayKey = `${monthBounds.monthKey}-${String(day).padStart(2, "0")}`
        const d = dailyMap.get(dayKey)
        const dRev =
          (d?.roomRevenue ?? 0) +
          (d?.barRevenue ?? 0) +
          (d?.restaurantRevenue ?? 0) +
          (d?.grabAndGoRevenue ?? 0) +
          (d?.laundryRevenue ?? 0)
        const dExp = d?.expenseTotal ?? 0

        timeSeriesTrend.push({
          key: dayKey,
          label: String(day),
          fullLabel: `${monthShort} ${day}, ${selectedYear}`,
          revenue: dRev,
          expense: dExp,
        })

        const weekIdx = Math.min(Math.floor((day - 1) / 7), weekBuckets.length - 1)
        weekBuckets[weekIdx].revenue += dRev
        weekBuckets[weekIdx].expense += dExp
      }

      weekBuckets.forEach((wb, idx) => {
        weeklyInMonthTrend.push({
          key: `${monthBounds.monthKey}-W${idx + 1}`,
          label: `Wk ${idx + 1} (${wb.startDay}-${wb.endDay})`,
          fullLabel: `Week ${idx + 1}: ${monthShort} ${wb.startDay}–${wb.endDay}, ${selectedYear}`,
          revenue: wb.revenue,
          expense: wb.expense,
        })
      })
    }
  } else {
    roomRevenue = annualSummary.roomRevenue
    barRevenue = annualSummary.barRevenue
    restaurantRevenue = annualSummary.restaurantRevenue
    grabAndGoRevenue = annualSummary.grabAndGoRevenue
    laundryRevenue = annualSummary.laundryRevenue
    totalPeriodExpenses = annualSummary.totalExpenses
    totalBookings = annualSummary.bookingsCount
    totalOrders = annualSummary.ordersCount

    for (const m of monthlyBreakdown) {
      timeSeriesTrend.push({
        key: m.monthKey,
        label: m.shortLabel,
        fullLabel: m.label,
        revenue: m.totalRevenue,
        expense: m.totalExpenses,
      })
    }
  }

  // Expense categories breakdown for the active window
  const catBucket = new Map<string, { amount: number; count: number }>()
  if (period === "week") {
    for (const exp of periodExpenses) {
      const catKey = (exp.category || "OTHER").toUpperCase()
      const prev = catBucket.get(catKey) ?? { amount: 0, count: 0 }
      prev.amount += exp.amount
      prev.count += 1
      catBucket.set(catKey, prev)
    }
  } else {
    const selectedYearPrefix = `${selectedYear}-`
    for (const row of expenseCatMonthlyRows) {
      if (period === "month" && row.monthKey !== monthBounds.monthKey) continue
      if (period === "year" && !row.monthKey.startsWith(selectedYearPrefix)) continue
      const catKey = (row.category || "OTHER").toUpperCase()
      const prev = catBucket.get(catKey) ?? { amount: 0, count: 0 }
      prev.amount += Number(row.amount) || 0
      prev.count += Number(row.count) || 0
      catBucket.set(catKey, prev)
    }
  }

  const expenseCategories: ExpenseCategorySummary[] = Array.from(catBucket.entries())
    .map(([rawCat, stats]) => {
      const meta = getExpenseCategoryMeta(rawCat)
      return {
        category: meta.key,
        label: meta.label,
        amount: stats.amount,
        count: stats.count,
        color: meta.color,
        percentage:
          totalPeriodExpenses > 0 ? (stats.amount / totalPeriodExpenses) * 100 : 0,
      }
    })
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount)

  const totalWeeklyExpenses = Number(weeklyExpenseAgg._sum.amount) || 0
  const totalMonthlyExpenses = monthlyMap.get(currentMonthKey)?.expenseTotal ?? 0

  const totalPeriodRevenue =
    roomRevenue + barRevenue + restaurantRevenue + grabAndGoRevenue + laundryRevenue
  const netProfit = totalPeriodRevenue - totalPeriodExpenses
  const netProfitMargin =
    totalPeriodRevenue > 0 ? (netProfit / totalPeriodRevenue) * 100 : 0
  const operatingExpenseRatio =
    totalPeriodRevenue > 0 ? (totalPeriodExpenses / totalPeriodRevenue) * 100 : 0

  let totalRoomsCount = 0
  let occupiedRoomsCount = 0
  for (const rs of roomStatusCounts) {
    totalRoomsCount += rs._count._all
    if (rs.status === "OCCUPIED") occupiedRoomsCount += rs._count._all
  }
  const occupancyRate =
    totalRoomsCount > 0 ? (occupiedRoomsCount / totalRoomsCount) * 100 : 0

  const departmentSales = [
    { name: "Rooms & Suites", revenue: roomRevenue, color: "#3B82F6", icon: "BedDouble" },
    { name: "Mini Lounge Bar", revenue: barRevenue, color: "#F59E0B", icon: "Wine" },
    {
      name: "Kitchen & Restaurant",
      revenue: restaurantRevenue,
      color: "#10B981",
      icon: "Utensils",
    },
    {
      name: "Grab & Go Express",
      revenue: grabAndGoRevenue,
      color: "#D4AF37",
      icon: "ShoppingBag",
    },
    {
      name: "Laundry Operations",
      revenue: laundryRevenue,
      color: "#8B5CF6",
      icon: "Shirt",
    },
  ]

  const revenueShare = departmentSales
    .filter((d) => d.revenue > 0)
    .map((d) => ({
      name: d.name,
      value: d.revenue,
      percentage:
        totalPeriodRevenue > 0 ? (d.revenue / totalPeriodRevenue) * 100 : 0,
      color: d.color,
    }))

  const periodLabel =
    period === "week"
      ? "Last 7 Days"
      : period === "month"
        ? getMonthDisplayLabel(selectedYear, selectedMonth, "long")
        : period === "year"
          ? `Full Year ${selectedYear}`
          : "All Time Record"

  return {
    period,
    selectedYear,
    selectedMonth,
    currentYear: currentLagos.year,
    currentMonth: currentLagos.month,
    availableYears,
    periodLabel,
    totalWeeklyExpenses,
    totalMonthlyExpenses,
    totalPeriodExpenses,
    totalAllTimeExpenses,
    totalPeriodRevenue,
    roomRevenue,
    barRevenue,
    restaurantRevenue,
    grabAndGoRevenue,
    laundryRevenue,
    netProfit,
    netProfitMargin,
    operatingExpenseRatio,
    momRevenueChange,
    previousMonthLabel,
    totalBookings,
    totalOrders,
    occupancyRate,
    totalRoomsCount,
    occupiedRoomsCount,
    departmentSales,
    revenueShare,
    expenseCategories,
    timeSeriesTrend,
    weeklyInMonthTrend,
    monthlyBreakdown,
    annualSummary,
    expenses: periodExpenses,
    totalExpenseRecordCount,
  }
}
