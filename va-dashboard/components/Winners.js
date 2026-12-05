'use client';
import { useState, useMemo } from 'react';
import { api, PageHead, Modal, Field, Chips, useLoad, useToast, useUser, copyText } from './ui.js';
import { fmtDate } from '@/lib/time.js';

export default function Winners() {
  const user = useUser();
  const { data, error, reload } = useLoad('/api/c/winners');
  const spark = useLoad('/api/c/spark');
  const [q, setQ] = useState(''); const [edit, setEdit] = useState(null); const [toast, node] = useToast();
  const items = data?.items || []; const sparks = spark.data?.items || [];
  const codeOf = (w) => (w.sparkId && sparks.find((s) => s.id === w.sparkId)?.code) || w.sparkCode;
  const shown = items.filter((w) => !q || [w.title, w.offer, w.geo, w.why, w.metrics, w.addedBy, codeOf(w), ...(w.tags || [])].join(' ').toLowerCase().includes(q.toLowerCase()));
  const can = (w) => user.role === 'admin' || w.mine;
  async function del(w) { if (!confirm('Delete this winner?')) return; try { await api(`/api/c/winners/${w.id}`, { method: 'DELETE' }); toast('Deleted'); reload(); } catch (e) { toast(e.message, true); } }
  return (
    <>
      {node}
      <PageHead icon="🏆" title="Winners Board" sub="Winning ads to reference. Everyone can view and add; edits are limited to the person who added a card (and admin)." />
      <div className="toolbar">
        <input className="input" style={{ width: 280 }} placeholder="Search winners…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="winner-search" />
        <span className="grow" />
        <button className="btn primary" onClick={() => setEdit({})} data-testid="winner-add">+ Add winner</button>
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && !shown.length ? <div className="empty">{items.length ? 'No winners match.' : 'No winners yet — add the first one.'}</div> : (
        <div className="grid">
          {shown.map((w) => (
            <div className="card" key={w.id} data-testid="winner-card">
              <div className="thumb" style={w.thumbnail ? { backgroundImage: `url("${w.thumbnail}")` } : undefined}>{!w.thumbnail && '🏆'}</div>
              <div className="body">
                <h3>{w.title}</h3>
                <div className="meta">{[w.offer, w.geo].filter(Boolean).join(' · ') || '—'}</div>
                {codeOf(w) && <div className="kv"><b>Spark code</b><span className="mono">{codeOf(w)}</span> <button className="btn sm ghost" onClick={() => { copyText(codeOf(w)); toast('Copied Spark code'); }}>📋</button></div>}
                {w.metrics && <div className="kv"><b>Metrics</b><span className="pre">{w.metrics}</span></div>}
                {w.why && <div className="kv"><b>Why it won</b><span className="pre">{w.why}</span></div>}
                <div><Chips tags={w.tags} /></div>
              </div>
              <div className="foot">
                {w.link && <a className="btn sm" href={w.link} target="_blank" rel="noopener noreferrer">Open link ↗</a>}
                {can(w) && <><button className="btn sm" onClick={() => setEdit(w)} data-testid="winner-edit">Edit</button><button className="btn sm danger" onClick={() => del(w)}>Delete</button></>}
                <span className="faint" style={{ marginLeft: 'auto', fontSize: 12 }} data-testid="winner-by">Added by {w.addedBy} · {fmtDate(w.createdAt)}</span>
              </div>
            </div>))}
        </div>
      )}
      {edit && <WinnerModal item={edit} sparks={sparks} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast('Saved'); reload(); }} />}
    </>
  );
}

function WinnerModal({ item, sparks, onClose, onSaved }) {
  const [f, setF] = useState({ title: item.title || '', offer: item.offer || '', geo: item.geo || '', sparkId: item.sparkId || '', sparkCode: item.sparkCode || '', link: item.link || '', thumbnail: item.thumbnail || '', metrics: item.metrics || '', why: item.why || '', tags: (item.tags || []).join(', ') });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    try { await api(item.id ? `/api/c/winners/${item.id}` : '/api/c/winners', { method: item.id ? 'PATCH' : 'POST', body: f }); onSaved(); } catch (x) { setErr(x.message); }
  }
  return (
    <Modal title={item.id ? 'Edit winner' : 'Add winner'} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert error">{err}</div>}
        <Field label="Title *"><input className="input" value={f.title} onChange={set('title')} required data-testid="w-title" /></Field>
        <div className="row2"><Field label="Offer"><input className="input" value={f.offer} onChange={set('offer')} data-testid="w-offer" /></Field><Field label="Geo"><input className="input" value={f.geo} onChange={set('geo')} data-testid="w-geo" /></Field></div>
        <Field label="Link to a Spark Codes entry (optional)">
          <select className="select" value={f.sparkId} onChange={set('sparkId')} data-testid="w-sparkid"><option value="">— none —</option>{sparks.map((s) => <option key={s.id} value={s.id}>{s.code}{s.name ? ` · ${s.name}` : ''}</option>)}</select>
        </Field>
        <Field label="…or type a Spark code"><input className="input mono" value={f.sparkCode} onChange={set('sparkCode')} data-testid="w-sparkcode" /></Field>
        <div className="row2"><Field label="Link (ad / video URL)"><input className="input" value={f.link} onChange={set('link')} placeholder="https://" /></Field><Field label="Thumbnail image URL"><input className="input" value={f.thumbnail} onChange={set('thumbnail')} placeholder="https://" /></Field></div>
        <Field label="Metrics notes"><textarea className="input" rows={2} value={f.metrics} onChange={set('metrics')} data-testid="w-metrics" /></Field>
        <Field label="Why it won"><textarea className="input" rows={2} value={f.why} onChange={set('why')} data-testid="w-why" /></Field>
        <Field label="Tags (comma separated)"><input className="input" value={f.tags} onChange={set('tags')} /></Field>
        <div className="btns"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" data-testid="w-save">Save</button></div>
      </form>
    </Modal>
  );
}
