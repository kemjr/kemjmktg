import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc slug="spark-spy" icon="🕵️" title="Spark Spy" sub="Competitor Spark research." />; }
