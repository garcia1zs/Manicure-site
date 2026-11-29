import { sb } from '../supabase.js';
import { h, dateBR, timeHM, todayISO } from '../util.js';
import { title } from './ui.js';

const count = async (q) => { const { count } = await q; return count ?? 0; };

export async function render(root) {
  const today = todayISO();
  const [pending, confirmed, services, gallery, next, pend] = await Promise.all([
    count(sb.from('appointments').select('*', { count: 'exact', head: true }).eq('status', 'pending')),
    count(sb.from('appointments').select('*', { count: 'exact', head: true }).eq('status', 'confirmed').gte('appointment_date', today)),
    count(sb.from('services').select('*', { count: 'exact', head: true })),
    count(sb.from('gallery').select('*', { count: 'exact', head: true })),
    sb.from('appointments').select('*').eq('status', 'confirmed').gte('appointment_date', today).order('appointment_date').order('start_time').limit(6),
    sb.from('appointments').select('*').eq('status', 'pending').order('created_at').limit(5),
  ]);
  const kpi = (n, l) => h('div', { class: 'kpi' }, h('b', {}, String(n)), h('span', {}, l));
  const list = (rows, empty) => rows?.length
    ? h('ul', { style: 'list-style:none;padding:0;margin:0;display:grid;gap:.6rem' }, rows.map((a) =>
        h('li', {}, h('strong', {}, `${dateBR(a.appointment_date)} às ${timeHM(a.start_time)}`), ` — ${a.customer_name}, ${a.service_name}`)))
    : h('p', { class: 'hint' }, empty);
  root.append(title('Resumo'),
    h('div', { class: 'kpis' },
      kpi(pending, 'Solicitações pendentes'), kpi(confirmed, 'Confirmados (a partir de hoje)'),
      kpi(services, 'Serviços cadastrados'), kpi(gallery, 'Fotos na galeria')),
    h('div', { class: 'panel' }, h('h3', {}, 'Aguardando sua resposta'), list(pend.data, 'Nenhuma solicitação pendente.'),
      h('p', { style: 'margin-top:1rem' }, h('a', { href: '#appointments' }, 'Abrir agendamentos'))),
    h('div', { class: 'panel' }, h('h3', {}, 'Próximos atendimentos'), list(next.data, 'Nenhum atendimento confirmado.')));
}
