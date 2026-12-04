import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import { z } from 'zod';
import { upsertUser } from '@/lib/db';
import {
  env,
  isAuthConfigured,
  isDevLoginEnabled,
  isGoogleAuthConfigured,
} from '@/lib/env';
import type { SessionUser } from '@/lib/types';

export { isAuthConfigured, isDevLoginEnabled, isGoogleAuthConfigured };

const emailSchema = z.string().email().max(160);

const providers: NextAuthOptions['providers'] = [];

if (isGoogleAuthConfigured) {
  providers.push(
    GoogleProvider({
      clientId: env.auth.googleClientId as string,
      clientSecret: env.auth.googleClientSecret as string,
      authorization: {
        params: { prompt: 'select_account', access_type: 'online' },
      },
    }),
  );
}

/**
 * Email-only development sign-in.
 *
 * Enabled solely by `AUTH_DEV_LOGIN=1` and meant for previews where Google
 * OAuth is not configured yet: it lets the Prisma-backed watchlist, preferences
 * and merge-on-sign-in be exercised end to end. It has no password, so it must
 * never be enabled on a public production deployment.
 */
if (isDevLoginEnabled) {
  providers.push(
    CredentialsProvider({
      id: 'dev-login',
      name: 'Development sign-in',
      credentials: {
        email: { label: 'Email', type: 'email', placeholder: 'you@example.com' },
      },
      async authorize(credentials) {
        const raw = String(credentials?.email ?? '').trim().toLowerCase();
        const parsed = emailSchema.safeParse(raw);
        if (!parsed.success) return null;
        const email = parsed.data;
        const name = email.split('@')[0] || 'Dev user';
        // Best effort: without a database the session still works and the
        // watchlist falls back to localStorage.
        const dbUser = await upsertUser({ email, name });
        return { id: dbUser?.id ?? `dev:${email}`, email, name, image: null };
      },
    }),
  );
}

/**
 * NextAuth needs at least one provider to build its handler. When nothing is
 * configured a rejecting stub keeps the module importable; the route handler
 * answers 503 before NextAuth is ever reached.
 */
if (providers.length === 0) {
  providers.push(
    CredentialsProvider({
      id: 'unconfigured',
      name: 'Sign-in is not configured',
      credentials: {},
      async authorize() {
        return null;
      },
    }),
  );
}

/**
 * NextAuth (Auth.js v4) configuration.
 *
 * Sessions use JWTs so that no Session/Account tables are required; the user
 * record itself is upserted on sign-in and is only used for watchlist and
 * preference storage. When nothing is configured the auth routes answer 503 and
 * the whole app keeps working in guest mode.
 */
export const authOptions: NextAuthOptions = {
  secret: env.auth.secret ?? undefined,
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  providers,
  pages: {
    signIn: '/login',
    error: '/login',
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      const email =
        user?.email ?? (profile as { email?: string | null } | undefined)?.email ?? null;
      if (email && account?.provider === 'google') {
        // Best effort only — a missing database must not block sign-in.
        await upsertUser({
          email,
          name: user.name ?? null,
          image: user.image ?? null,
        });
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) token.email = user.email;
      if (user?.name) token.name = user.name;
      if (user?.image) token.picture = user.image;
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        if (typeof token.email === 'string') session.user.email = token.email;
        if (typeof token.name === 'string') session.user.name = token.name;
        if (typeof token.picture === 'string') session.user.image = token.picture;
      }
      return session;
    },
  },
  debug: false,
};

/** Current signed-in user, or `null` for guests / unconfigured auth. */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (!isAuthConfigured) return null;
  try {
    const session = await getServerSession(authOptions);
    const email = session?.user?.email ?? null;
    if (!email) return null;
    return {
      email,
      name: session?.user?.name ?? null,
      image: session?.user?.image ?? null,
    };
  } catch {
    return null;
  }
}
