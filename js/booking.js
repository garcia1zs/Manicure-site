// Fluxo de agendamento em 5 etapas. A disponibilidade e o registro são feitos por RPC no banco.
import { sb, TURNSTILE_SITE_KEY, captchaConfigured } from './supabase.js';
import { h, clear, $, brl, duration, dateBR, timeHM, pad, isoDate, errMsg, maskPhone, onlyDigits, waLink } from './util.js';
import { icon } from './icons.js';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const LABELS = ['Serviço', 'Data', 'Horário', 'Seus dados', 'Revisão'];
let root, services = [], settings = {};
const now = new Date();
const st = {
  step: 1, service: null, date: null, time: null, name: '', phone: '', notes: '',
  month: new Date(now.getFullYear(), now.getMonth(), 1), dates: new Set(), slots: [],
  loading: false, error: '', result: null, sending: false, captcha: '',
};

export function initBooking(list, s) { services = list; settings = s; root = $('#booking'); render(); }
export function selectService(id) {
  const svc = services.find((x) => x.id === id);
  if (!svc || !svc.duration_minutes) return;
  st.service = svc; st.date = null; st.time = null; st.step = 2; st.result = null;
  loadDates(); render();
}

async function loadDates() {
  st.loading = true; st.error = ''; render();
  const m = `${st.month.getFullYear()}-${pad(st.month.getMonth() + 1)}-01`;
  const { data, error } = await sb.rpc('get_available_dates', { p_service_id: st.service.id, p_month: m });
  st.loading = false;
  if (error) { st.error = errMsg(error); st.dates = new Set(); } else st.dates = new Set((data || []).map((r) => r.available_date));
  render();
}
async function loadSlots() {
  st.loading = true; st.error = ''; st.slots = []; render();
  const { data, error } = await sb.rpc('get_available_slots', { p_service_id: st.service.id, p_date: st.date });
  st.loading = false;
  if (error) st.error = errMsg(error); else st.slots = (data || []).map((r) => timeHM(r.slot_time));
  render();
}

function go(n) { st.step = n; st.error = ''; render(); root.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

function render() {
  if (!root) return;
  clear(root);
  if (st.result) return root.append(successView());
  const bar = h('ol', { class: 'steps', 'aria-hidden': 'true' }); LABELS.forEach((_, i) => bar.append(h('li', { class: i < st.step ? 'done' : '' })));
  root.append(bar, h('p', { class: 'step-label' }, `Etapa ${st.step} de 5 · ${LABELS[st.step - 1]}`));
  if (st.error) root.append(h('div', { class: 'alert alert--err', role: 'alert' }, st.error));
  root.append([stepService, stepDate, stepTime, stepData, stepReview][st.step - 1]());
}

function stepService() {
  const w = h('div', {}, h('h3', {}, 'Qual serviço você deseja?'));
  if (!services.length) return w.append(h('p', { class: 'empty' }, 'Nenhum serviço disponível no momento.')), w;
  const box = h('div', { class: 'opts' });
  services.forEach((s) => {
    const can = !!s.duration_minutes, meta = [brl(s.price), duration(s.duration_minutes)].filter(Boolean).join(' · ');
    box.append(h('button', { class: 'opt', disabled: !can, 'aria-pressed': st.service?.id === s.id, onclick: () => selectService(s.id) },
      h('strong', {}, s.name), h('small', {}, can ? (meta || ' ') : 'Agendamento online em breve. Consulte pelo WhatsApp.')));
  });
  w.append(box);
  return w;
}

function stepDate() {
  const w = h('div', {}, h('h3', {}, 'Escolha a data'));
  const y = st.month.getFullYear(), m = st.month.getMonth();
  const minM = new Date(now.getFullYear(), now.getMonth(), 1), maxM = new Date(now.getFullYear(), now.getMonth() + 4, 1);
  const shift = (d) => { st.month = new Date(y, m + d, 1); loadDates(); };
  const cal = h('div', { class: 'cal' },
    h('div', { class: 'cal__head' },
      h('button', { class: 'cal__nav', 'aria-label': 'Mês anterior', disabled: st.month <= minM, onclick: () => shift(-1) }, icon('left')),
      h('strong', {}, `${MONTHS[m]} ${y}`),
      h('button', { class: 'cal__nav', 'aria-label': 'Próximo mês', disabled: st.month >= maxM, onclick: () => shift(1) }, icon('right'))));
  const grid = h('div', { class: 'cal__grid' });
  ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].forEach((d) => grid.append(h('div', { class: 'cal__dow', 'aria-hidden': 'true' }, d)));
  const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
  for (let i = 0; i < first; i++) grid.append(h('div'));
  for (let d = 1; d <= days; d++) {
    const iso = isoDate(y, m, d), ok = st.dates.has(iso);
    grid.append(h('button', { class: 'day', disabled: !ok || st.loading, 'aria-pressed': st.date === iso, 'aria-label': `${d} de ${MONTHS[m]}${ok ? '' : ', indisponível'}`,
      onclick: () => { st.date = iso; st.time = null; st.step = 3; loadSlots(); } }, String(d)));
  }
  cal.append(grid, h('p', { class: st.loading ? 'loading legend' : 'legend' }, st.loading ? 'Verificando disponibilidade…' : 'Dias em destaque têm horários disponíveis.'));
  w.append(cal, h('div', { class: 'actions' }, h('button', { class: 'btn btn--ghost btn--sm', onclick: () => go(1) }, 'Voltar')));
  return w;
}

