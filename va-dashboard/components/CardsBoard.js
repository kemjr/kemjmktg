'use client';
import { useState } from 'react';
import { api, PageHead, Modal, Field, StatusDot, useLoad, useToast, useUser } from './ui.js';

// One shared board for "Display Cards" and "Landing Pages" (coll = collection slug).
export default function CardsBoard({ coll, icon, title, sub, noun }) {
  const user = useUser(); const admin = user.role === 'admin';
  const { data, error, reload, setData } = useLoad(`/api/c/${coll}`);
  const [filter, setFilter] = useState('all'); const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null); const [toast, node] = useToast();
  const items = data?.items || [];
  const counts = { all: items.length, active: items.filter((i) => i.status === 'active').length, inactive: items.filter((i) => i.status === 'inactive').length };
  const shown = items.filter((i) => (filter === 'all' || i.status === filter) && (!q || [i.name, i.notes, i.link].join(' ').toLowerCase().includes(q.toLowerCase())));

  // Optimistic status toggle: flip immediately, roll back if the server refuses.
  async function toggle(i) {
    const next = i.status === 'active' ? 'inactive' : 'active';
    const patch = (st) => setData((d) => ({ ...d, items: d.items.map((x) => (x.id === i.id ? { ...x, status: st } : x)) }));
    patch(next);
    try { await api(`/api/c/${coll}/${i.id}`, { method: 'PATCH', body: { status: next } }); }
    catch (e) { patch(i.status); toast(`Couldn't change status: ${e.message}`, true); }
  }
  async function del(i) { if (!confirm(`Delete "${i.name}"?`)) return; try { await api(`/api/c/${coll}/${i.id}`, { method: 'DELETE' }); toast('Deleted'); reload(); } catch (e) { toast(e.message, true); } }
  return (
    <>
      {node}
      <PageHead icon={icon} title={title} sub={sub} />
      <div className="toolbar">
        <div className="segmented" role="tablist" aria-label="Status filter">
          {[['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)} data-testid={`filter-${k}`}>{l} <span className="faint">{counts[k]}</span></button>
          ))}
        </div>
        <input className="input" style={{ width: 240 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} data-testid="cards-search" />
        <span className="grow" />
        {admin && <button className="btn primary" onClick={() => setEdit({})} data-testid="card-add">+ Add {noun}</button>}
      </div>
      {error && <div className="alert error">{error}</div>}
      {data && !shown.length ? <div className="empty">{items.length ? 'Nothing matches this filter.' : `No ${title.toLowerCase()} yet.${admin ? '' : ' Admin adds them here.'}`}</div> : (
        <div className="grid">
          {shown.map((i) => (
            <div className="card" key={i.id} data-testid="board-card" data-status={i.status}>
              <div className="thumb" style={i.image ? { backgroundImage: `url("${i.image}")` } : undefined}>{!i.image && icon}</div>
              <div className="body">
                <h3>
                  <button className="dot-btn" disabled={!admin} onClick={() => toggle(i)} title={admin ? `Click to mark ${i.status === 'active' ? 'Inactive' : 'Active'}` : i.status === 'active' ? 'Active' : 'Inactive'} aria-label={`Status: ${i.status}`} data-testid="status-toggle"><StatusDot status={i.status} /></button>
                  <span data-testid="card-name">{i.name}</span>
                </h3>
                <div className="meta">{i.status === 'active' ? 'Active — in use' : 'Inactive — retired'}</div>
                {i.notes && <div className="kv pre">{i.notes}</div>}
              </div>
              <div className="foot">
                {i.link && <a className="btn sm" href={i.link} target="_blank" rel="noopener noreferrer">Open link ↗</a>}
                {admin && <><button className="btn sm" onClick={() => setEdit(i)} data-testid="card-edit">Edit</button><button className="btn sm danger" onClick={() => del(i)} data-testid="card-delete">Delete</button></>}
              </div>
            </div>))}
        </div>
      )}
      {edit && <CardModal coll={coll} noun={noun} item={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast('Saved'); reload(); }} />}
    </>
  );
}

// Resize an uploaded image client-side to keep the stored data URL small (~<150 KB).
function fileToDataUrl(file, max = 640) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => reject(new Error('Could not read that image'));
    img.src = url;
  });
}

function CardModal({ coll, noun, item, onClose, onSaved }) {
  const [f, setF] = useState({ name: item.name || '', image: item.image || '', link: item.link || '', notes: item.notes || '', status: item.status || 'active' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function upload(e) { const file = e.target.files?.[0]; if (!file) return; try { setF({ ...f, image: await fileToDataUrl(file) }); } catch (x) { setErr(x.message); } }
  async function save(e) {
    e.preventDefault();
    try { await api(item.id ? `/api/c/${coll}/${item.id}` : `/api/c/${coll}`, { method: item.id ? 'PATCH' : 'POST', body: f }); onSaved(); } catch (x) { setErr(x.message); }
  }
  const isData = f.image.startsWith('data:');
  return (
    <Modal title={item.id ? `Edit ${noun}` : `Add ${noun}`} onClose={onClose}>
      <form onSubmit={save}>
        {err && <div className="alert error">{err}</div>}
        <Field label="Name *"><input className="input" value={f.name} onChange={set('name')} required data-testid="c-name" /></Field>
        <Field label="Image URL"><input className="input" value={isData ? '' : f.image} placeholder={isData ? '(uploaded image)' : 'https://…'} onChange={set('image')} data-testid="c-image" /></Field>
        <Field label="…or upload an image"><input type="file" accept="image/*" onChange={upload} data-testid="c-upload" /></Field>
        {f.image && <div style={{ marginBottom: 12 }}><img src={f.image} alt="preview" style={{ maxHeight: 120, borderRadius: 6 }} /> <button type="button" className="btn sm ghost" onClick={() => setF({ ...f, image: '' })}>Remove image</button></div>}
        <Field label="Link"><input className="input" value={f.link} onChange={set('link')} placeholder="https://" data-testid="c-link" /></Field>
        <Field label="Notes"><textarea className="input" rows={3} value={f.notes} onChange={set('notes')} data-testid="c-notes" /></Field>
        <Field label="Status"><select className="select" value={f.status} onChange={set('status')} data-testid="c-status"><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
        <div className="btns"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn primary" data-testid="c-save">Save</button></div>
      </form>
    </Modal>
  );
}
