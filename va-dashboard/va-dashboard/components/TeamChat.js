'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { api, PageHead, useToast, copyText } from './ui.js';
import { fmtChatTime, fmtDateTime } from '@/lib/time.js';

const POLL_MS = 4000;

function LinkPanel({ link, tgOn, botUsername }) {
  const [code, setCode] = useState(null); const [busy, setBusy] = useState(false); const [toast, node] = useToast();
  async function getCode() {
    setBusy(true);
    try { setCode(await api('/api/chat/link', { method: 'POST', body: {} })); } catch (e) { toast(e.message, true); } finally { setBusy(false); }
  }
  if (!tgOn) return null;
  if (link) return <div className="chat-link" data-testid="tg-linked">✅ Telegram linked{link.tgUsername ? <> as <b>@{link.tgUsername}</b></> : link.tgName ? <> as <b>{link.tgName}</b></> : null}. Your Telegram messages show your dashboard name.</div>;
  return (
    <div className="chat-link" data-testid="tg-link-panel">
      {node}
      {!code ? (
        <><span>Link your Telegram so your group messages show your name and VA ID here.</span>
          <button className="btn sm" onClick={getCode} disabled={busy} data-testid="tg-link-btn">🔗 Link my Telegram</button></>
      ) : (
        <span data-testid="tg-link-code">Send <code className="mono">/link {code.code}</code> <button className="btn sm ghost" onClick={() => copyText(`/link ${code.code}`)}>Copy</button> in the team group{code.botUsername ? <> or to <b>@{code.botUsername}</b></> : null}. Expires {fmtDateTime(code.expiresAt)}.</span>
      )}
    </div>
  );
}

export default function TeamChat() {
  const [msgs, setMsgs] = useState(null); const [meta, setMeta] = useState(null); const [error, setError] = useState('');
  const [text, setText] = useState(''); const [sending, setSending] = useState(false); const [toast, node] = useToast();
  const ver = useRef(null); const box = useRef(null); const stick = useRef(true);

  const merge = useCallback((incoming) => setMsgs((old) => {
    const map = new Map((old || []).map((m) => [m.id, m]));
    for (const m of incoming) map.set(m.id, m);
    return [...map.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-500);
  }), []);

  const poll = useCallback(async () => {
    try {
      const d = await api('/api/chat' + (ver.current === null ? '' : `?v=${ver.current}`));
      if (d.telegram) setMeta({ telegram: d.telegram, link: d.link, botUsername: d.botUsername });
      if (d.messages) merge(d.messages);
      ver.current = d.ver; setError('');
    } catch (e) { setError(e.message); }
  }, [merge]);

  useEffect(() => {
    poll();
    const i = setInterval(() => { if (document.visibilityState === 'visible') poll(); }, POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && poll();
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', onVis); };
  }, [poll]);

  useEffect(() => { if (box.current && stick.current) box.current.scrollTop = box.current.scrollHeight; }, [msgs]);
  const onScroll = () => { const b = box.current; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; };

  async function send(e) {
    e?.preventDefault();
    const t = text.trim(); if (!t || sending) return;
    setSending(true);
    try {
      const d = await api('/api/chat', { method: 'POST', body: { text: t } });
      setText(''); stick.current = true; merge([d.message]);
      if (d.tgError) toast(`Saved here, but not delivered to Telegram: ${d.tgError}`, true);
    } catch (err) { toast(err.message, true); } finally { setSending(false); }
  }

  const tgOn = meta?.telegram?.connected;
  return (
    <>
      {node}
      <PageHead icon={<img className="head-mark" src="/brand/kemj-monogram-light.png" alt="KJM" width={118} height={42} />} title="Marketing Team Chat" sub="Talk with the team. Messages sync with the team Telegram group. Times shown in America/New_York (ET)." />
      {meta && !tgOn && <div className="alert warn" data-testid="tg-off-banner">Telegram not connected yet. Messages stay on the dashboard for now.</div>}
      {meta && <LinkPanel link={meta.link} tgOn={tgOn} botUsername={meta.botUsername} />}
      {error && <div className="alert error">{error}</div>}
      <div className="chat" data-testid="chat">
        <div className="chat-list" ref={box} onScroll={onScroll} data-testid="chat-list">
          {msgs === null ? <div className="muted">Loading…</div> : !msgs.length ? <div className="empty">No messages yet. Say hi 👋</div> : msgs.map((m) => (
            <div key={m.id} className={`msg ${m.mine ? 'mine' : ''}`} data-testid="chat-msg" data-source={m.source}>
              <div className="msg-head">
                <b className="msg-name">{m.name}</b>
                {m.vaId && <span className="mono muted">{m.vaId}</span>}
                <span className={`pill src-${m.source}`}>{m.source === 'telegram' ? 'Telegram' : 'Dashboard'}</span>
                {m.source === 'telegram' && m.topic && <span className="pill" data-testid="msg-topic">#{m.topic}</span>}
                <span className="muted msg-time" title={fmtDateTime(m.at)}>{fmtChatTime(m.at)}</span>
                {m.tg === 'failed' && <span className="pill bad" title="Saved on the dashboard but Telegram did not accept it">not sent to Telegram</span>}
              </div>
              <div className="msg-text">{m.text}</div>
            </div>
          ))}
        </div>
        <form className="chat-compose" onSubmit={send}>
          <textarea className="input" rows={2} maxLength={2000} placeholder="Write a message… (Enter to send, Shift+Enter for a new line)" value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }} data-testid="chat-input" />
          <button className="btn primary" disabled={sending || !text.trim()} data-testid="chat-send">Send</button>
        </form>
      </div>
    </>
  );
}