function stepTime() {
  const w = h('div', {}, h('h3', {}, `Horários em ${dateBR(st.date)}`));
  if (st.loading) w.append(h('p', { class: 'loading' }, 'Buscando horários…'));
  else if (!st.slots.length && !st.error) w.append(h('p', { class: 'alert alert--info' }, 'Não há horários livres neste dia. Escolha outra data.'));
  const box = h('div', { class: 'slots' });
  st.slots.forEach((t) => box.append(h('button', { class: 'opt', 'aria-pressed': st.time === t, onclick: () => { st.time = t; go(4); } }, t)));
  w.append(box, h('div', { class: 'actions' }, h('button', { class: 'btn btn--ghost btn--sm', onclick: () => go(2) }, 'Voltar')));
  return w;
}

function stepData() {
  const name = h('input', { id: 'f-name', type: 'text', required: true, maxlength: 100, autocomplete: 'name', value: st.name });
  const phone = h('input', { id: 'f-phone', type: 'tel', required: true, inputmode: 'tel', autocomplete: 'tel', placeholder: '(11) 99999-9999', value: st.phone });
  const notes = h('textarea', { id: 'f-notes', rows: 3, maxlength: 500 }, st.notes);
  phone.addEventListener('input', () => { phone.value = maskPhone(phone.value); });
  const form = h('form', { class: 'form', novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    st.name = name.value.trim(); st.phone = phone.value; st.notes = notes.value.trim();
    const d = onlyDigits(st.phone);
    if (st.name.length < 2) return (st.error = 'Informe seu nome.', render());
    if (d.length < 10 || d.length > 11) return (st.error = 'Informe um telefone válido com DDD.', render());
    go(5);
  } },
    h('div', { class: 'field' }, h('label', { for: 'f-name' }, 'Nome'), name),
    h('div', { class: 'field' }, h('label', { for: 'f-phone' }, 'Telefone / WhatsApp'), phone),
    h('div', { class: 'field' }, h('label', { for: 'f-notes' }, 'Observações (opcional)'), notes),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => go(3) }, 'Voltar'), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Revisar')));
  return h('div', {}, h('h3', {}, 'Seus dados'), form);
}

let tsPromise;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve();
  tsPromise ||= new Promise((res, rej) => {
    const el = document.createElement('script');
    el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    el.async = true; el.onload = res; el.onerror = () => { tsPromise = null; rej(new Error('o script da Cloudflare foi bloqueado ou não carregou (veja o Console)')); }; document.head.append(el);
  });
  return tsPromise;
}
async function mountCaptcha(box, sendBtn) {
  try {
    await loadTurnstile(); await new Promise((r) => setTimeout(r, 0));
    if (!box.isConnected) return;
    window.turnstile.render(box, {
      sitekey: TURNSTILE_SITE_KEY, language: 'pt-br',
      callback: (t) => { st.captcha = t; sendBtn.disabled = false; },
      'expired-callback': () => { st.captcha = ''; sendBtn.disabled = true; },
      'error-callback': () => { st.captcha = ''; sendBtn.disabled = true; },
    });
  } catch (e) { console.error('Turnstile:', e); box.replaceChildren(h('p', { class: 'alert alert--err' }, `Não foi possível carregar a verificação de segurança. Motivo: ${(e && e.message) || 'erro desconhecido'}`)); }
}

