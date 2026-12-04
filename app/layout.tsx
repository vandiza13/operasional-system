import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import RegisterSW from './components/RegisterSW';
import { ThemeProvider } from './components/ThemeProvider';

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#F7F7F5',
};

export const metadata: Metadata = {
  title: "OPS Reimbursement",
  description: "Platform internal untuk manajemen klaim biaya operasional dan reimbursement karyawan",
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'OPS Reimbursement',
  },
  formatDetection: {
    telephone: false,
  },
};

const themeInitScript = `
(function(){
  try {
    var stored = localStorage.getItem('ops-theme');
    var isDark = stored === 'dark' || (!stored && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
      document.documentElement.classList.add('dark');
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', '#0C0C0B');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/icon-192x192.png" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} relative min-h-screen antialiased bg-canvas text-ink`}>
        <Script id="theme-init" strategy="beforeInteractive">
          {themeInitScript}
        </Script>
        <RegisterSW />
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
