import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions, isAuthConfigured } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const handler = NextAuth(authOptions);

type RouteContext = { params: { nextauth: string[] } };
type NextAuthHandler = (request: Request, context: unknown) => Promise<Response>;

async function route(request: Request, context: RouteContext): Promise<Response> {
  if (!isAuthConfigured) {
    const action = context.params.nextauth?.[0] ?? '';
    // Guests must be able to ask "is anybody signed in?" without an error.
    if (action === 'session') {
      return NextResponse.json({}, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    }
    if (action === 'providers' || action === 'csrf') {
      return NextResponse.json({}, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json(
      {
        error: {
          message:
            'Sign-in is not configured on this deployment. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, NEXTAUTH_SECRET and NEXTAUTH_URL for Google, or AUTH_DEV_LOGIN=1 (with NEXTAUTH_SECRET) for the email-only development sign-in. Guest mode is fully functional.',
          code: 'auth_not_configured',
        },
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return (handler as unknown as NextAuthHandler)(request, context);
}

export async function GET(request: Request, context: RouteContext) {
  return route(request, context);
}

export async function POST(request: Request, context: RouteContext) {
  return route(request, context);
}
