import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ShieldCheck, LockKeyhole, Zap, ArrowRight, CheckCircle2, Clock3, Copy, Globe2,
  Headphones, RefreshCw, AlertCircle, ChevronDown, Sparkles,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { dict } from './i18n.js';
import { Logo } from './Logo.jsx';
import { ui } from './Ui.js';
import { Dashboard } from './Dashboard.jsx';
import { ForexTicker } from './ForexTicker.jsx';
import { Admin } from './Admin.jsx';
import { SupportWidget } from './SupportWidget.jsx';
import './style.css';

const PLANS = [['monthly', 15, 30], ['quarterly', 39, 90], ['semiannual', 69, 180], ['annual', 119, 365]];
const METHODS = [
  ['USDT_BEP20', 'USDT', 'BEP20', 'tether'],
  ['USDT_TRC20', 'USDT', 'TRC20', 'tether'],
  ['BNB', 'BNB', 'BSC', 'bnb'],
];
const HTML_LANG = { 'Français': 'fr', 'العربية': 'ar', '中文': 'zh', 'Русский': 'ru', 'Español': 'es', 'Deutsch': 'de', 'Português': 'pt', 'Türkçe': 'tr', 'हिन्दी': 'hi', 'Kirundi': 'rn', 'Kiswahili': 'sw' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function InvoiceSteps({ paid, labels }) {
  return (
    <ol className="steps" aria-label="Progress">
      {labels.map((label, i) => {
        const done = paid || i === 0;
        const current = !paid && i === 1;
        return (
          <li key={label} className={`${done ? 'done' : ''} ${current ? 'current' : ''}`}>
            <span className="step-dot">{done && !current ? <CheckCircle2 size={16} /> : i + 1}</span>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function LangMenu({ lang, setLang }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="langmenu">
      <button type="button" className="lang-btn" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Globe2 size={16} /><span>{lang}</span><ChevronDown size={14} />
      </button>
      {open && (
        <ul className="lang-list" role="listbox">
          {Object.keys(dict).map((x) => (
            <li key={x}>
              <button type="button" role="option" aria-selected={x === lang} className={x === lang ? 'on' : ''} onClick={() => { setLang(x); setOpen(false); }}>{x}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('gmai-lang') || ((navigator.language || 'fr').startsWith('fr') ? 'Français' : 'English'));
  const [plan, setPlan] = useState('quarterly');
  const [method, setMethod] = useState('USDT_BEP20');
  const [email, setEmail] = useState('');
  const [mt5, setMt5] = useState('');
  const [server, setServer] = useState('');
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialResult, setTrialResult] = useState(null);
  const [copied, setCopied] = useState('');

  const t = dict[lang] || dict.English;
  const L = lang === 'Français' ? ui.fr : ui.en;
  const rtl = lang === 'العربية';
  const chosen = PLANS.find((x) => x[0] === plan);

  useEffect(() => {
    localStorage.setItem('gmai-lang', lang);
    document.documentElement.lang = HTML_LANG[lang] || 'en';
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [lang, rtl]);

  // Poll the invoice until it is paid or expired.
  useEffect(() => {
    if (!invoice || invoice.status === 'paid' || invoice.status === 'expired') return undefined;
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch(`/api/invoices/${invoice.id}`);
        const d = await r.json();
        if (alive && r.ok) setInvoice((v) => ({ ...v, ...d }));
      } catch { /* network blip: try again on the next tick */ }
    };
    poll();
    const id = setInterval(poll, 12000);
    return () => { alive = false; clearInterval(id); };
  }, [invoice?.id, invoice?.status]);

  const copy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setError(L.copyFail);
    }
  };

  const createTrial = async () => {
    setError('');
    setTrialResult(null);
    if (!EMAIL_RE.test(email)) { setError(L.trialEmailErr); return; }
    if (!/^\d{4,20}$/.test(mt5) || server.trim().length < 3) { setError(L.accountErr); return; }
    setTrialBusy(true);
    try {
      const r = await fetch('/api/trial', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, mt5Login: mt5, brokerServer: server.trim() }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Unable to start trial');
      setTrialResult(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setTrialBusy(false);
    }
  };

  const createInvoice = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/invoices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, plan, method, mt5Login: mt5, brokerServer: server.trim() }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Unable to create invoice');
      setInvoice(d);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resetInvoice = () => { setInvoice(null); setError(''); };
  const paid = invoice?.status === 'paid';

  if (window.location.pathname.replace(/\/$/, '') === '/admin') return <Admin />;

  if (window.location.pathname.replace(/\/$/, '') === '/live') {
    return (
      <div className="app" dir={rtl ? 'rtl' : 'ltr'}>
        <header className="nav">
          <div className="wrap nav-in">
            <a className="brand" href="/">
                            <span className="brandtext">GOLD MASTER <b>AI</b><small>INTELLIGENT TRADING SYSTEM</small></span>
            </a>
            <div className="navright"><a className="ghost small-btn" href="/#plans">{t.choose}</a></div>
          </div>
        </header>
        <main className="section wrap"><Dashboard lang={lang} /></main>
        <footer className="footer"><div className="wrap"><p>{t.disclaimer}</p></div></footer>
      </div>
    );
  }

  return (
    <div className="app" dir={rtl ? 'rtl' : 'ltr'}>
      <header className="nav">
        <div className="wrap nav-in">
          <a className="brand" href="#top">
                        <span className="brandtext">GOLD MASTER <b>AI</b><small>INTELLIGENT TRADING SYSTEM</small></span>
          </a>
          <nav className="navlinks" aria-label="Main">
            <a href="#market">{L.seeLive}</a>
            <a href="#plans">{t.choose}</a>
          </nav>
          <div className="navright">
            <span className="securetop"><ShieldCheck size={15} /> {L.secureTop}</span>
            <LangMenu lang={lang} setLang={setLang} />
          </div>
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="glow g1" aria-hidden="true" />
          <div className="glow g2" aria-hidden="true" />
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <button type="button" className="trial-top" onClick={() => { document.getElementById('plans')?.scrollIntoView({ behavior: 'smooth' }); setTimeout(() => document.getElementById('email')?.focus(), 500); }}>
                {L.trialStart} <Clock3 size={17} />
              </button>
              <span className="eyebrow"><span className="pulse" />{t.tag}</span>
              <h1>{t.title}</h1>
              <p className="lead">{t.sub}</p>
              <div className="hero-cta">
                <a className="primary" href="#plans">{t.choose}<ArrowRight size={18} /></a>
                <a className="ghost" href="#market">{L.seeLive}</a>
              </div>
              <div className="hero-points">
                <span><ShieldCheck size={16} />{t.secure}</span>
                <span><Zap size={16} />{t.instant}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="section wrap">
          <Dashboard lang={lang} part="robot" />
        </section>

        <section className="section wrap">
          <Dashboard lang={lang} part="market" />
        </section>

        <section className="section wrap" id="plans">
          <div className="section-head">
            <div>
              <span className="eyebrow dark">MEMBERSHIP</span>
              <h2>{t.choose}</h2>
            </div>
          </div>

          {!invoice ? (
            <>
              <div className="plans">
                {PLANS.map(([id, price, days]) => (
                  <button
                    key={id}
                    type="button"
                    className={`plan ${plan === id ? 'selected' : ''}`}
                    onClick={() => setPlan(id)}
                    aria-pressed={plan === id}
                  >
                    {id === 'quarterly' && <span className="popular">{t.popular}</span>}
                    <span className="planname">{t[id]}</span>
                    <span className="price"><small>$</small>{price}</span>
                    <span className="period">{days} {t.days}</span>
                    <span className="permonth">≈ ${(price / (days / 30)).toFixed(2)} {L.perMonth}</span>
                    <span className="plancheck">{plan === id ? <CheckCircle2 size={20} /> : <span className="ring" />}</span>
                  </button>
                ))}
              </div>

              <div className="checkout">
                <form className="checkout-main" onSubmit={createInvoice}>
                  <h3>{t.checkout}</h3>
                  <label htmlFor="email">{t.email}</label>
                  <input id="email" type="email" required placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <label htmlFor="mt5">{L.mt5Label}</label>
                  <input id="mt5" inputMode="numeric" required placeholder="12345678" value={mt5} onChange={(e) => setMt5(e.target.value.replace(/\D/g, ''))} />
                  <small className="field-hint">{L.mt5Hint}</small>
                  <label htmlFor="server">{L.serverLabel}</label>
                  <input id="server" required placeholder="FBS-Real-1" value={server} onChange={(e) => setServer(e.target.value)} />
                  <small className="field-hint">{L.serverHint}</small>

                  <span className="label">{t.network}</span>
                  <div className="methods">
                    {METHODS.map(([id, name, net, type]) => (
                      <button type="button" key={id} className={`method ${method === id ? 'chosen' : ''}`} onClick={() => setMethod(id)} aria-pressed={method === id}>
                        <Logo type={type} network={net} />
                        <span className="method-text"><b>{name}</b><small>{t.method[id]}</small></span>
                        <span className="radio">{method === id && <i />}</span>
                      </button>
                    ))}
                  </div>

                  {error && <div className="error" role="alert"><AlertCircle size={17} />{error}</div>}

                  <button className="primary wide" type="submit" disabled={busy}>
                    {busy ? '…' : t.checkout}<ArrowRight size={18} />
                  </button>

                  <div className="divider"><span>or</span></div>

                  <button className="trial-button wide" type="button" onClick={createTrial} disabled={trialBusy}>
                    {trialBusy ? L.trialActivating : L.trialStart}<Clock3 size={17} />
                  </button>

                  {trialResult && <div className="trial-result" role="status"><b>{L.activated}</b><small>{L.activatedFor} {trialResult.mt5Login}</small></div>}

                  <p className="form-note"><LockKeyhole size={14} /> {L.formNote}</p>
                </form>

                <aside className="summary">
                  <h3>{L.orderSummary}</h3>
                  <div className="summaryrow"><span>{t[plan]}</span><b>${chosen[1].toFixed(2)}</b></div>
                  <div className="summaryrow"><span>{L.duration}</span><b>{chosen[2]} {t.days}</b></div>
                  <div className="summarytotal"><span>{L.total}</span><b>${chosen[1].toFixed(2)} USD</b></div>
                  <p className="muted small">{L.cryptoNote}</p>
                  <div className="summarysafe"><ShieldCheck size={18} /><span><b>{t.secure}</b><small>{t.trustText}</small></span></div>
                </aside>
              </div>
            </>
          ) : (
            <div className="invoice-layout">
              <div className="invoice-card">
                <InvoiceSteps paid={paid} labels={L.steps} />
                <span className={`status-pill ${paid ? 'green' : 'amber'}`}>
                  {paid ? <CheckCircle2 size={16} /> : <Clock3 size={16} />}
                  {paid ? t.paid : t.waiting}
                </span>
                <div className="amount-label">{t.pay}</div>
                <div className="amount">{invoice.amount} <small>{invoice.method === 'BNB' ? 'BNB' : invoice.method === 'GRAM' ? 'GRAM' : 'USDT'}</small></div>
                <div className="usdvalue">≈ ${Number(invoice.usd_amount).toFixed(2)} USD · {t.method[invoice.method]}</div>

                <div className="qrbox">
                  {invoice.qr ? <img src={invoice.qr} alt="Payment QR code" /> : <QRCodeSVG value={invoice.receiver} size={180} />}
                </div>

                <div className="label">{t.address}</div>
                <div className="addressbox">
                  <span>{invoice.receiver}</span>
                  <button type="button" onClick={() => copy(invoice.receiver, 'addr')} aria-label={t.copy}>
                    {copied === 'addr' ? t.copied : <Copy size={16} />}
                  </button>
                </div>
                <p className="payhint">{L.payHint}</p>

                {paid && <div className="licensebox"><b>{L.activated}</b><small>{L.activatedFor} {invoice.mt5_login}</small></div>}

                <div className="expiry">{t.expiry}: {new Date(invoice.expires_at).toLocaleString()}</div>
                <button className="ghost small-btn" type="button" onClick={resetInvoice}>{t.back}</button>
              </div>

              <aside className="summary">
                <h3>{L.invoice}</h3>
                <div className="summaryrow"><span>{t.email}</span><b>{invoice.email}</b></div>
                <div className="summaryrow"><span>{t.network}</span><b>{t.method[invoice.method]}</b></div>
                <div className="summaryrow"><span>{L.status}</span><b className={paid ? 'green-text' : 'amber-text'}>{invoice.status}</b></div>
                <div className="summarysafe"><RefreshCw size={18} /><span><b>{L.autoVerify}</b><small>{L.autoVerifyDesc}</small></span></div>
              </aside>
            </div>
          )}
          {error && invoice && <div className="error" role="alert"><AlertCircle size={17} />{error}</div>}
        </section>
      </main>

      <SupportWidget lang={lang} />

      <footer className="footer">
        <div className="wrap footer-in">
          <a className="brand" href="#top">
                        <span className="brandtext">GOLD MASTER <b>AI</b><small>INTELLIGENT TRADING SYSTEM</small></span>
          </a>
          <p>{t.disclaimer}</p>
          <span className="copyright">© {new Date().getFullYear()} GOLD MASTER AI</span>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
