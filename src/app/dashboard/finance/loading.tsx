export default function FinanceLoading() {
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-80 rounded-xl bg-muted/60" />
          <div className="h-4 w-96 max-w-full rounded-lg bg-muted/40" />
        </div>
        <div className="h-10 w-72 rounded-2xl bg-muted/50" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-36 rounded-2xl bg-card border border-border/60 p-5" />
        ))}
      </div>

      <div className="h-80 rounded-2xl bg-card border border-border/60" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-72 rounded-2xl bg-card border border-border/60" />
        <div className="h-72 rounded-2xl bg-card border border-border/60" />
      </div>
    </div>
  )
}
