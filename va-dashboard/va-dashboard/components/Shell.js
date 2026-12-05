'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { navFor, OPS } from '@/lib/nav.js';
import { UserCtx, api } from './ui.js';

export default function Shell({ user, storeKind, children }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(path.startsWith('/clip-library'));
  const active = (h) => path === h;
  async function logout() { await api('/api/auth/logout', { method: 'POST', body: {} }); router.replace('/login'); router.refresh(); }
  const Item = ({ it, child }) => (
    <Link href={it.href} className={`nav-item ${child ? 'nav-child' : ''} ${active(it.href) ? 'active' : ''}`} data-nav={it.href}>
      <span className="ico">{it.icon}</span><span>{it.label}</span>
    </Link>
  );
  return (
    <UserCtx.Provider value={user}>
      <div className="app">
        <aside className="sidebar" aria-label="Sidebar">
          <div className="ws" data-testid="brand"><img className="ws-mark" src="/brand/kemj-monogram-light.png" alt="KJM" width={90} height={32} /><div className="ws-text"><b>KemJ Marketing</b><span>VA Workspace</span></div></div>
          {navFor(user.role).map((it) => it.children ? (
            <div key={it.href}>
              <div className={`nav-item ${active(it.href) ? 'active' : ''}`} data-nav={it.href}>
                <Link href={it.href} style={{ display: 'flex', gap: 8, color: 'inherit', flex: 1, textDecoration: 'none' }}><span className="ico">{it.icon}</span><span>{it.label}</span></Link>
                <button className={`chev ${open ? 'open' : ''}`} aria-label="Toggle Clip Library" aria-expanded={open} data-testid="clip-toggle" onClick={() => setOpen(!open)} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'inherit' }}>▶</button>
              </div>
              {open && it.children.map((c) => <Item key={c.href} it={c} child />)}
            </div>
          ) : <Item key={it.href} it={it} />)}
          {user.role === 'admin' && (
            <div data-testid="ops-section">
              <div className="nav-label">{OPS.label}</div>
              {OPS.items.map((it) => <Item key={it.href} it={it} />)}
            </div>
          )}
          <div className="spacer" />
          <div className="me">
            <b>{user.name}</b>
            {user.role === 'admin' ? 'Admin' : `VA · ${user.vaId}`}
            {storeKind && storeKind !== 'redis' && <div style={{ color: 'var(--warn)', marginTop: 4 }}>⚠ DEV-ONLY local store (not persistent)</div>}
            <div style={{ marginTop: 8 }}><button className="btn sm" onClick={logout}>Sign out</button></div>
          </div>
        </aside>
        <main className="main">{children}</main>
      </div>
    </UserCtx.Provider>
  );
}
