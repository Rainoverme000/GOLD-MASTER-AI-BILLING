// Market data for the dashboard.
// - With FOREX_API_KEY (Twelve Data): real quotes and 5-minute candles.
// - Without a key: a random-walk simulation, always flagged as source "simulated".
import { config } from './config.js';

export const PAIRS = ['XAU/USD', 'EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD'];
const DECIMALS = { 'XAU/USD': 2, 'EUR/USD': 5, 'GBP/USD': 5, 'USD/JPY': 3, 'AUD/USD': 5 };
const VOLATILITY = { 'XAU/USD': 0.0009, 'EUR/USD': 0.0004, 'GBP/USD': 0.0005, 'USD/JPY': 0.0005, 'AUD/USD': 0.0005 };
const START = { 'XAU/USD': 2650, 'EUR/USD': 1.175, 'GBP/USD': 1.34, 'USD/JPY': 155.2, 'AUD/USD': 0.66 };

const simPrices = { ...START };
let cache = { at: 0, data: null };
let lastPrices = null;

function stepSimulation() {
  for (const p of PAIRS) {
    const shock = (Math.random() - 0.5) * 2 * VOLATILITY[p];
    simPrices[p] = Number((simPrices[p] * (1 + shock)).toFixed(DECIMALS[p]));
  }
  return { ...simPrices };
}

async function fetchLiveQuotes() {
  const url = `https://api.twelvedata.com/price?symbol=${PAIRS.join(',')}&apikey=${config.forexKey}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Market API HTTP ${res.status}`);
  const body = await res.json();
  if (body.status === 'error') throw new Error(body.message || 'Market API error');
  const prices = {};
  for (const p of PAIRS) {
    const v = body[p]?.price;
    if (v) prices[p] = Number(v);
  }
  if (!Object.keys(prices).length) throw new Error('No quotes returned');
  return prices;
}

// 5-minute closes, oldest first. Used to seed the robot's indicators.
export async function fetchCandles(symbol = 'XAU/USD', size = 60) {
  if (!config.forexKey) return null;
  const url = `https://api.twelvedata.com/time_series?symbol=${symbol}&interval=5min&outputsize=${size}&apikey=${config.forexKey}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const body = await res.json();
  if (!Array.isArray(body.values)) throw new Error(body.message || 'No candles returned');
  return body.values.map((v) => Number(v.close)).reverse();
}

export function simulatedCandles(symbol = 'XAU/USD', size = 60) {
  const out = [];
  let p = START[symbol] ?? 2650;
  for (let i = 0; i < size; i++) {
    p = p * (1 + (Math.random() - 0.5) * 2 * VOLATILITY[symbol]);
    out.push(Number(p.toFixed(DECIMALS[symbol] ?? 2)));
  }
  return out;
}

export async function getQuotes() {
  if (cache.data && Date.now() - cache.at < config.marketCacheMs) return cache.data;

  let prices = null;
  let source = 'simulated';
  let warning = null;
  if (config.forexKey) {
    try {
      prices = await fetchLiveQuotes();
      source = 'live';
    } catch (err) {
      warning = err.message;
      console.error('Live market fetch failed, falling back to simulation:', err.message);
    }
  }
  if (!prices) prices = stepSimulation();

  const quotes = PAIRS.map((pair) => {
    const price = prices[pair] ?? simPrices[pair];
    const before = lastPrices?.[pair] ?? price;
    return {
      pair,
      price,
      decimals: DECIMALS[pair],
      change: Number((((price - before) / before) * 100).toFixed(4)),
    };
  });
  lastPrices = Object.fromEntries(quotes.map((q) => [q.pair, q.price]));

  cache = {
    at: Date.now(),
    data: { source, warning, updatedAt: new Date().toISOString(), quotes },
  };
  return cache.data;
}
