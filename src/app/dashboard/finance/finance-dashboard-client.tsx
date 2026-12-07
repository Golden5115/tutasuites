"use client"

import { useState, useTransition } from "react"
import {
  getComprehensiveFinanceData,
  type FinanceDashboardData,
  type FinancePeriod,
} from "@/app/actions/finance-actions"
import {
  DepartmentSalesBarChart,
  RevenueVsExpenseBarChart,
  InteractiveDonutChart,
  type CashFlowPoint,
} from "./finance-charts"
import { MonthlyBreakdownSection } from "./monthly-breakdown"
import { ExpenseForm } from "./expense-form"
import { ExpenseList } from "./expense-list"
import {
  Banknote,
  TrendingUp,
  TrendingDown,
  BedDouble,
  Wine,
  Utensils,
  Shirt,
  ShoppingBag,
  PieChart as PieChartIcon,
  BarChart3,
  Percent,
  Wallet,
  Loader2,
  Receipt,
  Layers,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"

interface FinanceDashboardProps {
  initialData: FinanceDashboardData
}

const MONTH_OPTIONS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
]

export function FinanceDashboardClient({ initialData }: FinanceDashboardProps) {
  const [data, setData] = useState<FinanceDashboardData>(initialData)
  const [period, setPeriod] = useState<FinancePeriod>(initialData.period || "month")
  const [selectedYear, setSelectedYear] = useState<number>(initialData.selectedYear)
  const [selectedMonth, setSelectedMonth] = useState<number>(initialData.selectedMonth)
  const [monthChartGranularity, setMonthChartGranularity] = useState<"daily" | "weekly">("daily")
  const [isPending, startTransition] = useTransition()

  const loadView = (
    nextPeriod: FinancePeriod,
    nextYear: number = selectedYear,
    nextMonth: number = selectedMonth,
  ) => {
    setPeriod(nextPeriod)
    setSelectedYear(nextYear)
    setSelectedMonth(nextMonth)
    startTransition(async () => {
      try {
        const refreshed = await getComprehensiveFinanceData(nextPeriod, {
          year: nextYear,
          month: nextMonth,
        })
        setData(refreshed)
      } catch (err) {
        console.error("Failed to refresh finance analytics:", err)
      }
    })
  }

  const handleSelectMonth = (year: number, month: number, scrollTop: boolean = false) => {
    loadView("month", year, month)
    if (scrollTop && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  const handleStepMonth = (delta: -1 | 1) => {
    let nextMonth = selectedMonth + delta
    let nextYear = selectedYear
    if (nextMonth < 1) {
      nextMonth = 12
      nextYear -= 1
    } else if (nextMonth > 12) {
      nextMonth = 1
      nextYear += 1
    }
    loadView("month", nextYear, nextMonth)
  }

  const handleStepYear = (delta: -1 | 1) => {
    loadView("year", selectedYear + delta, selectedMonth)
  }

  const handleBarPointClick = (point: CashFlowPoint) => {
    if ((period === "year" || period === "all") && point.key) {
      const match = /^(\d{4})-(\d{2})$/.exec(point.key)
      if (match) {
        handleSelectMonth(Number(match[1]), Number(match[2]))
      }
    }
  }

  const isViewingCurrentMonth =
    period === "month" &&
    selectedYear === data.currentYear &&
    selectedMonth === data.currentMonth

  const isViewingCurrentYear = period === "year" && selectedYear === data.currentYear

  const selectableYears = Array.from(
    new Set([...data.availableYears, selectedYear, data.currentYear]),
  ).sort((a, b) => b - a)

  const cashFlowSeries =
    period === "month" && monthChartGranularity === "weekly"
      ? data.weeklyInMonthTrend
      : data.timeSeriesTrend

  const fbAndLaundryRevenue =
    data.barRevenue +
    data.restaurantRevenue +
    data.grabAndGoRevenue +
    data.laundryRevenue

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-7xl mx-auto w-full">
      {/* Top Header & Period / Month Controls */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-heading font-bold tracking-tight text-foreground flex items-center gap-3">
              <Wallet className="w-8 h-8 text-primary" /> Financial Analytics &amp; Expense Management
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Inspect month-by-month performance, compare all hotel departments, and track profit margins.
            </p>
          </div>

          {/* Primary Period Switcher */}
          <div className="inline-flex items-center p-1 bg-card/80 backdrop-blur-md rounded-2xl border border-border/80 shadow-sm self-start lg:self-auto">
            {[
              { key: "week", label: "This Week" },
              { key: "month", label: "Monthly" },
              { key: "year", label: "Full Year" },
              { key: "all", label: "All Time" },
            ].map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => loadView(p.key as FinancePeriod)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap ${
                  period === p.key
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
            {isPending && <Loader2 className="w-4 h-4 animate-spin text-primary ml-2 mr-1" />}
          </div>
        </div>

        {/* Month / Year Drill-down Bar */}
        {(period === "month" || period === "year") && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-card/70 border border-border/70 shadow-sm">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground font-semibold uppercase tracking-wider text-[10px]">
                Inspecting Period:
              </span>
              <span className="font-bold text-foreground">{data.periodLabel}</span>
              {isPending && (
                <span className="text-[11px] text-primary font-medium">Updating...</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {period === "month" ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleStepMonth(-1)}
                    aria-label="Previous month"
                    className="h-8 w-8 rounded-xl border border-border/80 bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <select
                    aria-label="Select month"
                    value={selectedMonth}
                    onChange={(e) => loadView("month", selectedYear, Number(e.target.value))}
                    className="h-8 rounded-xl border border-border/80 bg-background px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {MONTH_OPTIONS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Select year"
                    value={selectedYear}
                    onChange={(e) => loadView("month", Number(e.target.value), selectedMonth)}
                    className="h-8 rounded-xl border border-border/80 bg-background px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {selectableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleStepMonth(1)}
                    aria-label="Next month"
                    className="h-8 w-8 rounded-xl border border-border/80 bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  {!isViewingCurrentMonth && (
                    <button
                      type="button"
                      onClick={() => loadView("month", data.currentYear, data.currentMonth)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-bold transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" /> Current Month
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleStepYear(-1)}
                    aria-label="Previous year"
                    className="h-8 w-8 rounded-xl border border-border/80 bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <select
                    aria-label="Select year"
                    value={selectedYear}
                    onChange={(e) => loadView("year", Number(e.target.value), selectedMonth)}
                    className="h-8 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {selectableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => handleStepYear(1)}
                    aria-label="Next year"
                    className="h-8 w-8 rounded-xl border border-border/80 bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  {!isViewingCurrentYear && (
                    <button
                      type="button"
                      onClick={() => loadView("year", data.currentYear, selectedMonth)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-bold transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" /> {data.currentYear}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. GROSS REVENUE */}
        <div className="p-5 rounded-2xl bg-card border border-border/70 shadow-sm relative overflow-hidden group">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <Banknote className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Gross Revenue</p>
                <p className="text-[10px] text-muted-foreground">{data.periodLabel}</p>
              </div>
            </div>
            {period === "month" && data.momRevenueChange !== null && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                  data.momRevenueChange >= 0
                    ? "bg-emerald-500/10 text-emerald-500"
                    : "bg-rose-500/10 text-rose-500"
                }`}
              >
                {data.momRevenueChange >= 0 ? "+" : ""}
                {data.momRevenueChange.toFixed(1)}% vs {data.previousMonthLabel}
              </span>
            )}
          </div>
          <p className="text-3xl font-bold text-foreground tabular-nums">
            ₦{Math.round(data.totalPeriodRevenue).toLocaleString()}
          </p>
          <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-border/40 text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground">Rooms:</span> ₦
            {Math.round(data.roomRevenue).toLocaleString()}
            <span className="mx-1">•</span>
            <span className="font-semibold text-foreground">F&amp;B + Laundry:</span> ₦
            {Math.round(fbAndLaundryRevenue).toLocaleString()}
          </div>
        </div>

        {/* 2. OPERATING EXPENSES */}
        <div className="p-5 rounded-2xl bg-card border border-border/70 shadow-sm relative overflow-hidden group">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Operating Expenses</p>
              <p className="text-[10px] text-muted-foreground">{data.periodLabel}</p>
            </div>
          </div>
          <p className="text-3xl font-bold text-rose-500 tabular-nums">
            ₦{Math.round(data.totalPeriodExpenses).toLocaleString()}
          </p>
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/40 text-[11px] text-muted-foreground">
            <span>Last 7d: ₦{Math.round(data.totalWeeklyExpenses).toLocaleString()}</span>
            <span className="font-semibold text-foreground">
              This Mo: ₦{Math.round(data.totalMonthlyExpenses).toLocaleString()}
            </span>
          </div>
        </div>

        {/* 3. NET PROFIT */}
        <div className="p-5 rounded-2xl bg-card border border-border/70 shadow-sm relative overflow-hidden group">
          <div className="flex items-center gap-3 mb-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                data.netProfit >= 0 ? "bg-primary/10 text-primary" : "bg-red-500/10 text-red-600"
              }`}
            >
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Net Profit</p>
              <p className="text-[10px] text-muted-foreground">{data.periodLabel}</p>
            </div>
          </div>
          <p
            className={`text-3xl font-bold tabular-nums ${
              data.netProfit >= 0 ? "text-emerald-500" : "text-rose-500"
            }`}
          >
            {data.netProfit < 0 ? "-" : ""}₦{Math.round(Math.abs(data.netProfit)).toLocaleString()}
          </p>
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/40 text-[11px]">
            <span className="text-muted-foreground">Profit Margin:</span>
            <span
              className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                data.netProfitMargin >= 0
                  ? "bg-emerald-500/10 text-emerald-600"
                  : "bg-red-500/10 text-red-600"
              }`}
            >
              {data.netProfitMargin.toFixed(1)}%
            </span>
          </div>
        </div>

        {/* 4. EXPENSE RATIO & ACTIVITY */}
        <div className="p-5 rounded-2xl bg-card border border-border/70 shadow-sm relative overflow-hidden group">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 flex items-center justify-center shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Expense Ratio</p>
              <p className="text-[10px] text-muted-foreground">OER % of Revenue</p>
            </div>
          </div>
          <p className="text-3xl font-bold text-foreground tabular-nums">
            {data.operatingExpenseRatio.toFixed(1)}%
          </p>
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/40 text-[11px] text-muted-foreground">
            <span>
              {data.totalBookings} bookings • {data.totalOrders} orders
            </span>
            <span className="font-bold text-foreground">
              Occ: {data.occupancyRate.toFixed(0)}%
            </span>
          </div>
        </div>
      </div>

      {/* DEPARTMENT REVENUE SUMMARY MINI CARDS (ALL 5 STREAMS) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-xl border bg-card/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase">
            <BedDouble className="w-4 h-4 text-blue-500 shrink-0" /> Rooms &amp; Suites
          </div>
          <p className="text-lg font-bold text-foreground mt-2 tabular-nums">
            ₦{Math.round(data.roomRevenue).toLocaleString()}
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase">
            <Wine className="w-4 h-4 text-amber-500 shrink-0" /> Mini Lounge Bar
          </div>
          <p className="text-lg font-bold text-foreground mt-2 tabular-nums">
            ₦{Math.round(data.barRevenue).toLocaleString()}
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase">
            <Utensils className="w-4 h-4 text-emerald-500 shrink-0" /> Kitchen / Restaurant
          </div>
          <p className="text-lg font-bold text-foreground mt-2 tabular-nums">
            ₦{Math.round(data.restaurantRevenue).toLocaleString()}
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card/60 shadow-sm flex flex-col justify-between">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase">
            <ShoppingBag className="w-4 h-4 text-gold-500 shrink-0" /> Grab &amp; Go Express
          </div>
          <p className="text-lg font-bold text-foreground mt-2 tabular-nums">
            ₦{Math.round(data.grabAndGoRevenue).toLocaleString()}
          </p>
        </div>

        <div className="p-4 rounded-xl border bg-card/60 shadow-sm flex flex-col justify-between col-span-2 sm:col-span-1">
          <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase">
            <Shirt className="w-4 h-4 text-purple-500 shrink-0" /> Laundry Service
          </div>
          <p className="text-lg font-bold text-foreground mt-2 tabular-nums">
            ₦{Math.round(data.laundryRevenue).toLocaleString()}
          </p>
        </div>
      </div>

      {/* MONTH-BY-MONTH BREAKDOWN TABLE (HERO ANALYTICS FEATURE) */}
      <MonthlyBreakdownSection
        rows={data.monthlyBreakdown}
        annualSummary={data.annualSummary}
        period={period}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onSelectMonth={(yr, mo) => handleSelectMonth(yr, mo, true)}
      />

      {/* CHARTS ROW 1: BAR CHARTS (Department Sales Comparison & Cash Flow Trend) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="shadow-sm border-border/80">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-primary" />
              <CardTitle className="text-base">Sales Comparison Across Departments</CardTitle>
            </div>
            <CardDescription className="text-xs">
              Revenue generated by Rooms, Bar, Kitchen, Grab &amp; Go, and Laundry for {data.periodLabel}.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <DepartmentSalesBarChart
              sales={data.departmentSales}
              totalRevenue={data.totalPeriodRevenue}
            />
          </CardContent>
        </Card>

        <Card className="shadow-sm border-border/80">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-emerald-500" />
                <CardTitle className="text-base">Cash Flow Trend (Income vs Expenses)</CardTitle>
              </div>

              {period === "month" && (
                <div className="inline-flex items-center p-0.5 rounded-xl bg-muted/70 border border-border/70">
                  <button
                    type="button"
                    onClick={() => setMonthChartGranularity("daily")}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                      monthChartGranularity === "daily"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Daily
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthChartGranularity("weekly")}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                      monthChartGranularity === "weekly"
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Weekly
                  </button>
                </div>
              )}
            </div>
            <CardDescription className="text-xs">
              {period === "week"
                ? "Daily income vs expenses across the last 7 days."
                : period === "month"
                  ? monthChartGranularity === "daily"
                    ? `Day-by-day revenue and expenses across ${data.periodLabel}.`
                    : `Week-by-week revenue and expenses within ${data.periodLabel}.`
                  : period === "year"
                    ? `All 12 months (Jan–Dec ${selectedYear}) side-by-side. Click a bar to inspect that month.`
                    : "Monthly revenue vs expenses across all recorded months. Click a bar to inspect that month."}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <RevenueVsExpenseBarChart
              data={cashFlowSeries}
              onPointClick={
                period === "year" || period === "all" ? handleBarPointClick : undefined
              }
            />
          </CardContent>
        </Card>
      </div>

      {/* CHARTS ROW 2: PIE & DONUT CHARTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="shadow-sm border-border/80">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <div className="flex items-center gap-2">
              <PieChartIcon className="w-5 h-5 text-rose-500" />
              <CardTitle className="text-base">Expense Category Breakdown</CardTitle>
            </div>
            <CardDescription className="text-xs">
              Distribution of expenses across Utilities, Diesel, Salaries, Maintenance, and Supplies for {data.periodLabel}.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <InteractiveDonutChart
              slices={data.expenseCategories}
              totalValue={data.totalPeriodExpenses}
              title="Expenses"
              centerSubtext="Total Exp"
            />
          </CardContent>
        </Card>

        <Card className="shadow-sm border-border/80">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <div className="flex items-center gap-2">
              <PieChartIcon className="w-5 h-5 text-emerald-500" />
              <CardTitle className="text-base">Revenue Share by Department</CardTitle>
            </div>
            <CardDescription className="text-xs">
              Percentage contribution of each department to total hotel gross income for {data.periodLabel}.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <InteractiveDonutChart
              slices={data.revenueShare}
              totalValue={data.totalPeriodRevenue}
              title="Revenue"
              centerSubtext="Total Rev"
            />
          </CardContent>
        </Card>
      </div>

      {/* DETAILED CATEGORY BREAKDOWN TABLE */}
      {data.expenseCategories.length > 0 && (
        <Card className="shadow-sm border-border/80 overflow-hidden">
          <CardHeader className="pb-3 border-b bg-muted/20">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-primary" />
              <CardTitle className="text-base">
                Expense Categories Breakdown ({data.periodLabel})
              </CardTitle>
            </div>
            <CardDescription className="text-xs">
              Itemized analysis of expenditures grouped by category with entry count and share.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="rounded-xl border border-border/60 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[10px] text-muted-foreground/70 uppercase tracking-widest bg-muted/40 border-b border-border/60">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Expense Category</th>
                    <th className="px-4 py-3 font-semibold">Entries Count</th>
                    <th className="px-4 py-3 font-semibold">Total Amount</th>
                    <th className="px-4 py-3 font-semibold text-right">Share (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40">
                  {data.expenseCategories.map((cat) => (
                    <tr key={cat.category} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-foreground flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.label}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {cat.count} expense record(s)
                      </td>
                      <td className="px-4 py-3 font-bold text-rose-500 tabular-nums">
                        ₦{Math.round(cat.amount).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-foreground">
                        <span className="px-2 py-0.5 rounded-md bg-muted text-foreground">
                          {cat.percentage.toFixed(1)}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* LOG EXPENSE & EXPENSE LEDGER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          <Card className="shadow-sm border-border/80 sticky top-6">
            <CardHeader className="pb-3 border-b bg-muted/20">
              <CardTitle className="text-base">Log New Hotel Expense</CardTitle>
              <CardDescription className="text-xs">
                Record diesel purchases, utility bills, salary payments, or repairs.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <ExpenseForm
                onSuccess={() => {
                  loadView(period, selectedYear, selectedMonth)
                }}
              />
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card className="shadow-sm border-border/80">
            <CardHeader className="pb-3 border-b bg-muted/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-rose-500" />
                  Expense Ledger &amp; Logs
                </CardTitle>
                {data.totalExpenseRecordCount > data.expenses.length && (
                  <span className="text-[11px] font-semibold text-muted-foreground px-2.5 py-0.5 rounded-full bg-muted">
                    Showing latest {data.expenses.length} of {data.totalExpenseRecordCount}
                  </span>
                )}
              </div>
              <CardDescription className="text-xs">
                Individual expense entries recorded in {data.periodLabel}.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <ExpenseList
                expenses={data.expenses}
                onDeleted={() => loadView(period, selectedYear, selectedMonth)}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
