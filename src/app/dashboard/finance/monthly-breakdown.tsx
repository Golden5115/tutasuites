"use client"

import { useMemo, useState } from "react"
import type { FinancePeriod, MonthlyBreakdownRow } from "@/app/actions/finance-actions"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  CalendarRange,
  Download,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  Award,
  Flame,
  Eye,
} from "lucide-react"

interface MonthlyBreakdownProps {
  rows: MonthlyBreakdownRow[]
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
  period: FinancePeriod
  selectedYear: number
  selectedMonth: number
  onSelectMonth: (year: number, month: number) => void
}

function escapeCsvCell(value: string | number): string {
  const str = String(value)
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function formatCompactNaira(value: number): string {
  if (value === 0) return "₦0"
  return `₦${Math.round(value).toLocaleString()}`
}

export function MonthlyBreakdownSection({
  rows,
  annualSummary,
  period,
  selectedYear,
  selectedMonth,
  onSelectMonth,
}: MonthlyBreakdownProps) {
  const [hideEmptyMonths, setHideEmptyMonths] = useState(false)

  const displayedRows = useMemo(() => {
    const filtered = hideEmptyMonths ? rows.filter((r) => r.hasActivity) : rows
    // In All-Time view, show newest months first so recent performance is at the top
    return period === "all" ? [...filtered].reverse() : filtered
  }, [rows, hideEmptyMonths, period])

  const insights = useMemo(() => {
    let bestRevMonth: MonthlyBreakdownRow | null = null
    let highestExpMonth: MonthlyBreakdownRow | null = null

    for (const r of rows) {
      if (r.totalRevenue > 0 && (!bestRevMonth || r.totalRevenue > bestRevMonth.totalRevenue)) {
        bestRevMonth = r
      }
      if (
        r.totalExpenses > 0 &&
        (!highestExpMonth || r.totalExpenses > highestExpMonth.totalExpenses)
      ) {
        highestExpMonth = r
      }
    }
    return { bestRevMonth, highestExpMonth }
  }, [rows])

  const handleExportCsv = () => {
    const headers = [
      "Month",
      "Rooms (NGN)",
      "Mini Lounge Bar (NGN)",
      "Kitchen & Restaurant (NGN)",
      "Grab & Go (NGN)",
      "Laundry (NGN)",
      "Gross Revenue (NGN)",
      "MoM Revenue %",
      "Total Expenses (NGN)",
      "Top Expense Category",
      "Net Profit (NGN)",
      "Profit Margin %",
      "Bookings Count",
      "F&B/Laundry Orders",
    ]

    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...displayedRows.map((r) =>
        [
          r.label,
          r.roomRevenue,
          r.barRevenue,
          r.restaurantRevenue,
          r.grabAndGoRevenue,
          r.laundryRevenue,
          r.totalRevenue,
          r.momRevenueChange === null ? "" : `${r.momRevenueChange.toFixed(1)}%`,
          r.totalExpenses,
          r.topExpenseCategory ? `${r.topExpenseCategory.label} (${r.topExpenseCategory.amount})` : "",
          r.netProfit,
          `${r.profitMargin.toFixed(1)}%`,
          r.bookingsCount,
          r.ordersCount,
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
      [
        period === "all" ? "ALL-TIME TOTAL" : `${selectedYear} TOTAL`,
        annualSummary.roomRevenue,
        annualSummary.barRevenue,
        annualSummary.restaurantRevenue,
        annualSummary.grabAndGoRevenue,
        annualSummary.laundryRevenue,
        annualSummary.totalRevenue,
        "",
        annualSummary.totalExpenses,
        "",
        annualSummary.netProfit,
        `${annualSummary.profitMargin.toFixed(1)}%`,
        annualSummary.bookingsCount,
        annualSummary.ordersCount,
      ]
        .map(escapeCsvCell)
        .join(","),
    ]

    // Prefix UTF-8 BOM so Excel displays the Naira symbol cleanly
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download =
      period === "all"
        ? "tutasuites-monthly-finance-all-time.csv"
        : `tutasuites-monthly-finance-${selectedYear}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <Card className="shadow-sm border-border/80 overflow-hidden">
      <CardHeader className="pb-4 border-b bg-muted/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <CalendarRange className="w-5 h-5 text-primary" />
              <CardTitle className="text-base sm:text-lg">
                {period === "all"
                  ? "Month-by-Month Financial Breakdown — All Recorded Months"
                  : `Month-by-Month Financial Breakdown — ${selectedYear}`}
              </CardTitle>
            </div>
            <CardDescription className="text-xs mt-1">
              Full monthly P&amp;L across every department. Click any month row to inspect its daily cash flow and ledger.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {period !== "all" && (
              <div className="inline-flex items-center p-0.5 rounded-xl bg-muted/60 border border-border/70">
                <button
                  type="button"
                  onClick={() => setHideEmptyMonths(false)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                    !hideEmptyMonths
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All 12 Months
                </button>
                <button
                  type="button"
                  onClick={() => setHideEmptyMonths(true)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                    hideEmptyMonths
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Active ({annualSummary.activeMonthsCount})
                </button>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 rounded-xl text-xs font-semibold gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-primary" />
              Export CSV
            </Button>
          </div>
        </div>

        {(insights.bestRevMonth || insights.highestExpMonth) && (
          <div className="flex flex-wrap items-center gap-2.5 pt-3">
            {insights.bestRevMonth && (
              <button
                type="button"
                onClick={() =>
                  onSelectMonth(insights.bestRevMonth!.year, insights.bestRevMonth!.month)
                }
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] hover:bg-emerald-500/15 transition-colors"
              >
                <Award className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="text-muted-foreground">Best Month:</span>
                <span className="font-bold text-foreground">{insights.bestRevMonth.label}</span>
                <span className="font-bold text-emerald-500">
                  {formatCompactNaira(insights.bestRevMonth.totalRevenue)}
                </span>
              </button>
            )}
            {insights.highestExpMonth && (
              <button
                type="button"
                onClick={() =>
                  onSelectMonth(insights.highestExpMonth!.year, insights.highestExpMonth!.month)
                }
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-[11px] hover:bg-rose-500/15 transition-colors"
              >
                <Flame className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="text-muted-foreground">Peak Expenses:</span>
                <span className="font-bold text-foreground">{insights.highestExpMonth.label}</span>
                <span className="font-bold text-rose-500">
                  {formatCompactNaira(insights.highestExpMonth.totalExpenses)}
                </span>
              </button>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0">
        {displayedRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-muted-foreground italic">
            No monthly activity recorded yet for this selection.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[10px] text-muted-foreground uppercase tracking-wider bg-muted/40 border-b border-border/60">
                <tr>
                  <th className="px-4 py-3 font-bold sticky left-0 bg-muted/95 backdrop-blur-sm z-10 min-w-[165px]">
                    Month
                  </th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Rooms</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Bar</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Kitchen</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Grab &amp; Go</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Laundry</th>
                  <th className="px-3 py-3 font-bold text-right whitespace-nowrap">Gross Revenue</th>
                  <th className="px-3 py-3 font-bold text-right whitespace-nowrap">Expenses</th>
                  <th className="px-3 py-3 font-bold text-right whitespace-nowrap">Net Profit</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Margin</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {displayedRows.map((row) => {
                  const isActiveSelectedMonth =
                    period === "month" &&
                    row.year === selectedYear &&
                    row.month === selectedMonth

                  return (
                    <tr
                      key={row.monthKey}
                      onClick={() => onSelectMonth(row.year, row.month)}
                      className={`cursor-pointer transition-colors group ${
                        isActiveSelectedMonth
                          ? "bg-primary/10 hover:bg-primary/15"
                          : row.hasActivity
                            ? "hover:bg-muted/40"
                            : "opacity-55 hover:opacity-85 hover:bg-muted/20"
                      }`}
                    >
                      <td
                        className={`px-4 py-3 sticky left-0 z-10 border-r border-border/30 ${
                          isActiveSelectedMonth
                            ? "bg-card/95 border-l-2 border-l-primary"
                            : "bg-card/95 group-hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground whitespace-nowrap">
                            {row.label}
                          </span>
                          {row.isCurrentMonth && (
                            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-primary/15 text-primary border border-primary/25">
                              Current
                            </span>
                          )}
                          {isActiveSelectedMonth && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-500">
                              <Eye className="w-2.5 h-2.5" /> Viewing
                            </span>
                          )}
                        </div>
                        {(row.bookingsCount > 0 || row.ordersCount > 0 || row.expenseCount > 0) && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {row.bookingsCount} booking{row.bookingsCount === 1 ? "" : "s"} •{" "}
                            {row.ordersCount} order{row.ordersCount === 1 ? "" : "s"} •{" "}
                            {row.expenseCount} exp
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatCompactNaira(row.roomRevenue)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatCompactNaira(row.barRevenue)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatCompactNaira(row.restaurantRevenue)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatCompactNaira(row.grabAndGoRevenue)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground whitespace-nowrap">
                        {formatCompactNaira(row.laundryRevenue)}
                      </td>

                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-foreground">
                          {formatCompactNaira(row.totalRevenue)}
                        </div>
                        {row.momRevenueChange !== null && (
                          <div
                            className={`inline-flex items-center gap-0.5 text-[10px] font-semibold ${
                              row.momRevenueChange >= 0 ? "text-emerald-500" : "text-rose-500"
                            }`}
                          >
                            {row.momRevenueChange >= 0 ? (
                              <TrendingUp className="w-2.5 h-2.5" />
                            ) : (
                              <TrendingDown className="w-2.5 h-2.5" />
                            )}
                            {row.momRevenueChange >= 0 ? "+" : ""}
                            {row.momRevenueChange.toFixed(1)}%
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-rose-500">
                          {row.totalExpenses > 0 ? `- ${formatCompactNaira(row.totalExpenses)}` : "₦0"}
                        </div>
                        {row.topExpenseCategory && (
                          <div className="text-[10px] text-muted-foreground truncate max-w-[130px] ml-auto">
                            Top: {row.topExpenseCategory.label.split(" ")[0]} (
                            {formatCompactNaira(row.topExpenseCategory.amount)})
                          </div>
                        )}
                      </td>

                      <td
                        className={`px-3 py-3 text-right tabular-nums font-bold whitespace-nowrap ${
                          row.netProfit >= 0 ? "text-emerald-500" : "text-rose-500"
                        }`}
                      >
                        {row.netProfit < 0 ? "-" : ""}₦{Math.round(Math.abs(row.netProfit)).toLocaleString()}
                      </td>

                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            !row.hasActivity
                              ? "bg-muted text-muted-foreground"
                              : row.profitMargin >= 0
                                ? "bg-emerald-500/10 text-emerald-500"
                                : "bg-rose-500/10 text-rose-500"
                          }`}
                        >
                          {row.totalRevenue > 0 ? `${row.profitMargin.toFixed(1)}%` : "—"}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
                          Open <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot className="bg-muted/50 border-t-2 border-border font-bold text-foreground">
                <tr>
                  <td className="px-4 py-3.5 sticky left-0 bg-muted/95 z-10 border-r border-border/30">
                    {period === "all" ? "All-Time Total" : `${selectedYear} Annual Total`}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap">
                    {formatCompactNaira(annualSummary.roomRevenue)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap">
                    {formatCompactNaira(annualSummary.barRevenue)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap">
                    {formatCompactNaira(annualSummary.restaurantRevenue)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap">
                    {formatCompactNaira(annualSummary.grabAndGoRevenue)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap">
                    {formatCompactNaira(annualSummary.laundryRevenue)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap text-foreground">
                    {formatCompactNaira(annualSummary.totalRevenue)}
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums whitespace-nowrap text-rose-500">
                    {annualSummary.totalExpenses > 0
                      ? `- ${formatCompactNaira(annualSummary.totalExpenses)}`
                      : "₦0"}
                  </td>
                  <td
                    className={`px-3 py-3.5 text-right tabular-nums whitespace-nowrap ${
                      annualSummary.netProfit >= 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                  >
                    {annualSummary.netProfit < 0 ? "-" : ""}₦
                    {Math.round(Math.abs(annualSummary.netProfit)).toLocaleString()}
                  </td>
                  <td className="px-3 py-3.5 text-right whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        annualSummary.profitMargin >= 0
                          ? "bg-emerald-500/10 text-emerald-500"
                          : "bg-rose-500/10 text-rose-500"
                      }`}
                    >
                      {annualSummary.totalRevenue > 0
                        ? `${annualSummary.profitMargin.toFixed(1)}%`
                        : "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right text-[10px] text-muted-foreground font-medium whitespace-nowrap">
                    {annualSummary.activeMonthsCount} active mo
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
