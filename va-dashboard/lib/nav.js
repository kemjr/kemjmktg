// Sidebar definition (order matters). Items with va:true are the only ones VAs may see.
// Everything else is hidden from VAs AND blocked server-side (pages 404, APIs 403).
export const NAV = [
  { href: '/start-here', icon: '🚀', label: 'Start Here - Onboarding' },
  { href: '/time-bank', icon: '⏱️', label: 'Time Bank - VAs', va: true },
  { href: '/day-off', icon: '🌴', label: 'VA Day Off' },
  { href: '/spark-codes', icon: '⚡', label: 'Spark Codes', va: true },
  { href: '/winners', icon: '🏆', label: 'Winners Board', va: true },
  { href: '/display-cards', icon: '🃏', label: 'Display Cards' },
  { href: '/landing-pages', icon: '🛬', label: 'Landing Pages' },
  { href: '/spark-spy', icon: '🕵️', label: 'Spark Spy' },
  { href: '/business-center', icon: '🏢', label: 'Business Center' },
  { href: '/clip-library', icon: '🎬', label: 'Clip Library', children: [{ href: '/clip-library/background-videos', icon: '🎞️', label: 'Background Videos' }] },
  { href: '/telegram', icon: '💬', label: 'Team Telegram Chat' },
];
export const OPS = {
  label: 'Operations',
  items: [
    { href: '/ops/time-tracking', icon: '🗂️', label: 'Time Tracking - Master' },
    { href: '/ops/va-master-list', icon: '👥', label: 'VA Master List' },
    { href: '/ops/payroll', icon: '💵', label: 'Payroll Dashboard' },
    { href: '/ops/monitor', icon: '📡', label: 'Monitor VAs' },
  ],
};
export const navFor = (role) => (role === 'admin' ? NAV : NAV.filter((i) => i.va));
