// Cliente Supabase. Use SOMENTE a chave pública (anon / publishable).
// NUNCA coloque a service_role key aqui nem em qualquer arquivo do site.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

// >>> PREENCHA com os dados do seu projeto (Supabase > Project Settings > API) <<<
export const SUPABASE_URL = 'https://balzyjpkxscamvyuqgmy.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_HWQmJFsBx7rppmqzz-UZRA_cw79h2QH';

export const configured = !SUPABASE_URL.includes('SEU-PROJETO') && !SUPABASE_ANON_KEY.includes('SUA-CHAVE');

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
