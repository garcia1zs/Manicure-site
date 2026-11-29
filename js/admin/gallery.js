import { sb } from '../supabase.js';
import { h, clear, toast, errMsg, safeUrl, CATEGORIES, optimizeImage, validateImage } from '../util.js';
import { icon } from '../icons.js';
import { modal, confirmBox, field, title, closeDlg } from './ui.js';

const catSelect = (val) => h('select', {}, Object.entries(CATEGORIES).map(([k, v]) => h('option', { value: k, selected: k === val }, v)));

export async function render(root) {
  const grid = h('div', { class: 'gal' });
  const status = h('div');
  let items = [];

  const load = async () => {
    const { data, error } = await sb.from('gallery').select('*').order('display_order').order('created_at');
    clear(grid);
    if (error) return grid.append(h('p', { class: 'msg-err' }, errMsg(error)));
    items = data;
    if (!items.length) grid.append(h('p', {}, 'Nenhuma foto ainda. Envie as fotos reais dos trabalhos da Nina.'));
    items.forEach((it, i) => grid.append(card(it, i)));
  };

  const swap = async (a, b) => {
    // troca display_order entre dois itens vizinhos (se iguais, usa a posição)
    const oa = a.display_order, ob = b.display_order === a.display_order ? a.display_order + 1 : b.display_order;
    const r1 = await sb.from('gallery').update({ display_order: ob }).eq('id', a.id);
    const r2 = await sb.from('gallery').update({ display_order: oa }).eq('id', b.id);
    if (r1.error || r2.error) toast(errMsg(r1.error || r2.error), 'err'); load();
  };

  const card = (it, i) => h('div', { class: `item ${it.is_active ? '' : 'off'}` },
    h('img', { src: safeUrl(it.image_url), alt: it.title || '', loading: 'lazy' }),
    h('div', { class: 'item__body' },
      h('small', {}, `${CATEGORIES[it.category]}${it.title ? ' · ' + it.title : ''}${it.is_active ? '' : ' · Oculta'}`),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn btn--sm btn--ghost', 'aria-label': 'Mover para antes', disabled: i === 0, onclick: () => swap(it, items[i - 1]) }, icon('up')),
        h('button', { class: 'btn btn--sm btn--ghost', 'aria-label': 'Mover para depois', disabled: i === items.length - 1, onclick: () => swap(it, items[i + 1]) }, icon('down')),
        h('button', { class: 'btn btn--sm btn--ghost', onclick: () => edit(it) }, 'Editar'),
        h('button', { class: 'btn btn--sm btn--danger', 'aria-label': 'Excluir foto', onclick: () => remove(it) }, icon('trash')))));

  const remove = async (it) => {
    if (!(await confirmBox('Excluir esta foto da galeria? Esta ação não pode ser desfeita.', 'Excluir'))) return;
    const { error } = await sb.from('gallery').delete().eq('id', it.id);
    if (error) return toast(errMsg(error), 'err');
    await sb.storage.from('gallery').remove([it.storage_path]);
    toast('Foto excluída.'); load();
  };

  const edit = (it) => {
    const t = h('input', { type: 'text', maxlength: 120, value: it.title || '' }), c = catSelect(it.category);
    const a = h('input', { type: 'checkbox', checked: it.is_active });
    const f = h('form', { class: 'form', style: 'max-width:none', onsubmit: async (e) => {
      e.preventDefault();
      const { error } = await sb.from('gallery').update({ title: t.value.trim() || null, category: c.value, is_active: a.checked }).eq('id', it.id);
      if (error) return toast(errMsg(error), 'err'); toast('Foto atualizada.'); closeDlg(f); load();
    } },
      h('img', { src: safeUrl(it.image_url), alt: 'Pré-visualização', style: 'max-height:240px;object-fit:contain;border-radius:12px' }),
      field('Título (opcional)', t), field('Categoria', c), h('label', { class: 'check' }, a, 'Exibir no site'),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => closeDlg(f) }, 'Cancelar'), h('button', { class: 'btn btn--primary', type: 'submit' }, 'Salvar')));
    modal('Editar foto', f);
  };

  const cat = catSelect('alongamento'), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true });
  const upBtn = h('button', { class: 'btn btn--primary', type: 'button' }, 'Enviar fotos');
  upBtn.addEventListener('click', async () => {
    const files = [...file.files]; clear(status);
    if (!files.length) return status.append(h('p', { class: 'msg-err' }, 'Escolha ao menos uma foto.'));
    upBtn.disabled = true; let ok = 0; const fails = [];
    let order = items.reduce((m, i) => Math.max(m, i.display_order), 0);
    for (const f of files) {
      const bad = validateImage(f); if (bad) { fails.push(`${f.name}: ${bad}`); continue; }
      try {
        const blob = await optimizeImage(f, 1600);
        const path = `${cat.value}/${crypto.randomUUID()}.webp`;
        const up = await sb.storage.from('gallery').upload(path, blob, { contentType: blob.type || f.type, cacheControl: '31536000' });
        if (up.error) throw up.error;
        const url = sb.storage.from('gallery').getPublicUrl(path).data.publicUrl;
        const { error } = await sb.from('gallery').insert({ image_url: url, storage_path: path, category: cat.value, display_order: ++order });
        if (error) { await sb.storage.from('gallery').remove([path]); throw error; }
        ok++;
      } catch (ex) { fails.push(`${f.name}: ${errMsg(ex)}`); }
    }
    upBtn.disabled = false; file.value = '';
    status.append(h('p', { class: fails.length ? 'msg-err' : 'msg-ok' }, `${ok} foto(s) enviada(s).${fails.length ? ' Falhas: ' + fails.join(' | ') : ''}`));
    load();
  });

  root.append(title('Galeria'),
    h('div', { class: 'panel' }, h('h3', {}, 'Enviar fotos'),
      h('div', { class: 'toolbar' }, field('Categoria', cat), field('Arquivos (JPG, PNG ou WebP)', file), upBtn), status),
    grid);
  load();
}
