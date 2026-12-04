'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Toaster } from 'react-hot-toast';

export type Theme = 'light' | 'dark';

interface ThemeContextValue {
  theme: Theme;
  mounted: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  mounted: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

const STORAGE_KEY = 'ops-theme';

function applyThemeToDom(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0C0C0B' : '#F7F7F5');
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let resolved: Theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'dark' || stored === 'light') {
        resolved = stored;
      } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
        resolved = 'dark';
      }
    } catch {}
    applyThemeToDom(resolved);
    setThemeState(resolved);
    setMounted(true);
  }, []);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    applyThemeToDom(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  };

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider value={{ theme, mounted, setTheme, toggleTheme }}>
      <Toaster
        position="top-right"
        toastOptions={{
          style:
            theme === 'dark'
              ? {
                  background: '#22221E',
                  color: '#F3F3EE',
                  border: '1px solid #3B3B35',
                  borderRadius: '10px',
                  fontSize: '13px',
                  fontWeight: 600,
                  padding: '12px 16px',
                  boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
                }
              : {
                  background: '#141413',
                  color: '#FFFFFF',
                  borderRadius: '10px',
                  fontSize: '13px',
                  fontWeight: 600,
                  padding: '12px 16px',
                  boxShadow: '0 8px 24px rgba(20, 20, 19, 0.16)',
                },
        }}
      />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
