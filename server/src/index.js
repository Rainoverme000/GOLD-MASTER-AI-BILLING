import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { config } from './config.js';
import { requireDb, db } from './db.js';
import { paymentDestination, quoteUsd, findPayment, currentBscBlock } from './payments.js';
import { getQuotes } from './market.js';
import { getBotState, startBot } from './bot.js';

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy; needed for correct client IPs
app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
app.use(cors({ origin: true }));
app.use(express.json({ limit: '100kb' }));
app.use(morgan('tiny'));

const plans = {
  monthly: { name: 'Monthly', days: 30, usd: 15 },
  quarterly: { name: 'Quarterly', days: 90, usd: 39 },
  semiannual: { name: '6 months', days: 180, usd: 69 },
  annual: { name: 'Annual', days: 365, usd: 119 },
};
const methods = ['USDT_BEP20', 'USDT_TRC20', 'BNB'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// --- helpers -----------------------------------------------------------------
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const adminAuth = (req, res, next) => {
  if (!config.adminKey || !safeEqual(req.header('x-admin-key'), config.adminKey)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

// Simple in-memory rate limiter (per IP and route). Sufficient for a single Render instance.
const hits = new Map();
const rateLimit = (max, windowMs) => (req, res, next) => {
  const key = `${req.ip}:${req.path}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
  recent.push(now);
  hits.set(key, recent);
  next();
};
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();

const randomCode = () => crypto.randomBytes(18).toString('hex').toUpperCase();

// MT5 account = the licence key. Login is 4-20 digits, server is the broker server name.
function parseAccount(body) {
  const login = String(body?.mt5Login || '').trim();
  const server = String(body?.brokerServer || '').trim().slice(0, 100);
  return /^\d{4,20}$/.test(login) && server.length >= 3 ? { login, server } : null;
}

// Latest active, non-expired licence for this MT5 login.
async function findActiveLicense(d, login) {
  const { data, error } = await d
    .from('gmai_licenses')
    .select('*')
    .eq('mt5_login', login)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .order('expires_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// --- public API --------------------------------------------------------------
// Reads the "role" claim of the Supabase key (no secret is returned).
function keyRole(key) {
  try {
    const payload = JSON.parse(Buffer.from(String(key).split('.')[1], 'base64url').toString());
    return payload.role || 'unknown';
  } catch {
    return 'not-a-jwt';
  }
}

app.get('/api/health', (_req, res) =>
  res.json({
    ok: true,
    service: 'GOLD MASTER AI Billing Portal',
    database: !!db,
    supabaseKeyRole: config.supabaseKey ? keyRole(config.supabaseKey) : 'missing',
    marketLive: !!config.forexKey,
  }),
);

app.get('/api/config', (_req, res) =>
  res.json({
    plans,
    methods,
    expiryMinutes: config.expiry,
    addresses: { USDT_BEP20: config.bscReceiver, BNB: config.bscReceiver, USDT_TRC20: config.tronReceiver },
  }),
);

app.get('/api/market/quotes', async (_req, res) => {
  try {
    res.json(await getQuotes());
  } catch (e) {
    res.status(503).json({ error: e.message || 'Market data unavailable.' });
  }
});

app.get('/api/bot/state', (_req, res) => res.json(getBotState()));

app.post('/api/invoices', rateLimit(10, 60_000), async (req, res) => {
  try {
    const { email, plan, method, mt5Login, brokerServer } = req.body || {};
    const acc = parseAccount({ mt5Login, brokerServer });
    if (!email || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!plans[plan] || !methods.includes(method)) return res.status(400).json({ error: 'Choose a valid plan and payment method.' });
    if (!acc) return res.status(400).json({ error: 'Enter your MT5 account number and broker server.' });

    const dest = paymentDestination(method);
    if (!dest) return res.status(503).json({ error: 'This payment network is not configured yet.' });

    const dbx = requireDb();
    const base = await quoteUsd(method, plans[plan].usd);
    // Small unique increment so concurrent invoices with the same plan can be told apart.
    const bump = method.startsWith('USDT')
      ? 0.01 + Math.floor(Math.random() * 90) / 100
      : 0.000001 + Math.floor(Math.random() * 900) / 1e9;
    const amount = Number((base + bump).toFixed(method.startsWith('USDT') ? 2 : 6));

    const id = crypto.randomUUID();
    const createdBlock = method === 'BNB' || method === 'USDT_BEP20' ? await currentBscBlock() : null;
    const expires = new Date(Date.now() + config.expiry * 60000).toISOString();
    const qrText = method === 'USDT_BEP20' || method === 'BNB' ? `ethereum:${dest}?value=${amount}` : dest;
    const qr = await QRCode.toDataURL(qrText, { width: 320, margin: 1 });

    const { data, error } = await dbx
      .from('gmai_invoices')
      .insert({
        id, email: email.toLowerCase(), plan, method, amount, mt5_login: acc.login, broker_server: acc.server,
        usd_amount: plans[plan].usd, receiver: dest, status: 'pending',
        created_block: createdBlock, expires_at: expires,
      })
      .select('id,email,plan,method,amount,usd_amount,receiver,status,expires_at,created_at')
      .single();
    if (error) throw error;

    res.status(201).json({
      ...data,
      qr,
      planDetails: plans[plan],
      notice: 'Send the exact amount on the selected network. The invoice is activated only after on-chain verification.',
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || 'Could not create invoice.' });
  }
});

app.get('/api/invoices/:id', async (req, res) => {
  try {
    const { data, error } = await requireDb()
      .from('gmai_invoices')
      .select('id,email,plan,method,amount,usd_amount,receiver,status,expires_at,paid_at,mt5_login,broker_server')
      .eq('id', req.params.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Invoice not found' });
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/trial', rateLimit(5, 60_000), async (req, res) => {
  try {
    const { email } = req.body || {};
    const acc = parseAccount(req.body);
    if (!email || !EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!acc) return res.status(400).json({ error: 'Enter your MT5 account number and broker server.' });

    // One free trial per MT5 account and per connection, whatever the e-mail used.
    const d = requireDb();
    const ip = String(req.ip || '');
    const [byAccount, byIp] = await Promise.all([
      d.from('gmai_licenses').select('id').eq('plan', 'trial').eq('mt5_login', acc.login).limit(1),
      d.from('gmai_licenses').select('id').eq('plan', 'trial').eq('trial_ip', ip).limit(1),
    ]);
    if (byAccount.error) throw byAccount.error;
    if (byIp.error) throw byIp.error;
    if ((byAccount.data || []).length || (byIp.data || []).length) {
      return res.status(409).json({ error: 'A free trial was already used for this MT5 account or from this connection.' });
    }

    const starts = new Date();
    const expires = new Date(starts.getTime() + 24 * 60 * 60 * 1000);
    const { data, error } = await d
      .from('gmai_licenses')
      .insert({
        invoice_id: null, email: email.trim().toLowerCase(), license_code: randomCode(), plan: 'trial',
        mt5_login: acc.login, broker_server: acc.server, bound_at: starts.toISOString(), trial_ip: ip,
        starts_at: starts.toISOString(), expires_at: expires.toISOString(), status: 'active',
      })
      .select('mt5_login,expires_at')
      .single();
    if (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'A free trial has already been used with this email address.' });
      throw error;
    }
    res.status(201).json({ activated: true, mt5Login: data.mt5_login, expiresAt: data.expires_at });
  } catch (e) {
    console.error('Trial creation failed:', e);
    res.status(500).json({ error: e.message || 'Could not start free trial.' });
  }
});

// The robot calls this automatically: it sends its own MT5 account, no code needed.
app.post('/api/access/check', rateLimit(60, 60_000), async (req, res) => {
  try {
    const acc = parseAccount(req.body);
    if (!acc) return res.status(400).json({ valid: false, reason: 'INVALID_ACCOUNT' });
    const d = requireDb();
    const lic = await findActiveLicense(d, acc.login);
    if (!lic) return res.json({ valid: false, reason: 'NO_ACTIVE_SUBSCRIPTION' });
    const dev = await checkDevice(d, lic, req.body?.deviceId);
    if (!dev.ok) return res.json({ valid: false, reason: dev.reason });
    res.json({ valid: true, plan: lic.plan, expiresAt: lic.expires_at });
  } catch (e) {
    res.status(500).json({ valid: false, error: e.message });
  }
});

// One MT5 account = one device. The first device that uses the account is bound to it.
// Another device is refused while the bound device is active (heartbeat in the last 48h).
const DEVICE_RE = /^[a-zA-Z0-9]{16,64}$/;
async function checkDevice(d, lic, deviceId) {
  if (!DEVICE_RE.test(String(deviceId || ''))) return { ok: false, reason: 'INVALID_DEVICE' };
  if (lic.device_id === deviceId) return { ok: true };
  const silentFor = lic.last_seen ? Date.now() - new Date(lic.last_seen).getTime() : Infinity;
  if (!lic.device_id || silentFor > 48 * 3600 * 1000) {
    if (lic.device_id) console.log(`Device changed for licence ${lic.id}: previous device silent for 48h.`);
    await d.from('gmai_licenses').update({ device_id: deviceId, device_bound_at: new Date().toISOString() }).eq('id', lic.id);
    return { ok: true };
  }
  return { ok: false, reason: 'ACCOUNT_IN_USE_ON_ANOTHER_DEVICE' };
}

// Robot heartbeat: same automatic check, plus the robot's state (balance, equity, open trades).
app.post('/api/bot/heartbeat', rateLimit(60, 60_000), async (req, res) => {
  try {
    const acc = parseAccount(req.body);
    if (!acc) return res.status(400).json({ valid: false, reason: 'INVALID_ACCOUNT' });
    const d = requireDb();
    const lic = await findActiveLicense(d, acc.login);
    if (!lic) return res.json({ valid: false, reason: 'NO_ACTIVE_SUBSCRIPTION' });
    const dev = await checkDevice(d, lic, req.body?.deviceId);
    if (!dev.ok) return res.json({ valid: false, reason: dev.reason });

    const { balance, equity, openTrades, eaVersion } = req.body || {};
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
    await d.from('gmai_licenses').update({
      last_seen: new Date().toISOString(),
      last_balance: num(balance),
      last_equity: num(equity),
      open_trades: Number.isInteger(openTrades) ? openTrades : null,
      ea_version: String(eaVersion || '').slice(0, 20) || null,
    }).eq('id', lic.id);
    res.json({ valid: true, plan: lic.plan, expiresAt: lic.expires_at });
  } catch (e) {
    res.status(500).json({ valid: false, error: e.message });
  }
});

// --- admin API ---------------------------------------------------------------
app.get('/api/admin/scan-status', adminAuth, (_req, res) => res.json({ scanning, intervalSeconds: 30 }));

app.get('/api/admin/invoices', adminAuth, async (_req, res) => {
  try {
    const { data, error } = await requireDb().from('gmai_invoices').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/summary', adminAuth, async (_req, res) => {
  try {
    const { data, error } = await requireDb().from('gmai_invoices').select('status,usd_amount');
    if (error) throw error;
    const paid = data.filter((x) => x.status === 'paid');
    res.json({
      total: data.length,
      paid: paid.length,
      pending: data.filter((x) => x.status === 'pending').length,
      revenue: paid.reduce((s, x) => s + Number(x.usd_amount), 0),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


// --- admin control (full management) ----------------------------------------
app.get('/api/admin/config', adminAuth, (_req, res) =>
  res.json({
    supabase: !!db,
    marketLive: !!config.forexKey,
    bscRpc: !!config.bscRpc,
    bscUsdtContract: !!config.bscUsdt,
    bscReceiver: !!config.bscReceiver,
    tronReceiver: !!config.tronReceiver,
    tronUsdtContract: !!config.tronUsdt,
    tronApiKey: !!config.tronKey,
    confirms: config.confirms,
    expiryMinutes: config.expiry,
  }),
);

app.get('/api/admin/licenses', adminAuth, async (_req, res) => {
  try {
    const { data, error } = await requireDb().from('gmai_licenses').select('*').order('starts_at', { ascending: false }).limit(300);
    if (error) throw error;
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


// --- support: robot first, then hand-over to the admin ------------------------
const SUPPORT_ID_RE = /^[a-zA-Z0-9-]{16,64}$/;
const HANDOFF_RE = /(humain|human|agent|conseiller|parler [àa] (quelqu|un)|plainte|arnaque|fraude|litige|rembours|refund|bug|probl[eè]me grave)/i;
const FAQ = [
  { re: /(prix|tarif|combien|co[uû]t|price|cost)/i, a: 'Formules : Monthly 15 $, Quarterly 39 $ (90 jours), 6 months 69 $, Annual 119 $. Paiement en USDT (BEP20 ou TRC20) ou en BNB.' },
  { re: /(payer|paiement|pay|usdt|bnb|r[ée]seau|network|montant|facture)/i, a: "Envoyez le montant exact affiché sur la facture, sur le réseau choisi. La licence s'active automatiquement après confirmation sur la blockchain, en général en quelques minutes." },
  { re: /(essai|gratuit|trial|free)/i, a: "L'essai gratuit dure 24 heures. Il est limité à un essai par compte MT5 et par connexion." },
  { re: /(install|mt5|metatrader|robot|expert)/i, a: "Installation : copiez le dossier MQL5 du ZIP dans le dossier de données de MT5, autorisez https://gold-master-ai-portal.onrender.com dans Outils > Options > Expert Advisors (WebRequest), puis compilez l'EA (F7). Aucun code à saisir : le robot s'active seul sur votre compte." },
  { re: /(non activ|pas activ|inactif|NO_ACTIVE|ne (trade|marche|fonctionne) pas|ne d[ée]marre)/i, a: "Vérifiez que le numéro de compte saisi à l'achat est exact et que le serveur correspond à celui de MT5. Après confirmation du paiement, attendez 5 minutes puis relancez le robot." },
  { re: /(d[ée]j[àa] utilis|autre appareil|ACCOUNT_IN_USE)/i, a: "Un compte MT5 ne peut être utilisé que sur un seul appareil à la fois. Pour changer d'ordinateur, arrêtez le robot sur l'ancien : le nouveau sera accepté après 48 heures d'inactivité de l'ancien." },
  { re: /(expir|renouvel|renew|prolong)/i, a: 'Pour renouveler, choisissez une formule sur le site avec le même numéro de compte MT5 : le robot reprend automatiquement.' },
  { re: /(gain|garanti|rentab|profit|risque|risk)/i, a: "Aucun gain n'est garanti. Le trading comporte un risque de perte en capital. Les performances passées ne préjugent pas des résultats futurs." },
];

async function aiAnswer(text) {
  if (!config.anthropicKey) return null;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': config.anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: config.supportModel,
        max_tokens: 300,
        system: "Tu es l'assistant support de GOLD MASTER AI, un portail d'abonnement pour un robot de trading MT5. Réponds en français, brièvement. Ne promets jamais de gains ni de remboursement. N'invente aucun prix ni délai. Si tu ne peux pas répondre avec certitude, réponds exactement : TRANSFERT.",
        messages: [{ role: 'user', content: text }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const d = await r.json();
    const out = (d.content || []).map((b) => b.text || '').join('').trim();
    return out || null;
  } catch {
    return null;
  }
}

async function botReply(msg) {
  if (HANDOFF_RE.test(msg)) return { handoff: true, text: "Je transfère votre demande à notre équipe. Un conseiller vous répondra dans cette conversation." };
  const faq = FAQ.find((f) => f.re.test(msg));
  if (faq) return { handoff: false, text: faq.a };
  const ai = await aiAnswer(msg);
  if (!ai || ai.includes('TRANSFERT')) return { handoff: true, text: "Je ne suis pas certain de bien répondre. Je transfère votre demande à notre équipe." };
  return { handoff: false, text: ai };
}

async function getMode(d, id) {
  const { data } = await d.from('gmai_support_conversations').select('mode').eq('conversation_id', id).maybeSingle();
  return data?.mode || 'bot';
}
async function setMode(d, id, mode) {
  await d.from('gmai_support_conversations').upsert({ conversation_id: id, mode, updated_at: new Date().toISOString() });
}

app.post('/api/support/message', rateLimit(30, 60_000), async (req, res) => {
  try {
    const id = String(req.body?.conversationId || '');
    const msg = String(req.body?.text || '').trim().slice(0, 1000);
    if (!SUPPORT_ID_RE.test(id) || !msg) return res.status(400).json({ error: 'Invalid message.' });
    const d = requireDb();
    await d.from('gmai_support_messages').insert({ conversation_id: id, role: 'user', content: msg });
    if ((await getMode(d, id)) === 'human') return res.json({ mode: 'human' });

    const reply = await botReply(msg);
    if (reply.handoff) await setMode(d, id, 'human');
    await d.from('gmai_support_messages').insert({ conversation_id: id, role: 'bot', content: reply.text });
    res.json({ mode: reply.handoff ? 'human' : 'bot' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/support/messages', rateLimit(120, 60_000), async (req, res) => {
  try {
    const id = String(req.query.conversationId || '');
    if (!SUPPORT_ID_RE.test(id)) return res.status(400).json({ error: 'Invalid conversation.' });
    const d = requireDb();
    const { data, error } = await d.from('gmai_support_messages').select('role,content,created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(200);
    if (error) throw error;
    res.json({ mode: await getMode(d, id), messages: data });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Admin side of the support
app.get('/api/admin/support', adminAuth, async (_req, res) => {
  try {
    const { data, error } = await requireDb().from('gmai_support_conversations').select('*').order('updated_at', { ascending: false }).limit(100);
    if (error) throw error;
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/support/:id', adminAuth, async (req, res) => {
  try {
    const d = requireDb();
    const { data, error } = await d.from('gmai_support_messages').select('role,content,created_at').eq('conversation_id', req.params.id).order('created_at', { ascending: true }).limit(300);
    if (error) throw error;
    res.json({ mode: await getMode(d, req.params.id), messages: data });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/support/:id/reply', adminAuth, async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim().slice(0, 1000);
    if (!text) return res.status(400).json({ error: 'Empty message.' });
    const d = requireDb();
    await d.from('gmai_support_messages').insert({ conversation_id: req.params.id, role: 'admin', content: text });
    await setMode(d, req.params.id, 'human');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/support/:id/bot', adminAuth, async (req, res) => {
  try {
    const d = requireDb();
    await setMode(d, req.params.id, 'bot');
    await d.from('gmai_support_messages').insert({ conversation_id: req.params.id, role: 'bot', content: "La conversation est reprise par l'assistant." });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Unknown API routes must return JSON, not the web app.
app.all('/api/*', (_req, res) => res.status(404).json({ error: 'Not found' }));

// --- payment scanner ---------------------------------------------------------
// Activates an invoice: creates the license first, then marks the invoice paid.
// If a previous attempt already created the license, reuse it instead of failing forever.
async function activateInvoice(inv, tx) {
  const expires = new Date(Date.now() + plans[inv.plan].days * 86400000).toISOString();
  let code = randomCode();
  const { error: licErr } = await db.from('gmai_licenses').insert({
    invoice_id: inv.id, email: inv.email, license_code: code, plan: inv.plan,
    mt5_login: inv.mt5_login, broker_server: inv.broker_server, bound_at: new Date().toISOString(),
    starts_at: new Date().toISOString(), expires_at: expires, status: 'active',
  });
  if (licErr) {
    if (licErr.code !== '23505') throw licErr;
    const { data, error } = await db.from('gmai_licenses').select('license_code').eq('invoice_id', inv.id).single();
    if (error) throw error;
    code = data.license_code;
  }
  const { error: up } = await db
    .from('gmai_invoices')
    .update({
      status: 'paid', tx_hash: tx.hash, paid_at: new Date().toISOString(),
      license_code: code, chain_block: String(tx.block ?? ''),
    })
    .eq('id', inv.id)
    .eq('status', 'pending');
  if (up) throw up;
}

let scanning = false;
async function scanPending() {
  if (!db) return { checked: 0, paid: 0, errors: ['Supabase is not configured'] };
  if (scanning) return { checked: 0, paid: 0, errors: [], skipped: 'scan already running' };
  scanning = true;
  let checked = 0;
  // Automatic: licences whose end date has passed become expired.
  await db.from('gmai_licenses').update({ status: 'expired' }).eq('status', 'active').lt('expires_at', new Date().toISOString());
  let paid = 0;
  const errors = [];
  try {
    const { data, error } = await db.from('gmai_invoices').select('*').eq('status', 'pending').limit(100);
    if (error) return { checked, paid, errors: [error.message] };

    for (const inv of data || []) {
      checked++;
      try {
        // Late payments still activate automatically: an invoice is only expired after a 24h grace period.
        if (Date.now() - new Date(inv.expires_at).getTime() > 24 * 3600 * 1000) {
          await db.from('gmai_invoices').update({ status: 'expired' }).eq('id', inv.id).eq('status', 'pending');
          continue;
        }
        const tx = await findPayment(inv);
        if (!tx?.hash) continue;

        // A transaction can only settle one invoice.
        const { data: used } = await db.from('gmai_invoices').select('id').eq('tx_hash', tx.hash).maybeSingle();
        if (used) continue;

        await activateInvoice(inv, tx);
        paid++;
      } catch (e) {
        errors.push(`${inv.id}: ${e.message}`);
      }
    }
    return { checked, paid, errors };
  } finally {
    scanning = false;
  }
}

setInterval(() => {
  scanPending()
    .then((r) => { if (r.paid || r.errors.length) console.log('Payment scan', r); })
    .catch(console.error);
}, 30000);

// --- web app -----------------------------------------------------------------
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(__dirname, '../../web/dist');
app.use(express.static(webDist));
app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));

app.listen(config.port, () => {
  console.log(`GOLD MASTER AI portal listening on ${config.port}`);
  startBot().catch((e) => console.error('Robot failed to start:', e));
});
