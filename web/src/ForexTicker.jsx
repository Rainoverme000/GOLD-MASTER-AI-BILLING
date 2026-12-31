import React, { useEffect, useRef, useState } from 'react';
import { usePoll } from './Dashboard.jsx';
import { ui } from './Ui.js';

export function ForexTicker({ lang, size }) {
  const L = lang === 'Français' ? ui.fr : ui.en;
  const { data, err } = usePoll('/api/market/quotes', 8000);
  const prev = useRef({});
  const [moves, setMoves] = useState({});

  // Remember the previous price of each pair and flag which ones just moved.
  useEffect(() => {
    if (!data) return undefined;
    const next = {};
    data.quotes.forEach((q) => {
      const before = prev.current[q.pair];
      if (before !== undefined && before !== q.price) next[q.pair] = q.price > before ? 'up' : 'down';
      prev.current[q.pair] = q.price;
    });
    if (!Object.keys(next).length) return undefined;
    setMoves(next);
    const t = setTimeout(() => setMoves({}), 700);
    return () => clearTimeout(t);
  }, [data]);

  return (
    <div className={`ticker-card ${size === 'large' ? 'large' : ''}`}>
      <div className="ticker-head">
        <span className="ticker-label">{data ? L.live : L.simulated}</span>
      </div>
      <div className="tiles">
        {data
          ? data.quotes.map((q) => (
              <div key={q.pair} className={`tile ${moves[q.pair] ? `moved-${moves[q.pair]}` : ''}`}>
                <b>{q.pair}</b>
                <span>{q.price.toLocaleString('en-US', { minimumFractionDigits: q.decimals, maximumFractionDigits: q.decimals })}</span>
                <small>{q.change >= 0 ? '▲' : '▼'} {Math.abs(q.change).toFixed(3)}%</small>
              </div>
            ))
          : <div className="tile loading">{err ? L.simulatedNote : '…'}</div>}
      </div>
    </div>
  );
}
