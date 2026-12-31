export default function SubmitLoading() {
  return (
    <div className="min-h-screen bg-canvas flex flex-col font-sans pb-10" aria-label="Memuat portal teknisi">
      <header className="bg-surface sticky top-0 z-20 border-b border-line px-4 sm:px-6 py-3.5 flex justify-between items-center">
        <div className="flex items-center gap-2.5">
          <div className="luxury-skeleton w-8 h-8 rounded-lg" />
          <div className="space-y-1.5">
            <div className="luxury-skeleton h-4 w-20 rounded" />
            <div className="luxury-skeleton h-2.5 w-24 rounded" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="luxury-skeleton h-8 w-16 rounded-lg" />
          <div className="luxury-skeleton h-8 w-8 rounded-lg" />
          <div className="luxury-skeleton h-8 w-20 rounded-lg" />
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-5 md:py-7 flex justify-center w-full">
        <div className="luxury-panel-in w-full max-w-lg space-y-5">
          {/* Profile Card Skeleton */}
          <div className="bg-surface rounded-xl p-4 sm:p-5 border border-line flex items-center gap-3.5">
            <div className="luxury-skeleton w-12 h-12 rounded-lg shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="luxury-skeleton h-4 w-36 rounded" />
              <div className="luxury-skeleton h-3 w-28 rounded" />
              <div className="luxury-skeleton h-3 w-48 rounded" />
            </div>
          </div>

          {/* 3-Tab Segmented Bar Skeleton */}
          <div className="grid grid-cols-3 gap-1.5 bg-segmented p-1 rounded-xl border border-line">
            <div className="luxury-skeleton h-10 rounded-lg" />
            <div className="luxury-skeleton h-10 rounded-lg" />
            <div className="luxury-skeleton h-10 rounded-lg" />
          </div>

          {/* Form Card Skeleton */}
          <div className="bg-surface p-5 sm:p-6 rounded-xl border border-line space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="luxury-skeleton h-10 rounded-lg" />
              <div className="luxury-skeleton h-10 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <div className="luxury-skeleton h-11 rounded-lg" />
              <div className="luxury-skeleton h-11 rounded-lg" />
            </div>
            <div className="luxury-skeleton h-12 rounded-lg" />
            <div className="luxury-skeleton h-20 rounded-lg" />
            <div className="luxury-skeleton h-11 rounded-lg" />
          </div>
        </div>
      </main>
    </div>
  );
}
