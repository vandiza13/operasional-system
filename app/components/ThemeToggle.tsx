'use client';

import { Sun, Moon } from 'lucide-react';
import { useTheme } from './ThemeProvider';

export default function ThemeToggle({ showLabels = false }: { showLabels?: boolean }) {
  const { theme, mounted, setTheme } = useTheme();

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
        className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
          theme === 'light'
            ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(20,20,19,0.08)]'
            : 'text-muted hover:text-ink'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
        {showLabels && <span>Light</span>}
      </button>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        title="Tema Gelap (Dark)"
        aria-pressed={theme === 'dark'}
        className={`inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
          theme === 'dark'
            ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,0.35)]'
            : 'text-muted hover:text-ink'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
        {showLabels && <span>Dark</span>}
      </button>
    </div>
  );
}
