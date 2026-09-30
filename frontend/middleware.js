import { NextResponse } from 'next/server';

export function middleware(request) {
    const path = request.nextUrl.pathname;
    
    // Define which paths require authentication
    const isProtectedRoute = path.startsWith('/dashboard');
    
    // Check for a session cookie (this will be wired up fully when Backend Ticket #3 is merged)
    const hasToken = request.cookies.has('campuscore_session');

    // If they try to access a protected route without a token, bounce them to login
    if (isProtectedRoute && !hasToken) {
        return NextResponse.redirect(new URL('/login', request.url));
    }

    return NextResponse.next();
}

// Configure the middleware to only run on specific routes to save performance
export const config = {
    matcher: ['/dashboard/:path*'],
};