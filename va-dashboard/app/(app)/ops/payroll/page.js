import { requireAdmin } from '@/lib/guard.js';
import Payroll from '@/components/Payroll.js';
export default async function P() { await requireAdmin(); return <Payroll />; }
