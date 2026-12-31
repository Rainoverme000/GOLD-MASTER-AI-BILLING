import React, { useEffect, useState } from 'react';

const TABS = [['summary', 'Résumé'], ['invoices', 'Factures'], ['licenses', 'Licences'], ['system', 'Système']];

export function Admin() {
  const [key, setKey] = useState('');
  const [authed, setAuthed] = useState(false);
  const [tab, setTab] = useState('summary');
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState('');
  const [days, setDays] = useState({});

  const call = async (path, opts = {}) => {
    const r = await fetch(`/api/admin/${path}`, {
      ...opts,
      headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return d;
  };

  const load = async (t = tab) => {
    const path = { summary: 'summary', invoices: 'invoices', licenses: 'licenses', system: 'config' }[t];
    try {
      setData(await call(path));
      setMsg('');
    } catch (e) {
      setMsg(e.message);
      if (e.message === 'Unauthorized') setAuthed(false);
    }
  };

  useEffect(() => { if (authed) load(tab); }, [tab, authed]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = async (e) => {
    e.preventDefault();
    setAuthed(true);
    await load('summary');
  };

  const act = async (path, body) => {
    try {
      await call(path, { method: 'POST', body: JSON.stringify(body || {}) });
      setMsg('Action effectuée.');
      load(tab);
    } catch (e) {
      setMsg(e.message);
    }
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
        <button type="button" className="ghost small-btn" onClick={() => { setAuthed(false); setKey(''); }}>Déconnexion</button>
      </header>

      {msg && <div className="admin-msg">{msg}</div>}

      {tab === 'summary' && data && (
        <div className="admin-grid">
          <div className="panel"><small>Factures</small><b>{data.total}</b></div>
          <div className="panel"><small>Payées</small><b>{data.paid}</b></div>
          <div className="panel"><small>En attente</small><b>{data.pending}</b></div>
          <div className="panel"><small>Revenus</small><b>${Number(data.revenue).toFixed(2)}</b></div>
          <div className="panel full">
            <button className="primary" type="button" onClick={() => act('scan')}>Lancer la vérification des paiements</button>
          </div>
        </div>
      )}

      {tab === 'invoices' && Array.isArray(data) && (
        <div className="table-wrap panel">
          <table>
            <thead><tr><th>Date</th><th>E-mail</th><th>Plan</th><th>Méthode</th><th>Montant</th><th>Statut</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((i) => (
                <tr key={i.id}>
                  <td>{new Date(i.created_at).toLocaleString()}</td>
                  <td>{i.email}</td>
                  <td>{i.plan}</td>
                  <td>{i.method}</td>
                  <td>{i.amount}</td>
                  <td>{i.status}</td>
                  <td className="actions">
                    {i.status === 'pending' && <button type="button" onClick={() => act(`invoices/${i.id}/activate`)}>Activer</button>}
                    {i.status === 'pending' && <button type="button" onClick={() => act(`invoices/${i.id}/expire`)}>Expirer</button>}
                    {i.license_code && <code>{i.license_code.slice(0, 10)}…</code>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'licenses' && Array.isArray(data) && (
        <div className="table-wrap panel">
          <table>
            <thead><tr><th>E-mail</th><th>Plan</th><th>Statut</th><th>Expire</th><th>MT5</th><th>Actions</th></tr></thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id}>
                  <td>{l.email}</td>
                  <td>{l.plan}</td>
                  <td>{l.status}</td>
                  <td>{new Date(l.expires_at).toLocaleDateString()}</td>
                  <td>{l.mt5_login || '—'}</td>
                  <td className="actions">
                    {l.status === 'active'
                      ? <button type="button" onClick={() => act(`licenses/${l.id}/revoke`)}>Révoquer</button>
                      : <button type="button" onClick={() => act(`licenses/${l.id}/restore`)}>Réactiver</button>}
                    <button type="button" onClick={() => act(`licenses/${l.id}/unbind`)}>Délier MT5</button>
                    <input type="number" min="1" placeholder="jours" value={days[l.id] || ''} onChange={(e) => setDays({ ...days, [l.id]: e.target.value })} />
                    <button type="button" onClick={() => act(`licenses/${l.id}/extend`, { days: Number(days[l.id]) })}>Prolonger</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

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
