import { requireAdmin } from '@/lib/guard.js';
import VaMaster from '@/components/VaMaster.js';
export default async function P() { await requireAdmin(); return <VaMaster />; }
