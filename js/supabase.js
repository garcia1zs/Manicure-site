// Cliente Supabase. Use SOMENTE a chave pública (anon / publishable).
// NUNCA coloque a service_role key aqui nem em qualquer arquivo do site.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

export const SUPABASE_URL = 'https://balzyjpkxscamvyuqgmy.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_HWQmJFsBx7rppmqzz-UZRA_cw79h2QH';

export const configured = !SUPABASE_URL.includes('SEU-PROJETO') && !SUPABASE_ANON_KEY.includes('SUA-CHAVE');

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

// Chave PÚBLICA do site no Cloudflare Turnstile (a SECRETA fica só no Supabase, nunca aqui).
export const TURNSTILE_SITE_KEY = '0x4AAAAAAGY5vEy1q9JlW3xQ';
// Considera configurada qualquer chave com formato do Turnstile (0x..., 1x... etc.).
export const captchaConfigured = /^[0-3]x[A-Za-z0-9_-]{10,}$/.test(TURNSTILE_SITE_KEY);
