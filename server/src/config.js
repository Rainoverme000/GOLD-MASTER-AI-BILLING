import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 10000),
  publicUrl: process.env.PUBLIC_APP_URL || 'http://localhost:5173',

  // Supabase (server-only service role key)
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  adminKey: process.env.ADMIN_API_KEY,

  // Payment receivers and chain adapters (unchanged behaviour)
  bscReceiver: process.env.BSC_RECEIVER,
  tronReceiver: process.env.TRON_RECEIVER,
  tonReceiver: process.env.TON_RECEIVER,
  bscRpc: process.env.BSC_RPC_URL,
  bscUsdt: process.env.BSC_USDT_CONTRACT,
  tronApi: process.env.TRON_API_URL || 'https://api.trongrid.io',
  tronKey: process.env.TRON_API_KEY,
  tronUsdt: process.env.TRON_USDT_CONTRACT,
  tonApi: process.env.TON_API_URL || 'https://toncenter.com/api/v3',
  tonKey: process.env.TON_API_KEY,
  gramMaster: process.env.TON_GRAM_JETTON_MASTER,
  bnbFallbackUsd: Number(process.env.BNB_USD_FALLBACK || 0),

  // Optional AI answers for the support assistant. Without a key, unknown questions go to the admin.
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  supportModel: process.env.SUPPORT_AI_MODEL || 'claude-haiku-5-5',
  expiry: Number(process.env.INVOICE_EXPIRY_MINUTES || 30),
  confirms: {
    bsc: Number(process.env.REQUIRED_BSC_CONFIRMATIONS || 12),
    tron: Number(process.env.REQUIRED_TRON_CONFIRMATIONS || 20),
    ton: Number(process.env.REQUIRED_TON_CONFIRMATIONS || 1),
  },

  // Live market data (optional). Without a key the portal shows clearly labelled simulated prices.
  forexKey: process.env.FOREX_API_KEY || '',
  marketCacheMs: Number(process.env.MARKET_CACHE_MS || 15000),
  botIntervalMs: Number(process.env.BOT_INTERVAL_MS || 30000),
};
