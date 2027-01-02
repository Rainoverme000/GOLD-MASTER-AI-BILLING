import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
}

// Chat bubble: the robot answers first. When it cannot answer, the conversation goes to an admin.
export function SupportWidget({ lang }) {
  const fr = lang === 'Français';
  const [open, setOpen] = useState(false);
  const [id] = useState(() => {
    let v = localStorage.getItem('gmai-support-id');
    if (!v) { v = newId(); localStorage.setItem('gmai-support-id', v); }
    return v;
  });
  const [msgs, setMsgs] = useState([]);
  const [mode, setMode] = useState('bot');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  const load = async () => {
    try {
      const r = await fetch(`/api/support/messages?conversationId=${id}`);
      const d = await r.json();
      if (r.ok) { setMsgs(d.messages); setMode(d.mode); }
    } catch { /* retry on next tick */ }
  };

  useEffect(() => {
    if (!open) return undefined;
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, open]);

  const send = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    setText('');
    try {
      await fetch('/api/support/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: id, text: t }),
      });
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="support-fab" onClick={() => setOpen((o) => !o)} aria-label="Support">
        {open ? <X size={22} /> : <MessageCircle size={22} />}
      </button>
      {open && (
        <div className="support-panel" role="dialog" aria-label="Support">
          <div className="support-head">
            <b>Support</b>
            {mode === 'human' && <span className="support-badge">{fr ? 'Conseiller' : 'Team'}</span>}
          </div>
          <div className="support-body">
            <div className="msg bot">{fr ? 'Bonjour, comment puis-je vous aider ?' : 'Hello, how can I help you?'}</div>
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>{m.content}</div>
            ))}
            {mode === 'human' && (
              <div className="support-note">
                {fr ? 'Un conseiller a pris la conversation. Il vous répondra ici.' : 'A team member has taken over. They will reply here.'}
              </div>
            )}
            <div ref={endRef} />
          </div>
          <form className="support-form" onSubmit={send}>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder={fr ? 'Écrivez votre message…' : 'Write your message…'}
              aria-label={fr ? 'Message' : 'Message'}
            />
            <button type="submit" disabled={busy} aria-label={fr ? 'Envoyer' : 'Send'}><Send size={18} /></button>
          </form>
        </div>
      )}
    </>
  );
}
