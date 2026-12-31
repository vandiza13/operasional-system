'use client';

import { useId } from 'react';
import { Sun, Moon } from 'lucide-react';
import { m } from 'motion/react';
import { useTheme } from './ThemeProvider';
import { LUXURY_SPRING } from './MotionPrimitives';

export default function ThemeToggle({ showLabels = false }: { showLabels?: boolean }) {
  const { theme, mounted, setTheme } = useTheme();
  const toggleId = useId();
  const pillLayoutId = `theme-toggle-pill-${toggleId}`;

  if (!mounted) {
    return (
      <div
        className="inline-flex items-center p-0.5 rounded-lg bg-muted-surface border border-line h-[34px] w-[66px]"
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      role="group"
      aria-label="Pilih tema tampilan"
      className="inline-flex items-center p-0.5 rounded-lg bg-muted-surface border border-line"
    >
      <button
        type="button"
        onClick={() => setTheme('light')}
        title="Tema Terang (Light)"
        aria-pressed={theme === 'light'}
        className={`relative btn-tactile inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
          theme === 'light' ? 'text-ink' : 'text-muted hover:text-ink'
        }`}
      >
        {theme === 'light' && (
          <m.span
            layoutId={pillLayoutId}
            transition={LUXURY_SPRING}
            aria-hidden="true"
            className="absolute inset-0 rounded-md bg-surface shadow-[0_1px_2px_rgba(20,20,19,0.08)]"
          />
        )}
        <Sun className="w-3.5 h-3.5 relative z-10" />
        {showLabels && <span className="relative z-10">Light</span>}
      </button>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        title="Tema Gelap (Dark)"
        aria-pressed={theme === 'dark'}
        className={`relative btn-tactile inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
          theme === 'dark' ? 'text-ink' : 'text-muted hover:text-ink'
        }`}
      >
        {theme === 'dark' && (
          <m.span
            layoutId={pillLayoutId}
            transition={LUXURY_SPRING}
            aria-hidden="true"
            className="absolute inset-0 rounded-md bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
          />
        )}
        <Moon className="w-3.5 h-3.5 relative z-10" />
        {showLabels && <span className="relative z-10">Dark</span>}
      </button>
    </div>
  );
}
