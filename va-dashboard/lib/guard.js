import { notFound, redirect } from 'next/navigation';
import { getSession } from './auth.js';
// Server-side guard for admin-only pages: VAs get a 404 (the route "does not exist" for them).
export async function requireAdmin() {
  const s = await getSession();
  if (!s) redirect('/login');
  if (s.role !== 'admin') notFound();
  return s;
}
