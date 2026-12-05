'use client';
import { useState } from 'react';
import { api, Modal, Field, Stat, useToast, useLoad, useNow } from './ui.js';
import { fmtDateTime, durationMs, fmtDuration, etLocalToISO, isoToEtLocal } from '@/lib/time.js';
import { totalHours100, fmtHours } from '@/lib/payroll.js';
import { downloadCsv } from '@/lib/csv.js';

// Shared history table. admin=true: all VAs, VA filter, edit/add/delete. admin=false: the VA's own entries.
export default function TimeLog({ admin, refreshKey = 0 }) {
  const [userId, setUserId] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const qs = new URLSearchParams({ ...(userId && { userId }), ...(from && { from }), ...(to && { to }) }).toString();
  const { data, error, reload } = useLoad(`/api/time/entries?${qs}`, [refreshKey]);
  const usersRes = useLoad(admin ? '/api/admin/users' : '/api/time/status');
  const users = admin ? usersRes.data?.users || [] : [];
  const [edit, setEdit] = useState(null);
  const [toast, toastNode] = useToast();
  const now = useNow(30000);
  const entries = data?.entries || [];
  const total = totalHours100(entries);
  const open = entries.filter((e) => !e.out).length;

  function exportCsv() {
    downloadCsv(`time-log${from ? '_' + from : ''}${to ? '_to_' + to : ''}.csv`, [
      ['VA ID', 'VA', 'Clock in (America/New_York)', 'Clock out (America/New_York)', 'Duration (hours)', 'Status'],
      ...entries.map((e) => [e.vaId, e.name, fmtDateTime(e.in), e.out ? fmtDateTime(e.out) : '', (durationMs(e, now) / 3600000).toFixed(2), e.out ? 'Completed' : 'Open']),
    ]);
  }
  async function del(e) {
    if (!confirm(`Delete this entry for ${e.name}?`)) return;
    try { await api(`/api/admin/time/entries/${e.id}`, { method: 'DELETE' }); toast('Entry deleted'); reload(); } catch (x) { toast(x.message, true); }
  }
  return (
    <div data-testid="timelog">
      {toastNode}
      <div className="stats">
        <Stat id="stat-total-hours" k="Total hours tracked" v={fmtHours(total)} s={`${entries.length - open} completed ${entries.length - open === 1 ? 'entry' : 'entries'}${from || to ? ' · filtered' : ''}`} />
        {open > 0 && <Stat id="stat-open" k="Open shifts" v={open} s="running — not counted in hours" />}
      </div>
      <div className="toolbar">
        {admin && (
          <select className="select" value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="Filter by VA" data-testid="filter-va">
            <option value="">All VAs</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.vaId} · {u.name}</option>)}
          </select>
        )}
        <label className="muted">From</label><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" data-testid="filter-from" />
        <label className="muted">To</label><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" data-testid="filter-to" />
        {(userId || from || to) && <button className="btn ghost" onClick={() => { setUserId(''); setFrom(''); setTo(''); }}>Clear</button>}
        <span className="grow" />
        {admin && <button className="btn" onClick={() => setEdit({ add: true })} data-testid="add-entry">+ Add entry</button>}
        <button className="btn" onClick={exportCsv} data-testid="export-csv">⬇ Export CSV</button>
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && !entries.length ? <div className="empty">No time entries{from || to || userId ? ' for this filter' : ' yet'}.</div> : (
        <div className="table-wrap">
          <table className="t">
            <thead><tr>
              {admin && <><th>VA ID</th><th>VA</th></>}
              <th>Clock in (ET)</th><th>Clock out (ET)</th><th className="num">Duration</th><th className="num">Hours</th>{admin && <th />}
            </tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} data-testid="entry-row">
                  {admin && <><td className="mono muted">{e.vaId}</td><td>{e.name}</td></>}
                  <td>{fmtDateTime(e.in)}</td>
                  <td>{e.out ? fmtDateTime(e.out) : <span className="pill good">Clocked in</span>}</td>
                  <td className="num">{fmtDuration(durationMs(e, now))}</td>
                  <td className="num">{(durationMs(e, now) / 3600000).toFixed(2)}</td>
                  {admin && <td className="actions">
                    {e.editedBy && <span className="faint" title="Edited by admin" style={{ marginRight: 8 }}>edited</span>}
                    <button className="btn sm" onClick={() => setEdit(e)} data-testid="edit-entry">Edit</button>
                    <button className="btn sm danger" onClick={() => del(e)}>Delete</button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <EntryModal entry={edit} users={users} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast('Saved'); reload(); }} />}
    </div>
  );
}

function EntryModal({ entry, users, onClose, onSaved }) {
  const adding = !!entry.add;
  const [userId, setUserId] = useState(entry.userId || users[0]?.id || '');
  const [inn, setInn] = useState(isoToEtLocal(entry.in)); const [out, setOut] = useState(isoToEtLocal(entry.out));
  const [err, setErr] = useState('');
  async function save(e) {
    e.preventDefault(); setErr('');
    const body = { in: etLocalToISO(inn), out: out ? etLocalToISO(out) : null };
    try {
      if (adding) await api('/api/admin/time/entries', { method: 'POST', body: { ...body, userId } });
      else await api(`/api/admin/time/entries/${entry.id}`, { method: 'PATCH', body });
      onSaved();
    } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title={adding ? 'Add time entry' : `Edit entry — ${entry.name}`} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert error">{err}</div>}
        {adding && <Field label="VA"><select className="select" value={userId} onChange={(e) => setUserId(e.target.value)} required>{users.map((u) => <option key={u.id} value={u.id}>{u.vaId} · {u.name}</option>)}</select></Field>}
        <div className="row2">
          <Field label="Clock in (New York time, ET)"><input type="datetime-local" className="input" value={inn} onChange={(e) => setInn(e.target.value)} required data-testid="edit-in" /></Field>
          <Field label={`Clock out (ET)${!adding && !entry.out ? ' — blank = still clocked in' : ''}`}><input type="datetime-local" className="input" value={out} onChange={(e) => setOut(e.target.value)} data-testid="edit-out" /></Field>
        </div>
        <div className="btns"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" data-testid="save-entry">Save</button></div>
      </form>
    </Modal>
  );
}
