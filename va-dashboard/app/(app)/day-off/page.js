import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc slug="day-off" icon="🌴" title="VA Day Off" sub="Admin notes on days off. VAs do not see this page." />; }
