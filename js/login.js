// Página de login separada. Após entrar, redireciona para admin.html.
// A autorização real continua no banco (is_admin() + RLS).
import { sb, configured } from './supabase.js';
import { $ } from './util.js';

const loginForm = $('#login-form'), newpassForm = $('#newpass-form'), msg = $('#auth-msg');
const say = (text, ok = false) => { msg.className = ok ? 'msg-ok' : 'msg-err'; msg.textContent = text; };
const isAdmin = async () => { const { data, error } = await sb.rpc('is_admin'); return !error && data === true; };
const goPanel = () => location.replace('admin.html');

async function tryEnter() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return;
  if (await isAdmin()) return goPanel();
  await sb.auth.signOut();
  say('Esta conta não tem acesso ao painel.');
}

if (!configured) say('Configure js/supabase.js com a URL e a chave pública do Supabase.');
else {
  let recovery = location.hash.includes('type=recovery');
  sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') { recovery = true; loginForm.hidden = true; newpassForm.hidden = false; }
  });
  if (recovery) { loginForm.hidden = true; newpassForm.hidden = false; } else tryEnter();
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault(); msg.textContent = ''; msg.className = '';
  const btn = $('button[type=submit]', loginForm); btn.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#password').value });
  if (error) { btn.disabled = false; return say('E-mail ou senha incorretos.'); }
  if (await isAdmin()) return goPanel();
  await sb.auth.signOut(); btn.disabled = false; say('Esta conta não tem acesso ao painel.');
});

$('#forgot-btn').addEventListener('click', async () => {
  const email = $('#email').value.trim();
  if (!email) return say('Digite seu e-mail e clique novamente em "Esqueci minha senha".');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  say(error ? 'Não foi possível enviar o e-mail agora. Tente novamente.' : 'Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.', !error);
});

newpassForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $('#newpass').value });
  if (error) return say('Senha inválida ou link expirado. Use no mínimo 8 caracteres.');
  if (await isAdmin()) return goPanel();
  await sb.auth.signOut(); say('Senha atualizada, mas esta conta não tem acesso ao painel.');
});
