import type { NextAuthOptions } from 'next-auth';
import { getServerSession } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { upsertUser } from '@/lib/db';
import { env, isGoogleAuthConfigured } from '@/lib/env';
import type { SessionUser } from '@/lib/types';

export { isGoogleAuthConfigured };

/**
 * NextAuth (Auth.js v4) configuration.
 *
 * Sessions use JWTs so that no Session/Account tables are required; the user
 * record itself is upserted on sign-in and is only used for watchlist and
 * preference storage. When Google is not configured the auth routes answer 503
 * and the whole app keeps working in guest mode.
 */
export const authOptions: NextAuthOptions = {
  secret: env.auth.secret ?? undefined,
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  providers: isGoogleAuthConfigured
    ? [
        GoogleProvider({
          clientId: env.auth.googleClientId as string,
          clientSecret: env.auth.googleClientSecret as string,
          authorization: {
            params: { prompt: 'select_account', access_type: 'online' },
          },
        }),
      ]
    : [],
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
  if (!isGoogleAuthConfigured) return null;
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
