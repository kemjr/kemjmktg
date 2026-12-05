import { requireAdmin } from '@/lib/guard.js';
import CardsBoard from '@/components/CardsBoard.js';
export default async function P() { await requireAdmin(); return <CardsBoard coll="display-cards" icon="🃏" title="Display Cards" noun="display card" sub="Green dot = Active (in use). Red dot = Inactive (retired)." />; }
