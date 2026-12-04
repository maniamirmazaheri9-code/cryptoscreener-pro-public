'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { LogIn, Shield, UserCircle2 } from 'lucide-react';
import { signIn, signOut } from 'next-auth/react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/use-auth';
import { useWatchlist } from '@/hooks/use-watchlist';

export function LoginClient() {
  const { status, user, googleEnabled, devLoginEnabled, databaseEnabled } = useAuth();
  const watchlist = useWatchlist();
  const [email, setEmail] = useState('');
  const [devBusy, setDevBusy] = useState(false);
  const [devError, setDevError] = useState<string | null>(null);

  async function handleDevSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDevError(null);
    setDevBusy(true);
    try {
      // `redirect: false` keeps the flow on the current origin, so it works on
      // any preview host without depending on NEXTAUTH_URL being set.
      const result = await signIn('dev-login', { email, redirect: false });
      if (!result || result.error) {
        setDevError('That email address was rejected. Check the format and try again.');
        return;
      }
      window.location.assign('/');
    } catch {
      setDevError(
        'Sign-in failed. The server needs a NEXTAUTH_SECRET before any session can be created.',
      );
    } finally {
      setDevBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserCircle2 className="h-4 w-4 text-primary" />
            Account
          </CardTitle>
          <CardDescription>
            Sign in with Google to sync your watchlist and preferences across devices. Guest mode is
            fully functional without an account.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-3">
          {status === 'loading' ? (
            <p className="text-xs text-muted-foreground">Checking sign-in status…</p>
          ) : null}

          {status === 'authenticated' && user ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 rounded-lg border border-border p-2">
                {user.image ? (
                  <img src={user.image} alt="" className="h-8 w-8 rounded-full" />
                ) : (
                  <UserCircle2 className="h-8 w-8 text-muted-foreground" />
                )}
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium">{user.name ?? 'Signed in'}</p>
                  <p className="truncate text-[10px] text-muted-foreground">{user.email}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                <Badge variant="outline" className="font-normal">
                  {watchlist.count} watched coins
                </Badge>
                <Badge variant={databaseEnabled ? 'bull' : 'warn'} className="font-normal">
                  {databaseEnabled ? 'Database connected' : 'Database unavailable'}
                </Badge>
              </div>
              <div className="flex gap-2">
                <Button asChild size="sm" variant="outline">
                  <Link href="/watchlist">Open watchlist</Link>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void signOut({ callbackUrl: '/' })}>
                  Sign out
                </Button>
              </div>
            </div>
          ) : null}

          {status === 'unauthenticated' ? (
            <div className="space-y-3">
              {googleEnabled ? (
                <Button onClick={() => void signIn('google', { callbackUrl: '/' })} className="w-full">
                  <LogIn className="mr-2 h-4 w-4" />
                  Continue with Google
                </Button>
              ) : (
                <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-medium">
                    <Shield className="h-4 w-4 text-warn" />
                    Google sign-in is not configured on this deployment
                  </p>
                  <p className="text-[10px] leading-relaxed text-muted-foreground">
                    Set <code className="font-mono">GOOGLE_CLIENT_ID</code>,{' '}
                    <code className="font-mono">GOOGLE_CLIENT_SECRET</code>,{' '}
                    <code className="font-mono">NEXTAUTH_SECRET</code> and{' '}
                    <code className="font-mono">NEXTAUTH_URL</code> to enable it. Everything else
                    works in guest mode, with the watchlist stored in this browser.
                  </p>
                </div>
              )}

              {devLoginEnabled ? (
                <form
                  onSubmit={handleDevSignIn}
                  className="space-y-2 rounded-lg border border-dashed border-warn/50 bg-warn/5 p-3"
                >
                  <p className="flex items-center gap-1.5 text-xs font-medium">
                    <Shield className="h-4 w-4 text-warn" />
                    Development sign-in (email only)
                  </p>
                  <p className="text-[10px] leading-relaxed text-muted-foreground">
                    Enabled by <code className="font-mono">AUTH_DEV_LOGIN=1</code>. There is no
                    password: anyone who can reach this deployment can sign in with any address, so
                    keep it off on a public site. It exists so the database-backed watchlist and
                    preferences can be demonstrated before Google OAuth is configured.
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="you@example.com"
                      aria-label="Email for development sign-in"
                      autoComplete="email"
                    />
                    <Button type="submit" size="sm" disabled={devBusy || email.trim().length === 0}>
                      {devBusy ? 'Signing in…' : 'Sign in'}
                    </Button>
                  </div>
                  {devError ? <p className="text-[10px] text-bear">{devError}</p> : null}
                </form>
              ) : null}

              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Signing in only stores your watchlist and preferences. No trading, wallet or payment
                access is requested.
              </p>
            </div>
          ) : null}

          <Button asChild size="sm" variant="outline" className="w-full">
            <Link href="/">Continue as guest</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
