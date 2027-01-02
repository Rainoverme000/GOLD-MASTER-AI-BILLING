import React, { useEffect, useState } from 'react';

// Automatic monitoring console: everything runs on the server, this page only shows it live.
const TABS = [['summary', 'Vue générale'], ['invoices', 'Paiements'], ['licenses', 'Licences'], ['support', 'Support'], ['system', 'Système']];
const PATHS = { summary: 'summary', invoices: 'invoices', licenses: 'licenses', system: 'config' };

export function Admin() {
  const [key, setKey] = useState('');
  const [authed, setAuthed] = useState(false);
  const [tab, setTab] = useState('summary');
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [updated, setUpdated] = useState('');

  const load = async (t, k) => {
    if (!PATHS[t]) return;
    try {
      const r = await fetch(`/api/admin/${PATHS[t]}`, { headers: { 'x-admin-key': k } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setData(d);
      setMsg('');
      setUpdated(new Date().toLocaleTimeString());
    } catch (e) {
      setMsg(e.message);
      if (e.message === 'Unauthorized') setAuthed(false);
    }
  };

  // Refresh automatically every 15 seconds while logged in.
  useEffect(() => {
    if (!authed) return undefined;
    load(tab, key);
    const id = setInterval(() => load(tab, key), 15000);
    return () => clearInterval(id);
  }, [authed, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = (e) => {
    e.preventDefault();
    setAuthed(true);
  };

  if (!authed) {
    return (
      <div className="admin-login">
        <form className="panel admin-card" onSubmit={login}>
          <h2>Administration</h2>
          <label htmlFor="ak">Clé administrateur</label>
          <input id="ak" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required />
          {msg && <div className="error">{msg}</div>}
          <button className="primary wide" type="submit">Entrer</button>
        </form>
      </div>
    );
  }

  return (
    <div className="admin">
      <header className="admin-top">
        <b>GOLD MASTER AI · Admin</b>
        <div className="admin-tabs">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <span className="live-dot">● Automatique · {updated}</span>
        <button type="button" className="ghost small-btn" onClick={() => { setAuthed(false); setKey(''); }}>Déconnexion</button>
      </header>

      {msg && <div className="admin-msg">{msg}</div>}

      {tab === 'summary' && data && (
        <div className="admin-grid">
          <div className="panel"><small>Factures</small><b>{data.total}</b></div>
          <div className="panel"><small>Payées</small><b>{data.paid}</b></div>
          <div className="panel"><small>En attente</small><b>{data.pending}</b></div>
          <div className="panel"><small>Revenus</small><b>${Number(data.revenue).toFixed(2)}</b></div>
        </div>
      )}

      {tab === 'invoices' && Array.isArray(data) && (
        <div className="table-wrap panel">
          <table>
            <thead><tr><th>Date</th><th>E-mail</th><th>Plan</th><th>Méthode</th><th>Montant</th><th>Statut</th><th>Licence</th></tr></thead>
            <tbody>
              {data.map((i) => (
                <tr key={i.id}>
                  <td>{new Date(i.created_at).toLocaleString()}</td>
                  <td>{i.email}</td>
                  <td>{i.plan}</td>
                  <td>{i.method}</td>
                  <td>{i.amount}</td>
                  <td><span className={`st st-${i.status}`}>{i.status}</span></td>
                  <td>{i.license_code ? `${i.license_code.slice(0, 10)}…` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'licenses' && Array.isArray(data) && (
        <div className="table-wrap panel">
          <table>
            <thead><tr><th>E-mail</th><th>Plan</th><th>Statut</th><th>Expire</th><th>MT5</th><th>Dernier signal</th><th>Solde</th><th>Équité</th><th>Trades ouverts</th></tr></thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id}>
                  <td>{l.email}</td>
                  <td>{l.plan}</td>
                  <td><span className={`st st-${l.status}`}>{l.status}</span></td>
                  <td>{new Date(l.expires_at).toLocaleDateString()}</td>
                  <td>{l.mt5_login || '—'}</td>
                  <td>{l.last_seen ? new Date(l.last_seen).toLocaleString() : 'Jamais'}</td>
                  <td>{l.last_balance ?? '—'}</td>
                  <td>{l.last_equity ?? '—'}</td>
                  <td>{l.open_trades ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'support' && <SupportAdmin k={key} />}

      {tab === 'system' && data && (
        <div className="panel">
          {Object.entries(data).map(([k, v]) => (
            <div className="sysrow" key={k}>
              <span>{k}</span>
              <b>{typeof v === 'boolean' ? (v ? 'OK' : 'Manquant') : JSON.stringify(v)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


function SupportAdmin({ k }) {
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  const [detail, setDetail] = useState(null);
  const [text, setText] = useState('');
  const hdr = { 'x-admin-key': k, 'Content-Type': 'application/json' };

  const loadList = async () => {
    const r = await fetch('/api/admin/support', { headers: hdr });
    if (r.ok) setList(await r.json());
  };
  const loadDetail = async (id) => {
    if (!id) return;
    const r = await fetch(`/api/admin/support/${id}`, { headers: hdr });
    if (r.ok) setDetail(await r.json());
  };

  useEffect(() => { loadList(); const t = setInterval(loadList, 10000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadDetail(sel); const t = setInterval(() => loadDetail(sel), 8000); return () => clearInterval(t); }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const reply = async (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !sel) return;
    setText('');
    await fetch(`/api/admin/support/${sel}/reply`, { method: 'POST', headers: hdr, body: JSON.stringify({ text: t }) });
    loadDetail(sel);
    loadList();
  };
  const giveBack = async () => {
    await fetch(`/api/admin/support/${sel}/bot`, { method: 'POST', headers: hdr });
    loadDetail(sel);
    loadList();
  };

  return (
    <div className="support-admin">
      <div className="panel sa-list">
        {list.length ? list.map((c) => (
          <button key={c.conversation_id} type="button" className={`sa-item ${sel === c.conversation_id ? 'on' : ''}`} onClick={() => setSel(c.conversation_id)}>
            <span className={`st ${c.mode === 'human' ? 'st-pending' : 'st-active'}`}>{c.mode === 'human' ? 'Conseiller' : 'Robot'}</span>
            <small>{c.conversation_id.slice(0, 8)}…</small>
            <small>{new Date(c.updated_at).toLocaleString()}</small>
          </button>
        )) : <p>Aucune conversation.</p>}
      </div>
      <div className="panel sa-chat">
        {sel && detail ? (
          <>
            <div className="sa-msgs">
              {detail.messages.map((m, i) => (
                <div key={i} className={`msg ${m.role}`}><small>{m.role}</small>{m.content}</div>
              ))}
            </div>
            <form className="support-form" onSubmit={reply}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Répondre au client…" />
              <button type="submit">Envoyer</button>
            </form>
            <button type="button" className="ghost small-btn" onClick={giveBack}>Rendre la conversation au robot</button>
          </>
        ) : <p>Sélectionnez une conversation.</p>}
      </div>
    </div>
  );
}
