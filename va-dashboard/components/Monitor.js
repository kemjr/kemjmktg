'use client';
import { useEffect, useState } from 'react';
import { PageHead, Stat, useLoad, useNow } from './ui.js';
import { fmtDateTime, fmtClock, fmtAgo } from '@/lib/time.js';
import { fmtHours } from '@/lib/payroll.js';

export default function Monitor() {
  const { data, error, reload } = useLoad('/api/admin/monitor');
  const now = useNow(1000);
  const [updated, setUpdated] = useState(Date.now());
  useEffect(() => { const i = setInterval(async () => { await reload(); setUpdated(Date.now()); }, 30000); return () => clearInterval(i); }, [reload]);
  const rows = data?.rows || [];
  const on = rows.filter((r) => r.clockedIn), off = rows.filter((r) => !r.clockedIn);
  return (
    <>
      <PageHead icon="📡" title="Monitor VAs" sub="Live status. Refreshes automatically every 30 seconds." />
      {error && <div className="alert error">{error}</div>}
      <div className="stats">
        <Stat id="stat-clocked-in" k="Clocked in now" v={on.length} s={`of ${rows.length} VAs`} />
        <Stat id="stat-total-hours" k="Total hours tracked today (ET)" v={data ? fmtHours(data.todayHours100) : '—'} s="completed shifts, all VAs" />
        <Stat k="Last refresh" v={new Date(updated).toLocaleTimeString('en-US', { timeZone: 'America/New_York' })} s="ET · auto 30s" />
      </div>
      <h2 className="section-title">🟢 Clocked in <span className="count">{on.length}</span></h2>
      {!on.length ? <div className="empty">Nobody is clocked in right now.</div> : (
        <div className="table-wrap"><table className="t" data-testid="monitor-in"><thead><tr><th>VA ID</th><th>VA</th><th>Since (ET)</th><th className="num">Running</th></tr></thead>
          <tbody>{on.map((r) => <tr key={r.id} data-testid="monitor-in-row"><td className="mono muted">{r.vaId}</td><td>{r.name}</td><td>{fmtDateTime(r.since)}</td><td className="num">{fmtClock(now - Date.parse(r.since))}</td></tr>)}</tbody></table></div>
      )}
      <h2 className="section-title">⚪ Clocked out <span className="count">{off.length}</span></h2>
      {!off.length ? <div className="muted">None.</div> : (
        <div className="table-wrap"><table className="t" data-testid="monitor-out"><thead><tr><th>VA ID</th><th>VA</th><th>Last clocked out (ET)</th><th>Last seen</th></tr></thead>
          <tbody>{off.map((r) => <tr key={r.id} data-testid="monitor-out-row"><td className="mono muted">{r.vaId}</td><td>{r.name}{r.accountStatus !== 'active' && <span className="pill bad" style={{ marginLeft: 8 }}>inactive</span>}</td><td>{r.lastClockOut ? fmtDateTime(r.lastClockOut) : '—'}</td><td className="muted">{fmtAgo(r.lastSeen, now)}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}
