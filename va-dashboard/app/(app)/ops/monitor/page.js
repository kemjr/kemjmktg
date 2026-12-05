import { requireAdmin } from '@/lib/guard.js';
import Monitor from '@/components/Monitor.js';
export default async function P() { await requireAdmin(); return <Monitor />; }
