'use client';
import { useState } from 'react';
import { api, PageHead, useLoad, useUser, useToast } from './ui.js';
import { mdToHtml } from '@/lib/md.js';
import { fmtDateTime } from '@/lib/time.js';

// Simple editable markdown page. Admin edits, VAs view. slug=telegram also holds a link.
export default function PageDoc({ slug, icon, title, sub, linkMode }) {
  const user = useUser(); const admin = user.role === 'admin';
  const { data, error, reload } = useLoad(`/api/pages/${slug}`);
  const [editing, setEditing] = useState(false); const [content, setContent] = useState(''); const [link, setLink] = useState('');
  const [toast, node] = useToast();
  const page = data?.page;
  async function save() {
    try { await api(`/api/pages/${slug}`, { method: 'PUT', body: { content, link } }); setEditing(false); toast('Saved'); reload(); } catch (e) { toast(e.message, true); }
  }
  return (
    <>
      {node}
      <PageHead icon={icon} title={title} sub={sub} />
      {error && <div className="alert error">{error}</div>}
      {linkMode && (
        <div className="clock" data-testid="telegram-card">
          {page?.link ? <a className="btn primary big" href={page.link} target="_blank" rel="noopener noreferrer" data-testid="telegram-link">💬 Open Team Telegram Chat</a> : <span className="muted">No chat link set yet.{admin ? ' Add it below.' : ' Ask the admin.'}</span>}
        </div>
      )}
      {!editing && page && (page.content ? <div className="prose" data-testid="page-content" dangerouslySetInnerHTML={{ __html: mdToHtml(page.content) }} /> : !linkMode && <div className="empty">This page is empty.{admin ? ' Click Edit to add content.' : ''}</div>)}
      {admin && !editing && <div style={{ marginTop: 24 }}><button className="btn" onClick={() => { setContent(page?.content || ''); setLink(page?.link || ''); setEditing(true); }} data-testid="page-edit">✏️ Edit {linkMode ? 'link / content' : 'page'}</button>{page?.updatedAt && <span className="faint" style={{ marginLeft: 12 }}>Last edited {fmtDateTime(page.updatedAt)} by {page.updatedBy}</span>}</div>}
      {admin && editing && (
        <div style={{ maxWidth: 760 }}>
          {linkMode && <div className="field"><label>Telegram chat link</label><input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://t.me/…" data-testid="telegram-input" /></div>}
          <div className="field"><label>Content (Markdown: # headings, **bold**, - lists, [text](https://link))</label><textarea className="input" rows={14} value={content} onChange={(e) => setContent(e.target.value)} data-testid="page-textarea" style={{ fontFamily: 'var(--mono)' }} /></div>
          <button className="btn primary" onClick={save} data-testid="page-save">Save</button> <button className="btn" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      )}
    </>
  );
}