function stepReview() {
  const rows = [['Serviço', st.service.name], ['Data', dateBR(st.date)], ['Horário', st.time], ['Nome', st.name], ['Telefone', st.phone]];
  if (st.notes) rows.push(['Observações', st.notes]);
  const dl = h('dl', { class: 'summary' }); rows.forEach(([k, v]) => dl.append(h('div', {}, h('dt', {}, k), h('dd', {}, v))));
  const hp = h('input', { class: 'hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', name: 'website' }); // isca anti-robô
  const send = h('button', { class: 'btn btn--primary', disabled: true, onclick: () => submit(hp.value) }, st.sending ? 'Enviando…' : 'Solicitar agendamento');
  const cap = h('div', { class: 'captcha' });
  if (captchaConfigured && !st.sending) { st.captcha = ''; mountCaptcha(cap, send); }
  else if (!captchaConfigured) cap.append(h('p', { class: 'alert alert--err' }, `Verificação de segurança não configurada. Chave lida pelo site: "${String(TURNSTILE_SITE_KEY).slice(0, 8)}…" (veja js/supabase.js).`));
  return h('div', {}, h('h3', {}, 'Revise sua solicitação'), dl, hp,
    h('p', { class: 'alert alert--info' }, 'Esta é uma solicitação. O horário só fica confirmado depois que a Nina aprovar.'), cap,
    h('div', { class: 'actions' }, h('button', { class: 'btn btn--ghost btn--sm', onclick: () => go(4) }, 'Voltar'), send));
}

async function submit(trap) {
  if (trap) { st.result = { fake: true }; return render(); }
  const token = st.captcha; st.captcha = '';
  if (!token) { st.error = errMsg({ message: 'CAPTCHA_FAILED' }); return render(); }
  st.sending = true; st.error = ''; render();
  // A criação passa pela Edge Function, que valida o CAPTCHA no servidor.
  const { data, error } = await sb.functions.invoke('create-appointment', { body: {
    service_id: st.service.id, date: st.date, start_time: st.time,
    name: st.name, phone: st.phone, notes: st.notes || null, token,
  } });
  st.sending = false;
  if (error || !data || data.ok !== true) {
    const code = data && data.error;
    st.error = errMsg({ message: code || '' });
    if (code === 'SLOT_UNAVAILABLE') { st.step = 3; return loadSlots(); }
    return render();
  }
  st.result = { id: data.data?.id, service: st.service.name, date: st.date, time: st.time, name: st.name };
  const wa = onlyDigits(settings.whatsapp);
  if (wa) try { window.open(waLink(wa, waText()), '_blank', 'noopener'); } catch { /* o botão abaixo é o plano B */ }
  render(); root.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function waText() {
  const r = st.result;
  return `Olá, Nina! Acabei de solicitar um agendamento pelo seu site.\n\nServiço: ${r.service}\nData: ${dateBR(r.date)}\nHorário: ${r.time}\nNome: ${r.name}\n\nGostaria de confirmar a disponibilidade. Obrigada!`;
}

function successView() {
  const wa = onlyDigits(settings.whatsapp);
  const w = h('div', { class: 'success' }, h('div', { class: 'tick' }, icon('check')), h('h3', {}, 'Solicitação enviada'));
  if (st.result.fake) return w.append(h('p', {}, 'Obrigada!')), w;
  w.append(h('p', {}, `Recebemos seu pedido para ${st.result.service}, em ${dateBR(st.result.date)} às ${st.result.time}. Ele ainda não está confirmado: a Nina vai avaliar e responder pelo WhatsApp.`));
  if (wa) w.append(h('a', { class: 'btn btn--primary', href: waLink(wa, waText()), target: '_blank', rel: 'noopener' }, icon('whatsapp'), 'Enviar mensagem no WhatsApp'));
  w.append(h('p', { style: 'margin-top:1.2rem' }, h('button', { class: 'btn btn--ghost btn--sm', onclick: () => { Object.assign(st, { step: 1, service: null, date: null, time: null, result: null }); render(); } }, 'Fazer nova solicitação')));
  return w;
}
