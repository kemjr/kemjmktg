import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc slug="background-videos" icon="🎞️" title="Background Videos" sub="Clip Library › Background Videos" />; }
