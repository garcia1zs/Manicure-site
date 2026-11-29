import { sb } from '../supabase.js';
import { h, clear, brl, duration, toast, errMsg, safeUrl, optimizeImage, validateImage } from '../util.js';
import { modal, confirmBox, field, title, closeDlg } from './ui.js';

export async function render(root) {
  const list = h('div', { class: 'grid2' });
  const load = async () => {
    const { data, error } = await sb.from('services').select('*').order('display_order').order('created_at');
    clear(list);
    if (error) return list.append(h('p', { class: 'msg-err' }, errMsg(error)));
    if (!data.length) list.append(h('p', {}, 'Nenhum serviço ainda. Clique em "Novo serviço".'));
    data.forEach((s) => list.append(card(s)));
  };
  // Envia/troca a foto direto pelo card (sem abrir o formulário).
  const setPhoto = async (s, f) => {
    const bad = validateImage(f); if (bad) return toast(bad, 'err');
    try {
      toast('Enviando foto…');
      const blob = await optimizeImage(f, 1200), path = `services/${crypto.randomUUID()}.webp`;
      const up = await sb.storage.from('site-media').upload(path, blob, { contentType: blob.type || f.type, cacheControl: '31536000' });
      if (up.error) throw up.error;
      const url = sb.storage.from('site-media').getPublicUrl(path).data.publicUrl;
      const { error } = await sb.from('services').update({ image_path: path, image_url: url }).eq('id', s.id);
      if (error) { await sb.storage.from('site-media').remove([path]); throw error; }
      if (s.image_path) await sb.storage.from('site-media').remove([s.image_path]);
      toast('Foto do serviço atualizada.'); load();
    } catch (ex) { toast(errMsg(ex), 'err'); }
  };
  const removePhoto = async (s) => {
    if (!(await confirmBox(`Remover a foto de "${s.name}"?`, 'Remover'))) return;
    const { error } = await sb.from('services').update({ image_path: null, image_url: null }).eq('id', s.id);
    if (error) return toast(errMsg(error), 'err');
    if (s.image_path) await sb.storage.from('site-media').remove([s.image_path]);
    toast('Foto removida.'); load();
  };
  const card = (s) => {
    const pick = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: (e) => e.target.files[0] && setPhoto(s, e.target.files[0]) });
    const url = safeUrl(s.image_url);
    return h('div', { class: `item ${s.is_active ? '' : 'off'}` },
      url ? h('img', { src: url, alt: `Foto de ${s.name}`, loading: 'lazy', style: 'aspect-ratio:3/2' })
          : h('div', { style: 'aspect-ratio:3/2;display:grid;place-items:center;background:var(--blush);color:var(--ink-soft)' }, 'Sem foto'),
      h('div', { class: 'item__body' }, h('strong', {}, s.name),
        h('small', {}, [brl(s.price) || 'Sem preço', duration(s.duration_minutes) || 'Sem duração (agendamento online desativado)', s.is_active ? 'Ativo' : 'Oculto'].join(' · ')),
        h('div', { class: 'row-actions' }, pick,
          h('button', { class: 'btn btn--sm btn--primary', onclick: () => pick.click() }, url ? 'Trocar foto' : 'Adicionar foto'),
          url && h('button', { class: 'btn btn--sm btn--ghost', onclick: () => removePhoto(s) }, 'Remover foto')),
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn btn--sm btn--ghost', onclick: () => form(s) }, 'Editar'),
          h('button', { class: 'btn btn--sm btn--ghost', onclick: async () => { const { error } = await sb.from('services').update({ is_active: !s.is_active }).eq('id', s.id); error ? toast(errMsg(error), 'err') : load(); } }, s.is_active ? 'Ocultar' : 'Ativar'),
          h('button', { class: 'btn btn--sm btn--danger', onclick: () => remove(s) }, 'Excluir'))));
  };
  const remove = async (s) => {
    if (!(await confirmBox(`Excluir "${s.name}"? Se houver agendamentos vinculados, o sistema vai impedir; nesse caso use "Ocultar".`, 'Excluir'))) return;
    const { error } = await sb.from('services').delete().eq('id', s.id);
    if (error) return toast(errMsg(error), 'err');
    if (s.image_path) await sb.storage.from('site-media').remove([s.image_path]);
    toast('Serviço excluído.'); load();
  };
  const form = (s = {}) => {
    const name = h('input', { type: 'text', maxlength: 100, required: true, value: s.name || '' });
    const desc = h('textarea', { rows: 3, maxlength: 600 }, s.description || '');
    const price = h('input', { type: 'number', min: 0, step: '0.01', value: s.price ?? '' });
    const dur = h('input', { type: 'number', min: 5, max: 720, step: 5, value: s.duration_minutes ?? '' });
    const order = h('input', { type: 'number', step: 1, value: s.display_order ?? 0 });
    const active = h('input', { type: 'checkbox', checked: s.is_active !== false });
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    const err = h('div');
    const f = h('form', { class: 'form', style: 'max-width:none', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); clear(err);
      if (name.value.trim().length < 2) return err.append(h('p', { class: 'msg-err' }, 'Informe o nome do serviço.'));
      const row = { name: name.value.trim(), description: desc.value.trim() || null, price: price.value === '' ? null : Number(price.value),
        duration_minutes: dur.value === '' ? null : Number(dur.value), display_order: Number(order.value) || 0, is_active: active.checked };
      try {
        const f0 = file.files[0];
        if (f0) {
          const bad = validateImage(f0); if (bad) return err.append(h('p', { class: 'msg-err' }, bad));
          const blob = await optimizeImage(f0, 1200); const path = `services/${crypto.randomUUID()}.webp`;
          const up = await sb.storage.from('site-media').upload(path, blob, { contentType: blob.type || f0.type, cacheControl: '31536000' });
          if (up.error) throw up.error;
          if (s.image_path) await sb.storage.from('site-media').remove([s.image_path]);
          row.image_path = path; row.image_url = sb.storage.from('site-media').getPublicUrl(path).data.publicUrl;
        }
        const { error } = s.id ? await sb.from('services').update(row).eq('id', s.id) : await sb.from('services').insert(row);
        if (error) throw error;
        toast('Serviço salvo.'); closeDlg(f); load();
      } catch (ex) { err.append(h('p', { class: 'msg-err' }, errMsg(ex))); }
    } },
      field('Nome', name), field('Descrição', desc), field('Preço (R$) — opcional', price), field('Duração em minutos — necessária para liberar o agendamento online', dur),
      field('Foto (opcional)', file, 'JPG, PNG ou WebP. É otimizada automaticamente.'), field('Ordem de exibição', order),
      h('label', { class: 'check' }, active, 'Exibir no site'), err,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => closeDlg(f) }, 'Cancelar'), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Salvar')));
    modal(s.id ? 'Editar serviço' : 'Novo serviço', f);
  };
  root.append(title('Serviços'), h('p', { style: 'margin-bottom:1rem' }, h('button', { class: 'btn btn--primary btn--sm', onclick: () => form() }, 'Novo serviço')), list);
  load();
}
