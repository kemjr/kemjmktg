import { requireAdmin } from '@/lib/guard.js';
import TimeMaster from '@/components/TimeMaster.js';
export default async function P() { await requireAdmin(); return <TimeMaster />; }
