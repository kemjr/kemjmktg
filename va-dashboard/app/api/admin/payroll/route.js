import { route, json, bad } from '@/lib/api.js';
import { getStore } from '@/lib/store.js';
import { computePayroll } from '@/lib/payroll.js';

export const GET = route({ auth: 'admin' }, async ({ url }) => {
  const from = url.searchParams.get('from') || '', to = url.searchParams.get('to') || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) bad('Valid from/to dates required');
  const s = getStore();
  const [users, entries] = await Promise.all([s.hgetall('users'), s.hgetall('entries')]);
  return json(computePayroll(Object.values(users), Object.values(entries), from, to));
});
