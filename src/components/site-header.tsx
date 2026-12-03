'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signIn, signOut } from 'next-auth/react';
import { Activity, LogOut, Shield, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/', label: 'Dashboard' },
  { href: '/watchlist', label: 'Watchlist' },
  { href: '/settings', label: 'Settings' },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { status, user, googleEnabled } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-2 px-3 py-2.5 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Activity className="h-4 w-4" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-sm font-semibold tracking-tight">CryptoScreener Pro</span>
              <span className="text-[10px] text-muted-foreground">
                Multi-factor swing screener · USD
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {status === 'authenticated' && user ? (
              <>
                <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
                  {user.image ? (
                    <img
                      src={user.image}
                      alt=""
                      className="h-6 w-6 rounded-full border border-border"
                    />
                  ) : (
                    <User className="h-4 w-4" />
                  )}
                  <span className="max-w-[140px] truncate">{user.name ?? user.email}</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => void signOut({ callbackUrl: '/' })}>
                  <LogOut className="mr-1.5 h-3.5 w-3.5" />
                  Sign out
                </Button>
              </>
            ) : null}

            {status === 'unauthenticated' && googleEnabled ? (
              <Button size="sm" onClick={() => void signIn('google', { callbackUrl: '/' })}>
                Sign in with Google
              </Button>
            ) : null}

            {status === 'unauthenticated' && !googleEnabled ? (
              <Badge variant="outline" className="gap-1 font-normal" title="Guest mode: watchlists and settings stay in this browser.">
                <Shield className="h-3 w-3" />
                Guest mode
              </Badge>
            ) : null}
          </div>
        </div>

        <nav className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-0.5 scrollbar-thin">
          {NAV.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
