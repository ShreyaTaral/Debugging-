// Shared Supabase service-role client for the Hawkins gateway.
// Loaded from server/.env via `node --env-file=.env` (see package.json scripts).
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey || serviceKey === 'PASTE_SERVICE_ROLE_KEY_HERE') {
  console.error(
    '[hawkins] Supabase is not configured.\n' +
      '  Fill SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env\n' +
      '  (Supabase Dashboard -> Settings -> API).'
  );
  process.exit(1);
}

export const db = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const supabaseUrl = url;
export const anonKey = process.env.SUPABASE_ANON_KEY || '';
