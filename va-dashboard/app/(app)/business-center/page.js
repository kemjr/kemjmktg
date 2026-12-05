import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc slug="business-center" icon="🏢" title="Business Center" sub="Accounts, tools and processes." />; }
