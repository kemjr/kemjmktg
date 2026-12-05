import { requireAdmin } from '@/lib/guard.js';
import CardsBoard from '@/components/CardsBoard.js';
export default async function P() { await requireAdmin(); return <CardsBoard coll="landing-pages" icon="🛬" title="Landing Pages" noun="landing page" sub="Green dot = Active (in use). Red dot = Inactive (retired)." />; }
