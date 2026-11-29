// Painel: protege a página, faz o roteamento e carrega os módulos.
// Sem sessão válida de administradora, volta para login.html.
// (A segurança real é feita pelo banco: RLS + is_admin().)
import { sb, configured } from './supabase.js';
import { $, $$, h, clear } from './util.js';
import { icon } from './icons.js';

const appView = $('#app-view'), view = $('#view'), checking = $('#checking');
$('#side-toggle').append(icon('menu'));
const toLogin = () => location.replace('login.html');

const ROUTES = {
  dashboard: () => import('./admin/dashboard.js'),
  appointments: () => import('./admin/appointments.js'),
  services: () => import('./admin/services.js'),
  gallery: () => import('./admin/gallery.js'),
  schedule: () => import('./admin/schedule.js'),
  settings: () => import('./admin/settings.js'),
};

async function route() {
  const name = (location.hash || '#dashboard').slice(1);
  const key = ROUTES[name] ? name : 'dashboard';
  $$('#menu a').forEach((a) => {
    if (a.getAttribute('href') === `#${key}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('#side').classList.remove('open');
  clear(view).append(h('p', { class: 'loading' }, 'Carregando…'));
  try { const mod = await ROUTES[key](); clear(view); await mod.render(view); view.focus(); }
  catch (e) { console.error(e); clear(view).append(h('p', { class: 'msg-err' }, 'Não foi possível carregar esta página. Tente novamente.')); }
}

async function guard() {
  if (!configured) return toLogin();
  const { data } = await sb.auth.getSession();
  if (!data.session) return toLogin();
  const { data: ok, error } = await sb.rpc('is_admin');
  if (error || ok !== true) { await sb.auth.signOut(); return toLogin(); }
  checking.hidden = true; appView.hidden = false;
  sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') toLogin(); });
  route();
}

$('#logout').addEventListener('click', async () => { await sb.auth.signOut(); toLogin(); });
$('#side-toggle').addEventListener('click', () => $('#side').classList.toggle('open'));
addEventListener('hashchange', () => { if (!appView.hidden) route(); });
guard();
