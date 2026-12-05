'use client';
import { useState, useEffect, useCallback } from 'react';
import { api, PageHead, useUser, useNow, useLoad, useToast } from './ui.js';
import TimeLog from './TimeLog.js';
import { fmtDateTime, fmtClock, durationMs } from '@/lib/time.js';

function ClockCard({ onChange }) {
  const [open, setOpen] = useState(undefined); const [busy, setBusy] = useState(false); const [toast, node] = useToast();
  const now = useNow(1000);
  const load = useCallback(async () => { const d = await api('/api/time/status'); setOpen(d.open); }, []);
  useEffect(() => { load().catch(() => {}); }, [load]);
  async function click() {
    setBusy(true);
    try { await api('/api/time/clock', { method: 'POST', body: { action: open ? 'out' : 'in' } }); await load(); onChange(); }
    catch (e) { toast(e.message, true); await load(); } finally { setBusy(false); }
  }
  if (open === undefined) return <div className="clock muted">Loading…</div>;
  return (
    <div className="clock" data-testid="clock-card">
      {node}
      <button className={`btn big ${open ? 'danger' : 'primary'}`} onClick={click} disabled={busy} data-testid="clock-btn">{open ? '⏹ Clock out' : '▶ Clock in'}</button>
      <div>
        <div style={{ fontSize: 16, fontWeight: 600 }} data-testid="clock-status">{open ? 'You are clocked in' : 'You are clocked out'}</div>
        <div className="muted">{open ? `Since ${fmtDateTime(open.in)}` : 'Press Clock in to start your shift'}</div>
      </div>
      {open && <div className="timer" style={{ marginLeft: 'auto' }} data-testid="clock-timer">{fmtClock(durationMs(open, now))}</div>}
    </div>
  );
}

function ClockedInNow() {
  const { data, reload } = useLoad('/api/admin/monitor');
  const now = useNow(1000);
  useEffect(() => { const i = setInterval(reload, 30000); return () => clearInterval(i); }, [reload]);
  const on = (data?.rows || []).filter((r) => r.clockedIn);
  return (
    <div style={{ marginBottom: 'var(--s5)' }} data-testid="clocked-in-now">
      <h2 className="section-title">Clocked in right now <span className="count">{on.length}</span></h2>
      {!on.length ? <div className="empty">Nobody is clocked in.</div> : (
        <div className="table-wrap"><table className="t"><thead><tr><th>VA ID</th><th>VA</th><th>Since (ET)</th><th className="num">Running</th></tr></thead>
          <tbody>{on.map((r) => <tr key={r.id} data-testid="live-row"><td className="mono muted">{r.vaId}</td><td>{r.name}</td><td>{fmtDateTime(r.since)}</td><td className="num">{fmtClock(now - Date.parse(r.since))}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

export default function TimeBank() {
  const user = useUser(); const [k, setK] = useState(0);
  const admin = user.role === 'admin';
  return (
    <>
      <PageHead icon="⏱️" title="Time Bank - VAs" sub={admin ? 'Live clock status and the full history log. Times shown in America/New_York (ET).' : 'Clock in and out here. Times shown in America/New_York (ET).'} />
      {admin ? <ClockedInNow /> : <ClockCard onChange={() => setK((x) => x + 1)} />}
      <h2 className="section-title">{admin ? 'History log' : 'My history'}</h2>
      <TimeLog admin={admin} refreshKey={k} />
    </>
  );
}
