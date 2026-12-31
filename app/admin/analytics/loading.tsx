export default function AnalyticsLoading() {
  return (
    <div className="luxury-panel-in space-y-6" aria-label="Memuat analitik pengeluaran">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div className="space-y-2.5">
          <div className="luxury-skeleton h-7 w-56 rounded-lg" />
          <div className="luxury-skeleton h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="luxury-skeleton h-10 w-36 rounded-lg" />
      </div>

      {/* Filter Bar Skeleton */}
      <div className="bg-surface border border-line rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="luxury-skeleton h-9 w-64 rounded-xl" />
        <div className="luxury-skeleton h-9 w-56 rounded-xl" />
      </div>

      {/* 4 KPI Cards Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-surface border border-line rounded-xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="luxury-skeleton h-3.5 w-24 rounded" />
              <div className="luxury-skeleton h-6 w-14 rounded-md" />
            </div>
            <div className="luxury-skeleton h-8 w-36 rounded-md" />
            <div className="luxury-skeleton h-3 w-32 rounded" />
          </div>
        ))}
      </div>

      {/* Line Chart Skeleton */}
      <div className="bg-surface border border-line rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-4">
          <div className="space-y-2">
            <div className="luxury-skeleton h-5 w-60 rounded-md" />
            <div className="luxury-skeleton h-3.5 w-72 max-w-full rounded" />
          </div>
          <div className="luxury-skeleton h-14 w-56 rounded-xl" />
        </div>
        <div className="luxury-skeleton h-52 w-full rounded-xl" />
      </div>

      {/* 2-Column Charts Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-surface border border-line rounded-xl p-6 space-y-5">
          <div className="luxury-skeleton h-5 w-48 rounded-md" />
          <div className="flex items-center gap-6">
            <div className="luxury-skeleton w-36 h-36 rounded-full shrink-0" />
            <div className="flex-1 space-y-2.5">
              {[0, 1, 2, 3].map((r) => (
                <div key={r} className="luxury-skeleton h-7 w-full rounded-lg" />
              ))}
            </div>
          </div>
        </div>
        <div className="bg-surface border border-line rounded-xl p-6 space-y-4">
          <div className="luxury-skeleton h-5 w-40 rounded-md" />
          {[0, 1, 2, 3].map((r) => (
            <div key={r} className="luxury-skeleton h-20 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
