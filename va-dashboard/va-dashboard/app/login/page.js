'use client';
import { useState } from 'react';
import { api } from '@/components/ui.js';

export default function Login() {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    const f = new FormData(e.target);
    try { await api('/api/auth/login', { method: 'POST', body: { username: f.get('username'), password: f.get('password') } }); window.location.href = '/'; }
    catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <div className="login">
      <img className="login-logo" src="/brand/kemj-logo-light.png" alt="KemJ Marketing" width={240} height={103} data-testid="login-logo" />
      <form className="box" onSubmit={submit}>
        <h1>Login</h1>
        {err && <div className="alert error" role="alert">{err}</div>}
        <div className="field"><label htmlFor="u">Username</label><input id="u" name="username" className="input" autoComplete="username" required autoFocus /></div>
        <div className="field"><label htmlFor="p">Password</label><input id="p" name="password" type="password" className="input" autoComplete="current-password" required /></div>
        <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
