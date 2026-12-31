'use client'

import { useState } from 'react';
import { logoutUser } from '@/app/actions/auth';
import { LogOut, Loader2 } from 'lucide-react';

export default function LogoutButton() {
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logoutUser();
      window.location.href = '/login';
    } catch {
      setIsLoggingOut(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={isLoggingOut}
      className={`btn-tactile w-full md:w-auto text-xs md:text-sm bg-surface text-body px-3.5 py-2 rounded-lg hover:bg-rose-50 dark:bg-rose-950/50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 hover:border-rose-200 dark:border-rose-800/70 dark:hover:border-rose-800/70 font-semibold transition-colors flex items-center justify-center gap-2 border border-line disabled:opacity-70 disabled:cursor-wait ${
        isLoggingOut ? 'btn-loading-sheen' : ''
      }`}
    >
      {isLoggingOut ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Keluar...</span>
        </>
      ) : (
        <>
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </>
      )}
    </button>
  );
}
