import { sb } from '../supabase.js';
import { h, clear, toast, errMsg, WEEKDAYS, dateBR, timeHM, todayISO } from '../util.js';
import { field, title, confirmBox } from './ui.js';

const PARAMS = [
  ['slot_interval_minutes', 'Intervalo entre horários oferecidos (min)', 5, 'Ex.: 30 gera horários de 30 em 30 minutos.'],
  ['buffer_minutes', 'Pausa entre atendimentos (min)', 0, 'Tempo livre depois de cada atendimento.'],
  ['min_notice_hours', 'Antecedência mínima (horas)', 0, 'Clientes só veem horários após esse prazo.'],
  ['max_advance_days', 'Agendar com até (dias)', 1, 'Limite de antecedência máxima.'],
  ['pending_expiry_minutes', 'Expiração de solicitações pendentes (min)', 5, 'Depois disso o horário volta a ficar livre.'],
];

export async function render(root) {
  root.append(title('Agenda'), await hoursPanel(), await paramsPanel(), await blockedDatesPanel(), await blockedSlotsPanel());
}

async function hoursPanel() {
  const { data } = await sb.from('business_hours').select('*').order('weekday');
  const rows = [], box = h('div'), msg = h('div');
  for (let d = 0; d < 7; d++) {
    const r = (data || []).find((x) => x.weekday === d) || {};
    const open = h('input', { type: 'checkbox', checked: !!r.is_open, 'aria-label': `${WEEKDAYS[d]} aberto` });
    const t = (v, l) => h('input', { type: 'time', value: timeHM(v), 'aria-label': `${WEEKDAYS[d]} ${l}` });
    const o = t(r.opening_time, 'abertura'), c = t(r.closing_time, 'fechamento'), bs = t(r.break_start, 'início do intervalo'), be = t(r.break_end, 'fim do intervalo');
    rows.push({ d, open, o, c, bs, be });
    box.append(h('div', { class: 'hours-row' }, h('label', { class: 'check' }, open, WEEKDAYS[d]),
      h('div', { class: 'times' }, 'Abre', o, 'fecha', c, h('span', { class: 'hint' }, 'Intervalo (opcional):'), bs, 'até', be)));
  }
  const save = h('button', { class: 'btn btn--primary', onclick: async () => {
    const payload = []; clear(msg);
    for (const x of rows) {
      if (x.open.checked && (!x.o.value || !x.c.value || x.c.value <= x.o.value)) return msg.append(h('p', { class: 'msg-err' }, `${WEEKDAYS[x.d]}: informe abertura e fechamento válidos.`));
      if ((x.bs.value || x.be.value) && (!x.bs.value || !x.be.value || x.be.value <= x.bs.value)) return msg.append(h('p', { class: 'msg-err' }, `${WEEKDAYS[x.d]}: intervalo inválido.`));
      payload.push({ weekday: x.d, is_open: x.open.checked, opening_time: x.o.value || null, closing_time: x.c.value || null, break_start: x.bs.value || null, break_end: x.be.value || null });
    }
    const { error } = await sb.from('business_hours').upsert(payload, { onConflict: 'weekday' });
    msg.append(h('p', { class: error ? 'msg-err' : 'msg-ok' }, error ? errMsg(error) : 'Horários salvos.'));
  } }, 'Salvar horários');
  return h('section', { class: 'panel' }, h('h3', {}, 'Dias e horários de atendimento'), box, h('div', { class: 'actions' }, save), msg);
}

