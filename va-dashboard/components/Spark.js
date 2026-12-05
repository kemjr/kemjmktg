'use client';
import { useState, useMemo } from 'react';
import { api, PageHead, Modal, Field, Chips, useLoad, useToast, useUser, copyText } from './ui.js';
import { fmtDate } from '@/lib/time.js';

export default function SparkCodes() {
  const user = useUser();
  const { data, error, reload } = useLoad('/api/c/spark');
  const [q, setQ] = useState(''); const [tag, setTag] = useState('');
  const [edit, setEdit] = useState(null); const [toast, node] = useToast();
  const items = data?.items || [];
  const allTags = useMemo(() => [...new Set(items.flatMap((i) => i.tags || []))].sort(), [items]);
  const shown = items.filter((i) => (!tag || i.tags?.includes(tag)) && (!q || [i.code, i.name, i.offer, i.geo, i.notes, i.addedBy, ...(i.tags || [])].join(' ').toLowerCase().includes(q.toLowerCase())));
  const can = (i) => user.role === 'admin' || i.mine;
  async function del(i) { if (!confirm('Delete this Spark code?')) return; try { await api(`/api/c/spark/${i.id}`, { method: 'DELETE' }); toast('Deleted'); reload(); } catch (e) { toast(e.message, true); } }
  async function copy(i) { await copyText(i.code); toast('Copied Spark code'); }
  return (
    <>
      {node}
      <PageHead icon="⚡" title="Spark Codes" sub="Store, search and copy Spark ad codes." />
      <div className="toolbar">
        <input className="input" style={{ width: 280 }} placeholder="Search codes, labels, offers, tags…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="spark-search" />
        <select className="select" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Filter by tag"><option value="">All tags</option>{allTags.map((t) => <option key={t}>{t}</option>)}</select>
        <span className="grow" />
        <button className="btn primary" onClick={() => setEdit({})} data-testid="spark-add">+ Add code</button>
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && !shown.length ? <div className="empty">{items.length ? 'No codes match your search.' : 'No Spark codes yet — add the first one.'}</div> : (
        <div className="table-wrap"><table className="t">
          <thead><tr><th>Code</th><th>Ad name / label</th><th>Offer</th><th>Geo</th><th>Tags</th><th>Notes</th><th>Added by</th><th>Date</th><th /></tr></thead>
          <tbody>{shown.map((i) => (
            <tr key={i.id} data-testid="spark-row">
              <td><span className="mono" data-testid="spark-code">{i.code}</span></td>
              <td>{i.name}</td><td>{i.offer}</td><td>{i.geo}</td>
              <td><Chips tags={i.tags} onClick={setTag} /></td>
              <td className="wrap muted">{i.notes}</td>
              <td className="muted">{i.addedBy}</td><td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.createdAt)}</td>
              <td className="actions">
                <button className="btn sm" onClick={() => copy(i)} data-testid="spark-copy">📋 Copy</button>
                {can(i) && <><button className="btn sm" onClick={() => setEdit(i)} data-testid="spark-edit">Edit</button><button className="btn sm danger" onClick={() => del(i)} data-testid="spark-delete">Delete</button></>}
              </td>
            </tr>))}</tbody>
        </table></div>
      )}
      {edit && <SparkModal item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast('Saved'); reload(); }} />}
    </>
  );
}

function SparkModal({ item, onClose, onSaved }) {
  const [f, setF] = useState({ code: item.code || '', name: item.name || '', offer: item.offer || '', geo: item.geo || '', tags: (item.tags || []).join(', '), notes: item.notes || '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try { await api(item.id ? `/api/c/spark/${item.id}` : '/api/c/spark', { method: item.id ? 'PATCH' : 'POST', body: f }); onSaved(); } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title={item.id ? 'Edit Spark code' : 'Add Spark code'} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert error">{err}</div>}
        <Field label="Spark code *"><input className="input mono" value={f.code} onChange={set('code')} required data-testid="f-code" /></Field>
        <Field label="Ad name / label"><input className="input" value={f.name} onChange={set('name')} data-testid="f-name" /></Field>
        <div className="row2"><Field label="Offer"><input className="input" value={f.offer} onChange={set('offer')} data-testid="f-offer" /></Field><Field label="Geo"><input className="input" value={f.geo} onChange={set('geo')} data-testid="f-geo" /></Field></div>
        <Field label="Tags (comma separated)"><input className="input" value={f.tags} onChange={set('tags')} data-testid="f-tags" /></Field>
        <Field label="Notes"><textarea className="input" rows={3} value={f.notes} onChange={set('notes')} /></Field>
        <div className="btns"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" data-testid="f-save">Save</button></div>
      </form>
    </Modal>
  );
}
