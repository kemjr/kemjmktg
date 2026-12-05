import { bad, str, safeUrl } from './api.js';

const tags = (v) => {
  const a = Array.isArray(v) ? v : String(v || '').split(',');
  return [...new Set(a.map((t) => String(t).trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12);
};
const image = (v) => {
  const s = String(v || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s) && s.length <= 2000) return s;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s)) {
    if (s.length > 600000) bad('Image too large (max ~400 KB). Use a smaller image or an image URL.');
    return s;
  }
  bad('Image must be an http(s) URL or an uploaded image');
};
const req = (v, label) => { if (!v) bad(`${label} is required`); return v; };

// owner: 'user' (any signed-in user can add; owner/admin can edit/delete) | 'admin' (admin only writes)
export const COLLECTIONS = {
  spark: {
    key: 'c:spark', write: 'user', read: 'user',
    clean: (b) => ({ code: req(str(b.code, 300), 'Code'), name: str(b.name, 150), offer: str(b.offer, 150), geo: str(b.geo, 60), tags: tags(b.tags), notes: str(b.notes, 3000) }),
  },
  winners: {
    key: 'c:winners', write: 'user', read: 'user',
    clean: (b) => ({
      title: req(str(b.title, 150), 'Title'), offer: str(b.offer, 150), geo: str(b.geo, 60), sparkId: str(b.sparkId, 40),
      sparkCode: str(b.sparkCode, 300), link: safeUrl(b.link), thumbnail: image(b.thumbnail),
      metrics: str(b.metrics, 3000), why: str(b.why, 3000), tags: tags(b.tags),
    }),
  },
  'display-cards': { key: 'c:display-cards', write: 'admin', read: 'admin', clean: cardClean },
  'landing-pages': { key: 'c:landing-pages', write: 'admin', read: 'admin', clean: cardClean },
};
function cardClean(b, partial) {
  const o = { name: req(str(b.name ?? '', 150), 'Name'), image: image(b.image), link: safeUrl(b.link), notes: str(b.notes, 3000) };
  if (b.status !== undefined || !partial) {
    const st = b.status === undefined ? 'active' : b.status;
    if (!['active', 'inactive'].includes(st)) bad('Status must be active or inactive');
    o.status = st;
  }
  return o;
}

// For VAs: display name only in addedBy, plus a `mine` flag. Never return addedById or any payroll fields.
export function presentItem(item, session) {
  const mine = item.addedById === session.id;
  if (session.role === 'admin') return { ...item, mine };
  const { addedById, payRate, rateCents, owedCents, hours100, passwordHash, ...rest } = item;
  return { ...rest, addedBy: item.addedBy || '', mine };
}
