'use client';
import { useEffect, useState, useCallback, createContext, useContext } from 'react';

export async function api(path, opts = {}) {
  const res = await fetch(path, {
    method: opts.method || 'GET', cache: 'no-store',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}

export const UserCtx = createContext(null);
export const useUser = () => useContext(UserCtx);

export function PageHead({ icon, title, sub, children }) {
  return (
    <div className="page-head">
      <div className="icon">{icon}</div>
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
      {children}
    </div>
  );
}
export function Stat({ k, v, s, id }) {
  return (<div className="stat" data-testid={id}><div className="k">{k}</div><div className="v">{v}</div>{s && <div className="s">{s}</div>}</div>);
}
export function Modal({ title, children, onClose }) {
  useEffect(() => { const h = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}><h2>{title}</h2>{children}</div>
    </div>
  );
}
export function Field({ label, children }) { return (<div className="field"><label>{label}</label>{children}</div>); }
const hashColor = (t) => [...t].reduce((a, c) => a + c.charCodeAt(0), 0) % 6;
export function Chips({ tags = [], onClick }) {
  return <>{tags.map((t) => <span key={t} className={`chip c${hashColor(t)}`} style={onClick ? { cursor: 'pointer' } : undefined} onClick={onClick ? () => onClick(t) : undefined}>{t}</span>)}</>;
}
export function useToast() {
  const [t, setT] = useState(null);
  const show = useCallback((msg, err) => { setT({ msg, err }); setTimeout(() => setT(null), 3500); }, []);
  const node = t ? <div className={`toast ${t.err ? 'err' : ''}`} role="status">{t.msg}</div> : null;
  return [show, node];
}
export function StatusDot({ status }) { return <span className={`dot ${status}`} aria-label={status} title={status === 'active' ? 'Active' : 'Inactive'} />; }
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(i); }, [ms]);
  return now;
}
export function useLoad(path, deps = []) {
  const [data, setData] = useState(null); const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try { setData(await api(path)); setError(''); } catch (e) { setError(e.message); }
  }, [path]); // eslint-disable-line
  useEffect(() => { reload(); }, [reload, ...deps]); // eslint-disable-line
  return { data, error, reload, setData };
}
export function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).catch(() => fallback(text));
  fallback(text); return Promise.resolve();
}
function fallback(text) {
  const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch {} t.remove();
}
