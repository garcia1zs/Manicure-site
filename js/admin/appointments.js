import { sb } from '../supabase.js';
import { h, clear, dateBR, timeHM, waLink, toast, errMsg } from '../util.js';
import { modal, confirmBox, field, title } from './ui.js';

const STATUS = { pending: 'Pendente', confirmed: 'Confirmado', rejected: 'Recusado', cancelled: 'Cancelado', completed: 'Concluído' };

export async function render(root) {
  const fStatus = h('select', {}, h('option', { value: '' }, 'Todos'), Object.entries(STATUS).map(([k, v]) => h('option', { value: k }, v)));
  const fDate = h('input', { type: 'date' });
  const out = h('div', { class: 'table-wrap' });
  const load = async () => {
    clear(out).append(h('p', { class: 'loading', style: 'padding:1rem' }, 'Carregando…'));
    let q = sb.from('appointments').select('*').order('appointment_date', { ascending: false }).order('start_time').limit(300);
    if (fStatus.value) q = q.eq('status', fStatus.value);
    if (fDate.value) q = q.eq('appointment_date', fDate.value);
    const { data, error } = await q;
    clear(out);
    if (error) return out.append(h('p', { class: 'msg-err' }, errMsg(error)));
    if (!data.length) return out.append(h('p', { style: 'padding:1rem' }, 'Nenhum agendamento encontrado.'));
    const tb = h('tbody');
    data.forEach((a) => tb.append(row(a)));
    out.append(h('table', {}, h('thead', {}, h('tr', {}, ['Cliente', 'Telefone', 'Serviço', 'Data', 'Horário', 'Status', 'Solicitado em', 'Ações'].map((t) => h('th', {}, t)))), tb));
  };
  const change = async (a, status, label, danger) => {
    if (!(await confirmBox(`${label} o agendamento de ${a.customer_name} em ${dateBR(a.appointment_date)} às ${timeHM(a.start_time)}?`, label, danger))) return;
    const { error } = await sb.rpc('admin_set_appointment_status', { p_id: a.id, p_status: status });
    if (error) toast(errMsg(error), 'err'); else { toast('Status atualizado.'); load(); }
  };
  const row = (a) => {
    const btn = (t, fn, cls = 'btn--ghost') => h('button', { class: `btn btn--sm ${cls}`, onclick: fn }, t);
    const acts = h('div', { class: 'row-actions' });
    if (a.status === 'pending') acts.append(btn('Confirmar', () => change(a, 'confirmed', 'Confirmar', false), 'btn--primary'), btn('Recusar', () => change(a, 'rejected', 'Recusar', true)));
    if (a.status === 'confirmed') acts.append(btn('Concluir', () => change(a, 'completed', 'Marcar como concluído', false), 'btn--primary'), btn('Cancelar', () => change(a, 'cancelled', 'Cancelar', true)));
    acts.append(btn('Detalhes', () => details(a)),
      h('a', { class: 'btn btn--sm btn--ghost', href: waLink(a.customer_phone, `Olá, ${a.customer_name}! Sobre seu agendamento de ${a.service_name} em ${dateBR(a.appointment_date)} às ${timeHM(a.start_time)}.`), target: '_blank', rel: 'noopener' }, 'WhatsApp'));
    return h('tr', {}, h('td', {}, a.customer_name), h('td', {}, a.customer_phone.replace(/^55/, '')), h('td', {}, a.service_name),
      h('td', {}, dateBR(a.appointment_date)), h('td', {}, `${timeHM(a.start_time)}–${timeHM(a.end_time)}`),
      h('td', {}, h('span', { class: `badge badge--${a.status}` }, STATUS[a.status])),
      h('td', {}, new Date(a.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })), h('td', {}, acts));
  };
  const details = (a) => {
    const dl = h('dl', { class: 'summary' });
    [['Cliente', a.customer_name], ['Telefone', a.customer_phone.replace(/^55/, '')], ['Serviço', a.service_name], ['Data', dateBR(a.appointment_date)],
      ['Horário', `${timeHM(a.start_time)} às ${timeHM(a.end_time)}`], ['Status', STATUS[a.status]], ['Observações', a.notes || '—'],
      ['Expira em', a.status === 'pending' && a.expires_at ? new Date(a.expires_at).toLocaleString('pt-BR') : '—']]
      .forEach(([k, v]) => dl.append(h('div', {}, h('dt', {}, k), h('dd', {}, v))));
    modal('Detalhes', dl);
  };
  fStatus.addEventListener('change', load); fDate.addEventListener('change', load);
  root.append(title('Agendamentos'),
    h('div', { class: 'toolbar' }, field('Status', fStatus), field('Data', fDate),
      h('button', { class: 'btn btn--ghost btn--sm', onclick: () => { fStatus.value = ''; fDate.value = ''; load(); } }, 'Limpar filtros')), out);
  load();
}