async function paramsPanel() {
  const { data } = await sb.from('site_settings').select('setting_key,setting_value').in('setting_key', PARAMS.map((p) => p[0]));
  const cur = Object.fromEntries((data || []).map((r) => [r.setting_key, r.setting_value]));
  const inputs = PARAMS.map(([k, , min]) => h('input', { type: 'number', min, step: 1, value: cur[k] ?? '' }));
  const msg = h('div');
  const form = h('form', { class: 'form', style: 'max-width:none', onsubmit: async (e) => {
    e.preventDefault(); clear(msg);
    const rows = PARAMS.map(([k, , min], i) => ({ setting_key: k, setting_value: Math.max(min, Number(inputs[i].value) || 0), is_public: false }));
    const { error } = await sb.from('site_settings').upsert(rows, { onConflict: 'setting_key' });
    msg.append(h('p', { class: error ? 'msg-err' : 'msg-ok' }, error ? errMsg(error) : 'Regras salvas.'));
  } }, PARAMS.map((p, i) => field(p[1], inputs[i], p[3])), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Salvar regras'), msg);
  return h('section', { class: 'panel' }, h('h3', {}, 'Regras da agenda'), form);
}

async function blockedDatesPanel() {
  const list = h('div'), date = h('input', { type: 'date', min: todayISO() }), reason = h('input', { type: 'text', maxlength: 200 });
  const load = async () => {
    const { data } = await sb.from('blocked_dates').select('*').gte('blocked_date', todayISO()).order('blocked_date');
    clear(list); if (!data?.length) list.append(h('p', { class: 'hint' }, 'Nenhuma data bloqueada.'));
    (data || []).forEach((b) => list.append(h('div', { class: 'row-actions', style: 'align-items:center;margin:.4rem 0' },
      h('span', {}, `${dateBR(b.blocked_date)}${b.reason ? ' — ' + b.reason : ''}`),
      h('button', { class: 'btn btn--sm btn--ghost', onclick: async () => { if (await confirmBox('Remover este bloqueio?', 'Remover')) { await sb.from('blocked_dates').delete().eq('id', b.id); load(); } } }, 'Remover'))));
  };
  const add = h('button', { class: 'btn btn--primary btn--sm', onclick: async () => {
    if (!date.value) return toast('Escolha a data.', 'err');
    const { error } = await sb.from('blocked_dates').insert({ blocked_date: date.value, reason: reason.value.trim() || null });
    if (error) return toast(error.code === '23505' ? 'Essa data já está bloqueada.' : errMsg(error), 'err');
    date.value = ''; reason.value = ''; load();
  } }, 'Bloquear data');
  load();
  return h('section', { class: 'panel' }, h('h3', {}, 'Datas bloqueadas'), h('div', { class: 'toolbar' }, field('Data', date), field('Motivo (opcional)', reason), add), list);
}

async function blockedSlotsPanel() {
  const list = h('div'), date = h('input', { type: 'date', min: todayISO() }), s = h('input', { type: 'time' }), e = h('input', { type: 'time' }), reason = h('input', { type: 'text', maxlength: 200 });
  const load = async () => {
    const { data } = await sb.from('blocked_slots').select('*').gte('blocked_date', todayISO()).order('blocked_date').order('start_time');
    clear(list); if (!data?.length) list.append(h('p', { class: 'hint' }, 'Nenhum horário bloqueado.'));
    (data || []).forEach((b) => list.append(h('div', { class: 'row-actions', style: 'align-items:center;margin:.4rem 0' },
      h('span', {}, `${dateBR(b.blocked_date)}, ${timeHM(b.start_time)}–${timeHM(b.end_time)}${b.reason ? ' — ' + b.reason : ''}`),
      h('button', { class: 'btn btn--sm btn--ghost', onclick: async () => { if (await confirmBox('Remover este bloqueio?', 'Remover')) { await sb.from('blocked_slots').delete().eq('id', b.id); load(); } } }, 'Remover'))));
  };
  const add = h('button', { class: 'btn btn--primary btn--sm', onclick: async () => {
    if (!date.value || !s.value || !e.value || e.value <= s.value) return toast('Informe data e um intervalo de horário válido.', 'err');
    const { error } = await sb.from('blocked_slots').insert({ blocked_date: date.value, start_time: s.value, end_time: e.value, reason: reason.value.trim() || null });
    if (error) return toast(errMsg(error), 'err'); s.value = e.value = reason.value = ''; load();
  } }, 'Bloquear horário');
  load();
  return h('section', { class: 'panel' }, h('h3', {}, 'Horários bloqueados'),
    h('div', { class: 'toolbar' }, field('Data', date), field('De', s), field('Até', e), field('Motivo (opcional)', reason), add), list);
}
