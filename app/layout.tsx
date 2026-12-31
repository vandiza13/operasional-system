import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import RegisterSW from './components/RegisterSW';
import { ThemeProvider, type Theme } from './components/ThemeProvider';
import { MotionProvider, TopRouteProgress } from './components/MotionPrimitives';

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
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F7F5' },
    { media: '(prefers-color-scheme: dark)', color: '#0C0C0B' },
  ],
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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const savedTheme = cookieStore.get('ops-theme')?.value;
  const initialTheme: Theme = savedTheme === 'dark' ? 'dark' : 'light';

  return (
    <html
      lang="id"
      className={initialTheme === 'dark' ? 'dark' : undefined}
      suppressHydrationWarning
    >
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/icons/icon-192x192.png" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} relative min-h-screen antialiased bg-canvas text-ink`}>
        <RegisterSW />
        <ThemeProvider initialTheme={initialTheme}>
          <MotionProvider>
            <Suspense fallback={null}>
              <TopRouteProgress />
            </Suspense>
            {children}
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
