import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc slug="start-here" icon="🚀" title="Start Here - Onboarding" sub="Welcome! Read this first." />; }
