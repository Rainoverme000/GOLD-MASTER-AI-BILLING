import React, { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, Radio, Bot, Wallet, Target, Trophy, Gauge, Activity, Info } from 'lucide-react';
import { ui } from './Ui.js';
import { LineChart } from './Charts.jsx';

// Polls a JSON endpoint. Stops cleanly when the component unmounts.
export function usePoll(url, ms) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const r = await fetch(url);
        const d = await r.json();
        if (!alive) return;
        if (r.ok) { setData(d); setErr(false); } else setErr(true);
      } catch {
        if (alive) setErr(true);
      }
    };
    run();
    const id = setInterval(run, ms);
    return () => { alive = false; clearInterval(id); };
  }, [url, ms]);
  return { data, err };
}

const NAMES = { 'XAU/USD': 'Or', 'EUR/USD': 'Euro', 'GBP/USD': 'Livre sterling', 'USD/JPY': 'Yen', 'AUD/USD': 'Dollar australien' };
const num = (v, d) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const usd = (v) => Number(v).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const signed = (v) => `${v >= 0 ? '+' : ''}${usd(v)}`;

function Stat({ icon, label, value, tone = '' }) {
  return (
    <div className={`stat ${tone}`}>
      <span className="stat-ico">{icon}</span>
      <small>{label}</small>
      <b>{value}</b>
    </div>
  );
}

export function Dashboard({ lang, part }) {
  const L = lang === 'Français' ? ui.fr : ui.en;
  const market = usePoll('/api/market/quotes', 8000);
  const bot = usePoll('/api/bot/state', 10000);
  const q = market.data;
  const b = bot.data;

  return (
    <div className="dash" id={part === 'robot' ? 'robot' : part === 'market' ? 'market' : 'dashboard'}>
      {(!part || part === 'market') && (
<>
      <div className="dash-head">
        <div>
          <span className="eyebrow"><span className="pulse" />{L.live}</span>
          <h2>{L.marketTitle}</h2>
          <p className="muted">{L.marketSub}</p>
        </div>
        {q && <span className="source live"><Radio size={14} /> {L.live}</span>}
      </div>

      <div className="quotes">
        {q
          ? q.quotes.map((x) => {
              const up = x.change >= 0;
              return (
                <div className="quote" key={x.pair}>
                  <div className="qhead"><b>{x.pair}</b><small>{NAMES[x.pair]}</small></div>
                  <div className="qprice">{num(x.price, x.decimals)}</div>
                  <div className={`qchg ${up ? 'up' : 'down'}`}>
                    {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                    {up ? '+' : ''}{x.change.toFixed(3)}%
                    <small>{L.variation}</small>
                  </div>
                </div>
              );
            })
          : <div className="empty">{market.err ? L.unavailable : L.connecting}</div>}
      </div>
      {!q && market.err && <p className="note"><Info size={14} /> {L.simulatedNote}</p>}

</>
      )}

      {(!part || part === 'robot') && (
<>
      <div className="dash-head robot-head">
        <div>
          <span className="eyebrow"><Bot size={14} />{L.robot}</span>
          <h2>{L.robotTitle}</h2>
          <p className="muted">{L.robotSub}</p>
        </div>
        <span className="sim-badge">{L.simBadge}</span>
      </div>

      {b && b.ready ? (
        <>
          <div className="stats">
            <Stat icon={<Wallet size={18} />} label={L.equity} value={usd(b.equity)} />
            <Stat icon={<Gauge size={18} />} label={L.pnl} value={signed(b.totalPnl)} tone={b.totalPnl >= 0 ? 'up' : 'down'} />
            <Stat icon={<Activity size={18} />} label={L.ret} value={`${b.returnPct >= 0 ? '+' : ''}${b.returnPct.toFixed(2)}%`} tone={b.returnPct >= 0 ? 'up' : 'down'} />
            <Stat icon={<Target size={18} />} label={L.winRate} value={b.winRate === null ? '—' : `${b.winRate}%`} />
            <Stat icon={<Trophy size={18} />} label={L.trades} value={b.trades} />
            <Stat icon={<TrendingDown size={18} />} label={L.maxDd} value={`${b.maxDrawdownPct.toFixed(2)}%`} />
          </div>

          <div className="robot-grid">
            <div className="panel">
              <div className="panel-title">{L.equityCurve}</div>
              <LineChart values={b.curve.map((p) => p.equity)} label={L.equityCurve} color={b.totalPnl >= 0 ? '#2fd39a' : '#ff6b6b'} />
            </div>
            <div className="panel">
              <div className="panel-title">{L.openPos}</div>
              {b.position ? (
                <div className="position">
                  <span className={`side ${b.position.side === 'BUY' ? 'up' : 'down'}`}>{b.position.side}</span>
                  <dl>
                    <div><dt>{L.entry}</dt><dd>{num(b.position.entry, 2)}</dd></div>
                    <div><dt>{L.stop}</dt><dd>{num(b.position.stop, 2)}</dd></div>
                    <div><dt>{L.target}</dt><dd>{num(b.position.target, 2)}</dd></div>
                  </dl>
                </div>
              ) : (
                <p className="muted">{L.noPos}</p>
              )}
              <details className="how">
                <summary><Info size={15} /> {L.howTitle}</summary>
                <p>{L.howText}</p>
              </details>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">{L.history}</div>
            {b.recentTrades.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>{L.colTime}</th><th>{L.colSide}</th><th>{L.colEntry}</th><th>{L.colExit}</th><th>{L.colResult}</th><th>{L.colReason}</th></tr>
                  </thead>
                  <tbody>
                    {b.recentTrades.map((t) => (
                      <tr key={t.id}>
                        <td>{new Date(t.closedAt).toLocaleTimeString()}</td>
                        <td><span className={`side ${t.side === 'BUY' ? 'up' : 'down'}`}>{t.side}</span></td>
                        <td>{num(t.entry, 2)}</td>
                        <td>{num(t.exit, 2)}</td>
                        <td className={t.pnl >= 0 ? 'up-text' : 'down-text'}>{signed(t.pnl)} <small>({t.pnlPct >= 0 ? '+' : ''}{t.pnlPct}%)</small></td>
                        <td>{t.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">{L.noTrades}</p>
            )}
          </div>
          <p className="note"><Info size={14} /> {L.robotNote}</p>
        </>
      ) : (
        <div className="empty">{bot.err ? L.unavailable : L.initializing}</div>
      )}
</>
      )}
    </div>
  );
}
