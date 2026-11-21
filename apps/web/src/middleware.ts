import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

/** Staff pages need a session cookie. Login itself stays public. */
export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!pathname.startsWith('/admin') || pathname.startsWith('/admin/login')) {
    return NextResponse.next();
  }
  if (request.cookies.get('rf_session')?.value) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/admin/login';
  url.search = '';
  url.searchParams.set('next', `${pathname}${search}`);
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/admin/:path*'] };
