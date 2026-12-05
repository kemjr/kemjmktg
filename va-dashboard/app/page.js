import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth.js';

export const dynamic = 'force-dynamic';
export default async function Home() {
  const s = await getSession();
  if (!s) redirect('/login');
  redirect(s.role === 'admin' ? '/start-here' : '/time-bank');
}
