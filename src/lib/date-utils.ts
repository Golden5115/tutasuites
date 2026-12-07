export const LAGOS_TIMEZONE = "Africa/Lagos"

export function getDateBounds(dateFilter: string = "today") {
  const now = new Date()
  if (dateFilter === "yesterday") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0)
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999)
    return { gte: start, lte: end }
  }
  if (dateFilter === "week") {
    const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    start.setHours(0, 0, 0, 0)
    return { gte: start }
  }
  if (dateFilter === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
    return { gte: start }
  }
  if (dateFilter === "all") {
    return undefined
  }
  // Default: today
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0)
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
  return { gte: start, lte: end }
}

/**
 * Returns the calendar year, 1-indexed month (1..12), and day in Africa/Lagos (UTC+1).
 */
export function getLagosDateParts(date: Date = new Date()): {
  year: number
  month: number
  day: number
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LAGOS_TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date)

  const year = Number(parts.find((p) => p.type === "year")?.value) || date.getUTCFullYear()
  const month = Number(parts.find((p) => p.type === "month")?.value) || date.getUTCMonth() + 1
  const day = Number(parts.find((p) => p.type === "day")?.value) || date.getUTCDate()

  return { year, month, day }
}

export function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`
}

export function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey)
  if (!match) return null
  const year = Number.parseInt(match[1], 10)
  const month = Number.parseInt(match[2], 10)
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null
  return { year, month }
}

export function getMonthDisplayLabel(
  year: number,
  month: number,
  variant: "long" | "short" | "shortWithYear" = "long",
): string {
  // Use mid-day UTC anchor so month name is immune to offset boundaries
  const anchor = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0))
  if (variant === "short") {
    return anchor.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })
  }
  if (variant === "shortWithYear") {
    const m = anchor.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })
    return `${m} '${String(year).slice(-2)}`
  }
  return anchor.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })
}

/**
 * Exact UTC Date range covering a full Africa/Lagos calendar month (UTC+1 all year, no DST).
 */
export function getLagosMonthBounds(year: number, month: number): {
  start: Date
  end: Date
  daysInMonth: number
  monthKey: string
} {
  const mm = String(month).padStart(2, "0")
  const start = new Date(`${year}-${mm}-01T00:00:00.000+01:00`)
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const nextMm = String(nextMonth).padStart(2, "0")
  const end = new Date(new Date(`${nextYear}-${nextMm}-01T00:00:00.000+01:00`).getTime() - 1)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()

  return {
    start,
    end,
    daysInMonth,
    monthKey: `${year}-${mm}`,
  }
}

export function getLagosYearBounds(year: number): { start: Date; end: Date } {
  const start = new Date(`${year}-01-01T00:00:00.000+01:00`)
  const end = new Date(new Date(`${year + 1}-01-01T00:00:00.000+01:00`).getTime() - 1)
  return { start, end }
}

export function getLagosRollingWeekBounds(now: Date = new Date()): {
  start: Date
  end: Date
  days: Array<{ dayKey: string; label: string; shortLabel: string }>
} {
  const { year, month, day } = getLagosDateParts(now)
  const todayMidnightUtcMs = Date.UTC(year, month - 1, day) - 60 * 60 * 1000
  const startMs = todayMidnightUtcMs - 6 * 24 * 60 * 60 * 1000
  const endMs = todayMidnightUtcMs + 24 * 60 * 60 * 1000 - 1

  const days: Array<{ dayKey: string; label: string; shortLabel: string }> = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1, day - i, 12, 0, 0))
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, "0")
    const dd = String(d.getUTCDate()).padStart(2, "0")
    days.push({
      dayKey: `${y}-${m}-${dd}`,
      shortLabel: d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", timeZone: "UTC" }),
      label: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }),
    })
  }

  return {
    start: new Date(startMs),
    end: new Date(endMs),
    days,
  }
}
