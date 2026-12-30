import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';
if (!config.supabaseUrl || !config.supabaseKey) console.warn('Supabase not configured: API will return setup errors until .env is completed.');
export const db = config.supabaseUrl && config.supabaseKey ? createClient(config.supabaseUrl, config.supabaseKey, { auth: { persistSession: false } }) : null;
export function requireDb(){ if(!db) throw new Error('Supabase is not configured. Complete server/.env and run the SQL setup.'); return db; }
