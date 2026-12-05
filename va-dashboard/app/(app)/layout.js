import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth.js';
import { getStore } from '@/lib/store.js';
import Shell from '@/components/Shell.js';

export const dynamic = 'force-dynamic';
export default async function AppLayout({ children }) {
  const user = await getSession();
  if (!user) redirect('/login');
  return <Shell user={user} storeKind={user.role === 'admin' ? getStore().kind : undefined}>{children}</Shell>;
}
