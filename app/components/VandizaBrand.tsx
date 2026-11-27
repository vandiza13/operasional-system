'use client'

export default function VandizaBrand({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="flex flex-col items-center gap-2 py-3 border-t border-line">
        <a
          href="https://www.vandiza.my.id"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 text-muted hover:text-ink transition-colors"
        >
          <div className="w-5 h-5 bg-ink rounded-md flex items-center justify-center">
            <span className="text-[9px] font-bold text-canvas leading-none">V</span>
          </div>
          <span className="text-[11px] font-semibold tracking-wide">
            vandiza
          </span>
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2 py-4 text-muted">
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 bg-ink rounded-md flex items-center justify-center">
          <span className="text-[10px] font-bold text-canvas leading-none">V</span>
        </div>
        <span className="text-xs font-medium">
          Crafted by{' '}
          <a
            href="https://www.vandiza.my.id"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-ink hover:underline underline-offset-2"
          >
            vandiza
          </a>
        </span>
      </div>
      <p className="text-[11px] text-muted">
        © 2026 · Digital Solutions
      </p>
    </div>
  );
}
