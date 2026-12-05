'use client';
import { useState } from 'react';
import { PageHead, Stat, useLoad, useNow } from './ui.js';
import { periodFor, shiftPeriod, todayKey, fmtDate, fmtDateTime, fmtDuration } from '@/lib/time.js';
import { fmtHours, fmtMoney } from '@/lib/payroll.js';
import { downloadCsv } from '@/lib/csv.js';

const TYPES = [['weekly', 'Weekly'], ['biweekly', 'Biweekly'], ['monthly', 'Monthly'], ['custom', 'Custom range']];
export default function Payroll() {
  const [type, setType] = useState('weekly'); const [anchor, setAnchor] = useState(todayKey());
  const [custom, setCustom] = useState({ from: todayKey(), to: todayKey() });
  const { from, to } = periodFor(type, anchor, custom);
  const valid = from && to && from <= to;
  const { data, error } = useLoad(valid ? `/api/admin/payroll?from=${from}&to=${to}` : '/api/admin/payroll?from=2000-01-01&to=2000-01-01', [from, to]);
  const now = useNow(30000);
  const rows = data?.rows || [], open = data?.open || [], total = data?.total;
  const stale = data && (data.from !== from || data.to !== to);

  function exportCsv() {
    downloadCsv(`payroll_${from}_to_${to}.csv`, [
      ['VA ID', 'Name', 'Hourly rate ($)', 'Tracked hours', 'Amount owed ($)', 'Period start', 'Period end'],
      ...rows.map((r) => [r.vaId, r.name, r.rateCents === null ? '' : (r.rateCents / 100).toFixed(2), fmtHours(r.hours100), r.owedCents === null ? '' : (r.owedCents / 100).toFixed(2), from, to]),
      ['TOTAL', '', '', fmtHours(total.hours100), (total.owedCents / 100).toFixed(2), from, to],
    ]);
  }
  return (
    <>
      <PageHead icon="💵" title="Payroll Dashboard" sub="Hours × hourly rate per VA for the selected pay period. Only completed shifts whose clock-in date (New York time) falls in the period are counted." />
      <div className="toolbar">
        <div className="segmented" aria-label="Pay period type">{TYPES.map(([k, l]) => <button key={k} className={type === k ? 'on' : ''} onClick={() => { if (k === 'custom') setCustom({ from, to }); setType(k); }} data-testid={`period-${k}`}>{l}</button>)}</div>
        {type !== 'custom' ? (
          <>
            <button className="btn" onClick={() => setAnchor(shiftPeriod(type, anchor, -1))} aria-label="Previous period" data-testid="period-prev">‹</button>
            <input type="date" className="input" value={anchor} onChange={(e) => e.target.value && setAnchor(e.target.value)} aria-label="Any date in period" data-testid="period-anchor" />
            <button className="btn" onClick={() => setAnchor(shiftPeriod(type, anchor, 1))} aria-label="Next period" data-testid="period-next">›</button>
          </>
        ) : (
          <><input type="date" className="input" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" data-testid="custom-from" /><span className="muted">to</span><input type="date" className="input" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" data-testid="custom-to" /></>
        )}
        <span className="grow" />
        <button className="btn" onClick={exportCsv} disabled={!total || !valid} data-testid="payroll-csv">⬇ Export CSV</button>
      </div>
      <div className="muted" style={{ marginBottom: 'var(--s4)' }} data-testid="period-label">Period: <b>{valid ? `${fmtDate(from)} → ${fmtDate(to)}` : 'invalid range'}</b></div>
      {error && <div className="alert error">{error}</div>}
      {!valid && <div className="alert warn">“From” must be on or before “To”.</div>}
      {total && !stale && valid && (
        <>
          <div className="stats">
            <Stat id="stat-total-hours" k="Total hours tracked" v={fmtHours(total.hours100)} s="completed shifts in period" />
            <Stat id="stat-total-owed" k="Total owed" v={fmtMoney(total.owedCents)} s={total.unrated ? `${total.unrated} VA(s) have hours but no rate` : 'hours × rate'} />
          </div>
          {!rows.length ? <div className="empty">No VAs yet.</div> : (
            <div className="table-wrap"><table className="t" data-testid="payroll-table">
              <thead><tr><th>VA ID</th><th>Name</th><th className="num">Hourly rate</th><th className="num">Tracked hours</th><th className="num">Amount owed</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.userId} data-testid="payroll-row" data-vaid={r.vaId}>
                  <td className="mono muted">{r.vaId}</td><td>{r.name}{r.status !== 'active' && <span className="pill bad" style={{ marginLeft: 8 }}>inactive</span>}</td>
                  <td className="num" data-testid="p-rate">{r.rateCents === null ? <span className="faint">not set</span> : fmtMoney(r.rateCents)}</td>
                  <td className="num" data-testid="p-hours">{fmtHours(r.hours100)}</td>
                  <td className="num" data-testid="p-owed">{fmtMoney(r.owedCents)}</td>
                </tr>))}</tbody>
              <tfoot><tr data-testid="payroll-total"><td colSpan={3}>Grand total</td><td className="num" data-testid="p-total-hours">{fmtHours(total.hours100)}</td><td className="num" data-testid="p-total-owed">{fmtMoney(total.owedCents)}</td></tr></tfoot>
            </table></div>
          )}
          <h2 className="section-title">Open shifts <span className="count">not counted — still clocked in</span></h2>
          {!open.length ? <div className="muted">None in this period.</div> : (
            <div className="table-wrap"><table className="t" data-testid="open-table"><thead><tr><th>VA ID</th><th>Name</th><th>Clocked in (ET)</th><th className="num">Running</th></tr></thead>
              <tbody>{open.map((o, i) => <tr key={i}><td className="mono muted">{o.vaId}</td><td>{o.name}</td><td>{fmtDateTime(o.in)}</td><td className="num">{fmtDuration(now - Date.parse(o.in))}</td></tr>)}</tbody></table></div>
          )}
        </>
      )}
    </>
  );
}
