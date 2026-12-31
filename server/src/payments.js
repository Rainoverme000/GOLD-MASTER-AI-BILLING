import { JsonRpcProvider, Interface, formatUnits, parseUnits, isAddress } from 'ethers';
import { config } from './config.js';
const erc20 = new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);
const headers = () => config.tronKey ? {'TRON-PRO-API-KEY':config.tronKey} : {};
const json = async (url, opts={}) => { const r=await fetch(url,opts); if(!r.ok) throw new Error(`Blockchain API HTTP ${r.status}`); return r.json(); };

export async function currentBscBlock(){ if(!config.bscRpc) return null; return await new JsonRpcProvider(config.bscRpc).getBlockNumber(); }
export function paymentDestination(method){
  if(method==='USDT_BEP20'||method==='BNB') return config.bscReceiver;
  if(method==='USDT_TRC20') return config.tronReceiver;
  if(method==='GRAM') return config.tonReceiver;
  throw new Error('Unsupported payment method');
}

// BNB price cache: CoinGecko's free tier answers HTTP 429 when called too often.
// We refresh at most every 5 minutes and keep the last known price if the API is rate-limited.
let bnbCache = { price: 0, at: 0 };
async function fetchBnbPrice(){
  const sources = [
    () => json('https://api.coingecko.com/api/v3/simple/price?ids=binancecoin&vs_currencies=usd').then((d) => d?.binancecoin?.usd),
    () => json('https://api.binance.com/api/v3/ticker/price?symbol=BNBUSDT').then((d) => Number(d?.price)),
  ];
  for (const source of sources) {
    try { const p = await source(); if (p > 0) return p; } catch { /* try the next source */ }
  }
  return null;
}
// Cached for 5 minutes. Order: CoinGecko, then Binance, then the last known price, then BNB_USD_FALLBACK.
async function bnbUsd(){
  if(bnbCache.price && Date.now()-bnbCache.at < 5*60_000) return bnbCache.price;
  const p = await fetchBnbPrice();
  if (p) { bnbCache = { price: p, at: Date.now() }; return p; }
  if (bnbCache.price) return bnbCache.price;
  if (config.bnbFallbackUsd > 0) return config.bnbFallbackUsd;
  throw new Error('BNB price temporarily unavailable. Please try again in a minute.');
}
export async function quoteUsd(method, usd){
  if(method==='USDT_BEP20'||method==='USDT_TRC20') return Number(usd.toFixed(2));
  if(method==='GRAM') { if(!(config.gramUsd>0)) throw new Error('GRAM pricing is not configured.'); return Number((usd/config.gramUsd).toFixed(4)); }
  const p=await bnbUsd();
  return Number((usd/p).toFixed(6));
}

// Returns a transaction hash only when a matching on-chain transfer is found.
// Each adapter deliberately fails closed if its required provider/token configuration is missing.
export async function findPayment(invoice){
  const method=invoice.method, receiver=paymentDestination(method);
  if(method==='USDT_BEP20'||method==='BNB') return findBsc(invoice,receiver);
  if(method==='USDT_TRC20') return findTron(invoice,receiver);
  if(method==='GRAM') return findTon(invoice,receiver);
  return null;
}
async function findBsc(inv, receiver){
  if(!config.bscRpc || !receiver) throw new Error('BSC receiver/RPC not configured');
  const provider=new JsonRpcProvider(config.bscRpc); const latest=await provider.getBlockNumber();
  const minBlock=Math.max(1, Number(inv.created_block || latest-500));
  if(inv.method==='BNB'){
    for(let n=latest;n>=minBlock;n--){ const b=await provider.getBlock(n,true); if(!b) continue;
      for(const tx of (b.prefetchedTransactions||[])){ if(latest-n>=config.confirms.bsc && tx.to?.toLowerCase()===receiver.toLowerCase() && tx.value.toString()===parseUnits(String(inv.amount),18).toString()) return {hash:tx.hash,block:n}; }
    }
  } else {
    if(!config.bscUsdt || !isAddress(config.bscUsdt)) throw new Error('BSC USDT contract is not configured');
    const logs=await provider.getLogs({address:config.bscUsdt,fromBlock:minBlock,toBlock:latest,topics:[erc20.getEvent('Transfer').topicHash]});
    for(const log of logs){ const parsed=erc20.parseLog(log); if(latest-log.blockNumber>=config.confirms.bsc && parsed.args.to.toLowerCase()===receiver.toLowerCase() && formatUnits(parsed.args.value,18)===String(inv.amount)) return {hash:log.transactionHash,block:log.blockNumber}; }
  }
  return null;
}
async function findTron(inv, receiver){
  if(!config.tronUsdt || !receiver) throw new Error('TRON receiver/USDT contract not configured');
  const url=`${config.tronApi}/v1/accounts/${receiver}/transactions/trc20?limit=200&only_confirmed=true&contract_address=${config.tronUsdt}&order_by=block_timestamp,desc`;
  const data=await json(url,{headers:headers()});
  const wanted=Number(inv.amount);
  for(const t of data.data||[]){ if(t.to===receiver && t.token_info?.address===config.tronUsdt){ const decimals=Number(t.token_info.decimals??6); const amount=Number(t.value)/10**decimals; if(Math.abs(amount-wanted)<1e-8) return {hash:t.transaction_id,block:t.block_number}; } }
  return null;
}
async function findTon(inv, receiver){
  if(!config.tonApi || !config.gramMaster || !config.tonKey) throw new Error('TON API key and verified GRAM Jetton master are required');
  // Toncenter v3 jetton transfers endpoint. Match destination, jetton master, amount and confirmed transaction.
  const url=new URL(`${config.tonApi}/jetton/transfers`); url.searchParams.set('owner_address',receiver); url.searchParams.set('jetton_master',config.gramMaster); url.searchParams.set('limit','200');
  const data=await json(url.toString(),{headers:{'X-API-Key':config.tonKey}});
  for(const t of data.jetton_transfers||data){ const decimals=Number(t.jetton_decimals??9); const amount=Number(t.amount)/10**decimals; if((t.destination||t.to)===receiver && Math.abs(amount-Number(inv.amount))<1e-8) return {hash:t.transaction_hash||t.transaction_id,block:t.transaction_lt}; }
  return null;
}
