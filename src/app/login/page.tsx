import type { Metadata } from 'next';
import { LoginClient } from '@/components/login-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in with Google to sync your watchlist and preferences, or continue as a guest.',
};

export default function LoginPage() {
  return <LoginClient />;
}
