'use client';
import { useState } from 'react';
import { api, PageHead, Modal, Field, Stat, useLoad, useToast } from './ui.js';
import { fmtDate } from '@/lib/time.js';
import { fmtMoney, rateToCents } from '@/lib/payroll.js';

function InlineText({ value, onSave, num, testid, width }) {
  const [v, setV] = useState(value ?? '');
  const [last, setLast] = useState(value);
  if (value !== last) { setLast(value); setV(value ?? ''); }
  const commit = () => { if (String(v) !== String(value ?? '')) onSave(v); };
  return <input className="input sm" style={{ width, textAlign: num ? 'right' : 'left', fontVariantNumeric: 'tabular-nums' }} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setV(value ?? ''); e.target.blur(); } }} inputMode={num ? 'decimal' : undefined} data-testid={testid} />;
}

export default function VaMaster() {
  const { data, error, reload } = useLoad('/api/admin/users');
  const [modal, setModal] = useState(null); const [secret, setSecret] = useState(null); const [toast, node] = useToast();
  const users = data?.users || [];
  async function patch(u, body, msg) {
    try { const r = await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body }); if (r.tempPassword) setSecret({ user: r.user, pw: r.tempPassword, kind: 'reset' }); else toast(msg || 'Saved'); reload(); return r; }
    catch (e) { toast(e.message, true); reload(); }
  }
  async function reset(u) {
    if (!confirm(`Reset password for ${u.name}? Their current password stops working.`)) return;
    patch(u, { resetPassword: true });
  }
  return (
    <>
      {node}
      <PageHead icon="👥" title="VA Master List" sub="The VA roster. Edit a name or hourly rate inline (Enter or click away to save), or use Edit for every field." />
      <div className="stats">
        <Stat k="Active VAs" v={users.filter((u) => u.status === 'active').length} s={`${users.length} total`} />
      </div>
      <div className="toolbar"><span className="grow" /><button className="btn primary" onClick={() => setModal({ add: true })} data-testid="add-va">+ Add VA</button></div>
      {error && <div className="alert error">{error}</div>}
      {data && !users.length ? <div className="empty">No VAs yet. Click “Add VA” to create the first account.</div> : (
        <div className="table-wrap"><table className="t">
          <thead><tr><th>VA ID</th><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Start date</th><th className="num">Hourly rate ($)</th><th>Timezone</th><th>Notes</th><th /></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id} data-testid="va-row" data-vaid={u.vaId}>
              <td className="mono" data-testid="va-id"><b>{u.vaId}</b></td>
              <td><InlineText value={u.name} onSave={(v) => patch(u, { name: v })} testid="inline-name" width={160} /></td>
              <td className="mono muted">{u.username}</td>
              <td className="nowrap">{u.jobRole}</td>
              <td><span className={`pill ${u.status === 'active' ? 'good' : 'bad'}`}>{u.status}</span></td>
              <td className="muted" style={{ whiteSpace: 'nowrap' }}>{u.startDate ? fmtDate(u.startDate) : '—'}</td>
              <td className="num"><InlineText num value={u.payRate ?? ''} onSave={(v) => patch(u, { payRate: v })} testid="inline-rate" width={90} /></td>
              <td className="muted">{u.timezone || '—'}</td>
              <td className="wrap muted">{u.notes}</td>
              <td className="actions">
                <button className="btn sm" onClick={() => setModal(u)} data-testid="va-edit">Edit</button>
                <button className="btn sm" onClick={() => reset(u)} data-testid="va-reset">Reset password</button>
                <button className={`btn sm ${u.status === 'active' ? 'danger' : ''}`} onClick={() => patch(u, { status: u.status === 'active' ? 'inactive' : 'active' }, u.status === 'active' ? 'Deactivated' : 'Reactivated')} data-testid="va-toggle">{u.status === 'active' ? 'Deactivate' : 'Reactivate'}</button>
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
      {modal && <VaModal u={modal} onClose={() => setModal(null)} onSaved={(r) => { setModal(null); if (r?.tempPassword) setSecret({ user: r.user, pw: r.tempPassword, kind: 'new' }); else toast('Saved'); reload(); }} />}
      {secret && (
        <Modal title={secret.kind === 'new' ? 'VA created' : 'Password reset'} onClose={() => setSecret(null)}>
          <p>Temporary password for <b>{secret.user.name}</b> (<span className="mono">{secret.user.username}</span>). <b>Copy it now — it is not shown again.</b> Share it with the VA privately.</p>
          <div className="alert mono" data-testid="temp-password" style={{ fontSize: 18, userSelect: 'all' }}>{secret.pw}</div>
          <div className="btns"><button className="btn primary" onClick={() => setSecret(null)}>Done</button></div>
        </Modal>
      )}
    </>
  );
}

function VaModal({ u, onClose, onSaved }) {
  const adding = !!u.add;
  const [f, setF] = useState({ name: u.name || '', username: u.username || '', password: '', jobRole: u.jobRole || 'VA', startDate: u.startDate || '', payRate: u.payRate ?? '', timezone: u.timezone || '', notes: u.notes || '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try {
      const body = { ...f }; if (!adding) delete body.password;
      const r = await api(adding ? '/api/admin/users' : `/api/admin/users/${u.id}`, { method: adding ? 'POST' : 'PATCH', body });
      onSaved(r);
    } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title={adding ? 'Add VA' : `Edit ${u.vaId} — ${u.name}`} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert error">{err}</div>}
        {!adding && <Field label="VA ID (auto-generated)"><input className="input mono" value={u.vaId} readOnly disabled /></Field>}
        <div className="row2"><Field label="Name *"><input className="input" value={f.name} onChange={set('name')} required data-testid="va-name" /></Field><Field label="Username *"><input className="input mono" value={f.username} onChange={set('username')} required data-testid="va-username" /></Field></div>
        {adding && <Field label="Password (leave blank to auto-generate; min 8 chars)"><input className="input" type="text" autoComplete="off" value={f.password} onChange={set('password')} data-testid="va-password" /></Field>}
        <div className="row2"><Field label="Role"><input className="input" value={f.jobRole} onChange={set('jobRole')} /></Field><Field label="Hourly rate ($, optional — admin only)"><input className="input" inputMode="decimal" value={f.payRate} onChange={set('payRate')} data-testid="va-rate" /></Field></div>
        <div className="row2"><Field label="Start date"><input type="date" className="input" value={f.startDate} onChange={set('startDate')} /></Field><Field label="Timezone"><input className="input" value={f.timezone} onChange={set('timezone')} placeholder="e.g. Asia/Manila" /></Field></div>
        <Field label="Notes"><textarea className="input" rows={3} value={f.notes} onChange={set('notes')} /></Field>
        <div className="btns"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" data-testid="va-save">{adding ? 'Create VA' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}
