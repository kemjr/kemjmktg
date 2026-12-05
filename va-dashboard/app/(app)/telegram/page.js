import { requireAdmin } from '@/lib/guard.js';
import PageDoc from '@/components/PageDoc.js';
export default async function P() { await requireAdmin(); return <PageDoc linkMode slug="telegram" icon="💬" title="Team Telegram Chat" sub="Join the team chat." />; }
