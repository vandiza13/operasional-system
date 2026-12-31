export default function AdminLoading() {
  return (
    <div className="luxury-panel-in space-y-6" aria-label="Memuat halaman admin">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div className="space-y-2.5">
          <div className="luxury-skeleton h-7 w-52 rounded-lg" />
          <div className="luxury-skeleton h-4 w-72 max-w-full rounded-md" />
        </div>
        <div className="flex items-center gap-2.5">
          <div className="luxury-skeleton h-10 w-32 rounded-lg" />
          <div className="luxury-skeleton h-10 w-36 rounded-lg" />
        </div>
      </div>

      {/* Hero Summary Card Skeleton */}
      <div className="bg-surface rounded-xl border border-line p-6 sm:p-8 shadow-[0_1px_2px_rgba(20,20,19,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-3">
          <div className="luxury-skeleton h-4 w-44 rounded-md" />
          <div className="luxury-skeleton h-10 w-64 max-w-full rounded-lg" />
        </div>
        <div className="luxury-skeleton h-16 w-full lg:w-72 rounded-lg" />
      </div>

      {/* 3 Metric Cards Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="bg-surface p-5 rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="luxury-skeleton h-3.5 w-28 rounded" />
              <div className="luxury-skeleton h-8 w-8 rounded-lg" />
            </div>
            <div className="luxury-skeleton h-8 w-40 rounded-md" />
            <div className="luxury-skeleton h-3 w-36 rounded" />
          </div>
        ))}
      </div>

      {/* Content List / Table Skeleton */}
      <div className="bg-surface rounded-xl border border-line shadow-[0_1px_2px_rgba(20,20,19,0.04)] overflow-hidden">
        <div className="px-5 py-3.5 bg-subtle border-b border-line flex items-center justify-between">
          <div className="luxury-skeleton h-4 w-40 rounded" />
          <div className="luxury-skeleton h-6 w-24 rounded-md" />
        </div>
        <div className="divide-y divide-line">
          {[0, 1, 2].map((row) => (
            <div key={row} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="luxury-skeleton w-10 h-10 rounded-lg shrink-0" />
                <div className="space-y-2">
                  <div className="luxury-skeleton h-4 w-44 rounded" />
                  <div className="luxury-skeleton h-3 w-64 max-w-[60vw] rounded" />
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="luxury-skeleton h-6 w-28 rounded-md" />
                <div className="luxury-skeleton h-9 w-24 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
