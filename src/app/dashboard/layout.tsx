import type { Metadata } from 'next';
import { HostShell } from '@/components/host/shell';

export const metadata: Metadata = { title: { default: 'Your events', template: '%s' }, robots: { index: false } };

export default function DashboardLayout({ children }: LayoutProps<'/dashboard'>) {
  return <HostShell>{children}</HostShell>;
}
