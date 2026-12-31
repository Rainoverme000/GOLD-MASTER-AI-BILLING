// Paper-trading robot (SIMULATION ONLY). It never sends orders to a broker.
// Strategy: EMA(9) / EMA(21) crossover on XAU/USD, 1% of equity risked per trade,
// 0.5% stop-loss and 1% take-profit. Fills are simulated at the observed price.
import { getQuotes, fetchCandles } from './market.js';
import { config } from './config.js';

const SYMBOL = 'XAU/USD';
const START_BALANCE = 10000;
const RISK_PER_TRADE = 0.01;
const STOP_LOSS = 0.005;
const TAKE_PROFIT = 0.01;
const MAX_LEVERAGE = 2;
const FAST = 9;
const SLOW = 21;
const MAX_POINTS = 500;
const MAX_TRADES = 50;

const bot = {
  mode: 'PAPER',
  symbol: SYMBOL,
  strategy: `EMA ${FAST}/${SLOW} crossover · risk 1% · SL 0.5% · TP 1%`,
  startBalance: START_BALANCE,
  cash: START_BALANCE,
  position: null,
  trades: [],
  curve: [],
  prices: [],
  prevDiff: null,
  marketSource: 'waiting',
  startedAt: new Date().toISOString(),
  lastTickAt: null,
  ready: false,
};

function ema(values, period) {
  const k = 2 / (period + 1);
  let e = values[0];
  for (let i = 1; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

function unrealized(price) {
  if (!bot.position) return 0;
  const { side, entry, notional } = bot.position;
  return side * ((price - entry) / entry) * notional;
}

function closePosition(price, reason) {
  const pos = bot.position;
  const pnl = unrealized(price);
  bot.cash += pnl;
  bot.trades.unshift({
    id: (bot.totalClosed || 0) + 1,
    side: pos.side === 1 ? 'BUY' : 'SELL',
    entry: pos.entry,
    exit: Number(price.toFixed(5)),
    pnl: Number(pnl.toFixed(2)),
    pnlPct: Number((((price - pos.entry) / pos.entry) * pos.side * 100).toFixed(3)),
    reason,
    openedAt: pos.openedAt,
    closedAt: new Date().toISOString(),
  });
  bot.trades = bot.trades.slice(0, MAX_TRADES);
  bot.totalClosed = (bot.totalClosed || 0) + 1;
  bot.position = null;
}

function openPosition(side, price) {
  const riskAmount = bot.cash * RISK_PER_TRADE;
  const notional = Math.min(riskAmount / STOP_LOSS, bot.cash * MAX_LEVERAGE);
  bot.position = {
    side,
    entry: price,
    notional,
    stop: price * (1 - side * STOP_LOSS),
    target: price * (1 + side * TAKE_PROFIT),
    openedAt: new Date().toISOString(),
  };
}

function tick(price) {
  bot.prices.push(price);
  if (bot.prices.length > MAX_POINTS) bot.prices.shift();
  bot.lastTickAt = new Date().toISOString();
  if (bot.prices.length < SLOW + 1) return;

  // Manage the open position first.
  if (bot.position) {
    const { side, stop, target } = bot.position;
    const hitStop = side === 1 ? price <= stop : price >= stop;
    const hitTarget = side === 1 ? price >= target : price <= target;
    if (hitStop) closePosition(stop, 'Stop-loss');
    else if (hitTarget) closePosition(target, 'Take-profit');
  }

  // Crossover signal.
  const recent = bot.prices.slice(-80);
  const diff = ema(recent.slice(-FAST * 4), FAST) - ema(recent, SLOW);
  if (bot.prevDiff !== null && !bot.position) {
    if (bot.prevDiff <= 0 && diff > 0) openPosition(1, price);
    else if (bot.prevDiff >= 0 && diff < 0) openPosition(-1, price);
  }
  bot.prevDiff = diff;

  const equity = bot.cash + unrealized(price);
  bot.curve.push({ t: bot.lastTickAt, equity: Number(equity.toFixed(2)) });
  if (bot.curve.length > MAX_POINTS) bot.curve.shift();
}

// The robot only uses live prices. Until they are available it does nothing.
async function seed() {
  try {
    const candles = await fetchCandles(SYMBOL, 60);
    if (candles?.length) {
      bot.prices = candles.slice(-MAX_POINTS);
      bot.prevDiff = null;
      bot.marketSource = 'live';
      bot.ready = true;
    }
  } catch (err) {
    console.error('Robot waiting for live candles:', err.message);
  }
}

async function step() {
  if (!bot.ready) { await seed(); return; }
  try {
    const q = await getQuotes();
    const price = q.quotes.find((x) => x.pair === SYMBOL)?.price;
    if (price) tick(price);
  } catch (err) {
    console.error('Robot tick skipped:', err.message);
  }
}

export function getBotState() {
  const price = bot.prices.at(-1) ?? null;
  const equity = bot.cash + unrealized(price ?? 0);
  const closed = bot.trades;
  const wins = closed.filter((t) => t.pnl > 0).length;
  let peak = -Infinity;
  let maxDd = 0;
  for (const p of bot.curve) {
    peak = Math.max(peak, p.equity);
    if (peak > 0) maxDd = Math.max(maxDd, (peak - p.equity) / peak);
  }
  return {
    mode: bot.mode,
    symbol: bot.symbol,
    strategy: bot.strategy,
    marketSource: bot.marketSource,
    ready: bot.ready,
    startedAt: bot.startedAt,
    lastTickAt: bot.lastTickAt,
    startBalance: bot.startBalance,
    equity: Number(equity.toFixed(2)),
    totalPnl: Number((equity - bot.startBalance).toFixed(2)),
    returnPct: Number((((equity - bot.startBalance) / bot.startBalance) * 100).toFixed(2)),
    trades: closed.length,
    winRate: closed.length ? Math.round((wins / closed.length) * 100) : null,
    maxDrawdownPct: Number((maxDd * 100).toFixed(2)),
    position: bot.position
      ? { side: bot.position.side === 1 ? 'BUY' : 'SELL', entry: bot.position.entry, stop: bot.position.stop, target: bot.position.target, openedAt: bot.position.openedAt }
      : null,
    lastPrice: price,
    prices: bot.prices.slice(-120),
    curve: bot.curve.slice(-200),
    recentTrades: closed.slice(0, 10),
    disclaimer: 'Les performances passées ne garantissent pas les résultats futurs. Le trading comporte un risque de perte en capital.',
  };
}

let started = false;
export async function startBot() {
  if (started) return;
  started = true;
  await step();
  setInterval(step, config.botIntervalMs);
}
