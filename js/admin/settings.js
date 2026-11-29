import { sb } from '../supabase.js';
import { h, clear, toast, errMsg, safeUrl, optimizeImage, validateImage } from '../util.js';
import { field, title, confirmBox } from './ui.js';

const TEXT = [
  ['business_name', 'Nome do negócio', 'text'], ['phone_display', 'Telefone (como exibido)', 'text'],
  ['whatsapp', 'WhatsApp (somente números, com 55 e DDD)', 'text'], ['address', 'Endereço completo', 'text'],
  ['instagram', 'Instagram (usuário, sem @)', 'text'], ['google_reviews_url', 'Link do perfil no Google (avaliações)', 'url'],
  ['google_rating', 'Nota no Google', 'text'], ['google_reviews_count', 'Quantidade de avaliações no Google', 'number'],
  ['about_text', 'Texto da seção "Sobre"', 'area'],
];
const IMAGES = [['hero_image_url', 'Foto de destaque (início)'], ['about_image_url', 'Foto da Nina (sobre)']];

export async function render(root) {
  const { data } = await sb.from('site_settings').select('*').eq('is_public', true);
  const cur = Object.fromEntries((data || []).map((r) => [r.setting_key, r.setting_value]));
  const msg = h('div');
  const inputs = TEXT.map(([k, , type]) => type === 'area' ? h('textarea', { rows: 4, maxlength: 600 }, cur[k] ?? '') : h('input', { type: type === 'number' ? 'number' : type === 'url' ? 'url' : 'text', maxlength: 400, value: cur[k] ?? '' }));
  const form = h('form', { class: 'form', style: 'max-width:none', onsubmit: async (e) => {
    e.preventDefault(); clear(msg);
    let rows;
    try { rows = TEXT.map(([k, , type], i) => {
      let v = inputs[i].value.trim();
      if (k === 'instagram') v = v.replace(/^@/, '');
      if (k === 'whatsapp') v = v.replace(/\D/g, '');
      if (type === 'url' && v && !safeUrl(v)) throw new Error('URL inválida');
      return { setting_key: k, setting_value: v === '' ? null : type === 'number' ? Number(v) : v, is_public: true };
    }); } catch { return msg.append(h('p', { class: 'msg-err' }, 'O link do Google precisa começar com https://')); }
    const { error } = await sb.from('site_settings').upsert(rows, { onConflict: 'setting_key' });
    msg.append(h('p', { class: error ? 'msg-err' : 'msg-ok' }, error ? errMsg(error) : 'Configurações salvas.'));
  } }, TEXT.map((t, i) => field(t[1], inputs[i])), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Salvar'), msg);

  const imgPanel = h('section', { class: 'panel' }, h('h3', {}, 'Fotos do site'));
  IMAGES.forEach(([key, label]) => {
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }), out = h('div');
    const url = safeUrl(cur[key]);
    imgPanel.append(h('div', { style: 'margin-bottom:1.2rem' }, h('strong', {}, label),
      url && h('img', { src: url, alt: '', style: 'max-height:120px;border-radius:12px;margin:.5rem 0;display:block' }),
      h('div', { class: 'toolbar' }, field('Nova imagem', file),
        h('button', { class: 'btn btn--primary btn--sm', onclick: async () => {
          clear(out); const f = file.files[0]; if (!f) return out.append(h('p', { class: 'msg-err' }, 'Escolha uma imagem.'));
          const bad = validateImage(f); if (bad) return out.append(h('p', { class: 'msg-err' }, bad));
          try {
            const blob = await optimizeImage(f, 1600), path = `settings/${key}-${crypto.randomUUID()}.webp`;
            const up = await sb.storage.from('site-media').upload(path, blob, { contentType: blob.type || f.type, cacheControl: '31536000' });
            if (up.error) throw up.error;
            const publicUrl = sb.storage.from('site-media').getPublicUrl(path).data.publicUrl;
            const { error } = await sb.from('site_settings').upsert({ setting_key: key, setting_value: publicUrl, is_public: true }, { onConflict: 'setting_key' });
            if (error) throw error; toast('Foto atualizada.'); render(clear(root));
          } catch (ex) { out.append(h('p', { class: 'msg-err' }, errMsg(ex))); }
        } }, 'Enviar'),
        url && h('button', { class: 'btn btn--ghost btn--sm', onclick: async () => {
          if (!(await confirmBox('Remover esta foto do site?', 'Remover'))) return;
          await sb.from('site_settings').upsert({ setting_key: key, setting_value: null, is_public: true }, { onConflict: 'setting_key' }); render(clear(root));
        } }, 'Remover')), out));
  });

  root.append(title('Site'), h('section', { class: 'panel' }, h('h3', {}, 'Informações e textos'), form), imgPanel, await testimonialsPanel());
}

async function testimonialsPanel() {
  const list = h('div'), name = h('input', { type: 'text', maxlength: 80 }), text = h('textarea', { rows: 3, maxlength: 600 });
  const auth = h('input', { type: 'checkbox' });
  const load = async () => {
    const { data } = await sb.from('testimonials').select('*').order('display_order').order('created_at');
    clear(list); if (!data?.length) list.append(h('p', { class: 'hint' }, 'Nenhum depoimento cadastrado.'));
    (data || []).forEach((t) => list.append(h('div', { class: 'panel', style: 'padding:.9rem' },
      h('p', {}, `“${t.content}”`), h('small', {}, `${t.author_name} · ${t.is_authorized ? 'Autorizado' : 'Sem autorização (não aparece)'} · ${t.is_active ? 'Ativo' : 'Oculto'}`),
      h('div', { class: 'row-actions', style: 'margin-top:.5rem' },
        h('button', { class: 'btn btn--sm btn--ghost', onclick: async () => { await sb.from('testimonials').update({ is_active: !t.is_active }).eq('id', t.id); load(); } }, t.is_active ? 'Ocultar' : 'Ativar'),
        h('button', { class: 'btn btn--sm btn--danger', onclick: async () => { if (await confirmBox('Excluir este depoimento?', 'Excluir')) { await sb.from('testimonials').delete().eq('id', t.id); load(); } } }, 'Excluir')))));
  };
  const add = h('button', { class: 'btn btn--primary btn--sm', onclick: async () => {
    if (name.value.trim().length < 2 || text.value.trim().length < 5) return toast('Preencha nome e depoimento.', 'err');
    const { error } = await sb.from('testimonials').insert({ author_name: name.value.trim(), content: text.value.trim(), is_authorized: auth.checked });
    if (error) return toast(errMsg(error), 'err'); name.value = text.value = ''; auth.checked = false; toast('Depoimento salvo.'); load();
  } }, 'Adicionar depoimento');
  load();
  return h('section', { class: 'panel' }, h('h3', {}, 'Depoimentos'),
    h('p', { class: 'hint', style: 'margin-bottom:.8rem' }, 'Cadastre apenas depoimentos reais. Só aparecem no site os marcados com autorização da cliente.'),
    field('Nome da cliente', name), field('Depoimento', text), h('label', { class: 'check', style: 'margin:.6rem 0' }, auth, 'Tenho autorização da cliente para publicar'), add, h('div', { style: 'margin-top:1rem' }, list));
}
