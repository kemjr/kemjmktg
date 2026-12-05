import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc slug="clip-library" icon="🎬" title="Clip Library" sub="Reusable clips. See Background Videos in the sidebar." />; }
