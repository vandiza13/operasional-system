import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { decrypt } from '@/lib/session-crypto';

const SUPER_ADMIN_ONLY_PATHS = [
  '/admin/users',
  '/admin/categories',
  '/admin/branches',
  '/admin/ledger',
  '/admin/manage',
  '/admin/audit',
  '/admin/reset',
  '/reset',
];

function isSuperAdminPath(pathname: string): boolean {
  return SUPER_ADMIN_ONLY_PATHS.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const sessionCookie = request.cookies.get('session');
  let session = null;

  if (sessionCookie) {
    session = await decrypt(sessionCookie.value);
  }

  const { pathname } = request.nextUrl;

  // Protect Super Admin-only routes first
  if (isSuperAdminPath(pathname)) {
    if (!session) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    if (session.userRole !== 'SUPER_ADMIN') {
      const fallback = session.userRole === 'ADMIN' ? '/admin' : '/submit';
      return NextResponse.redirect(new URL(fallback, request.url));
    }
  }

  // Protect /admin routes
  if (pathname.startsWith('/admin')) {
    if (!session) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    if (session.userRole !== 'ADMIN' && session.userRole !== 'SUPER_ADMIN') {
      return NextResponse.redirect(new URL('/submit', request.url));
    }
  }

  // Protect /submit routes
  if (pathname.startsWith('/submit')) {
    if (!session) {
      return NextResponse.redirect(new URL('/login', request.url));
    }
    if (session.userRole === 'ADMIN' || session.userRole === 'SUPER_ADMIN') {
      return NextResponse.redirect(new URL('/admin', request.url));
    }
  }

  // Redirect root to login or appropriate dashboard
  if (pathname === '/') {
    if (!session) {
      return NextResponse.redirect(new URL('/login', request.url));
    } else if (session.userRole === 'ADMIN' || session.userRole === 'SUPER_ADMIN') {
      return NextResponse.redirect(new URL('/admin', request.url));
    } else {
      return NextResponse.redirect(new URL('/submit', request.url));
    }
  }

  // Block logged-in users from /login
  if (pathname === '/login' && session) {
    if (session.userRole === 'ADMIN' || session.userRole === 'SUPER_ADMIN') {
      return NextResponse.redirect(new URL('/admin', request.url));
    } else {
      return NextResponse.redirect(new URL('/submit', request.url));
    }
  }

  // Protect /profile
  if (pathname.startsWith('/profile') && !session) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons|screenshots|offline.html|\\.well-known).*)',
  ],
};
