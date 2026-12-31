export default function RootLoading() {
  return (
    <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6">
      <div className="luxury-modal-in bg-surface border border-line rounded-2xl px-7 py-6 shadow-[0_12px_32px_rgba(20,20,19,0.08)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] flex flex-col items-center gap-4 w-full max-w-[260px]">
        <div className="relative w-11 h-11 flex items-center justify-center">
          <div className="absolute inset-0 rounded-xl border-2 border-line border-t-ink animate-spin" />
          <div className="w-7 h-7 bg-ink text-canvas rounded-lg flex items-center justify-center">
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <path d="M14 17.5h7" />
              <path d="M17.5 14v7" />
            </svg>
          </div>
        </div>

        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-ink tracking-tight">Memuat Portal</p>
          <p className="text-xs text-muted">Menyiapkan data operasional...</p>
        </div>

        <div className="luxury-indeterminate-bar w-full h-1 rounded-full" />
      </div>
    </div>
  );
}
