import type { Metadata } from 'next';
import { SettingsClient } from '@/components/settings-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Settings',
  description:
    'Choose the active strategy, tune factor weights and thresholds, and manage your account.',
};

export default function SettingsPage() {
  return <SettingsClient />;
}
